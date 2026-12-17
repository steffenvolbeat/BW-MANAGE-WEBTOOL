/**
 * FEATURE 23: AUDIT-LOG (Nutzersicht)
 *
 * GET /api/audit?page=1&category=AUTH&action=auth.login.success
 *   Gibt ausschließlich die Einträge des angemeldeten Nutzers zurück.
 */
import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/currentUser";
import { prisma } from "@/lib/database";
import { AUDIT_CATEGORY_LABELS, type AuditCategory } from "@/lib/security/audit";

const PAGE_SIZE = 50;

export async function GET(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    const url = new URL(req.url);

    const page = Math.max(1, parseInt(url.searchParams.get("page") ?? "1", 10) || 1);
    const category = url.searchParams.get("category");
    const action = url.searchParams.get("action");

    const where = {
      userId: user.id,
      ...(category && category in AUDIT_CATEGORY_LABELS ? { category } : {}),
      ...(action ? { action } : {}),
    };

    const [entries, total, categoryCounts] = await Promise.all([
      prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * PAGE_SIZE,
        take: PAGE_SIZE,
        select: {
          id: true,
          action: true,
          category: true,
          ip: true,
          userAgent: true,
          metadata: true,
          createdAt: true,
        },
      }),
      prisma.auditLog.count({ where }),
      prisma.auditLog.groupBy({
        by: ["category"],
        where: { userId: user.id },
        _count: { _all: true },
      }),
    ]);

    return NextResponse.json({
      entries,
      total,
      page,
      pages: Math.max(1, Math.ceil(total / PAGE_SIZE)),
      pageSize: PAGE_SIZE,
      categories: categoryCounts.map((c) => ({
        category: c.category as AuditCategory,
        label: AUDIT_CATEGORY_LABELS[c.category as AuditCategory] ?? c.category,
        count: c._count._all,
      })),
    });
  } catch (e: unknown) {
    if (e instanceof Error && e.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Nicht angemeldet" }, { status: 401 });
    }
    console.error("[audit GET]", e);
    return NextResponse.json({ error: "Audit-Log konnte nicht geladen werden" }, { status: 500 });
  }
}
