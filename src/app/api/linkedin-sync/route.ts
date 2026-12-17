/**
 * LinkedIn / XING Profile Sync API
 * GET  /api/linkedin-sync                → Gespeicherte Social-URLs laden
 * POST /api/linkedin-sync action=save-urls       → LinkedIn & XING URLs speichern
 * POST /api/linkedin-sync action=parse-linkedin  → LinkedIn CSV-Export parsen
 * POST /api/linkedin-sync action=parse-xing      → XING JSON-Export parsen
 * POST /api/linkedin-sync action=import-contacts → Kontakte aus Connections importieren
 * POST /api/linkedin-sync action=import-jobs     → Saved Jobs als Bewerbungen importieren
 * POST /api/linkedin-sync action=analyze         → KI-Profil-Analyse via Claude
 */
import { NextRequest, NextResponse } from "next/server";
import {
  requireActiveUser,
  blockReadOnlyRoles,
  handleGuardError,
} from "@/lib/security/guard";
import { enforceRateLimit } from "@/lib/security/rateLimit";
import { scopedPrisma } from "@/lib/security/scope";

const SYNC_NOTE_TITLE = "__SOCIAL_SYNC_CONFIG__";
const SYNC_NOTE_TAG = "__social_sync__";

/* ─── CSV-Parser ─────────────────────────────────────────────────────────────── */

function parseCSVLine(line: string): string[] {
  const result: string[] = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (ch === "," && !inQuotes) {
      result.push(current.replace(/^"|"$/g, "").trim());
      current = "";
    } else {
      current += ch;
    }
  }
  result.push(current.replace(/^"|"$/g, "").trim());
  return result;
}

function parseCSV(text: string): Record<string, string>[] {
  const lines = text.trim().split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) return [];
  const headers = parseCSVLine(lines[0]);
  return lines.slice(1).map((line) => {
    const values = parseCSVLine(line);
    const row: Record<string, string> = {};
    headers.forEach((h, i) => { row[h] = values[i] ?? ""; });
    return row;
  });
}

/* ─── Claude-Helper ──────────────────────────────────────────────────────────── */

async function callClaude(system: string, prompt: string): Promise<string> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) throw new Error("ANTHROPIC_API_KEY nicht gesetzt");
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
      system,
      messages: [{ role: "user", content: prompt }],
    }),
  });
  if (!res.ok) throw new Error(`Claude ${res.status}: ${await res.text().catch(() => "")}`);
  const data = await res.json();
  return data.content?.[0]?.text ?? "{}";
}

/* ─── GET: Gespeicherte Social-URLs laden ────────────────────────────────────── */

export async function GET() {
  try {
    const user = await requireActiveUser();
    const db = scopedPrisma(user.id);

    const note = await db.note.findFirst({
      where: { userId: user.id, title: SYNC_NOTE_TITLE, tags: { has: SYNC_NOTE_TAG } },
    });

    if (!note) {
      return NextResponse.json({ linkedinUrl: "", xingUrl: "", importStats: null });
    }

    let config: { linkedinUrl?: string; xingUrl?: string; importStats?: unknown } = {};
    try { config = JSON.parse(note.content); } catch { /* leer */ }

    return NextResponse.json({
      linkedinUrl: config.linkedinUrl ?? "",
      xingUrl: config.xingUrl ?? "",
      importStats: config.importStats ?? null,
    });
  } catch (e) {
    const g = handleGuardError(e);
    if (g) return g;
    return NextResponse.json({ error: "Interner Fehler" }, { status: 500 });
  }
}

/* ─── POST: Aktionen ─────────────────────────────────────────────────────────── */

