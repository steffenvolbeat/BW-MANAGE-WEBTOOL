"use client";

/**
 * FEATURE 23: DATENSCHUTZ-CENTER (DSGVO)
 *
 * Vereint die Betroffenenrechte an einer Stelle:
 *  - Art. 15 / 20: Datenexport als ZIP oder JSON
 *  - Art. 30:      persönliches Audit-Log (Aktionsprotokoll)
 *  - Art. 17:      Kontolöschung (anonymisieren oder endgültig)
 */

import { useState, useEffect, useCallback } from "react";
import {
  ShieldCheckIcon,
  ArrowDownTrayIcon,
  ClipboardDocumentListIcon,
  TrashIcon,
  ExclamationTriangleIcon,
  ArrowPathIcon,
} from "@heroicons/react/24/outline";
import MainLayout from "@/components/layout/MainLayout";
import ProtectedRoute from "@/components/ProtectedRoute";
import { useAuth } from "@/components/AuthProvider";

interface AuditEntry {
  id: string;
  action: string;
  category: string;
  ip: string | null;
  userAgent: string | null;
  metadata: unknown;
  createdAt: string;
}

interface CategoryInfo {
  category: string;
  label: string;
  count: number;
}

const CATEGORY_STYLES: Record<string, string> = {
  AUTH: "bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300",
  PRIVACY: "bg-purple-100 text-purple-800 dark:bg-purple-900/40 dark:text-purple-300",
  DATA: "bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300",
  INTEGRATION: "bg-cyan-100 text-cyan-800 dark:bg-cyan-900/40 dark:text-cyan-300",
  ADMIN: "bg-orange-100 text-orange-800 dark:bg-orange-900/40 dark:text-orange-300",
  SECURITY: "bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300",
  GENERAL: "bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-300",
};

const ACTION_LABELS: Record<string, string> = {
  "auth.login.success": "Anmeldung erfolgreich",
  "auth.login.failed": "Anmeldung fehlgeschlagen",
  "auth.logout": "Abmeldung",
  "auth.register": "Registrierung",
  "auth.mfa.enabled": "2FA aktiviert",
  "auth.mfa.verified": "2FA bestätigt",
  "auth.passkey.registered": "Passkey registriert",
  "auth.passkey.revoked": "Passkey widerrufen",
  "privacy.data.exported": "Datenexport erstellt",
  "privacy.account.delete_requested": "Kontolöschung angefordert",
  "privacy.account.deleted": "Konto gelöscht",
  "privacy.audit.viewed": "Audit-Log eingesehen",
  "integration.webhook.created": "Webhook erstellt",
  "integration.webhook.updated": "Webhook geändert",
  "integration.webhook.deleted": "Webhook gelöscht",
  "integration.webhook.tested": "Webhook getestet",
  "integration.webhook.delivered": "Webhook zugestellt",
  "integration.webhook.failed": "Webhook fehlgeschlagen",
  "data.application.created": "Bewerbung erstellt",
  "data.application.updated": "Bewerbung geändert",
  "data.application.deleted": "Bewerbung gelöscht",
  "data.prep_tasks.generated": "Interview-Checkliste erzeugt",
  "data.calendar.exported": "Kalender exportiert",
  "admin.user.role_changed": "Benutzerrolle geändert",
  "admin.logs.viewed": "System-Logs eingesehen",
};

function actionLabel(action: string) {
  return ACTION_LABELS[action] ?? action;
}

/** Browser/OS grob aus dem User-Agent ableiten – für die Anzeige. */
function shortAgent(ua: string | null): string {
  if (!ua) return "–";
  const browser =
    /Edg\//.test(ua) ? "Edge" :
    /OPR\//.test(ua) ? "Opera" :
    /Chrome\//.test(ua) ? "Chrome" :
    /Firefox\//.test(ua) ? "Firefox" :
    /Safari\//.test(ua) ? "Safari" : "Browser";
  const os =
    /Windows/.test(ua) ? "Windows" :
    /Android/.test(ua) ? "Android" :
    /iPhone|iPad/.test(ua) ? "iOS" :
    /Mac OS X/.test(ua) ? "macOS" :
    /Linux/.test(ua) ? "Linux" : "";
  return os ? `${browser} · ${os}` : browser;
}

