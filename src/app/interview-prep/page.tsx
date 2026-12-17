"use client";

/**
 * FEATURE 9: INTERVIEW-VORBEREITUNGS-TIMELINE
 *
 * Rückwärtsplanung zu jedem Interview-Termin: D-7 Recherche,
 * D-3 Fragen & Storys, D-1 Test-Call, D-0 Checkliste.
 */

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import {
  ClockIcon,
  CheckCircleIcon,
  ArrowPathIcon,
  SparklesIcon,
  CalendarDaysIcon,
  MapPinIcon,
  BuildingOffice2Icon,
  ExclamationTriangleIcon,
  ArrowDownTrayIcon,
} from "@heroicons/react/24/outline";
import MainLayout from "@/components/layout/MainLayout";
import ProtectedRoute from "@/components/ProtectedRoute";

interface PrepTask {
  id: string;
  title: string;
  description: string | null;
  offsetDays: number;
  dueAt: string;
  isDone: boolean;
  doneAt: string | null;
}

interface InterviewEvent {
  id: string;
  title: string;
  company: string | null;
  type: string;
  date: string;
  time: string;
  location: string | null;
  notes: string | null;
  applicationId: string | null;
  application: {
    id: string;
    companyName: string;
    position: string;
    status: string;
  } | null;
  prepTasks: PrepTask[];
}

interface Stats {
  interviews: number;
  totalTasks: number;
  doneTasks: number;
  openTasks: number;
  overdueTasks: number;
}

const TYPE_LABELS: Record<string, string> = {
  INTERVIEW_PHONE: "Telefon-Interview",
  INTERVIEW_VIDEO: "Video-Interview",
  INTERVIEW_ONSITE: "Vor-Ort-Interview",
  DEADLINE: "Deadline",
  FOLLOW_UP: "Follow-up",
};

const TYPE_ICONS: Record<string, string> = {
  INTERVIEW_PHONE: "📞",
  INTERVIEW_VIDEO: "🎥",
  INTERVIEW_ONSITE: "🏢",
};

function offsetLabel(offsetDays: number): string {
  if (offsetDays === 0) return "D-0 · Am Tag des Interviews";
  if (offsetDays === 1) return "D-1 · Einen Tag vorher";
  return `D-${offsetDays} · ${offsetDays} Tage vorher`;
}

const OFFSET_COLORS: Record<number, string> = {
  7: "border-blue-500 bg-blue-50 dark:bg-blue-900/20",
  3: "border-amber-500 bg-amber-50 dark:bg-amber-900/20",
  1: "border-orange-500 bg-orange-50 dark:bg-orange-900/20",
  0: "border-green-500 bg-green-50 dark:bg-green-900/20",
};

function daysUntil(dateStr: string): number {
  const target = new Date(dateStr);
  target.setHours(0, 0, 0, 0);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((target.getTime() - today.getTime()) / 86_400_000);
}

