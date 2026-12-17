"use client";

/**
 * FEATURE 39: NLP SENTIMENT & TONE ANALYZER
 *
 * Analysiert den Ton deutscher Anschreiben Satz für Satz – vollständig lokal
 * im Browser, ohne API-Aufruf. Optional zusätzlich eine Stimmungsanalyse per
 * Transformers.js (nur für englische Texte sinnvoll).
 */

import { useState, useEffect, useMemo } from "react";
import {
  ChatBubbleBottomCenterTextIcon,
  ArrowPathIcon,
  LockClosedIcon,
  DocumentTextIcon,
  ExclamationTriangleIcon,
  CheckCircleIcon,
  FaceSmileIcon,
} from "@heroicons/react/24/outline";
import MainLayout from "@/components/layout/MainLayout";
import ProtectedRoute from "@/components/ProtectedRoute";
import {
  analyzeTone,
  FINDING_LABELS,
  FINDING_STYLES,
  type ToneReport,
  type ToneFinding,
} from "@/lib/nlp/toneAnalyzer";
import { useEdgeAI, type SentimentResult } from "@/hooks/useEdgeAI";

interface CoverLetter {
  id: string;
  title: string;
  content: string;
  updatedAt: string;
  wordCount: number;
  application: {
    id: string;
    companyName: string;
    position: string;
    status: string;
  } | null;
}

const BEISPIEL = `Sehr geehrte Damen und Herren,

hiermit bewerbe ich mich auf die ausgeschriebene Stelle. Mit großem Interesse habe ich Ihre Stellenanzeige gelesen und würde eventuell gerne in Ihrem dynamischen Umfeld arbeiten, da ich denke, dass ich vielleicht ganz gut passen könnte.

Ich bin teamfähig und belastbar. Zu meinen Stärken zählen Kommunikation und eigenverantwortliches Arbeiten. Das Projekt wurde von mir betreut und die Software wurde erfolgreich eingeführt.

Ich freue mich auf ein persönliches Gespräch.

Mit freundlichen Grüßen`;

/** Halbkreis-Anzeige für eine Kennzahl. */
function MetricGauge({
  label,
  value,
  idealMin,
  idealMax,
  hint,
}: {
  label: string;
  value: number;
  idealMin: number;
  idealMax: number;
  hint: string;
}) {
  const inRange = value >= idealMin && value <= idealMax;
  const color = inRange
    ? "bg-green-500"
    : value < idealMin
    ? "bg-amber-500"
    : "bg-orange-500";

  return (
    <div className="bg-(--surface) border border-(--border) rounded-lg p-4">
      <div className="flex items-center justify-between mb-2">
        <span className="text-sm font-medium">{label}</span>
        <span
          className={`text-sm font-bold ${
            inRange ? "text-green-600 dark:text-green-400" : "text-amber-600 dark:text-amber-400"
          }`}
        >
          {value}
        </span>
      </div>

      {/* Balken mit markiertem Zielbereich */}
      <div className="relative h-2.5 bg-(--card) rounded-full overflow-hidden mb-2">
        <div
          className="absolute h-full bg-green-500/15"
          style={{ left: `${idealMin}%`, width: `${idealMax - idealMin}%` }}
        />
        <div className={`absolute h-full rounded-full ${color}`} style={{ width: `${value}%` }} />
      </div>

      <div className="flex items-center justify-between text-[10px] text-(--muted) mb-1.5">
        <span>0</span>
        <span>
          Ziel {idealMin}–{idealMax}
        </span>
        <span>100</span>
      </div>

      <p className="text-xs text-(--muted) leading-relaxed">{hint}</p>
    </div>
  );
}

