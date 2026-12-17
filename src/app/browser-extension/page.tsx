"use client";

import { useState, useEffect, useCallback } from "react";
import MainLayout from "@/components/layout/MainLayout";
import ProtectedRoute from "@/components/ProtectedRoute";
import {
  PuzzlePieceIcon,
  KeyIcon,
  ArrowDownTrayIcon,
  CheckCircleIcon,
  XCircleIcon,
  ClipboardDocumentIcon,
  ArrowPathIcon,
  BriefcaseIcon,
  TrashIcon,
  SignalIcon,
} from "@heroicons/react/24/outline";

/* ─── Types ─────────────────────────────────────────────────────────────── */

interface RecentImport {
  id: string;
  position: string;
  companyName: string;
  status: string;
  appliedAt: string;
  location: string;
}

interface ExtStatus {
  hasToken: boolean;
  tokenPreview: string;
  tokenCreatedAt: string | null;
  recentImports: RecentImport[];
  totalImports: number;
}

type Tab = "setup" | "download" | "imports";

/* ─── Status-Label ───────────────────────────────────────────────────────── */

const STATUS_LABELS: Record<string, string> = {
  SAVED: "⭐ Gemerkt",
  APPLIED: "📤 Beworben",
  WISHLIST: "📌 Wunschliste",
  SCREENING: "🔍 Screening",
  INTERVIEW: "💬 Interview",
  OFFER: "🎉 Angebot",
  ACCEPTED: "✅ Zusage",
  REJECTED: "❌ Absage",
  WITHDRAWN: "↩️ Zurückgezogen",
};

/* ─── Schritt-Karte ──────────────────────────────────────────────────────── */

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-4">
      <div className="flex-shrink-0 w-8 h-8 rounded-full bg-blue-600 text-white flex items-center justify-center font-bold text-sm">
        {n}
      </div>
      <div className="flex-1 pb-6 border-b border-(--border) last:border-0 last:pb-0">
        <p className="font-semibold text-foreground mb-2">{title}</p>
        {children}
      </div>
    </div>
  );
}

/* ─── Content ────────────────────────────────────────────────────────────── */

