import { NextRequest, NextResponse } from "next/server";
import { requireActiveUser, handleGuardError } from "@/lib/security/guard";
import { enforceRateLimit } from "@/lib/security/rateLimit";
import { scopedPrisma } from "@/lib/security/scope";

// ── Typen ────────────────────────────────────────────────────────────────────

interface ContactSummary {
  id: string;
  firstName: string;
  lastName: string;
  company: string | null;
  position: string | null;
  email: string | null;
  linkedIn: string | null;
  xing: string | null;
  contactType: string;
  lastContact: string | null;
  notesText: string | null;
}

interface ApplicationSummary {
  id: string;
  companyName: string;
  position: string;
  status: string;
  location: string;
}

// ── POST – KI-Netzwerk-Analyse ───────────────────────────────────────────────

export async function POST(req: NextRequest) {
  try {
    const rateLimited = enforceRateLimit(req, "network-ai", {
      max: 15,
      windowMs: 60_000,
    });
    if (rateLimited) return rateLimited;

    const user = await requireActiveUser();
    const db = scopedPrisma(user.id);

    const body = await req.json().catch(() => ({}));
    const { action = "analyze", contactId } = body as {
      action?: "analyze" | "recommend" | "letter";
      contactId?: string;
    };

    // Kontakte und Bewerbungen laden
    const [contacts, applications] = await Promise.all([
      db.contact.findMany({
        orderBy: { addedAt: "desc" },
      }),
      db.application.findMany({
        orderBy: { appliedAt: "desc" },
      }),
    ]);

    const contactSummaries: ContactSummary[] = contacts.map((c: any) => ({
      id: c.id,
      firstName: c.firstName,
      lastName: c.lastName,
      company: c.company,
      position: c.position,
      email: c.email,
      linkedIn: c.linkedIn,
      xing: c.xing,
      contactType: c.contactType,
      lastContact: c.lastContact
        ? new Date(c.lastContact).toISOString().split("T")[0]
        : null,
      notesText: c.notesText,
    }));

    const appSummaries: ApplicationSummary[] = applications
      .slice(0, 30)
      .map((a: any) => ({
        id: a.id,
        companyName: a.companyName,
        position: a.position,
        status: a.status,
        location: a.location,
      }));

    // API-Key prüfen
    const apiKey = process.env.ANTHROPIC_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        { error: "ANTHROPIC_API_KEY fehlt in der Server-Konfiguration." },
        { status: 500 }
      );
    }

    let prompt = "";

    if (action === "letter" && contactId) {
      // Empfehlungsschreiben-Generator
      const contact = contactSummaries.find((c) => c.id === contactId);
      if (!contact) {
        return NextResponse.json(
          { error: "Kontakt nicht gefunden." },
          { status: 404 }
        );
      }

      const relatedApps = appSummaries.filter(
        (a) =>
          contact.company &&
          a.companyName.toLowerCase().includes(contact.company.toLowerCase())
      );

      prompt = `Du bist ein professioneller Networking-Berater für Jobsuchende.

KONTAKT:
- Name: ${contact.firstName} ${contact.lastName}
- Firma: ${contact.company || "Unbekannt"}
- Position: ${contact.position || "Unbekannt"}
- Kontakttyp: ${contact.contactType}
- E-Mail: ${contact.email || "Keine"}
- LinkedIn: ${contact.linkedIn || "Kein Profil"}
- Notizen: ${contact.notesText || "Keine"}

BEWERBUNGEN BEI DERSELBEN FIRMA: ${relatedApps.length > 0 ? relatedApps.map((a) => `${a.position} (${a.status})`).join(", ") : "Keine"}

AUFGABE:
Erstelle einen professionellen, persönlichen Nachrichtenentwurf, den der Bewerber an diesen Kontakt senden kann, um:
1. Eine Empfehlung oder interne Weiterleitung zu erbitten
2. Nach offenen Stellen zu fragen
3. Ein informelles Gespräch (Coffee Chat) vorzuschlagen

Gib 2 Varianten:
- **Formell** (E-Mail)
- **Informell** (LinkedIn/Xing Nachricht)

Halte die Nachrichten kurz (max. 150 Wörter pro Variante), authentisch und nicht zu aufdringlich.
Antworte auf Deutsch.`;
    } else if (action === "recommend") {
      prompt = `Du bist ein KI-Networking-Stratege für Jobsuchende.

KONTAKTE DES BENUTZERS (${contactSummaries.length}):
${contactSummaries
  .slice(0, 20)
  .map(
    (c) =>
      `- ${c.firstName} ${c.lastName} | ${c.company || "?"} | ${c.position || "?"} | Typ: ${c.contactType} | Letzter Kontakt: ${c.lastContact || "Nie"}`
  )
  .join("\n")}

AKTIVE BEWERBUNGEN (${appSummaries.length}):
${appSummaries
  .slice(0, 15)
  .map((a) => `- ${a.position} bei ${a.companyName} (${a.status})`)
  .join("\n")}

AUFGABE:
1. Identifiziere die TOP 5 Kontakte, die der Bewerber JETZT ansprechen sollte, und erkläre warum
2. Finde Verbindungen zwischen Kontakten und offenen Bewerbungen (z.B. Kontakt arbeitet bei Firma X, wo eine Bewerbung läuft)
3. Schlage 3 konkrete Networking-Aktionen für diese Woche vor
4. Bewerte das Netzwerk (Stärken/Schwächen) und gib Tipps zum Ausbau

Antworte auf Deutsch. Strukturiere mit Markdown (##, -, **fett**).`;
    } else {
      prompt = `Du bist ein KI-Netzwerk-Analyst für Jobsuchende.

KONTAKTE DES BENUTZERS (${contactSummaries.length} insgesamt):
${contactSummaries
  .slice(0, 20)
  .map(
    (c) =>
      `- ${c.firstName} ${c.lastName} | ${c.company || "?"} | ${c.position || "?"} | Typ: ${c.contactType} | Letzter Kontakt: ${c.lastContact || "Nie"}`
  )
  .join("\n")}

BEWERBUNGEN (${appSummaries.length} insgesamt):
${appSummaries
  .slice(0, 15)
  .map((a) => `- ${a.position} bei ${a.companyName} in ${a.location} (${a.status})`)
  .join("\n")}

AUFGABE:
Erstelle eine umfassende Netzwerk-Analyse:

1. **Netzwerk-Score** (0-100): Bewerte die Qualität und Nutzbarkeit des Netzwerks
2. **Kontakt-Match**: Für jeden Kontakt, der zu einer laufenden Bewerbung passt: "Du kennst [Name] bei [Firma] — nutze diesen Kontakt so: ..."
3. **Vernachlässigte Kontakte**: Kontakte, die lange nicht kontaktiert wurden
4. **Branchenverteilung**: Welche Branchen/Firmen sind gut abgedeckt, wo gibt es Lücken?
5. **3 Quick-Wins**: Sofort umsetzbare Networking-Schritte

Antworte auf Deutsch. Strukturiere mit Markdown.`;
    }

    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "claude-haiku-4-5-20251001",
        max_tokens: 2048,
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
    const aiText = data.content?.[0]?.text || "Keine Antwort erhalten.";

    // Netzwerk-Score aus der Antwort extrahieren
    const scoreMatch = aiText.match(
      /(?:Netzwerk-Score|Score)[:\s]*(\d{1,3})/i
    );
    const networkScore = scoreMatch
      ? Math.min(100, parseInt(scoreMatch[1], 10))
      : null;

    return NextResponse.json({
      analysis: aiText,
      networkScore,
      contactCount: contactSummaries.length,
      applicationCount: appSummaries.length,
      action,
    });
  } catch (error) {
    const guardResponse = handleGuardError(error);
    if (guardResponse) return guardResponse;
    console.error("[network-ai] Fehler:", error);
    return NextResponse.json(
      { error: "Interner Server-Fehler" },
      { status: 500 }
    );
  }
}