export async function POST(req: NextRequest) {
  try {
    const rl = enforceRateLimit(req, "linkedin-sync", { max: 20, windowMs: 60_000 });
    if (rl) return rl;

    const user = await requireActiveUser();
    const db = scopedPrisma(user.id);
    const body = await req.json();
    const { action } = body;

    /* ── save-urls ────────────────────────────────────────────────────────────── */
    if (action === "save-urls") {
      await blockReadOnlyRoles();
      const { linkedinUrl = "", xingUrl = "" } = body as {
        linkedinUrl?: string;
        xingUrl?: string;
      };

      const existingNote = await db.note.findFirst({
        where: { userId: user.id, title: SYNC_NOTE_TITLE, tags: { has: SYNC_NOTE_TAG } },
      });

      const existing = existingNote
        ? (() => { try { return JSON.parse(existingNote.content); } catch { return {}; } })()
        : {};

      const content = JSON.stringify({
        ...existing,
        linkedinUrl,
        xingUrl,
      });

      if (existingNote) {
        await db.note.update({ where: { id: existingNote.id }, data: { content } });
      } else {
        await db.note.create({
          data: {
            title: SYNC_NOTE_TITLE,
            content,
            tags: [SYNC_NOTE_TAG],
            category: "__system__",
            userId: user.id,
          },
        });
      }

      return NextResponse.json({ ok: true });
    }

    /* ── parse-linkedin ────────────────────────────────────────────────────────── */
    if (action === "parse-linkedin") {
      const {
        profileCsv = "",
        positionsCsv = "",
        educationCsv = "",
        skillsCsv = "",
        connectionsCsv = "",
        savedJobsCsv = "",
      } = body as Record<string, string>;

      const profileRows = parseCSV(profileCsv);
      const pr = profileRows[0] ?? {};

      const workExperience = parseCSV(positionsCsv).map((p) => ({
        company: p["Company Name"] ?? p["Unternehmen"] ?? "",
        title: p["Title"] ?? p["Titel"] ?? "",
        description: (p["Description"] ?? p["Beschreibung"] ?? "").slice(0, 300),
        location: p["Location"] ?? p["Ort"] ?? "",
        startedOn: p["Started On"] ?? p["Von"] ?? "",
        finishedOn: p["Finished On"] ?? p["Bis"] ?? "",
      }));

      const education = parseCSV(educationCsv).map((e) => ({
        school: e["School Name"] ?? e["Schule"] ?? "",
        degree: e["Degree Name"] ?? e["Abschluss"] ?? "",
        startDate: e["Start Date"] ?? e["Von"] ?? "",
        endDate: e["End Date"] ?? e["Bis"] ?? "",
        notes: e["Notes"] ?? e["Notizen"] ?? "",
      }));

      const skillRows = parseCSV(skillsCsv);
      const skills = skillRows
        .map((r) => r["Name"] ?? r["name"] ?? Object.values(r)[0] ?? "")
        .filter(Boolean);

      const connections = parseCSV(connectionsCsv).map((c) => ({
        firstName: c["First Name"] ?? c["Vorname"] ?? "",
        lastName: c["Last Name"] ?? c["Nachname"] ?? "",
        email: c["Email Address"] ?? c["E-Mail-Adresse"] ?? "",
        company: c["Company"] ?? c["Unternehmen"] ?? "",
        position: c["Position"] ?? c["Stelle"] ?? "",
        linkedIn: c["URL"] ?? c["LinkedIn-URL"] ?? "",
        connectedOn: c["Connected On"] ?? c["Verbunden am"] ?? "",
      }));

      const savedJobs = parseCSV(savedJobsCsv).map((j) => ({
        title: j["Job Title"] ?? j["Jobtitel"] ?? j["Title"] ?? Object.values(j)[0] ?? "",
        company: j["Company"] ?? j["Unternehmen"] ?? "",
        location: j["Location"] ?? j["Ort"] ?? "",
        savedOn: j["Saved On"] ?? j["Gespeichert am"] ?? "",
        url: j["URL"] ?? j["Job URL"] ?? "",
      }));

      return NextResponse.json({
        profile: {
          firstName: pr["First Name"] ?? pr["Vorname"] ?? "",
          lastName: pr["Last Name"] ?? pr["Nachname"] ?? "",
          headline: pr["Headline"] ?? pr["Berufsbezeichnung"] ?? "",
          summary: (pr["Summary"] ?? pr["Zusammenfassung"] ?? "").slice(0, 600),
          location: pr["Geo Location"] ?? pr["Standort"] ?? "",
        },
        workExperience,
        education,
        skills,
        connections,
        savedJobs,
        stats: {
          workCount: workExperience.length,
          eduCount: education.length,
          skillCount: skills.length,
          connectionCount: connections.length,
          jobCount: savedJobs.length,
        },
      });
    }

    /* ── parse-xing ────────────────────────────────────────────────────────────── */
    if (action === "parse-xing") {
      const { jsonText = "" } = body as { jsonText?: string };
      let x: Record<string, unknown> = {};
      try { x = JSON.parse(jsonText); } catch {
        return NextResponse.json({ error: "Ungültiges JSON" }, { status: 400 });
      }

      const person = (x.user ?? x.profile ?? x) as Record<string, unknown>;
      const exp = (person.professional_experience ?? {}) as Record<string, unknown>;
      const edu = (person.educational_background ?? {}) as Record<string, unknown>;

      const firstName = String(person.first_name ?? person.vorname ?? "");
      const lastName = String(person.last_name ?? person.nachname ?? "");
      const primary = (exp.primary_company ?? {}) as Record<string, unknown>;
      const headline = String(primary.title ?? person.position ?? "");
      const summary = String(person.haves ?? person.about ?? "");
      const location = String(person.city ?? person.location ?? "");

      const rawJobs = Array.isArray(exp.companies)
        ? (exp.companies as Record<string, unknown>[])
        : [];
      const workExperience = rawJobs.map((j) => ({
        company: String(j.name ?? ""),
        title: String(j.title ?? ""),
        description: String(j.description ?? "").slice(0, 300),
        location: String(j.city ?? ""),
        startedOn: String(j.begin_date ?? ""),
        finishedOn: String(j.end_date ?? ""),
      }));

      const rawEdu = Array.isArray(edu.schools) ? (edu.schools as Record<string, unknown>[]) : [];
      const education = rawEdu.map((e) => ({
        school: String(e.name ?? ""),
        degree: String(e.degree ?? ""),
        startDate: String(e.begin_date ?? ""),
        endDate: String(e.end_date ?? ""),
        notes: String(e.subject ?? ""),
      }));

      const havesArr = person.haves_array;
      const skills = Array.isArray(havesArr)
        ? (havesArr as string[])
        : String(person.haves ?? "")
            .split(",")
            .map((s: string) => s.trim())
            .filter(Boolean);

      return NextResponse.json({
        profile: { firstName, lastName, headline, summary, location },
        workExperience,
        education,
        skills,
        connections: [],
        savedJobs: [],
        stats: {
          workCount: workExperience.length,
          eduCount: education.length,
          skillCount: skills.length,
          connectionCount: 0,
          jobCount: 0,
        },
      });
    }

    /* ── import-contacts ─────────────────────────────────────────────────────── */
    if (action === "import-contacts") {
      await blockReadOnlyRoles();
      const { connections = [] } = body as {
        connections: {
          firstName: string;
          lastName: string;
          email?: string;
          company?: string;
          position?: string;
          linkedIn?: string;
        }[];
      };

      if (!connections.length) {
        return NextResponse.json({ error: "Keine Kontakte übergeben" }, { status: 400 });
      }

      const batch = connections.slice(0, 200);
      let imported = 0;
      let skipped = 0;

      for (const c of batch) {
        if (!c.firstName && !c.lastName) { skipped++; continue; }
        try {
          await db.contact.create({
            data: {
              firstName: c.firstName || "-",
              lastName: c.lastName || "",
              email: c.email || null,
              company: c.company || null,
              position: c.position || null,
              linkedIn: c.linkedIn || null,
              source: "LinkedIn Import",
              contactType: "RECRUITER",
              userId: user.id,
              tags: ["LinkedIn"],
            },
          });
          imported++;
        } catch {
          skipped++;
        }
      }

      // Import-Stats in Note aktualisieren
      const statsNote = await db.note.findFirst({
        where: { userId: user.id, title: SYNC_NOTE_TITLE, tags: { has: SYNC_NOTE_TAG } },
      });
      if (statsNote) {
        let cfg: Record<string, unknown> = {};
        try { cfg = JSON.parse(statsNote.content); } catch { /* leer */ }
        cfg.importStats = { ...(cfg.importStats as Record<string, unknown> ?? {}), contacts: { imported, skipped } };
        await db.note.update({ where: { id: statsNote.id }, data: { content: JSON.stringify(cfg) } });
      }

      return NextResponse.json({ ok: true, imported, skipped });
    }

    /* ── import-jobs ─────────────────────────────────────────────────────────── */
    if (action === "import-jobs") {
      await blockReadOnlyRoles();
      const { jobs = [] } = body as {
        jobs: { title: string; company: string; location?: string; url?: string }[];
      };

      if (!jobs.length) {
        return NextResponse.json({ error: "Keine Jobs übergeben" }, { status: 400 });
      }

      const batch = jobs.slice(0, 100);
      let imported = 0;
      let skipped = 0;

      for (const j of batch) {
        if (!j.title || !j.company) { skipped++; continue; }
        try {
          await db.application.create({
            data: {
              companyName: j.company,
              position: j.title,
              location: j.location || "Unbekannt",
              country: "Deutschland",
              isInland: true,
              status: "SAVED",
              notesText: j.url
                ? `LinkedIn Job-URL: ${j.url}`
                : "Importiert aus LinkedIn Saved Jobs",
              userId: user.id,
            },
          });
          imported++;
        } catch {
          skipped++;
        }
      }

      // Import-Stats aktualisieren
      const statsNote = await db.note.findFirst({
        where: { userId: user.id, title: SYNC_NOTE_TITLE, tags: { has: SYNC_NOTE_TAG } },
      });
      if (statsNote) {
        let cfg: Record<string, unknown> = {};
        try { cfg = JSON.parse(statsNote.content); } catch { /* leer */ }
        cfg.importStats = { ...(cfg.importStats as Record<string, unknown> ?? {}), jobs: { imported, skipped } };
        await db.note.update({ where: { id: statsNote.id }, data: { content: JSON.stringify(cfg) } });
      }

      return NextResponse.json({ ok: true, imported, skipped });
    }

    /* ── analyze ─────────────────────────────────────────────────────────────── */
    if (action === "analyze") {
      const rl2 = enforceRateLimit(req, "linkedin-sync-analyze", { max: 5, windowMs: 60_000 });
      if (rl2) return rl2;

      const {
        profile = {},
        workExperience = [],
        education = [],
        skills = [],
        source = "LinkedIn",
      } = body as {
        profile: { firstName?: string; lastName?: string; headline?: string; summary?: string; location?: string };
        workExperience: { title: string; company: string; startedOn: string; finishedOn: string }[];
        education: { degree: string; school: string }[];
        skills: string[];
        source?: string;
      };

      const profileText = `
Name: ${profile.firstName ?? ""} ${profile.lastName ?? ""}
Headline: ${profile.headline ?? "–"}
Standort: ${profile.location ?? "–"}
Zusammenfassung: ${profile.summary ?? "–"}

Berufserfahrung (${workExperience.length} Einträge):
${workExperience
  .slice(0, 5)
  .map((w) => `  - ${w.title} @ ${w.company} (${w.startedOn} – ${w.finishedOn || "heute"})`)
  .join("\n") || "  (keine)"}

Ausbildung (${education.length}):
${education
  .slice(0, 3)
  .map((e) => `  - ${e.degree} @ ${e.school}`)
  .join("\n") || "  (keine)"}

Skills (${skills.length}): ${skills.slice(0, 20).join(", ") || "–"}
Plattform: ${source}
`.trim();

      const systemPrompt = `Du bist ein erfahrener Karriere-Coach und ${source}-Profil-Optimierer.
Analysiere das berufliche Profil und gib präzise, umsetzbare Verbesserungsvorschläge auf Deutsch.
Antworte AUSSCHLIESSLICH als valides JSON ohne Markdown-Code-Fences.

Format:
{
  "score": <1-100>,
  "scoreLabel": "Schwach|Ausbaufähig|Gut|Stark|Excellent",
  "summary": "<2-3 Sätze Gesamtbewertung>",
  "strengths": ["<Stärke 1>", "<Stärke 2>", "<Stärke 3>"],
  "weaknesses": ["<Schwäche 1>", "<Schwäche 2>"],
  "quickWins": [
    {"action": "<Konkrete Aktion>", "impact": "Hoch|Mittel|Gering", "effort": "Klein|Mittel|Groß"}
  ],
  "headlineOptimized": "<Optimierte Headline>",
  "keywordsToAdd": ["<Keyword 1>", "<Keyword 2>", "<Keyword 3>"],
  "networkingTip": "<Spezifischer Networking-Tipp>",
  "nextStep": "<Wichtigste nächste Aktion>"
}`;

      const raw = await callClaude(systemPrompt, profileText);

      let analysis: unknown;
      try {
        const match = raw.match(/\{[\s\S]*\}/);
        analysis = JSON.parse(match ? match[0] : raw);
      } catch {
        analysis = {
          score: 0,
          scoreLabel: "Fehler",
          summary: "Analyse konnte nicht geparst werden.",
          strengths: [],
          weaknesses: [],
          quickWins: [],
          keywordsToAdd: [],
        };
      }

      return NextResponse.json({ analysis });
    }

    return NextResponse.json({ error: `Unbekannte Aktion: ${action}` }, { status: 400 });
  } catch (e) {
    return handleGuardError(e);
  }
}
