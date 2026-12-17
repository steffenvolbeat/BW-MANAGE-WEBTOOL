/**
 * FEATURE 9: INTERVIEW-VORBEREITUNGS-TIMELINE
 *
 * GET  /api/interview-prep
 *   → Alle Interview-Termine des Nutzers mit zugehörigen Aufgaben
 *     sowie Termine, für die noch keine Checkliste erzeugt wurde.
 *
 * POST /api/interview-prep   Body: { eventId: string }
 *   → Erzeugt die Rückwärtsplanung (D-7 / D-3 / D-1 / D-0) für einen Termin.
 */
import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/currentUser";
import { prisma } from "@/lib/database";
import { enforceRateLimit } from "@/lib/security/rateLimit";
import { writeAudit, AuditAction } from "@/lib/security/audit";
import { generatePrepTasks, PREP_EVENT_TYPES } from "@/lib/interviewPrep";
import { combineDateAndTime } from "@/lib/calendar/ics";

export async function GET() {
  try {
    const user = await getCurrentUser();

    // Alle Interview-Termine (auch vergangene, 60 Tage zurück)
    const since = new Date();
    since.setDate(since.getDate() - 60);

    const events = await prisma.event.findMany({
      where: {
        userId: user.id,
        type: { in: [...PREP_EVENT_TYPES] },
        date: { gte: since },
      },
      orderBy: { date: "asc" },
      select: {
        id: true,
        title: true,
        company: true,
        type: true,
        date: true,
        time: true,
        location: true,
        notes: true,
        applicationId: true,
        application: { select: { id: true, companyName: true, position: true, status: true } },
        prepTasks: {
          orderBy: [{ offsetDays: "desc" }, { title: "asc" }],
          select: {
            id: true,
            title: true,
            description: true,
            offsetDays: true,
            dueAt: true,
            isDone: true,
            doneAt: true,
          },
        },
      },
    });

    const withTasks = events.filter((e) => e.prepTasks.length > 0);
    const withoutTasks = events.filter((e) => e.prepTasks.length === 0);

    const allTasks = withTasks.flatMap((e) => e.prepTasks);
    const doneCount = allTasks.filter((t) => t.isDone).length;

    return NextResponse.json({
      interviews: withTasks,
      pendingEvents: withoutTasks,
      stats: {
        interviews: withTasks.length,
        totalTasks: allTasks.length,
        doneTasks: doneCount,
        openTasks: allTasks.length - doneCount,
        overdueTasks: allTasks.filter((t) => !t.isDone && new Date(t.dueAt) < new Date()).length,
      },
    });
  } catch (e: unknown) {
    if (e instanceof Error && e.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Nicht angemeldet" }, { status: 401 });
    }
    console.error("[interview-prep GET]", e);
    return NextResponse.json({ error: "Laden fehlgeschlagen" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const rl = enforceRateLimit(req, "interview-prep:create", { max: 30, windowMs: 60_000 });
    if (rl) return rl;

    const user = await getCurrentUser();
    if (user.role === "MANAGER" || user.role === "VERMITTLER") {
      return NextResponse.json({ error: "Keine Schreibrechte" }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const eventId = typeof body.eventId === "string" ? body.eventId : null;
    if (!eventId) {
      return NextResponse.json({ error: "eventId fehlt" }, { status: 400 });
    }

    const event = await prisma.event.findFirst({
      where: { id: eventId, userId: user.id },
      select: { id: true, type: true, date: true, time: true, applicationId: true, title: true },
    });
    if (!event) return NextResponse.json({ error: "Termin nicht gefunden" }, { status: 404 });

    const existing = await prisma.interviewPrepTask.count({ where: { eventId: event.id } });
    if (existing > 0) {
      return NextResponse.json(
        { error: "Für diesen Termin existiert bereits eine Checkliste" },
        { status: 409 }
      );
    }

    const interviewAt = combineDateAndTime(event.date, event.time);
    const tasks = generatePrepTasks(interviewAt, event.type);

    await prisma.interviewPrepTask.createMany({
      data: tasks.map((t) => ({
        userId: user.id,
        eventId: event.id,
        applicationId: event.applicationId,
        title: t.title,
        description: t.description,
        offsetDays: t.offsetDays,
        dueAt: t.dueAt,
      })),
    });

    await writeAudit({
      userId: user.id,
      action: AuditAction.PREP_TASKS_GENERATED,
      req,
      metadata: { eventId: event.id, taskCount: tasks.length, eventTitle: event.title },
    });

    return NextResponse.json({ success: true, created: tasks.length }, { status: 201 });
  } catch (e: unknown) {
    if (e instanceof Error && e.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Nicht angemeldet" }, { status: 401 });
    }
    console.error("[interview-prep POST]", e);
    return NextResponse.json({ error: "Erzeugen fehlgeschlagen" }, { status: 500 });
  }
}
