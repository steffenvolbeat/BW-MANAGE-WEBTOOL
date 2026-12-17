/**
 * FEATURE 23: KONTOLÖSCHUNG (DSGVO Art. 17 – Recht auf Vergessenwerden)
 *
 * DELETE /api/user/account
 *   Body: { confirmEmail: string, mode?: "soft" | "hard" }
 *
 * soft (Standard): Konto wird anonymisiert und deaktiviert. Inhaltliche
 *   Datensätze bleiben pseudonymisiert erhalten, bis die Aufbewahrungsfrist
 *   abläuft. Eine Anmeldung ist danach nicht mehr möglich.
 * hard: Vollständige Löschung aller Datensätze (Cascade).
 *
 * In beiden Fällen wird ein Audit-Eintrag ohne Personenbezug geschrieben.
 */
import { NextRequest, NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { getCurrentUser } from "@/lib/currentUser";
import { prisma } from "@/lib/database";
import { enforceRateLimit } from "@/lib/security/rateLimit";
import { writeAudit, AuditAction } from "@/lib/security/audit";
import { COOKIE_NAME } from "@/lib/auth/jwt";

export async function DELETE(req: NextRequest) {
  try {
    const rl = enforceRateLimit(req, "user:delete", { max: 3, windowMs: 60 * 60_000 });
    if (rl) return rl;

    const user = await getCurrentUser();

    let body: { confirmEmail?: string; mode?: string } = {};
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: "Ungültiger Request-Body" }, { status: 400 });
    }

    // Doppelte Bestätigung: E-Mail muss exakt übereinstimmen
    if (
      typeof body.confirmEmail !== "string" ||
      body.confirmEmail.trim().toLowerCase() !== user.email.toLowerCase()
    ) {
      return NextResponse.json(
        { error: "Zur Bestätigung musst du deine E-Mail-Adresse exakt eingeben." },
        { status: 400 }
      );
    }

    const mode = body.mode === "hard" ? "hard" : "soft";

    // Letzten Admin nicht löschen – sonst ist die Instanz nicht mehr verwaltbar
    if (user.role === "ADMIN") {
      const otherAdmins = await prisma.user.count({
        where: { role: "ADMIN", status: "ACTIVE", id: { not: user.id } },
      });
      if (otherAdmins === 0) {
        return NextResponse.json(
          {
            error:
              "Du bist der letzte aktive Administrator. Bestimme zuerst einen weiteren Admin, bevor du dein Konto löschst.",
          },
          { status: 409 }
        );
      }
    }

    await writeAudit({
      userId: user.id,
      action: AuditAction.ACCOUNT_DELETE_REQUESTED,
      req,
      metadata: { mode },
    });

    if (mode === "hard") {
      // Cascade-Delete über alle Relationen
      await prisma.user.delete({ where: { id: user.id } });
    } else {
      // Soft-Delete: anonymisieren, Zugangsdaten unbrauchbar machen
      const anonId = randomBytes(8).toString("hex");
      await prisma.user.update({
        where: { id: user.id },
        data: {
          email: `gelöscht-${anonId}@anonymisiert.local`,
          name: "Gelöschtes Konto",
          password: null,
          avatarUrl: null,
          status: "DELETED",
          deletedAt: new Date(),
          mfaEnabled: false,
          mfaSecret: null,
          mfaBackupCodes: [],
          webauthnChallenge: null,
        },
      });
      // Passkeys entfernen – sonst bliebe ein Anmeldeweg offen
      await prisma.webAuthnCredential.deleteMany({ where: { userId: user.id } });
    }

    // Audit-Eintrag ohne Personenbezug (userId wird durch SetNull gelöst)
    await writeAudit({
      userId: mode === "hard" ? null : user.id,
      action: AuditAction.ACCOUNT_DELETED,
      req,
      metadata: { mode },
    });

    const res = NextResponse.json({
      success: true,
      mode,
      message:
        mode === "hard"
          ? "Dein Konto und alle Daten wurden endgültig gelöscht."
          : "Dein Konto wurde gelöscht und anonymisiert. Eine Anmeldung ist nicht mehr möglich.",
    });

    // Session-Cookie sofort invalidieren
    res.cookies.set(COOKIE_NAME, "", {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: 0,
      path: "/",
    });
    return res;
  } catch (e: unknown) {
    if (e instanceof Error && e.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Nicht angemeldet" }, { status: 401 });
    }
    console.error("[user/account DELETE]", e);
    return NextResponse.json({ error: "Löschung fehlgeschlagen" }, { status: 500 });
  }
}
