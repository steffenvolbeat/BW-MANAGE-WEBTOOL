import { NextRequest, NextResponse } from "next/server";
import { handleGuardError, requireActiveUser } from "@/lib/security/guard";
import { enforceRateLimit } from "@/lib/security/rateLimit";
import { prisma } from "@/lib/database";

export const revalidate = 0;

/* ── Funnel-Status-Mapping ─────────────────────────────────────────────── */

const FUNNEL_STAGES = [
  "APPLIED",
  "REVIEWED",
  "INTERVIEW_SCHEDULED",
  "INTERVIEWED",
  "OFFER_RECEIVED",
  "ACCEPTED",
] as const;

/** Welcher Funnel-Schritt wird durch welchen DB-Status "mindestens" erreicht? */
const STATUS_STAGE_MAP: Record<string, number> = {
  SAVED: -1,
  INITIATIVE: 0,
  APPLIED: 0,
  TASK_RECEIVED: 1,
  TASK_SUBMITTED: 1,
  REVIEWED: 1,
  INTERVIEW_SCHEDULED: 2,
  INTERVIEWED: 3,
  NEGOTIATION: 3,
  OFFER_RECEIVED: 4,
  ACCEPTED: 5,
  REJECTED: -2,
  WITHDRAWN: -2,
  GHOSTING: -2,
  OTHER: -2,
};

/* ── GET: Dashboard-Daten (Statistiken + Funnel + Prognose) ────────────── */

export async function GET(req: NextRequest) {
  try {
    const user = await requireActiveUser();

    const rateErr = enforceRateLimit(req, "cockpit-get", { max: 30, windowMs: 60_000 });
    if (rateErr) return rateErr;

    // Alle Bewerbungen des Users laden
    const applications = await prisma.application.findMany({
      where: { userId: user.id },
      select: {
        id: true,
        status: true,
        appliedAt: true,
        responseAt: true,
        companyName: true,
        position: true,
      },
      orderBy: { appliedAt: "desc" },
    });

    const total = applications.length;

    // ── Status-Verteilung ──────────────────────────────────────────────
    const statusCounts: Record<string, number> = {};
    for (const app of applications) {
      statusCounts[app.status] = (statusCounts[app.status] || 0) + 1;
    }

    // ── Funnel-Berechnung ──────────────────────────────────────────────
    // Jede Bewerbung, die mindestens Stufe X erreicht hat, zählt für Stufe X
    const funnelCounts: number[] = FUNNEL_STAGES.map(() => 0);
    for (const app of applications) {
      const stage = STATUS_STAGE_MAP[app.status] ?? -2;
      if (stage >= 0) {
        for (let i = 0; i <= stage && i < FUNNEL_STAGES.length; i++) {
          funnelCounts[i]++;
        }
      }
    }

    const funnel = FUNNEL_STAGES.map((name, i) => ({
      stage: name,
      count: funnelCounts[i],
      percentage: total > 0 ? Math.round((funnelCounts[i] / total) * 100) : 0,
    }));

    // ── Wochen-Statistiken ─────────────────────────────────────────────
    const now = new Date();
    const fourWeeksAgo = new Date(now.getTime() - 28 * 24 * 60 * 60 * 1000);

    const recentApps = applications.filter((a) => new Date(a.appliedAt) >= fourWeeksAgo);
    const applicationsPerWeek = recentApps.length / 4;

    // Wöchentlicher Trend (letzte 12 Wochen)
    const weeklyTrend: { week: string; count: number }[] = [];
    for (let w = 11; w >= 0; w--) {
      const weekStart = new Date(now.getTime() - (w + 1) * 7 * 24 * 60 * 60 * 1000);
      const weekEnd = new Date(now.getTime() - w * 7 * 24 * 60 * 60 * 1000);
      const count = applications.filter((a) => {
        const d = new Date(a.appliedAt);
        return d >= weekStart && d < weekEnd;
      }).length;
      const label = `KW${getISOWeek(weekStart)}`;
      weeklyTrend.push({ week: label, count });
    }

    // ── Erfolgsquote ──────────────────────────────────────────────────
    const terminated = applications.filter((a) =>
      ["ACCEPTED", "REJECTED", "WITHDRAWN", "GHOSTING"].includes(a.status)
    );
    const accepted = applications.filter((a) => a.status === "ACCEPTED").length;
    const successRate = terminated.length > 0
      ? Math.round((accepted / terminated.length) * 100)
      : 0;

    // ── Durchschnittliche Antwortzeit ──────────────────────────────────
    const withResponse = applications.filter((a) => a.responseAt && a.appliedAt);
    let avgResponseDays = 0;
    if (withResponse.length > 0) {
      const totalDays = withResponse.reduce((sum, a) => {
        const diff = new Date(a.responseAt!).getTime() - new Date(a.appliedAt).getTime();
        return sum + diff / (1000 * 60 * 60 * 24);
      }, 0);
      avgResponseDays = Math.round(totalDays / withResponse.length);
    }

    // ── KI-Prognose-Daten ──────────────────────────────────────────────
    const rejected = applications.filter((a) => a.status === "REJECTED").length;
    const offers = applications.filter((a) =>
      ["OFFER_RECEIVED", "ACCEPTED", "NEGOTIATION"].includes(a.status)
    ).length;
    const interviews = applications.filter((a) =>
      ["INTERVIEW_SCHEDULED", "INTERVIEWED", "OFFER_RECEIVED", "ACCEPTED", "NEGOTIATION"].includes(a.status)
    ).length;

    // Conversion rates
    const interviewRate = total > 0 ? interviews / total : 0;
    const offerRate = interviews > 0 ? offers / interviews : 0;

    // Prognose: Wie viele Wochen bis zum nächsten Angebot?
    let weeksToOffer: number | null = null;
    if (applicationsPerWeek > 0 && interviewRate > 0 && offerRate > 0) {
      const offersPerWeek = applicationsPerWeek * interviewRate * offerRate;
      weeksToOffer = offersPerWeek > 0 ? Math.round(1 / offersPerWeek) : null;
    }

    return NextResponse.json({
      total,
      statusCounts,
      funnel,
      weeklyTrend,
      stats: {
        applicationsPerWeek: Math.round(applicationsPerWeek * 10) / 10,
        successRate,
        avgResponseDays,
        interviewRate: Math.round(interviewRate * 100),
        offerRate: Math.round(offerRate * 100),
        totalInterviews: interviews,
        totalOffers: offers,
        totalRejected: rejected,
        totalAccepted: accepted,
      },
      prognosis: {
        weeksToOffer,
        applicationsPerWeek: Math.round(applicationsPerWeek * 10) / 10,
        interviewRate: Math.round(interviewRate * 1000) / 10,
        offerRate: Math.round(offerRate * 1000) / 10,
      },
    });
  } catch (err) {
    return handleGuardError(err);
  }
}

