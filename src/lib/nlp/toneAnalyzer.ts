/**
 * FEATURE 39: NLP SENTIMENT & TONE ANALYZER
 *
 * Analysiert den Ton deutscher Anschreiben – vollständig lokal, ohne API-Aufruf.
 *
 * Gemessen wird:
 *  - Selbstsicherheit  (Konjunktive & Weichmacher vs. aktive Belege)
 *  - Förmlichkeit      (Anrede, Floskeln, Satzlänge)
 *  - Aktivität         (Passivkonstruktionen vs. Aktivverben)
 *  - Lesbarkeit        (Wiener Sachtextformel, für Deutsch geeignet)
 *  - Phrasendichte     (abgenutzte Standardformulierungen)
 *
 * Die Wortlisten sind bewusst sichtbar und erweiterbar – jede Bewertung
 * kann bis auf den auslösenden Satz zurückverfolgt werden.
 */

// ─── Wortlisten ───────────────────────────────────────────────────────────────

/** Weichmacher – schwächen Aussagen ab. */
const HEDGES = [
  "eventuell", "vielleicht", "möglicherweise", "unter umständen", "eher",
  "relativ", "ziemlich", "etwas", "ein wenig", "einigermaßen", "gewissermaßen",
  "im grunde", "eigentlich", "irgendwie", "vermutlich", "wahrscheinlich",
  "ich glaube", "ich denke", "ich meine", "ich würde sagen", "soweit ich",
  "mehr oder weniger", "sozusagen", "quasi", "eventuel",
];

/** Konjunktiv-/Höflichkeitsformen, die Verbindlichkeit kosten. */
const SUBJUNCTIVE = [
  "würde", "würden", "könnte", "könnten", "hätte", "hätten", "wäre", "wären",
  "möchte", "möchten", "sollte", "sollten", "dürfte", "dürften",
];

/** Selbstabwertende Formulierungen. */
const SELF_DEPRECATING = [
  "leider nur", "lediglich", "bloß", "nur wenig", "kaum erfahrung",
  "keine erfahrung", "noch nicht", "trotz fehlender", "obwohl ich nicht",
  "ich bin kein", "mir fehlt", "bisher nicht",
];

/** Starke, belegende Formulierungen. */
const CONFIDENT = [
  "ich habe", "ich verantworte", "ich verantwortete", "ich leitete", "ich leite",
  "ich entwickelte", "ich entwickle", "ich steigerte", "ich reduzierte",
  "ich baute", "ich führte", "ich setzte um", "ich realisierte", "erfolgreich",
  "nachweislich", "messbar", "konkret", "verantwortlich für", "zuständig für",
  "meine stärke", "ich bringe mit", "ich überzeuge",
];

/** Abgenutzte Floskeln aus Bewerbungsratgebern. */
const CLICHES = [
  "hiermit bewerbe ich mich",
  "mit großem interesse habe ich ihre stellenanzeige gelesen",
  "ich bin teamfähig",
  "teamfähig und belastbar",
  "ich bin motiviert",
  "zu meinen stärken zählen",
  "ich freue mich auf ein persönliches gespräch",
  "über eine positive rückmeldung würde ich mich freuen",
  "ich bin flexibel",
  "dynamisches umfeld",
  "neue herausforderung",
  "ich passe perfekt",
  "wie aus meinem lebenslauf ersichtlich",
  "ich bin kommunikativ",
  "hands-on-mentalität",
  "eigenverantwortliches arbeiten",
];

/** Förmliche Marker. */
const FORMAL = [
  "sehr geehrte", "sehr geehrter", "mit freundlichen grüßen",
  "hochachtungsvoll", "sehr verehrte", "ihrem unternehmen", "ihre geschätzte",
  "gerne", "bezüglich", "hinsichtlich", "diesbezüglich", "anbei",
];

/** Informelle Marker. */
const INFORMAL = [
  "hallo", "hi ", "liebe grüße", "viele grüße", "übrigens", "echt", "mega",
  "super", "coole", "cool", "krass", "ne?", "ok", "okay",
];

/** Passiv-Indikatoren (vereinfachte Heuristik für Deutsch). */
const PASSIVE_MARKERS = [
  "wurde", "wurden", "worden", "wird ", "werden ", "geworden",
];

// ─── Typen ────────────────────────────────────────────────────────────────────

