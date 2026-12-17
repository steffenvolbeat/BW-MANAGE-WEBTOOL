/**
 * FEATURE 17: WEBHOOK-TESTAUFRUF
 *
 * POST /api/webhooks/[id]/test
 *   Sendet einen signierten Test-Payload an die hinterlegte URL und
 *   liefert Statuscode, Dauer und ggf. Fehlermeldung zurück.
 */
import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/currentUser";
import { enforceRateLimit } from "@/lib/security/rateLimit";
import { writeAudit, AuditAction } from "@/lib/security/audit";
import { sendTestDelivery } from "@/lib/webhooks/dispatch";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    // Testaufrufe gehen an fremde Server – streng begrenzen
    const rl = enforceRateLimit(req, "webhooks:test", { max: 10, windowMs: 60_000 });
    if (rl) return rl;

    const user = await getCurrentUser();
    if (user.role === "MANAGER" || user.role === "VERMITTLER") {
      return NextResponse.json({ error: "Keine Schreibrechte" }, { status: 403 });
    }

    const { id } = await params;
    const result = await sendTestDelivery(id, user.id);

    if (!result) {
      return NextResponse.json({ error: "Nicht gefunden" }, { status: 404 });
    }

    await writeAudit({
      userId: user.id,
      action: AuditAction.WEBHOOK_TESTED,
      req,
      metadata: {
        webhookId: id,
        success: result.success,
        statusCode: result.statusCode,
      },
    });

    return NextResponse.json({ result });
  } catch (e: unknown) {
    if (e instanceof Error && e.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Nicht angemeldet" }, { status: 401 });
    }
    console.error("[webhooks/[id]/test POST]", e);
    return NextResponse.json({ error: "Test fehlgeschlagen" }, { status: 500 });
  }
}
