/**
 * FEATURE 23: DSGVO-DATENEXPORT (Art. 15 & 20 – Auskunft und Datenübertragbarkeit)
 *
 * GET /api/user/export             → ZIP-Archiv (JSON + CSVs + README)
 * GET /api/user/export?format=json → einzelne JSON-Datei (wie bisher)
 *
 * Jeder Export wird im Audit-Log protokolliert.
 */
import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/currentUser";
import { prisma } from "@/lib/database";
import { enforceRateLimit } from "@/lib/security/rateLimit";
import { writeAudit, AuditAction } from "@/lib/security/audit";
import { createZip, toCsv, type ZipEntry } from "@/lib/zip";

export async function GET(req: NextRequest) {
  try {
    // Exporte sind teuer – maximal 5 pro Stunde
    const rl = enforceRateLimit(req, "user:export", { max: 5, windowMs: 60 * 60_000 });
    if (rl) return rl;

    const user = await getCurrentUser();
    const format = new URL(req.url).searchParams.get("format") ?? "zip";

    const [
      account,
      applications,
      documents,
      contacts,
      activities,
      events,
      notes,
      meetings,
      reminders,
      interviewSessions,
      legalContracts,
      moodEntries,
      achievements,
      followUps,
      coverLetters,
      timelines,
      prepTasks,
      webhooks,
      auditLogs,
      portfolioProfile,
      peerReviews,
      classroomEntries,
    ] = await Promise.all([
      prisma.user.findUnique({
        where: { id: user.id },
        select: {
          id: true,
          email: true,
          name: true,
          role: true,
          status: true,
          createdAt: true,
          updatedAt: true,
          emailVerified: true,
          mfaEnabled: true,
          avatarUrl: true,
        },
      }),
      prisma.application.findMany({ where: { userId: user.id }, orderBy: { appliedAt: "desc" } }),
      prisma.document.findMany({
        where: { userId: user.id },
        select: {
          id: true,
          name: true,
          fileName: true,
          fileSize: true,
          fileType: true,
          type: true,
          uploadedAt: true,
          tags: true,
          description: true,
        },
      }),
      prisma.contact.findMany({ where: { userId: user.id } }),
      prisma.activity.findMany({ where: { userId: user.id }, orderBy: { timestamp: "desc" } }),
      prisma.event.findMany({ where: { userId: user.id }, orderBy: { date: "desc" } }),
      prisma.note.findMany({ where: { userId: user.id } }),
      prisma.meeting.findMany({ where: { userId: user.id } }),
      prisma.reminder.findMany({ where: { userId: user.id } }),
      prisma.interviewSession.findMany({
        where: { userId: user.id },
        include: { messages: true },
      }),
      prisma.legalContract.findMany({ where: { userId: user.id } }),
      prisma.moodEntry.findMany({ where: { userId: user.id } }),
      prisma.achievement.findMany({ where: { userId: user.id } }),
      prisma.followUp.findMany({ where: { userId: user.id } }),
      prisma.coverLetter.findMany({ where: { application: { userId: user.id } } }),
      prisma.applicationTimeline.findMany({ where: { userId: user.id } }),
      prisma.interviewPrepTask.findMany({ where: { userId: user.id }, orderBy: { dueAt: "asc" } }),
      prisma.webhook.findMany({
        where: { userId: user.id },
        // Secret bewusst NICHT exportieren
        select: {
          id: true,
          name: true,
          url: true,
          events: true,
          isActive: true,
          createdAt: true,
          lastFiredAt: true,
          lastStatus: true,
        },
      }),
      prisma.auditLog.findMany({
        where: { userId: user.id },
        orderBy: { createdAt: "desc" },
        take: 5000,
      }),
      prisma.portfolioProfile.findUnique({ where: { userId: user.id } }),
      prisma.peerReview.findMany({ where: { authorId: user.id } }),
      prisma.classroomEntry.findMany({ where: { userId: user.id } }),
    ]);

    const data = {
      applications,
      coverLetters,
      documents,
      contacts,
      activities,
      events,
      notes,
      meetings,
      reminders,
      interviewSessions,
      interviewPrepTasks: prepTasks,
      legalContracts,
      moodEntries,
      achievements,
      followUps,
      applicationTimelines: timelines,
      webhooks,
      auditLogs,
      portfolioProfile,
      peerReviews,
      classroomEntries,
    };

    const exportData = {
      exportDate: new Date().toISOString(),
      exportVersion: "2.0",
      legalBasis: "DSGVO Art. 15 (Auskunftsrecht) und Art. 20 (Datenübertragbarkeit)",
      user: account,
      data,
      summary: Object.fromEntries(
        Object.entries(data).map(([key, value]) => [
          key,
          Array.isArray(value) ? value.length : value ? 1 : 0,
        ])
      ),
    };

    const stamp = new Date().toISOString().slice(0, 10);

    await writeAudit({
      userId: user.id,
      action: AuditAction.DATA_EXPORTED,
      req,
      metadata: { format, records: exportData.summary },
    });

    // ── Variante 1: Einzelne JSON-Datei ─────────────────────────────────────
    if (format === "json") {
      return new NextResponse(JSON.stringify(exportData, null, 2), {
        status: 200,
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Content-Disposition": `attachment; filename="bw-manage-export-${stamp}.json"`,
          "Cache-Control": "no-store",
        },
      });
    }

    // ── Variante 2: ZIP-Archiv mit JSON + CSVs ──────────────────────────────
    const entries: ZipEntry[] = [
      {
        name: "README.txt",
        content: [
          "BW-MANAGE – DSGVO-DATENEXPORT",
          "=============================",
          "",
          `Erstellt am:      ${new Date().toLocaleString("de-DE")}`,
          `Konto:            ${account?.email ?? user.email}`,
          `Export-Version:   2.0`,
          "",
          "Rechtsgrundlage:  DSGVO Art. 15 (Auskunftsrecht)",
          "                  DSGVO Art. 20 (Recht auf Datenübertragbarkeit)",
          "",
          "INHALT",
          "------",
          "alle-daten.json   Vollständiger Export aller Datensätze (maschinenlesbar)",
          "csv/              Dieselben Daten als CSV-Dateien (Excel-kompatibel,",
          "                  Semikolon-getrennt, UTF-8 mit BOM)",
          "",
          "ENTHALTENE DATENSÄTZE",
          "---------------------",
          ...Object.entries(exportData.summary).map(
            ([key, value]) => `${key.padEnd(24)} ${value}`
          ),
          "",
          "HINWEISE",
          "--------",
          "- Webhook-Secrets sind aus Sicherheitsgründen nicht enthalten.",
          "- Hochgeladene Dateien sind als Metadaten erfasst; die Binärdateien",
          "  lädst du direkt im Dokumenten-Bereich herunter.",
          "- Fragen zur Verarbeitung deiner Daten? Siehe Datenschutz-Center",
          "  in der App unter /privacy.",
          "",
        ].join("\r\n"),
      },
      { name: "alle-daten.json", content: JSON.stringify(exportData, null, 2) },
    ];

    // CSV je Datensatz-Typ
    for (const [key, value] of Object.entries(data)) {
      if (!Array.isArray(value) || value.length === 0) continue;
      entries.push({
        name: `csv/${key}.csv`,
        content: toCsv(value as Record<string, unknown>[]),
      });
    }

    const zip = createZip(entries);

    return new NextResponse(new Uint8Array(zip), {
      status: 200,
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="bw-manage-export-${stamp}.zip"`,
        "Content-Length": String(zip.length),
        "Cache-Control": "no-store",
      },
    });
  } catch (e: unknown) {
    if (e instanceof Error && e.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Nicht angemeldet" }, { status: 401 });
    }
    console.error("[user/export]", e);
    return NextResponse.json({ error: "Export fehlgeschlagen" }, { status: 500 });
  }
}
