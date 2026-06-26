import { NextRequest, NextResponse } from "next/server";
import { requireActiveUser, handleGuardError } from "@/lib/security/guard";
import { prisma } from "@/lib/database";

// GET /api/timeline/export?format=csv — CSV Export aller Timeline-Einträge
export async function GET(req: NextRequest) {
  let user;
  try {
    user = await requireActiveUser();
  } catch (err) {
    return handleGuardError(err);
  }

  const VALID_TIMELINE_TYPES = ["STATUS_CHANGE", "NOTE", "COVER_LETTER", "CV_UPDATE", "ACTIVITY", "CALENDAR_EVENT", "MANUAL"];

  const { searchParams } = new URL(req.url);
  const company = searchParams.get("company") || undefined;
  const typeParam = searchParams.get("type") || undefined;

  if (typeParam && !VALID_TIMELINE_TYPES.includes(typeParam)) {
    return NextResponse.json({ error: `Ungültiger type-Wert. Erlaubt: ${VALID_TIMELINE_TYPES.join(", ")}` }, { status: 400 });
  }

  const where: Record<string, unknown> = { userId: user.id };
  if (typeParam) where.type = typeParam;

  const entries = await prisma.applicationTimeline.findMany({
    where,
    orderBy: { date: "asc" },
    include: {
      application: { select: { companyName: true, position: true, status: true } },
    },
  });

  const filtered = company
    ? entries.filter((e) => e.application.companyName.toLowerCase().includes(company.toLowerCase()))
    : entries;

  const escape = (v: string | null | undefined) =>
    `"${(v ?? "").replace(/"/g, '""')}"`;

  const header = ["ID", "Datum", "Unternehmen", "Position", "Typ", "Titel", "Status", "IT-Bereich", "Inhalt", "Angepinnt"];
  const rows = filtered.map((e) => [
    escape(e.id),
    escape(new Date(e.date).toLocaleDateString("de-DE")),
    escape(e.application.companyName),
    escape(e.application.position),
    escape(e.type),
    escape(e.title),
    escape(e.status),
    escape(e.itBereich),
    escape(e.content),
    escape(e.pinned ? "Ja" : "Nein"),
  ].join(","));

  const csv = [header.join(","), ...rows].join("\r\n");
  const bom = "\uFEFF"; // UTF-8 BOM für Excel

  return new NextResponse(bom + csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="timeline-export-${new Date().toISOString().slice(0, 10)}.csv"`,
    },
  });
}
