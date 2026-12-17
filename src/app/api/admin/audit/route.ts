/**
 * FEATURE 23: AUDIT-LOG (Admin-Sicht)
 *
 * GET /api/admin/audit?page=1&category=&action=&userId=&q=
 *   Instanzweites Aktionsprotokoll inklusive Nutzerzuordnung.
 *   Nur für Rolle ADMIN.
 */
import { NextRequest, NextResponse } from "next/server";
import { requireAdmin, handleGuardError } from "@/lib/security/guard";
import { prisma } from "@/lib/database";
import {
  AUDIT_CATEGORY_LABELS,
  writeAudit,
  AuditAction,
  type AuditCategory,
} from "@/lib/security/audit";
import type { Prisma } from "@prisma/client";

const PAGE_SIZE = 75;

export async function GET(req: NextRequest) {
  let admin;
  try {
    admin = await requireAdmin();
  } catch (err) {
    return handleGuardError(err);
  }

  try {
    const url = new URL(req.url);
    const page = Math.max(1, parseInt(url.searchParams.get("page") ?? "1", 10) || 1);
    const category = url.searchParams.get("category");
    const action = url.searchParams.get("action");
    const userId = url.searchParams.get("userId");
    const q = url.searchParams.get("q")?.trim();

    const where: Prisma.AuditLogWhereInput = {
      ...(category && category in AUDIT_CATEGORY_LABELS ? { category } : {}),
      ...(action ? { action } : {}),
      ...(userId ? { userId } : {}),
      ...(q
        ? {
            OR: [
              { action: { contains: q, mode: "insensitive" } },
              { ip: { contains: q } },
              { user: { email: { contains: q, mode: "insensitive" } } },
              { user: { name: { contains: q, mode: "insensitive" } } },
            ],
          }
        : {}),
    };

    const [entries, total, categoryCounts, actionCounts] = await Promise.all([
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
          user: { select: { id: true, email: true, name: true, role: true } },
        },
      }),
      prisma.auditLog.count({ where }),
      prisma.auditLog.groupBy({ by: ["category"], _count: { _all: true } }),
      prisma.auditLog.groupBy({
        by: ["action"],
        _count: { _all: true },
        orderBy: { _count: { action: "desc" } },
        take: 20,
      }),
    ]);

    // Einsicht ins instanzweite Protokoll ist selbst protokollpflichtig
    if (page === 1) {
      await writeAudit({
        userId: admin.id,
        action: AuditAction.ADMIN_LOGS_VIEWED,
        req,
        metadata: { filters: { category, action, userId, q }, total },
      });
    }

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
      topActions: actionCounts.map((a) => ({ action: a.action, count: a._count._all })),
    });
  } catch (e) {
    console.error("[admin/audit GET]", e);
    return NextResponse.json({ error: "Audit-Log konnte nicht geladen werden" }, { status: 500 });
  }
}
