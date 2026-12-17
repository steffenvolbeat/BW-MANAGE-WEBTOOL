/**
 * FEATURE 9: Einzelne Vorbereitungsaufgabe
 *
 * PATCH  /api/interview-prep/[id]  Body: { isDone: boolean }
 * DELETE /api/interview-prep/[id]  → Aufgabe entfernen
 */
import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/currentUser";
import { prisma } from "@/lib/database";
import { enforceRateLimit } from "@/lib/security/rateLimit";

type Params = { params: Promise<{ id: string }> };

export async function PATCH(req: NextRequest, { params }: Params) {
  try {
    const rl = enforceRateLimit(req, "interview-prep:update", { max: 120, windowMs: 60_000 });
    if (rl) return rl;

    const user = await getCurrentUser();
    if (user.role === "MANAGER" || user.role === "VERMITTLER") {
      return NextResponse.json({ error: "Keine Schreibrechte" }, { status: 403 });
    }

    const { id } = await params;
    const body = await req.json().catch(() => ({}));

    if (typeof body.isDone !== "boolean") {
      return NextResponse.json({ error: "isDone (boolean) erforderlich" }, { status: 400 });
    }

    const existing = await prisma.interviewPrepTask.findFirst({
      where: { id, userId: user.id },
      select: { id: true },
    });
    if (!existing) return NextResponse.json({ error: "Nicht gefunden" }, { status: 404 });

    const task = await prisma.interviewPrepTask.update({
      where: { id },
      data: { isDone: body.isDone, doneAt: body.isDone ? new Date() : null },
      select: { id: true, isDone: true, doneAt: true },
    });

    return NextResponse.json({ task });
  } catch (e: unknown) {
    if (e instanceof Error && e.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Nicht angemeldet" }, { status: 401 });
    }
    console.error("[interview-prep/[id] PATCH]", e);
    return NextResponse.json({ error: "Änderung fehlgeschlagen" }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest, { params }: Params) {
  try {
    const rl = enforceRateLimit(req, "interview-prep:delete", { max: 60, windowMs: 60_000 });
    if (rl) return rl;

    const user = await getCurrentUser();
    if (user.role === "MANAGER" || user.role === "VERMITTLER") {
      return NextResponse.json({ error: "Keine Schreibrechte" }, { status: 403 });
    }

    const { id } = await params;
    const existing = await prisma.interviewPrepTask.findFirst({
      where: { id, userId: user.id },
      select: { id: true },
    });
    if (!existing) return NextResponse.json({ error: "Nicht gefunden" }, { status: 404 });

    await prisma.interviewPrepTask.delete({ where: { id } });
    return NextResponse.json({ success: true });
  } catch (e: unknown) {
    if (e instanceof Error && e.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Nicht angemeldet" }, { status: 401 });
    }
    console.error("[interview-prep/[id] DELETE]", e);
    return NextResponse.json({ error: "Löschen fehlgeschlagen" }, { status: 500 });
  }
}
