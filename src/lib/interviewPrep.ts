/**
 * FEATURE 9: INTERVIEW-VORBEREITUNGS-TIMELINE
 *
 * Erzeugt aus einem Interview-Termin automatisch eine Aufgabenliste mit
 * fester Rückwärtsplanung: D-7 Recherche, D-3 Fragen, D-1 Test-Call,
 * D-0 Checkliste.
 */

export interface PrepTemplate {
  offsetDays: number;
  title: string;
  description: string;
}

/** Aufgaben-Vorlagen je Interview-Typ. */
export const PREP_TEMPLATES: PrepTemplate[] = [
  // ── D-7: Recherche ──────────────────────────────────────────────────────────
  {
    offsetDays: 7,
    title: "Unternehmen recherchieren",
    description:
      "Website, Produkte, Geschäftsmodell, letzte Pressemeldungen und Finanzlage durchgehen. Notiere 3 Dinge, die dich konkret begeistern.",
  },
  {
    offsetDays: 7,
    title: "Stellenanzeige Satz für Satz analysieren",
    description:
      "Jede Anforderung mit einem konkreten Beispiel aus deinem Lebenslauf belegen. Lücken identifizieren und Gegenargument vorbereiten.",
  },
  {
    offsetDays: 7,
    title: "Gesprächspartner identifizieren",
    description:
      "Namen und Rollen der Interviewer auf LinkedIn/XING nachsehen – gemeinsame Themen und beruflicher Hintergrund.",
  },
  // ── D-3: Fragen & Storys ────────────────────────────────────────────────────
  {
    offsetDays: 3,
    title: "STAR-Storys ausformulieren",
    description:
      "Mindestens 5 Situationen nach STAR (Situation, Task, Action, Result) aufschreiben – inklusive messbarer Ergebnisse.",
  },
  {
    offsetDays: 3,
    title: "Eigene Rückfragen vorbereiten",
    description:
      "5–7 kluge Fragen zu Team, Technologie-Stack, Onboarding, Erfolgsmessung und nächsten Schritten notieren.",
  },
  {
    offsetDays: 3,
    title: "Gehaltsrahmen festlegen",
    description:
      "Zielgehalt, Minimum und Begründung festlegen. Gehaltsradar und Benchmark-Daten zurate ziehen.",
  },
  {
    offsetDays: 3,
    title: "Fachliche Auffrischung",
    description:
      "Die 3 wichtigsten Technologien aus der Stellenanzeige wiederholen – typische Fragen und Praxisbeispiele.",
  },
  // ── D-1: Technik & Logistik ────────────────────────────────────────────────
  {
    offsetDays: 1,
    title: "Test-Call: Technik prüfen",
    description:
      "Kamera, Mikrofon, Beleuchtung, Hintergrund und Internetverbindung testen. Meeting-Link vorab öffnen.",
  },
  {
    offsetDays: 1,
    title: "Anfahrt bzw. Zugang klären",
    description:
      "Bei Vor-Ort-Termin: Route, Parkplatz, Pufferzeit. Bei Video: Link, Zugangscode und Backup-Telefonnummer.",
  },
  {
    offsetDays: 1,
    title: "Unterlagen bereitlegen",
    description:
      "Lebenslauf, Anschreiben, Arbeitsproben, Zeugnisse, Notizblock und Stift – digital und ausgedruckt.",
  },
  {
    offsetDays: 1,
    title: "Selbstpräsentation üben",
    description:
      "2-Minuten-Pitch laut sprechen (idealerweise aufnehmen). Interview-Simulator für eine Proberunde nutzen.",
  },
  // ── D-0: Am Tag des Interviews ─────────────────────────────────────────────
  {
    offsetDays: 0,
    title: "Checkliste: 30 Minuten vorher",
    description:
      "Ruhiger Raum, Handy stumm, Wasser bereit, Unterlagen offen, Notizen mit Rückfragen sichtbar.",
  },
  {
    offsetDays: 0,
    title: "Kernbotschaften durchgehen",
    description:
      "Die 3 Punkte, die unbedingt ankommen müssen, noch einmal laut formulieren.",
  },
  {
    offsetDays: 0,
    title: "Nach dem Gespräch: Notizen festhalten",
    description:
      "Direkt im Anschluss Eindrücke, gestellte Fragen, Namen und Vereinbarungen dokumentieren – Basis für das Dankesschreiben.",
  },
];

/** Zusatzaufgaben je Termintyp. */
const TYPE_EXTRAS: Record<string, PrepTemplate[]> = {
  INTERVIEW_ONSITE: [
    {
      offsetDays: 1,
      title: "Outfit vorbereiten",
      description:
        "Kleidung passend zur Unternehmenskultur auswählen, prüfen und bereitlegen.",
    },
  ],
  INTERVIEW_VIDEO: [
    {
      offsetDays: 1,
      title: "Video-Software installieren & testen",
      description:
        "Zoom/Teams/Meet vorab installieren, Account prüfen und einen Testraum öffnen.",
    },
  ],
  INTERVIEW_PHONE: [
    {
      offsetDays: 1,
      title: "Empfang & Störquellen prüfen",
      description:
        "Ort mit gutem Empfang festlegen, Headset testen, Störquellen ausschließen.",
    },
  ],
};

export interface GeneratedTask {
  title: string;
  description: string;
  offsetDays: number;
  dueAt: Date;
}

/**
 * Berechnet alle Vorbereitungsaufgaben für einen Interview-Termin.
 * Fällige Zeitpunkte werden auf 09:00 Uhr Ortszeit gelegt (D-0: Terminzeit).
 */
export function generatePrepTasks(
  interviewDate: Date,
  eventType?: string | null
): GeneratedTask[] {
  const extras = eventType ? (TYPE_EXTRAS[eventType] ?? []) : [];
  const templates = [...PREP_TEMPLATES, ...extras];

  return templates
    .map((t) => {
      const due = new Date(interviewDate);
      due.setDate(due.getDate() - t.offsetDays);
      if (t.offsetDays > 0) due.setHours(9, 0, 0, 0);
      return { ...t, dueAt: due };
    })
    .sort((a, b) => b.offsetDays - a.offsetDays || a.title.localeCompare(b.title));
}

/** Gruppen-Beschriftung für die UI. */
export function offsetLabel(offsetDays: number): string {
  if (offsetDays === 0) return "D-0 · Am Tag des Interviews";
  if (offsetDays === 1) return "D-1 · Einen Tag vorher";
  return `D-${offsetDays} · ${offsetDays} Tage vorher`;
}

/** Terminarten, für die eine Vorbereitungs-Timeline sinnvoll ist. */
export const PREP_EVENT_TYPES = [
  "INTERVIEW_PHONE",
  "INTERVIEW_VIDEO",
  "INTERVIEW_ONSITE",
] as const;

export const EVENT_TYPE_LABELS: Record<string, string> = {
  INTERVIEW_PHONE: "Telefon-Interview",
  INTERVIEW_VIDEO: "Video-Interview",
  INTERVIEW_ONSITE: "Vor-Ort-Interview",
  DEADLINE: "Deadline",
  FOLLOW_UP: "Follow-up",
};