export interface ToneFinding {
  /** Art des Fundes */
  kind: "hedge" | "subjunctive" | "selfDeprecating" | "cliche" | "passive" | "longSentence";
  /** Der auslösende Begriff bzw. Satz */
  match: string;
  /** Satz, in dem der Fund auftritt */
  sentence: string;
  /** Position des Satzes (0-basiert) */
  sentenceIndex: number;
  /** Konkreter Verbesserungsvorschlag */
  suggestion: string;
}

export interface ToneMetric {
  key: string;
  label: string;
  /** 0–100 */
  value: number;
  /** Zielbereich für gute Anschreiben */
  idealMin: number;
  idealMax: number;
  hint: string;
}

export interface ToneReport {
  wordCount: number;
  sentenceCount: number;
  avgSentenceLength: number;
  /** Wiener Sachtextformel (4 = sehr leicht, 15 = sehr schwer) */
  readabilityScore: number;
  readabilityLabel: string;
  metrics: ToneMetric[];
  findings: ToneFinding[];
  /** Gesamturteil 0–100 */
  overall: number;
  overallLabel: string;
  summary: string[];
}

// ─── Hilfsfunktionen ──────────────────────────────────────────────────────────

function splitSentences(text: string): string[] {
  return text
    .replace(/\s+/g, " ")
    .split(/(?<=[.!?:])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 1);
}

function words(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, " ")
    .split(/\s+/)
    .filter(Boolean);
}

/** Silben im Deutschen näherungsweise über Vokalgruppen zählen. */
function countSyllables(word: string): number {
  const groups = word.toLowerCase().match(/[aeiouäöüy]+/g);
  return Math.max(1, groups ? groups.length : 1);
}

/**
 * Wiener Sachtextformel (erste Variante) – für deutsche Sachtexte entwickelt.
 * Ergebnis: Schuljahresstufe 4 (sehr leicht) bis 15 (sehr schwer).
 */
function wienerSachtextformel(allWords: string[], sentenceCount: number): number {
  if (allWords.length === 0 || sentenceCount === 0) return 0;

  const polysyllabic = allWords.filter((w) => countSyllables(w) >= 3).length;
  const monosyllabic = allWords.filter((w) => countSyllables(w) === 1).length;
  const longWords = allWords.filter((w) => w.length > 6).length;

  const MS = (polysyllabic / allWords.length) * 100; // % Wörter mit 3+ Silben
  const SL = allWords.length / sentenceCount;        // mittlere Satzlänge
  const IW = (longWords / allWords.length) * 100;    // % Wörter > 6 Zeichen
  const ES = (monosyllabic / allWords.length) * 100; // % einsilbige Wörter

  const score = 0.1935 * MS + 0.1672 * SL + 0.1297 * IW - 0.0327 * ES - 0.875;
  return Math.max(0, Math.round(score * 10) / 10);
}

function readabilityLabelFor(score: number): string {
  if (score <= 0) return "nicht bestimmbar";
  if (score < 6) return "sehr leicht";
  if (score < 8) return "leicht";
  if (score < 10) return "mittel";
  if (score < 12) return "schwer";
  return "sehr schwer";
}

/** Zählt Vorkommen einer Phrasenliste und merkt sich die Trefferstellen. */
function findPhrases(
  sentences: string[],
  phrases: readonly string[],
  kind: ToneFinding["kind"],
  suggestionFor: (match: string) => string
): ToneFinding[] {
  const out: ToneFinding[] = [];
  sentences.forEach((sentence, index) => {
    const lower = sentence.toLowerCase();
    for (const phrase of phrases) {
      if (lower.includes(phrase)) {
        out.push({
          kind,
          match: phrase,
          sentence,
          sentenceIndex: index,
          suggestion: suggestionFor(phrase),
        });
      }
    }
  });
  return out;
}

function clamp(v: number): number {
  return Math.max(0, Math.min(100, Math.round(v)));
}

// ─── Hauptanalyse ─────────────────────────────────────────────────────────────

