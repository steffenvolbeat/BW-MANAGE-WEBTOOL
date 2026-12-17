"use client";

import { useState, useEffect, useCallback } from "react";
import MainLayout from "@/components/layout/MainLayout";
import ProtectedRoute from "@/components/ProtectedRoute";

/* ── Typen ──────────────────────────────────────────────────────────────── */

interface FunnelStage {
  stage: string;
  count: number;
  percentage: number;
}

interface WeeklyTrend {
  week: string;
  count: number;
}

interface CockpitData {
  total: number;
  statusCounts: Record<string, number>;
  funnel: FunnelStage[];
  weeklyTrend: WeeklyTrend[];
  stats: {
    applicationsPerWeek: number;
    successRate: number;
    avgResponseDays: number;
    interviewRate: number;
    offerRate: number;
    totalInterviews: number;
    totalOffers: number;
    totalRejected: number;
    totalAccepted: number;
  };
  prognosis: {
    weeksToOffer: number | null;
    applicationsPerWeek: number;
    interviewRate: number;
    offerRate: number;
  };
}

/* ── Funnel-Stage Labels ────────────────────────────────────────────────── */

const STAGE_LABELS: Record<string, string> = {
  APPLIED: "Beworben",
  REVIEWED: "Gesichtet",
  INTERVIEW_SCHEDULED: "Eingeladen",
  INTERVIEWED: "Interview",
  OFFER_RECEIVED: "Angebot",
  ACCEPTED: "Zusage",
};

const STAGE_COLORS: Record<string, string> = {
  APPLIED: "from-blue-500 to-blue-600",
  REVIEWED: "from-cyan-500 to-cyan-600",
  INTERVIEW_SCHEDULED: "from-violet-500 to-violet-600",
  INTERVIEWED: "from-amber-500 to-amber-600",
  OFFER_RECEIVED: "from-emerald-500 to-emerald-600",
  ACCEPTED: "from-green-400 to-green-500",
};

const STAGE_BG: Record<string, string> = {
  APPLIED: "bg-blue-500/10 border-blue-500/30",
  REVIEWED: "bg-cyan-500/10 border-cyan-500/30",
  INTERVIEW_SCHEDULED: "bg-violet-500/10 border-violet-500/30",
  INTERVIEWED: "bg-amber-500/10 border-amber-500/30",
  OFFER_RECEIVED: "bg-emerald-500/10 border-emerald-500/30",
  ACCEPTED: "bg-green-500/10 border-green-500/30",
};

/* ── Content Component ─────────────────────────────────────────────────── */

