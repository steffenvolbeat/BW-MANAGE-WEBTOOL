/**
 * FEATURE 17: WEBHOOKS (Zapier / n8n / Make)
 *
 * GET  /api/webhooks → alle Webhooks des Nutzers + verfügbare Ereignisse
 * POST /api/webhooks → neuen Webhook anlegen
 */
import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/currentUser";
import { prisma } from "@/lib/database";
import { enforceRateLimit } from "@/lib/security/rateLimit";
import { writeAudit, AuditAction } from "@/lib/security/audit";
import { validateOutboundUrl } from "@/lib/security/ssrf";
import {
  WEBHOOK_EVENTS,
  WEBHOOK_EVENT_LABELS,
  generateWebhookSecret,
  isWebhookEvent,
} from "@/lib/webhooks/dispatch";

const MAX_WEBHOOKS_PER_USER = 20;

export async function GET() {
  try {
    const user = await getCurrentUser();

    const webhooks = await prisma.webhook.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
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
        _count: { select: { deliveries: true } },
      },
    });

    return NextResponse.json({
      webhooks,
      availableEvents: WEBHOOK_EVENTS.map((e) => ({
        value: e,
        label: WEBHOOK_EVENT_LABELS[e],
      })),
      limit: MAX_WEBHOOKS_PER_USER,
    });
  } catch (e: unknown) {
    if (e instanceof Error && e.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Nicht angemeldet" }, { status: 401 });
    }
    console.error("[webhooks GET]", e);
    return NextResponse.json({ error: "Laden fehlgeschlagen" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const rl = enforceRateLimit(req, "webhooks:create", { max: 20, windowMs: 60_000 });
    if (rl) return rl;

    const user = await getCurrentUser();
    if (user.role === "MANAGER" || user.role === "VERMITTLER") {
      return NextResponse.json({ error: "Keine Schreibrechte" }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const name = typeof body.name === "string" ? body.name.trim() : "";
    const rawUrl = typeof body.url === "string" ? body.url.trim() : "";
    const events: unknown = body.events;

    if (name.length < 2 || name.length > 80) {
      return NextResponse.json(
        { error: "Name muss zwischen 2 und 80 Zeichen lang sein" },
        { status: 400 }
      );
    }

    const urlCheck = validateOutboundUrl(rawUrl);
    if (!urlCheck.ok) {
      return NextResponse.json({ error: urlCheck.error }, { status: 400 });
    }

    if (!Array.isArray(events) || events.length === 0) {
      return NextResponse.json(
        { error: "Mindestens ein Ereignis muss ausgewählt werden" },
        { status: 400 }
      );
    }

    const validEvents = events.filter(
      (e): e is string => typeof e === "string" && isWebhookEvent(e)
    );
    if (validEvents.length !== events.length) {
      return NextResponse.json({ error: "Unbekanntes Ereignis angegeben" }, { status: 400 });
    }

    const existing = await prisma.webhook.count({ where: { userId: user.id } });
    if (existing >= MAX_WEBHOOKS_PER_USER) {
      return NextResponse.json(
        { error: `Maximal ${MAX_WEBHOOKS_PER_USER} Webhooks pro Konto` },
        { status: 409 }
      );
    }

    const secret = generateWebhookSecret();

    const webhook = await prisma.webhook.create({
      data: {
        userId: user.id,
        name,
        url: urlCheck.url!.toString(),
        secret,
        events: Array.from(new Set(validEvents)),
      },
      select: {
        id: true,
        name: true,
        url: true,
        events: true,
        isActive: true,
        createdAt: true,
      },
    });

    await writeAudit({
      userId: user.id,
      action: AuditAction.WEBHOOK_CREATED,
      req,
      metadata: { webhookId: webhook.id, name, events: webhook.events },
    });

    // Secret wird NUR hier einmalig zurückgegeben
    return NextResponse.json({ webhook, secret }, { status: 201 });
  } catch (e: unknown) {
    if (e instanceof Error && e.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Nicht angemeldet" }, { status: 401 });
    }
    console.error("[webhooks POST]", e);
    return NextResponse.json({ error: "Anlegen fehlgeschlagen" }, { status: 500 });
  }
}