/* ── POST: KI-basierte Prognose-Analyse ────────────────────────────────── */

export async function POST(req: NextRequest) {
  try {
    const user = await requireActiveUser();

    const rateErr = enforceRateLimit(req, "cockpit-ai", { max: 5, windowMs: 60_000 });
    if (rateErr) return rateErr;

    // Statistiken erneut berechnen (kompakt)
    const applications = await prisma.application.findMany({
      where: { userId: user.id },
      select: { status: true, appliedAt: true, responseAt: true },
    });

    const total = applications.length;
    const statusCounts: Record<string, number> = {};
    for (const app of applications) {
      statusCounts[app.status] = (statusCounts[app.status] || 0) + 1;
    }

    const prompt = `Du bist ein KI-Karriereberater. Analysiere diese Bewerbungsstatistik und gib eine kurze, motivierende Prognose mit konkreten Verbesserungstipps.

DATEN:
- Gesamt: ${total} Bewerbungen
- Status-Verteilung: ${JSON.stringify(statusCounts)}
- Zeitraum: ${total > 0 ? `Erste Bewerbung: ${applications[applications.length - 1]?.appliedAt}, Letzte: ${applications[0]?.appliedAt}` : "Keine Bewerbungen"}

Antworte auf Deutsch in max 200 Wörtern mit:
1. Kurze Analyse (2-3 Sätze)
2. Prognose (1-2 Sätze)
3. Top 3 Tipps als Aufzählung

Sei konstruktiv und motivierend. Kein Markdown, nur Klartext.`;

    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "x-api-key": process.env.ANTHROPIC_API_KEY!,
        "anthropic-version": "2023-06-01",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "claude-haiku-4-5-20251001",
        max_tokens: 1024,
        messages: [{ role: "user", content: prompt }],
        system: "Du bist ein erfahrener Karriereberater und Bewerbungscoach. Antworte immer auf Deutsch.",
      }),
    });

    if (!res.ok) {
      const errBody = await res.text();
      console.error("Anthropic API error:", res.status, errBody);
      return NextResponse.json({ error: "KI-Analyse fehlgeschlagen" }, { status: 502 });
    }

    const data = await res.json();
    const analysis = data?.content?.[0]?.text ?? "Analyse konnte nicht erstellt werden.";

    return NextResponse.json({ analysis });
  } catch (err) {
    return handleGuardError(err);
  }
}

/* ── Hilfsfunktion: ISO-Kalenderwoche ──────────────────────────────────── */

function getISOWeek(date: Date): number {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + 3 - ((d.getDay() + 6) % 7));
  const yearStart = new Date(d.getFullYear(), 0, 1);
  return Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
}
