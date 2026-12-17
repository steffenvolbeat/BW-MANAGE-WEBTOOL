/**
 * Browser-Extension API
 *
 * GET  /api/browser-extension         → Token-Status + letzte Imports (Cookie-Auth)
 * POST /api/browser-extension         → Diverse Aktionen:
 *   action=generate-token             → Neuen API-Token erzeugen (Cookie-Auth)
 *   action=revoke-token               → Token löschen (Cookie-Auth)
 *   action=import-job                 → Stelle importieren (Bearer-Token-Auth, von Extension)
 *   action=test-connection            → Verbindung testen (Bearer-Token-Auth)
 *   action=recent-imports             → Letzte Imports abrufen (Cookie-Auth)
 */
import { NextRequest, NextResponse } from "next/server";
import { requireActiveUser, handleGuardError, blockReadOnlyRoles } from "@/lib/security/guard";
import { enforceRateLimit } from "@/lib/security/rateLimit";
import { scopedPrisma } from "@/lib/security/scope";
import { prisma } from "@/lib/database";
import crypto from "crypto";

/* ─── Konstanten ─────────────────────────────────────────────────────────── */

const EXT_NOTE_TITLE = "__BROWSER_EXT_CONFIG__";
const EXT_NOTE_TAG = "__browser_ext__";
const TOKEN_PREFIX = "ext_";

/* ─── Token-Helfer ───────────────────────────────────────────────────────── */

function generateToken(): string {
  return TOKEN_PREFIX + crypto.randomBytes(32).toString("hex");
}

/** Findet den User anhand des Bearer-Tokens (durchsucht alle Ext-Config-Notes) */
async function findUserByToken(token: string): Promise<{ id: string; name: string | null; email: string } | null> {
  if (!token.startsWith(TOKEN_PREFIX)) return null;

  const note = await prisma.note.findFirst({
    where: {
      title: EXT_NOTE_TITLE,
      tags: { has: EXT_NOTE_TAG },
      content: { contains: token },
    },
    include: { user: { select: { id: true, name: true, email: true } } },
  });

  if (!note) return null;
  try {
    const cfg = JSON.parse(note.content) as { token?: string };
    if (cfg.token !== token) return null;
  } catch {
    return null;
  }

  return note.user;
}

/** Liest Bearer-Token aus Authorization-Header */
function extractBearer(req: NextRequest): string | null {
  const auth = req.headers.get("Authorization") ?? req.headers.get("authorization") ?? "";
  if (!auth.startsWith("Bearer ")) return null;
  return auth.slice(7).trim() || null;
}

/* ─── GET ────────────────────────────────────────────────────────────────── */

export async function GET() {
  try {
    const user = await requireActiveUser();
    const db = scopedPrisma(user.id);

    const note = await db.note.findFirst({
      where: { userId: user.id, title: EXT_NOTE_TITLE, tags: { has: EXT_NOTE_TAG } },
    });

    let token = "";
    let tokenCreatedAt: string | null = null;
    if (note) {
      try {
        const cfg = JSON.parse(note.content) as { token?: string; createdAt?: string };
        token = cfg.token ?? "";
        tokenCreatedAt = cfg.createdAt ?? null;
      } catch { /* leer */ }
    }

    // Letzte 5 durch Extension importierte Bewerbungen
    const recent = await db.application.findMany({
      where: { userId: user.id, notesText: { contains: "Browser-Extension" } },
      orderBy: { appliedAt: "desc" },
      take: 5,
      select: { id: true, position: true, companyName: true, status: true, appliedAt: true, location: true },
    });

    // Gesamtanzahl Extension-Imports
    const totalImports = await db.application.count({
      where: { userId: user.id, notesText: { contains: "Browser-Extension" } },
    });

    return NextResponse.json({
      hasToken: !!token,
      tokenPreview: token ? `${token.slice(0, 10)}…${token.slice(-4)}` : "",
      tokenCreatedAt,
      recentImports: recent,
      totalImports,
    });
  } catch (e) {
    const g = handleGuardError(e);
    if (g) return g;
    return NextResponse.json({ error: "Interner Fehler" }, { status: 500 });
  }
}

/* ─── POST ───────────────────────────────────────────────────────────────── */

