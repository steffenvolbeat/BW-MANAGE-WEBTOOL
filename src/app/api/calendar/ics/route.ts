/**
 * FEATURE 8: SMART-KALENDER – iCal-EXPORT
 *
 * GET /api/calendar/ics?include=events,reminders,prep,deadlines
 *   Liefert eine .ics-Datei für Google Calendar, Outlook, Apple Kalender.
 *
 * Standard: alle Quellen. Jeder Export wird im Audit-Log protokolliert.
 */
import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/currentUser";
import { prisma } from "@/lib/database";
import { enforceRateLimit } from "@/lib/security/rateLimit";
import { writeAudit, AuditAction } from "@/lib/security/audit";
import { buildIcs, combineDateAndTime, type IcsEvent } from "@/lib/calendar/ics";
import { EVENT_TYPE_LABELS } from "@/lib/interviewPrep";

export async function GET(req: NextRequest) {
  try {
    const rl = enforceRateLimit(req, "calendar:ics", { max: 30, windowMs: 60_000 });
    if (rl) return rl;

    const user = await getCurrentUser();
    const url = new URL(req.url);
    const includeParam = url.searchParams.get("include");
    const include = includeParam
      ? new Set(includeParam.split(",").map((s) => s.trim()))
      : new Set(["events", "reminders", "prep", "meetings"]);

    const icsEvents: IcsEvent[] = [];

    // ── Termine ───────────────────────────────────────────────────────────────
    if (include.has("events")) {
      const events = await prisma.event.findMany({
        where: { userId: user.id },
        select: {
          id: true,
          title: true,
          company: true,
          type: true,
          date: true,
          time: true,
          location: true,
          notes: true,
          duration: true,
          application: { select: { companyName: true, position: true, jobUrl: true } },
        },
      });

      for (const e of events) {
        const typeLabel = EVENT_TYPE_LABELS[e.type] ?? e.type;
        const company = e.company ?? e.application?.companyName ?? null;
        const descParts = [
          `Art: ${typeLabel}`,
          company ? `Unternehmen: ${company}` : null,
          e.application?.position ? `Position: ${e.application.position}` : null,
          e.notes ? `\nNotizen:\n${e.notes}` : null,
        ].filter(Boolean);

        icsEvents.push({
          uid: `event-${e.id}`,
          title: company ? `${e.title} – ${company}` : e.title,
          description: descParts.join("\n"),
          location: e.location,
          start: combineDateAndTime(e.date, e.time),
          durationMinutes: e.duration ?? 60,
          url: e.application?.jobUrl ?? null,
          alarmMinutesBefore: 60,
          category: typeLabel,
        });
      }
    }

    // ── Meetings ──────────────────────────────────────────────────────────────
    if (include.has("meetings")) {
      const meetings = await prisma.meeting.findMany({
        where: { userId: user.id },
        select: {
          id: true,
          title: true,
          platform: true,
          scheduledAt: true,
          duration: true,
          meetingUrl: true,
          notes: true,
        },
      });

      for (const m of meetings) {
        icsEvents.push({
          uid: `meeting-${m.id}`,
          title: m.title,
          description: [
            `Plattform: ${m.platform}`,
            m.meetingUrl ? `Link: ${m.meetingUrl}` : null,
            m.notes ? `\nNotizen:\n${m.notes}` : null,
          ]
            .filter(Boolean)
            .join("\n"),
          start: m.scheduledAt,
          durationMinutes: m.duration ?? 60,
          url: m.meetingUrl,
          alarmMinutesBefore: 15,
          category: "Meeting",
        });
      }
    }

    // ── Erinnerungen (ganztägig) ──────────────────────────────────────────────
    if (include.has("reminders")) {
      const reminders = await prisma.reminder.findMany({
        where: { userId: user.id, isDone: false },
        select: {
          id: true,
          title: true,
          description: true,
          dueAt: true,
          priority: true,
          application: { select: { companyName: true, position: true } },
        },
      });

      for (const r of reminders) {
        icsEvents.push({
          uid: `reminder-${r.id}`,
          title: `⏰ ${r.title}`,
          description: [
            r.description,
            r.application ? `Bewerbung: ${r.application.position} @ ${r.application.companyName}` : null,
            `Priorität: ${r.priority}`,
          ]
            .filter(Boolean)
            .join("\n"),
          start: r.dueAt,
          durationMinutes: 30,
          alarmMinutesBefore: 60,
          category: "Erinnerung",
        });
      }
    }

    // ── Interview-Vorbereitungsaufgaben (Feature 9) ───────────────────────────
    if (include.has("prep")) {
      const tasks = await prisma.interviewPrepTask.findMany({
        where: { userId: user.id, isDone: false },
        select: {
          id: true,
          title: true,
          description: true,
          dueAt: true,
          offsetDays: true,
          application: { select: { companyName: true, position: true } },
        },
      });

      for (const t of tasks) {
        icsEvents.push({
          uid: `prep-${t.id}`,
          title: `📋 D-${t.offsetDays}: ${t.title}`,
          description: [
            t.description,
            t.application
              ? `Bewerbung: ${t.application.position} @ ${t.application.companyName}`
              : null,
          ]
            .filter(Boolean)
            .join("\n\n"),
          start: t.dueAt,
          durationMinutes: 30,
          category: "Interview-Vorbereitung",
        });
      }
    }

    const ics = buildIcs(icsEvents, `BW-Manage – ${user.name}`);

    await writeAudit({
      userId: user.id,
      action: AuditAction.CALENDAR_EXPORTED,
      req,
      metadata: { events: icsEvents.length, include: Array.from(include) },
    });

    const stamp = new Date().toISOString().slice(0, 10);

    return new NextResponse(ics, {
      status: 200,
      headers: {
        "Content-Type": "text/calendar; charset=utf-8",
        "Content-Disposition": `attachment; filename="bw-manage-kalender-${stamp}.ics"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (e: unknown) {
    if (e instanceof Error && e.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Nicht angemeldet" }, { status: 401 });
    }
    console.error("[calendar/ics GET]", e);
    return NextResponse.json({ error: "Export fehlgeschlagen" }, { status: 500 });
  }
}