function CockpitContent() {
  const [data, setData] = useState<CockpitData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [aiAnalysis, setAiAnalysis] = useState<string | null>(null);
  const [aiLoading, setAiLoading] = useState(false);

  const fetchData = useCallback(async () => {
    try {
      setLoading(true);
      const res = await fetch("/api/cockpit");
      if (!res.ok) throw new Error("Daten konnten nicht geladen werden");
      const json = await res.json();
      setData(json);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unbekannter Fehler");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const requestAiAnalysis = async () => {
    try {
      setAiLoading(true);
      const res = await fetch("/api/cockpit", { method: "POST" });
      if (!res.ok) throw new Error("KI-Analyse fehlgeschlagen");
      const json = await res.json();
      setAiAnalysis(json.analysis);
    } catch {
      setAiAnalysis("Die KI-Analyse konnte leider nicht erstellt werden. Bitte versuche es erneut.");
    } finally {
      setAiLoading(false);
    }
  };

  // ── Loading State ──────────────────────────────────────────────────
  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="text-center space-y-4">
          <div className="w-12 h-12 border-4 border-blue-500/30 border-t-blue-500 rounded-full animate-spin mx-auto" />
          <p className="text-(--muted) text-sm">Cockpit-Daten werden geladen...</p>
        </div>
      </div>
    );
  }

  // ── Error State ────────────────────────────────────────────────────
  if (error || !data) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="bg-red-500/10 border border-red-500/30 rounded-xl p-6 max-w-md text-center">
          <svg className="w-10 h-10 text-red-400 mx-auto mb-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.964-.833-2.732 0L4.082 16.5c-.77.833.192 2.5 1.732 2.5z" />
          </svg>
          <p className="text-red-300 font-medium">{error || "Keine Daten verfügbar"}</p>
          <button onClick={fetchData} className="mt-4 px-4 py-2 bg-red-500/20 hover:bg-red-500/30 border border-red-500/40 rounded-lg text-sm text-red-300 transition-colors">
            Erneut versuchen
          </button>
        </div>
      </div>
    );
  }

  const maxTrend = Math.max(...data.weeklyTrend.map((w) => w.count), 1);

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* ── Header ────────────────────────────────────────────────── */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-foreground">
            Bewerbungs-Cockpit
          </h1>
          <p className="text-(--muted) mt-1">
            Deine Bewerbungspipeline auf einen Blick
          </p>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-sm text-(--muted)">
            {data.total} Bewerbungen gesamt
          </span>
          <button
            onClick={fetchData}
            className="px-3 py-2 bg-(--card) border border-(--border) rounded-lg text-sm hover:bg-(--surface) transition-colors"
          >
            Aktualisieren
          </button>
        </div>
      </div>

      {/* ── KPI Cards ─────────────────────────────────────────────── */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KPICard
          label="Bewerbungen / Woche"
          value={data.stats.applicationsPerWeek.toString()}
          sub="Letzte 4 Wochen"
          icon={
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6" /></svg>
          }
          color="blue"
        />
        <KPICard
          label="Erfolgsquote"
          value={`${data.stats.successRate}%`}
          sub={`${data.stats.totalAccepted} Zusagen`}
          icon={
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
          }
          color="green"
        />
        <KPICard
          label="Antwortzeit"
          value={data.stats.avgResponseDays > 0 ? `${data.stats.avgResponseDays} Tage` : "---"}
          sub="Durchschnitt"
          icon={
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
          }
          color="amber"
        />
        <KPICard
          label="Interview-Rate"
          value={`${data.stats.interviewRate}%`}
          sub={`${data.stats.totalInterviews} Interviews`}
          icon={
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" /></svg>
          }
          color="violet"
        />
      </div>

      {/* ── Conversion Funnel ─────────────────────────────────────── */}
      <div className="bg-(--card) border border-(--border) rounded-xl p-6">
        <h2 className="text-lg font-semibold mb-6 flex items-center gap-2">
          <svg className="w-5 h-5 text-blue-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 4h13M3 8h9m-9 4h6m4 0l4-4m0 0l4 4m-4-4v12" />
          </svg>
          Conversion-Funnel
        </h2>
        <div className="space-y-4">
          {data.funnel.map((stage, i) => {
            const widthPct = data.total > 0 ? Math.max((stage.count / data.total) * 100, 3) : 3;
            return (
              <div key={stage.stage} className="space-y-1.5">
                <div className="flex items-center justify-between text-sm">
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-foreground">
                      {STAGE_LABELS[stage.stage] || stage.stage}
                    </span>
                    {i > 0 && data.funnel[i - 1].count > 0 && (
                      <span className="text-xs text-(--muted)">
                        ({Math.round((stage.count / data.funnel[i - 1].count) * 100)}% Conversion)
                      </span>
                    )}
                  </div>
                  <span className="font-mono text-(--muted)">
                    {stage.count} <span className="text-xs">({stage.percentage}%)</span>
                  </span>
                </div>
                <div className="w-full h-8 bg-(--surface) rounded-lg overflow-hidden relative">
                  <div
                    className={`h-full bg-gradient-to-r ${STAGE_COLORS[stage.stage] || "from-gray-500 to-gray-600"} rounded-lg transition-all duration-700 ease-out flex items-center justify-end pr-2`}
                    style={{ width: `${widthPct}%` }}
                  >
                    {stage.count > 0 && widthPct > 15 && (
                      <span className="text-xs font-bold text-white drop-shadow-sm">
                        {stage.count}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* ── Prognose + KI-Analyse ─────────────────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Prognose-Box */}
        <div className="bg-(--card) border border-(--border) rounded-xl p-6">
          <h2 className="text-lg font-semibold mb-4 flex items-center gap-2">
            <svg className="w-5 h-5 text-violet-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z" />
            </svg>
            KI-Prognose
          </h2>

          {data.prognosis.weeksToOffer !== null ? (
            <div className="space-y-4">
              <div className="bg-gradient-to-br from-violet-500/10 to-blue-500/10 border border-violet-500/20 rounded-xl p-5">
                <p className="text-sm text-(--muted) mb-1">Geschätzte Zeit bis zum nächsten Angebot</p>
                <p className="text-3xl font-bold text-violet-300">
                  ~{data.prognosis.weeksToOffer} {data.prognosis.weeksToOffer === 1 ? "Woche" : "Wochen"}
                </p>
                <p className="text-xs text-(--muted) mt-2">
                  Basierend auf: {data.prognosis.applicationsPerWeek} Bewerbungen/Woche,{" "}
                  {data.prognosis.interviewRate}% Interview-Rate, {data.prognosis.offerRate}% Angebot-Rate
                </p>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <MiniStat label="Interview-Rate" value={`${data.prognosis.interviewRate}%`} />
                <MiniStat label="Angebot-Rate" value={`${data.prognosis.offerRate}%`} />
                <MiniStat label="Bew./Woche" value={`${data.prognosis.applicationsPerWeek}`} />
              </div>
            </div>
          ) : (
            <div className="bg-(--surface) rounded-xl p-5 text-center">
              <p className="text-(--muted) text-sm">
                Noch nicht genug Daten für eine Prognose.
                <br />
                Bewirb dich weiter, um eine Vorhersage zu erhalten.
              </p>
            </div>
          )}
        </div>

        {/* KI-Analyse */}
        <div className="bg-(--card) border border-(--border) rounded-xl p-6">
          <h2 className="text-lg font-semibold mb-4 flex items-center gap-2">
            <svg className="w-5 h-5 text-emerald-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
            </svg>
            KI-Karriere-Analyse
          </h2>

          {aiAnalysis ? (
            <div className="bg-(--surface) rounded-xl p-4">
              <p className="text-sm text-foreground whitespace-pre-wrap leading-relaxed">
                {aiAnalysis}
              </p>
              <button
                onClick={requestAiAnalysis}
                disabled={aiLoading}
                className="mt-4 text-xs text-blue-400 hover:text-blue-300 transition-colors"
              >
                Neue Analyse anfordern
              </button>
            </div>
          ) : (
            <div className="text-center py-6">
              <p className="text-(--muted) text-sm mb-4">
                Lass dir von der KI eine personalisierte Analyse deiner Bewerbungsstrategie erstellen.
              </p>
              <button
                onClick={requestAiAnalysis}
                disabled={aiLoading || data.total === 0}
                className="px-5 py-2.5 bg-gradient-to-r from-emerald-600 to-blue-600 hover:from-emerald-500 hover:to-blue-500 text-white rounded-lg text-sm font-medium transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2 mx-auto"
              >
                {aiLoading ? (
                  <>
                    <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    Analyse läuft...
                  </>
                ) : (
                  <>
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
                    </svg>
                    KI-Analyse starten
                  </>
                )}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* ── Wöchentlicher Trend ───────────────────────────────────── */}
      <div className="bg-(--card) border border-(--border) rounded-xl p-6">
        <h2 className="text-lg font-semibold mb-6 flex items-center gap-2">
          <svg className="w-5 h-5 text-blue-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 12l3-3 3 3 4-4M8 21l4-4 4 4M3 4h18M4 4h16v12a1 1 0 01-1 1H5a1 1 0 01-1-1V4z" />
          </svg>
          Bewerbungen pro Woche (letzte 12 Wochen)
        </h2>

        <div className="flex items-end gap-2 h-48">
          {data.weeklyTrend.map((week, i) => {
            const heightPct = maxTrend > 0 ? (week.count / maxTrend) * 100 : 0;
            const isLatest = i === data.weeklyTrend.length - 1;
            return (
              <div key={week.week} className="flex-1 flex flex-col items-center gap-1 group">
                <span className="text-xs font-mono text-(--muted) opacity-0 group-hover:opacity-100 transition-opacity">
                  {week.count}
                </span>
                <div className="w-full relative" style={{ height: "160px" }}>
                  <div
                    className={`absolute bottom-0 w-full rounded-t-md transition-all duration-500 ${
                      isLatest
                        ? "bg-gradient-to-t from-blue-600 to-blue-400"
                        : "bg-gradient-to-t from-slate-600 to-slate-500 group-hover:from-blue-600/70 group-hover:to-blue-400/70"
                    }`}
                    style={{ height: `${Math.max(heightPct, 2)}%` }}
                  />
                </div>
                <span className="text-[10px] text-(--muted) truncate w-full text-center">
                  {week.week}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* ── Status-Verteilung Detail ──────────────────────────────── */}
      <div className="bg-(--card) border border-(--border) rounded-xl p-6">
        <h2 className="text-lg font-semibold mb-4 flex items-center gap-2">
          <svg className="w-5 h-5 text-amber-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 3.055A9.001 9.001 0 1020.945 13H11V3.055z" />
          </svg>
          Status-Verteilung
        </h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          {Object.entries(data.statusCounts)
            .sort(([, a], [, b]) => b - a)
            .map(([status, count]) => (
              <div
                key={status}
                className={`rounded-lg border p-3 text-center ${STAGE_BG[status] || "bg-(--surface) border-(--border)"}`}
              >
                <p className="text-lg font-bold text-foreground">{count}</p>
                <p className="text-xs text-(--muted) mt-0.5">{STATUS_LABELS[status] || status}</p>
              </div>
            ))}
        </div>
      </div>
    </div>
  );
}

/* ── Status Labels (alle) ──────────────────────────────────────────────── */

const STATUS_LABELS: Record<string, string> = {
  APPLIED: "Beworben",
  REVIEWED: "Gesichtet",
  INTERVIEW_SCHEDULED: "Eingeladen",
  INTERVIEWED: "Interview gehabt",
  OFFER_RECEIVED: "Angebot erhalten",
  ACCEPTED: "Zusage",
  REJECTED: "Absage",
  WITHDRAWN: "Zurückgezogen",
  GHOSTING: "Ghosting",
  OTHER: "Sonstiges",
  INITIATIVE: "Initiativ",
  SAVED: "Gespeichert",
  TASK_RECEIVED: "Aufgabe erhalten",
  TASK_SUBMITTED: "Aufgabe eingereicht",
  NEGOTIATION: "Verhandlung",
};

/* ── Reusable Sub-Components ───────────────────────────────────────────── */

function KPICard({
  label,
  value,
  sub,
  icon,
  color,
}: {
  label: string;
  value: string;
  sub: string;
  icon: React.ReactNode;
  color: string;
}) {
  const colorMap: Record<string, string> = {
    blue: "from-blue-500/20 to-blue-600/5 border-blue-500/20 text-blue-400",
    green: "from-emerald-500/20 to-emerald-600/5 border-emerald-500/20 text-emerald-400",
    amber: "from-amber-500/20 to-amber-600/5 border-amber-500/20 text-amber-400",
    violet: "from-violet-500/20 to-violet-600/5 border-violet-500/20 text-violet-400",
  };
  const cls = colorMap[color] || colorMap.blue;

  return (
    <div className={`bg-gradient-to-br ${cls} border rounded-xl p-4 sm:p-5`}>
      <div className="flex items-center gap-2 mb-2">
        <span className={cls.split(" ").pop()}>{icon}</span>
        <span className="text-xs sm:text-sm text-(--muted)">{label}</span>
      </div>
      <p className="text-xl sm:text-2xl font-bold text-foreground">{value}</p>
      <p className="text-xs text-(--muted) mt-1">{sub}</p>
    </div>
  );
}

function MiniStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="bg-(--surface) rounded-lg p-3 text-center">
      <p className="text-lg font-bold text-foreground">{value}</p>
      <p className="text-[11px] text-(--muted) mt-0.5">{label}</p>
    </div>
  );
}

/* ── Page Export ────────────────────────────────────────────────────────── */

export default function CockpitPage() {
  return (
    <ProtectedRoute>
      <MainLayout>
        <CockpitContent />
      </MainLayout>
    </ProtectedRoute>
  );
}
