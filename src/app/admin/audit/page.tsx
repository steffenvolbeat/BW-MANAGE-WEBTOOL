"use client";

/**
 * FEATURE 23: AUDIT-LOG (Admin-Sicht)
 *
 * Instanzweites Aktionsprotokoll mit Filter nach Kategorie, Aktion und
 * Freitextsuche über Nutzer/IP.
 */

import { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import {
  ClipboardDocumentListIcon,
  MagnifyingGlassIcon,
  ArrowPathIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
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
  user: { id: string; email: string; name: string | null; role: string } | null;
}

interface CategoryInfo {
  category: string;
  label: string;
  count: number;
}

interface TopAction {
  action: string;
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

const ROLE_STYLES: Record<string, string> = {
  ADMIN: "bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300",
  USER: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300",
  MANAGER: "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300",
  VERMITTLER: "bg-teal-100 text-teal-800 dark:bg-teal-900/40 dark:text-teal-300",
};

function AuditLogViewer() {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();

  const [entries, setEntries] = useState<AuditEntry[]>([]);
  const [categories, setCategories] = useState<CategoryInfo[]>([]);
  const [topActions, setTopActions] = useState<TopAction[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [loading, setLoading] = useState(true);

  const [category, setCategory] = useState("");
  const [action, setAction] = useState("");
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState<string | null>(null);

  useEffect(() => {
    if (!authLoading && user?.role !== "ADMIN") {
      router.replace("/dashboard");
    }
  }, [user, authLoading, router]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ page: String(page) });
      if (category) params.set("category", category);
      if (action) params.set("action", action);
      if (query) params.set("q", query);
      const res = await fetch(`/api/admin/audit?${params}`);
      if (!res.ok) throw new Error("Laden fehlgeschlagen");
      const data = await res.json();
      setEntries(data.entries ?? []);
      setCategories(data.categories ?? []);
      setTopActions(data.topActions ?? []);
      setTotal(data.total ?? 0);
      setPages(data.pages ?? 1);
    } catch {
      setEntries([]);
    } finally {
      setLoading(false);
    }
  }, [page, category, action, query]);

  useEffect(() => {
    if (user?.role === "ADMIN") void load();
  }, [load, user?.role]);

  if (authLoading || user?.role !== "ADMIN") {
    return (
      <div className="min-h-[60vh] flex items-center justify-center">
        <ArrowPathIcon className="w-7 h-7 animate-spin text-(--muted)" />
      </div>
    );
  }

  const resetFilters = () => {
    setCategory("");
    setAction("");
    setSearch("");
    setQuery("");
    setPage(1);
  };

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      {/* Kopf */}
      <div className="flex items-start gap-3">
        <ClipboardDocumentListIcon className="w-9 h-9 text-orange-500 shrink-0" />
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold">Audit-Log</h1>
          <p className="text-(--muted) mt-1">
            Instanzweites Aktionsprotokoll aller Nutzer · {total.toLocaleString("de-DE")} Einträge
          </p>
        </div>
      </div>

      {/* Filter */}
      <section className="bg-(--card) border border-(--border) rounded-xl p-4 sm:p-5 space-y-4">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setQuery(search.trim());
            setPage(1);
          }}
          className="flex flex-wrap gap-3"
        >
          <div className="relative flex-1 min-w-[220px]">
            <MagnifyingGlassIcon className="w-5 h-5 absolute left-3 top-1/2 -translate-y-1/2 text-(--muted)" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Nach Nutzer, E-Mail, IP oder Aktion suchen…"
              className="w-full pl-10 pr-3 py-2.5 rounded-lg bg-(--surface) border border-(--border) focus:outline-none focus:ring-2 focus:ring-orange-500"
            />
          </div>
          <select
            value={action}
            onChange={(e) => {
              setAction(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2.5 rounded-lg bg-(--surface) border border-(--border) focus:outline-none focus:ring-2 focus:ring-orange-500 max-w-[240px]"
          >
            <option value="">Alle Aktionen</option>
            {topActions.map((a) => (
              <option key={a.action} value={a.action}>
                {a.action} ({a.count})
              </option>
            ))}
          </select>
          <button
            type="submit"
            className="px-4 py-2.5 bg-orange-600 hover:bg-orange-700 text-white rounded-lg font-medium"
          >
            Suchen
          </button>
          {(category || action || query) && (
            <button
              type="button"
              onClick={resetFilters}
              className="px-4 py-2.5 border border-(--border) rounded-lg font-medium hover:bg-(--surface)"
            >
              Zurücksetzen
            </button>
          )}
        </form>

        {/* Kategorie-Chips */}
        {categories.length > 0 && (
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => {
                setCategory("");
                setPage(1);
              }}
              className={`px-3 py-1.5 text-xs font-semibold rounded-full transition ${
                category === ""
                  ? "bg-orange-600 text-white"
                  : "bg-(--surface) border border-(--border) text-(--muted) hover:text-foreground"
              }`}
            >
              Alle Kategorien
            </button>
            {categories.map((c) => (
              <button
                key={c.category}
                onClick={() => {
                  setCategory(c.category);
                  setPage(1);
                }}
                className={`px-3 py-1.5 text-xs font-semibold rounded-full transition ${
                  category === c.category
                    ? "bg-orange-600 text-white"
                    : "bg-(--surface) border border-(--border) text-(--muted) hover:text-foreground"
                }`}
              >
                {c.label} ({c.count})
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Tabelle */}
      <section className="bg-(--card) border border-(--border) rounded-xl overflow-hidden">
        {loading ? (
          <div className="py-16 flex justify-center">
            <ArrowPathIcon className="w-7 h-7 animate-spin text-(--muted)" />
          </div>
        ) : entries.length === 0 ? (
          <p className="py-16 text-center text-(--muted) text-sm">
            Keine Einträge für diese Filter gefunden.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[860px]">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wide text-(--muted) border-b border-(--border) bg-(--surface)/60">
                  <th className="py-3 px-4 font-semibold">Zeitpunkt</th>
                  <th className="py-3 px-4 font-semibold">Nutzer</th>
                  <th className="py-3 px-4 font-semibold">Aktion</th>
                  <th className="py-3 px-4 font-semibold">Kategorie</th>
                  <th className="py-3 px-4 font-semibold">IP</th>
                  <th className="py-3 px-4 font-semibold">Details</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((e) => (
                  <tr
                    key={e.id}
                    className="border-b border-(--border) last:border-0 hover:bg-(--surface)/50 align-top"
                  >
                    <td className="py-3 px-4 whitespace-nowrap text-(--muted)">
                      {new Date(e.createdAt).toLocaleString("de-DE", {
                        day: "2-digit",
                        month: "2-digit",
                        year: "2-digit",
                        hour: "2-digit",
                        minute: "2-digit",
                        second: "2-digit",
                      })}
                    </td>
                    <td className="py-3 px-4">
                      {e.user ? (
                        <div className="min-w-0">
                          <p className="font-medium truncate max-w-[180px]">
                            {e.user.name ?? "—"}
                          </p>
                          <p className="text-xs text-(--muted) truncate max-w-[180px]">
                            {e.user.email}
                          </p>
                          <span
                            className={`inline-block mt-1 px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                              ROLE_STYLES[e.user.role] ?? ROLE_STYLES.USER
                            }`}
                          >
                            {e.user.role}
                          </span>
                        </div>
                      ) : (
                        <span className="text-(--muted) italic text-xs">
                          anonymisiert / gelöscht
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs">{e.action}</td>
                    <td className="py-3 px-4">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                          CATEGORY_STYLES[e.category] ?? CATEGORY_STYLES.GENERAL
                        }`}
                      >
                        {e.category}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-(--muted)">
                      {e.ip ?? "–"}
                    </td>
                    <td className="py-3 px-4">
                      {e.metadata ? (
                        <>
                          <button
                            onClick={() => setExpanded(expanded === e.id ? null : e.id)}
                            className="text-xs text-blue-500 hover:underline font-medium"
                          >
                            {expanded === e.id ? "ausblenden" : "anzeigen"}
                          </button>
                          {expanded === e.id && (
                            <pre className="mt-2 p-2 bg-(--surface) border border-(--border) rounded text-[10px] font-mono overflow-x-auto max-w-[320px] whitespace-pre-wrap">
                              {JSON.stringify(e.metadata, null, 2)}
                            </pre>
                          )}
                        </>
                      ) : (
                        <span className="text-(--muted) text-xs">–</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Blättern */}
        {pages > 1 && (
          <div className="flex items-center justify-between px-4 py-3 border-t border-(--border) bg-(--surface)/40">
            <button
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page === 1}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-sm border border-(--border) rounded-lg disabled:opacity-40 hover:bg-(--card)"
            >
              <ChevronLeftIcon className="w-4 h-4" />
              Zurück
            </button>
            <span className="text-sm text-(--muted)">
              Seite {page} von {pages}
            </span>
            <button
              onClick={() => setPage((p) => Math.min(pages, p + 1))}
              disabled={page === pages}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-sm border border-(--border) rounded-lg disabled:opacity-40 hover:bg-(--card)"
            >
              Weiter
              <ChevronRightIcon className="w-4 h-4" />
            </button>
          </div>
        )}
      </section>
    </div>
  );
}

export default function AdminAuditPage() {
  return (
    <ProtectedRoute>
      <MainLayout>
        <AuditLogViewer />
      </MainLayout>
    </ProtectedRoute>
  );
}
