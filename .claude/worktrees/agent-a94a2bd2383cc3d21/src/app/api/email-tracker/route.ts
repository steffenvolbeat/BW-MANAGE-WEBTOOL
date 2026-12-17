/**
 * E-Mail-Tracker API
 * POST /api/email-tracker
 * Analysiert eingefügte E-Mail-Texte und erkennt Bewerbungsstatus
 *
 * POST /api/email-tracker?action=update-status
 * Aktualisiert den Status einer verknüpften Bewerbung
 */
import { NextRequest, NextResponse } from "next/server";
import { requireActiveUser, handleGuardError } from "@/lib/security/guard";
import { enforceRateLimit } from "@/lib/security/rateLimit";
import { prisma } from "@/lib/database";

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
  const rl = enforceRateLimit(request, "email-tracker", { max: 15, windowMs: 60_000 });
  if (rl) return rl;

  try {
    const user = await requireActiveUser();
    const body = await request.json();

    const { searchParams } = new URL(request.url);
    const action = searchParams.get("action");

    // --- Action: Status einer Bewerbung aktualisieren ---
    if (action === "update-status") {
      const { applicationId, newStatus, nextDate, notes } = body;
      if (!applicationId || !newStatus) {
        return NextResponse.json({ error: "applicationId und newStatus erforderlich" }, { status: 400 });
      }

      // Prüfe ob Bewerbung dem User gehört
      const app = await prisma.application.findFirst({
        where: { id: applicationId, userId: user.id },
      });
      if (!app) {
        return NextResponse.json({ error: "Bewerbung nicht gefunden" }, { status: 404 });
      }

      // Status-Mapping: E-Mail-Typ → ApplicationStatus
      const STATUS_MAP: Record<string, string> = {
        ABSAGE: "REJECTED",
        EINLADUNG: "INTERVIEW_SCHEDULED",
        ANGEBOT: "OFFER_RECEIVED",
        ZWISCHENBESCHEID: "REVIEWED",
        RUECKMELDUNG: "REVIEWED",
      };

      const mappedStatus = STATUS_MAP[newStatus] ?? newStatus;

      const updateData: Record<string, unknown> = {
        status: mappedStatus,
      };

      // responseAt setzen wenn Absage oder Angebot
      if (["REJECTED", "OFFER_RECEIVED"].includes(mappedStatus)) {
        updateData.responseAt = new Date();
      }

      // Notiz aktualisieren falls vorhanden
      if (notes) {
        updateData.notesText = app.notesText ? `${app.notesText}\n\n--- E-Mail-Update ---\n${notes}` : `--- E-Mail-Update ---\n${notes}`;
      }

      await prisma.application.update({
        where: { id: applicationId },
        data: updateData,
      });

      return NextResponse.json({
        success: true,
        applicationId,
        newStatus: mappedStatus,
        message: `Status auf "${mappedStatus}" aktualisiert`,
      });
    }

    // --- Haupt-Action: E-Mail analysieren ---
    const { emailText } = body;
    if (!emailText || typeof emailText !== "string" || emailText.trim().length < 10) {
      return NextResponse.json({ error: "Bitte einen E-Mail-Text mit mindestens 10 Zeichen eingeben." }, { status: 400 });
    }

    // Bewerbungen des Users laden für Matching
    const applications = await prisma.application.findMany({
      where: { userId: user.id },
      select: {
        id: true,
        companyName: true,
        position: true,
        status: true,
        appliedAt: true,
      },
      orderBy: { appliedAt: "desc" },
      take: 100,
    });

    const appList = applications.map((a) => `${a.id} | ${a.companyName} | ${a.position} | ${a.status}`).join("\n");

    const systemPrompt = `Du bist ein Experte für die Analyse von Bewerbungs-E-Mails im deutschsprachigen Raum. Du analysierst E-Mail-Texte und extrahierst strukturierte Informationen. Antworte IMMER und AUSSCHLIESSLICH mit validem JSON.`;

    const prompt = `Analysiere diese E-Mail im Kontext einer Bewerbung:

---
${emailText.slice(0, 3000)}
---

Vorhandene Bewerbungen des Benutzers (ID | Firma | Position | Status):
${appList || "Keine Bewerbungen vorhanden"}

Antworte NUR mit validem JSON in diesem Format:
{
  "type": "ABSAGE" | "EINLADUNG" | "RUECKMELDUNG" | "ZWISCHENBESCHEID" | "ANGEBOT",
  "company": "Firmenname aus der E-Mail",
  "position": "Position falls erkennbar oder null",
  "sentiment": "POSITIV" | "NEGATIV" | "NEUTRAL",
  "sentimentScore": 0-100,
  "nextStepDate": "YYYY-MM-DD falls ein Datum für nächsten Schritt erkennbar, sonst null",
  "nextStepDescription": "Beschreibung des nächsten Schritts falls vorhanden",
  "summary": "Kurze Zusammenfassung auf Deutsch (2-3 Sätze)",
  "keyPoints": ["Wichtiger Punkt 1", "Punkt 2"],
  "matchedApplicationId": "ID der passenden Bewerbung oder null",
  "matchedApplicationName": "Firma + Position der passenden Bewerbung oder null",
  "suggestedAction": "Empfohlene nächste Aktion für den Bewerber",
  "tone": "formell" | "freundlich" | "standardisiert" | "persoenlich",
  "urgency": "HOCH" | "MITTEL" | "NIEDRIG"
}`;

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
      applicationCount: applications.length,
      analyzedAt: new Date().toISOString(),
    });
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    if (msg === "UNAUTHORIZED" || msg === "INACTIVE") {
      return NextResponse.json({ error: "Nicht angemeldet" }, { status: 401 });
    }
    if (msg.includes("ANTHROPIC_API_KEY")) {
      return NextResponse.json({ error: "KI-Analyse nicht verfügbar (API-Key fehlt)" }, { status: 503 });
    }
    console.error("Email-tracker error:", e);
    return NextResponse.json({ error: "Interner Fehler" }, { status: 500 });
  }
}
