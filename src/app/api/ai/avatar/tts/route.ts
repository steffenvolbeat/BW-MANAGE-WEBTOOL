import { NextResponse } from "next/server";
import { requireActiveUser, handleGuardError } from "@/lib/security/guard";
import { enforceRateLimit } from "@/lib/security/rateLimit";
import { parseAvatarSpeechInput, SpeechInputError, synthesizeAvatarSpeech } from "@/lib/avatar/speechSynthesis";

export const runtime = "nodejs";
export const maxDuration = 60;

/** Local neural TTS and phoneme timing from one inference; no cloud service calls. */
export async function POST(request: Request) {
  const limited = enforceRateLimit(request, "ai:avatar-tts", { max: 20, windowMs: 60_000 });
  if (limited) return limited;
  try { await requireActiveUser(); }
  catch (error) { return handleGuardError(error); }

  let input;
  try {
    const raw = await request.text();
    if (raw.length > 16384) return NextResponse.json({ error: "Die Anfrage ist zu groß." }, { status: 413 });
    input = parseAvatarSpeechInput(JSON.parse(raw));
  } catch (error) {
    return NextResponse.json({ error: error instanceof SpeechInputError ? error.message : "Ungültige Anfrage." }, { status: 400 });
  }
  try {
    const result = await synthesizeAvatarSpeech(input, { signal: request.signal });
    if (input.format === "visemes") return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
    return new Response(Uint8Array.from(Buffer.from(result.audioBase64, "base64")), {
      headers: { "Content-Type": result.mimeType, "Cache-Control": "no-store", "X-Avatar-Sync": result.sync },
    });
  } catch (error) {
    if (request.signal.aborted || (error instanceof Error && error.name === "AbortError")) return new Response(null, { status: 499 });
    // Keep text/audio use possible while being explicit that this fallback has no phoneme track.
    return NextResponse.json({
      useBrowserTTS: true,
      text: input.text,
      language: input.language,
      provider: "browser",
      sync: "unavailable",
      visemes: [],
      notice: "Die lokale Stimme ist derzeit nicht verfügbar. Die Ersatzstimme unterstützt hier keine genaue Lippensteuerung.",
    }, { headers: { "Cache-Control": "no-store" } });
  }
}
