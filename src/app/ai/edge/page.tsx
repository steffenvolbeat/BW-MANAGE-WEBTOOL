"use client";

/**
 * FEATURE 43: TRANSFORMERS.JS – ZERO-SERVER INFERENCE
 *
 * Alle Analysen laufen vollständig im Browser (ONNX Runtime / WebAssembly).
 * Der eingegebene Text verlässt das Gerät nicht – es gibt keinen Server-Aufruf.
 */

import { useState } from "react";
import {
  CpuChipIcon,
  ArrowPathIcon,
  LockClosedIcon,
  SparklesIcon,
  TagIcon,
  FaceSmileIcon,
  Squares2X2Icon,
  DocumentTextIcon,
  ExclamationTriangleIcon,
} from "@heroicons/react/24/outline";
import MainLayout from "@/components/layout/MainLayout";
import ProtectedRoute from "@/components/ProtectedRoute";
import {
  useEdgeAI,
  type NerEntity,
  type SentimentResult,
  type ZeroShotResult,
  type SummaryResult,
} from "@/hooks/useEdgeAI";

type Mode = "ner" | "sentiment" | "zeroShot" | "summarize";

const MODES: {
  key: Mode;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  model: string;
  size: string;
  desc: string;
  /** Sprachtauglichkeit – ehrlich gekennzeichnet, da die Modelle unterschiedlich gut sind */
  lang: "de-ok" | "en-only";
  caveat?: string;
}[] = [
  {
    key: "ner",
    label: "Entitäten erkennen",
    icon: TagIcon,
    model: "bert-base-multilingual-cased-ner-hrl",
    size: "~45 MB",
    desc: "Findet Personen, Organisationen und Orte. Mehrteilige Namen werden zusammengefasst.",
    lang: "de-ok",
  },
  {
    key: "zeroShot",
    label: "Zero-Shot-Klassifikation",
    icon: Squares2X2Icon,
    model: "nli-deberta-v3-xsmall",
    size: "~70 MB",
    desc: "Ordnet Text eigenen Kategorien zu – ohne Training.",
    lang: "en-only",
    caveat:
      "Bei deutschen Texten unzuverlässig (im Test 2 von 3 korrekt). Ein mehrsprachiges NLI-Modell liegt nicht als ONNX vor. Für E-Mail-Einordnung auf Deutsch ist der E-Mail-Tracker die bessere Wahl.",
  },
  {
    key: "sentiment",
    label: "Stimmungsanalyse",
    icon: FaceSmileIcon,
    model: "distilbert-base-uncased-sst-2",
    size: "~25 MB",
    desc: "Bewertet den Grundton eines Textes.",
    lang: "en-only",
    caveat: "Nur für englische Texte trainiert – deutsche Eingaben liefern keine verlässliche Aussage.",
  },
  {
    key: "summarize",
    label: "Zusammenfassen",
    icon: DocumentTextIcon,
    model: "distilbart-cnn-6-6",
    size: "~120 MB",
    desc: "Verdichtet längere Texte auf die Kernaussagen.",
    lang: "en-only",
    caveat: "Auf englischen Nachrichtentexten trainiert – deutsche Eingaben werden schlecht zusammengefasst.",
  },
];

const ENTITY_STYLES: Record<string, string> = {
  PER: "bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300",
  ORG: "bg-purple-100 text-purple-800 dark:bg-purple-900/40 dark:text-purple-300",
  LOC: "bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300",
  MISC: "bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-300",
};

const ENTITY_LABELS: Record<string, string> = {
  PER: "Person",
  ORG: "Organisation",
  LOC: "Ort",
  MISC: "Sonstiges",
};

const SAMPLE =
  "Die Siemens AG sucht in München eine Senior Cloud Engineerin. Ansprechpartnerin ist Dr. Julia Weber aus dem Bereich Digital Industries. Vorausgesetzt werden Kubernetes, Terraform und Azure.";