function PrivacyCenter() {
  const { user } = useAuth();

  // Audit-Log
  const [entries, setEntries] = useState<AuditEntry[]>([]);
  const [categories, setCategories] = useState<CategoryInfo[]>([]);
  const [activeCategory, setActiveCategory] = useState<string>("");
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [loadingLog, setLoadingLog] = useState(true);

  // Export
  const [exporting, setExporting] = useState<"zip" | "json" | null>(null);
  const [exportMsg, setExportMsg] = useState<string | null>(null);

  // Löschung
  const [showDelete, setShowDelete] = useState(false);
  const [confirmEmail, setConfirmEmail] = useState("");
  const [deleteMode, setDeleteMode] = useState<"soft" | "hard">("soft");
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const loadLog = useCallback(async () => {
    setLoadingLog(true);
    try {
      const params = new URLSearchParams({ page: String(page) });
      if (activeCategory) params.set("category", activeCategory);
      const res = await fetch(`/api/audit?${params}`);
      if (!res.ok) throw new Error("Laden fehlgeschlagen");
      const data = await res.json();
      setEntries(data.entries ?? []);
      setCategories(data.categories ?? []);
      setPages(data.pages ?? 1);
      setTotal(data.total ?? 0);
    } catch {
      setEntries([]);
    } finally {
      setLoadingLog(false);
    }
  }, [page, activeCategory]);

  useEffect(() => {
    void loadLog();
  }, [loadLog]);

  const handleExport = async (format: "zip" | "json") => {
    setExporting(format);
    setExportMsg(null);
    try {
      const res = await fetch(`/api/user/export?format=${format}`);
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error ?? `Export fehlgeschlagen (${res.status})`);
      }
      const blob = await res.blob();
      const stamp = new Date().toISOString().slice(0, 10);
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = `bw-manage-export-${stamp}.${format}`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(link.href);
      setExportMsg(
        format === "zip"
          ? "ZIP-Archiv heruntergeladen (JSON + CSV-Dateien)."
          : "JSON-Datei heruntergeladen."
      );
      void loadLog();
    } catch (e) {
      setExportMsg(e instanceof Error ? e.message : "Export fehlgeschlagen");
    } finally {
      setExporting(null);
    }
  };

  const handleDelete = async () => {
    setDeleting(true);
    setDeleteError(null);
    try {
      const res = await fetch("/api/user/account", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmEmail, mode: deleteMode }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Löschung fehlgeschlagen");
      // Konto ist weg – zur Anmeldung umleiten
      window.location.href = "/auth/login?deleted=1";
    } catch (e) {
      setDeleteError(e instanceof Error ? e.message : "Löschung fehlgeschlagen");
    } finally {
      setDeleting(false);
    }
  };

  const emailMatches =
    !!user?.email && confirmEmail.trim().toLowerCase() === user.email.toLowerCase();

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      {/* Kopf */}
      <div className="flex items-start gap-3">
        <ShieldCheckIcon className="w-9 h-9 text-blue-500 shrink-0" />
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold">Datenschutz-Center</h1>
          <p className="text-(--muted) mt-1">
            Deine Rechte nach DSGVO: Auskunft, Datenübertragbarkeit, Protokolleinsicht und Löschung.
          </p>
        </div>
      </div>

      {/* Datenexport – Art. 15 & 20 */}
      <section className="bg-(--card) border border-(--border) rounded-xl p-5 sm:p-6">
        <div className="flex items-center gap-2 mb-2">
          <ArrowDownTrayIcon className="w-5 h-5 text-green-500" />
          <h2 className="text-lg font-semibold">Meine Daten exportieren</h2>
          <span className="text-xs px-2 py-0.5 rounded-full bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300 font-medium">
            Art. 15 &amp; 20 DSGVO
          </span>
        </div>
        <p className="text-sm text-(--muted) mb-4">
          Du erhältst alle zu dir gespeicherten Datensätze in einem maschinenlesbaren Format –
          Bewerbungen, Kontakte, Termine, Dokument-Metadaten, Protokolle und mehr.
        </p>

        <div className="flex flex-wrap gap-3">
          <button
            onClick={() => handleExport("zip")}
            disabled={exporting !== null}
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-green-600 hover:bg-green-700 disabled:opacity-60 text-white rounded-lg font-medium transition-colors"
          >
            {exporting === "zip" ? (
              <ArrowPathIcon className="w-5 h-5 animate-spin" />
            ) : (
              <ArrowDownTrayIcon className="w-5 h-5" />
            )}
            ZIP-Archiv (JSON + CSV)
          </button>
          <button
            onClick={() => handleExport("json")}
            disabled={exporting !== null}
            className="inline-flex items-center gap-2 px-4 py-2.5 border border-(--border) hover:bg-(--surface) disabled:opacity-60 rounded-lg font-medium transition-colors"
          >
            {exporting === "json" ? (
              <ArrowPathIcon className="w-5 h-5 animate-spin" />
            ) : (
              <ArrowDownTrayIcon className="w-5 h-5" />
            )}
            Nur JSON
          </button>
        </div>

        {exportMsg && (
          <p className="mt-3 text-sm text-(--muted) bg-(--surface) border border-(--border) rounded-lg px-3 py-2">
            {exportMsg}
          </p>
        )}

        <p className="mt-3 text-xs text-(--muted)">
          Hinweis: Webhook-Secrets sind aus Sicherheitsgründen nicht im Export enthalten.
          Maximal 5 Exporte pro Stunde.
        </p>
      </section>

      {/* Audit-Log – Art. 30 */}
      <section className="bg-(--card) border border-(--border) rounded-xl p-5 sm:p-6">
        <div className="flex flex-wrap items-center gap-2 mb-2">
          <ClipboardDocumentListIcon className="w-5 h-5 text-indigo-500" />
          <h2 className="text-lg font-semibold">Mein Aktionsprotokoll</h2>
          <span className="text-xs px-2 py-0.5 rounded-full bg-purple-100 text-purple-800 dark:bg-purple-900/40 dark:text-purple-300 font-medium">
            Audit-Log
          </span>
          <span className="text-sm text-(--muted) ml-auto">{total} Einträge</span>
        </div>
        <p className="text-sm text-(--muted) mb-4">
          Jede sicherheitsrelevante Aktion in deinem Konto wird mit Zeitpunkt, IP-Adresse und
          Gerät protokolliert – so erkennst du unbefugte Zugriffe.
        </p>

        {/* Kategorie-Filter */}
        {categories.length > 0 && (
          <div className="flex flex-wrap gap-2 mb-4">
            <button
              onClick={() => {
                setActiveCategory("");
                setPage(1);
              }}
              className={`px-3 py-1.5 text-xs font-semibold rounded-full transition ${
                activeCategory === ""
                  ? "bg-blue-600 text-white"
                  : "bg-(--surface) border border-(--border) text-(--muted) hover:text-foreground"
              }`}
            >
              Alle
            </button>
            {categories.map((c) => (
              <button
                key={c.category}
                onClick={() => {
                  setActiveCategory(c.category);
                  setPage(1);
                }}
                className={`px-3 py-1.5 text-xs font-semibold rounded-full transition ${
                  activeCategory === c.category
                    ? "bg-blue-600 text-white"
                    : "bg-(--surface) border border-(--border) text-(--muted) hover:text-foreground"
                }`}
              >
                {c.label} ({c.count})
              </button>
            ))}
          </div>
        )}

        {loadingLog ? (
          <div className="py-10 flex justify-center">
            <ArrowPathIcon className="w-6 h-6 animate-spin text-(--muted)" />
          </div>
        ) : entries.length === 0 ? (
          <p className="py-10 text-center text-(--muted) text-sm">
            Noch keine Protokolleinträge vorhanden. Aktionen wie Anmeldungen, Exporte und
            Webhook-Änderungen erscheinen hier automatisch.
          </p>
        ) : (
          <>
            <div className="overflow-x-auto -mx-5 sm:mx-0">
              <table className="w-full text-sm min-w-[640px]">
                <thead>
                  <tr className="text-left text-xs uppercase tracking-wide text-(--muted) border-b border-(--border)">
                    <th className="py-2 px-3 font-semibold">Zeitpunkt</th>
                    <th className="py-2 px-3 font-semibold">Aktion</th>
                    <th className="py-2 px-3 font-semibold">Kategorie</th>
                    <th className="py-2 px-3 font-semibold">IP</th>
                    <th className="py-2 px-3 font-semibold">Gerät</th>
                  </tr>
                </thead>
                <tbody>
                  {entries.map((e) => (
                    <tr
                      key={e.id}
                      className="border-b border-(--border) last:border-0 hover:bg-(--surface)/60"
                    >
                      <td className="py-2.5 px-3 whitespace-nowrap text-(--muted)">
                        {new Date(e.createdAt).toLocaleString("de-DE", {
                          day: "2-digit",
                          month: "2-digit",
                          year: "2-digit",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </td>
                      <td className="py-2.5 px-3 font-medium">{actionLabel(e.action)}</td>
                      <td className="py-2.5 px-3">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                            CATEGORY_STYLES[e.category] ?? CATEGORY_STYLES.GENERAL
                          }`}
                        >
                          {e.category}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 font-mono text-xs text-(--muted)">
                        {e.ip ?? "–"}
                      </td>
                      <td className="py-2.5 px-3 text-xs text-(--muted)">
                        {shortAgent(e.userAgent)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {pages > 1 && (
              <div className="flex items-center justify-between mt-4">
                <button
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={page === 1}
                  className="px-3 py-1.5 text-sm border border-(--border) rounded-lg disabled:opacity-40 hover:bg-(--surface)"
                >
                  Zurück
                </button>
                <span className="text-sm text-(--muted)">
                  Seite {page} von {pages}
                </span>
                <button
                  onClick={() => setPage((p) => Math.min(pages, p + 1))}
                  disabled={page === pages}
                  className="px-3 py-1.5 text-sm border border-(--border) rounded-lg disabled:opacity-40 hover:bg-(--surface)"
                >
                  Weiter
                </button>
              </div>
            )}
          </>
        )}
      </section>

      {/* Kontolöschung – Art. 17 */}
      <section className="bg-red-50 dark:bg-red-950/20 border border-red-300 dark:border-red-900/50 rounded-xl p-5 sm:p-6">
        <div className="flex items-center gap-2 mb-2">
          <TrashIcon className="w-5 h-5 text-red-600 dark:text-red-400" />
          <h2 className="text-lg font-semibold text-red-700 dark:text-red-300">
            Konto löschen
          </h2>
          <span className="text-xs px-2 py-0.5 rounded-full bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300 font-medium">
            Art. 17 DSGVO
          </span>
        </div>
        <p className="text-sm text-red-800/80 dark:text-red-200/70 mb-4">
          Das Löschen deines Kontos kann nicht widerrufen werden. Exportiere vorher deine Daten.
        </p>

        {!showDelete ? (
          <button
            onClick={() => setShowDelete(true)}
            className="px-4 py-2.5 bg-red-600 hover:bg-red-700 text-white rounded-lg font-medium transition-colors"
          >
            Löschvorgang starten
          </button>
        ) : (
          <div className="space-y-4">
            {/* Modus-Auswahl */}
            <div className="grid gap-3 sm:grid-cols-2">
              <button
                onClick={() => setDeleteMode("soft")}
                className={`text-left p-4 rounded-lg border-2 transition ${
                  deleteMode === "soft"
                    ? "border-red-500 bg-(--card)"
                    : "border-(--border) bg-(--card)/60 hover:border-red-300"
                }`}
              >
                <p className="font-semibold text-sm mb-1">Anonymisieren (empfohlen)</p>
                <p className="text-xs text-(--muted)">
                  E-Mail, Name und Zugangsdaten werden unwiderruflich entfernt. Inhalte bleiben
                  pseudonymisiert erhalten. Anmeldung ist nicht mehr möglich.
                </p>
              </button>
              <button
                onClick={() => setDeleteMode("hard")}
                className={`text-left p-4 rounded-lg border-2 transition ${
                  deleteMode === "hard"
                    ? "border-red-500 bg-(--card)"
                    : "border-(--border) bg-(--card)/60 hover:border-red-300"
                }`}
              >
                <p className="font-semibold text-sm mb-1">Endgültig löschen</p>
                <p className="text-xs text-(--muted)">
                  Alle Bewerbungen, Kontakte, Dokumente, Termine und Protokolle werden
                  vollständig aus der Datenbank entfernt.
                </p>
              </button>
            </div>

            {/* Bestätigung */}
            <div>
              <label className="block text-sm font-medium mb-1.5">
                Zur Bestätigung deine E-Mail-Adresse eingeben:
                <span className="font-mono text-(--muted) ml-1">{user?.email}</span>
              </label>
              <input
                type="email"
                value={confirmEmail}
                onChange={(e) => setConfirmEmail(e.target.value)}
                placeholder={user?.email ?? "deine@email.de"}
                autoComplete="off"
                className="w-full px-3 py-2.5 rounded-lg bg-(--card) border border-(--border) focus:outline-none focus:ring-2 focus:ring-red-500"
              />
            </div>

            {deleteError && (
              <div className="flex items-start gap-2 text-sm text-red-700 dark:text-red-300 bg-red-100 dark:bg-red-900/30 rounded-lg px-3 py-2">
                <ExclamationTriangleIcon className="w-5 h-5 shrink-0 mt-0.5" />
                <span>{deleteError}</span>
              </div>
            )}

            <div className="flex flex-wrap gap-3">
              <button
                onClick={handleDelete}
                disabled={!emailMatches || deleting}
                className="inline-flex items-center gap-2 px-4 py-2.5 bg-red-600 hover:bg-red-700 disabled:opacity-40 disabled:cursor-not-allowed text-white rounded-lg font-medium transition-colors"
              >
                {deleting && <ArrowPathIcon className="w-5 h-5 animate-spin" />}
                {deleteMode === "hard" ? "Endgültig löschen" : "Konto anonymisieren"}
              </button>
              <button
                onClick={() => {
                  setShowDelete(false);
                  setConfirmEmail("");
                  setDeleteError(null);
                }}
                className="px-4 py-2.5 border border-(--border) rounded-lg font-medium hover:bg-(--surface)"
              >
                Abbrechen
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

export default function PrivacyPage() {
  return (
    <ProtectedRoute>
      <MainLayout>
        <PrivacyCenter />
      </MainLayout>
    </ProtectedRoute>
  );
}
