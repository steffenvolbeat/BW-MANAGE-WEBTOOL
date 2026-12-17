"use client";

import { useState } from "react";
import MainLayout from "@/components/layout/MainLayout";
import ProtectedRoute from "@/components/ProtectedRoute";

/* ─── Types ─────────────────────────────────────────────────────────────────── */

interface SalaryBand {
  min: number;
  median: number;
  max: number;
  currency: string;
  period: string;
}

interface NegotiationTip {
  tip: string;
  impact: "HIGH" | "MEDIUM" | "LOW";
}

interface Comparison {
  desiredVsMarket: "ABOVE" | "WITHIN" | "BELOW";
  percentile: number;
  explanation: string;
}

interface SalaryAnalysis {
  salaryBand: SalaryBand;
  cityFactor: string;
  experienceFactor: string;
  demandLevel: "HIGH" | "MEDIUM" | "LOW";
  demandExplanation: string;
  comparison: Comparison;
  negotiationTips: NegotiationTip[];
  bonusFactors: string[];
  industryBenchmark: string;
  trend: "RISING" | "STABLE" | "DECLINING";
  trendExplanation: string;
  topPayingCompanies: string[];
  summary: string;
}

/* ─── Helpers ───────────────────────────────────────────────────────────────── */

const fmt = (n: number) => n?.toLocaleString("de-DE") + " €";

/* ─── Content ───────────────────────────────────────────────────────────────── */