function BrowserExtensionContent() {
  const [activeTab, setActiveTab] = useState<Tab>("setup");
  const [status, setStatus] = useState<ExtStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [generatedToken, setGeneratedToken] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; msg: string } | null>(null);
  const [testLoading, setTestLoading] = useState(false);
  const [testToken, setTestToken] = useState("");

  const serverUrl =
    typeof window !== "undefined"
      ? window.location.origin
      : "https://bw-manage-webtool.vercel.app";

  const loadStatus = useCallback(async () => {
    try {
      const res = await fetch("/api/browser-extension");
      if (res.ok) setStatus(await res.json());
    } catch { /* ignorieren */ }
  }, []);

  useEffect(() => {
    fetch("/api/browser-extension")
      .then(res => res.ok ? res.json() : null)
      .then(data => { if (data) setStatus(data); })
      .catch(() => {});
  }, []);

  function showFeedback(type: "ok" | "err", msg: string) {
    setFeedback({ type, msg });
    setTimeout(() => setFeedback(null), 5000);
  }

  /* ── Token generieren ─────────────────────────────────────────────── */
  async function generateToken() {
    setLoading(true);
    try {
      const res = await fetch("/api/browser-extension", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "generate-token" }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setGeneratedToken(data.token);
      showFeedback("ok", "Neuer API-Token generiert!");
      await loadStatus();
    } catch (e) {
      showFeedback("err", e instanceof Error ? e.message : "Fehler");
    } finally {
      setLoading(false);
    }
  }

  /* ── Token widerrufen ─────────────────────────────────────────────── */
  async function revokeToken() {
    if (!confirm("Token wirklich widerrufen? Die Extension muss neu konfiguriert werden.")) return;
    setLoading(true);
    try {
      await fetch("/api/browser-extension", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "revoke-token" }),
      });
      setGeneratedToken(null);
      showFeedback("ok", "Token widerrufen.");
      await loadStatus();
    } catch {
      showFeedback("err", "Fehler beim Widerrufen.");
    } finally {
      setLoading(false);
    }
  }

  /* ── In Clipboard kopieren ────────────────────────────────────────── */
  async function copyToken() {
    const t = generatedToken ?? status?.tokenPreview;
    if (!t) return;
    await navigator.clipboard.writeText(generatedToken ?? "");
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  /* ── Verbindung testen ────────────────────────────────────────────── */
  async function testConnection() {
    if (!testToken.trim()) return;
    setTestLoading(true);
    try {
      const res = await fetch("/api/browser-extension", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${testToken.trim()}`,
        },
        body: JSON.stringify({ action: "test-connection" }),
      });
      const data = await res.json();
      if (res.ok) {
        showFeedback("ok", `✅ Verbindung OK! Eingeloggt als: ${data.user?.name ?? data.user?.email}`);
      } else {
        showFeedback("err", `Fehler: ${data.error}`);
      }
    } catch {
      showFeedback("err", "Verbindung fehlgeschlagen — Server nicht erreichbar?");
    } finally {
      setTestLoading(false);
    }
  }

  /* ── Render ───────────────────────────────────────────────────────── */

  const TABS: { id: Tab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: "setup", label: "API-Token & Setup", icon: KeyIcon },
    { id: "download", label: "Extension installieren", icon: ArrowDownTrayIcon },
    { id: "imports", label: `Importierte Jobs (${status?.totalImports ?? 0})`, icon: BriefcaseIcon },
  ];

  return (
    <div className="max-w-4xl mx-auto p-4 md:p-6 space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center gap-3">
        <div className="w-12 h-12 rounded-xl bg-linear-to-br from-violet-500 to-purple-600 flex items-center justify-center shrink-0">
          <PuzzlePieceIcon className="w-6 h-6 text-white" />
        </div>
        <div>
          <h1 className="text-2xl font-bold text-foreground">Browser-Extension</h1>
          <p className="text-(--muted) text-sm mt-0.5">
            Stellenanzeigen auf beliebigen Websites mit 1 Klick in BW-Manage speichern
          </p>
        </div>
        {status?.hasToken && (
          <div className="md:ml-auto flex items-center gap-2 bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800 px-3 py-1.5 rounded-lg text-sm text-green-700 dark:text-green-300">
            <CheckCircleIcon className="w-4 h-4" />
            Token aktiv · {status.totalImports} Jobs importiert
          </div>
        )}
      </div>

      {/* Feedback */}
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

      {/* Tabs */}
      <div className="flex gap-1 flex-wrap bg-(--surface) border border-(--border) p-1 rounded-xl">
        {TABS.map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              onClick={() => setActiveTab(t.id)}
              className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                activeTab === t.id
                  ? "bg-violet-600 text-white shadow"
                  : "text-(--muted) hover:text-foreground hover:bg-(--card)"
              }`}
            >
              <Icon className="w-4 h-4" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* ── Tab: Setup ───────────────────────────────────────────────────── */}
      {activeTab === "setup" && (
        <div className="space-y-5">
          {/* Token-Karte */}
          <div className="bg-(--card) border border-(--border) rounded-2xl p-6 space-y-5">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-semibold text-foreground text-lg flex items-center gap-2">
                  <KeyIcon className="w-5 h-5 text-violet-500" />
                  API-Token
                </h2>
                <p className="text-(--muted) text-sm mt-0.5">
                  Der Token authentifiziert die Extension gegenüber deinem BW-Manage-Account.
                </p>
              </div>
              {status?.hasToken && (
                <button
                  onClick={revokeToken}
                  disabled={loading}
                  className="flex items-center gap-1.5 px-3 py-1.5 text-sm text-red-600 dark:text-red-400 border border-red-200 dark:border-red-800 rounded-lg hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors"
                >
                  <TrashIcon className="w-4 h-4" />
                  Widerrufen
                </button>
              )}
            </div>

            {/* Bestehender Token */}
            {status?.hasToken && !generatedToken && (
              <div className="p-4 bg-(--surface) border border-(--border) rounded-xl">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-sm font-medium text-foreground">Aktiver Token</span>
                  {status.tokenCreatedAt && (
                    <span className="text-xs text-(--muted)">
                      Erstellt: {new Date(status.tokenCreatedAt).toLocaleDateString("de-DE")}
                    </span>
                  )}
                </div>
                <div className="font-mono text-sm text-(--muted) bg-(--card) px-3 py-2 rounded-lg border border-(--border)">
                  {status.tokenPreview}
                </div>
                <p className="text-xs text-(--muted) mt-2">
                  Token wird aus Sicherheitsgründen nur bei Generierung vollständig angezeigt.
                </p>
              </div>
            )}

            {/* Neu generierter Token */}
            {generatedToken && (
              <div className="p-4 bg-amber-50 dark:bg-amber-900/10 border border-amber-300 dark:border-amber-700 rounded-xl">
                <p className="text-sm font-semibold text-amber-800 dark:text-amber-300 mb-2">
                  ⚠️ Token jetzt kopieren — er wird nur einmal angezeigt!
                </p>
                <div className="flex items-center gap-2">
                  <code className="flex-1 font-mono text-xs bg-(--card) px-3 py-2 rounded-lg border border-(--border) text-foreground break-all">
                    {generatedToken}
                  </code>
                  <button
                    onClick={copyToken}
                    className="flex items-center gap-1.5 px-3 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-sm font-medium transition-colors flex-shrink-0"
                  >
                    <ClipboardDocumentIcon className="w-4 h-4" />
                    {copied ? "Kopiert!" : "Kopieren"}
                  </button>
                </div>
              </div>
            )}

            <button
              onClick={generateToken}
              disabled={loading}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-sm font-semibold disabled:opacity-50 transition-colors"
            >
              <ArrowPathIcon className="w-4 h-4" />
              {status?.hasToken ? "Neuen Token generieren" : "Token erstellen"}
            </button>
          </div>

          {/* Server-Info */}
          <div className="bg-(--card) border border-(--border) rounded-2xl p-6 space-y-4">
            <h2 className="font-semibold text-foreground text-lg">Extension konfigurieren</h2>
            <p className="text-(--muted) text-sm">
              Trage diese Werte in der Extension-Einstellungen ein (⚙-Icon im Popup):
            </p>
            <div className="grid gap-3">
              {[
                { label: "Server URL", value: serverUrl },
                { label: "API Token", value: generatedToken ? generatedToken : (status?.tokenPreview ?? "(Token zuerst generieren)") },
              ].map((row) => (
                <div key={row.label} className="p-3 bg-(--surface) border border-(--border) rounded-xl">
                  <p className="text-xs font-semibold text-(--muted) uppercase mb-1">{row.label}</p>
                  <div className="flex items-center gap-2">
                    <code className="flex-1 font-mono text-sm text-foreground break-all">{row.value}</code>
                    {row.label === "Server URL" && (
                      <button
                        onClick={() => navigator.clipboard.writeText(serverUrl)}
                        className="text-xs px-2 py-1 bg-(--card) border border-(--border) rounded hover:border-violet-400 text-(--muted) transition-colors"
                      >
                        Kopieren
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Test-Verbindung */}
          <div className="bg-(--card) border border-(--border) rounded-2xl p-6 space-y-4">
            <h2 className="font-semibold text-foreground text-lg flex items-center gap-2">
              <SignalIcon className="w-5 h-5 text-green-500" />
              Verbindung testen
            </h2>
            <p className="text-(--muted) text-sm">
              Überprüfe ob dein Token korrekt funktioniert:
            </p>
            <div className="flex gap-2">
              <input
                type="text"
                value={testToken}
                onChange={(e) => setTestToken(e.target.value)}
                placeholder="ext_…token hier einfügen…"
                className="flex-1 rounded-lg border border-(--border) bg-(--surface) text-foreground px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-violet-500"
              />
              <button
                onClick={testConnection}
                disabled={testLoading || !testToken.trim()}
                className="px-4 py-2 rounded-lg bg-green-600 hover:bg-green-700 text-white text-sm font-semibold disabled:opacity-50 transition-colors flex-shrink-0"
              >
                {testLoading ? "Teste…" : "Testen"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Tab: Download ────────────────────────────────────────────────── */}
      {activeTab === "download" && (
        <div className="space-y-5">
          {/* Unterstützte Browser */}
          <div className="grid md:grid-cols-2 gap-4">
            {[
              {
                browser: "Google Chrome",
                icon: "🌐",
                badge: "Empfohlen",
                badgeClass: "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-300",
              },
              {
                browser: "Mozilla Firefox",
                icon: "🦊",
                badge: "Kompatibel",
                badgeClass: "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300",
              },
              {
                browser: "Microsoft Edge",
                icon: "🔷",
                badge: "Kompatibel",
                badgeClass: "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300",
              },
              {
                browser: "Opera / Brave",
                icon: "🔴",
                badge: "Kompatibel",
                badgeClass: "bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-300",
              },
            ].map((b) => (
              <div key={b.browser} className="bg-(--card) border border-(--border) rounded-xl p-4 flex items-center gap-3">
                <span className="text-2xl">{b.icon}</span>
                <div>
                  <p className="font-medium text-foreground text-sm">{b.browser}</p>
                  <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${b.badgeClass}`}>{b.badge}</span>
                </div>
              </div>
            ))}
          </div>

          {/* Extension-Dateien */}
          <div className="bg-(--card) border border-(--border) rounded-2xl p-6 space-y-4">
            <h2 className="font-semibold text-foreground text-lg">Extension-Dateien herunterladen</h2>
            <p className="text-(--muted) text-sm">
              Lade alle Dateien in einen neuen Ordner (z.B. <code className="font-mono text-xs bg-(--surface) px-1 py-0.5 rounded">bw-extension/</code>):
            </p>
            <div className="grid gap-2">
              {[
                { file: "manifest.json", desc: "Extension-Manifest (Manifest V3)" },
                { file: "popup.html", desc: "Extension-Popup UI" },
                { file: "popup.js", desc: "Popup-Logik" },
                { file: "content.js", desc: "Seiten-Inhalts-Extraktor (15 Plattformen)" },
                { file: "background.js", desc: "Service Worker" },
                { file: "icons/icon16.png", desc: "Icon 16×16" },
                { file: "icons/icon48.png", desc: "Icon 48×48" },
                { file: "icons/icon128.png", desc: "Icon 128×128" },
              ].map((f) => (
                <div key={f.file} className="flex items-center justify-between p-3 bg-(--surface) border border-(--border) rounded-lg">
                  <div>
                    <code className="text-sm font-mono text-foreground">{f.file}</code>
                    <p className="text-xs text-(--muted)">{f.desc}</p>
                  </div>
                  <a
                    href={`/extension/${f.file}`}
                    download
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-violet-600 hover:bg-violet-700 text-white text-xs font-semibold rounded-lg transition-colors"
                  >
                    <ArrowDownTrayIcon className="w-3.5 h-3.5" />
                    Download
                  </a>
                </div>
              ))}
            </div>
          </div>

          {/* Installationsanleitung Chrome */}
          <div className="bg-(--card) border border-(--border) rounded-2xl p-6">
            <h2 className="font-semibold text-foreground text-lg mb-4">📋 Installation in Chrome (empfohlen)</h2>
            <div className="space-y-4">
              <Step n={1} title="Extension-Ordner anlegen">
                <p className="text-(--muted) text-sm">
                  Erstelle einen Ordner <code className="font-mono text-xs bg-(--surface) px-1 rounded">bw-extension</code> auf deinem Computer.
                  Lade alle oben gelisteten Dateien herunter und lege sie in diesen Ordner
                  (Icons in einen Unterordner <code className="font-mono text-xs bg-(--surface) px-1 rounded">icons/</code>).
                </p>
              </Step>
              <Step n={2} title="Chrome Extensions öffnen">
                <p className="text-(--muted) text-sm mb-2">
                  Öffne Chrome und navigiere zu:
                </p>
                <code className="block font-mono text-xs bg-(--surface) border border-(--border) px-3 py-2 rounded-lg text-foreground">
                  chrome://extensions
                </code>
              </Step>
              <Step n={3} title="Developer Mode aktivieren">
                <p className="text-(--muted) text-sm">
                  Aktiviere den <strong>&bdquo;Entwicklermodus&rdquo;</strong> (Toggle oben rechts).
                </p>
              </Step>
              <Step n={4} title="Extension laden">
                <p className="text-(--muted) text-sm">
                  Klicke auf <strong>&bdquo;Entpackte Erweiterung laden&rdquo;</strong> und wähle den
                  <code className="font-mono text-xs bg-(--surface) px-1 rounded"> bw-extension/</code>-Ordner aus.
                </p>
              </Step>
              <Step n={5} title="Extension konfigurieren">
                <p className="text-(--muted) text-sm">
                  Klicke das BW-Manage-Icon in der Toolbar → ⚙ Einstellungen → Server URL und API Token eintragen
                  (aus dem &bdquo;API-Token &amp; Setup&rdquo;-Tab dieser Seite).
                </p>
              </Step>
            </div>
          </div>

          {/* Firefox */}
          <div className="bg-(--card) border border-(--border) rounded-2xl p-6">
            <h2 className="font-semibold text-foreground text-lg mb-3">🦊 Installation in Firefox</h2>
            <div className="space-y-2 text-sm text-(--muted)">
              <p>1. Navigiere zu <code className="font-mono text-xs bg-(--surface) px-1 rounded">about:debugging#/runtime/this-firefox</code></p>
              <p>2. Klicke <strong>&bdquo;Temporäres Add-on laden&rdquo;</strong></p>
              <p>3. Wähle die <code className="font-mono text-xs bg-(--surface) px-1 rounded">manifest.json</code> aus dem Extension-Ordner</p>
              <p className="text-amber-600 dark:text-amber-400 text-xs mt-2">
                ⚠️ Firefox: Die Extension ist nur bis zum Browser-Neustart aktiv (temporär). Für permanente Installation Firefox Developer Edition verwenden.
              </p>
            </div>
          </div>

          {/* Unterstützte Plattformen */}
          <div className="bg-(--card) border border-(--border) rounded-2xl p-6">
            <h2 className="font-semibold text-foreground text-lg mb-4">🎯 Unterstützte Job-Plattformen</h2>
            <div className="flex flex-wrap gap-2">
              {[
                "LinkedIn", "Indeed (DE/AT/CH)", "StepStone (DE/AT/CH)",
                "XING", "Monster", "Glassdoor", "jobs.de",
                "Arbeitsagentur (BA)", "karriere.at", "jobagent.ch / jobs.ch",
                "Alle anderen Seiten (generisch)",
              ].map((p) => (
                <span key={p} className="px-2.5 py-1 bg-violet-100 dark:bg-violet-900/30 text-violet-700 dark:text-violet-300 rounded-lg text-sm">
                  {p}
                </span>
              ))}
            </div>
            <p className="text-xs text-(--muted) mt-3">
              Auf nicht gelisteten Seiten wird die Extension automatisch JSON-LD-Strukturdaten und generische HTML-Muster verwenden.
            </p>
          </div>
        </div>
      )}

      {/* ── Tab: Imports ─────────────────────────────────────────────────── */}
      {activeTab === "imports" && (
        <div className="bg-(--card) border border-(--border) rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold text-foreground text-lg">
              Importierte Stellen ({status?.totalImports ?? 0})
            </h2>
            <button
              onClick={loadStatus}
              className="flex items-center gap-1.5 px-3 py-1.5 text-sm text-(--muted) border border-(--border) rounded-lg hover:bg-(--surface) transition-colors"
            >
              <ArrowPathIcon className="w-4 h-4" />
              Aktualisieren
            </button>
          </div>

          {(!status?.recentImports?.length) ? (
            <div className="text-center py-12 text-(--muted)">
              <PuzzlePieceIcon className="w-12 h-12 mx-auto mb-3 opacity-30" />
              <p>Noch keine Jobs über die Extension importiert.</p>
              <p className="text-sm mt-1">Installiere die Extension und klicke auf einer Stellenanzeige auf das BW-Manage-Icon.</p>
            </div>
          ) : (
            <div className="space-y-2">
              {status!.recentImports.map((imp) => (
                <div key={imp.id} className="flex items-center gap-3 p-3 bg-(--surface) border border-(--border) rounded-xl hover:border-violet-300 dark:hover:border-violet-700 transition-colors">
                  <div className="w-9 h-9 rounded-lg bg-violet-100 dark:bg-violet-900/30 flex items-center justify-center flex-shrink-0">
                    <BriefcaseIcon className="w-5 h-5 text-violet-600 dark:text-violet-400" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-medium text-foreground text-sm truncate">{imp.position}</p>
                    <p className="text-xs text-(--muted) truncate">
                      {imp.companyName}{imp.location ? ` · ${imp.location}` : ""}
                    </p>
                  </div>
                  <div className="flex flex-col items-end gap-1 flex-shrink-0">
                    <span className="text-xs font-medium text-(--muted)">
                      {STATUS_LABELS[imp.status] ?? imp.status}
                    </span>
                    <span className="text-xs text-(--muted)">
                      {new Date(imp.appliedAt).toLocaleDateString("de-DE")}
                    </span>
                  </div>
                </div>
              ))}
              {status!.totalImports > 5 && (
                <p className="text-center text-xs text-(--muted) pt-2">
                  + {status!.totalImports - 5} weitere Imports — in Bewerbungen ansehen
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/* ─── Export ─────────────────────────────────────────────────────────────── */

export default function BrowserExtensionPage() {
  return (
    <ProtectedRoute>
      <MainLayout>
        <BrowserExtensionContent />
      </MainLayout>
    </ProtectedRoute>
  );
}
