"use client";

/**
 * FEATURE 17: WEBHOOK-VERWALTUNG (Zapier / n8n / Make)
 *
 * Webhooks anlegen, Ereignisse abonnieren, Testaufruf senden und
 * Zustellprotokoll einsehen.
 */

import { useState, useEffect, useCallback } from "react";
import {
  BoltIcon,
  PlusIcon,
  TrashIcon,
  PlayIcon,
  ArrowPathIcon,
  CheckCircleIcon,
  XCircleIcon,
  ClipboardDocumentIcon,
  ExclamationTriangleIcon,
  ChevronDownIcon,
} from "@heroicons/react/24/outline";
import MainLayout from "@/components/layout/MainLayout";
import ProtectedRoute from "@/components/ProtectedRoute";

interface Webhook {
  id: string;
  name: string;
  url: string;
  events: string[];
  isActive: boolean;
  lastStatus: number | null;
  lastFiredAt: string | null;
  failCount: number;
  createdAt: string;
  _count?: { deliveries: number };
}

interface Delivery {
  id: string;
  event: string;
  statusCode: number | null;
  success: boolean;
  error: string | null;
  durationMs: number | null;
  createdAt: string;
}

interface EventOption {
  value: string;
  label: string;
}

function WebhookManager() {
  const [webhooks, setWebhooks] = useState<Webhook[]>([]);
  const [availableEvents, setAvailableEvents] = useState<EventOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Formular
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [selectedEvents, setSelectedEvents] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [newSecret, setNewSecret] = useState<string | null>(null);
  const [secretCopied, setSecretCopied] = useState(false);

  // Detailansicht
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [deliveries, setDeliveries] = useState<Record<string, Delivery[]>>({});
  const [testing, setTesting] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/webhooks");
      if (!res.ok) throw new Error("Laden fehlgeschlagen");
      const data = await res.json();
      setWebhooks(data.webhooks ?? []);
      setAvailableEvents(data.availableEvents ?? []);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Laden fehlgeschlagen");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleCreate = async () => {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/webhooks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, url, events: selectedEvents }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Anlegen fehlgeschlagen");
      setNewSecret(data.secret ?? null);
      setName("");
      setUrl("");
      setSelectedEvents([]);
      setShowForm(false);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Anlegen fehlgeschlagen");
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (hook: Webhook) => {
    try {
      const res = await fetch(`/api/webhooks/${hook.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: !hook.isActive }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.error ?? "Änderung fehlgeschlagen");
      }
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Änderung fehlgeschlagen");
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Diesen Webhook wirklich löschen? Das Zustellprotokoll wird mit entfernt.")) return;
    try {
      const res = await fetch(`/api/webhooks/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Löschen fehlgeschlagen");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Löschen fehlgeschlagen");
    }
  };

  const handleTest = async (id: string) => {
    setTesting(id);
    try {
      const res = await fetch(`/api/webhooks/${id}/test`, { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Test fehlgeschlagen");
      const r = data.result;
      setTestResult((prev) => ({
        ...prev,
        [id]: r.success
          ? `✅ Erfolgreich – HTTP ${r.statusCode} in ${r.durationMs} ms`
          : `❌ Fehlgeschlagen – ${r.error ?? `HTTP ${r.statusCode}`}`,
      }));
      await load();
      if (expandedId === id) await loadDeliveries(id);
    } catch (e) {
      setTestResult((prev) => ({
        ...prev,
        [id]: `❌ ${e instanceof Error ? e.message : "Test fehlgeschlagen"}`,
      }));
    } finally {
      setTesting(null);
    }
  };

  const loadDeliveries = async (id: string) => {
    try {
      const res = await fetch(`/api/webhooks/${id}`);
      if (!res.ok) return;
      const data = await res.json();
      setDeliveries((prev) => ({ ...prev, [id]: data.webhook?.deliveries ?? [] }));
    } catch {
      /* Detailansicht ist optional – Fehler ignorieren */
    }
  };

  const toggleExpand = async (id: string) => {
    if (expandedId === id) {
      setExpandedId(null);
      return;
    }
    setExpandedId(id);
    await loadDeliveries(id);
  };

  const copySecret = async () => {
    if (!newSecret) return;
    try {
      await navigator.clipboard.writeText(newSecret);
      setSecretCopied(true);
      setTimeout(() => setSecretCopied(false), 2000);
    } catch {
      /* Clipboard kann blockiert sein – Secret steht im Textfeld */
    }
  };

  const canSubmit = name.trim().length >= 2 && url.trim().length > 0 && selectedEvents.length > 0;

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      {/* Kopf */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <BoltIcon className="w-9 h-9 text-amber-500 shrink-0" />
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold">Webhooks</h1>
            <p className="text-(--muted) mt-1">
              Verbinde BW-Manage mit Zapier, n8n, Make, Slack oder eigenen Diensten.
            </p>
          </div>
        </div>
        <button
          onClick={() => setShowForm((v) => !v)}
          className="inline-flex items-center gap-2 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-medium transition-colors"
        >
          <PlusIcon className="w-5 h-5" />
          Neuer Webhook
        </button>
      </div>

      {error && (
        <div className="flex items-start gap-2 text-sm text-red-700 dark:text-red-300 bg-red-100 dark:bg-red-900/30 border border-red-300 dark:border-red-900/50 rounded-lg px-3 py-2.5">
          <ExclamationTriangleIcon className="w-5 h-5 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {/* Secret-Anzeige nach dem Anlegen */}
      {newSecret && (
        <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-800 rounded-xl p-5">
          <h3 className="font-semibold text-amber-900 dark:text-amber-200 mb-2">
            🔑 Signatur-Secret – jetzt kopieren
          </h3>
          <p className="text-sm text-amber-800/80 dark:text-amber-200/70 mb-3">
            Mit diesem Secret prüft dein Empfänger die HMAC-Signatur im Header{" "}
            <code className="font-mono text-xs bg-(--card) px-1.5 py-0.5 rounded">
              X-BWManage-Signature
            </code>
            . Es wird aus Sicherheitsgründen <strong>nur einmal</strong> angezeigt.
          </p>
          <div className="flex flex-wrap gap-2">
            <input
              readOnly
              value={newSecret}
              onFocus={(e) => e.currentTarget.select()}
              className="flex-1 min-w-[260px] px-3 py-2 font-mono text-xs rounded-lg bg-(--card) border border-(--border)"
            />
            <button
              onClick={copySecret}
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-sm font-medium"
            >
              <ClipboardDocumentIcon className="w-4 h-4" />
              {secretCopied ? "Kopiert!" : "Kopieren"}
            </button>
            <button
              onClick={() => setNewSecret(null)}
              className="px-3 py-2 border border-(--border) rounded-lg text-sm hover:bg-(--surface)"
            >
              Verstanden
            </button>
          </div>
        </div>
      )}

      {/* Anlegen-Formular */}
      {showForm && (
        <section className="bg-(--card) border border-(--border) rounded-xl p-5 sm:p-6 space-y-4">
          <h2 className="text-lg font-semibold">Webhook anlegen</h2>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-sm font-medium mb-1.5">Name</label>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="z. B. Slack-Benachrichtigung"
                className="w-full px-3 py-2.5 rounded-lg bg-(--surface) border border-(--border) focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1.5">Ziel-URL</label>
              <input
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://hooks.zapier.com/hooks/catch/..."
                className="w-full px-3 py-2.5 rounded-lg bg-(--surface) border border-(--border) focus:outline-none focus:ring-2 focus:ring-blue-500 font-mono text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium mb-2">
              Ereignisse ({selectedEvents.length} ausgewählt)
            </label>
            <div className="grid gap-2 sm:grid-cols-2">
              {availableEvents.map((ev) => {
                const checked = selectedEvents.includes(ev.value);
                return (
                  <label
                    key={ev.value}
                    className={`flex items-start gap-2.5 p-3 rounded-lg border cursor-pointer transition ${
                      checked
                        ? "border-blue-500 bg-blue-50 dark:bg-blue-900/20"
                        : "border-(--border) bg-(--surface) hover:border-blue-300"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setSelectedEvents((prev) =>
                          prev.includes(ev.value)
                            ? prev.filter((v) => v !== ev.value)
                            : [...prev, ev.value]
                        )
                      }
                      className="mt-0.5 w-4 h-4 accent-blue-600"
                    />
                    <span className="min-w-0">
                      <span className="block text-sm font-medium">{ev.label}</span>
                      <span className="block text-[11px] font-mono text-(--muted) truncate">
                        {ev.value}
                      </span>
                    </span>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap gap-3 pt-1">
            <button
              onClick={handleCreate}
              disabled={!canSubmit || saving}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed text-white rounded-lg font-medium"
            >
              {saving && <ArrowPathIcon className="w-5 h-5 animate-spin" />}
              Webhook anlegen
            </button>
            <button
              onClick={() => setShowForm(false)}
              className="px-4 py-2.5 border border-(--border) rounded-lg font-medium hover:bg-(--surface)"
            >
              Abbrechen
            </button>
          </div>
        </section>
      )}

      {/* Liste */}
      {loading ? (
        <div className="py-16 flex justify-center">
          <ArrowPathIcon className="w-7 h-7 animate-spin text-(--muted)" />
        </div>
      ) : webhooks.length === 0 ? (
        <div className="bg-(--card) border border-(--border) rounded-xl p-10 text-center">
          <BoltIcon className="w-12 h-12 mx-auto text-(--muted) mb-3" />
          <p className="font-medium mb-1">Noch keine Webhooks</p>
          <p className="text-sm text-(--muted) max-w-md mx-auto">
            Lege einen Webhook an, um bei Statuswechseln, neuen Terminen oder erhaltenen
            Angeboten automatisch andere Dienste zu benachrichtigen.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {webhooks.map((hook) => (
            <div
              key={hook.id}
              className="bg-(--card) border border-(--border) rounded-xl overflow-hidden"
            >
              <div className="p-4 sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="font-semibold truncate">{hook.name}</h3>
                      {hook.isActive ? (
                        <span className="text-[11px] px-2 py-0.5 rounded-full bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300 font-semibold">
                          Aktiv
                        </span>
                      ) : (
                        <span className="text-[11px] px-2 py-0.5 rounded-full bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-300 font-semibold">
                          Inaktiv
                        </span>
                      )}
                      {hook.failCount > 0 && (
                        <span className="text-[11px] px-2 py-0.5 rounded-full bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300 font-semibold">
                          {hook.failCount} Fehlschläge
                        </span>
                      )}
                    </div>
                    <p className="text-xs font-mono text-(--muted) truncate mt-1">{hook.url}</p>
                    <div className="flex flex-wrap gap-1 mt-2">
                      {hook.events.map((ev) => (
                        <span
                          key={ev}
                          className="text-[10px] px-2 py-0.5 rounded-full bg-(--surface) border border-(--border) text-(--muted) font-mono"
                        >
                          {ev}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => handleTest(hook.id)}
                      disabled={testing === hook.id}
                      title="Testaufruf senden"
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-sm border border-(--border) rounded-lg hover:bg-(--surface) disabled:opacity-50"
                    >
                      {testing === hook.id ? (
                        <ArrowPathIcon className="w-4 h-4 animate-spin" />
                      ) : (
                        <PlayIcon className="w-4 h-4" />
                      )}
                      Test
                    </button>
                    <button
                      onClick={() => handleToggle(hook)}
                      title={hook.isActive ? "Deaktivieren" : "Aktivieren"}
                      className="px-3 py-2 text-sm border border-(--border) rounded-lg hover:bg-(--surface)"
                    >
                      {hook.isActive ? "Pausieren" : "Aktivieren"}
                    </button>
                    <button
                      onClick={() => handleDelete(hook.id)}
                      title="Löschen"
                      className="p-2 text-red-600 hover:bg-red-50 dark:hover:bg-red-900/30 rounded-lg"
                    >
                      <TrashIcon className="w-5 h-5" />
                    </button>
                  </div>
                </div>

                {testResult[hook.id] && (
                  <p className="mt-3 text-sm bg-(--surface) border border-(--border) rounded-lg px-3 py-2">
                    {testResult[hook.id]}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-4 mt-3 text-xs text-(--muted)">
                  <span>
                    Zuletzt:{" "}
                    {hook.lastFiredAt
                      ? new Date(hook.lastFiredAt).toLocaleString("de-DE")
                      : "nie ausgelöst"}
                  </span>
                  {hook.lastStatus !== null && <span>HTTP {hook.lastStatus}</span>}
                  <button
                    onClick={() => toggleExpand(hook.id)}
                    className="inline-flex items-center gap-1 ml-auto hover:text-foreground font-medium"
                  >
                    Zustellprotokoll ({hook._count?.deliveries ?? 0})
                    <ChevronDownIcon
                      className={`w-4 h-4 transition-transform ${
                        expandedId === hook.id ? "rotate-180" : ""
                      }`}
                    />
                  </button>
                </div>
              </div>

              {/* Zustellprotokoll */}
              {expandedId === hook.id && (
                <div className="border-t border-(--border) bg-(--surface)/50 px-4 sm:px-5 py-4">
                  {!deliveries[hook.id] ? (
                    <div className="py-4 flex justify-center">
                      <ArrowPathIcon className="w-5 h-5 animate-spin text-(--muted)" />
                    </div>
                  ) : deliveries[hook.id].length === 0 ? (
                    <p className="text-sm text-(--muted) text-center py-4">
                      Noch keine Zustellversuche. Sende einen Testaufruf.
                    </p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs min-w-[520px]">
                        <thead>
                          <tr className="text-left text-(--muted) uppercase tracking-wide border-b border-(--border)">
                            <th className="py-2 pr-3 font-semibold">Zeit</th>
                            <th className="py-2 pr-3 font-semibold">Ereignis</th>
                            <th className="py-2 pr-3 font-semibold">Status</th>
                            <th className="py-2 pr-3 font-semibold">Dauer</th>
                            <th className="py-2 font-semibold">Fehler</th>
                          </tr>
                        </thead>
                        <tbody>
                          {deliveries[hook.id].map((d) => (
                            <tr key={d.id} className="border-b border-(--border) last:border-0">
                              <td className="py-2 pr-3 whitespace-nowrap text-(--muted)">
                                {new Date(d.createdAt).toLocaleString("de-DE", {
                                  day: "2-digit",
                                  month: "2-digit",
                                  hour: "2-digit",
                                  minute: "2-digit",
                                })}
                              </td>
                              <td className="py-2 pr-3 font-mono">{d.event}</td>
                              <td className="py-2 pr-3">
                                {d.success ? (
                                  <span className="inline-flex items-center gap-1 text-green-600 dark:text-green-400 font-medium">
                                    <CheckCircleIcon className="w-4 h-4" />
                                    {d.statusCode ?? "OK"}
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 text-red-600 dark:text-red-400 font-medium">
                                    <XCircleIcon className="w-4 h-4" />
                                    {d.statusCode ?? "—"}
                                  </span>
                                )}
                              </td>
                              <td className="py-2 pr-3 text-(--muted)">
                                {d.durationMs !== null ? `${d.durationMs} ms` : "–"}
                              </td>
                              <td className="py-2 text-red-600 dark:text-red-400 max-w-[240px] truncate">
                                {d.error ?? ""}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Dokumentation */}
      <section className="bg-(--card) border border-(--border) rounded-xl p-5 sm:p-6">
        <h2 className="text-lg font-semibold mb-3">So prüfst du die Signatur</h2>
        <p className="text-sm text-(--muted) mb-3">
          Jeder Aufruf ist ein <code className="font-mono text-xs">POST</code> mit JSON-Body und
          folgenden Headern:
        </p>
        <ul className="text-sm space-y-1.5 mb-4">
          <li>
            <code className="font-mono text-xs bg-(--surface) px-1.5 py-0.5 rounded">
              X-BWManage-Event
            </code>{" "}
            – Name des Ereignisses
          </li>
          <li>
            <code className="font-mono text-xs bg-(--surface) px-1.5 py-0.5 rounded">
              X-BWManage-Timestamp
            </code>{" "}
            – Unix-Zeit (Sekunden), schützt vor Replay-Angriffen
          </li>
          <li>
            <code className="font-mono text-xs bg-(--surface) px-1.5 py-0.5 rounded">
              X-BWManage-Signature
            </code>{" "}
            – <code className="font-mono text-xs">sha256=&lt;hex&gt;</code>
          </li>
        </ul>
        <pre className="bg-(--surface) border border-(--border) rounded-lg p-3 overflow-x-auto text-xs font-mono">
{`// Node.js – Signatur verifizieren
import { createHmac, timingSafeEqual } from "node:crypto";

const timestamp = req.headers["x-bwmanage-timestamp"];
const signature = req.headers["x-bwmanage-signature"].replace("sha256=", "");
const expected = createHmac("sha256", SECRET)
  .update(\`\${timestamp}.\${rawBody}\`)
  .digest("hex");

const ok = timingSafeEqual(
  Buffer.from(expected),
  Buffer.from(signature)
);`}
        </pre>
        <p className="text-xs text-(--muted) mt-3">
          Nach 10 aufeinanderfolgenden Fehlschlägen wird ein Webhook automatisch deaktiviert.
          Timeout pro Aufruf: 8 Sekunden. Interne/private Adressen sind blockiert (SSRF-Schutz).
        </p>
      </section>
    </div>
  );
}

export default function WebhooksPage() {
  return (
    <ProtectedRoute>
      <MainLayout>
        <WebhookManager />
      </MainLayout>
    </ProtectedRoute>
  );
}
