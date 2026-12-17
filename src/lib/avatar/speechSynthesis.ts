import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";

export const MAX_SPEECH_CHARACTERS = 4000;
const MAX_OUTPUT_BYTES = 32 * 1024 * 1024;
const MAX_SPEECH_SECONDS = 300;
let activeSyntheses = 0;

export interface SpeechPhoneme {
  phoneme: string;
  startSeconds: number;
  endSeconds: number;
  numSamples: number;
}

export interface LocalSpeechResult {
  provider: "piper";
  sync: "provider-visemes";
  audioBase64: string;
  mimeType: "audio/wav";
  voice: string;
  sampleRate: number;
  durationSeconds: number;
  phonemes: SpeechPhoneme[];
  visemes: [];
}

export interface AvatarSpeechInput {
  text: string;
  language: "de" | "en";
  format: "audio" | "visemes";
}

export class SpeechInputError extends Error {}
export class LocalSpeechUnavailableError extends Error {}

export function parseAvatarSpeechInput(body: unknown): AvatarSpeechInput {
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new SpeechInputError("Ungültige Anfrage.");
  const input = body as Record<string, unknown>;
  if (typeof input.text !== "string" || !input.text.trim()) throw new SpeechInputError("Bitte gib einen Text ein.");
  const text = input.text.trim();
  if (text.length > MAX_SPEECH_CHARACTERS) throw new SpeechInputError("Der Text darf höchstens 4.000 Zeichen enthalten.");
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(text)) throw new SpeechInputError("Der Text enthält ungültige Steuerzeichen.");
  const language = input.language ?? "de";
  if (language !== "de" && language !== "en") throw new SpeechInputError("Diese Sprache wird nicht unterstützt.");
  const format = input.format ?? "audio";
  if (format !== "audio" && format !== "visemes") throw new SpeechInputError("Ungültiges Audioformat.");
  return { text, language, format };
}

function abortError() { const error = new Error("Speech request aborted"); error.name = "AbortError"; return error; }

/** Validate that model-derived phoneme durations cover the returned waveform exactly. */
export function validateLocalSpeechResult(value: unknown): LocalSpeechResult {
  const invalid = () => new LocalSpeechUnavailableError("The local speech result is invalid.");
  if (!value || typeof value !== "object") throw invalid();
  const result = value as LocalSpeechResult;
  if (result.provider !== "piper" || result.sync !== "provider-visemes" || result.mimeType !== "audio/wav"
    || typeof result.voice !== "string" || !result.voice || !Array.isArray(result.phonemes)
    || result.phonemes.length === 0 || result.phonemes.length > 16000
    || typeof result.audioBase64 !== "string" || !/^[a-zA-Z0-9+/]+={0,2}$/.test(result.audioBase64)
    || !Number.isInteger(result.sampleRate) || result.sampleRate < 8000 || result.sampleRate > 48000
    || !Number.isFinite(result.durationSeconds) || result.durationSeconds <= 0 || result.durationSeconds > MAX_SPEECH_SECONDS) throw invalid();
  const audio = Buffer.from(result.audioBase64, "base64");
  if (audio.length < 46 || audio.toString("ascii", 0, 4) !== "RIFF" || audio.toString("ascii", 8, 12) !== "WAVE"
    || audio.toString("ascii", 12, 16) !== "fmt " || audio.readUInt32LE(16) !== 16 || audio.readUInt16LE(20) !== 1
    || audio.readUInt16LE(22) !== 1 || audio.readUInt16LE(34) !== 16 || audio.readUInt32LE(24) !== result.sampleRate
    || audio.toString("ascii", 36, 40) !== "data" || audio.readUInt32LE(40) !== audio.length - 44) throw invalid();
  let samples = 0;
  for (const cue of result.phonemes) {
    if (!cue || typeof cue.phoneme !== "string" || cue.phoneme.length > 32
      || !Number.isInteger(cue.numSamples) || cue.numSamples <= 0
      || !Number.isFinite(cue.startSeconds) || !Number.isFinite(cue.endSeconds)
      || Math.abs(cue.startSeconds - samples / result.sampleRate) > 1e-5
      || Math.abs(cue.endSeconds - (samples + cue.numSamples) / result.sampleRate) > 1e-5) throw invalid();
    samples += cue.numSamples;
  }
  if (samples * 2 !== audio.length - 44 || Math.abs(samples / result.sampleRate - result.durationSeconds) > 1e-5) throw invalid();
  return { ...result, visemes: [] };
}

