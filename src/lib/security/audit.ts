/**
 * FEATURE 23: AUDIT-LOG
 *
 * Unveränderliches Aktionsprotokoll (DSGVO Art. 30 – Verzeichnis von
 * Verarbeitungstätigkeiten). Jeder sicherheitsrelevante Vorgang wird
 * mit Nutzer, IP, User-Agent und Metadaten protokolliert.
 *
 * Grundsatz: Audit-Logging darf den Request NIEMALS zum Scheitern bringen.
 * Alle Fehler werden geschluckt und nur auf der Server-Konsole vermerkt.
 */

import { prisma } from "@/lib/database";

export type AuditCategory =
  | "AUTH"
  | "DATA"
  | "ADMIN"
  | "SECURITY"
  | "PRIVACY"
  | "INTEGRATION"
  | "GENERAL";

/** Bekannte Aktionen – als Konstanten, damit Filter/Statistiken stabil bleiben. */
export const AuditAction = {
  // AUTH
  LOGIN_SUCCESS: "auth.login.success",
  LOGIN_FAILED: "auth.login.failed",
  LOGOUT: "auth.logout",
  REGISTER: "auth.register",
  MFA_ENABLED: "auth.mfa.enabled",
  MFA_VERIFIED: "auth.mfa.verified",
  PASSKEY_REGISTERED: "auth.passkey.registered",
  PASSKEY_REVOKED: "auth.passkey.revoked",
  // PRIVACY (DSGVO)
  DATA_EXPORTED: "privacy.data.exported",
  ACCOUNT_DELETE_REQUESTED: "privacy.account.delete_requested",
  ACCOUNT_DELETED: "privacy.account.deleted",
  AUDIT_VIEWED: "privacy.audit.viewed",
  // INTEGRATION
  WEBHOOK_CREATED: "integration.webhook.created",
  WEBHOOK_UPDATED: "integration.webhook.updated",
  WEBHOOK_DELETED: "integration.webhook.deleted",
  WEBHOOK_TESTED: "integration.webhook.tested",
  WEBHOOK_DELIVERED: "integration.webhook.delivered",
  WEBHOOK_FAILED: "integration.webhook.failed",
  // DATA
  APPLICATION_CREATED: "data.application.created",
  APPLICATION_UPDATED: "data.application.updated",
  APPLICATION_DELETED: "data.application.deleted",
  PREP_TASKS_GENERATED: "data.prep_tasks.generated",
  CALENDAR_EXPORTED: "data.calendar.exported",
  // ADMIN
  ADMIN_USER_ROLE_CHANGED: "admin.user.role_changed",
  ADMIN_LOGS_VIEWED: "admin.logs.viewed",
} as const;

export type AuditActionValue = (typeof AuditAction)[keyof typeof AuditAction];

/** Kategorie aus dem Aktionspräfix ableiten. */
function categoryFor(action: string): AuditCategory {
  if (action.startsWith("auth.")) return "AUTH";
  if (action.startsWith("privacy.")) return "PRIVACY";
  if (action.startsWith("integration.")) return "INTEGRATION";
  if (action.startsWith("data.")) return "DATA";
  if (action.startsWith("admin.")) return "ADMIN";
  if (action.startsWith("security.")) return "SECURITY";
  return "GENERAL";
}

export interface ClientMeta {
  ip: string | null;
  userAgent: string | null;
}

/** Liest IP und User-Agent aus den Request-Headern (Vercel/Proxy-kompatibel). */
export function clientMeta(req: Request | null | undefined): ClientMeta {
  if (!req) return { ip: null, userAgent: null };
  const h = req.headers;
  const forwarded = h.get("x-forwarded-for");
  const ip =
    (forwarded ? forwarded.split(",")[0]!.trim() : null) ??
    h.get("x-real-ip") ??
    null;
  return { ip, userAgent: h.get("user-agent") };
}

export interface WriteAuditInput {
  action: string;
  userId?: string | null;
  req?: Request | null;
  ip?: string | null;
  userAgent?: string | null;
  metadata?: Record<string, unknown> | null;
}

/**
 * Schreibt einen Audit-Eintrag. Wirft nie – Fehler werden nur geloggt.
 */
export async function writeAudit(input: WriteAuditInput): Promise<void> {
  try {
    const meta = clientMeta(input.req);
    await prisma.auditLog.create({
      data: {
        action: input.action,
        category: categoryFor(input.action),
        userId: input.userId ?? null,
        ip: input.ip ?? meta.ip,
        userAgent: (input.userAgent ?? meta.userAgent)?.slice(0, 500) ?? null,
        metadata: (input.metadata ?? undefined) as never,
      },
    });
  } catch (err) {
    console.error(
      "[audit] Eintrag konnte nicht geschrieben werden:",
      err instanceof Error ? err.message : err
    );
  }
}

/** Menschenlesbare Beschriftungen für die UI. */
export const AUDIT_LABELS: Record<string, string> = {
  "auth.login.success": "Anmeldung erfolgreich",
  "auth.login.failed": "Anmeldung fehlgeschlagen",
  "auth.logout": "Abmeldung",
  "auth.register": "Registrierung",
  "auth.mfa.enabled": "2FA aktiviert",
  "auth.mfa.verified": "2FA bestätigt",
  "auth.passkey.registered": "Passkey registriert",
  "auth.passkey.revoked": "Passkey widerrufen",
  "privacy.data.exported": "Datenexport erstellt",
  "privacy.account.delete_requested": "Kontolöschung angefordert",
  "privacy.account.deleted": "Konto gelöscht",
  "privacy.audit.viewed": "Audit-Log eingesehen",
  "integration.webhook.created": "Webhook erstellt",
  "integration.webhook.updated": "Webhook geändert",
  "integration.webhook.deleted": "Webhook gelöscht",
  "integration.webhook.tested": "Webhook getestet",
  "integration.webhook.delivered": "Webhook zugestellt",
  "integration.webhook.failed": "Webhook fehlgeschlagen",
  "data.application.created": "Bewerbung erstellt",
  "data.application.updated": "Bewerbung geändert",
  "data.application.deleted": "Bewerbung gelöscht",
  "data.prep_tasks.generated": "Interview-Checkliste erzeugt",
  "data.calendar.exported": "Kalender exportiert",
  "admin.user.role_changed": "Benutzerrolle geändert",
  "admin.logs.viewed": "System-Logs eingesehen",
};

export function auditLabel(action: string): string {
  return AUDIT_LABELS[action] ?? action;
}

export const AUDIT_CATEGORY_LABELS: Record<AuditCategory, string> = {
  AUTH: "Anmeldung",
  DATA: "Daten",
  ADMIN: "Administration",
  SECURITY: "Sicherheit",
  PRIVACY: "Datenschutz",
  INTEGRATION: "Integrationen",
  GENERAL: "Allgemein",
};
