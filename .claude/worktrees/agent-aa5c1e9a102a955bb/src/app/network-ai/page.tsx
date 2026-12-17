"use client";

import { useState, useEffect, useCallback } from "react";
import ReactMarkdown from "react-markdown";
import MainLayout from "@/components/layout/MainLayout";
import ProtectedRoute from "@/components/ProtectedRoute";

// ── Typen ────────────────────────────────────────────────────────────────────

interface Contact {
  id: string;
  firstName: string;
  lastName: string;
  company: string | null;
  position: string | null;
  email: string | null;
  contactType: string;
}

interface AnalysisResult {
  analysis: string;
  networkScore: number | null;
  contactCount: number;
  applicationCount: number;
  action: string;
}

// ── Markdown-Renderer ────────────────────────────────────────────────────────

function MdContent({ content }: { content: string }) {
  return (
    <ReactMarkdown
      components={{
        h1: ({ children }) => (
          <h1 className="font-bold text-lg mb-2 mt-4 first:mt-0 text-white">
            {children}
          </h1>
        ),
        h2: ({ children }) => (
          <h2 className="font-bold text-base mb-2 mt-4 first:mt-0 text-purple-300">
            {children}
          </h2>
        ),
        h3: ({ children }) => (
          <h3 className="font-semibold text-sm mb-1 mt-3 text-blue-300">
            {children}
          </h3>
        ),
        p: ({ children }) => (
          <p className="mb-2 last:mb-0 leading-relaxed text-sm text-(--muted)">
            {children}
          </p>
        ),
        ul: ({ children }) => (
          <ul className="list-disc list-inside mb-2 space-y-1">{children}</ul>
        ),
        ol: ({ children }) => (
          <ol className="list-decimal list-inside mb-2 space-y-1">
            {children}
          </ol>
        ),
        li: ({ children }) => (
          <li className="text-sm leading-relaxed text-(--muted)">{children}</li>
        ),
        strong: ({ children }) => (
          <strong className="font-semibold text-white">{children}</strong>
        ),
        em: ({ children }) => <em className="italic">{children}</em>,
        blockquote: ({ children }) => (
          <blockquote className="border-l-2 border-purple-400 pl-3 italic text-(--muted) mb-2">
            {children}
          </blockquote>
        ),
      }}
    >
      {content}
    </ReactMarkdown>
  );
}

// ── Score-Ring ────────────────────────────────────────────────────────────────

function ScoreRing({ score }: { score: number }) {
  const radius = 54;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (score / 100) * circumference;
  const color =
    score >= 70
      ? "text-green-400"
      : score >= 40
        ? "text-yellow-400"
        : "text-red-400";

  return (
    <div className="relative w-36 h-36 mx-auto">
      <svg className="w-full h-full -rotate-90" viewBox="0 0 120 120">
        <circle
          cx="60"
          cy="60"
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth="8"
          className="text-white/10"
        />
        <circle
          cx="60"
          cy="60"
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth="8"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          strokeLinecap="round"
          className={`${color} transition-all duration-1000`}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className={`text-3xl font-bold ${color}`}>{score}</span>
        <span className="text-xs text-(--muted)">/ 100</span>
      </div>
    </div>
  );
}

// ── Haupt-Content ────────────────────────────────────────────────────────────