export async function POST(req: NextRequest) {
  try {
    const rl = enforceRateLimit(req, "browser-extension", { max: 30, windowMs: 60_000 });
    if (rl) return rl;

    const body = await req.json();
    const { action } = body as { action: string };

    /* ── generate-token (Cookie-Auth) ─────────────────────────────────── */
    if (action === "generate-token") {
      const user = await blockReadOnlyRoles();
      const db = scopedPrisma(user.id);

      const token = generateToken();
      const content = JSON.stringify({ token, createdAt: new Date().toISOString() });

      const existing = await db.note.findFirst({
        where: { userId: user.id, title: EXT_NOTE_TITLE, tags: { has: EXT_NOTE_TAG } },
      });

      if (existing) {
        await db.note.update({ where: { id: existing.id }, data: { content } });
      } else {
        await db.note.create({
          data: {
            title: EXT_NOTE_TITLE,
            content,
            tags: [EXT_NOTE_TAG],
            category: "__system__",
            userId: user.id,
          },
        });
      }

      return NextResponse.json({ token });
    }

    /* ── revoke-token (Cookie-Auth) ───────────────────────────────────── */
    if (action === "revoke-token") {
      const user = await blockReadOnlyRoles();
      const db = scopedPrisma(user.id);

      const existing = await db.note.findFirst({
        where: { userId: user.id, title: EXT_NOTE_TITLE, tags: { has: EXT_NOTE_TAG } },
      });
      if (existing) {
        await db.note.delete({ where: { id: existing.id } });
      }
      return NextResponse.json({ ok: true });
    }

    /* ── recent-imports (Cookie-Auth) ─────────────────────────────────── */
    if (action === "recent-imports") {
      const user = await requireActiveUser();
      const db = scopedPrisma(user.id);

      const recent = await db.application.findMany({
        where: { userId: user.id, notesText: { contains: "Browser-Extension" } },
        orderBy: { appliedAt: "desc" },
        take: 20,
        select: {
          id: true,
          position: true,
          companyName: true,
          status: true,
          appliedAt: true,
          location: true,
          notesText: true,
        },
      });
      return NextResponse.json({ recent });
    }

    /* ── test-connection (Bearer-Token-Auth) ──────────────────────────── */
    if (action === "test-connection") {
      const bearer = extractBearer(req);
      if (!bearer) return NextResponse.json({ error: "Kein Bearer-Token" }, { status: 401 });

      const user = await findUserByToken(bearer);
      if (!user) return NextResponse.json({ error: "Ungültiger Token" }, { status: 401 });

      return NextResponse.json({ ok: true, user: { name: user.name, email: user.email } });
    }

    /* ── import-job (Bearer-Token-Auth) ───────────────────────────────── */
    if (action === "import-job") {
      const bearer = extractBearer(req);
      if (!bearer) {
        return NextResponse.json({ error: "Authorization-Header fehlt" }, { status: 401 });
      }

      const user = await findUserByToken(bearer);
      if (!user) {
        return NextResponse.json({ error: "Ungültiger oder abgelaufener API-Token" }, { status: 401 });
      }

      const { job } = body as {
        job: {
          title: string;
          company: string;
          location?: string;
          description?: string;
          salary?: string;
          status?: string;
          applyUrl?: string;
          sourceUrl?: string;
          sourceSite?: string;
        };
      };

      if (!job?.title?.trim() || !job?.company?.trim()) {
        return NextResponse.json({ error: "Jobtitel und Unternehmen sind Pflichtfelder" }, { status: 400 });
      }

      const VALID_STATUSES = ["SAVED", "APPLIED", "INITIATIVE", "OTHER", "REVIEWED", "INTERVIEW_SCHEDULED", "INTERVIEWED", "OFFER_RECEIVED", "ACCEPTED", "REJECTED", "WITHDRAWN", "NEGOTIATION", "TASK_RECEIVED", "TASK_SUBMITTED", "GHOSTING"];
      const status = VALID_STATUSES.includes(job.status ?? "") ? job.status! : "SAVED";

      const notes = [
        `Importiert via Browser-Extension`,
        job.sourceSite ? `Quelle: ${job.sourceSite}` : null,
        job.sourceUrl ? `URL: ${job.sourceUrl}` : null,
        job.applyUrl && job.applyUrl !== job.sourceUrl ? `Bewerbungs-Link: ${job.applyUrl}` : null,
        job.salary ? `Gehalt: ${job.salary}` : null,
      ]
        .filter(Boolean)
        .join("\n");

      const db = scopedPrisma(user.id);
      const application = await db.application.create({
        data: {
          position: job.title.trim().slice(0, 255),
          companyName: job.company.trim().slice(0, 255),
          location: (job.location ?? "").trim().slice(0, 255),
          status: status as "SAVED",
          isInland: true,
          country: "Deutschland",
          notesText: notes,
          userId: user.id,
        },
      });

      return NextResponse.json({
        ok: true,
        applicationId: application.id,
        message: `"${application.position}" bei ${application.companyName} gespeichert`,
      });
    }

    return NextResponse.json({ error: "Unbekannte Aktion" }, { status: 400 });
  } catch (e) {
    const g = handleGuardError(e);
    if (g) return g;
    console.error("[browser-extension]", e);
    return NextResponse.json({ error: "Interner Fehler" }, { status: 500 });
  }
}
