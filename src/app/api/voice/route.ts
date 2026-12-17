import { NextRequest, NextResponse } from "next/server";
import { requireActiveUser, handleGuardError } from "@/lib/security/guard";
import { enforceRateLimit } from "@/lib/security/rateLimit";
import { scopedPrisma } from "@/lib/security/scope";

// ── POST – Voice-Intent-Erkennung & Antwort ──────────────────────────────────

export async function POST(req: NextRequest) {
  try {
    const rateLimited = enforceRateLimit(req, "voice-ai", {
      max: 20,
      windowMs: 60_000,
    });
    if (rateLimited) return rateLimited;

    const user = await requireActiveUser();
    const db = scopedPrisma(user.id);

    const body = await req.json().catch(() => ({}));
    const { transcript } = body as { transcript?: string };

    if (!transcript || typeof transcript !== "string" || transcript.trim().length === 0) {
      return NextResponse.json(
        { error: "Kein Transkript empfangen." },
        { status: 400 }
      );
    }

    const cleanTranscript = transcript.trim().slice(0, 500);

    // Kontextdaten laden für intelligente Antworten
    const [applications, contacts, notes] = await Promise.all([
      db.application.findMany({
        orderBy: { appliedAt: "desc" },
      }),
      db.contact.findMany({
        orderBy: { addedAt: "desc" },
      }),
      db.note.findMany({
        orderBy: { createdAt: "desc" },
      }),
    ]);

    // Kompakte Zusammenfassung für den Kontext
    const appSummary = applications.slice(0, 20).map((a: any) => ({
      company: a.companyName,
      position: a.position,
      status: a.status,
      location: a.location,
      appliedAt: new Date(a.appliedAt).toISOString().split("T")[0],
    }));

    const contactSummary = contacts.slice(0, 15).map((c: any) => ({
      name: `${c.firstName} ${c.lastName}`,
      company: c.company,
      position: c.position,
      type: c.contactType,
    }));

    const noteSummary = notes.slice(0, 10).map((n: any) => ({
      title: n.title,
      category: n.category,
      createdAt: new Date(n.createdAt).toISOString().split("T")[0],
    }));

    // Statistiken berechnen
    const stats = {
      totalApplications: applications.length,
      byStatus: {} as Record<string, number>,
      byLocation: {} as Record<string, number>,
      totalContacts: contacts.length,
      totalNotes: notes.length,
    };

    for (const app of applications) {
      const a = app as any;
      stats.byStatus[a.status] = (stats.byStatus[a.status] || 0) + 1;
      const loc = a.location || "Unbekannt";
      stats.byLocation[loc] = (stats.byLocation[loc] || 0) + 1;
    }

    const apiKey = process.env.ANTHROPIC_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        { error: "ANTHROPIC_API_KEY fehlt in der Server-Konfiguration." },
        { status: 500 }
      );
    }

    const prompt = `Du bist ein Sprach-Assistent für eine Bewerbungsmanagement-App.
Der Benutzer hat per Spracheingabe folgenden Befehl gegeben:

"${cleanTranscript}"

KONTEXT - Bewerbungsdaten des Benutzers:
- Gesamte Bewerbungen: ${stats.totalApplications}
- Nach Status: ${JSON.stringify(stats.byStatus)}
- Nach Standort: ${JSON.stringify(stats.byLocation)}
- Gesamte Kontakte: ${stats.totalContacts}
- Gesamte Notizen: ${stats.totalNotes}

BEWERBUNGEN (letzte 20):
${appSummary.map((a: { position: string; company: string; location: string; status: string; appliedAt: string }) => `- ${a.position} bei ${a.company} in ${a.location} (${a.status}, ${a.appliedAt})`).join("\n")}

KONTAKTE (letzte 15):
${contactSummary.map((c: { name: string; company?: string; position?: string; type: string }) => `- ${c.name} | ${c.company || "?"} | ${c.position || "?"} (${c.type})`).join("\n")}

NOTIZEN (letzte 10):
${noteSummary.map((n: { title: string; category: string; createdAt: string }) => `- "${n.title}" (${n.category}, ${n.createdAt})`).join("\n")}

AUFGABE:
1. Erkenne den Intent des Benutzers
2. Beantworte die Frage/den Befehl basierend auf den realen Daten
3. Gib eine natürliche, gesprochene Antwort (kurz, max. 3-4 Sätze)
4. Wenn der Benutzer eine Aktion wünscht (z.B. "Erstelle eine Notiz"), beschreibe was zu tun wäre

Antworte im folgenden JSON-Format (NUR JSON, kein Markdown):
{
  "intent": "query|action|info|unknown",
  "intentLabel": "Kurze Beschreibung des erkannten Intents",
  "response": "Die gesprochene Antwort an den Benutzer",
  "data": null oder relevante Daten als Array/Objekt,
  "suggestedAction": null oder { "type": "navigate|create|search", "target": "URL oder Beschreibung" }
}`;

    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "claude-haiku-4-5-20251001",
        max_tokens: 1024,
        messages: [{ role: "user", content: prompt }],
      }),
    });

    if (!res.ok) {
      const detail = await res.text();
      return NextResponse.json(
        {
          error: "KI-Aufruf fehlgeschlagen",
          detail: detail.slice(0, 300),
        },
        { status: 500 }
      );
    }

    const data = (await res.json()) as {
      content?: { text?: string }[];
    };
    const aiText = data.content?.[0]?.text || "";

    // JSON aus der Antwort parsen
    let parsed: any = null;
    try {
      // Versuche direktes JSON-Parsing
      parsed = JSON.parse(aiText);
    } catch {
      // Versuche JSON aus Markdown-Block zu extrahieren
      const jsonMatch = aiText.match(/```(?:json)?\s*([\s\S]*?)```/);
      if (jsonMatch) {
        try {
          parsed = JSON.parse(jsonMatch[1]);
        } catch {
          // Fallback
        }
      }
    }

    if (!parsed) {
      // Fallback wenn kein JSON geparst werden konnte
      parsed = {
        intent: "info",
        intentLabel: "Allgemeine Antwort",
        response: aiText.slice(0, 500),
        data: null,
        suggestedAction: null,
      };
    }

    return NextResponse.json({
      transcript: cleanTranscript,
      ...parsed,
    });
  } catch (error) {
    const guardResponse = handleGuardError(error);
    if (guardResponse) return guardResponse;
    console.error("[voice] Fehler:", error);
    return NextResponse.json(
      { error: "Interner Server-Fehler" },
      { status: 500 }
    );
  }
}
