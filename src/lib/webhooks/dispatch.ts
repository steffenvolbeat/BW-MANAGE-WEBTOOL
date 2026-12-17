/**
 * FEATURE 17: AUSGEHENDE WEBHOOKS (Zapier / n8n / Make)
 *
 * Löst bei Ereignissen in der App HTTP-POSTs auf nutzerdefinierte URLs aus.
 *
 * Sicherheit:
 *  - HMAC-SHA256-Signatur im Header `X-BWManage-Signature` (sha256=<hex>)
 *  - Zeitstempel-Header gegen Replay-Angriffe
 *  - SSRF-Schutz: keine internen/privaten Ziele
 *  - Timeout (8 s) + automatische Deaktivierung nach 10 Fehlschlägen
 *  - Zustellprotokoll in `webhook_deliveries`
 *
 * Grundsatz: Ein fehlgeschlagener Webhook darf den auslösenden Request
 * niemals zum Scheitern bringen.
 */

import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { prisma } from "@/lib/database";
import { validateOutboundUrl } from "@/lib/security/ssrf";
import { writeAudit, AuditAction } from "@/lib/security/audit";

/** Alle Ereignisse, die ein Webhook abonnieren kann. */
export const WEBHOOK_EVENTS = [
  "application.created",
  "application.status_changed",
  "application.offer_received",
  "application.rejected",
  "interview.scheduled",
  "event.created",
  "reminder.due",
  "followup.created",
  "contact.created",
  "document.uploaded",
] as const;

export type WebhookEvent = (typeof WEBHOOK_EVENTS)[number];

export const WEBHOOK_EVENT_LABELS: Record<WebhookEvent, string> = {
  "application.created": "Neue Bewerbung erstellt",
  "application.status_changed": "Bewerbungsstatus geändert",
  "application.offer_received": "🎉 Angebot erhalten",
  "application.rejected": "Absage erhalten",
  "interview.scheduled": "Interview terminiert",
  "event.created": "Neuer Termin angelegt",
  "reminder.due": "Erinnerung fällig",
  "followup.created": "Follow-up angelegt",
  "contact.created": "Neuer Kontakt angelegt",
  "document.uploaded": "Dokument hochgeladen",
};

export function isWebhookEvent(v: string): v is WebhookEvent {
  return (WEBHOOK_EVENTS as readonly string[]).includes(v);
}

/** Erzeugt ein neues Webhook-Secret (32 Byte hex). */
export function generateWebhookSecret(): string {
  return randomBytes(32).toString("hex");
}

/** Berechnet die HMAC-SHA256-Signatur für einen Payload-String. */
export function signPayload(secret: string, body: string, timestamp: string): string {
  return createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex");
}

/**
 * Verifiziert eine Signatur (für Empfänger-Implementierungen / Tests).
 * Nutzt timingSafeEqual gegen Timing-Angriffe.
 */
