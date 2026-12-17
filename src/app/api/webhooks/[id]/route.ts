/**
 * FEATURE 17: WEBHOOK-Detail
 *
 * GET    /api/webhooks/[id] → Webhook + letzte 50 Zustellversuche
 * PATCH  /api/webhooks/[id] → Name, URL, Ereignisse, Aktiv-Status ändern
 * DELETE /api/webhooks/[id] → Webhook löschen
 */
import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/currentUser";
import { prisma } from "@/lib/database";
import { enforceRateLimit } from "@/lib/security/rateLimit";
import { writeAudit, AuditAction } from "@/lib/security/audit";
import { validateOutboundUrl } from "@/lib/security/ssrf";
import { isWebhookEvent } from "@/lib/webhooks/dispatch";

type Params = { params: Promise<{ id: string }> };

export async function GET(_req: NextRequest, { params }: Params) {
  try {
    const user = await getCurrentUser();
    const { id } = await params;

    const webhook = await prisma.webhook.findFirst({
      where: { id, userId: user.id },
      select: {
        id: true,
        name: true,
        url: true,
        events: true,
        isActive: true,
        lastStatus: true,
        lastFiredAt: true,
        failCount: true,
        createdAt: true,
        deliveries: {
          orderBy: { createdAt: "desc" },
          take: 50,
          select: {
            id: true,
            event: true,
            statusCode: true,
            success: true,
            error: true,
            durationMs: true,
            createdAt: true,
          },
        },
      },
    });

    if (!webhook) {
      return NextResponse.json({ error: "Nicht gefunden" }, { status: 404 });
    }

    return NextResponse.json({ webhook });
  } catch (e: unknown) {
    if (e instanceof Error && e.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Nicht angemeldet" }, { status: 401 });
    }
    console.error("[webhooks/[id] GET]", e);
    return NextResponse.json({ error: "Laden fehlgeschlagen" }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest, { params }: Params) {
  try {
    const rl = enforceRateLimit(req, "webhooks:update", { max: 40, windowMs: 60_000 });
    if (rl) return rl;

    const user = await getCurrentUser();
    if (user.role === "MANAGER" || user.role === "VERMITTLER") {
      return NextResponse.json({ error: "Keine Schreibrechte" }, { status: 403 });
    }

    const { id } = await params;
    const existing = await prisma.webhook.findFirst({
      where: { id, userId: user.id },
      select: { id: true },
    });
    if (!existing) return NextResponse.json({ error: "Nicht gefunden" }, { status: 404 });

    const body = await req.json().catch(() => ({}));

    // Whitelist gegen IDOR/Mass-Assignment: userId und secret sind nie änderbar
    const data: {
      name?: string;
      url?: string;
      events?: string[];
      isActive?: boolean;
      failCount?: number;
    } = {};

    if (typeof body.name === "string") {
      const name = body.name.trim();
      if (name.length < 2 || name.length > 80) {
        return NextResponse.json({ error: "Name muss 2–80 Zeichen lang sein" }, { status: 400 });
      }
      data.name = name;
    }

    if (typeof body.url === "string") {
      const check = validateOutboundUrl(body.url.trim());
      if (!check.ok) return NextResponse.json({ error: check.error }, { status: 400 });
      data.url = check.url!.toString();
    }

    if (Array.isArray(body.events)) {
      const valid = body.events.filter(
        (e: unknown): e is string => typeof e === "string" && isWebhookEvent(e)
      );
      if (valid.length === 0) {
        return NextResponse.json(
          { error: "Mindestens ein gültiges Ereignis erforderlich" },
          { status: 400 }
        );
      }
      data.events = Array.from(new Set(valid));
    }

    if (typeof body.isActive === "boolean") {
      data.isActive = body.isActive;
      // Reaktivierung setzt den Fehlerzähler zurück
      if (body.isActive) data.failCount = 0;
    }

    if (Object.keys(data).length === 0) {
      return NextResponse.json({ error: "Keine Änderungen übergeben" }, { status: 400 });
    }

    const webhook = await prisma.webhook.update({
      where: { id },
      data,
      select: {
        id: true,
        name: true,
        url: true,
        events: true,
        isActive: true,
        lastStatus: true,
        lastFiredAt: true,
        failCount: true,
        createdAt: true,
      },
    });

    await writeAudit({
      userId: user.id,
      action: AuditAction.WEBHOOK_UPDATED,
      req,
      metadata: { webhookId: id, changed: Object.keys(data) },
    });

    return NextResponse.json({ webhook });
  } catch (e: unknown) {
    if (e instanceof Error && e.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Nicht angemeldet" }, { status: 401 });
    }
    console.error("[webhooks/[id] PATCH]", e);
    return NextResponse.json({ error: "Änderung fehlgeschlagen" }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest, { params }: Params) {
  try {
    const rl = enforceRateLimit(req, "webhooks:delete", { max: 30, windowMs: 60_000 });
    if (rl) return rl;

    const user = await getCurrentUser();
    if (user.role === "MANAGER" || user.role === "VERMITTLER") {
      return NextResponse.json({ error: "Keine Schreibrechte" }, { status: 403 });
    }

    const { id } = await params;
    const existing = await prisma.webhook.findFirst({
      where: { id, userId: user.id },
      select: { id: true, name: true },
    });
    if (!existing) return NextResponse.json({ error: "Nicht gefunden" }, { status: 404 });

    await prisma.webhook.delete({ where: { id } });

    await writeAudit({
      userId: user.id,
      action: AuditAction.WEBHOOK_DELETED,
      req,
      metadata: { webhookId: id, name: existing.name },
    });

    return NextResponse.json({ success: true });
  } catch (e: unknown) {
    if (e instanceof Error && e.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Nicht angemeldet" }, { status: 401 });
    }
    console.error("[webhooks/[id] DELETE]", e);
    return NextResponse.json({ error: "Löschen fehlgeschlagen" }, { status: 500 });
  }
}
