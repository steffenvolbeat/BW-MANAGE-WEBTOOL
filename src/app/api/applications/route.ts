import { NextResponse } from "next/server";
import { scopedPrisma } from "@/lib/security/scope";
import { prisma } from "@/lib/database";
import {
  ApplicationStatus,
  ActivityType,
  ActivityStatus,
  JobType,
  Priority,
} from "@prisma/client";
import { requireActiveUser, assertSameUser, resolveTargetUserId, blockReadOnlyRoles, isReadOnlyRole, handleGuardError } from "@/lib/security/guard";
import { fireWebhooks } from "@/lib/webhooks/dispatch";
import { writeAudit, AuditAction } from "@/lib/security/audit";

// Mapping: ApplicationStatus → Kanban-Spaltenname
const STATUS_TO_COLUMN: Record<string, string> = {
  APPLIED: "Offen",
  INITIATIVE: "Offen",
  OTHER: "Offen",
  REVIEWED: "In Bearbeitung",
  INTERVIEW_SCHEDULED: "Interview",
  INTERVIEWED: "Interview",
  OFFER_RECEIVED: "Angebot",
  ACCEPTED: "Abgeschlossen",
  REJECTED: "Abgeschlossen",
  WITHDRAWN: "Abgeschlossen",
};

// GET - Retrieve all applications (MANAGER/VERMITTLER via ?viewAs=<userId>)
export async function GET(request: Request) {
  try {
    const user = await requireActiveUser().catch(() => null);
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { searchParams } = new URL(request.url);
    const viewAs = searchParams.get("viewAs");

    let targetUserId: string;
    try { targetUserId = await resolveTargetUserId(viewAs); }
    catch { return NextResponse.json({ error: "Forbidden" }, { status: 403 }); }

    if (!isReadOnlyRole(user.role)) {
      assertSameUser(searchParams.get("userId"), user.id);
    }

    const db = scopedPrisma(targetUserId);
    const applications = await db.application.findMany({
      where: { userId: targetUserId },
      include: {
        documents: true,
        activities: true,
        _count: { select: { coverLetters: true } },
      },
      orderBy: { appliedAt: "desc" },
    });

    return NextResponse.json({ applications });
  } catch (error) {
    const msg = error instanceof Error ? error.message : "";
    if (msg === "UNAUTHORIZED" || msg === "INACTIVE") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return handleGuardError(error);
  }
}

