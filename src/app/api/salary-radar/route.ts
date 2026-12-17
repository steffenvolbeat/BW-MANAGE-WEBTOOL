/**
 * Live-Gehaltsradar API
 * POST /api/salary-radar
 * Body: { position, city, country?, yearsXP?, skills?, industry?, desiredSalary? }
 *
 * Gibt zurück: Gehaltsband (Min/Median/Max), Vergleich, Verhandlungstipps
 */
import { NextRequest, NextResponse } from "next/server";
import { requireActiveUser, handleGuardError } from "@/lib/security/guard";
import { enforceRateLimit } from "@/lib/security/rateLimit";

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
    // Rate limiting: 8 Anfragen pro Minute
    const rl = enforceRateLimit(req, "salary-radar", { max: 8, windowMs: 60_000 });
    if (rl) return rl;

    // Auth
    const user = await requireActiveUser();

    const body = await req.json();
    const {
      position,
      city,
      country = "Deutschland",
      yearsXP,
      skills = "",
      industry = "",
      desiredSalary,
    } = body;

    // Validation
    if (!position || typeof position !== "string" || position.length > 200) {
      return NextResponse.json({ error: "position ist erforderlich (max. 200 Zeichen)" }, { status: 400 });
    }
    if (!city || typeof city !== "string" || city.length > 100) {
      return NextResponse.json({ error: "city ist erforderlich (max. 100 Zeichen)" }, { status: 400 });
    }
    if (country && (typeof country !== "string" || country.length > 100)) {
      return NextResponse.json({ error: "country: max. 100 Zeichen" }, { status: 400 });
    }
    if (skills && (typeof skills !== "string" || skills.length > 1000)) {
      return NextResponse.json({ error: "skills: max. 1000 Zeichen" }, { status: 400 });
    }
    if (industry && (typeof industry !== "string" || industry.length > 100)) {
      return NextResponse.json({ error: "industry: max. 100 Zeichen" }, { status: 400 });
    }

    const systemPrompt = `Du bist ein Gehaltsexperte und Arbeitsmarkt-Analyst für den deutschsprachigen Raum (DACH).
Du kennst aktuelle Gehaltsbänder für IT- und andere Positionen in verschiedenen Städten und Regionen.
Basiere deine Schätzungen auf realistischen Marktdaten für 2024/2025.
Antworte AUSSCHLIESSLICH mit validem JSON ohne Codeblock-Formatierung.`;

    const prompt = `Analysiere das Gehaltsniveau für folgende Position:

**Position:** ${position}
**Stadt:** ${city}
**Land:** ${country}
${yearsXP ? `**Berufserfahrung:** ${yearsXP} Jahre` : ""}
${skills ? `**Skills:** ${skills}` : ""}
${industry ? `**Branche:** ${industry}` : ""}
${desiredSalary ? `**Wunschgehalt des Bewerbers:** ${desiredSalary} EUR/Jahr` : ""}

Erstelle eine detaillierte Gehaltsanalyse. Antworte NUR mit validem JSON:
{
  "salaryBand": {
    "min": 0,
    "median": 0,
    "max": 0,
    "currency": "EUR",
    "period": "Jahr"
  },
  "cityFactor": "Beschreibung wie die Stadt das Gehalt beeinflusst",
  "experienceFactor": "Wie Erfahrung das Gehalt beeinflusst",
  "demandLevel": "HIGH|MEDIUM|LOW",
  "demandExplanation": "Erklärung zur Nachfrage",
  "comparison": {
    "desiredVsMarket": "ABOVE|WITHIN|BELOW",
    "percentile": 50,
    "explanation": "Wo liegt das Wunschgehalt im Vergleich zum Markt"
  },
  "negotiationTips": [
    { "tip": "Konkreter Verhandlungstipp", "impact": "HIGH|MEDIUM|LOW" }
  ],
  "bonusFactors": ["Faktoren die das Gehalt steigern können"],
  "industryBenchmark": "Vergleich mit Branchendurchschnitt",
  "trend": "RISING|STABLE|DECLINING",
  "trendExplanation": "Gehaltsentwicklung für diese Position",
  "topPayingCompanies": ["Beispiel-Unternehmen die gut zahlen in der Region"],
  "summary": "Zusammenfassende Empfehlung auf Deutsch"
}`;

    const raw = await callClaude(systemPrompt, prompt);

    let analysis: Record<string, unknown>;
    try {
      const jsonMatch = raw.match(/\{[\s\S]*\}/);
      analysis = jsonMatch ? JSON.parse(jsonMatch[0]) : { raw };
    } catch {
      analysis = { raw, summary: "Analyse konnte nicht geparst werden" };
    }

    return NextResponse.json({
      userId: user.id,
      analysis,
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

    console.error("Salary-radar API error:", err);
    return NextResponse.json({ error: "Interner Fehler" }, { status: 500 });
  }
}