function ToneAnalyzerPage() {
  const [text, setText] = useState(BEISPIEL);
  const [letters, setLetters] = useState<CoverLetter[]>([]);
  const [loadingLetters, setLoadingLetters] = useState(true);
  const [selectedId, setSelectedId] = useState("");
  const [activeFilter, setActiveFilter] = useState<ToneFinding["kind"] | "all">("all");

  // Optionale ML-Stimmungsanalyse (englisch)
  const edge = useEdgeAI();
  const [sentiment, setSentiment] = useState<SentimentResult | null>(null);

  // Die Analyse ist rein lokal und billig – bei jeder Änderung neu berechnen
  const report: ToneReport = useMemo(() => analyzeTone(text), [text]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/cover-letters");
        if (!res.ok) return;
        const data = await res.json();
        if (!cancelled) setLetters(data.letters ?? []);
      } catch {
        /* Laden ist optional – Einfügen funktioniert immer */
      } finally {
        if (!cancelled) setLoadingLetters(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleSelectLetter = (id: string) => {
    setSelectedId(id);
    setSentiment(null);
    const letter = letters.find((l) => l.id === id);
    if (letter) setText(letter.content);
  };

  const handleSentiment = async () => {
    setSentiment(null);
    try {
      const out = await edge.analyzeSentiment(text.slice(0, 2000));
      setSentiment(out?.[0] ?? null);
    } catch {
      /* Fehler steckt in edge.error */
    }
  };

  const findingCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const f of report.findings) counts[f.kind] = (counts[f.kind] ?? 0) + 1;
    return counts;
  }, [report.findings]);

  const visibleFindings =
    activeFilter === "all"
      ? report.findings
      : report.findings.filter((f) => f.kind === activeFilter);

  const scoreColor =
    report.overall >= 85
      ? "text-green-500"
      : report.overall >= 70
      ? "text-emerald-500"
      : report.overall >= 55
      ? "text-amber-500"
      : "text-red-500";

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      {/* Kopf */}
      <div className="flex items-start gap-3">
        <ChatBubbleBottomCenterTextIcon className="w-9 h-9 text-violet-500 shrink-0" />
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold">Ton-Analyse</h1>
          <p className="text-(--muted) mt-1">
            Zu unsicher? Zu förmlich? Zu viele Floskeln? Satz für Satz überprüft – lokal auf
            deinem Gerät.
          </p>
        </div>
      </div>

      {/* Datenschutz */}
      <div className="flex items-start gap-3 bg-violet-50 dark:bg-violet-950/30 border border-violet-300 dark:border-violet-900/50 rounded-xl p-4">
        <LockClosedIcon className="w-5 h-5 text-violet-600 dark:text-violet-400 shrink-0 mt-0.5" />
        <p className="text-sm text-violet-800/90 dark:text-violet-200/80">
          Die Ton-Analyse läuft vollständig im Browser – dein Anschreiben wird nicht an einen
          Server oder eine KI gesendet. Die Lesbarkeit wird mit der{" "}
          <strong>Wiener Sachtextformel</strong> berechnet, die für deutsche Sachtexte entwickelt
          wurde.
        </p>
      </div>

      {/* Quelle wählen */}
      <section className="bg-(--card) border border-(--border) rounded-xl p-5 space-y-4">
        {!loadingLetters && letters.length > 0 && (
          <div>
            <label className="block text-sm font-medium mb-1.5">
              Bestehendes Anschreiben laden
            </label>
            <select
              value={selectedId}
              onChange={(e) => handleSelectLetter(e.target.value)}
              className="w-full px-3 py-2.5 rounded-lg bg-(--surface) border border-(--border) focus:outline-none focus:ring-2 focus:ring-violet-500 text-sm"
            >
              <option value="">— Eigenen Text einfügen —</option>
              {letters.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.application
                    ? `${l.application.companyName} – ${l.application.position}`
                    : l.title}{" "}
                  ({l.wordCount} Wörter)
                </option>
              ))}
            </select>
          </div>
        )}

        <div>
          <label className="block text-sm font-medium mb-1.5">Anschreiben-Text</label>
          <textarea
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setSentiment(null);
            }}
            rows={12}
            className="w-full px-3 py-2.5 rounded-lg bg-(--surface) border border-(--border) focus:outline-none focus:ring-2 focus:ring-violet-500 resize-y text-sm leading-relaxed"
            placeholder="Anschreiben hier einfügen…"
          />
          <div className="flex flex-wrap gap-4 text-xs text-(--muted) mt-1.5">
            <span>{report.wordCount} Wörter</span>
            <span>{report.sentenceCount} Sätze</span>
            <span>⌀ {report.avgSentenceLength} Wörter/Satz</span>
            <span>
              Lesbarkeit {report.readabilityScore} ({report.readabilityLabel})
            </span>
          </div>
        </div>
      </section>

      {report.wordCount < 10 ? (
        <div className="bg-(--card) border border-(--border) rounded-xl p-10 text-center">
          <DocumentTextIcon className="w-12 h-12 mx-auto text-(--muted) mb-3" />
          <p className="font-medium mb-1">Noch zu wenig Text</p>
          <p className="text-sm text-(--muted)">
            Füge mindestens einen Absatz ein, damit die Analyse aussagekräftig ist.
          </p>
        </div>
      ) : (
        <>
          {/* Gesamtergebnis */}
          <section className="bg-(--card) border border-(--border) rounded-xl p-5">
            <div className="flex flex-wrap items-center gap-6">
              <div className="text-center shrink-0">
                <p className={`text-5xl font-bold ${scoreColor}`}>{report.overall}</p>
                <p className="text-xs text-(--muted) mt-1">von 100</p>
                <p className={`text-sm font-semibold mt-1 ${scoreColor}`}>
                  {report.overallLabel}
                </p>
              </div>

              <div className="flex-1 min-w-[260px]">
                <h2 className="text-sm font-semibold mb-2">Wichtigste Hinweise</h2>
                <ul className="space-y-1.5">
                  {report.summary.map((s, i) => (
                    <li key={i} className="flex items-start gap-2 text-sm text-(--muted)">
                      {report.findings.length === 0 ? (
                        <CheckCircleIcon className="w-4 h-4 text-green-500 shrink-0 mt-0.5" />
                      ) : (
                        <ExclamationTriangleIcon className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                      )}
                      <span>{s}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </section>

          {/* Kennzahlen */}
          <section>
            <h2 className="text-lg font-semibold mb-3">Kennzahlen</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {report.metrics.map((m) => (
                <MetricGauge
                  key={m.key}
                  label={m.label}
                  value={m.value}
                  idealMin={m.idealMin}
                  idealMax={m.idealMax}
                  hint={m.hint}
                />
              ))}
            </div>
          </section>

          {/* Funde */}
          <section className="bg-(--card) border border-(--border) rounded-xl p-5">
            <div className="flex flex-wrap items-center gap-2 mb-4">
              <h2 className="text-lg font-semibold">
                Konkrete Fundstellen ({report.findings.length})
              </h2>
            </div>

            {report.findings.length === 0 ? (
              <div className="flex items-start gap-3 bg-green-50 dark:bg-green-950/30 border border-green-300 dark:border-green-900/50 rounded-lg p-4">
                <CheckCircleIcon className="w-5 h-5 text-green-600 dark:text-green-400 shrink-0 mt-0.5" />
                <p className="text-sm text-green-800/90 dark:text-green-200/80">
                  Keine Weichmacher, Floskeln oder Passivkonstruktionen gefunden. Der Ton ist
                  verbindlich und aktiv.
                </p>
              </div>
            ) : (
              <>
                {/* Filter */}
                <div className="flex flex-wrap gap-2 mb-4">
                  <button
                    onClick={() => setActiveFilter("all")}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-full transition ${
                      activeFilter === "all"
                        ? "bg-violet-600 text-white"
                        : "bg-(--surface) border border-(--border) text-(--muted) hover:text-foreground"
                    }`}
                  >
                    Alle ({report.findings.length})
                  </button>
                  {(Object.keys(findingCounts) as ToneFinding["kind"][]).map((kind) => (
                    <button
                      key={kind}
                      onClick={() => setActiveFilter(kind)}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-full transition ${
                        activeFilter === kind
                          ? "bg-violet-600 text-white"
                          : "bg-(--surface) border border-(--border) text-(--muted) hover:text-foreground"
                      }`}
                    >
                      {FINDING_LABELS[kind]} ({findingCounts[kind]})
                    </button>
                  ))}
                </div>

                <div className="space-y-3">
                  {visibleFindings.map((f, i) => (
                    <div
                      key={`${f.kind}-${f.sentenceIndex}-${i}`}
                      className="border border-(--border) rounded-lg p-3.5 bg-(--surface)"
                    >
                      <div className="flex items-center gap-2 mb-2">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                            FINDING_STYLES[f.kind]
                          }`}
                        >
                          {FINDING_LABELS[f.kind]}
                        </span>
                        <code className="text-xs font-mono text-(--muted)">„{f.match}"</code>
                        <span className="ml-auto text-[11px] text-(--muted)">
                          Satz {f.sentenceIndex + 1}
                        </span>
                      </div>

                      <p className="text-sm italic text-(--muted) border-l-2 border-(--border) pl-3 mb-2">
                        {f.sentence}
                      </p>

                      <p className="text-sm">
                        <span className="font-semibold text-violet-600 dark:text-violet-400">
                          Vorschlag:{" "}
                        </span>
                        {f.suggestion}
                      </p>
                    </div>
                  ))}
                </div>
              </>
            )}
          </section>

          {/* Optionale ML-Stimmungsanalyse */}
          <section className="bg-(--card) border border-(--border) rounded-xl p-5">
            <div className="flex items-center gap-2 mb-2">
              <FaceSmileIcon className="w-5 h-5 text-emerald-500" />
              <h2 className="text-lg font-semibold">Zusätzlich: ML-Stimmungsanalyse</h2>
              <span className="text-[10px] px-1.5 py-0.5 rounded font-semibold bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
                nur EN
              </span>
            </div>
            <p className="text-sm text-(--muted) mb-3">
              Führt ein DistilBERT-Modell (~25 MB) im Browser aus. Das Modell ist nur auf
              englischen Texten trainiert – nutze es für englische Bewerbungen. Die obige
              Ton-Analyse funktioniert unabhängig davon auf Deutsch.
            </p>

            <button
              onClick={handleSentiment}
              disabled={edge.busy}
              className="inline-flex items-center gap-2 px-4 py-2.5 border border-(--border) rounded-lg font-medium hover:bg-(--surface) disabled:opacity-50 transition-colors"
            >
              {edge.busy ? (
                <ArrowPathIcon className="w-5 h-5 animate-spin" />
              ) : (
                <FaceSmileIcon className="w-5 h-5" />
              )}
              {edge.busy ? "Lade Modell…" : "Stimmung messen"}
            </button>

            {edge.progress && (
              <div className="mt-3">
                <div className="h-2 bg-(--surface) rounded-full overflow-hidden">
                  <div
                    className="h-full bg-emerald-500 rounded-full transition-all"
                    style={{ width: `${edge.progress.percent ?? 15}%` }}
                  />
                </div>
                <p className="text-xs text-(--muted) mt-1">
                  Modell-Download {edge.progress.percent ?? ""}
                  {edge.progress.percent !== undefined ? "%" : "…"}
                </p>
              </div>
            )}

            {edge.error && (
              <p className="mt-3 text-sm text-red-600 dark:text-red-400 font-mono text-xs">
                {edge.error}
              </p>
            )}

            {sentiment && (
              <div className="mt-4 flex items-center gap-4 bg-(--surface) border border-(--border) rounded-lg p-4">
                <span className="text-3xl">
                  {sentiment.label.toUpperCase() === "POSITIVE" ? "🙂" : "🙁"}
                </span>
                <div>
                  <p className="font-semibold">
                    {sentiment.label.toUpperCase() === "POSITIVE" ? "Positiver" : "Negativer"}{" "}
                    Grundton
                  </p>
                  <p className="text-sm text-(--muted)">
                    Konfidenz {Math.round(sentiment.score * 100)}%
                    {edge.lastDurationMs !== null && ` · ${edge.lastDurationMs} ms on-device`}
                  </p>
                </div>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}

export default function ToneAnalyzer() {
  return (
    <ProtectedRoute>
      <MainLayout>
        <ToneAnalyzerPage />
      </MainLayout>
    </ProtectedRoute>
  );
}
