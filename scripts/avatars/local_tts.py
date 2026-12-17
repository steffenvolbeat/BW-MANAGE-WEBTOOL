#!/usr/bin/env python3
"""One offline synthesis request over stdin/stdout; started directly by Next.js.

Input: {"text": "...", "language": "de" | "en"}
Output: WAV base64 and sample-derived phoneme intervals from the SAME inference.
No HTTP server, cloud provider, telemetry, or inference-time downloads are used.
"""
import base64
from dataclasses import fields
import io
import json
import logging
from pathlib import Path
import re
import sys
import unicodedata
import wave

ROOT = Path(__file__).resolve().parents[2]
CACHE = ROOT / ".cache" / "ava"
MAX_TEXT = 4000
MAX_DURATION = 300


def text_chunks(text, limit=800):
    """Bound VITS inference length while retaining every non-whitespace character."""
    remaining = text.strip()
    while len(remaining) > limit:
        # Prefer a full sentence; otherwise use the last word boundary in this range.
        candidates = list(re.finditer(r"[.!?;:]\s+", remaining[:limit + 1]))
        cut = candidates[-1].end() if candidates else remaining.rfind(" ", 0, limit + 1)
        if cut <= 0:
            cut = limit
        yield remaining[:cut].strip()
        remaining = remaining[cut:].lstrip()
    if remaining:
        yield remaining


def model_phonemes(phonemes, id_map):
    """Adapt decomposed IPA to a voice's trained vocabulary without guessing timing.

    Older Kerstin uses the trained token ç, while espeak can return c + cedilla.
    Compose only unsupported combining marks with a supported composed token.
    Unmapped tokens are omitted exactly as Piper's own ID converter omits them.
    """
    normalized = []
    for phoneme in phonemes:
        if phoneme not in id_map and normalized and any(unicodedata.combining(char) for char in phoneme):
            composed = unicodedata.normalize("NFC", normalized[-1] + phoneme)
            if composed in id_map:
                normalized[-1] = composed
                continue
        if phoneme in id_map:
            normalized.append(phoneme)
    return normalized


def synthesize(payload):
    import onnxruntime
    onnxruntime.disable_telemetry_events()
    from piper import PiperVoice, SynthesisConfig

    class CompatibleVoice(PiperVoice):
        def phonemize(self, text):
            return [model_phonemes(sentence, self.config.phoneme_id_map) for sentence in super().phonemize(text)]

    if not isinstance(payload, dict):
        raise ValueError("Invalid request")
    text = payload.get("text")
    language = payload.get("language", "de")
    if not isinstance(text, str) or not text.strip() or len(text) > MAX_TEXT:
        raise ValueError("Text must contain 1 to 4000 characters")
    if language not in ("de", "en"):
        raise ValueError("Unsupported language")
    manifest = json.loads((CACHE / "speech-models.json").read_text())
    definition = manifest["voices"][language]
    model = (CACHE / definition["model"]).resolve()
    config = (CACHE / definition["config"]).resolve()
    if not model.is_relative_to(CACHE.resolve()) or not config.is_relative_to(CACHE.resolve()):
        raise ValueError("Invalid local model path")
    loaded = PiperVoice.load(model, config_path=config, download_dir=model.parent)
    # Reuse one loaded ONNX session with the model-vocabulary compatibility shim.
    voice = CompatibleVoice(**{field.name: getattr(loaded, field.name) for field in fields(PiperVoice)})
    output = io.BytesIO()
    phonemes = []
    sample_offset = 0
    sample_rate = voice.config.sample_rate
    with wave.open(output, "wb") as wav:
        wav.setnchannels(1)
        wav.setsampwidth(2)
        wav.setframerate(sample_rate)
        chunks = (chunk for part in text_chunks(text) for chunk in voice.synthesize(part, syn_config=SynthesisConfig(), include_alignments=True))
        for chunk in chunks:
            if not chunk.phoneme_alignments:
                raise RuntimeError("Local voice has no phoneme alignment output")
            cursor = sample_offset
            sample_count = len(chunk.audio_int16_bytes) // 2
            if sample_rate != chunk.sample_rate:
                raise RuntimeError("Unexpected voice sample rate")
            for alignment in chunk.phoneme_alignments:
                count = int(alignment.num_samples)
                if count < 0:
                    raise RuntimeError("Invalid phoneme sample count")
                end = cursor + count
                if count:
                    phonemes.append({"phoneme": alignment.phoneme, "startSeconds": cursor / sample_rate, "endSeconds": end / sample_rate, "numSamples": count})
                cursor = end
            # Exact model durations must cover this very waveform, without rescaling guesses.
            if cursor - sample_offset != sample_count:
                raise RuntimeError("Phoneme samples do not match the synthesized audio")
            wav.writeframes(chunk.audio_int16_bytes)
            sample_offset += sample_count
            if sample_offset > sample_rate * MAX_DURATION:
                raise RuntimeError("Speech exceeded the local duration limit")
    if not sample_offset or not phonemes:
        raise ValueError("Text contains no speakable content")
    return {"provider": "piper", "sync": "provider-visemes", "audioBase64": base64.b64encode(output.getvalue()).decode("ascii"), "mimeType": "audio/wav", "voice": definition["id"], "sampleRate": sample_rate, "durationSeconds": sample_offset / sample_rate, "phonemes": phonemes, "visemes": []}


def main():
    logging.basicConfig(level=logging.ERROR, stream=sys.stderr)
    request = sys.stdin.buffer.read(16385)
    if len(request) > 16384:
        raise ValueError("Request too large")
    result = synthesize(json.loads(request))
    sys.stdout.write(json.dumps(result, separators=(",", ":"), ensure_ascii=False))


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        # Only a short local error is emitted; the API never exposes filesystem details.
        sys.stderr.write(f"AVA local speech failed: {type(error).__name__}: {error}\n")
        sys.exit(1)