function SalaryRadarContent() {
  const [form, setForm] = useState({
    position: "",
    city: "",
    country: "Deutschland",
    yearsXP: "",
    skills: "",
    industry: "",
    desiredSalary: "",
  });

  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<SalaryAnalysis | null>(null);
  const [error, setError] = useState("");

  const update = (key: string, value: string) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  async function analyze() {
    if (!form.position || !form.city) {
      setError("Bitte Position und Stadt eingeben.");
      return;
    }
    setLoading(true);
    setError("");
    setResult(null);

    try {
      const res = await fetch("/api/salary-radar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          yearsXP: form.yearsXP ? Number(form.yearsXP) : undefined,
          desiredSalary: form.desiredSalary ? Number(form.desiredSalary) : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Fehler bei der Analyse");
      setResult(data.analysis as SalaryAnalysis);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Unbekannter Fehler");
    } finally {
      setLoading(false);
    }
  }

  // Gauge calculation
  const gaugePercent = result?.comparison?.percentile ?? 50;
  const desiredNum = form.desiredSalary ? Number(form.desiredSalary) : null;

  const demandColor = (level: string) => {
    if (level === "HIGH") return "text-green-400";
    if (level === "MEDIUM") return "text-yellow-400";
    return "text-red-400";
  };

  const demandLabel = (level: string) => {
    if (level === "HIGH") return "Hoch";
    if (level === "MEDIUM") return "Mittel";
    return "Niedrig";
  };

  const trendIcon = (t: string) => {
    if (t === "RISING") return { path: "M2.25 18L9 11.25l4.306 4.307a11.95 11.95 0 015.814-5.519l2.74-1.22m0 0l-5.94-2.281m5.94 2.28l-2.28 5.941", color: "text-green-400", label: "Steigend" };
    if (t === "DECLINING") return { path: "M2.25 6L9 12.75l4.286-4.286a11.948 11.948 0 014.306 6.43l.776 2.898m0 0l3.182-5.511m-3.182 5.51l-5.511-3.181", color: "text-red-400", label: "Sinkend" };
    return { path: "M7.5 21L3 16.5m0 0L7.5 12M3 16.5h13.5m0-13.5L21 7.5m0 0L16.5 12M21 7.5H7.5", color: "text-yellow-400", label: "Stabil" };
  };

  const comparisonColor = (c: string) => {
    if (c === "ABOVE") return "text-amber-400";
    if (c === "WITHIN") return "text-green-400";
    return "text-blue-400";
  };

  const comparisonLabel = (c: string) => {
    if (c === "ABOVE") return "Über dem Markt";
    if (c === "WITHIN") return "Im Marktbereich";
    return "Unter dem Markt";
  };

  const impactColor = (impact: string) => {
    if (impact === "HIGH") return "bg-green-500/15 text-green-400 border-green-500/30";
    if (impact === "MEDIUM") return "bg-yellow-500/15 text-yellow-400 border-yellow-500/30";
    return "bg-gray-500/15 text-gray-400 border-gray-500/30";
  };

  return (
    <div className="max-w-6xl mx-auto">
      {/* Header */}
      <div className="mb-8">
        <div className="flex items-center gap-3 mb-2">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-cyan-500 to-blue-600 flex items-center justify-center">
            <svg className="w-5 h-5 text-white" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" d="M3 13.125C3 12.504 3.504 12 4.125 12h2.25c.621 0 1.125.504 1.125 1.125v6.75C7.5 20.496 6.996 21 6.375 21h-2.25A1.125 1.125 0 013 19.875v-6.75zM9.75 8.625c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125v11.25c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V8.625zM16.5 4.125c0-.621.504-1.125 1.125-1.125h2.25C20.496 3 21 3.504 21 4.125v15.75c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V4.125z" />
            </svg>
          </div>
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold text-white">
              Live-Gehaltsradar
            </h1>
            <p className="text-sm text-gray-400">
              KI-gestützte Gehaltsanalyse für den DACH-Raum
            </p>
          </div>
        </div>
      </div>

      {/* Input Form */}
      <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-6 mb-6">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-1">Position *</label>
            <input
              type="text"
              value={form.position}
              onChange={(e) => update("position", e.target.value)}
              placeholder="z.B. Senior Frontend Developer"
              className="w-full px-4 py-2.5 bg-[var(--surface)] border border-[var(--border)] rounded-xl text-white placeholder:text-gray-500 focus:outline-none focus:ring-2 focus:ring-cyan-500/50 focus:border-cyan-500"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-1">Stadt *</label>
            <input
              type="text"
              value={form.city}
              onChange={(e) => update("city", e.target.value)}
              placeholder="z.B. München, Zürich, Wien..."
              className="w-full px-4 py-2.5 bg-[var(--surface)] border border-[var(--border)] rounded-xl text-white placeholder:text-gray-500 focus:outline-none focus:ring-2 focus:ring-cyan-500/50 focus:border-cyan-500"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-1">Land</label>
            <select
              value={form.country}
              onChange={(e) => update("country", e.target.value)}
              className="w-full px-4 py-2.5 bg-[var(--surface)] border border-[var(--border)] rounded-xl text-white focus:outline-none focus:ring-2 focus:ring-cyan-500/50 focus:border-cyan-500"
            >
              <option value="Deutschland">Deutschland</option>
              <option value="Österreich">Österreich</option>
              <option value="Schweiz">Schweiz</option>
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-1">Berufserfahrung (Jahre)</label>
            <input
              type="number"
              min="0"
              max="50"
              value={form.yearsXP}
              onChange={(e) => update("yearsXP", e.target.value)}
              placeholder="z.B. 5"
              className="w-full px-4 py-2.5 bg-[var(--surface)] border border-[var(--border)] rounded-xl text-white placeholder:text-gray-500 focus:outline-none focus:ring-2 focus:ring-cyan-500/50 focus:border-cyan-500"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-1">Skills (optional)</label>
            <input
              type="text"
              value={form.skills}
              onChange={(e) => update("skills", e.target.value)}
              placeholder="z.B. React, TypeScript, AWS..."
              className="w-full px-4 py-2.5 bg-[var(--surface)] border border-[var(--border)] rounded-xl text-white placeholder:text-gray-500 focus:outline-none focus:ring-2 focus:ring-cyan-500/50 focus:border-cyan-500"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-1">Branche (optional)</label>
            <input
              type="text"
              value={form.industry}
              onChange={(e) => update("industry", e.target.value)}
              placeholder="z.B. FinTech, Automotive, SaaS..."
              className="w-full px-4 py-2.5 bg-[var(--surface)] border border-[var(--border)] rounded-xl text-white placeholder:text-gray-500 focus:outline-none focus:ring-2 focus:ring-cyan-500/50 focus:border-cyan-500"
            />
          </div>
        </div>

        {/* Desired Salary */}
        <div className="mb-6">
          <label className="block text-sm font-medium text-gray-300 mb-1">Dein Wunschgehalt (EUR/Jahr, optional)</label>
          <input
            type="number"
            min="0"
            value={form.desiredSalary}
            onChange={(e) => update("desiredSalary", e.target.value)}
            placeholder="z.B. 75000"
            className="w-full md:w-1/2 px-4 py-2.5 bg-[var(--surface)] border border-[var(--border)] rounded-xl text-white placeholder:text-gray-500 focus:outline-none focus:ring-2 focus:ring-cyan-500/50 focus:border-cyan-500"
          />
        </div>

        {/* Analyze Button */}
        <button
          onClick={analyze}
          disabled={loading}
          className="w-full py-3 px-6 bg-gradient-to-r from-cyan-600 to-blue-600 hover:from-cyan-500 hover:to-blue-500 disabled:from-gray-600 disabled:to-gray-600 text-white font-semibold rounded-xl transition-all duration-200 flex items-center justify-center gap-2"
        >
          {loading ? (
            <>
              <svg className="w-5 h-5 animate-spin" fill="none" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
              </svg>
              Gehaltsmarkt wird analysiert...
            </>
          ) : (
            <>
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" d="M3 13.125C3 12.504 3.504 12 4.125 12h2.25c.621 0 1.125.504 1.125 1.125v6.75C7.5 20.496 6.996 21 6.375 21h-2.25A1.125 1.125 0 013 19.875v-6.75zM9.75 8.625c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125v11.25c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V8.625zM16.5 4.125c0-.621.504-1.125 1.125-1.125h2.25C20.496 3 21 3.504 21 4.125v15.75c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V4.125z" />
              </svg>
              Gehalt analysieren
            </>
          )}
        </button>
      </div>

      {/* Error */}
      {error && (
        <div className="bg-red-500/10 border border-red-500/30 rounded-xl p-4 mb-6">
          <p className="text-red-400 text-sm">{error}</p>
        </div>
      )}

      {/* Results */}
      {result && (
        <div className="space-y-6">
          {/* Salary Gauge - Main Visual */}
          <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-6">
            <h2 className="text-lg font-semibold text-white mb-6 text-center">Gehaltsband</h2>

            {/* Visual Salary Bar */}
            <div className="max-w-2xl mx-auto mb-8">
              {/* Labels */}
              <div className="flex justify-between text-sm mb-2">
                <span className="text-gray-400">Min</span>
                <span className="text-gray-400">Median</span>
                <span className="text-gray-400">Max</span>
              </div>

              {/* Bar */}
              <div className="relative h-10 rounded-xl overflow-hidden bg-gray-800">
                {/* Gradient bar */}
                <div className="absolute inset-0 bg-gradient-to-r from-blue-600 via-cyan-500 to-green-500 rounded-xl" />

                {/* Median marker */}
                <div className="absolute top-0 bottom-0 w-0.5 bg-white/80" style={{ left: "50%" }} />

                {/* Desired salary marker */}
                {desiredNum && result.salaryBand && (
                  <div
                    className="absolute top-0 bottom-0 w-1 bg-yellow-400 z-10"
                    style={{
                      left: `${Math.max(0, Math.min(100, ((desiredNum - result.salaryBand.min) / (result.salaryBand.max - result.salaryBand.min)) * 100))}%`,
                    }}
                  >
                    <div className="absolute -top-7 left-1/2 -translate-x-1/2 whitespace-nowrap">
                      <span className="text-xs bg-yellow-500/20 text-yellow-300 border border-yellow-500/30 px-2 py-0.5 rounded-md">
                        Dein Wunsch
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {/* Values */}
              <div className="flex justify-between text-sm mt-2">
                <span className="text-blue-400 font-semibold">{fmt(result.salaryBand?.min ?? 0)}</span>
                <span className="text-cyan-400 font-bold text-lg">{fmt(result.salaryBand?.median ?? 0)}</span>
                <span className="text-green-400 font-semibold">{fmt(result.salaryBand?.max ?? 0)}</span>
              </div>
            </div>

            {/* Comparison */}
            {result.comparison && desiredNum && (
              <div className="text-center bg-[var(--surface)] border border-[var(--border)] rounded-xl p-4 max-w-lg mx-auto">
                <p className="text-sm text-gray-400 mb-1">Dein Wunschgehalt: <span className="text-white font-semibold">{fmt(desiredNum)}</span></p>
                <p className={`text-lg font-bold ${comparisonColor(result.comparison.desiredVsMarket)}`}>
                  {comparisonLabel(result.comparison.desiredVsMarket)}
                </p>
                <p className="text-xs text-gray-500 mt-1">Perzentile: {result.comparison.percentile}%</p>
                <p className="text-sm text-gray-400 mt-2">{result.comparison.explanation}</p>
              </div>
            )}
          </div>

          {/* Stats Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {/* Demand */}
            <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-5">
              <p className="text-xs text-gray-500 uppercase tracking-wider mb-1">Nachfrage</p>
              <p className={`text-xl font-bold ${demandColor(result.demandLevel)}`}>
                {demandLabel(result.demandLevel)}
              </p>
              <p className="text-xs text-gray-400 mt-2">{result.demandExplanation}</p>
            </div>

            {/* Trend */}
            <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-5">
              <p className="text-xs text-gray-500 uppercase tracking-wider mb-1">Gehaltstrend</p>
              <div className="flex items-center gap-2">
                <svg className={`w-5 h-5 ${trendIcon(result.trend).color}`} fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" d={trendIcon(result.trend).path} />
                </svg>
                <span className={`text-xl font-bold ${trendIcon(result.trend).color}`}>
                  {trendIcon(result.trend).label}
                </span>
              </div>
              <p className="text-xs text-gray-400 mt-2">{result.trendExplanation}</p>
            </div>

            {/* Industry */}
            <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-5">
              <p className="text-xs text-gray-500 uppercase tracking-wider mb-1">Branchenvergleich</p>
              <p className="text-sm text-gray-300 mt-1">{result.industryBenchmark}</p>
            </div>
          </div>

          {/* Factors */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-5">
              <h3 className="text-sm font-semibold text-cyan-400 mb-2 flex items-center gap-2">
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M15 10.5a3 3 0 11-6 0 3 3 0 016 0z" />
                  <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 10.5c0 7.142-7.5 11.25-7.5 11.25S4.5 17.642 4.5 10.5a7.5 7.5 0 1115 0z" />
                </svg>
                Standortfaktor
              </h3>
              <p className="text-sm text-gray-300">{result.cityFactor}</p>
            </div>
            <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-5">
              <h3 className="text-sm font-semibold text-cyan-400 mb-2 flex items-center gap-2">
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M4.26 10.147a60.436 60.436 0 00-.491 6.347A48.627 48.627 0 0112 20.904a48.627 48.627 0 018.232-4.41 60.46 60.46 0 00-.491-6.347m-15.482 0a50.57 50.57 0 00-2.658-.813A59.905 59.905 0 0112 3.493a59.902 59.902 0 0110.399 5.84c-.896.248-1.783.52-2.658.814m-15.482 0A50.697 50.697 0 0112 13.489a50.702 50.702 0 017.74-3.342" />
                </svg>
                Erfahrungsfaktor
              </h3>
              <p className="text-sm text-gray-300">{result.experienceFactor}</p>
            </div>
          </div>

          {/* Negotiation Tips */}
          <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-6">
            <h2 className="text-lg font-semibold text-white mb-4 flex items-center gap-2">
              <svg className="w-5 h-5 text-cyan-400" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 18v-5.25m0 0a6.01 6.01 0 001.5-.189m-1.5.189a6.01 6.01 0 01-1.5-.189m3.75 7.478a12.06 12.06 0 01-4.5 0m3.75 2.383a14.406 14.406 0 01-3 0M14.25 18v-.192c0-.983.658-1.823 1.508-2.316a7.5 7.5 0 10-7.517 0c.85.493 1.509 1.333 1.509 2.316V18" />
              </svg>
              Verhandlungstipps
            </h2>
            <div className="space-y-3">
              {result.negotiationTips?.map((tip, i) => (
                <div key={i} className="bg-[var(--surface)] border border-[var(--border)] rounded-xl p-4 flex items-start gap-3">
                  <span className={`px-2 py-0.5 text-xs font-medium rounded-md border shrink-0 mt-0.5 ${impactColor(tip.impact)}`}>
                    {tip.impact === "HIGH" ? "Hoch" : tip.impact === "MEDIUM" ? "Mittel" : "Niedrig"}
                  </span>
                  <p className="text-sm text-gray-300">{tip.tip}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Bonus Factors + Top Companies */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-6">
              <h3 className="text-sm font-semibold text-white mb-3 flex items-center gap-2">
                <svg className="w-4 h-4 text-cyan-400" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
                </svg>
                Gehaltssteigerungsfaktoren
              </h3>
              <ul className="space-y-2">
                {result.bonusFactors?.map((f, i) => (
                  <li key={i} className="flex items-start gap-2 text-sm text-gray-300">
                    <svg className="w-4 h-4 text-green-400 shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" />
                    </svg>
                    {f}
                  </li>
                ))}
              </ul>
            </div>
            <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-6">
              <h3 className="text-sm font-semibold text-white mb-3 flex items-center gap-2">
                <svg className="w-4 h-4 text-cyan-400" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 21h19.5m-18-18v18m10.5-18v18m6-13.5V21M6.75 6.75h.75m-.75 3h.75m-.75 3h.75m3-6h.75m-.75 3h.75m-.75 3h.75M6.75 21v-3.375c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125V21M3 3h12m-.75 4.5H21m-3.75 7.5h.008v.008h-.008v-.008zm0 3h.008v.008h-.008v-.008z" />
                </svg>
                Top-Arbeitgeber in der Region
              </h3>
              <ul className="space-y-2">
                {result.topPayingCompanies?.map((c, i) => (
                  <li key={i} className="flex items-start gap-2 text-sm text-gray-300">
                    <svg className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M11.48 3.499a.562.562 0 011.04 0l2.125 5.111a.563.563 0 00.475.345l5.518.442c.499.04.701.663.321.988l-4.204 3.602a.563.563 0 00-.182.557l1.285 5.385a.562.562 0 01-.84.61l-4.725-2.885a.563.563 0 00-.586 0L6.982 20.54a.562.562 0 01-.84-.61l1.285-5.386a.562.562 0 00-.182-.557l-4.204-3.602a.563.563 0 01.321-.988l5.518-.442a.563.563 0 00.475-.345L11.48 3.5z" />
                    </svg>
                    {c}
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {/* Summary */}
          <div className="bg-gradient-to-r from-cyan-500/10 to-blue-500/10 border border-cyan-500/20 rounded-2xl p-6">
            <h2 className="text-lg font-semibold text-white mb-2 flex items-center gap-2">
              <svg className="w-5 h-5 text-cyan-400" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              Zusammenfassung
            </h2>
            <p className="text-gray-300 leading-relaxed">{result.summary}</p>
          </div>
        </div>
      )}
    </div>
  );
}

/* ─── Page Export ────────────────────────────────────────────────────────────── */

export default function SalaryRadarPage() {
  return (
    <ProtectedRoute>
      <MainLayout>
        <SalaryRadarContent />
      </MainLayout>
    </ProtectedRoute>
  );
}
