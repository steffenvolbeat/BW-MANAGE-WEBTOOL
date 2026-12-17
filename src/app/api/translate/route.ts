import { NextRequest, NextResponse } from "next/server";
import { requireActiveUser, handleGuardError } from "@/lib/security/guard";
import { enforceRateLimit } from "@/lib/security/rateLimit";

export const revalidate = 0;

/* ── Unterstützte Sprachen & kulturelle Hinweise ──────────────────────── */

const LANGUAGE_CONFIG: Record<string, { name: string; locale: string; culturalNotes: string }> = {
  de: {
    name: "Deutsch",
    locale: "de-DE",
    culturalNotes: `Deutsche Bewerbungskultur:
- Formeller Ton, Siezen durchgängig
- Lebenslauf mit Foto, Geburtsdatum, Familienstand üblich
- DIN-5008 Format für Anschreiben
- "Sehr geehrte Damen und Herren" als Anrede
- Zeugnisse und Referenzen werden erwartet
- Gehaltsvorstellungen im Anschreiben nennen`,
  },
  en: {
    name: "Englisch",
    locale: "en-US",
    culturalNotes: `US/UK Bewerbungskultur:
- Kein Foto, kein Geburtsdatum, kein Familienstand (Anti-Diskriminierung)
- "Cover Letter" statt Anschreiben, kürzer und direkter
- "Resume" (US) max 1 Seite, "CV" (UK) kann länger sein
- Action Verbs am Satzanfang: "Led", "Managed", "Developed"
- Keine Zeugnisse, stattdessen "References available upon request"
- Salary expectations werden NICHT im Cover Letter genannt`,
  },
  fr: {
    name: "Französisch",
    locale: "fr-FR",
    culturalNotes: `Französische Bewerbungskultur:
- "Lettre de motivation" handschriftlich war früher üblich, heute digital
- Foto im CV ist verbreitet
- Formeller Ton: "Madame, Monsieur" als Anrede
- Abschlussformel: "Veuillez agréer l'expression de mes salutations distinguées"
- Diplome und Grandes Écoles haben hohen Stellenwert
- Persönliche Daten (Nationalität) oft im CV`,
  },
  it: {
    name: "Italienisch",
    locale: "it-IT",
    culturalNotes: `Italienische Bewerbungskultur:
- "Lettera di presentazione" formell
- Foto im CV üblich
- "Egregio/a Dottore/Dottoressa" als Anrede (akademische Titel wichtig)
- Persönliche Beziehungen (raccomandazione) spielen eine Rolle
- EU-Lebenslauf-Format (Europass) verbreitet
- Datenschutzerklärung ("Autorizzo il trattamento dei dati personali") am CV-Ende`,
  },
  es: {
    name: "Spanisch",
    locale: "es-ES",
    culturalNotes: `Spanische Bewerbungskultur:
- "Carta de presentación" formell
- Foto im CV verbreitet
- "Estimado/a Señor/a" als Anrede
- Persönliche Daten inkl. DNI (Personalausweis-Nr.) manchmal im CV
- Europass-Format verbreitet
- Zwei Nachnamen (apellidos) verwenden`,
  },
};

/* ── POST: Übersetzung + kulturelle Anpassung ─────────────────────────── */

export async function POST(req: NextRequest) {
  try {
    const user = await requireActiveUser();

    const rateErr = enforceRateLimit(req, "translate", { max: 10, windowMs: 60_000 });
    if (rateErr) return rateErr;

    const body = await req.json();
    const { text, targetLang, documentType } = body as {
      text?: string;
      targetLang?: string;
      documentType?: "cover_letter" | "cv" | "general";
    };

    if (!text || typeof text !== "string" || text.trim().length < 10) {
      return NextResponse.json(
        { error: "Text muss mindestens 10 Zeichen lang sein." },
        { status: 400 }
      );
    }

    if (!targetLang || !LANGUAGE_CONFIG[targetLang]) {
      return NextResponse.json(
        { error: `Ungültige Zielsprache. Erlaubt: ${Object.keys(LANGUAGE_CONFIG).join(", ")}` },
        { status: 400 }
      );
    }

    const langConfig = LANGUAGE_CONFIG[targetLang];
    const docLabel =
      documentType === "cover_letter"
        ? "Anschreiben/Cover Letter"
        : documentType === "cv"
        ? "Lebenslauf/CV"
        : "Allgemeiner Bewerbungstext";

    const systemPrompt = `Du bist ein professioneller Übersetzer und Kulturberater für internationale Bewerbungen. Du übersetzt Bewerbungsdokumente nicht nur sprachlich, sondern passt sie auch kulturell an die Gepflogenheiten des Ziellandes an.`;

    const prompt = `Übersetze und passe den folgenden ${docLabel} kulturell an die Zielsprache "${langConfig.name}" an.

KULTURELLE ANPASSUNGSREGELN für ${langConfig.name}:
${langConfig.culturalNotes}

WICHTIGE REGELN:
1. Übersetze den gesamten Text in ${langConfig.name}
2. Passe Format, Ton und Struktur an die Zielkultur an
3. Entferne oder ergänze kulturspezifische Elemente (z.B. Foto-Hinweis, Datenschutzerklärung)
4. Behalte den inhaltlichen Kern bei, aber passe die Formulierungen an
5. Verwende die in ${langConfig.name} üblichen Bewerbungsfloskeln und -formeln
6. Gib NUR die Übersetzung zurück, KEINE Erklärungen oder Kommentare

ORIGINALTEXT:
${text}

ÜBERSETZUNG in ${langConfig.name}:`;

    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "x-api-key": process.env.ANTHROPIC_API_KEY!,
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

    if (!res.ok) {
      const errBody = await res.text();
      console.error("Anthropic API error:", res.status, errBody);
      return NextResponse.json({ error: "Übersetzung fehlgeschlagen" }, { status: 502 });
    }

    const data = await res.json();
    const translation = data?.content?.[0]?.text ?? "";

    return NextResponse.json({
      original: text,
      translation,
      targetLang,
      targetLangName: langConfig.name,
      documentType: documentType ?? "general",
    });
  } catch (err) {
    return handleGuardError(err);
  }
}

/* ── GET: Verfügbare Sprachen ─────────────────────────────────────────── */

export async function GET() {
  try {
    await requireActiveUser();

    const languages = Object.entries(LANGUAGE_CONFIG).map(([code, cfg]) => ({
      code,
      name: cfg.name,
    }));

    return NextResponse.json({ languages });
  } catch (err) {
    return handleGuardError(err);
  }
}
