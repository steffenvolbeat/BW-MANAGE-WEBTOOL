"use client";

import { useState, useEffect } from "react";
import MainLayout from "@/components/layout/MainLayout";
import ProtectedRoute from "@/components/ProtectedRoute";
import {
  LinkIcon,
  ArrowUpTrayIcon,
  UserGroupIcon,
  BriefcaseIcon,
  SparklesIcon,
  CheckCircleIcon,
  XCircleIcon,
  ChevronDownIcon,
  ChevronUpIcon,
} from "@heroicons/react/24/outline";

/* ─── Types ─────────────────────────────────────────────────────────────────── */

interface WorkEntry {
  company: string;
  title: string;
  description: string;
  location: string;
  startedOn: string;
  finishedOn: string;
}

interface EduEntry {
  school: string;
  degree: string;
  startDate: string;
  endDate: string;
  notes: string;
  activities: string;
}

interface Connection {
  firstName: string;
  lastName: string;
  email: string;
  company: string;
  position: string;
  linkedIn: string;
  connectedOn: string;
}

interface SavedJob {
  title: string;
  company: string;
  location: string;
  savedOn: string;
  url: string;
}

interface ParsedProfile {
  profile: { firstName: string; lastName: string; headline: string; summary: string; location: string };
  workExperience: WorkEntry[];
  education: EduEntry[];
  skills: string[];
  connections: Connection[];
  savedJobs: SavedJob[];
  stats: { workCount: number; eduCount: number; skillCount: number; connectionCount: number; jobCount: number };
}

interface QuickWin {
  action: string;
  impact: "Hoch" | "Mittel" | "Gering";
  effort: "Klein" | "Mittel" | "Groß";
}

interface AnalysisResult {
  score: number;
  scoreLabel: string;
  strengths: string[];
  weaknesses: string[];
  quickWins: QuickWin[];
  headlineOptimized: string;
  keywordsToAdd: string[];
  networkingTip: string;
  summary: string;
}

type Tab = "urls" | "linkedin" | "xing" | "contacts" | "jobs" | "analyze";

/* ─── Helpers ────────────────────────────────────────────────────────────────── */

const TABS: { id: Tab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: "urls", label: "Profil-URLs", icon: LinkIcon },
  { id: "linkedin", label: "LinkedIn Import", icon: ArrowUpTrayIcon },
  { id: "xing", label: "XING Import", icon: ArrowUpTrayIcon },
  { id: "contacts", label: "Kontakte", icon: UserGroupIcon },
  { id: "jobs", label: "Jobs", icon: BriefcaseIcon },
  { id: "analyze", label: "KI-Analyse", icon: SparklesIcon },
];

const IMPACT_COLOR: Record<string, string> = {
  Hoch: "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300",
  Mittel: "bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-300",
  Gering: "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-300",
};

/* ─── Content ────────────────────────────────────────────────────────────────── */