function InterviewPrep() {
  const [interviews, setInterviews] = useState<InterviewEvent[]>([]);
  const [pendingEvents, setPendingEvents] = useState<InterviewEvent[]>([]);
  const [stats, setStats] = useState<Stats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [generating, setGenerating] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/interview-prep");
      if (!res.ok) throw new Error("Laden fehlgeschlagen");
      const data = await res.json();
      setInterviews(data.interviews ?? []);
      setPendingEvents(data.pendingEvents ?? []);
      setStats(data.stats ?? null);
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

  const handleGenerate = async (eventId: string) => {
    setGenerating(eventId);
    setError(null);
    try {
      const res = await fetch("/api/interview-prep", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ eventId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Erzeugen fehlgeschlagen");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erzeugen fehlgeschlagen");
    } finally {
      setGenerating(null);
    }
  };

  const handleToggleTask = async (interviewId: string, task: PrepTask) => {
    // Optimistisches Update – bei Fehler zurückrollen
    const next = !task.isDone;
    setInterviews((prev) =>
      prev.map((iv) =>
        iv.id !== interviewId
          ? iv
          : {
              ...iv,
              prepTasks: iv.prepTasks.map((t) =>
                t.id === task.id ? { ...t, isDone: next } : t
              ),
            }
      )
    );
    setStats((s) =>
      s
        ? {
            ...s,
            doneTasks: s.doneTasks + (next ? 1 : -1),
            openTasks: s.openTasks + (next ? -1 : 1),
          }
        : s
    );

    try {
      const res = await fetch(`/api/interview-prep/${task.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isDone: next }),
      });
      if (!res.ok) throw new Error("Speichern fehlgeschlagen");
    } catch {
      await load();
      setError("Aufgabe konnte nicht gespeichert werden.");
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      {/* Kopf */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <ClockIcon className="w-9 h-9 text-indigo-500 shrink-0" />
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold">Interview-Vorbereitung</h1>
            <p className="text-(--muted) mt-1">
              Automatische Rückwärtsplanung: D-7 Recherche · D-3 Fragen · D-1 Test-Call · D-0 Checkliste
            </p>
          </div>
        </div>
        <a
          href="/api/calendar/ics?include=prep"
          className="inline-flex items-center gap-2 px-4 py-2.5 border border-(--border) rounded-lg font-medium hover:bg-(--surface) transition-colors"
        >
          <ArrowDownTrayIcon className="w-5 h-5" />
          Aufgaben als iCal
        </a>
      </div>

      {error && (
        <div className="flex items-start gap-2 text-sm text-red-700 dark:text-red-300 bg-red-100 dark:bg-red-900/30 border border-red-300 dark:border-red-900/50 rounded-lg px-3 py-2.5">
          <ExclamationTriangleIcon className="w-5 h-5 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {/* Kennzahlen */}
      {stats && stats.totalTasks > 0 && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[
            { label: "Interviews", value: stats.interviews, color: "text-indigo-500" },
            { label: "Offen", value: stats.openTasks, color: "text-amber-500" },
            { label: "Erledigt", value: stats.doneTasks, color: "text-green-500" },
            { label: "Überfällig", value: stats.overdueTasks, color: "text-red-500" },
          ].map((s) => (
            <div
              key={s.label}
              className="bg-(--card) border border-(--border) rounded-xl p-4 text-center"
            >
              <p className={`text-2xl font-bold ${s.color}`}>{s.value}</p>
              <p className="text-xs text-(--muted) mt-0.5">{s.label}</p>
            </div>
          ))}
        </div>
      )}

      {loading ? (
        <div className="py-16 flex justify-center">
          <ArrowPathIcon className="w-7 h-7 animate-spin text-(--muted)" />
        </div>
      ) : (
        <>
          {/* Termine ohne Checkliste */}
          {pendingEvents.length > 0 && (
            <section className="bg-(--card) border border-(--border) rounded-xl p-5">
              <h2 className="text-lg font-semibold mb-1">Checkliste erzeugen</h2>
              <p className="text-sm text-(--muted) mb-4">
                Für diese Interview-Termine gibt es noch keine Vorbereitungs-Timeline.
              </p>
              <div className="space-y-2">
                {pendingEvents.map((ev) => {
                  const d = daysUntil(ev.date);
                  return (
                    <div
                      key={ev.id}
                      className="flex flex-wrap items-center gap-3 p-3 bg-(--surface) border border-(--border) rounded-lg"
                    >
                      <span className="text-xl">{TYPE_ICONS[ev.type] ?? "📅"}</span>
                      <div className="min-w-0 flex-1">
                        <p className="font-medium text-sm truncate">{ev.title}</p>
                        <p className="text-xs text-(--muted)">
                          {new Date(ev.date).toLocaleDateString("de-DE", {
                            weekday: "short",
                            day: "2-digit",
                            month: "2-digit",
                            year: "numeric",
                          })}
                          {ev.time ? ` · ${ev.time}` : ""} ·{" "}
                          {TYPE_LABELS[ev.type] ?? ev.type}
                          {d >= 0 ? ` · in ${d} Tagen` : ` · vor ${Math.abs(d)} Tagen`}
                        </p>
                      </div>
                      <button
                        onClick={() => handleGenerate(ev.id)}
                        disabled={generating === ev.id}
                        className="inline-flex items-center gap-1.5 px-3 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white rounded-lg text-sm font-medium"
                      >
                        {generating === ev.id ? (
                          <ArrowPathIcon className="w-4 h-4 animate-spin" />
                        ) : (
                          <SparklesIcon className="w-4 h-4" />
                        )}
                        Timeline erzeugen
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Interviews mit Timeline */}
          {interviews.map((iv) => {
            const done = iv.prepTasks.filter((t) => t.isDone).length;
            const pct = iv.prepTasks.length
              ? Math.round((done / iv.prepTasks.length) * 100)
              : 0;
            const d = daysUntil(iv.date);

            // Aufgaben nach D-Gruppen bündeln
            const groups = Array.from(
              iv.prepTasks.reduce((map, t) => {
                const list = map.get(t.offsetDays) ?? [];
                list.push(t);
                map.set(t.offsetDays, list);
                return map;
              }, new Map<number, PrepTask[]>())
            ).sort((a, b) => b[0] - a[0]);

            return (
              <section
                key={iv.id}
                className="bg-(--card) border border-(--border) rounded-xl overflow-hidden"
              >
                {/* Interview-Kopf */}
                <div className="p-5 border-b border-(--border)">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xl">{TYPE_ICONS[iv.type] ?? "📅"}</span>
                        <h2 className="text-lg font-semibold truncate">{iv.title}</h2>
                        <span className="text-[11px] px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800 dark:bg-indigo-900/40 dark:text-indigo-300 font-semibold">
                          {TYPE_LABELS[iv.type] ?? iv.type}
                        </span>
                        {d >= 0 ? (
                          <span className="text-[11px] px-2 py-0.5 rounded-full bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300 font-semibold">
                            {d === 0 ? "Heute!" : `in ${d} Tagen`}
                          </span>
                        ) : (
                          <span className="text-[11px] px-2 py-0.5 rounded-full bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-300 font-semibold">
                            vergangen
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-3 mt-2 text-xs text-(--muted)">
                        <span className="inline-flex items-center gap-1">
                          <CalendarDaysIcon className="w-4 h-4" />
                          {new Date(iv.date).toLocaleDateString("de-DE", {
                            weekday: "long",
                            day: "2-digit",
                            month: "long",
                            year: "numeric",
                          })}
                          {iv.time ? `, ${iv.time}` : ""}
                        </span>
                        {(iv.company ?? iv.application?.companyName) && (
                          <span className="inline-flex items-center gap-1">
                            <BuildingOffice2Icon className="w-4 h-4" />
                            {iv.company ?? iv.application?.companyName}
                          </span>
                        )}
                        {iv.location && (
                          <span className="inline-flex items-center gap-1">
                            <MapPinIcon className="w-4 h-4" />
                            {iv.location}
                          </span>
                        )}
                      </div>

                      {iv.application && (
                        <Link
                          href="/applications"
                          className="inline-block mt-2 text-xs text-blue-500 hover:underline"
                        >
                          Zur Bewerbung: {iv.application.position} @{" "}
                          {iv.application.companyName}
                        </Link>
                      )}
                    </div>

                    {/* Fortschritt */}
                    <div className="text-right shrink-0">
                      <p className="text-2xl font-bold">{pct}%</p>
                      <p className="text-xs text-(--muted)">
                        {done} / {iv.prepTasks.length} erledigt
                      </p>
                      <div className="w-28 h-2 bg-(--surface) rounded-full overflow-hidden mt-2">
                        <div
                          className={`h-full rounded-full transition-all ${
                            pct === 100 ? "bg-green-500" : "bg-indigo-500"
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  </div>
                </div>

                {/* Aufgaben-Gruppen */}
                <div className="p-5 space-y-5">
                  {groups.map(([offset, tasks]) => (
                    <div key={offset}>
                      <div
                        className={`inline-block px-3 py-1 rounded-full text-xs font-bold border-l-4 mb-3 ${
                          OFFSET_COLORS[offset] ?? "border-slate-500 bg-(--surface)"
                        }`}
                      >
                        {offsetLabel(offset)}
                      </div>

                      <div className="space-y-2">
                        {tasks.map((task) => {
                          const overdue = !task.isDone && new Date(task.dueAt) < new Date();
                          return (
                            <label
                              key={task.id}
                              className={`flex items-start gap-3 p-3 rounded-lg border cursor-pointer transition ${
                                task.isDone
                                  ? "border-green-300 dark:border-green-900/60 bg-green-50/60 dark:bg-green-900/10"
                                  : overdue
                                  ? "border-red-300 dark:border-red-900/60 bg-red-50/50 dark:bg-red-900/10"
                                  : "border-(--border) bg-(--surface) hover:border-indigo-300"
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={task.isDone}
                                onChange={() => handleToggleTask(iv.id, task)}
                                className="mt-0.5 w-5 h-5 accent-green-600 shrink-0"
                              />
                              <div className="min-w-0 flex-1">
                                <p
                                  className={`text-sm font-medium ${
                                    task.isDone ? "line-through text-(--muted)" : ""
                                  }`}
                                >
                                  {task.title}
                                  {task.isDone && (
                                    <CheckCircleIcon className="inline w-4 h-4 ml-1.5 text-green-500" />
                                  )}
                                </p>
                                {task.description && (
                                  <p className="text-xs text-(--muted) mt-1 leading-relaxed">
                                    {task.description}
                                  </p>
                                )}
                                <p
                                  className={`text-[11px] mt-1.5 ${
                                    overdue
                                      ? "text-red-600 dark:text-red-400 font-semibold"
                                      : "text-(--muted)"
                                  }`}
                                >
                                  Fällig:{" "}
                                  {new Date(task.dueAt).toLocaleDateString("de-DE", {
                                    day: "2-digit",
                                    month: "2-digit",
                                    year: "2-digit",
                                  })}
                                  {overdue ? " · überfällig" : ""}
                                </p>
                              </div>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            );
          })}

          {/* Leerzustand */}
          {interviews.length === 0 && pendingEvents.length === 0 && (
            <div className="bg-(--card) border border-(--border) rounded-xl p-10 text-center">
              <ClockIcon className="w-12 h-12 mx-auto text-(--muted) mb-3" />
              <p className="font-medium mb-1">Keine Interview-Termine gefunden</p>
              <p className="text-sm text-(--muted) max-w-md mx-auto mb-4">
                Lege im Kalender einen Termin mit der Art Telefon-, Video- oder
                Vor-Ort-Interview an. Anschließend erzeugt BW-Manage hier automatisch
                eine vollständige Vorbereitungs-Checkliste.
              </p>
              <Link
                href="/calendar"
                className="inline-flex items-center gap-2 px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg font-medium"
              >
                <CalendarDaysIcon className="w-5 h-5" />
                Zum Kalender
              </Link>
            </div>
          )}
        </>
      )}
    </div>
  );
}

export default function InterviewPrepPage() {
  return (
    <ProtectedRoute>
      <MainLayout>
        <InterviewPrep />
      </MainLayout>
    </ProtectedRoute>
  );
}