export function analyzeTone(text: string): ToneReport {
  const sentences = splitSentences(text);
  const allWords = words(text);
  const wordCount = allWords.length;
  const sentenceCount = sentences.length;
  const avgSentenceLength = sentenceCount > 0 ? wordCount / sentenceCount : 0;

  // ── Funde sammeln ───────────────────────────────────────────────────────────
  const findings: ToneFinding[] = [
    ...findPhrases(sentences, HEDGES, "hedge", (m) =>
      `„${m}" schwächt die Aussage ab – streiche das Wort oder belege die Aussage konkret.`
    ),
    ...findPhrases(sentences, SUBJUNCTIVE, "subjunctive", (m) =>
      `Konjunktiv „${m}" wirkt unverbindlich – formuliere im Indikativ (z. B. „ich bringe" statt „ich würde bringen").`
    ),
    ...findPhrases(sentences, SELF_DEPRECATING, "selfDeprecating", (m) =>
      `„${m}" lenkt auf eine Lücke – nenne stattdessen, was du mitbringst.`
    ),
    ...findPhrases(sentences, CLICHES, "cliche", (m) =>
      `„${m}" ist eine Standardfloskel – ersetze sie durch ein konkretes Beispiel aus deiner Arbeit.`
    ),
  ];

  // Passivsätze
  sentences.forEach((sentence, index) => {
    const lower = sentence.toLowerCase();
    const hit = PASSIVE_MARKERS.find((m) => lower.includes(m));
    if (hit) {
      findings.push({
        kind: "passive",
        match: hit.trim(),
        sentence,
        sentenceIndex: index,
        suggestion:
          "Passiv verschleiert, wer gehandelt hat – schreibe aktiv und nenne dich als Urheber.",
      });
    }
  });

  // Überlange Sätze
  sentences.forEach((sentence, index) => {
    const len = words(sentence).length;
    if (len > 25) {
      findings.push({
        kind: "longSentence",
        match: `${len} Wörter`,
        sentence,
        sentenceIndex: index,
        suggestion: `Dieser Satz hat ${len} Wörter – teile ihn in zwei Sätze mit je einer Aussage.`,
      });
    }
  });

  // ── Kennzahlen ──────────────────────────────────────────────────────────────
  const per100 = (n: number) => (wordCount > 0 ? (n / wordCount) * 100 : 0);

  const hedgeCount = findings.filter((f) => f.kind === "hedge" || f.kind === "subjunctive").length;
  const deprecatingCount = findings.filter((f) => f.kind === "selfDeprecating").length;
  const confidentCount = CONFIDENT.filter((p) => text.toLowerCase().includes(p)).length;
  const clicheCount = findings.filter((f) => f.kind === "cliche").length;
  const passiveCount = findings.filter((f) => f.kind === "passive").length;
  const formalCount = FORMAL.filter((p) => text.toLowerCase().includes(p)).length;
  const informalCount = INFORMAL.filter((p) => text.toLowerCase().includes(p)).length;

  // Selbstsicherheit: starke Belege hoch, Weichmacher/Selbstabwertung runter
  const confidence = clamp(
    55 + confidentCount * 7 - per100(hedgeCount) * 9 - deprecatingCount * 12
  );

  // Aktivität: wenig Passiv = hoch
  const activity = clamp(100 - per100(passiveCount) * 22);

  // Förmlichkeit: formale Marker hoch, informelle runter
  const formality = clamp(45 + formalCount * 9 - informalCount * 11);

  // Originalität: wenig Floskeln = hoch
  const originality = clamp(100 - clicheCount * 16);

  const readabilityScore = wienerSachtextformel(allWords, sentenceCount);

  const metrics: ToneMetric[] = [
    {
      key: "confidence",
      label: "Selbstsicherheit",
      value: confidence,
      idealMin: 65,
      idealMax: 90,
      hint: "Belege statt Behauptungen. Zu hoch wirkt überheblich, zu tief unsicher.",
    },
    {
      key: "activity",
      label: "Aktive Sprache",
      value: activity,
      idealMin: 70,
      idealMax: 100,
      hint: "Aktivsätze machen sichtbar, was du selbst geleistet hast.",
    },
    {
      key: "formality",
      label: "Förmlichkeit",
      value: formality,
      idealMin: 55,
      idealMax: 85,
      hint: "Im DACH-Raum erwartet: höflich, aber nicht steif.",
    },
    {
      key: "originality",
      label: "Eigenständigkeit",
      value: originality,
      idealMin: 70,
      idealMax: 100,
      hint: "Jede Floskel kostet Aufmerksamkeit – konkrete Beispiele gewinnen sie zurück.",
    },
  ];

  // ── Gesamturteil ────────────────────────────────────────────────────────────
  // Abweichung je Kennzahl vom Zielbereich
  const penalties = metrics
    .map((m) => {
      if (m.value < m.idealMin) return m.idealMin - m.value;
      if (m.value > m.idealMax) return m.value - m.idealMax;
      return 0;
    })
    .sort((a, b) => b - a);

  // Die schwächste Kennzahl wird doppelt gewichtet: ein Anschreiben mit sieben
  // Floskeln darf nicht dadurch gerettet werden, dass die übrigen Werte passen.
  const weightedPenalty =
    penalties.length > 0
      ? (penalties[0]! * 2 + penalties.slice(1).reduce((a, b) => a + b, 0)) /
        (2 + penalties.length - 1)
      : 0;

  const readabilityPenalty = readabilityScore > 12 ? (readabilityScore - 12) * 6 : 0;

  // Textlänge: Ein Anschreiben gehört auf eine Seite (ca. 250–450 Wörter).
  const lengthPenalty =
    wordCount < 250
      ? Math.min(30, ((250 - wordCount) / 250) * 30)
      : wordCount > 450
      ? Math.min(30, ((wordCount - 450) / 450) * 30)
      : 0;

  const overall = clamp(100 - weightedPenalty - readabilityPenalty - lengthPenalty);

  const overallLabel =
    overall >= 85 ? "Sehr überzeugend" :
    overall >= 70 ? "Gut" :
    overall >= 55 ? "Überarbeiten" :
    "Deutlich überarbeiten";

  // ── Zusammenfassung ─────────────────────────────────────────────────────────
  const summary: string[] = [];

  if (clicheCount > 0)
    summary.push(`${clicheCount} Standardfloskel${clicheCount === 1 ? "" : "n"} gefunden – diese liest jede Personalabteilung täglich.`);
  if (hedgeCount > 2)
    summary.push(`${hedgeCount} Weichmacher bzw. Konjunktive – sie nehmen deinen Aussagen die Verbindlichkeit.`);
  if (deprecatingCount > 0)
    summary.push(`${deprecatingCount} selbstabwertende Formulierung${deprecatingCount === 1 ? "" : "en"} – betone stattdessen deine Stärken.`);
  if (passiveCount > 2)
    summary.push(`${passiveCount} Passivkonstruktionen – aktiv formuliert wird deine eigene Leistung sichtbar.`);
  if (avgSentenceLength > 22)
    summary.push(`Durchschnittlich ${avgSentenceLength.toFixed(0)} Wörter pro Satz – kürzere Sätze lesen sich flüssiger.`);
  if (readabilityScore > 12)
    summary.push(`Lesbarkeit „${readabilityLabelFor(readabilityScore)}" (Wiener Sachtextformel ${readabilityScore}) – vereinfache Satzbau und Wortwahl.`);
  if (wordCount < 120)
    summary.push(`Nur ${wordCount} Wörter – ein Anschreiben sollte etwa 250–400 Wörter umfassen.`);
  if (wordCount > 600)
    summary.push(`${wordCount} Wörter sind zu lang – kürze auf etwa 350 Wörter (eine Seite).`);
  if (summary.length === 0)
    summary.push("Keine auffälligen Schwächen gefunden – der Ton ist ausgewogen.");

  return {
    wordCount,
    sentenceCount,
    avgSentenceLength: Math.round(avgSentenceLength * 10) / 10,
    readabilityScore,
    readabilityLabel: readabilityLabelFor(readabilityScore),
    metrics,
    findings: findings.sort((a, b) => a.sentenceIndex - b.sentenceIndex),
    overall,
    overallLabel,
    summary,
  };
}

/** Beschriftungen für die UI. */
export const FINDING_LABELS: Record<ToneFinding["kind"], string> = {
  hedge: "Weichmacher",
  subjunctive: "Konjunktiv",
  selfDeprecating: "Selbstabwertung",
  cliche: "Floskel",
  passive: "Passiv",
  longSentence: "Langer Satz",
};

export const FINDING_STYLES: Record<ToneFinding["kind"], string> = {
  hedge: "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300",
  subjunctive: "bg-orange-100 text-orange-800 dark:bg-orange-900/40 dark:text-orange-300",
  selfDeprecating: "bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300",
  cliche: "bg-purple-100 text-purple-800 dark:bg-purple-900/40 dark:text-purple-300",
  passive: "bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300",
  longSentence: "bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-300",
};
