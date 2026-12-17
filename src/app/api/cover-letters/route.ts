/**
 * Anschreiben-Liste (für die Ton-Analyse, Feature 39)
 *
 * GET /api/cover-letters → alle Anschreiben des Nutzers mit Bewerbungsbezug
 */
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/currentUser";
import { prisma } from "@/lib/database";

export async function GET() {
  try {
    const user = await getCurrentUser();

    const letters = await prisma.coverLetter.findMany({
      where: { application: { userId: user.id } },
      orderBy: { updatedAt: "desc" },
      take: 100,
      select: {
        id: true,
        title: true,
        content: true,
        updatedAt: true,
        application: {
          select: { id: true, companyName: true, position: true, status: true },
        },
      },
    });

    return NextResponse.json({
      letters: letters.map((l) => ({
        ...l,
        wordCount: l.content.trim().split(/\s+/).filter(Boolean).length,
      })),
    });
  } catch (e: unknown) {
    if (e instanceof Error && e.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Nicht angemeldet" }, { status: 401 });
    }
    console.error("[cover-letters GET]", e);
    return NextResponse.json({ error: "Laden fehlgeschlagen" }, { status: 500 });
  }
}