// POST - Create new application (MANAGER/VERMITTLER: 403 Forbidden)
export async function POST(request: Request) {
  try {
    let user: Awaited<ReturnType<typeof blockReadOnlyRoles>>;
    try { user = await blockReadOnlyRoles(); } catch (e) { return handleGuardError(e); }
    const db = scopedPrisma(user.id);

    const data = await request.json();

    const {
      companyName,
      position,
      description,
      salary,
      location,
      contactEmail,
      contactPhone,
      applicationDeadline,
      jobUrl,
      status = ApplicationStatus.APPLIED,
      jobType = JobType.FULLTIME,
      priority = Priority.MEDIUM,
      requirements: requirementsInput = "",
    } = data;

    if (!companyName || !position) {
      return NextResponse.json(
        { error: "Company name and position are required" },
        { status: 400 }
      );
    }

    // Enum-Validierung für POST (PUT hat eigene Validierung weiter unten)
    if (status && !Object.values(ApplicationStatus).includes(status)) {
      return NextResponse.json({ error: "Ungültiger status-Wert", allowed: Object.values(ApplicationStatus) }, { status: 400 });
    }
    if (jobType && !Object.values(JobType).includes(jobType)) {
      return NextResponse.json({ error: "Ungültiger jobType-Wert", allowed: Object.values(JobType) }, { status: 400 });
    }
    if (priority && !Object.values(Priority).includes(priority)) {
      return NextResponse.json({ error: "Ungültiger priority-Wert", allowed: Object.values(Priority) }, { status: 400 });
    }
    if (data.appliedAt) {
      const d = new Date(data.appliedAt);
      if (isNaN(d.getTime())) {
        return NextResponse.json({ error: "Ungültiges appliedAt-Datum" }, { status: 400 });
      }
    }

    const application = await db.application.create({
      data: {
        companyName,
        position,
        location: location || "Unbekannt",
        street: data.street || null,
        zip: data.zip || null,
        country: data.country || "Deutschland",
        state: data.state || null,
        isInland: data.isInland !== undefined ? data.isInland : true,
        salary,
        jobUrl,
        companyUrl: data.companyUrl || null,
        status,
        jobType,
        priority,
        appliedAt: data.appliedAt ? new Date(data.appliedAt) : new Date(),
        notesText: description || data.notesText || "",
        requirements: requirementsInput || "",
        coverLetter: data.coverLetter || null,
        itBereich: data.itBereich || null,
      },
      include: {
        documents: true,
        activities: true,
        events: true,
      },
    });

    // Aktivität automatisch erstellen
    try {
      await db.activity.create({
        data: {
          type: ActivityType.APPLICATION_SUBMITTED,
          title: `Bewerbung bei ${companyName} eingereicht`,
          description: `Position: ${position}`,
          relatedEntity: "application",
          relatedId: application.id,
          applicationId: application.id,
          status: ActivityStatus.COMPLETED,
          metadata: { company: companyName, position },
        },
      });
    } catch (_) { /* nicht-kritisch */ }

    // Timeline-Eintrag: Neue Bewerbung angelegt
    try {
      await prisma.applicationTimeline.create({
        data: {
          applicationId: application.id,
          userId: user.id,
          type: "STATUS_CHANGE",
          title: `Bewerbung angelegt – ${companyName}`,
          content: `Position: ${position}${location ? ` | Ort: ${location}` : ""}`,
          status,
          itBereich: data.itBereich || null,
          date: application.appliedAt,
        },
      });
    } catch (_) { /* nicht-kritisch */ }

    // Kanban-Sync: Karte im ersten Board des Users erstellen
    try {
      const firstBoard = await prisma.board.findFirst({
        where: { ownerId: user.id },
        include: { columns: { orderBy: { position: "asc" } } },
      });
      if (firstBoard) {
        const targetTitle = STATUS_TO_COLUMN[status] ?? "Offen";
        const col = firstBoard.columns.find((c) => c.title === targetTitle) ?? firstBoard.columns[0];
        if (col) {
          await prisma.card.create({
            data: {
              boardId: firstBoard.id,
              columnId: col.id,
              title: `${companyName} – ${position}`,
              description: location || null,
              status: "open",
              metadata: { applicationId: application.id },
            },
          });
        }
      }
    } catch (_) { /* nicht-kritisch */ }

    // Feature 23: Audit-Eintrag
    await writeAudit({
      userId: user.id,
      action: AuditAction.APPLICATION_CREATED,
      req: request,
      metadata: { applicationId: application.id, companyName, position, status },
    });

    // Feature 17: Webhooks auslösen (fire-and-forget)
    fireWebhooks(user.id, "application.created", {
      applicationId: application.id,
      companyName,
      position,
      location: application.location,
      status,
      jobUrl: application.jobUrl,
      appliedAt: application.appliedAt,
    });

    return NextResponse.json(application, { status: 201 });
  } catch (error) {
    const guardResponse = handleGuardError(error);
    if (guardResponse) return guardResponse;
    console.error("Error creating application:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

// PUT - Update application (MANAGER/VERMITTLER: 403 Forbidden)
export async function PUT(request: Request) {
  try {
    let user: Awaited<ReturnType<typeof blockReadOnlyRoles>>;
    try { user = await blockReadOnlyRoles(); } catch (e) { return handleGuardError(e); }
    const db = scopedPrisma(user.id);

    const data = await request.json();
    const { id, userId, ...updateData } = data;

    if (!id) {
      return NextResponse.json(
        { error: "Application ID is required" },
        { status: 400 }
      );
    }

    assertSameUser(userId, user.id);

    // Verify the application belongs to the user (explicit userId for defense-in-depth)
    const existingApplication = await db.application.findFirst({
      where: { id, userId: user.id },
    });

    if (!existingApplication) {
      return NextResponse.json(
        { error: "Application not found or access denied" },
        { status: 404 }
      );
    }

    // Map legacy status values
    if (updateData.status === "PLANNED") {
      updateData.status = ApplicationStatus.INTERVIEW_SCHEDULED;
    }

    // Convert date strings to Date objects if provided — with isNaN guard
    if (updateData.applicationDeadline) {
      const p = new Date(updateData.applicationDeadline);
      if (isNaN(p.getTime())) return NextResponse.json({ error: "Ungültiges Datumsformat für applicationDeadline" }, { status: 400 });
      updateData.applicationDeadline = p;
    }
    if (updateData.appliedAt) {
      const p = new Date(updateData.appliedAt);
      if (isNaN(p.getTime())) return NextResponse.json({ error: "Ungültiges Datumsformat für appliedAt" }, { status: 400 });
      updateData.appliedAt = p;
    }

    // Validate enum fields to avoid 500 from invalid values
    if (updateData.status) {
      const allowed = Object.values(ApplicationStatus);
      if (!allowed.includes(updateData.status)) {
        console.error("Invalid status", updateData.status, "allowed", allowed);
        return NextResponse.json(
          { error: "Invalid status value", received: updateData.status, allowed },
          { status: 400 }
        );
      }
    }

    if (updateData.jobType) {
      const allowed = Object.values(JobType);
      if (!allowed.includes(updateData.jobType)) {
        console.error("Invalid jobType", updateData.jobType, "allowed", allowed);
        return NextResponse.json(
          { error: "Invalid job type value", received: updateData.jobType, allowed },
          { status: 400 }
        );
      }
    }

    if (updateData.priority) {
      const allowed = Object.values(Priority);
      if (!allowed.includes(updateData.priority)) {
        console.error("Invalid priority", updateData.priority, "allowed", allowed);
        return NextResponse.json(
          { error: "Invalid priority value", received: updateData.priority, allowed },
          { status: 400 }
        );
      }
    }

    if (updateData.requirements === undefined) {
      // keep existing if not provided
      delete updateData.requirements;
    }

    // Whitelist erlaubter Felder – verhindert Relation-Injection via updateData
    const safeUpdate: Record<string, unknown> = {};
    const allowedFields = [
      "companyName", "position", "location", "street", "zip", "country",
      "state", "isInland", "salary", "jobUrl", "companyUrl", "status",
      "jobType", "priority", "appliedAt", "applicationDeadline", "responseAt",
      "notesText", "requirements", "coverLetter", "itBereich",
    ];
    for (const field of allowedFields) {
      if (field in updateData) safeUpdate[field] = updateData[field];
    }

    const updatedApplication = await db.application.update({
      where: { id },
      data: safeUpdate,
      include: {
        documents: true,
        activities: true,
        events: true,
      },
    });

    // Kanban-Sync: Karte verschieben wenn Status geändert
    if (updateData.status && existingApplication.status !== updateData.status) {
      try {
        const linkedCard = await prisma.card.findFirst({
          where: {
            board: { ownerId: user.id },
            metadata: { path: ["applicationId"], equals: id },
          },
          include: { board: { include: { columns: { orderBy: { position: "asc" } } } } },
        });
        if (linkedCard) {
          const targetTitle = STATUS_TO_COLUMN[updateData.status] ?? "Offen";
          const targetCol = linkedCard.board.columns.find((c) => c.title === targetTitle);
          if (targetCol && targetCol.id !== linkedCard.columnId) {
            await prisma.card.update({
              where: { id: linkedCard.id },
              data: { columnId: targetCol.id },
            });
          }
        }
      } catch (_) { /* nicht-kritisch */ }
    }

    // Aktivität bei Status-Änderung schreiben
    if (updateData.status && existingApplication.status !== updateData.status) {
      const statusLabels: Record<string, string> = {
        APPLIED: "Beworben", INITIATIVE: "Initiativbewerbung",
        REVIEWED: "Geprüft", INTERVIEW_SCHEDULED: "Interview geplant",
        INTERVIEWED: "Interview geführt", OFFER_RECEIVED: "Angebot erhalten",
        ACCEPTED: "Angenommen", REJECTED: "Abgelehnt",
        WITHDRAWN: "Zurückgezogen", OTHER: "Sonstiges",
      };
      try {
        await db.activity.create({
          data: {
            type: ActivityType.STATUS_CHANGED,
            title: `Status geändert: ${existingApplication.companyName}`,
            description: `${statusLabels[existingApplication.status] ?? existingApplication.status} → ${statusLabels[updateData.status] ?? updateData.status}`,
            relatedEntity: "application",
            relatedId: id,
            applicationId: id,
            status: ActivityStatus.COMPLETED,
            metadata: {
              company: existingApplication.companyName,
              position: existingApplication.position,
              oldStatus: existingApplication.status,
              newStatus: updateData.status,
            },
          },
        });
      } catch (_) { /* nicht-kritisch */ }

      // Timeline-Eintrag: Statusänderung
      try {
        await prisma.applicationTimeline.create({
          data: {
            applicationId: id,
            userId: user.id,
            type: "STATUS_CHANGE",
            title: `Status: ${statusLabels[updateData.status] ?? updateData.status}`,
            content: `${statusLabels[existingApplication.status] ?? existingApplication.status} → ${statusLabels[updateData.status] ?? updateData.status}`,
            status: updateData.status,
            itBereich: existingApplication.itBereich,
          },
        });
      } catch (_) { /* nicht-kritisch */ }

      // Feature 17: Webhooks bei Statuswechsel
      const payload = {
        applicationId: id,
        companyName: existingApplication.companyName,
        position: existingApplication.position,
        oldStatus: existingApplication.status,
        newStatus: updateData.status,
        oldStatusLabel: statusLabels[existingApplication.status] ?? existingApplication.status,
        newStatusLabel: statusLabels[updateData.status] ?? updateData.status,
        changedAt: new Date().toISOString(),
      };

      fireWebhooks(user.id, "application.status_changed", payload);

      // Zusätzliche, spezifischere Ereignisse für einfachere Automatisierungen
      if (updateData.status === "OFFER_RECEIVED") {
        fireWebhooks(user.id, "application.offer_received", payload);
      } else if (updateData.status === "REJECTED") {
        fireWebhooks(user.id, "application.rejected", payload);
      } else if (updateData.status === "INTERVIEW_SCHEDULED") {
        fireWebhooks(user.id, "interview.scheduled", payload);
      }
    }

    // Feature 23: Audit-Eintrag
    await writeAudit({
      userId: user.id,
      action: AuditAction.APPLICATION_UPDATED,
      req: request,
      metadata: {
        applicationId: id,
        fields: Object.keys(safeUpdate),
        ...(updateData.status && existingApplication.status !== updateData.status
          ? { oldStatus: existingApplication.status, newStatus: updateData.status }
          : {}),
      },
    });

    return NextResponse.json(updatedApplication);
  } catch (error) {
    const guardResponse = handleGuardError(error);
    if (guardResponse) return guardResponse;
    console.error("Error updating application:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

// DELETE - Delete application (MANAGER/VERMITTLER: 403 Forbidden)
export async function DELETE(request: Request) {
  try {
    let user: Awaited<ReturnType<typeof blockReadOnlyRoles>>;
    try { user = await blockReadOnlyRoles(); } catch (e) { return handleGuardError(e); }
    const db = scopedPrisma(user.id);

    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");
    const userId = searchParams.get("userId");

    if (!id) {
      return NextResponse.json(
        { error: "Application ID is required" },
        { status: 400 }
      );
    }

    assertSameUser(userId, user.id);

    // Verify the application belongs to the user
    const existingApplication = await db.application.findFirst({
      where: { id },
    });

    if (!existingApplication) {
      return NextResponse.json(
        { error: "Application not found or access denied" },
        { status: 404 }
      );
    }

    await db.application.delete({
      where: { id },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    const guardResponse = handleGuardError(error);
    if (guardResponse) return guardResponse;
    console.error("Error deleting application:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