function NetworkAIContent() {
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [loading, setLoading] = useState(true);
  const [analyzing, setAnalyzing] = useState(false);
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [activeTab, setActiveTab] = useState<
    "analyze" | "recommend" | "letter"
  >("analyze");
  const [selectedContact, setSelectedContact] = useState<string>("");
  const [error, setError] = useState<string>("");

  // Kontakte laden
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/contacts", { signal: controller.signal })
      .then((r) => r.json())
      .then((data) => {
        setContacts(Array.isArray(data) ? data : []);
        setLoading(false);
      })
      .catch((err) => {
        if (err instanceof Error && err.name === "AbortError") return;
        setLoading(false);
      });
    return () => controller.abort();
  }, []);

  const runAnalysis = useCallback(
    async (action: "analyze" | "recommend" | "letter") => {
      setAnalyzing(true);
      setError("");
      setResult(null);

      try {
        const res = await fetch("/api/network-ai", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action,
            contactId: action === "letter" ? selectedContact : undefined,
          }),
        });

        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData.error || `Fehler ${res.status}`);
        }

        const data = await res.json();
        setResult(data);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Unbekannter Fehler"
        );
      } finally {
        setAnalyzing(false);
      }
    },
    [selectedContact]
  );

  if (loading) {
    return (
      <div className="flex items-center justify-center py-32">
        <div className="text-center">
          <div className="w-16 h-16 border-4 border-purple-500 border-t-transparent rounded-full animate-spin mx-auto mb-4" />
          <p className="text-(--muted)">Netzwerk wird geladen...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto">
      {/* Header */}
      <div className="mb-8">
        <div className="flex items-center gap-3 mb-2">
          <div className="w-10 h-10 bg-gradient-to-br from-purple-500 to-blue-600 rounded-xl flex items-center justify-center">
            <svg
              className="w-6 h-6 text-white"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={2}
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M18 18.72a9.094 9.094 0 003.741-.479 3 3 0 00-4.682-2.72m.94 3.198l.001.031c0 .225-.012.447-.037.666A11.944 11.944 0 0112 21c-2.17 0-4.207-.576-5.963-1.584A6.062 6.062 0 016 18.719m12 0a5.971 5.971 0 00-.941-3.197m0 0A5.995 5.995 0 0012 12.75a5.995 5.995 0 00-5.058 2.772m0 0a3 3 0 00-4.681 2.72 8.986 8.986 0 003.74.477m.94-3.197a5.971 5.971 0 00-.94 3.197M15 6.75a3 3 0 11-6 0 3 3 0 016 0zm6 3a2.25 2.25 0 11-4.5 0 2.25 2.25 0 014.5 0zm-13.5 0a2.25 2.25 0 11-4.5 0 2.25 2.25 0 014.5 0z"
              />
            </svg>
          </div>
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold">
              KI-Netzwerk-Empfehlungen
            </h1>
            <p className="text-(--muted) text-sm">
              Analysiere dein berufliches Netzwerk und erhalte personalisierte
              Networking-Strategien
            </p>
          </div>
        </div>
      </div>

      {/* Statistiken */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
        {[
          {
            label: "Kontakte",
            value: contacts.length,
            color: "from-purple-500/20 to-purple-600/10 border-purple-500/30",
            text: "text-purple-400",
          },
          {
            label: "Recruiter",
            value: contacts.filter((c) => c.contactType === "RECRUITER").length,
            color: "from-blue-500/20 to-blue-600/10 border-blue-500/30",
            text: "text-blue-400",
          },
          {
            label: "Mit Firma",
            value: contacts.filter((c) => c.company).length,
            color: "from-green-500/20 to-green-600/10 border-green-500/30",
            text: "text-green-400",
          },
          {
            label: "Mit E-Mail",
            value: contacts.filter((c) => c.email).length,
            color: "from-amber-500/20 to-amber-600/10 border-amber-500/30",
            text: "text-amber-400",
          },
        ].map((stat) => (
          <div
            key={stat.label}
            className={`bg-gradient-to-br ${stat.color} border rounded-xl p-4 text-center`}
          >
            <p className={`text-2xl font-bold ${stat.text}`}>{stat.value}</p>
            <p className="text-xs text-(--muted)">{stat.label}</p>
          </div>
        ))}
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 mb-6">
        {[
          {
            id: "analyze" as const,
            label: "Netzwerk-Analyse",
            icon: (
              <svg
                className="w-4 h-4"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M3.75 3v11.25A2.25 2.25 0 006 16.5h2.25M3.75 3h-1.5m1.5 0h16.5m0 0h1.5m-1.5 0v11.25A2.25 2.25 0 0118 16.5h-2.25m-7.5 0h7.5m-7.5 0l-1 3m8.5-3l1 3m0 0l.5 1.5m-.5-1.5h-9.5m0 0l-.5 1.5"
                />
              </svg>
            ),
          },
          {
            id: "recommend" as const,
            label: "Empfehlungen",
            icon: (
              <svg
                className="w-4 h-4"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M9.813 15.904L9 18.75l-.813-2.846a4.5 4.5 0 00-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 003.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 003.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 00-3.09 3.09z"
                />
              </svg>
            ),
          },
          {
            id: "letter" as const,
            label: "Nachricht generieren",
            icon: (
              <svg
                className="w-4 h-4"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M21.75 6.75v10.5a2.25 2.25 0 01-2.25 2.25h-15a2.25 2.25 0 01-2.25-2.25V6.75m19.5 0A2.25 2.25 0 0019.5 4.5h-15a2.25 2.25 0 00-2.25 2.25m19.5 0v.243a2.25 2.25 0 01-1.07 1.916l-7.5 4.615a2.25 2.25 0 01-2.36 0L3.32 8.91a2.25 2.25 0 01-1.07-1.916V6.75"
                />
              </svg>
            ),
          },
        ].map((tab) => (
          <button
            key={tab.id}
            onClick={() => {
              setActiveTab(tab.id);
              setResult(null);
              setError("");
            }}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-lg font-medium text-sm transition border ${
              activeTab === tab.id
                ? "bg-purple-600 text-white border-purple-600 shadow-lg shadow-purple-600/25"
                : "bg-(--card) border-(--border) text-(--muted) hover:border-purple-400 hover:text-white"
            }`}
          >
            {tab.icon}
            {tab.label}
          </button>
        ))}
      </div>

      {/* Letter-Tab: Kontaktauswahl */}
      {activeTab === "letter" && (
        <div className="mb-6">
          <label className="block text-sm font-medium text-(--muted) mb-2">
            Kontakt auswaehlen
          </label>
          <select
            value={selectedContact}
            onChange={(e) => setSelectedContact(e.target.value)}
            className="w-full max-w-md px-4 py-3 bg-(--card) border border-(--border) rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-purple-500 appearance-none cursor-pointer"
          >
            <option value="">-- Kontakt waehlen --</option>
            {contacts.map((c) => (
              <option key={c.id} value={c.id}>
                {c.firstName} {c.lastName}
                {c.company ? ` (${c.company})` : ""}
              </option>
            ))}
          </select>
        </div>
      )}

      {/* Analyse starten */}
      <button
        onClick={() => runAnalysis(activeTab)}
        disabled={analyzing || (activeTab === "letter" && !selectedContact)}
        className="w-full sm:w-auto px-8 py-3 bg-gradient-to-r from-purple-600 to-blue-600 text-white font-semibold rounded-xl hover:from-purple-700 hover:to-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-all shadow-lg shadow-purple-600/25 mb-8"
      >
        {analyzing ? (
          <span className="flex items-center gap-2">
            <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
            KI analysiert...
          </span>
        ) : activeTab === "analyze" ? (
          "Netzwerk analysieren"
        ) : activeTab === "recommend" ? (
          "Empfehlungen generieren"
        ) : (
          "Nachricht generieren"
        )}
      </button>

      {/* Fehler */}
      {error && (
        <div className="mb-6 p-4 bg-red-500/10 border border-red-500/30 rounded-xl text-red-400 text-sm">
          {error}
        </div>
      )}

      {/* Ergebnis */}
      {result && (
        <div className="space-y-6">
          {/* Score-Karte */}
          {result.networkScore !== null && (
            <div className="bg-(--card) border border-(--border) rounded-2xl p-6">
              <h2 className="text-lg font-semibold text-center mb-4">
                Dein Netzwerk-Score
              </h2>
              <ScoreRing score={result.networkScore} />
              <div className="flex justify-center gap-6 mt-4 text-sm text-(--muted)">
                <span>
                  {result.contactCount} Kontakte
                </span>
                <span>
                  {result.applicationCount} Bewerbungen
                </span>
              </div>
            </div>
          )}

          {/* KI-Analyse */}
          <div className="bg-(--card) border border-(--border) rounded-2xl p-6">
            <div className="flex items-center gap-2 mb-4">
              <div className="w-8 h-8 bg-gradient-to-br from-purple-500 to-blue-500 rounded-lg flex items-center justify-center">
                <svg
                  className="w-5 h-5 text-white"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth={2}
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M9.813 15.904L9 18.75l-.813-2.846a4.5 4.5 0 00-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 003.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 003.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 00-3.09 3.09z"
                  />
                </svg>
              </div>
              <h2 className="text-lg font-semibold">KI-Analyse</h2>
            </div>
            <div className="prose prose-invert max-w-none">
              <MdContent content={result.analysis} />
            </div>
          </div>

          {/* Kopieren-Button */}
          {activeTab === "letter" && (
            <button
              onClick={() => {
                navigator.clipboard.writeText(result.analysis);
              }}
              className="flex items-center gap-2 px-4 py-2 bg-(--card) border border-(--border) rounded-lg text-sm text-(--muted) hover:text-white hover:border-purple-400 transition"
            >
              <svg
                className="w-4 h-4"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M15.666 3.888A2.25 2.25 0 0013.5 2.25h-3c-1.03 0-1.9.693-2.166 1.638m7.332 0c.055.194.084.4.084.612v0a.75.75 0 01-.75.75H9.75a.75.75 0 01-.75-.75v0c0-.212.03-.418.084-.612m7.332 0c.646.049 1.288.11 1.927.184 1.1.128 1.907 1.077 1.907 2.185V19.5a2.25 2.25 0 01-2.25 2.25H6.75A2.25 2.25 0 014.5 19.5V6.257c0-1.108.806-2.057 1.907-2.185a48.208 48.208 0 011.927-.184"
                />
              </svg>
              In Zwischenablage kopieren
            </button>
          )}
        </div>
      )}

      {/* Empty State */}
      {!result && !analyzing && !error && (
        <div className="text-center py-16">
          <div className="w-20 h-20 bg-gradient-to-br from-purple-500/20 to-blue-500/20 rounded-2xl flex items-center justify-center mx-auto mb-4">
            <svg
              className="w-10 h-10 text-purple-400"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={1.5}
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M18 18.72a9.094 9.094 0 003.741-.479 3 3 0 00-4.682-2.72m.94 3.198l.001.031c0 .225-.012.447-.037.666A11.944 11.944 0 0112 21c-2.17 0-4.207-.576-5.963-1.584A6.062 6.062 0 016 18.719m12 0a5.971 5.971 0 00-.941-3.197m0 0A5.995 5.995 0 0012 12.75a5.995 5.995 0 00-5.058 2.772m0 0a3 3 0 00-4.681 2.72 8.986 8.986 0 003.74.477m.94-3.197a5.971 5.971 0 00-.94 3.197M15 6.75a3 3 0 11-6 0 3 3 0 016 0zm6 3a2.25 2.25 0 11-4.5 0 2.25 2.25 0 014.5 0zm-13.5 0a2.25 2.25 0 11-4.5 0 2.25 2.25 0 014.5 0z"
              />
            </svg>
          </div>
          <h3 className="text-lg font-semibold mb-2">
            Bereit fuer die Analyse
          </h3>
          <p className="text-(--muted) text-sm max-w-md mx-auto">
            {contacts.length === 0
              ? "Fuege zuerst Kontakte hinzu, um dein Netzwerk analysieren zu lassen."
              : `Du hast ${contacts.length} Kontakte. Klicke oben auf den Button, um dein Netzwerk von der KI analysieren zu lassen.`}
          </p>
        </div>
      )}
    </div>
  );
}

// ── Page Export ───────────────────────────────────────────────────────────────

export default function NetworkAIPage() {
  return (
    <ProtectedRoute>
      <MainLayout>
        <NetworkAIContent />
      </MainLayout>
    </ProtectedRoute>
  );
}
