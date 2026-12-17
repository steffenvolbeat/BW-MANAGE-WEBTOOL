"use client";

import { useState } from "react";
import MainLayout from "@/components/layout/MainLayout";
import ProtectedRoute from "@/components/ProtectedRoute";

/* ─── Types ─────────────────────────────────────────────────────────────────── */

interface CvSuggestion {
  category: string;
  suggestion: string;
  priority: "HIGH" | "MEDIUM" | "LOW";
}

interface CoverLetter {
  subject: string;
  salutation: string;
  paragraphs: string[];
  closing: string;
}

interface AutopilotResult {
  coverLetter: CoverLetter;
  cvSuggestions: CvSuggestion[];
  matchScore: number;
  matchExplanation: string;
  applicationTips: string[];
  keywordsToHighlight: string[];
  salaryEstimate: string;
}

/* ─── Content ───────────────────────────────────────────────────────────────── */

function AutopilotContent() {
  const [form, setForm] = useState({
    jobTitle: "",
    company: "",
    location: "",
    country: "Deutschland",
    jobUrl: "",
    description: "",
    requirements: "",
    userSkills: "",
    userExperience: "",
  });

  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<AutopilotResult | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [activeTab, setActiveTab] = useState<"letter" | "cv" | "tips">("letter");

  const update = (key: string, value: string) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  async function generate() {
    if (!form.jobTitle || !form.company || !form.location) {
      setError("Bitte Jobtitel, Unternehmen und Standort eingeben.");
      return;
    }
    setLoading(true);
    setError("");
    setResult(null);
    setSaved(false);

    try {
      const res = await fetch("/api/autopilot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Fehler bei der Generierung");
      setResult(data.result as AutopilotResult);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Unbekannter Fehler");
    } finally {
      setLoading(false);
    }
  }

  async function saveAsApplication() {
    setSaving(true);
    try {
      const res = await fetch("/api/autopilot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, saveApplication: true }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Fehler beim Speichern");
      setSaved(true);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Speichern fehlgeschlagen");
    } finally {
      setSaving(false);
    }
  }

  const priorityColor = (p: string) => {
    if (p === "HIGH") return "text-red-400 bg-red-500/10 border-red-500/30";
    if (p === "MEDIUM") return "text-yellow-400 bg-yellow-500/10 border-yellow-500/30";
    return "text-green-400 bg-green-500/10 border-green-500/30";
  };

  const priorityLabel = (p: string) => {
    if (p === "HIGH") return "Hoch";
    if (p === "MEDIUM") return "Mittel";
    return "Niedrig";
  };

  return (
    <div className="max-w-6xl mx-auto">
      {/* Header */}
      <div className="mb-8">
        <div className="flex items-center gap-3 mb-2">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-violet-500 to-purple-600 flex items-center justify-center">
            <svg className="w-5 h-5 text-white" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 13.5l10.5-11.25L12 10.5h8.25L9.75 21.75 12 13.5H3.75z" />
            </svg>
          </div>
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold text-white">
              Bewerbungs-Autopilot
            </h1>
            <p className="text-sm text-gray-400">
              KI generiert Anschreiben + CV-Optimierung in Sekunden
            </p>
          </div>
        </div>
      </div>

      {/* Input Form */}
      <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-6 mb-6">
        <h2 className="text-lg font-semibold text-white mb-4 flex items-center gap-2">
          <svg className="w-5 h-5 text-violet-400" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 14.25v-2.625a3.375 3.375 0 00-3.375-3.375h-1.5A1.125 1.125 0 0113.5 7.125v-1.5a3.375 3.375 0 00-3.375-3.375H8.25m0 12.75h7.5m-7.5 3H12M10.5 2.25H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 00-9-9z" />
          </svg>
          Stelleninformationen
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-1">Jobtitel *</label>
            <input
              type="text"
              value={form.jobTitle}
              onChange={(e) => update("jobTitle", e.target.value)}
              placeholder="z.B. Senior Frontend Developer"
              className="w-full px-4 py-2.5 bg-[var(--surface)] border border-[var(--border)] rounded-xl text-white placeholder:text-gray-500 focus:outline-none focus:ring-2 focus:ring-violet-500/50 focus:border-violet-500"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-1">Unternehmen *</label>
            <input
              type="text"
              value={form.company}
              onChange={(e) => update("company", e.target.value)}
              placeholder="z.B. SAP SE"
              className="w-full px-4 py-2.5 bg-[var(--surface)] border border-[var(--border)] rounded-xl text-white placeholder:text-gray-500 focus:outline-none focus:ring-2 focus:ring-violet-500/50 focus:border-violet-500"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-1">Standort *</label>
            <input
              type="text"
              value={form.location}
              onChange={(e) => update("location", e.target.value)}
              placeholder="z.B. Berlin"
              className="w-full px-4 py-2.5 bg-[var(--surface)] border border-[var(--border)] rounded-xl text-white placeholder:text-gray-500 focus:outline-none focus:ring-2 focus:ring-violet-500/50 focus:border-violet-500"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-1">Land</label>
            <select
              value={form.country}
              onChange={(e) => update("country", e.target.value)}
              className="w-full px-4 py-2.5 bg-[var(--surface)] border border-[var(--border)] rounded-xl text-white focus:outline-none focus:ring-2 focus:ring-violet-500/50 focus:border-violet-500"
            >
              <option value="Deutschland">Deutschland</option>
              <option value="Österreich">Österreich</option>
              <option value="Schweiz">Schweiz</option>
              <option value="Remote">Remote</option>
            </select>
          </div>
        </div>

        <div className="mb-4">
          <label className="block text-sm font-medium text-gray-300 mb-1">Job-URL (optional)</label>
          <input
            type="url"
            value={form.jobUrl}
            onChange={(e) => update("jobUrl", e.target.value)}
            placeholder="https://..."
            className="w-full px-4 py-2.5 bg-[var(--surface)] border border-[var(--border)] rounded-xl text-white placeholder:text-gray-500 focus:outline-none focus:ring-2 focus:ring-violet-500/50 focus:border-violet-500"
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-1">Stellenbeschreibung (optional)</label>
            <textarea
              value={form.description}
              onChange={(e) => update("description", e.target.value)}
              placeholder="Kopiere hier die Stellenbeschreibung ein..."
              rows={4}
              className="w-full px-4 py-2.5 bg-[var(--surface)] border border-[var(--border)] rounded-xl text-white placeholder:text-gray-500 focus:outline-none focus:ring-2 focus:ring-violet-500/50 focus:border-violet-500 resize-none"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-1">Anforderungen (optional)</label>
            <textarea
              value={form.requirements}
              onChange={(e) => update("requirements", e.target.value)}
              placeholder="z.B. 3+ Jahre React, TypeScript, REST APIs..."
              rows={4}
              className="w-full px-4 py-2.5 bg-[var(--surface)] border border-[var(--border)] rounded-xl text-white placeholder:text-gray-500 focus:outline-none focus:ring-2 focus:ring-violet-500/50 focus:border-violet-500 resize-none"
            />
          </div>
        </div>

        <h2 className="text-lg font-semibold text-white mb-4 mt-6 flex items-center gap-2">
          <svg className="w-5 h-5 text-violet-400" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 6a3.75 3.75 0 11-7.5 0 3.75 3.75 0 017.5 0zM4.501 20.118a7.5 7.5 0 0114.998 0A17.933 17.933 0 0112 21.75c-2.676 0-5.216-.584-7.499-1.632z" />
          </svg>
          Dein Profil (optional, verbessert die Qualität)
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-1">Deine Fähigkeiten</label>
            <textarea
              value={form.userSkills}
              onChange={(e) => update("userSkills", e.target.value)}
              placeholder="z.B. React, TypeScript, Node.js, Docker..."
              rows={3}
              className="w-full px-4 py-2.5 bg-[var(--surface)] border border-[var(--border)] rounded-xl text-white placeholder:text-gray-500 focus:outline-none focus:ring-2 focus:ring-violet-500/50 focus:border-violet-500 resize-none"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-1">Deine Berufserfahrung</label>
            <textarea
              value={form.userExperience}
              onChange={(e) => update("userExperience", e.target.value)}
              placeholder="z.B. 5 Jahre als Fullstack Developer bei XY..."
              rows={3}
              className="w-full px-4 py-2.5 bg-[var(--surface)] border border-[var(--border)] rounded-xl text-white placeholder:text-gray-500 focus:outline-none focus:ring-2 focus:ring-violet-500/50 focus:border-violet-500 resize-none"
            />
          </div>
        </div>

        {/* Generate Button */}
        <button
          onClick={generate}
          disabled={loading}
          className="w-full py-3 px-6 bg-gradient-to-r from-violet-600 to-purple-600 hover:from-violet-500 hover:to-purple-500 disabled:from-gray-600 disabled:to-gray-600 text-white font-semibold rounded-xl transition-all duration-200 flex items-center justify-center gap-2"
        >
          {loading ? (
            <>
              <svg className="w-5 h-5 animate-spin" fill="none" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
              </svg>
              KI generiert Bewerbung...
            </>
          ) : (
            <>
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 13.5l10.5-11.25L12 10.5h8.25L9.75 21.75 12 13.5H3.75z" />
              </svg>
              Bewerbung generieren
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
          {/* Match Score + Quick Stats */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {/* Match Score */}
            <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-6 text-center">
              <div className="relative w-24 h-24 mx-auto mb-3">
                <svg className="w-24 h-24 -rotate-90" viewBox="0 0 100 100">
                  <circle cx="50" cy="50" r="42" fill="none" stroke="currentColor" strokeWidth="8" className="text-gray-700" />
                  <circle
                    cx="50" cy="50" r="42" fill="none"
                    strokeWidth="8"
                    strokeLinecap="round"
                    strokeDasharray={`${(result.matchScore / 100) * 264} 264`}
                    className={result.matchScore >= 70 ? "stroke-green-500" : result.matchScore >= 40 ? "stroke-yellow-500" : "stroke-red-500"}
                  />
                </svg>
                <span className="absolute inset-0 flex items-center justify-center text-2xl font-bold text-white">
                  {result.matchScore}%
                </span>
              </div>
              <p className="text-sm text-gray-400">Match-Score</p>
              <p className="text-xs text-gray-500 mt-1">{result.matchExplanation}</p>
            </div>

            {/* Keywords */}
            <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-6">
              <h3 className="text-sm font-medium text-gray-400 mb-3">Keywords hervorheben</h3>
              <div className="flex flex-wrap gap-2">
                {result.keywordsToHighlight?.map((kw, i) => (
                  <span key={i} className="px-2.5 py-1 text-xs font-medium bg-violet-500/15 text-violet-300 border border-violet-500/30 rounded-lg">
                    {kw}
                  </span>
                ))}
              </div>
            </div>

            {/* Salary */}
            <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-6">
              <h3 className="text-sm font-medium text-gray-400 mb-3">Gehaltsschätzung</h3>
              <p className="text-lg font-semibold text-white">{result.salaryEstimate || "Nicht verfügbar"}</p>
            </div>
          </div>

          {/* Tabs */}
          <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl overflow-hidden">
            <div className="flex border-b border-[var(--border)]">
              {[
                { key: "letter" as const, label: "Anschreiben", icon: "M19.5 14.25v-2.625a3.375 3.375 0 00-3.375-3.375h-1.5A1.125 1.125 0 0113.5 7.125v-1.5a3.375 3.375 0 00-3.375-3.375H8.25m0 12.75h7.5m-7.5 3H12M10.5 2.25H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 00-9-9z" },
                { key: "cv" as const, label: "CV-Tipps", icon: "M9 12h3.75M9 15h3.75M9 18h3.75m3 .75H18a2.25 2.25 0 002.25-2.25V6.108c0-1.135-.845-2.098-1.976-2.192a48.424 48.424 0 00-1.123-.08m-5.801 0c-.065.21-.1.433-.1.664 0 .414.336.75.75.75h4.5a.75.75 0 00.75-.75 2.25 2.25 0 00-.1-.664m-5.8 0A2.251 2.251 0 0113.5 2.25H15c1.012 0 1.867.668 2.15 1.586m-5.8 0c-.376.023-.75.05-1.124.08C9.095 4.01 8.25 4.973 8.25 6.108V8.25m0 0H4.875c-.621 0-1.125.504-1.125 1.125v11.25c0 .621.504 1.125 1.125 1.125h9.75c.621 0 1.125-.504 1.125-1.125V9.375c0-.621-.504-1.125-1.125-1.125H8.25z" },
                { key: "tips" as const, label: "Bewerbungstipps", icon: "M12 18v-5.25m0 0a6.01 6.01 0 001.5-.189m-1.5.189a6.01 6.01 0 01-1.5-.189m3.75 7.478a12.06 12.06 0 01-4.5 0m3.75 2.383a14.406 14.406 0 01-3 0M14.25 18v-.192c0-.983.658-1.823 1.508-2.316a7.5 7.5 0 10-7.517 0c.85.493 1.509 1.333 1.509 2.316V18" },
              ].map((tab) => (
                <button
                  key={tab.key}
                  onClick={() => setActiveTab(tab.key)}
                  className={`flex-1 px-4 py-3 text-sm font-medium flex items-center justify-center gap-2 transition-colors ${
                    activeTab === tab.key
                      ? "text-violet-400 border-b-2 border-violet-500 bg-violet-500/5"
                      : "text-gray-400 hover:text-gray-300"
                  }`}
                >
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" d={tab.icon} />
                  </svg>
                  <span className="hidden sm:inline">{tab.label}</span>
                </button>
              ))}
            </div>

            <div className="p-6">
              {/* Cover Letter Tab */}
              {activeTab === "letter" && result.coverLetter && (
                <div className="space-y-4">
                  <div className="bg-[var(--surface)] border border-[var(--border)] rounded-xl p-6">
                    <p className="font-semibold text-white mb-1">{result.coverLetter.subject}</p>
                    <p className="text-gray-300 mb-4">{result.coverLetter.salutation}</p>
                    {result.coverLetter.paragraphs?.map((p, i) => (
                      <p key={i} className="text-gray-300 mb-3 leading-relaxed">{p}</p>
                    ))}
                    <p className="text-gray-300 mt-4">{result.coverLetter.closing}</p>
                  </div>

                  <button
                    onClick={() => {
                      const text = [
                        result.coverLetter.subject,
                        "",
                        result.coverLetter.salutation,
                        "",
                        ...result.coverLetter.paragraphs,
                        "",
                        result.coverLetter.closing,
                      ].join("\n");
                      navigator.clipboard.writeText(text);
                    }}
                    className="px-4 py-2 bg-violet-600/20 text-violet-300 border border-violet-500/30 rounded-lg hover:bg-violet-600/30 transition-colors text-sm flex items-center gap-2"
                  >
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M15.666 3.888A2.25 2.25 0 0013.5 2.25h-3c-1.03 0-1.9.693-2.166 1.638m7.332 0c.055.194.084.4.084.612v0a.75.75 0 01-.75.75H9.75a.75.75 0 01-.75-.75v0c0-.212.03-.418.084-.612m7.332 0c.646.049 1.288.11 1.927.184 1.1.128 1.907 1.077 1.907 2.185V19.5a2.25 2.25 0 01-2.25 2.25H6.75A2.25 2.25 0 014.5 19.5V6.257c0-1.108.806-2.057 1.907-2.185a48.208 48.208 0 011.927-.184" />
                    </svg>
                    In Zwischenablage kopieren
                  </button>
                </div>
              )}

              {/* CV Suggestions Tab */}
              {activeTab === "cv" && (
                <div className="space-y-3">
                  {result.cvSuggestions?.map((s, i) => (
                    <div key={i} className="bg-[var(--surface)] border border-[var(--border)] rounded-xl p-4 flex items-start gap-3">
                      <span className={`px-2 py-0.5 text-xs font-medium rounded-md border shrink-0 mt-0.5 ${priorityColor(s.priority)}`}>
                        {priorityLabel(s.priority)}
                      </span>
                      <div>
                        <p className="text-sm font-medium text-violet-300">{s.category}</p>
                        <p className="text-sm text-gray-300 mt-1">{s.suggestion}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Tips Tab */}
              {activeTab === "tips" && (
                <div className="space-y-3">
                  {result.applicationTips?.map((tip, i) => (
                    <div key={i} className="bg-[var(--surface)] border border-[var(--border)] rounded-xl p-4 flex items-start gap-3">
                      <span className="w-6 h-6 rounded-full bg-violet-500/20 text-violet-400 flex items-center justify-center text-xs font-bold shrink-0">
                        {i + 1}
                      </span>
                      <p className="text-sm text-gray-300">{tip}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Save Button */}
          <div className="flex justify-center">
            <button
              onClick={saveAsApplication}
              disabled={saving || saved}
              className={`px-8 py-3 rounded-xl font-semibold text-sm transition-all duration-200 flex items-center gap-2 ${
                saved
                  ? "bg-green-600/20 text-green-400 border border-green-500/30"
                  : "bg-gradient-to-r from-emerald-600 to-green-600 hover:from-emerald-500 hover:to-green-500 text-white"
              }`}
            >
              {saved ? (
                <>
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                  Als Bewerbung gespeichert
                </>
              ) : saving ? (
                <>
                  <svg className="w-5 h-5 animate-spin" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                  </svg>
                  Speichern...
                </>
              ) : (
                <>
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
                  </svg>
                  Als Bewerbung speichern
                </>
              )}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/* ─── Page Export ────────────────────────────────────────────────────────────── */

export default function AutopilotPage() {
  return (
    <ProtectedRoute>
      <MainLayout>
        <AutopilotContent />
      </MainLayout>
    </ProtectedRoute>
  );
}