export function verifySignature(
  secret: string,
  body: string,
  timestamp: string,
  signature: string
): boolean {
  const expected = signPayload(secret, body, timestamp);
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(signature.replace(/^sha256=/, ""), "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

const TIMEOUT_MS = 8_000;
const MAX_FAILURES = 10;

export interface DispatchResult {
  webhookId: string;
  success: boolean;
  statusCode: number | null;
  error: string | null;
  durationMs: number;
}

/**
 * Sendet ein Ereignis an einen einzelnen Webhook und protokolliert das Ergebnis.
 */
async function deliver(
  webhook: { id: string; url: string; secret: string; failCount: number },
  event: string,
  payload: Record<string, unknown>
): Promise<DispatchResult> {
  const started = Date.now();
  const body = JSON.stringify({
    event,
    timestamp: new Date().toISOString(),
    data: payload,
  });
  const timestamp = Math.floor(Date.now() / 1000).toString();

  let statusCode: number | null = null;
  let error: string | null = null;
  let success = false;

  // SSRF-Schutz erneut zur Sendezeit prüfen (DNS kann sich geändert haben)
  const check = validateOutboundUrl(webhook.url);
  if (!check.ok) {
    error = check.error ?? "URL nicht erlaubt";
  } else {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const res = await fetch(check.url!.toString(), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "User-Agent": "BW-Manage-Webhook/1.0",
          "X-BWManage-Event": event,
          "X-BWManage-Timestamp": timestamp,
          "X-BWManage-Signature": `sha256=${signPayload(webhook.secret, body, timestamp)}`,
          "X-BWManage-Delivery": webhook.id,
        },
        body,
        signal: controller.signal,
        redirect: "manual", // Redirects könnten SSRF-Schutz umgehen
      });
      statusCode = res.status;
      success = res.ok;
      if (!success) error = `HTTP ${res.status}`;
    } catch (e) {
      error =
        e instanceof Error
          ? e.name === "AbortError"
            ? `Timeout nach ${TIMEOUT_MS / 1000}s`
            : e.message
          : "Unbekannter Fehler";
    } finally {
      clearTimeout(timer);
    }
  }

  const durationMs = Date.now() - started;

  // Zustellprotokoll + Webhook-Status aktualisieren (Fehler hier nie eskalieren)
  try {
    const nextFailCount = success ? 0 : webhook.failCount + 1;
    await prisma.$transaction([
      prisma.webhookDelivery.create({
        data: {
          webhookId: webhook.id,
          event,
          payload: payload as never,
          statusCode,
          success,
          error: error?.slice(0, 500) ?? null,
          durationMs,
        },
      }),
      prisma.webhook.update({
        where: { id: webhook.id },
        data: {
          lastStatus: statusCode,
          lastFiredAt: new Date(),
          failCount: nextFailCount,
          // Nach zu vielen Fehlschlägen automatisch deaktivieren
          ...(nextFailCount >= MAX_FAILURES ? { isActive: false } : {}),
        },
      }),
    ]);
  } catch (e) {
    console.error("[webhook] Protokollierung fehlgeschlagen:", e);
  }

  return { webhookId: webhook.id, success, statusCode, error, durationMs };
}

/**
 * Löst ein Ereignis für alle passenden, aktiven Webhooks eines Nutzers aus.
 *
 * Wird absichtlich NICHT awaited aufgerufen (fire-and-forget) – der
 * auslösende Request soll nicht auf fremde Server warten.
 */
export async function dispatchWebhooks(
  userId: string,
  event: WebhookEvent,
  payload: Record<string, unknown>
): Promise<DispatchResult[]> {
  try {
    const hooks = await prisma.webhook.findMany({
      where: { userId, isActive: true, events: { has: event } },
      select: { id: true, url: true, secret: true, failCount: true },
    });

    if (hooks.length === 0) return [];

    const results = await Promise.all(hooks.map((h) => deliver(h, event, payload)));

    const failed = results.filter((r) => !r.success).length;
    await writeAudit({
      userId,
      action: failed > 0 ? AuditAction.WEBHOOK_FAILED : AuditAction.WEBHOOK_DELIVERED,
      metadata: { event, total: results.length, failed },
    });

    return results;
  } catch (e) {
    console.error("[webhook] Dispatch fehlgeschlagen:", e);
    return [];
  }
}

/**
 * Feuert ein Ereignis ohne auf die Zustellung zu warten.
 * Für den Einsatz in API-Routen.
 */
export function fireWebhooks(
  userId: string,
  event: WebhookEvent,
  payload: Record<string, unknown>
): void {
  void dispatchWebhooks(userId, event, payload).catch((e) =>
    console.error("[webhook] fire-and-forget Fehler:", e)
  );
}

/** Sendet einen Testaufruf an einen bestimmten Webhook. */
export async function sendTestDelivery(
  webhookId: string,
  userId: string
): Promise<DispatchResult | null> {
  const hook = await prisma.webhook.findFirst({
    where: { id: webhookId, userId },
    select: { id: true, url: true, secret: true, failCount: true },
  });
  if (!hook) return null;

  return deliver(hook, "webhook.test", {
    message: "Dies ist ein Testaufruf von BW-Manage.",
    sentAt: new Date().toISOString(),
  });
}