function LinkedInSyncContent() {
  const [activeTab, setActiveTab] = useState<Tab>("urls");
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; msg: string } | null>(null);

  // Tab: URLs
  const [linkedinUrl, setLinkedinUrl] = useState("");
  const [xingUrl, setXingUrl] = useState("");

  // Tab: LinkedIn CSV-Inputs
  const [csvFiles, setCsvFiles] = useState({
    profile: "",
    positions: "",
    education: "",
    skills: "",
    connections: "",
    savedJobs: "",
  });

  // Tab: XING JSON
  const [xingJson, setXingJson] = useState("");

  // Parsed data
  const [parsed, setParsed] = useState<ParsedProfile | null>(null);
  const [parseSource, setParseSource] = useState<"linkedin" | "xing">("linkedin");

  // Analysis
  const [analysis, setAnalysis] = useState<AnalysisResult | null>(null);

  // Contact import state
  const [selectedContacts, setSelectedContacts] = useState<Set<number>>(new Set());
  const [contactsExpanded, setContactsExpanded] = useState(false);
  const [importResult, setImportResult] = useState<{ imported: number; skipped: number } | null>(null);

  // Jobs import state
  const [selectedJobs, setSelectedJobs] = useState<Set<number>>(new Set());
  const [jobsResult, setJobsResult] = useState<{ imported: number; skipped: number } | null>(null);

  // Gespeicherte URLs laden
  useEffect(() => {
    fetch("/api/linkedin-sync")
      .then((r) => r.json())
      .then((d) => {
        if (d.linkedinUrl) setLinkedinUrl(d.linkedinUrl);
        if (d.xingUrl) setXingUrl(d.xingUrl);
      })
      .catch(() => {});
  }, []);

  function showFeedback(type: "ok" | "err", msg: string) {
    setFeedback({ type, msg });
    setTimeout(() => setFeedback(null), 4000);
  }

  /* ── URLs speichern ─────────────────────────────────────────────────────── */
  async function saveUrls() {
    setLoading(true);
    try {
      const res = await fetch("/api/linkedin-sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "save-urls", linkedinUrl, xingUrl }),
      });
      if (!res.ok) throw new Error();
      showFeedback("ok", "URLs gespeichert!");
    } catch {
      showFeedback("err", "Fehler beim Speichern.");
    } finally {
      setLoading(false);
    }
  }

  /* ── LinkedIn CSV parsen ────────────────────────────────────────────────── */
  async function parseLinkedIn() {
    setLoading(true);
    try {
      const res = await fetch("/api/linkedin-sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "parse-linkedin",
          profileCsv: csvFiles.profile,
          positionsCsv: csvFiles.positions,
          educationCsv: csvFiles.education,
          skillsCsv: csvFiles.skills,
          connectionsCsv: csvFiles.connections,
          savedJobsCsv: csvFiles.savedJobs,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setParsed(data);
      setParseSource("linkedin");
      setSelectedContacts(new Set(data.connections.map((_: Connection, i: number) => i)));
      setSelectedJobs(new Set(data.savedJobs.map((_: SavedJob, i: number) => i)));
      setActiveTab("contacts");
      showFeedback("ok", `Profil geparst: ${data.stats.connectionCount} Kontakte, ${data.stats.jobCount} Jobs`);
    } catch (e) {
      showFeedback("err", e instanceof Error ? e.message : "Parse-Fehler");
    } finally {
      setLoading(false);
    }
  }

  /* ── XING JSON parsen ───────────────────────────────────────────────────── */
  async function parseXing() {
    setLoading(true);
    try {
      const res = await fetch("/api/linkedin-sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "parse-xing", jsonText: xingJson }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setParsed(data);
      setParseSource("xing");
      setActiveTab("analyze");
      showFeedback("ok", `XING-Profil geparst: ${data.stats.skillCount} Skills`);
    } catch (e) {
      showFeedback("err", e instanceof Error ? e.message : "Parse-Fehler");
    } finally {
      setLoading(false);
    }
  }

  /* ── Kontakte importieren ───────────────────────────────────────────────── */
  async function importContacts() {
    if (!parsed || selectedContacts.size === 0) return;
    setLoading(true);
    const toImport = parsed.connections.filter((_, i) => selectedContacts.has(i));
    try {
      const res = await fetch("/api/linkedin-sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "import-contacts", connections: toImport }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setImportResult(data);
      showFeedback("ok", `${data.imported} Kontakte importiert, ${data.skipped} übersprungen`);
    } catch (e) {
      showFeedback("err", e instanceof Error ? e.message : "Import-Fehler");
    } finally {
      setLoading(false);
    }
  }

  /* ── Jobs importieren ───────────────────────────────────────────────────── */
  async function importJobs() {
    if (!parsed || selectedJobs.size === 0) return;
    setLoading(true);
    const toImport = parsed.savedJobs.filter((_, i) => selectedJobs.has(i));
    try {
      const res = await fetch("/api/linkedin-sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "import-jobs", jobs: toImport }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setJobsResult(data);
      showFeedback("ok", `${data.imported} Jobs importiert`);
    } catch (e) {
      showFeedback("err", e instanceof Error ? e.message : "Import-Fehler");
    } finally {
      setLoading(false);
    }
  }

  /* ── KI-Analyse ─────────────────────────────────────────────────────────── */
  async function runAnalysis() {
    if (!parsed) {
      showFeedback("err", "Bitte zuerst ein Profil importieren (LinkedIn oder XING).");
      return;
    }
    setLoading(true);
    try {
      const res = await fetch("/api/linkedin-sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "analyze",
          profile: parsed.profile,
          workExperience: parsed.workExperience,
          education: parsed.education,
          skills: parsed.skills,
          source: parseSource === "xing" ? "XING" : "LinkedIn",
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setAnalysis(data.analysis);
    } catch (e) {
      showFeedback("err", e instanceof Error ? e.message : "Analyse-Fehler");
    } finally {
      setLoading(false);
    }
  }

  /* ── CSV-Datei lesen ────────────────────────────────────────────────────── */
  function handleFileRead(field: keyof typeof csvFiles) {
    return (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = (ev) => {
        setCsvFiles((prev) => ({ ...prev, [field]: ev.target?.result as string }));
      };
      reader.readAsText(file, "UTF-8");
    };
  }

  /* ── Render ─────────────────────────────────────────────────────────────── */

  const scoreColor =
    !analysis ? ""
    : analysis.score >= 80 ? "text-green-600 dark:text-green-400"
    : analysis.score >= 60 ? "text-yellow-600 dark:text-yellow-400"
    : "text-red-600 dark:text-red-400";

  return (
    <div className="max-w-5xl mx-auto p-4 md:p-6 space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center gap-3">
        <div className="w-12 h-12 rounded-xl bg-linear-to-br from-blue-500 to-indigo-600 flex items-center justify-center shrink-0">
          <LinkIcon className="w-6 h-6 text-white" />
        </div>
        <div>
          <h1 className="text-2xl font-bold text-foreground">LinkedIn / XING Profil-Sync</h1>
          <p className="text-(--muted) text-sm mt-0.5">
            Profildaten importieren, Kontakte & Jobs synchronisieren, KI-Optimierung
          </p>
        </div>
        {parsed && (
          <div className="md:ml-auto flex items-center gap-2 bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800 px-3 py-1.5 rounded-lg text-sm text-green-700 dark:text-green-300">
            <CheckCircleIcon className="w-4 h-4" />
            Profil geladen: {parsed.profile.firstName} {parsed.profile.lastName}
          </div>
        )}
      </div>

      {/* Feedback-Banner */}
      {feedback && (
        <div className={`flex items-center gap-2 px-4 py-3 rounded-lg text-sm font-medium ${
          feedback.type === "ok"
            ? "bg-green-50 dark:bg-green-900/20 text-green-700 dark:text-green-300 border border-green-200 dark:border-green-800"
            : "bg-red-50 dark:bg-red-900/20 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-800"
        }`}>
          {feedback.type === "ok" ? <CheckCircleIcon className="w-4 h-4" /> : <XCircleIcon className="w-4 h-4" />}
          {feedback.msg}
        </div>
      )}

      {/* Stats-Strip (wenn Profil geladen) */}
      {parsed && (
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
          {[
            { label: "Stellen", val: parsed.stats.workCount, icon: "💼" },
            { label: "Ausbildung", val: parsed.stats.eduCount, icon: "🎓" },
            { label: "Skills", val: parsed.stats.skillCount, icon: "⚡" },
            { label: "Kontakte", val: parsed.stats.connectionCount, icon: "👥" },
            { label: "Saved Jobs", val: parsed.stats.jobCount, icon: "📌" },
          ].map((s) => (
            <div key={s.label} className="bg-(--card) border border-(--border) rounded-xl p-3 text-center">
              <div className="text-2xl mb-1">{s.icon}</div>
              <div className="text-xl font-bold text-foreground">{s.val}</div>
              <div className="text-xs text-(--muted)">{s.label}</div>
            </div>
          ))}
        </div>
      )}

      {/* Tabs */}
      <div className="flex gap-1 flex-wrap bg-(--surface) border border-(--border) p-1 rounded-xl">
        {TABS.map((t) => {
          const Icon = t.icon;
          const isActive = activeTab === t.id;
          return (
            <button
              key={t.id}
              onClick={() => setActiveTab(t.id)}
              className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                isActive
                  ? "bg-blue-600 text-white shadow"
                  : "text-(--muted) hover:text-foreground hover:bg-(--card)"
              }`}
            >
              <Icon className="w-4 h-4" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* ── Tab: Profil-URLs ─────────────────────────────────────────────────── */}
      {activeTab === "urls" && (
        <div className="bg-(--card) border border-(--border) rounded-2xl p-6 space-y-5">
          <h2 className="font-semibold text-foreground text-lg">Profil-URLs verknüpfen</h2>
          <p className="text-(--muted) text-sm">
            Hinterlege deine LinkedIn- und XING-Profil-URLs. Sie werden in deinem Portfolio-Profil gespeichert
            und können z. B. in Bewerbungsunterlagen verwendet werden.
          </p>

          {/* LinkedIn */}
          <div className="space-y-2">
            <label className="text-sm font-medium text-foreground flex items-center gap-2">
              <span className="inline-flex w-5 h-5 items-center justify-center rounded bg-blue-600 text-white text-xs font-bold">in</span>
              LinkedIn-Profil-URL
            </label>
            <input
              type="url"
              value={linkedinUrl}
              onChange={(e) => setLinkedinUrl(e.target.value)}
              placeholder="https://www.linkedin.com/in/dein-name/"
              className="w-full rounded-lg border border-(--border) bg-(--surface) text-foreground px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          {/* XING */}
          <div className="space-y-2">
            <label className="text-sm font-medium text-foreground flex items-center gap-2">
              <span className="inline-flex w-5 h-5 items-center justify-center rounded bg-emerald-600 text-white text-xs font-bold">X</span>
              XING-Profil-URL
            </label>
            <input
              type="url"
              value={xingUrl}
              onChange={(e) => setXingUrl(e.target.value)}
              placeholder="https://www.xing.com/profile/dein-name"
              className="w-full rounded-lg border border-(--border) bg-(--surface) text-foreground px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          <button
            onClick={saveUrls}
            disabled={loading}
            className="px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium disabled:opacity-50 transition-colors"
          >
            {loading ? "Speichern…" : "URLs speichern"}
          </button>

          {/* Quick Links */}
          <div className="pt-4 border-t border-(--border)">
            <p className="text-sm font-medium text-foreground mb-3">Direktlinks zu deinen Profilen</p>
            <div className="flex flex-wrap gap-3">
              {linkedinUrl && (
                <a href={linkedinUrl} target="_blank" rel="noopener noreferrer"
                  className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm rounded-lg transition-colors">
                  <span className="font-bold">in</span> LinkedIn öffnen
                </a>
              )}
              {xingUrl && (
                <a href={xingUrl} target="_blank" rel="noopener noreferrer"
                  className="flex items-center gap-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-sm rounded-lg transition-colors">
                  <span className="font-bold">X</span> XING öffnen
                </a>
              )}
            </div>
          </div>

          {/* Hinweis OAuth */}
          <div className="mt-2 p-4 bg-amber-50 dark:bg-amber-900/10 border border-amber-200 dark:border-amber-800 rounded-xl text-sm text-amber-800 dark:text-amber-300">
            <p className="font-semibold mb-1">ℹ️ Hinweis: LinkedIn OAuth API</p>
            <p>Die offizielle LinkedIn OAuth2-API steht nur verifizierten LinkedIn-Partnern zur Verfügung.
            Nutze daher den LinkedIn-Daten-Export (Tab &bdquo;LinkedIn Import&rdquo;), um dein Profil zu importieren &mdash;
            dieser funktioniert ohne API-Key und ist vollständig kostenlos.</p>
          </div>
        </div>
      )}

      {/* ── Tab: LinkedIn Import ─────────────────────────────────────────────── */}
      {activeTab === "linkedin" && (
        <div className="bg-(--card) border border-(--border) rounded-2xl p-6 space-y-6">
          <div>
            <h2 className="font-semibold text-foreground text-lg">LinkedIn Daten-Export importieren</h2>
            <p className="text-(--muted) text-sm mt-1">
              Lade dir deine LinkedIn-Daten herunter (LinkedIn → Einstellungen → Datenschutz → Daten herunterladen)
              und füge die CSV-Inhalte hier ein oder lade die Dateien direkt hoch.
            </p>
          </div>

          {/* Schritt-für-Schritt */}
          <div className="p-4 bg-blue-50 dark:bg-blue-900/10 border border-blue-200 dark:border-blue-800 rounded-xl text-sm">
            <p className="font-semibold text-blue-800 dark:text-blue-300 mb-2">So erhältst du deine LinkedIn-Daten:</p>
            <ol className="list-decimal list-inside space-y-1 text-blue-700 dark:text-blue-400">
              <li>LinkedIn öffnen → Einstellungen & Datenschutz</li>
              <li>&bdquo;Datenschutz&rdquo; &rarr; &bdquo;Deine Daten erhalten&rdquo; &rarr; &bdquo;Exakte Kopie meiner Daten&rdquo;</li>
              <li>ZIP herunterladen (kann bis zu 24h dauern)</li>
              <li>ZIP entpacken → CSV-Dateien einzeln hier hochladen</li>
            </ol>
          </div>

          {/* CSV-Upload-Felder */}
          <div className="grid md:grid-cols-2 gap-4">
            {[
              { key: "profile" as const, label: "Profile.csv", desc: "Basis-Profildaten" },
              { key: "positions" as const, label: "Positions.csv", desc: "Berufserfahrung" },
              { key: "education" as const, label: "Education.csv", desc: "Ausbildung" },
              { key: "skills" as const, label: "Skills.csv", desc: "Kenntnisse" },
              { key: "connections" as const, label: "Connections.csv", desc: "Kontakte (bis 200)" },
              { key: "savedJobs" as const, label: "SavedJobs.csv", desc: "Gespeicherte Jobs" },
            ].map((f) => (
              <div key={f.key} className="space-y-1.5">
                <label className="text-sm font-medium text-foreground">
                  {f.label}
                  <span className="ml-1.5 text-xs text-(--muted)">({f.desc})</span>
                </label>
                <div className="flex gap-2">
                  <label className="cursor-pointer flex items-center gap-1.5 px-3 py-1.5 bg-(--surface) border border-(--border) hover:border-blue-400 rounded-lg text-sm text-(--muted) transition-colors">
                    <ArrowUpTrayIcon className="w-4 h-4" />
                    Hochladen
                    <input type="file" accept=".csv,.txt" className="hidden" onChange={handleFileRead(f.key)} />
                  </label>
                  {csvFiles[f.key] && (
                    <span className="flex items-center gap-1 text-xs text-green-600 dark:text-green-400">
                      <CheckCircleIcon className="w-4 h-4" /> OK
                    </span>
                  )}
                </div>
                <textarea
                  rows={3}
                  value={csvFiles[f.key]}
                  onChange={(e) => setCsvFiles((p) => ({ ...p, [f.key]: e.target.value }))}
                  placeholder={`${f.label} Inhalt einfügen…`}
                  className="w-full rounded-lg border border-(--border) bg-(--surface) text-foreground px-3 py-2 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
                />
              </div>
            ))}
          </div>

          <button
            onClick={parseLinkedIn}
            disabled={loading || Object.values(csvFiles).every((v) => !v)}
            className="w-full py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold disabled:opacity-50 transition-colors"
          >
            {loading ? "Parsen…" : "LinkedIn-Daten importieren →"}
          </button>
        </div>
      )}

      {/* ── Tab: XING Import ─────────────────────────────────────────────────── */}
      {activeTab === "xing" && (
        <div className="bg-(--card) border border-(--border) rounded-2xl p-6 space-y-5">
          <div>
            <h2 className="font-semibold text-foreground text-lg">XING Daten-Export importieren</h2>
            <p className="text-(--muted) text-sm mt-1">
              Lade deinen XING-Daten-Export herunter (XING → Einstellungen → Daten & Privatsphäre →
              Datenkopie anfordern) und füge den JSON-Inhalt hier ein.
            </p>
          </div>

          <div className="p-4 bg-emerald-50 dark:bg-emerald-900/10 border border-emerald-200 dark:border-emerald-800 rounded-xl text-sm">
            <p className="font-semibold text-emerald-800 dark:text-emerald-300 mb-2">XING-Export anfordern:</p>
            <ol className="list-decimal list-inside space-y-1 text-emerald-700 dark:text-emerald-400">
              <li>XING öffnen → Einstellungen → Datenschutz</li>
              <li>&bdquo;Deine Daten exportieren&rdquo; &rarr; Format: JSON</li>
              <li>E-Mail-Bestätigung abwarten (bis 48h)</li>
              <li>JSON-Datei hier hochladen oder Inhalt einfügen</li>
            </ol>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-sm font-medium text-foreground">XING-Profil JSON</label>
              <label className="cursor-pointer flex items-center gap-1.5 px-3 py-1.5 bg-(--surface) border border-(--border) hover:border-emerald-400 rounded-lg text-sm text-(--muted) transition-colors">
                <ArrowUpTrayIcon className="w-4 h-4" />
                JSON-Datei hochladen
                <input
                  type="file"
                  accept=".json,.txt"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    const reader = new FileReader();
                    reader.onload = (ev) => setXingJson((ev.target?.result as string) ?? "");
                    reader.readAsText(f, "UTF-8");
                  }}
                />
              </label>
            </div>
            <textarea
              rows={12}
              value={xingJson}
              onChange={(e) => setXingJson(e.target.value)}
              placeholder='{"user": {"first_name": "Max", "last_name": "Mustermann", ...}}'
              className="w-full rounded-lg border border-(--border) bg-(--surface) text-foreground px-3 py-2 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500 resize-y"
            />
          </div>

          <button
            onClick={parseXing}
            disabled={loading || !xingJson.trim()}
            className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold disabled:opacity-50 transition-colors"
          >
            {loading ? "Parsen…" : "XING-Daten importieren →"}
          </button>
        </div>
      )}

      {/* ── Tab: Kontakte ─────────────────────────────────────────────────────── */}
      {activeTab === "contacts" && (
        <div className="bg-(--card) border border-(--border) rounded-2xl p-6 space-y-5">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-semibold text-foreground text-lg">Kontakte importieren</h2>
              <p className="text-(--muted) text-sm mt-0.5">
                {parsed
                  ? `${parsed.connections.length} Kontakte aus dem Export — wähle aus, welche du importieren möchtest`
                  : "Bitte zuerst ein Profil importieren (LinkedIn oder XING)"}
              </p>
            </div>
            {parsed && parsed.connections.length > 0 && (
              <div className="flex gap-2">
                <button
                  onClick={() => setSelectedContacts(new Set(parsed.connections.map((_, i) => i)))}
                  className="text-xs px-3 py-1.5 bg-(--surface) border border-(--border) rounded-lg hover:border-blue-400 text-(--muted) transition-colors"
                >Alle wählen</button>
                <button
                  onClick={() => setSelectedContacts(new Set())}
                  className="text-xs px-3 py-1.5 bg-(--surface) border border-(--border) rounded-lg hover:border-red-400 text-(--muted) transition-colors"
                >Keine</button>
              </div>
            )}
          </div>

          {importResult && (
            <div className="flex items-center gap-2 p-3 bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800 rounded-xl text-sm text-green-700 dark:text-green-300">
              <CheckCircleIcon className="w-5 h-5" />
              {importResult.imported} Kontakte erfolgreich importiert · {importResult.skipped} übersprungen
            </div>
          )}

          {!parsed && (
            <div className="text-center py-12 text-(--muted)">
              <UserGroupIcon className="w-12 h-12 mx-auto mb-3 opacity-30" />
              <p>Noch keine Profildaten geladen. Bitte zuerst LinkedIn oder XING importieren.</p>
            </div>
          )}

          {parsed && parsed.connections.length === 0 && (
            <div className="text-center py-12 text-(--muted)">
              <UserGroupIcon className="w-12 h-12 mx-auto mb-3 opacity-30" />
              <p>Keine Kontakte im Export gefunden. Stelle sicher, dass die Connections.csv enthalten ist.</p>
            </div>
          )}

          {parsed && parsed.connections.length > 0 && (
            <>
              <div className="flex items-center gap-2 text-sm text-(--muted)">
                <span>{selectedContacts.size} von {parsed.connections.length} ausgewählt</span>
                <button
                  onClick={() => setContactsExpanded(!contactsExpanded)}
                  className="flex items-center gap-1 text-blue-600 hover:underline"
                >
                  {contactsExpanded ? <ChevronUpIcon className="w-4 h-4" /> : <ChevronDownIcon className="w-4 h-4" />}
                  {contactsExpanded ? "Einklappen" : "Alle anzeigen"}
                </button>
              </div>

              <div className={`overflow-y-auto rounded-xl border border-(--border) divide-y divide-(--border) ${contactsExpanded ? "max-h-[500px]" : "max-h-64"}`}>
                {parsed.connections.map((c, i) => (
                  <label key={i} className="flex items-center gap-3 p-3 hover:bg-(--surface) cursor-pointer transition-colors">
                    <input
                      type="checkbox"
                      checked={selectedContacts.has(i)}
                      onChange={(e) => {
                        const next = new Set(selectedContacts);
                        e.target.checked ? next.add(i) : next.delete(i);
                        setSelectedContacts(next);
                      }}
                      className="accent-blue-600 w-4 h-4"
                    />
                    <div className="w-8 h-8 rounded-full bg-blue-100 dark:bg-blue-900/30 flex items-center justify-center text-blue-700 dark:text-blue-300 font-semibold text-sm shrink-0">
                      {(c.firstName[0] ?? "?").toUpperCase()}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="font-medium text-foreground text-sm truncate">{c.firstName} {c.lastName}</p>
                      <p className="text-xs text-(--muted) truncate">{[c.position, c.company].filter(Boolean).join(" · ")}</p>
                    </div>
                    {c.email && <span className="text-xs text-(--muted) hidden md:block">{c.email}</span>}
                  </label>
                ))}
              </div>

              <button
                onClick={importContacts}
                disabled={loading || selectedContacts.size === 0}
                className="w-full py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold disabled:opacity-50 transition-colors"
              >
                {loading ? "Importiere…" : `${selectedContacts.size} Kontakte in BW-Manage importieren →`}
              </button>
            </>
          )}
        </div>
      )}

      {/* ── Tab: Jobs ────────────────────────────────────────────────────────── */}
      {activeTab === "jobs" && (
        <div className="bg-(--card) border border-(--border) rounded-2xl p-6 space-y-5">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-semibold text-foreground text-lg">Saved Jobs importieren</h2>
              <p className="text-(--muted) text-sm mt-0.5">
                {parsed
                  ? `${parsed.savedJobs.length} gespeicherte Jobs — als Bewerbungen importieren`
                  : "Bitte zuerst LinkedIn importieren"}
              </p>
            </div>
            {parsed && parsed.savedJobs.length > 0 && (
              <div className="flex gap-2">
                <button
                  onClick={() => setSelectedJobs(new Set(parsed.savedJobs.map((_, i) => i)))}
                  className="text-xs px-3 py-1.5 bg-(--surface) border border-(--border) rounded-lg hover:border-blue-400 text-(--muted) transition-colors"
                >Alle</button>
                <button
                  onClick={() => setSelectedJobs(new Set())}
                  className="text-xs px-3 py-1.5 bg-(--surface) border border-(--border) rounded-lg text-(--muted) transition-colors"
                >Keine</button>
              </div>
            )}
          </div>

          {jobsResult && (
            <div className="flex items-center gap-2 p-3 bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800 rounded-xl text-sm text-green-700 dark:text-green-300">
              <CheckCircleIcon className="w-5 h-5" />
              {jobsResult.imported} Jobs als Bewerbungen gespeichert · {jobsResult.skipped} übersprungen
            </div>
          )}

          {(!parsed || parsed.savedJobs.length === 0) && (
            <div className="text-center py-12 text-(--muted)">
              <BriefcaseIcon className="w-12 h-12 mx-auto mb-3 opacity-30" />
              <p>Keine Saved Jobs im Export. Füge die SavedJobs.csv beim LinkedIn-Import hinzu.</p>
            </div>
          )}

          {parsed && parsed.savedJobs.length > 0 && (
            <>
              <div className="space-y-2 max-h-96 overflow-y-auto rounded-xl border border-(--border) divide-y divide-(--border)">
                {parsed.savedJobs.map((j, i) => (
                  <label key={i} className="flex items-center gap-3 p-3 hover:bg-(--surface) cursor-pointer transition-colors">
                    <input
                      type="checkbox"
                      checked={selectedJobs.has(i)}
                      onChange={(e) => {
                        const next = new Set(selectedJobs);
                        e.target.checked ? next.add(i) : next.delete(i);
                        setSelectedJobs(next);
                      }}
                      className="accent-blue-600 w-4 h-4"
                    />
                    <div className="w-8 h-8 rounded-full bg-indigo-100 dark:bg-indigo-900/30 flex items-center justify-center text-indigo-700 dark:text-indigo-300 shrink-0">
                      <BriefcaseIcon className="w-4 h-4" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="font-medium text-foreground text-sm truncate">{j.title}</p>
                      <p className="text-xs text-(--muted) truncate">{[j.company, j.location].filter(Boolean).join(" · ")}</p>
                    </div>
                    {j.savedOn && <span className="text-xs text-(--muted) hidden md:block">{j.savedOn}</span>}
                  </label>
                ))}
              </div>

              <button
                onClick={importJobs}
                disabled={loading || selectedJobs.size === 0}
                className="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold disabled:opacity-50 transition-colors"
              >
                {loading ? "Importiere…" : `${selectedJobs.size} Jobs als Bewerbungen speichern →`}
              </button>
            </>
          )}
        </div>
      )}

      {/* ── Tab: KI-Analyse ──────────────────────────────────────────────────── */}
      {activeTab === "analyze" && (
        <div className="space-y-5">
          <div className="bg-(--card) border border-(--border) rounded-2xl p-6">
            <h2 className="font-semibold text-foreground text-lg">KI-Profiloptimierung</h2>
            <p className="text-(--muted) text-sm mt-0.5">
              Claude analysiert dein importiertes Profil und gibt konkrete Tipps zur Optimierung.
            </p>

            {!parsed && (
              <div className="text-center py-12 text-(--muted)">
                <SparklesIcon className="w-12 h-12 mx-auto mb-3 opacity-30" />
                <p>Kein Profil geladen. Importiere zuerst LinkedIn oder XING.</p>
              </div>
            )}

            {parsed && !analysis && (
              <div className="mt-4">
                {/* Profil-Vorschau */}
                <div className="p-4 bg-(--surface) rounded-xl border border-(--border) mb-4 space-y-2">
                  <p className="font-semibold text-foreground">{parsed.profile.firstName} {parsed.profile.lastName}</p>
                  <p className="text-sm text-(--muted)">{parsed.profile.headline}</p>
                  {parsed.profile.location && <p className="text-xs text-(--muted)">📍 {parsed.profile.location}</p>}
                  {parsed.profile.summary && (
                    <p className="text-sm text-foreground mt-2 line-clamp-3">{parsed.profile.summary}</p>
                  )}
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {parsed.skills.slice(0, 10).map((s) => (
                      <span key={s} className="px-2 py-0.5 bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 rounded text-xs">
                        {s}
                      </span>
                    ))}
                    {parsed.skills.length > 10 && (
                      <span className="text-xs text-(--muted) px-2 py-0.5">+{parsed.skills.length - 10} weitere</span>
                    )}
                  </div>
                </div>

                <button
                  onClick={runAnalysis}
                  disabled={loading}
                  className="w-full py-3 rounded-xl bg-linear-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 text-white font-semibold disabled:opacity-50 transition-all"
                >
                  {loading ? (
                    <span className="flex items-center justify-center gap-2">
                      <svg className="animate-spin w-4 h-4" fill="none" viewBox="0 0 24 24">
                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
                      </svg>
                      KI analysiert Profil…
                    </span>
                  ) : (
                    <span className="flex items-center justify-center gap-2">
                      <SparklesIcon className="w-5 h-5" />
                      KI-Analyse starten
                    </span>
                  )}
                </button>
              </div>
            )}
          </div>

          {/* Analyse-Ergebnis */}
          {analysis && (
            <div className="space-y-4">
              {/* Score */}
              <div className="bg-(--card) border border-(--border) rounded-2xl p-6 flex flex-col md:flex-row items-center gap-6">
                <div className="relative w-32 h-32 shrink-0">
                  <svg className="w-full h-full -rotate-90" viewBox="0 0 36 36">
                    <circle cx="18" cy="18" r="15.9" fill="none" stroke="currentColor" strokeWidth="2.5" className="text-gray-200 dark:text-gray-700" />
                    <circle
                      cx="18" cy="18" r="15.9" fill="none"
                      stroke="currentColor" strokeWidth="2.5"
                      strokeDasharray={`${analysis.score} ${100 - analysis.score}`}
                      strokeLinecap="round"
                      className={scoreColor}
                    />
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center">
                    <span className={`text-3xl font-bold ${scoreColor}`}>{analysis.score}</span>
                    <span className="text-xs text-(--muted)">/ 100</span>
                  </div>
                </div>
                <div className="flex-1 text-center md:text-left">
                  <p className={`text-2xl font-bold ${scoreColor}`}>{analysis.scoreLabel}</p>
                  <p className="text-(--muted) text-sm mt-1">{analysis.summary}</p>
                  {analysis.headlineOptimized && (
                    <div className="mt-3 p-2 bg-purple-50 dark:bg-purple-900/10 border border-purple-200 dark:border-purple-800 rounded-lg text-sm">
                      <span className="text-xs font-semibold text-purple-700 dark:text-purple-400">✨ Optimierte Headline:</span>
                      <p className="text-foreground mt-0.5">&bdquo;{analysis.headlineOptimized}&rdquo;</p>
                    </div>
                  )}
                </div>
              </div>

              {/* Stärken & Schwächen */}
              <div className="grid md:grid-cols-2 gap-4">
                <div className="bg-(--card) border border-(--border) rounded-2xl p-5">
                  <h3 className="font-semibold text-green-700 dark:text-green-400 mb-3">✅ Stärken</h3>
                  <ul className="space-y-2">
                    {analysis.strengths.map((s, i) => (
                      <li key={i} className="flex items-start gap-2 text-sm text-foreground">
                        <span className="text-green-500 mt-0.5">▸</span> {s}
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="bg-(--card) border border-(--border) rounded-2xl p-5">
                  <h3 className="font-semibold text-red-700 dark:text-red-400 mb-3">⚠️ Verbesserungspotenzial</h3>
                  <ul className="space-y-2">
                    {analysis.weaknesses.map((w, i) => (
                      <li key={i} className="flex items-start gap-2 text-sm text-foreground">
                        <span className="text-red-500 mt-0.5">▸</span> {w}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              {/* Quick Wins */}
              {analysis.quickWins.length > 0 && (
                <div className="bg-(--card) border border-(--border) rounded-2xl p-5">
                  <h3 className="font-semibold text-foreground mb-3">⚡ Quick Wins</h3>
                  <div className="space-y-3">
                    {analysis.quickWins.map((q, i) => (
                      <div key={i} className="flex items-start gap-3 p-3 bg-(--surface) rounded-xl">
                        <span className="font-bold text-lg text-(--muted) w-6 shrink-0">{i + 1}.</span>
                        <div className="flex-1">
                          <p className="text-sm text-foreground">{q.action}</p>
                          <div className="flex gap-2 mt-1.5">
                            <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${IMPACT_COLOR[q.impact] ?? ""}`}>
                              Impact: {q.impact}
                            </span>
                            <span className="text-xs px-2 py-0.5 rounded-full bg-gray-100 dark:bg-gray-800 text-(--muted)">
                              Aufwand: {q.effort}
                            </span>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Keywords + Networking */}
              <div className="grid md:grid-cols-2 gap-4">
                {analysis.keywordsToAdd.length > 0 && (
                  <div className="bg-(--card) border border-(--border) rounded-2xl p-5">
                    <h3 className="font-semibold text-foreground mb-3">🔑 Keywords hinzufügen</h3>
                    <div className="flex flex-wrap gap-2">
                      {analysis.keywordsToAdd.map((k) => (
                        <span key={k} className="px-2.5 py-1 bg-indigo-100 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-300 rounded-lg text-sm">
                          {k}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
                {analysis.networkingTip && (
                  <div className="bg-(--card) border border-(--border) rounded-2xl p-5">
                    <h3 className="font-semibold text-foreground mb-3">🤝 Networking-Tipp</h3>
                    <p className="text-sm text-foreground">{analysis.networkingTip}</p>
                  </div>
                )}
              </div>

              {/* Neu analysieren */}
              <button
                onClick={() => { setAnalysis(null); }}
                className="text-sm text-(--muted) hover:text-foreground underline"
              >
                Analyse zurücksetzen
              </button>
            </div>
          )}
        </div>
      )}

    </div>
  );
}

/* ─── Export ─────────────────────────────────────────────────────────────────── */

export default function LinkedInSyncPage() {
  return (
    <ProtectedRoute>
      <MainLayout>
        <LinkedInSyncContent />
      </MainLayout>
    </ProtectedRoute>
  );
}