/** No network is used: a fixed local Python program receives one request on stdin. */
export async function synthesizeAvatarSpeech(
  input: AvatarSpeechInput,
  options: { signal?: AbortSignal; timeoutMs?: number } = {},
): Promise<LocalSpeechResult> {
  if (options.signal?.aborted) throw abortError();
  const root = process.cwd();
  const cache = path.join(root, ".cache", "ava");
  const python = path.join(cache, "venv", process.platform === "win32" ? "Scripts/python.exe" : "bin/python");
  const runner = path.join(root, "scripts", "avatars", "local_tts.py");
  if (!existsSync(python) || !existsSync(runner) || !existsSync(path.join(cache, "speech-models.json"))) {
    throw new LocalSpeechUnavailableError("The local speech runtime is not installed.");
  }
  if (activeSyntheses >= 2) throw new LocalSpeechUnavailableError("The local speech runtime is busy.");
  activeSyntheses += 1;
  try {
    return await new Promise<LocalSpeechResult>((resolve, reject) => {
      const child = spawn(python, [runner], {
        cwd: root,
        shell: false,
        stdio: ["pipe", "pipe", "pipe"],
        env: { ...process.env, PYTHONUNBUFFERED: "1", OMP_NUM_THREADS: "4", OPENBLAS_NUM_THREADS: "1" },
      });
      const output: Buffer[] = [];
      let outputBytes = 0;
      let settled = false;
      let timeout: ReturnType<typeof setTimeout>;
      const finish = (error?: Error, result?: LocalSpeechResult) => {
        if (settled) return;
        settled = true;
        clearTimeout(timeout);
        options.signal?.removeEventListener("abort", onAbort);
        if (error) { child.kill("SIGKILL"); reject(error); }
        else resolve(result!);
      };
      const onAbort = () => finish(abortError());
      timeout = setTimeout(() => finish(new LocalSpeechUnavailableError("Local speech synthesis timed out.")), options.timeoutMs ?? 60000);
      options.signal?.addEventListener("abort", onAbort, { once: true });
      child.once("error", () => finish(new LocalSpeechUnavailableError("The local speech runtime could not start.")));
      child.stdin.on("error", () => finish(new LocalSpeechUnavailableError("The local speech input could not be delivered.")));
      child.stdout.on("data", (chunk: Buffer) => {
        outputBytes += chunk.length;
        if (outputBytes > MAX_OUTPUT_BYTES) { finish(new LocalSpeechUnavailableError("Local speech exceeded the output limit.")); return; }
        output.push(chunk);
      });
      // Drain diagnostics without persisting transcripts or exposing paths in an API response.
      child.stderr.resume();
      child.once("close", code => {
        if (settled) return;
        if (code !== 0) { finish(new LocalSpeechUnavailableError("Local speech synthesis failed.")); return; }
        try { finish(undefined, validateLocalSpeechResult(JSON.parse(Buffer.concat(output).toString("utf8")))); }
        catch { finish(new LocalSpeechUnavailableError("The local speech result could not be verified.")); }
      });
      if (options.signal?.aborted) { onAbort(); return; }
      try { child.stdin.end(JSON.stringify({ text: input.text, language: input.language })); }
      catch { finish(new LocalSpeechUnavailableError("The local speech input could not be delivered.")); }
    });
  } finally { activeSyntheses -= 1; }
}