function EdgeAiPage() {
  const edge = useEdgeAI();
  const [mode, setMode] = useState<Mode>("ner");
  const [text, setText] = useState(SAMPLE);
  const [labelInput, setLabelInput] = useState(
    "Stellenanzeige, Absage, Einladung zum Interview, Vertragsangebot"
  );

  const [entities, setEntities] = useState<NerEntity[] | null>(null);
  const [sentiment, setSentiment] = useState<SentimentResult[] | null>(null);
  const [zeroShot, setZeroShot] = useState<ZeroShotResult | null>(null);
  const [summary, setSummary] = useState<string | null>(null);

  const activeMode = MODES.find((m) => m.key === mode)!;

  const resetResults = () => {
    setEntities(null);
    setSentiment(null);
    setZeroShot(null);
    setSummary(null);
  };

  const handleRun = async () => {
    resetResults();
    edge.clearError();

    try {
      if (mode === "ner") {
        setEntities(await edge.extractEntities(text));
      } else if (mode === "sentiment") {
        setSentiment(await edge.analyzeSentiment(text));
      } else if (mode === "zeroShot") {
        const labels = labelInput
          .split(",")
          .map((l) => l.trim())
          .filter(Boolean);
        setZeroShot(await edge.classify(text, labels));
      } else if (mode === "summarize") {
        const out: SummaryResult[] = await edge.summarize(text);
        setSummary(out?.[0]?.summary_text ?? null);
      }
    } catch {
      /* Fehler steckt bereits in edge.error */
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      {/* Kopf */}
      <div className="flex items-start gap-3">
        <CpuChipIcon className="w-9 h-9 text-emerald-500 shrink-0" />
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold">Edge AI – Analyse im Browser</h1>
          <p className="text-(--muted) mt-1">
            Hugging-Face-Modelle laufen vollständig auf deinem Gerät. Kein Server, kein API-Key.
          </p>
        </div>
      </div>

      {/* Datenschutz-Hinweis */}
      <div className="flex items-start gap-3 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-300 dark:border-emerald-900/50 rounded-xl p-4">
        <LockClosedIcon className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
        <div className="text-sm">
          <p className="font-semibold text-emerald-900 dark:text-emerald-200">
            Dein Text verlässt das Gerät nicht
          </p>
          <p className="text-emerald-800/80 dark:text-emerald-200/70 mt-0.5">
            Die Berechnung erfolgt über WebAssembly im Browser. Einmalig werden die
            Modellgewichte von huggingface.co geladen und danach im Browser-Cache
            vorgehalten – anschließend funktioniert die Analyse auch offline.
          </p>
        </div>
      </div>

      {/* Modus-Auswahl */}
      <div className="grid gap-3 sm:grid-cols-2">
        {MODES.map((m) => {
          const Icon = m.icon;
          const active = mode === m.key;
          return (
            <button
              key={m.key}
              onClick={() => {
                setMode(m.key);
                resetResults();
              }}
              className={`text-left p-4 rounded-xl border-2 transition ${
                active
                  ? "border-emerald-500 bg-emerald-50/60 dark:bg-emerald-900/20"
                  : "border-(--border) bg-(--card) hover:border-emerald-300"
              }`}
            >
              <div className="flex items-center gap-2 mb-1.5">
                <Icon className={`w-5 h-5 ${active ? "text-emerald-600" : "text-(--muted)"}`} />
                <span className="font-semibold text-sm">{m.label}</span>
                <span className="ml-auto text-[10px] px-2 py-0.5 rounded-full bg-(--surface) border border-(--border) text-(--muted) font-mono">
                  {m.size}
                </span>
              </div>
              <p className="text-xs text-(--muted) leading-relaxed">{m.desc}</p>
              <div className="flex items-center gap-2 mt-1.5">
                <span
                  className={`text-[10px] px-1.5 py-0.5 rounded font-semibold ${
                    m.lang === "de-ok"
                      ? "bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300"
                      : "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300"
                  }`}
                >
                  {m.lang === "de-ok" ? "DE ✓" : "nur EN"}
                </span>
                <span className="text-[10px] font-mono text-(--muted) truncate">{m.model}</span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Einschränkung des gewählten Modells offen benennen */}
      {activeMode.caveat && (
        <div className="flex items-start gap-3 bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-900/50 rounded-xl p-4">
          <ExclamationTriangleIcon className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <div className="text-sm">
            <p className="font-semibold text-amber-900 dark:text-amber-200">
              Einschränkung dieses Modells
            </p>
            <p className="text-amber-800/80 dark:text-amber-200/70 mt-0.5">{activeMode.caveat}</p>
          </div>
        </div>
      )}

      {/* Eingabe */}
      <section className="bg-(--card) border border-(--border) rounded-xl p-5 space-y-4">
        <div>
          <label className="block text-sm font-medium mb-1.5">Text</label>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={6}
            className="w-full px-3 py-2.5 rounded-lg bg-(--surface) border border-(--border) focus:outline-none focus:ring-2 focus:ring-emerald-500 resize-y text-sm"
            placeholder="Stellenanzeige, E-Mail oder Anschreiben einfügen…"
          />
          <p className="text-xs text-(--muted) mt-1">{text.length} Zeichen</p>
        </div>

        {mode === "zeroShot" && (
          <div>
            <label className="block text-sm font-medium mb-1.5">
              Kategorien (mit Komma getrennt, mindestens 2)
            </label>
            <input
              value={labelInput}
              onChange={(e) => setLabelInput(e.target.value)}
              className="w-full px-3 py-2.5 rounded-lg bg-(--surface) border border-(--border) focus:outline-none focus:ring-2 focus:ring-emerald-500 text-sm"
            />
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <button
            onClick={handleRun}
            disabled={edge.busy || text.trim().length < 5}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 disabled:cursor-not-allowed text-white rounded-lg font-medium transition-colors"
          >
            {edge.busy ? (
              <ArrowPathIcon className="w-5 h-5 animate-spin" />
            ) : (
              <SparklesIcon className="w-5 h-5" />
            )}
            {edge.busy ? "Berechne…" : "Analysieren"}
          </button>

          {edge.lastDurationMs !== null && !edge.busy && (
            <span className="text-xs text-(--muted)">
              Letzte Inferenz: {edge.lastDurationMs} ms · on-device
            </span>
          )}
        </div>

        {/* Ladefortschritt */}
        {edge.progress && (
          <div className="bg-(--surface) border border-(--border) rounded-lg p-3">
            <div className="flex items-center justify-between text-xs mb-1.5">
              <span className="text-(--muted) truncate">
                Lade Modell{edge.progress.file ? `: ${edge.progress.file}` : "…"}
              </span>
              {edge.progress.percent !== undefined && (
                <span className="font-semibold">{edge.progress.percent}%</span>
              )}
            </div>
            <div className="h-2 bg-(--card) rounded-full overflow-hidden">
              <div
                className="h-full bg-emerald-500 rounded-full transition-all"
                style={{ width: `${edge.progress.percent ?? 15}%` }}
              />
            </div>
            <p className="text-[11px] text-(--muted) mt-1.5">
              Einmaliger Download ({activeMode.size}) – danach aus dem Cache.
            </p>
          </div>
        )}

        {edge.error && (
          <div className="flex items-start gap-2 text-sm text-red-700 dark:text-red-300 bg-red-100 dark:bg-red-900/30 border border-red-300 dark:border-red-900/50 rounded-lg px-3 py-2.5">
            <ExclamationTriangleIcon className="w-5 h-5 shrink-0 mt-0.5" />
            <div>
              <p className="font-medium">Analyse fehlgeschlagen</p>
              <p className="text-xs mt-0.5 font-mono">{edge.error}</p>
            </div>
          </div>
        )}
      </section>

      {/* Ergebnis: Entitäten */}
      {entities && (
        <section className="bg-(--card) border border-(--border) rounded-xl p-5">
          <h2 className="text-lg font-semibold mb-3">
            Erkannte Entitäten ({entities.length})
          </h2>
          {entities.length === 0 ? (
            <p className="text-sm text-(--muted)">Keine Entitäten gefunden.</p>
          ) : (
            <>
              <div className="flex flex-wrap gap-2 mb-4">
                {entities.map((e, i) => (
                  <span
                    key={`${e.word}-${i}`}
                    className={`px-2.5 py-1 rounded-lg text-sm font-medium ${
                      ENTITY_STYLES[e.entity_group] ?? ENTITY_STYLES.MISC
                    }`}
                    title={`${ENTITY_LABELS[e.entity_group] ?? e.entity_group} · ${Math.round(
                      e.score * 100
                    )}%`}
                  >
                    {e.word}
                    <span className="ml-1.5 opacity-70 text-[10px] font-mono">
                      {ENTITY_LABELS[e.entity_group] ?? e.entity_group}
                    </span>
                  </span>
                ))}
              </div>
              <div className="space-y-1.5">
                {Object.entries(
                  entities.reduce<Record<string, NerEntity[]>>((acc, e) => {
                    (acc[e.entity_group] ??= []).push(e);
                    return acc;
                  }, {})
                ).map(([group, list]) => (
                  <div key={group} className="flex items-start gap-2 text-sm">
                    <span className="font-semibold min-w-[110px]">
                      {ENTITY_LABELS[group] ?? group}:
                    </span>
                    <span className="text-(--muted)">
                      {list.map((e) => e.word).join(", ")}
                    </span>
                  </div>
                ))}
              </div>
            </>
          )}
        </section>
      )}

      {/* Ergebnis: Zero-Shot */}
      {zeroShot && (
        <section className="bg-(--card) border border-(--border) rounded-xl p-5">
          <h2 className="text-lg font-semibold mb-3">Klassifikation</h2>
          <div className="space-y-2.5">
            {zeroShot.labels.map((label, i) => {
              const score = zeroShot.scores[i] ?? 0;
              const pct = Math.round(score * 100);
              return (
                <div key={label}>
                  <div className="flex items-center justify-between text-sm mb-1">
                    <span className={i === 0 ? "font-semibold" : ""}>{label}</span>
                    <span className="text-(--muted) font-mono text-xs">{pct}%</span>
                  </div>
                  <div className="h-2.5 bg-(--surface) rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        i === 0 ? "bg-emerald-500" : "bg-slate-400 dark:bg-slate-600"
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Ergebnis: Sentiment */}
      {sentiment && sentiment.length > 0 && (
        <section className="bg-(--card) border border-(--border) rounded-xl p-5">
          <h2 className="text-lg font-semibold mb-3">Stimmung</h2>
          {sentiment.map((s, i) => {
            const positive = s.label.toUpperCase() === "POSITIVE";
            return (
              <div key={i} className="flex items-center gap-4">
                <span className="text-4xl">{positive ? "🙂" : "🙁"}</span>
                <div>
                  <p className="text-lg font-semibold">
                    {positive ? "Positiv" : "Negativ"}
                  </p>
                  <p className="text-sm text-(--muted)">
                    Konfidenz: {Math.round(s.score * 100)}%
                  </p>
                </div>
              </div>
            );
          })}
        </section>
      )}

      {/* Ergebnis: Zusammenfassung */}
      {summary && (
        <section className="bg-(--card) border border-(--border) rounded-xl p-5">
          <h2 className="text-lg font-semibold mb-3">Zusammenfassung</h2>
          <p className="text-sm leading-relaxed bg-(--surface) border border-(--border) rounded-lg p-4">
            {summary}
          </p>
        </section>
      )}

      {/* Technischer Hinweis */}
      <section className="bg-(--card) border border-(--border) rounded-xl p-5">
        <h2 className="text-lg font-semibold mb-3">Technik</h2>
        <ul className="text-sm text-(--muted) space-y-1.5">
          <li>• <strong className="text-foreground">Transformers.js 2.17</strong> in einem Module-Worker – die UI bleibt flüssig</li>
          <li>• <strong className="text-foreground">ONNX Runtime (WebAssembly)</strong> lokal ausgeliefert aus <code className="font-mono text-xs">/vendor/transformers/</code></li>
          <li>• Modellgewichte aus dem Hugging-Face-Hub, danach in der Cache-API</li>
          <li>• Single-Thread, da ohne <code className="font-mono text-xs">COEP: require-corp</code> kein SharedArrayBuffer verfügbar ist</li>
          <li>• Satz-Embeddings aus demselben Worker speisen die Skill-Gap-Analyse</li>
        </ul>
      </section>
    </div>
  );
}

export default function EdgeAi() {
  return (
    <ProtectedRoute>
      <MainLayout>
        <EdgeAiPage />
      </MainLayout>
    </ProtectedRoute>
  );
}
