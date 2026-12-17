import { NextResponse } from "next/server";
import { COOKIE_NAME, getSessionFromCookie } from "@/lib/auth/jwt";
import { writeAudit, AuditAction } from "@/lib/security/audit";

export async function POST(request: Request) {
  // Feature 23: Abmeldung protokollieren – vor dem Löschen des Cookies
  try {
    const session = await getSessionFromCookie();
    if (session?.sub) {
      await writeAudit({
        userId: session.sub,
        action: AuditAction.LOGOUT,
        req: request,
      });
    }
  } catch {
    /* Protokollierung darf die Abmeldung nicht verhindern */
  }

  const response = NextResponse.json({ success: true });
  response.cookies.set(COOKIE_NAME, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 0,
    path: "/",
  });
  return response;
}
