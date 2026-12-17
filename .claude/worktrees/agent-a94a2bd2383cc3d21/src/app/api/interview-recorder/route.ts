/**
 * Interview-Recorder API
 * POST /api/interview-recorder
 * Analysiert Interview-Transkripte mit KI
 */
import { NextRequest, NextResponse } from "next/server";
import { requireActiveUser, handleGuardError } from "@/lib/security/guard";
import { enforceRateLimit } from "@/lib/security/rateLimit";

async function callClaude(prompt: string, systemPrompt: string): Promise<string> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) throw new Error("ANTHROPIC_API_KEY not set");

  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: "claude-haiku-4-5-20251001",
      max_tokens: 4096,
      messages: [{ role: "user", content: prompt }],
      system: systemPrompt,
    }),
  });

  if (!res.ok) throw new Error(`Anthropic ${res.status}`);
  const data = await res.json();
  return data.content?.[0]?.text ?? "{}";
}

export async function POST(request: NextRequest) {
  const rl = enforceRateLimit(request, "interview-recorder", { max: 10, windowMs: 60_000 });
  if (rl) return rl;

  try {
    const user = await requireActiveUser();
    const body = await request.json();

    const { transcript, position, company } = body;

    if (!transcript || typeof transcript !== "string" || transcript.trim().length < 50) {
      return NextResponse.json(
        { error: "Bitte ein Transkript mit mindestens 50 Zeichen eingeben." },
        { status: 400 }
      );
    }

    const systemPrompt = `Du bist ein erfahrener Interview-Coach und Karriereberater. Du analysierst Interview-Transkripte und gibst detailliertes, konstruktives Feedback auf Deutsch. Antworte IMMER und AUSSCHLIESSLICH mit validem JSON.`;

    const prompt = `Analysiere dieses Interview-Transkript${company ? ` bei ${company}` : ""}${position ? ` für die Position "${position}"` : ""}:

---
${transcript.slice(0, 8000)}
---

Analysiere das Transkript umfassend. Antworte NUR mit validem JSON:
{
  "overallScore": 1-10,
  "scoreLabel": "Bewertungslabel (z.B. Gut, Sehr gut, Ausbaufähig)",
  "talkRatio": {
    "applicant": 0-100,
    "interviewer": 0-100,
    "assessment": "Bewertung des Gesprächsanteils (ideal ist 60-70% Bewerber)"
  },
  "strengths": [
    {
      "topic": "Thema/Frage",
      "quote": "Relevantes Zitat aus dem Transkript",
      "reason": "Warum das eine gute Antwort war"
    }
  ],
  "improvements": [
    {
      "topic": "Thema/Frage",
      "issue": "Was nicht optimal war",
      "suggestion": "Konkreter Verbesserungsvorschlag",
      "exampleAnswer": "Beispiel für eine bessere Antwort"
    }
  ],
  "fillerWords": {
    "total": 0,
    "details": [
      { "word": "ähm", "count": 5 },
      { "word": "also", "count": 3 }
    ],
    "assessment": "Bewertung der Füllwort-Nutzung"
  },
  "keyTopics": ["Thema 1", "Thema 2"],
  "bodyLanguageTips": ["Tipp 1 basierend auf Sprachmustern"],
  "starMethodUsage": {
    "used": true,
    "assessment": "Bewertung der STAR-Methodik-Nutzung"
  },
  "questionQuality": {
    "askedQuestions": true,
    "assessment": "Bewertung der gestellten Rückfragen"
  },
  "summary": "Zusammenfassung des Gesprächsverlaufs (3-4 Sätze)",
  "nextSteps": ["Empfohlene nächste Schritte"],
  "overallFeedback": "Ausführliches Gesamtfeedback (5-6 Sätze)"
}

Hinweise:
- Zähle Füllwörter wie "ähm", "äh", "also", "quasi", "sozusagen", "halt", "irgendwie", "naja", "gewissermaßen"
- Bewerte den Gesprächsanteil: 60-70% Bewerber ist ideal
- Identifiziere STAR-Methodik (Situation, Task, Action, Result)
- Gib konkrete, umsetzbare Verbesserungsvorschläge`;

    const raw = await callClaude(prompt, systemPrompt);
    let analysis: Record<string, unknown>;
    try {
      const jsonMatch = raw.match(/\{[\s\S]*\}/);
      analysis = jsonMatch ? JSON.parse(jsonMatch[0]) : { raw };
    } catch {
      analysis = { raw, summary: "Analyse konnte nicht geparst werden" };
    }

    return NextResponse.json({
      analysis,
      analyzedAt: new Date().toISOString(),
      transcriptLength: transcript.length,
    });
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    if (msg === "UNAUTHORIZED" || msg === "INACTIVE") {
      return NextResponse.json({ error: "Nicht angemeldet" }, { status: 401 });
    }
    if (msg.includes("ANTHROPIC_API_KEY")) {
      return NextResponse.json({ error: "KI-Analyse nicht verfügbar (API-Key fehlt)" }, { status: 503 });
    }
    console.error("Interview-recorder error:", e);
    return NextResponse.json({ error: "Interner Fehler" }, { status: 500 });
  }
}
