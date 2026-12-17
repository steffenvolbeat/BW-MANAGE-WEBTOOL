/**
 * Bewerbungs-Autopilot API
 * POST /api/autopilot
 * Body: { jobUrl?, jobTitle, company, location, country?, description?, requirements?, userSkills?, userExperience?, saveApplication? }
 *
 * Generiert: angepasstes Anschreiben + CV-Anpassungsvorschläge
 * Optional: speichert als neue Application in der Datenbank
 */
import { NextRequest, NextResponse } from "next/server";
import { requireActiveUser, handleGuardError } from "@/lib/security/guard";
import { enforceRateLimit } from "@/lib/security/rateLimit";
import { scopedPrisma } from "@/lib/security/scope";

async function callClaude(systemPrompt: string, prompt: string): Promise<string> {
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
      model: "claude-sonnet-4-6",
      max_tokens: 4096,
      messages: [{ role: "user", content: prompt }],
      system: systemPrompt,
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Anthropic API ${res.status}: ${errText.slice(0, 200)}`);
  }

  const data = await res.json();
  return data.content?.[0]?.text ?? "{}";
}

export async function POST(req: NextRequest) {
  try {
    // Rate limiting: 10 Anfragen pro Minute
    const rl = enforceRateLimit(req, "autopilot", { max: 10, windowMs: 60_000 });
    if (rl) return rl;

    // Auth
    const user = await requireActiveUser();

    const body = await req.json();
    const {
      jobUrl,
      jobTitle,
      company,
      location,
      country = "Deutschland",
      description = "",
      requirements = "",
      userSkills = "",
      userExperience = "",
      saveApplication = false,
    } = body;

    // Validation
    if (!jobTitle || typeof jobTitle !== "string" || jobTitle.length > 300) {
      return NextResponse.json({ error: "jobTitle ist erforderlich (max. 300 Zeichen)" }, { status: 400 });
    }
    if (!company || typeof company !== "string" || company.length > 200) {
      return NextResponse.json({ error: "company ist erforderlich (max. 200 Zeichen)" }, { status: 400 });
    }
    if (!location || typeof location !== "string" || location.length > 200) {
      return NextResponse.json({ error: "location ist erforderlich (max. 200 Zeichen)" }, { status: 400 });
    }
    if (description && (typeof description !== "string" || description.length > 5000)) {
      return NextResponse.json({ error: "description: max. 5000 Zeichen" }, { status: 400 });
    }
    if (requirements && (typeof requirements !== "string" || requirements.length > 3000)) {
      return NextResponse.json({ error: "requirements: max. 3000 Zeichen" }, { status: 400 });
    }
    if (userSkills && (typeof userSkills !== "string" || userSkills.length > 2000)) {
      return NextResponse.json({ error: "userSkills: max. 2000 Zeichen" }, { status: 400 });
    }
    if (userExperience && (typeof userExperience !== "string" || userExperience.length > 3000)) {
      return NextResponse.json({ error: "userExperience: max. 3000 Zeichen" }, { status: 400 });
    }

    // System prompt
    const systemPrompt = `Du bist ein erfahrener Bewerbungsberater und Karriere-Coach für den deutschsprachigen Raum.
Du erstellst professionelle, personalisierte Bewerbungsunterlagen.
Du schreibst immer auf Deutsch, professionell aber nicht übertrieben.
Antworte AUSSCHLIESSLICH mit validem JSON ohne Codeblock-Formatierung.`;

    // User prompt
    const prompt = `Erstelle für folgende Stellenanzeige ein vollständiges Bewerbungspaket:

**Stelle:** ${jobTitle}
**Unternehmen:** ${company}
**Standort:** ${location}, ${country}
${jobUrl ? `**Job-URL:** ${jobUrl}` : ""}
${description ? `**Stellenbeschreibung:** ${description}` : ""}
${requirements ? `**Anforderungen:** ${requirements}` : ""}
${userSkills ? `**Fähigkeiten des Bewerbers:** ${userSkills}` : ""}
${userExperience ? `**Berufserfahrung des Bewerbers:** ${userExperience}` : ""}

Erstelle:
1. Ein vollständiges, professionelles Anschreiben (DIN 5008-konform, 4 Absätze)
2. CV-Anpassungsvorschläge: welche Fähigkeiten/Erfahrungen besonders hervorheben
3. Eine Einschätzung der Matching-Quote (0-100%)
4. Konkrete Tipps für diese spezifische Bewerbung

Antworte NUR mit validem JSON:
{
  "coverLetter": {
    "subject": "Betreffzeile",
    "salutation": "Anrede",
    "paragraphs": ["Absatz 1 - Einleitung", "Absatz 2 - Qualifikationen", "Absatz 3 - Motivation", "Absatz 4 - Abschluss"],
    "closing": "Grußformel"
  },
  "cvSuggestions": [
    { "category": "Kategorie (z.B. Skills, Erfahrung, Projekte)", "suggestion": "Konkreter Vorschlag", "priority": "HIGH|MEDIUM|LOW" }
  ],
  "matchScore": 75,
  "matchExplanation": "Kurze Erklärung zum Match-Score",
  "applicationTips": ["Tipp 1", "Tipp 2", "Tipp 3"],
  "keywordsToHighlight": ["Keyword 1", "Keyword 2"],
  "salaryEstimate": "Geschätztes Gehaltsband falls möglich"
}`;

    const raw = await callClaude(systemPrompt, prompt);

    let result: Record<string, unknown>;
    try {
      const jsonMatch = raw.match(/\{[\s\S]*\}/);
      result = jsonMatch ? JSON.parse(jsonMatch[0]) : { raw };
    } catch {
      result = { raw, error: "Antwort konnte nicht geparst werden" };
    }

    // Optional: Save as new Application
    let savedApplication = null;
    if (saveApplication) {
      const db = scopedPrisma(user.id);
      const cl = result.coverLetter as any;
      const coverLetterText = cl?.paragraphs
        ? [cl.subject, cl.salutation, ...cl.paragraphs, cl.closing].filter(Boolean).join("\n\n")
        : "";

      savedApplication = await db.application.create({
        data: {
          companyName: company,
          position: jobTitle,
          location: location,
          country: country,
          isInland: ["Deutschland", "Schweiz", "Österreich"].includes(country),
          status: "APPLIED",
          priority: "MEDIUM",
          jobType: "FULLTIME",
          jobUrl: jobUrl || null,
          coverLetter: coverLetterText || null,
          requirements: requirements || null,
          notesText: `Erstellt via Autopilot am ${new Date().toLocaleDateString("de-DE")}`,
        },
      });
    }

    return NextResponse.json({
      userId: user.id,
      result,
      savedApplication: savedApplication
        ? { id: savedApplication.id, status: savedApplication.status }
        : null,
      generatedAt: new Date().toISOString(),
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);

    if (msg === "UNAUTHORIZED" || msg === "INACTIVE") {
      return NextResponse.json({ error: "Nicht angemeldet" }, { status: 401 });
    }
    if (msg.includes("ANTHROPIC_API_KEY")) {
      return NextResponse.json({ error: "KI nicht verfügbar (API-Key fehlt)" }, { status: 503 });
    }

    console.error("Autopilot API error:", err);
    return NextResponse.json({ error: "Interner Fehler" }, { status: 500 });
  }
}
