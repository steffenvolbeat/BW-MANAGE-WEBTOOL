# AVA local neural speech

AVA synthesizes speech and phoneme timing on the machine running BW Manage.
The Next.js API starts a fixed local Python program for each request, sends text
over stdin and reads the result over stdout. No background HTTP service, account,
API key, paid endpoint or runtime model download is used. ONNX Runtime telemetry
is disabled before inference. Audio and transcripts are not written to disk by
the production runner.

## Installation

Use Python 3.12 on a machine that can run Piper's ONNX Runtime wheels. This setup
was verified on Ubuntu with Python 3.12.3:

```sh
python3 scripts/avatars/setup_local_speech.py
```

This explicit setup downloads the free runtime and three neural voices. All
packages, models, model cards, checksums and the installed dependency lock are
stored in `.cache/ava/`, which Git ignores. The Python environment is isolated
from system packages. The setup can be run again; existing verified source
models are reused. It keeps an untouched source ONNX model and a separate
patched runtime copy. Roughly 1 GB of disk space is useful for the voices,
source copies and the Python runtime. German defaults to the female Kerstin
voice; the higher resolution male Thorsten voice is retained locally as an
additional model, while English uses the female LJ Speech voice.

There are no additional npm runtime dependencies. The existing application
start command remains the same. A new checkout or a different host needs this
setup once before it can synthesize locally.

This native local backend requires its Python environment and model files on
the application host. It is not a browser-only TTS engine or a drop-in Vercel
Edge/serverless deployment. If the local runtime is missing, the API explicitly
reports `sync: "unavailable"` for the browser voice fallback.
The client only permits a browser voice explicitly marked `localService: true`
for the selected language. If none exists, it retains text chat and reports
that local speech is unavailable. It does not silently select a remote voice.

## Timing contract

`POST /api/ai/avatar/tts` continues to require authentication and rate limiting.
Its body accepts `text` (1–4,000 characters), `language` (`de` or `en`) and the
optional `format: "visemes"`. Without `format`, existing clients receive binary
WAV audio. With the new format they receive:

```json
{
  "provider": "piper",
  "sync": "provider-visemes",
  "mimeType": "audio/wav",
  "audioBase64": "...",
  "voice": "de_DE-kerstin-low",
  "sampleRate": 16000,
  "durationSeconds": 3.5,
  "phonemes": [
    { "phoneme": "m", "startSeconds": 0.0, "endSeconds": 0.1, "numSamples": 1600 }
  ],
  "visemes": []
}
```

The example is schematic. Actual phonemes and sample counts come from Piper's
alignment output in the same ONNX inference that generates the waveform.
Long text is split at sentence or word boundaries into bounded inference parts;
the voice loads once and the waveform and phoneme offsets are concatenated.
No input text is silently cut off. Both the Python runner and TypeScript adapter
verify that phoneme sample counts cover the complete returned waveform exactly.
Playback must select a pose using the audio's actual playback position.

IPA stress marks (`ˈ`, `ˌ`) and length markers (`ː`) can occupy model samples;
the animation mapper should carry the adjacent speech pose through these
markers. They are not acoustic silence. Synthesis timing does not guarantee a
particular avatar's facial rig or a phoneme-to-pose mapping looks perfect;
those require separate animation and visual verification.

Older voice vocabularies can encode a sound as a composed IPA token (`ç`),
while the current phonemizer returns decomposed symbols (`c` + cedilla).
The runner composes only an unsupported combining mark when that exact composed
token exists in the voice's trained vocabulary. Supported decomposed tokens are
preserved. Tokens omitted by Piper's ID converter are also omitted from its
alignment grouping; the adapter never assigns guessed durations to them.

Each request allows at most 300 seconds of audio, 32 MiB of child-process output
and 60 seconds of wall-clock inference. Two synthesis jobs can run concurrently.
Cancellation and timeout terminate only the owned child process. The API never
exposes a local exception, filesystem path or credential.

## Software and model sources

* [Piper 1.8.0](https://github.com/OHF-Voice/piper1-gpl),
  [GPL-3.0-or-later](https://github.com/OHF-Voice/piper1-gpl/blob/main/COPYING).
* [Piper's phoneme alignment API](https://github.com/OHF-Voice/piper1-gpl/blob/main/docs/ALIGNMENTS.md).
  Alignment support is described as experimental upstream. The local adapter
  rejects output whose sample coverage fails validation.
* [ONNX Runtime](https://github.com/microsoft/onnxruntime), MIT;
  [ONNX](https://github.com/onnx/onnx), Apache-2.0.
* Voice repository:
  [rhasspy/piper-voices](https://huggingface.co/rhasspy/piper-voices), MIT metadata,
  pinned revision `0ca208afc2a2ee102b1e961e72e0a7e4907be3d0`.

| Language | Installed voice | Dataset according to its model card | Source model SHA-256 |
| --- | --- | --- | --- |
| German default | `de_DE-kerstin-low` (female, 16 kHz) | [Kerstin, CC0](https://huggingface.co/rhasspy/piper-voices/blob/main/de/de_DE/kerstin/low/MODEL_CARD) | `d352a7641892cebf2903859af94e9ba81a141110215fe3943bcda7f7da401b7a` |
| German additional model | `de_DE-thorsten-high` (male, 22.05 kHz) | [Thorsten Voice, CC0](https://huggingface.co/rhasspy/piper-voices/blob/main/de/de_DE/thorsten/high/MODEL_CARD) | `9df1c43c61149ef9b39e618e2b861fbe41e1fcea9390b2dac62e8761573ea4f1` |
| English | `en_US-ljspeech-high` (female) | [LJ Speech, public domain](https://huggingface.co/rhasspy/piper-voices/blob/main/en/en_US/ljspeech/high/MODEL_CARD) | `5d4f08ba6a2a48c44592eed3ce56bf85e9de3dd4e20df90541ae68a8310c029a` |

The setup preserves each model card locally. Its `speech-models.json` records
the precise source URL, original hash and modified runtime hash. Keep the
upstream licenses and model cards with redistributed runtime packages.

## Verification

```sh
npm run test:avatar-speech
python3 -B tests/avatar-speech-python.test.py
```

The tests cover input bounds, waveform/timing validation, fixed-path process
execution, authentication, rate limits, cancellation, timeouts, concurrency and
an explicit unsynchronized fallback. They use no cloud providers or database.
Direct local integration checks additionally synthesize German, English,
multiple sentences and long text with both real downloaded models.
