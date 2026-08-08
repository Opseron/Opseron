import { Router, Request, Response } from "express";
import { eq, and, desc, or, isNull } from "drizzle-orm";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { z } from "zod";
import { db, pool } from "../db.js";
import * as schema from "../schema/index.js";
import { ticketsTable, ticketCommentsTable, insertTicketSchema, insertCommentSchema, updateTicketSchema, ticketSlaPoliciesTable, ticketEscalationRulesTable, ticketTemplatesTable, insertEscalationRuleSchema, insertTicketTemplateSchema, ticketPortalConfigsTable, updatePortalConfigSchema, ticketCannedResponsesTable, insertCannedResponseSchema, ticketRevisionsTable, ticketEscalationsTable } from "../schema/index.js";
import { nanoid } from "nanoid";
import { emitWorkflowEvent, publishPlatformEvent, emitAuditEvent } from "@Opseron/shared/createService.js";
import { internalAuthHeaders } from "@Opseron/shared/middleware/requireInternalToken.js";
import { RecycleBinService } from "@Opseron/shared/lifecycle/RecycleBinService.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";
import { checkOptimisticLock, buildConflictResponse } from "@Opseron/shared/optimisticLock.js";
import { requirePermission } from "@Opseron/shared/middleware/requirePermission.js";
import { checkResourceAccess } from "@Opseron/shared/utils/resourceAccess.js";

const router = Router();
const tid = (req: Request) => req.headers["x-tenant-id"] as string;
const uid = (req: Request) => req.headers["x-user-id"] as string;
const p = (req: Request, key: string) => req.params[key] as string;
const recycleBin = new RecycleBinService(pool);

function branchCond(req: Request): ReturnType<typeof or> {
  const branchId = req.headers["x-branch-id"] as string | undefined;
  return branchId ? or(eq(ticketsTable.branchId, branchId), isNull(ticketsTable.branchId)) : undefined;
}

/* ── P3.6.6 lifecycle helpers ─────────────────────────────────────────────── */

const SYSTEM_USER_ID = "00000000-0000-0000-0000-000000000000";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isUuid(value: unknown): boolean {
  return typeof value === "string" && UUID_RE.test(value);
}

/**
 * Append an immutable revision snapshot (status/priority/assignee) inside the
 * caller's transaction so the change and its history row commit atomically.
 */
async function appendTicketRevision(
  tx: NodePgDatabase<typeof schema>,
  opts: {
    tenantId: string;
    ticketId: string;
    changedBy: string;
    status?: string;
    priority?: string;
    assigneeId?: string | null;
    reason?: string;
  },
): Promise<void> {
  const values: typeof schema.ticketRevisionsTable.$inferInsert = {
    tenantId: opts.tenantId,
    ticketId: opts.ticketId,
    changedBy: opts.changedBy,
    ...(opts.status !== undefined ? { status: opts.status as never } : {}),
    ...(opts.priority !== undefined ? { priority: opts.priority as never } : {}),
    ...(opts.assigneeId !== undefined ? { assigneeId: opts.assigneeId } : {}),
    ...(opts.reason !== undefined ? { reason: opts.reason } : {}),
  };
  await tx.insert(schema.ticketRevisionsTable).values(values);
}

/**
 * Best-effort tenant-scope check that an assignee belongs to the tenant.
 * Fail-open (accept) when the user service is unreachable so a degraded user
 * service can never block ticket assignment; hard-reject explicit 404.
 */
async function assigneeInTenant(tenantId: string, userId: string): Promise<boolean> {
  const base = (process.env["USER_SERVICE_URL"] ?? "http://people-svc:3010").replace(/\/+$/, "");
  try {
    const r = await fetch(`${base}/api/users/${userId}`, {
      headers: { "x-tenant-id": tenantId, "x-user-id": "system" },
      signal: AbortSignal.timeout(3000),
    });
    return r.status !== 404;
  } catch {
    return true;
  }
}

/** Fire-and-forget CSAT survey notification when a ticket is resolved (P3.6.6). */
const CONFIG_SERVICE_URL = (): string => process.env["CONFIG_SERVICE_URL"] ?? "http://platform-svc:3009";
const NOTIFICATION_SERVICE_URL = (): string => process.env["NOTIFICATION_SERVICE_URL"] ?? "http://people-svc:3010";
const USER_SERVICE_URL = (): string => process.env["USER_SERVICE_URL"] ?? "http://people-svc:3010";

/** Resolve a tenant user's UUID from their email via people-svc (best-effort). */
async function resolveUserByEmail(tenantId: string, email: string): Promise<string | null> {
  const base = USER_SERVICE_URL().replace(/\/+$/, "");
  try {
    const r = await fetch(`${base}/api/users?search=${encodeURIComponent(email)}`, {
      headers: { "x-tenant-id": tenantId, "x-user-id": "system", ...internalAuthHeaders() },
      signal: AbortSignal.timeout(3000),
    });
    if (!r.ok) return null;
    const rows = await r.json() as Array<{ userId?: string; email?: string }>;
    const match = rows.find(u => u.email && u.email.toLowerCase() === email.toLowerCase());
    return match?.userId ?? null;
  } catch {
    return null;
  }
}

/** Server-side gate: tenant tickets setting. Absent/error → enabled (default). */
async function tenantSatisfactionSurveyEnabled(tenantId: string): Promise<boolean> {
  try {
    const r = await fetch(`${CONFIG_SERVICE_URL()}/api/config/settings/tickets`, {
      headers: { "x-tenant-id": tenantId },
      signal: AbortSignal.timeout(5000),
    });
    if (r.ok) {
      const body = await r.json() as { value?: Record<string, unknown> };
      if (body.value?.enableSatisfactionSurvey === false) return false;
    }
  } catch { /* default enabled */ }
  return true;
}

/**
 * Post-resolution CSAT survey dispatch (P3.6.6 gap 2, wave-2):
 *  - Reads enableSatisfactionSurvey server-side: per-ticket opt-in wins, else the
 *    tenant's tickets setting (default enabled).
 *  - Idempotent via tickets.survey_sent_at — never re-sends.
 *  - Resolves customerEmail → a real user (in-app + template email) when possible;
 *    otherwise email-only delivery to the customer via the ticket_csat_survey
 *    template (bypasses the notifications table whose user_id is uuid NOT NULL,
 *    which previously dropped every portal survey with a PG error).
 */
async function dispatchSatisfactionSurvey(ticket: {
  id: string; tenantId: string; ticketNumber: string; title: string;
  customerEmail?: string | null; reportedById?: string | null; portalToken?: string | null;
  enableSatisfactionSurvey?: boolean | null; surveySentAt?: Date | string | null;
}): Promise<void> {
  try {
    if (ticket.surveySentAt) return;
    if (ticket.enableSatisfactionSurvey === false) return;
    if (!(await tenantSatisfactionSurveyEnabled(ticket.tenantId))) return;

    const notifUrl = NOTIFICATION_SERVICE_URL().replace(/\/+$/, "");
    const title = `How was your support experience? — ${ticket.ticketNumber}`;
    const body = `Ticket "${ticket.title}" was resolved. Please rate your experience.`;
    const publicApiBase = (process.env["PUBLIC_API_BASE_URL"] ?? "https://app.opseron.com").replace(/\/+$/, "");
    const surveyUrl = `${publicApiBase}/portal/${ticket.tenantId}/tickets/${ticket.portalToken ?? ""}`;
    const payload = { ticketNumber: ticket.ticketNumber, ticketTitle: ticket.title, surveyUrl, publicApiBase };

    const resolvedUserId = ticket.customerEmail ? await resolveUserByEmail(ticket.tenantId, ticket.customerEmail) : null;

    if (resolvedUserId) {
      await fetch(`${notifUrl}/api/notifications/emit`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-tenant-id": ticket.tenantId, "x-user-id": "system" },
        body: JSON.stringify({
          userId: resolvedUserId,
          tenantId: ticket.tenantId,
          type: "ticket_csat_survey",
          title,
          body,
          entityType: "ticket",
          entityId: ticket.id,
          channel: "email",
          emailTo: ticket.customerEmail,
          emailSubject: title,
          payload,
        }),
      }).catch(() => {});
    } else if (ticket.customerEmail) {
      await fetch(`${notifUrl}/api/notifications/send-email`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-tenant-id": ticket.tenantId, "x-user-id": "system" },
        body: JSON.stringify({
          to: ticket.customerEmail,
          subject: title,
          templateId: "ticket_csat_survey",
          params: { ...payload, subject: title, title },
        }),
      }).catch(() => {});
    } else if (ticket.reportedById && isUuid(ticket.reportedById)) {
      await fetch(`${notifUrl}/api/notifications/emit`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-tenant-id": ticket.tenantId, "x-user-id": "system" },
        body: JSON.stringify({
          userId: ticket.reportedById,
          tenantId: ticket.tenantId,
          type: "ticket_csat_survey",
          title,
          body,
          entityType: "ticket",
          entityId: ticket.id,
        }),
      }).catch(() => {});
    } else {
      return; // no reachable channel — leave surveySentAt unset so a future resolve retries
    }

    await db.update(ticketsTable).set({ surveySentAt: new Date() }).where(eq(ticketsTable.id, ticket.id)).catch(() => {});
  } catch (err) {
    console.warn("[ticket-service] Failed to dispatch CSAT survey:", err);
  }
}

/** Fire-and-forget write to the CRM activity-log via sales-svc (P3.6.6 gap 6). */
function emitCrmActivity(
  tenantId: string,
  actorId: string,
  verb: string,
  entityId: string,
  diff?: Record<string, unknown> | null,
  context?: Record<string, unknown> | null,
): void {
  const base = (process.env["SALES_SERVICE_URL"] ?? "http://localhost:3003").replace(/\/+$/, "");
  fetch(`${base}/api/crm/activity-log`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-tenant-id": tenantId,
      "x-user-id": actorId || SYSTEM_USER_ID,
      // wave-2 (re-audit bug 3): sales-svc requirePermission("crm","write")
      // fails closed without role/module headers. Authenticate as a service so
      // the internal write is accepted instead of silently 403'd.
      ...internalAuthHeaders(),
    },
    body: JSON.stringify({
      entityType: "ticket",
      entityId,
      verb,
      diff: diff ?? null,
      context: context ?? null,
    }),
  }).catch(() => {});
}

/**
 * Snapshot + hard-delete ticket(s) in a single transaction so a mid-batch
 * failure rolls back every delete (no partial bulk deletions).
 * Returns the deleted ticket rows (for audit/notify callers).
 */
async function deleteTicketsInTransaction(
  req: Request,
  ids: string[],
  tenantId: string,
): Promise<Array<typeof ticketsTable.$inferSelect>> {
  const client = await pool.connect();
  const deletedRows: Array<typeof ticketsTable.$inferSelect> = [];
  try {
    await client.query("BEGIN");
    const txDb = drizzle(client, { schema });
    const cond = branchCond(req);
    for (const id of ids) {
      const existing = await txDb.query.ticketsTable.findFirst({
        where: and(eq(ticketsTable.id, id), eq(ticketsTable.tenantId, tenantId), cond),
      });
      if (!existing) continue;
      // Resource-level access check — tickets outside the caller's effective
      // branches are skipped (single-delete route pre-checks and returns 403).
      const resource = await checkResourceAccess({ tenantId, branchId: existing.branchId, resourceType: "ticket", resourceId: existing.id, headers: req.headers, accessLevel: "write" });
      if (!resource) continue;
      try {
        await recycleBin.softDelete({
          entityType: "ticket",
          entityId: existing.id,
          originalTable: "tickets",
          originalData: existing as unknown as Record<string, unknown>,
          tenantId,
          userId: uid(req) ?? "system",
        }, client);
      } catch (_snapErr) { console.warn("[ticket-service] Failed to snapshot ticket for recycle bin:", _snapErr); }
      await txDb.delete(ticketsTable).where(and(eq(ticketsTable.id, id), eq(ticketsTable.tenantId, tenantId), cond));
      deletedRows.push(existing);
    }
    await client.query("COMMIT");
    return deletedRows;
  } catch (err) {
    try { await client.query("ROLLBACK"); } catch { /* original error wins */ }
    throw err;
  } finally {
    client.release();
  }
}

const SLA_HOURS: Record<string, number> = { low: 72, medium: 24, high: 8, critical: 2 };

const portalCreateTicketSchema = z.object({
  title: z.string().min(1),
  description: z.string().min(1),
  priority: z.enum(["low", "medium", "high", "critical"]).optional(),
  customerEmail: z.string().min(1),
  name: z.string().optional(),
});

const slaPolicyBulkUpdateSchema = z.object({
  policies: z.array(z.object({
    id: z.string().min(1),
    lowResponseHours: z.number().int().optional(),
    mediumResponseHours: z.number().int().optional(),
    highResponseHours: z.number().int().optional(),
    criticalResponseHours: z.number().int().optional(),
    isActive: z.boolean().optional(),
  })),
});

const slaPolicyUpdateSchema = z.object({
  name: z.string().min(1).optional(),
  isActive: z.boolean().optional(),
  lowResponseHours: z.number().int().optional(),
  mediumResponseHours: z.number().int().optional(),
  highResponseHours: z.number().int().optional(),
  criticalResponseHours: z.number().int().optional(),
  lowResolutionHours: z.number().int().optional(),
  mediumResolutionHours: z.number().int().optional(),
  highResolutionHours: z.number().int().optional(),
  criticalResolutionHours: z.number().int().optional(),
});

const escalationRuleUpdateSchema = z.object({
  name: z.string().min(1).optional(),
  isActive: z.boolean().optional(),
  conditions: z.array(z.unknown()).optional(),
  actions: z.array(z.unknown()).optional(),
});

const ticketTemplateUpdateSchema = z.object({
  name: z.string().min(1).optional(),
  title: z.string().min(1).optional(),
  description: z.string().optional(),
  priority: z.enum(["low", "medium", "high", "critical"]).optional(),
  type: z.enum(["incident", "problem", "request", "question", "task"]).optional(),
  category: z.string().optional(),
  isActive: z.boolean().optional(),
});

const bulkActionSchema = z.object({
  action: z.enum(["assign", "change_status", "change_priority", "delete"]),
  ticketIds: z.array(z.string()).min(1),
  payload: z.record(z.unknown()).optional(),
});

const resolveWithArticleSchema = z.object({
  articleId: z.string().min(1),
});

const commentUpdateSchema = z.object({
  content: z.string().min(1),
});

const portalReplySchema = z.object({
  content: z.string().min(1),
  authorId: z.string().optional(),
});

const portalDeflectSchema = z.object({
  subject: z.string().optional(),
  description: z.string().optional(),
  category: z.string().optional(),
}).refine((d) => Boolean(d.subject || d.description), { message: "subject or description required" });

const cannedResponseUpdateSchema = z.object({
  name: z.string().min(1).optional(),
  shortcut: z.string().min(1).optional(),
  content: z.string().min(1).optional(),
  category: z.string().nullish(),
  isActive: z.boolean().optional(),
});

/* ── Activity feed event emitter (fire-and-forget) ── */
async function emitActivityEvent(
  tenantId: string,
  entityType: string,
  entityId: string,
  actorId: string,
  actorName: string,
  eventType: string,
  summary: string,
  payload?: Record<string, unknown>,
): Promise<void> {
  const collabUrl = process.env["COLLAB_SERVICE_URL"] ?? "http://localhost:3010";
  try {
    await fetch(`${collabUrl}/api/collab/feed`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-tenant-id": tenantId, "x-user-id": actorId },
      body: JSON.stringify({ entityType, entityId, actorId, actorName, eventType, summary, payload }),
    });
  } catch {
    // non-blocking
  }
}

/* ── Knowledge article suggestion (fire-and-forget) ── */
interface SuggestedArticle {
  id: string;
  title: string;
  summary?: string | null;
  category?: string | null;
  excerpt?: string | null;
}

async function fetchAndStoreSuggestedArticles(
  ticketId: string,
  tenantId: string,
  title: string
): Promise<void> {
  const knowledgeUrl = process.env["KNOWLEDGE_SERVICE_URL"] ?? "http://platform-svc:3009";
  try {
    const q = encodeURIComponent(title.slice(0, 200));
    const res = await fetch(`${knowledgeUrl}/api/knowledge/articles/search?q=${q}&limit=3`, {
      headers: { "x-tenant-id": tenantId },
    });
    if (!res.ok) return;
    const raw = await res.json() as unknown;
    const articles: SuggestedArticle[] = (Array.isArray(raw) ? raw : [])
      .slice(0, 3)
      .map((a: Record<string, unknown>) => ({
        id: String(a["id"] ?? ""),
        title: String(a["title"] ?? ""),
        summary: a["summary"] != null ? String(a["summary"]) : null,
        category: a["category"] != null ? String(a["category"]) : null,
        excerpt: a["subtitle"] != null ? String(a["subtitle"]) : (a["summary"] != null ? String(a["summary"]) : null),
      }))
      .filter((a: SuggestedArticle) => a.id);
    if (articles.length === 0) return;
    await db
      .update(ticketsTable)
      .set({ suggestedArticles: articles, updatedAt: new Date() })
      .where(eq(ticketsTable.id, ticketId));
  } catch (err) {
    console.warn("[ticket-service] Failed to fetch suggested articles:", err);
  }
}

/* ── SLA breaches (must be before /:id) ── */
async function emitSlaBreachNotification(ticket: { id: string; tenantId: string; assignedToId?: string | null; ticketNumber: string; title: string }) {
  const notifUrl = process.env["NOTIFICATION_SERVICE_URL"] ?? "http://people-svc:3010";
  try {
    await fetch(`${notifUrl}/api/notifications/emit`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-tenant-id": ticket.tenantId, "x-user-id": "system" },
      body: JSON.stringify({
        userId: ticket.assignedToId ?? ticket.tenantId,
        type: "sla_breach",
        title: "SLA Breach Alert",
        body: `Ticket ${ticket.ticketNumber} — "${ticket.title}" has breached its SLA deadline.`,
        entityType: "ticket",
        entityId: ticket.id,
      }),
    });
  } catch (err) {
    console.warn("[ticket-service] Failed to emit SLA breach notification:", err);
  }
}

async function emitSlaWarningNotification(ticket: { id: string; tenantId: string; assignedToId?: string | null; ticketNumber: string; title: string }) {
  const notifUrl = process.env["NOTIFICATION_SERVICE_URL"] ?? "http://people-svc:3010";
  try {
    await fetch(`${notifUrl}/api/notifications/emit`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-tenant-id": ticket.tenantId, "x-user-id": "system" },
      body: JSON.stringify({
        userId: ticket.assignedToId ?? ticket.tenantId,
        type: "sla_warning",
        title: "SLA Warning",
        body: `Ticket ${ticket.ticketNumber} — "${ticket.title}" SLA deadline is within 30 minutes.`,
        entityType: "ticket",
        entityId: ticket.id,
      }),
    });
  } catch (err) {
    console.warn("[ticket-service] Failed to emit SLA warning notification:", err);
  }
}

router.get("/sla-breaches", async (req: Request, res: Response) => {
  try {
    const now = new Date();
    const conditions = [eq(ticketsTable.tenantId, tid(req))];
    const bc = branchCond(req);
    if (bc) conditions.push(bc);
    const all = await db.query.ticketsTable.findMany({ where: and(...conditions), limit: 5000 });
    const breaches = all.filter(t => t.slaDeadline && new Date(t.slaDeadline) < now && !["resolved", "closed"].includes(t.status));
    const newBreaches = breaches.filter(t => !t.slaBreached);
    await Promise.all(newBreaches.map(t => db.update(ticketsTable).set({ slaBreached: true }).where(eq(ticketsTable.id, t.id))));
    await Promise.all(newBreaches.map(t => emitSlaBreachNotification(t)));
    await Promise.all(newBreaches.map(t =>
      emitWorkflowEvent(t.tenantId, "ticket_sla_breached", { ticketId: t.id, priority: t.priority }).catch(err =>
        console.warn("[ticket-service] Failed to emit ticket_sla_breached workflow event:", err)
      )
    ));
    await Promise.all(newBreaches.map(t =>
      emitAuditEvent(t.tenantId, null, "SLA_BREACH", "ticket", t.id, "ticket-service", "success", { ticketNumber: t.ticketNumber, priority: t.priority })
    ));
    res.json(breaches);
  } catch (_e) { const _msg = _e instanceof Error ? _e.message : String(_e); console.error("[ticket-service] ERROR:", _msg); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.get("/sla-warnings", async (req: Request, res: Response) => {
  try {
    const now = new Date();
    const thirtyMinFromNow = new Date(now.getTime() + 30 * 60 * 1000);
    const conditions = [eq(ticketsTable.tenantId, tid(req))];
    const bc = branchCond(req);
    if (bc) conditions.push(bc);
    const all = await db.query.ticketsTable.findMany({ where: and(...conditions), limit: 5000 });
    const warnings = all.filter(t =>
      t.slaDeadline &&
      !t.slaBreached &&
      !["resolved", "closed"].includes(t.status) &&
      new Date(t.slaDeadline) > now &&
      new Date(t.slaDeadline) <= thirtyMinFromNow
    );
    await Promise.all(warnings.map(t => emitSlaWarningNotification(t)));
    res.json(warnings);
  } catch (_e) { const _msg = _e instanceof Error ? _e.message : String(_e); console.error("[ticket-service] ERROR:", _msg); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.get("/", async (req: Request, res: Response) => {
  try {
    // Portal mode: filter by reportedById (account identifier)
    if (req.query["portalMode"] === "true") {
      const accountId = req.query["accountId"] as string;
      if (!accountId) { errorResponse(res, 400, "VALIDATION_ERROR", "accountId required for portal mode"); return; }
      const tickets = await db.query.ticketsTable.findMany({
        where: and(eq(ticketsTable.tenantId, tid(req)), eq(ticketsTable.reportedById, accountId)),
        orderBy: [desc(ticketsTable.createdAt)],
      });
      res.json(tickets);
      return;
    }
    const { status, priority, assignedToId, cursor, limit, accountId } = req.query as Record<string, string>;
    const limitNum = Math.min(parseInt(limit ?? "50", 10) || 50, 200);

    const { asc: ascOp, gt } = await import("drizzle-orm");
    const conditions = [eq(ticketsTable.tenantId, tid(req))] as Parameters<typeof and>;
    if (cursor) conditions.push(gt(ticketsTable.id, cursor));
    if (accountId) conditions.push(eq(ticketsTable.accountId, accountId));
    const bc = branchCond(req);
    if (bc) conditions.push(bc);

    const items = await db
      .select()
      .from(ticketsTable)
      .where(and(...conditions))
      .orderBy(ascOp(ticketsTable.id))
      .limit(limitNum);
    const filtered = items.filter(t =>
      (!status || t.status === status) &&
      (!priority || t.priority === priority) &&
      (!assignedToId || t.assignedToId === assignedToId),
    );
    const nextCursor = items.length === limitNum ? (items.at(-1)?.id ?? null) : null;
    res.json({ items: filtered, nextCursor });
  } catch (_e) { const _msg = _e instanceof Error ? _e.message : String(_e); console.error("[ticket-service] ERROR:", _msg); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.post("/", async (req: Request, res: Response) => {
  try {
    const ticketNumber = `TKT-${Date.now()}-${nanoid(4)}`;
    const tenantId = tid(req);
    const priority = (req.body as Record<string, string>)["priority"] ?? "medium";

    const body = req.body as Record<string, unknown>;
    if (body.subject && !body.title) {
      body.title = body.subject;
    }

    // Look up active SLA policy for tenant; fall back to hardcoded defaults
    const policy = await db.query.ticketSlaPoliciesTable.findFirst({
      where: and(
        eq(ticketSlaPoliciesTable.tenantId, tenantId),
        eq(ticketSlaPoliciesTable.isActive, true)
      ),
    });
    const slaHoursMap = policy ? {
      low: policy.lowResponseHours,
      medium: policy.mediumResponseHours,
      high: policy.highResponseHours,
      critical: policy.criticalResponseHours,
    } : SLA_HOURS;
    const slaHours = slaHoursMap[priority as keyof typeof slaHoursMap] ?? 24;
    const slaDeadline = new Date(Date.now() + slaHours * 3_600_000);

    const reporterId = uid(req);
    if (!reporterId) { errorResponse(res, 400, "VALIDATION_ERROR", "Missing x-user-id"); return; }

    const parsed = insertTicketSchema.safeParse({ ...req.body, ticketNumber, slaDeadline });
    if (!parsed.success) { errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten()); return; }
    // P3.6.6 gap 6: validate assignedToId is a UUID AND belongs to this tenant
    if (parsed.data.assignedToId && !isUuid(parsed.data.assignedToId)) { errorResponse(res, 422, "VALIDATION_ERROR", "assignedToId must be a valid UUID"); return; }
    if (parsed.data.assignedToId && !(await assigneeInTenant(tenantId, parsed.data.assignedToId))) { errorResponse(res, 422, "VALIDATION_ERROR", "assignedToId does not belong to this tenant"); return; }
    const branchId = req.headers["x-branch-id"] as string | undefined;
    const [ticket] = await db.insert(ticketsTable).values({ ...parsed.data, tenantId, reportedById: reporterId, branchId: branchId ?? null }).returning();

    // Emit workflow event (fire-and-forget)
    emitWorkflowEvent(tenantId, "ticket_created", { ticketId: ticket!.id, priority }).catch(err =>
      console.warn("[ticket-service] Failed to emit ticket_created workflow event:", err)
    );
    publishPlatformEvent(tenantId, "ticket_created", "ticket", ticket!.id, { priority }, "ticket-service").catch(() => {});
    void emitAuditEvent(tenantId, uid(req), "CREATE", "ticket", ticket!.id, "ticket-service", "success", { ticketNumber: ticket!.ticketNumber, priority: ticket!.priority, title: ticket!.title });
    void emitActivityEvent(tenantId, "ticket", ticket!.id, uid(req), uid(req), "ticket_created", `Ticket ${ticket!.ticketNumber} created`, { title: ticket!.title, priority: ticket!.priority });
    void appendTicketRevision(db, {
      tenantId,
      ticketId: ticket!.id,
      changedBy: uid(req) || SYSTEM_USER_ID,
      status: ticket!.status,
      priority: ticket!.priority,
      assigneeId: ticket!.assignedToId,
      reason: "created",
    }).catch((_e) => {});
    emitCrmActivity(tenantId, uid(req), "ticket_created", ticket!.id, { ticketNumber: ticket!.ticketNumber, priority: ticket!.priority }, { title: ticket!.title });

    // Fire-and-forget: fetch knowledge article suggestions and store top 3
    void fetchAndStoreSuggestedArticles(ticket!.id, tenantId, ticket!.title);

    // Notify assignee if set
    if (ticket && ticket.assignedToId && ticket.assignedToId !== uid(req)) {
      const notifUrl = process.env["NOTIFICATION_SERVICE_URL"] ?? "http://people-svc:3010";
      fetch(`${notifUrl}/api/notifications/emit`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-tenant-id": tenantId, "x-user-id": "system" },
        body: JSON.stringify({
          userId: ticket.assignedToId,
          tenantId,
          type: "ticket_created",
          title: `Ticket assigned: ${ticket.ticketNumber}`,
          body: ticket.title,
          entityType: "ticket",
          entityId: ticket.id,
        }),
      }).catch(() => {});
    }

    res.status(201).json(ticket);
  } catch (_e) { console.error("[ticket-service] POST / error:", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* ── Customer Portal — public endpoints (no auth headers required) ── */

// POST /portal/deflect — suggest knowledge base articles before ticket submission.
// MUST be registered BEFORE /portal/:tenantSlug (Express matches :tenantSlug="deflect" otherwise).
router.post("/portal/deflect", async (req: Request, res: Response) => {
  const tenantId = tid(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }

  const parsed = portalDeflectSchema.safeParse(req.body);
  if (!parsed.success) { errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten()); return; }
  const { subject, description, category } = parsed.data;

  const COPILOT_URL = process.env["COPILOT_SERVICE_URL"] ?? "http://platform-svc:3009";
  const KNOWLEDGE_URL = process.env["KNOWLEDGE_SERVICE_URL"] ?? "http://platform-svc:3009";

  // Fetch related knowledge articles
  let knowledgeArticles: unknown[] = [];
  try {
    const q = encodeURIComponent(`${subject ?? ""} ${description ?? ""}`.trim().slice(0, 200));
    const kRes = await fetch(`${KNOWLEDGE_URL}/api/knowledge/articles/public?q=${q}&limit=5`, {
      headers: { "x-tenant-id": tenantId },
    });
    if (kRes.ok) {
      const data = await kRes.json() as { articles?: unknown[] } | unknown[];
      knowledgeArticles = Array.isArray(data) ? data : (data as { articles?: unknown[] }).articles ?? [];
    }
  } catch { /* non-blocking */ }

  const prompt = `Ticket draft:
Subject: ${subject ?? ""}
Description: ${description ?? ""}
Category: ${category ?? "general"}

Available knowledge articles:
${JSON.stringify(knowledgeArticles, null, 2)}

Use the ticket_deflection skill to suggest relevant articles.`;

  try {
    const aiRes = await fetch(`${COPILOT_URL}/api/copilot/chat`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-tenant-id": tenantId,
        "x-user-id": "system",
      },
      body: JSON.stringify({
        messages: [{ role: "user", content: prompt }],
        sessionId: `ticket-deflect-${tenantId}-${Date.now()}`,
        skillType: "ticket_deflection",
      }),
    });

    if (!aiRes.ok) throw new Error(`Copilot returned ${aiRes.status}`);

    const rawText = await aiRes.text();
    const lines = rawText.split("\n").filter((l: string) => l.startsWith("data: "));
    let fullText = "";
    for (const line of lines) {
      try {
        const data = JSON.parse(line.slice(6)) as { content?: string; done?: boolean };
        if (data.content) fullText += data.content;
      } catch { /* skip */ }
    }
    const cleaned = fullText.replace(/^```(?:json)?\n?/, "").replace(/\n?```$/, "").trim();
    const result = JSON.parse(cleaned) as {
      deflectionPossible?: boolean;
      confidence?: string;
      suggestedArticles?: unknown[];
      deflectionMessage?: string;
    };
    res.json(result);
  } catch {
    // Fallback: return articles without AI scoring
    res.json({
      deflectionPossible: knowledgeArticles.length > 0,
      confidence: "low",
      suggestedArticles: knowledgeArticles,
      deflectionMessage: knowledgeArticles.length > 0
        ? "We found some articles that might help. Please review them before submitting your ticket."
        : null,
    });
  }
});

// POST /portal/:tenantSlug — submit a ticket from the customer portal
router.post("/portal/:tenantSlug", async (req: Request, res: Response) => {
  try {
    const parsed = portalCreateTicketSchema.safeParse(req.body);
    if (!parsed.success) { errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten()); return; }
    const { title, description, priority, customerEmail, name } = parsed.data;
    const tenantSlug = p(req, "tenantSlug");
    const tenantId = req.headers["x-tenant-id"] as string || tenantSlug;
    const portalToken = nanoid(32);
    const ticketNumber = `TKT-${Date.now()}-${nanoid(4)}`;
    const slaHours = SLA_HOURS[priority ?? "medium"] ?? 24;
    const slaDeadline = new Date(Date.now() + slaHours * 3_600_000);

    const [ticket] = await db.insert(ticketsTable).values({
      tenantId,
      reportedById: tenantId,
      ticketNumber,
      title,
      description,
      priority: priority ?? "medium",
      source: "portal",
      portalToken,
      customerEmail,
      slaDeadline,
    }).returning();

    const notifUrl = process.env["NOTIFICATION_SERVICE_URL"] ?? "http://people-svc:3010";
    fetch(`${notifUrl}/api/notifications/emit`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-tenant-id": tenantId, "x-user-id": "system" },
      body: JSON.stringify({
        userId: customerEmail,
        type: "portal_ticket_created",
        title: `Your ticket has been received: ${ticketNumber}`,
        body: `Hi ${name ?? "there"}, we received your request. Track it at /portal/${tenantSlug}/tickets/${portalToken}`,
        entityType: "ticket",
        entityId: ticket!.id,
      }),
    }).catch(() => {});

    res.status(201).json({ ticketId: ticket!.id, ticketNumber: ticket!.ticketNumber, portalToken });
  } catch (_e) { console.error("[ticket-service] POST /portal error:", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

// GET /portal/:tenantSlug/:token — customer checks their ticket status
router.get("/portal/:tenantSlug/:token", async (req: Request, res: Response) => {
  try {
    const { token } = req.params as { tenantSlug: string; token: string };
    const ticket = await db.query.ticketsTable.findFirst({
      where: eq(ticketsTable.portalToken, token),
    });
    if (!ticket) { errorResponse(res, 404, "NOT_FOUND", "Ticket not found"); return; }
    const comments = await db.query.ticketCommentsTable.findMany({
      where: and(eq(ticketCommentsTable.ticketId, ticket.id), eq(ticketCommentsTable.isInternal, false)),
      orderBy: [desc(ticketCommentsTable.createdAt)],
    });
    res.json({ ...ticket, comments });
  } catch (_e) { const _msg = _e instanceof Error ? _e.message : String(_e); console.error("[ticket-service] ERROR:", _msg); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* ── SLA Policies (on tickets router for unified access) ── */
router.delete("/sla-policies/:id", async (req: Request, res: Response) => {
  try {
    const existing = await db.query.ticketSlaPoliciesTable.findFirst({
      where: and(eq(ticketSlaPoliciesTable.id, p(req, "id")), eq(ticketSlaPoliciesTable.tenantId, tid(req))),
    });
    if (!existing) { errorResponse(res, 404, "NOT_FOUND", "SLA policy not found"); return; }
    await db.delete(ticketSlaPoliciesTable).where(and(eq(ticketSlaPoliciesTable.id, p(req, "id")), eq(ticketSlaPoliciesTable.tenantId, tid(req))));
    void emitAuditEvent(tid(req), uid(req), "DELETE", "sla_policy", existing.id, "ticket-service", "success", { name: existing.name });
    res.status(204).send();
  } catch (_e) { const _msg = _e instanceof Error ? _e.message : String(_e); console.error("[ticket-service] ERROR:", _msg); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.get("/sla-policies", async (req: Request, res: Response) => {
  try {
    const policies = await db.query.ticketSlaPoliciesTable.findMany({
      where: eq(ticketSlaPoliciesTable.tenantId, tid(req)),
      orderBy: [ticketSlaPoliciesTable.name],
    });
    res.json(policies);
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

// PUT /sla-policies — bulk update SLA policies (called by SlaConfiguration.tsx)
router.put("/sla-policies", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    const parsed = slaPolicyBulkUpdateSchema.safeParse(req.body);
    if (!parsed.success) { errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten()); return; }
    const { policies } = parsed.data;
    const updated: unknown[] = [];
    for (const policy of policies) {
      const [existing] = await db.select().from(ticketSlaPoliciesTable)
        .where(and(eq(ticketSlaPoliciesTable.id, policy.id), eq(ticketSlaPoliciesTable.tenantId, tenantId)));
      if (!existing) continue;
      const [row] = await db.update(ticketSlaPoliciesTable)
        .set({
          lowResponseHours: policy.lowResponseHours ?? existing.lowResponseHours,
          mediumResponseHours: policy.mediumResponseHours ?? existing.mediumResponseHours,
          highResponseHours: policy.highResponseHours ?? existing.highResponseHours,
          criticalResponseHours: policy.criticalResponseHours ?? existing.criticalResponseHours,
          isActive: policy.isActive ?? existing.isActive,
        })
        .where(eq(ticketSlaPoliciesTable.id, policy.id))
        .returning();
      if (row) updated.push(row);
    }
    res.json({ policies: updated });
  } catch (_e) { const _msg = _e instanceof Error ? _e.message : String(_e); console.error("[ticket-service] PUT /sla-policies error:", _msg); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.patch("/sla-policies/:id", async (req: Request, res: Response) => {
  try {
    const existing = await db.query.ticketSlaPoliciesTable.findFirst({
      where: and(eq(ticketSlaPoliciesTable.id, p(req, "id")), eq(ticketSlaPoliciesTable.tenantId, tid(req))),
    });
    if (!existing) { errorResponse(res, 404, "NOT_FOUND", "SLA policy not found"); return; }
    const parsed = slaPolicyUpdateSchema.safeParse(req.body);
    if (!parsed.success) { errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten()); return; }
    const { name, isActive, lowResponseHours, mediumResponseHours, highResponseHours, criticalResponseHours, lowResolutionHours, mediumResolutionHours, highResolutionHours, criticalResolutionHours } = parsed.data;
    const [updated] = await db.update(ticketSlaPoliciesTable)
      .set({ ...(name !== undefined && { name }), ...(isActive !== undefined && { isActive }), ...(lowResponseHours !== undefined && { lowResponseHours }), ...(mediumResponseHours !== undefined && { mediumResponseHours }), ...(highResponseHours !== undefined && { highResponseHours }), ...(criticalResponseHours !== undefined && { criticalResponseHours }), ...(lowResolutionHours !== undefined && { lowResolutionHours }), ...(mediumResolutionHours !== undefined && { mediumResolutionHours }), ...(highResolutionHours !== undefined && { highResolutionHours }), ...(criticalResolutionHours !== undefined && { criticalResolutionHours }), updatedAt: new Date() })
      .where(and(eq(ticketSlaPoliciesTable.id, p(req, "id")), eq(ticketSlaPoliciesTable.tenantId, tid(req))))
      .returning();
    if (!updated) { errorResponse(res, 404, "NOT_FOUND", "SLA policy not found"); return; }
    res.json(updated);
  } catch (_e) { const _msg = _e instanceof Error ? _e.message : String(_e); console.error("[ticket-service] ERROR:", _msg); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* ── Escalation Rules ── */
router.get("/escalation-rules", async (req: Request, res: Response) => {
  try {
    const rules = await db.query.ticketEscalationRulesTable.findMany({
      where: eq(ticketEscalationRulesTable.tenantId, tid(req)),
      orderBy: [desc(ticketEscalationRulesTable.createdAt)],
    });
    res.json(rules);
  } catch (_e) { const _msg = _e instanceof Error ? _e.message : String(_e); console.error("[ticket-service] ERROR:", _msg); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.post("/escalation-rules", async (req: Request, res: Response) => {
  try {
    const parsed = insertEscalationRuleSchema.safeParse(req.body);
    if (!parsed.success) { errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten()); return; }
    const [rule] = await db.insert(ticketEscalationRulesTable).values({ ...parsed.data, tenantId: tid(req) }).returning();
    res.status(201).json(rule);
  } catch (_e) { const _msg = _e instanceof Error ? _e.message : String(_e); console.error("[ticket-service] ERROR:", _msg); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.patch("/escalation-rules/:ruleId", async (req: Request, res: Response) => {
  try {
    const parsed = escalationRuleUpdateSchema.safeParse(req.body);
    if (!parsed.success) { errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten()); return; }
    const { name, isActive, conditions, actions } = parsed.data;
    const [updated] = await db.update(ticketEscalationRulesTable)
      .set({ ...(name !== undefined && { name }), ...(isActive !== undefined && { isActive }), ...(conditions !== undefined && { conditions }), ...(actions !== undefined && { actions }), updatedAt: new Date() })
      .where(and(eq(ticketEscalationRulesTable.id, p(req, "ruleId")), eq(ticketEscalationRulesTable.tenantId, tid(req))))
      .returning();
    if (!updated) { errorResponse(res, 404, "NOT_FOUND", "Rule not found"); return; }
    res.json(updated);
  } catch (_e) { const _msg = _e instanceof Error ? _e.message : String(_e); console.error("[ticket-service] ERROR:", _msg); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.delete("/escalation-rules/:ruleId", async (req: Request, res: Response) => {
  try {
    const existing = await db.query.ticketEscalationRulesTable.findFirst({
      where: and(eq(ticketEscalationRulesTable.id, p(req, "ruleId")), eq(ticketEscalationRulesTable.tenantId, tid(req))),
    });
    if (!existing) { errorResponse(res, 404, "NOT_FOUND", "Escalation rule not found"); return; }
    await db.delete(ticketEscalationRulesTable).where(and(eq(ticketEscalationRulesTable.id, p(req, "ruleId")), eq(ticketEscalationRulesTable.tenantId, tid(req))));
    void emitAuditEvent(tid(req), uid(req), "DELETE", "escalation_rule", existing.id, "ticket-service", "success", { name: existing.name });
    res.status(204).send();
  } catch (_e) { const _msg = _e instanceof Error ? _e.message : String(_e); console.error("[ticket-service] ERROR:", _msg); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* ── Ticket Templates ── */
router.get("/templates", async (req: Request, res: Response) => {
  try {
    const templates = await db.query.ticketTemplatesTable.findMany({
      where: eq(ticketTemplatesTable.tenantId, tid(req)),
      orderBy: [desc(ticketTemplatesTable.createdAt)],
    });
    res.json(templates);
  } catch (_e) { console.error("[ticket-service] GET /templates error:", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.post("/templates", async (req: Request, res: Response) => {
  try {
    const parsed = insertTicketTemplateSchema.safeParse(req.body);
    if (!parsed.success) { errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten()); return; }
    const [template] = await db.insert(ticketTemplatesTable).values({ ...parsed.data, tenantId: tid(req) }).returning();
    res.status(201).json(template);
  } catch (_e) { const _msg = _e instanceof Error ? _e.message : String(_e); console.error("[ticket-service] ERROR:", _msg); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.patch("/templates/:templateId", async (req: Request, res: Response) => {
  try {
    const parsed = ticketTemplateUpdateSchema.safeParse(req.body);
    if (!parsed.success) { errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten()); return; }
    const { name, title, description, priority, type, category, isActive } = parsed.data;
    const [updated] = await db.update(ticketTemplatesTable)
      .set({ ...(name !== undefined && { name }), ...(title !== undefined && { title }), ...(description !== undefined && { description }), ...(priority !== undefined && { priority }), ...(type !== undefined && { type }), ...(category !== undefined && { category }), ...(isActive !== undefined && { isActive }), updatedAt: new Date() })
      .where(and(eq(ticketTemplatesTable.id, p(req, "templateId")), eq(ticketTemplatesTable.tenantId, tid(req))))
      .returning();
    if (!updated) { errorResponse(res, 404, "NOT_FOUND", "Template not found"); return; }
    res.json(updated);
  } catch (_e) { const _msg = _e instanceof Error ? _e.message : String(_e); console.error("[ticket-service] ERROR:", _msg); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.delete("/templates/:templateId", async (req: Request, res: Response) => {
  try {
    const existing = await db.query.ticketTemplatesTable.findFirst({
      where: and(eq(ticketTemplatesTable.id, p(req, "templateId")), eq(ticketTemplatesTable.tenantId, tid(req))),
    });
    if (!existing) { errorResponse(res, 404, "NOT_FOUND", "Template not found"); return; }
    await db.delete(ticketTemplatesTable).where(and(eq(ticketTemplatesTable.id, p(req, "templateId")), eq(ticketTemplatesTable.tenantId, tid(req))));
    void emitAuditEvent(tid(req), uid(req), "DELETE", "ticket_template", existing.id, "ticket-service", "success", { name: existing.name });
    res.status(204).send();
  } catch (_e) { const _msg = _e instanceof Error ? _e.message : String(_e); console.error("[ticket-service] ERROR:", _msg); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* ── Portal Config (persisted) ── */
const DEFAULT_PORTAL_CONFIG = {
  title: "Support Portal",
  subtitle: "How can we help you today?",
  logoUrl: null,
  primaryColor: "#3b82f6",
  accentColor: "#1e40af",
  customFields: [] as unknown[],
};

router.get("/portal-config", async (req: Request, res: Response) => {
  try {
    const row = await db.query.ticketPortalConfigsTable.findFirst({
      where: eq(ticketPortalConfigsTable.tenantId, tid(req)),
    });
    res.json(row ?? { ...DEFAULT_PORTAL_CONFIG, tenantId: tid(req) });
  } catch (_e) { console.error("[ticket-service] GET /portal-config error:", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

async function upsertPortalConfig(req: Request, res: Response) {
  try {
    const parsed = updatePortalConfigSchema.safeParse(req.body);
    if (!parsed.success) { errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten()); return; }
    const tenantId = tid(req);
    const [row] = await db
      .insert(ticketPortalConfigsTable)
      .values({ tenantId, ...parsed.data, updatedAt: new Date() })
      .onConflictDoUpdate({
        target: ticketPortalConfigsTable.tenantId,
        set: { ...parsed.data, updatedAt: new Date() },
      })
      .returning();
    res.json(row);
  } catch (_e) { console.error("[ticket-service] PUT /portal-config error:", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
}
router.put("/portal-config", upsertPortalConfig);
router.patch("/portal-config", upsertPortalConfig);

router.get("/portal-config/comments", async (req: Request, res: Response) => {
  try {
    // Return public (non-internal) comments associated with portal-submitted tickets
    const portalTickets = await db.query.ticketsTable.findMany({
      where: and(eq(ticketsTable.tenantId, tid(req)), eq(ticketsTable.source, "portal"), branchCond(req)),
      columns: { id: true },
    });
    if (portalTickets.length === 0) { res.json([]); return; }
    const ticketIds = portalTickets.map(t => t.id);
    const comments = await db.query.ticketCommentsTable.findMany({
      where: and(
        eq(ticketCommentsTable.tenantId, tid(req)),
        eq(ticketCommentsTable.isInternal, false),
      ),
      orderBy: [desc(ticketCommentsTable.createdAt)],
    });
    res.json(comments.filter(c => ticketIds.includes(c.ticketId)));
  } catch (_e) { console.error("[ticket-service] GET /portal-config/comments error:", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* ── Bulk Actions ── */
router.post("/bulk", async (req: Request, res: Response) => {
  try {
    const parsed = bulkActionSchema.safeParse(req.body);
    if (!parsed.success) { errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten()); return; }
    const { action, ticketIds, payload } = parsed.data;
    const tenantId = tid(req);

    // P3.6.6 gap 6: validate assignee before applying bulk assignment
    const bulkAssignee = payload?.["assignedToId"] as string | undefined;
    if (action === "assign" && bulkAssignee) {
      if (!isUuid(bulkAssignee)) { errorResponse(res, 422, "VALIDATION_ERROR", "assignedToId must be a valid UUID"); return; }
      if (!(await assigneeInTenant(tenantId, bulkAssignee))) { errorResponse(res, 422, "VALIDATION_ERROR", "assignedToId does not belong to this tenant"); return; }
    }

    // For large batches (>100), emit the workflow event for observability, but execute
    // the operation synchronously — no async consumer exists for ticket_bulk_action.
    if (ticketIds.length > 100) {
      emitWorkflowEvent(tenantId, "ticket_bulk_action", { action, ticketIds, payload }).catch(() => {});
    }

    let updatedCount = 0;
    if (action === "delete") {
      // Snapshot + hard delete atomically in one transaction (mirrors DELETE /:id).
      updatedCount = (await deleteTicketsInTransaction(req, ticketIds, tenantId)).length;
    } else {
      const updates: Record<string, unknown> = { updatedAt: new Date() };
      if (action === "assign" && payload?.["assignedToId"]) updates["assignedToId"] = payload["assignedToId"];
      if (action === "change_status" && payload?.["status"]) updates["status"] = payload["status"];
      if (action === "change_priority" && payload?.["priority"]) updates["priority"] = payload["priority"];
      // Apply + append an immutable revision per ticket, atomically (P3.6.6 gap 7)
      for (const id of ticketIds) {
        const client = await pool.connect();
        try {
          await client.query("BEGIN");
          const txDb = drizzle(client, { schema });
          const [row] = await txDb.update(ticketsTable).set(updates as Record<string, unknown>).where(and(eq(ticketsTable.id, id), eq(ticketsTable.tenantId, tenantId), branchCond(req))).returning();
          if (row) {
            await appendTicketRevision(txDb, {
              tenantId,
              ticketId: row.id,
              changedBy: uid(req) || SYSTEM_USER_ID,
              status: row.status,
              priority: row.priority,
              assigneeId: row.assignedToId,
              reason: action,
            });
          }
          await client.query("COMMIT");
          if (row) {
            updatedCount++;
            // wave-2 (re-audit bug 6): bulk actions never wrote CRM activity.
            // Emit per ticket (best-effort) so the ticket→CRM log is consistent
            // for assignments/status/priority changes done in bulk.
            emitCrmActivity(
              tenantId,
              uid(req),
              `ticket_bulk_${action}`,
              row.id,
              { action, ...(bulkAssignee ? { assignedToId: bulkAssignee } : {}) },
              { payload: payload ?? null },
            );
          }
        } catch (err) {
          try { await client.query("ROLLBACK"); } catch { /* original error wins */ }
          throw err;
        } finally {
          client.release();
        }
      }
    }
    res.json({ success: true, updatedCount });
  } catch (_e) { console.error("[ticket-service] POST /bulk error:", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});


/* ── Resolve with knowledge article ── */
router.patch("/:id/resolve-with-article", async (req: Request, res: Response) => {
  try {
    const parsed = resolveWithArticleSchema.safeParse(req.body);
    if (!parsed.success) { errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten()); return; }
    const { articleId } = parsed.data;

    const ticket = await db.query.ticketsTable.findFirst({
      where: and(eq(ticketsTable.id, p(req, "id")), eq(ticketsTable.tenantId, tid(req)), branchCond(req)),
    });
    if (!ticket) { errorResponse(res, 404, "NOT_FOUND", "Ticket not found"); return; }

    const client = await pool.connect();
    let updated: typeof ticketsTable.$inferSelect | undefined;
    try {
      await client.query("BEGIN");
      const txDb = drizzle(client, { schema });
      const [updatedRow] = await txDb
        .update(ticketsTable)
        .set({
          status: "resolved",
          resolvedByArticleId: articleId,
          resolvedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(and(eq(ticketsTable.id, p(req, "id")), eq(ticketsTable.tenantId, tid(req)), branchCond(req)))
        .returning();
      if (!updatedRow) {
        await client.query("ROLLBACK");
      } else {
        await appendTicketRevision(txDb, {
          tenantId: tid(req),
          ticketId: updatedRow.id,
          changedBy: uid(req) || SYSTEM_USER_ID,
          status: "resolved",
          priority: updatedRow.priority,
          assigneeId: updatedRow.assignedToId,
          reason: "resolved via knowledge article",
        });
        await client.query("COMMIT");
        updated = updatedRow;
      }
    } catch (err) {
      try { await client.query("ROLLBACK"); } catch { /* original error wins */ }
      throw err;
    } finally {
      client.release();
    }
    if (!updated) { errorResponse(res, 404, "NOT_FOUND", "Ticket not found"); return; }

    // Emit workflow event (fire-and-forget)
    emitWorkflowEvent(tid(req), "ticket_resolved_by_article", {
      ticketId: p(req, "id"),
      articleId,
    }).catch(err => console.warn("[ticket-service] Failed to emit ticket_resolved_by_article:", err));

    dispatchSatisfactionSurvey(updated).catch(() => {});
    emitCrmActivity(tid(req), uid(req), "ticket_resolved", updated.id, { from: ticket.status, to: "resolved" }, { articleId });

    res.json(updated);
  } catch (_e) {
    const _msg = _e instanceof Error ? _e.message : String(_e);
    console.error("[ticket-service] PATCH /:id/resolve-with-article error:", _msg);
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

/* ── Canned Responses (must be before /:id) ── */
router.get("/canned-responses", async (req: Request, res: Response) => {
  try {
    const rows = await db.query.ticketCannedResponsesTable.findMany({
      where: eq(ticketCannedResponsesTable.tenantId, tid(req)),
      orderBy: [desc(ticketCannedResponsesTable.createdAt)],
    });
    res.json(rows);
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.post("/canned-responses", async (req: Request, res: Response) => {
  try {
    const parsed = insertCannedResponseSchema.safeParse(req.body);
    if (!parsed.success) { errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten()); return; }
    const [row] = await db.insert(ticketCannedResponsesTable).values({ ...parsed.data, tenantId: tid(req) }).returning();
    res.status(201).json(row);
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.patch("/canned-responses/:crId", async (req: Request, res: Response) => {
  try {
    const { crId } = req.params as { crId: string };
    const parsed = cannedResponseUpdateSchema.safeParse(req.body);
    if (!parsed.success) { errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten()); return; }
    const [row] = await db.update(ticketCannedResponsesTable).set({ ...parsed.data, updatedAt: new Date() }).where(and(eq(ticketCannedResponsesTable.id, crId), eq(ticketCannedResponsesTable.tenantId, tid(req)))).returning();
    if (!row) { errorResponse(res, 404, "NOT_FOUND", "Canned response not found"); return; }
    res.json(row);
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.delete("/canned-responses/:crId", async (req: Request, res: Response) => {
  try {
    const { crId } = req.params as { crId: string };
    await db.delete(ticketCannedResponsesTable).where(and(eq(ticketCannedResponsesTable.id, crId), eq(ticketCannedResponsesTable.tenantId, tid(req))));
    res.status(204).send();
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* ── Ticket Export (must be before /:id) ── */
router.get("/export", requirePermission("tickets", "read"), async (req: Request, res: Response) => {
  try {
    const branchId = req.headers["x-branch-id"];
    const branchIdStr = !branchId || Array.isArray(branchId) ? null : branchId;
    const conditions = [eq(ticketsTable.tenantId, tid(req))];
    if (branchIdStr) {
      const branchCond = or(eq(ticketsTable.branchId, branchIdStr), isNull(ticketsTable.branchId));
      if (branchCond) conditions.push(branchCond);
    }

    const tickets = await db.query.ticketsTable.findMany({
      where: and(...conditions),
      orderBy: [desc(ticketsTable.createdAt)],
    });

    const columns = [
      "id", "title", "status", "priority",
      "assignedToId", "customerEmail", "createdAt", "updatedAt", "branchId",
    ];

    const escape = (val: unknown): string => {
      if (val === null || val === undefined) return "";
      const str = String(val);
      if (str.includes(",") || str.includes('"') || str.includes("\n")) {
        return `"${str.replace(/"/g, '""')}"`;
      }
      return str;
    };

    const rows = tickets.map(t => [
      t.id, t.title, t.status, t.priority,
      t.assignedToId ?? "", t.customerEmail ?? "",
      t.createdAt ? new Date(t.createdAt).toISOString() : "",
      t.updatedAt ? new Date(t.updatedAt).toISOString() : "",
      t.branchId ?? "",
    ].map(escape).join(","));

    const csv = [columns.join(","), ...rows].join("\n");

    void emitAuditEvent(tid(req), uid(req), "EXPORT", "ticket", null, "ticket-service", "success", { count: tickets.length, format: "csv" });

    res.setHeader("Content-Type", "text/csv");
    res.setHeader("Content-Disposition", `attachment; filename="tickets-export-${Date.now()}.csv"`);
    res.send(csv);
  } catch (_e) { const _msg = _e instanceof Error ? _e.message : String(_e); console.error("[ticket-service] ERROR:", _msg); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* ── Project/Ticket by ID (must be LAST to avoid catching named routes) ── */
router.get("/:id", async (req: Request, res: Response) => {
  try {
    const ticket = await db.query.ticketsTable.findFirst({ where: and(eq(ticketsTable.id, p(req, "id")), eq(ticketsTable.tenantId, tid(req)), branchCond(req)) });
    if (!ticket) { errorResponse(res, 404, "NOT_FOUND", "Ticket not found"); return; }
    const resource = await checkResourceAccess({ tenantId: tid(req), branchId: ticket.branchId, resourceType: "ticket", resourceId: ticket.id, headers: req.headers, accessLevel: "read" });
    if (!resource) { errorResponse(res, 403, "FORBIDDEN", "Forbidden"); return; }
    const comments = await db.query.ticketCommentsTable.findMany({ where: eq(ticketCommentsTable.ticketId, ticket.id), orderBy: [desc(ticketCommentsTable.createdAt)] });
    // Auto-check SLA breach
    if (!ticket.slaBreached && ticket.slaDeadline && new Date() > ticket.slaDeadline && !["resolved", "closed"].includes(ticket.status)) {
      await db.update(ticketsTable).set({ slaBreached: true }).where(eq(ticketsTable.id, ticket.id));
      ticket.slaBreached = true;
    }
    res.json({ ...ticket, comments });
  } catch (_e) { const _msg = _e instanceof Error ? _e.message : String(_e); console.error("[ticket-service] ERROR:", _msg); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

async function updateTicket(req: Request, res: Response) {
  try {
    const parsed = updateTicketSchema.safeParse(req.body);
    if (!parsed.success) { errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten()); return; }
    const updates: Record<string, unknown> = { ...parsed.data, updatedAt: new Date() };
    if (parsed.data.status === "resolved") updates["resolvedAt"] = new Date();
    if (parsed.data.status === "closed") { updates["closedAt"] = new Date(); updates["resolvedAt"] = new Date(); }
    // P3.6.6 gap 6: reject UUID-shaped but cross-tenant assignees
    if (parsed.data.assignedToId && !(await assigneeInTenant(tid(req), parsed.data.assignedToId))) { errorResponse(res, 422, "VALIDATION_ERROR", "assignedToId does not belong to this tenant"); return; }
    const existing = await db.query.ticketsTable.findFirst({ where: and(eq(ticketsTable.id, p(req, "id")), eq(ticketsTable.tenantId, tid(req)), branchCond(req)) });
    if (!existing) { errorResponse(res, 404, "NOT_FOUND", "Ticket not found"); return; }
    const resource = await checkResourceAccess({ tenantId: tid(req), branchId: existing.branchId, resourceType: "ticket", resourceId: existing.id, headers: req.headers, accessLevel: "write" });
    if (!resource) { errorResponse(res, 403, "FORBIDDEN", "Forbidden"); return; }

    // Optimistic lock check
    const submittedUpdatedAt = (req.body as Record<string, unknown>)["updatedAt"] as string | undefined;
    if (submittedUpdatedAt) {
      const lockResult = checkOptimisticLock(existing as unknown as Record<string, unknown>, submittedUpdatedAt);
      if (lockResult.isConflict) {
        res.status(409).json(buildConflictResponse(lockResult, parsed.data as Record<string, unknown>));
        return;
      }
    }

    // Apply the change + append an immutable revision atomically (P3.6.6 gap 7)
    const client = await pool.connect();
    let updated: typeof ticketsTable.$inferSelect | undefined;
    try {
      await client.query("BEGIN");
      const txDb = drizzle(client, { schema });
      const [updatedRow] = await txDb.update(ticketsTable).set(updates as Record<string, unknown>).where(and(eq(ticketsTable.id, p(req, "id")), eq(ticketsTable.tenantId, tid(req)), branchCond(req))).returning();
      if (!updatedRow) {
        await client.query("ROLLBACK");
      } else {
        const changedStatus = parsed.data.status && parsed.data.status !== existing.status;
        const changedPriority = parsed.data.priority && parsed.data.priority !== existing.priority;
        const changedAssignee = parsed.data.assignedToId !== undefined && parsed.data.assignedToId !== existing.assignedToId;
        if (changedStatus || changedPriority || changedAssignee) {
          await appendTicketRevision(txDb, {
            tenantId: tid(req),
            ticketId: updatedRow.id,
            changedBy: uid(req) || SYSTEM_USER_ID,
            status: updatedRow.status,
            priority: updatedRow.priority,
            assigneeId: updatedRow.assignedToId,
            reason: (parsed.data.reason as string | undefined) ?? "updated",
          });
        }
        await client.query("COMMIT");
        updated = updatedRow;
      }
    } catch (err) {
      try { await client.query("ROLLBACK"); } catch { /* original error wins */ }
      throw err;
    } finally {
      client.release();
    }
    if (!updated) { errorResponse(res, 404, "NOT_FOUND", "Ticket not found"); return; }

    if (parsed.data.status && parsed.data.status !== existing.status) {
      void emitAuditEvent(tid(req), uid(req), "STATUS_CHANGE", "ticket", updated.id, "ticket-service", "success", { fromStatus: existing.status, toStatus: updated.status });
      void emitActivityEvent(tid(req), "ticket", updated.id, uid(req), uid(req), "status_change", `Status changed from ${existing.status} to ${updated.status}`);
      emitCrmActivity(tid(req), uid(req), "ticket_status_change", updated.id, { from: existing.status, to: updated.status });
      if (parsed.data.status === "closed") {
        const closedAt = updated.closedAt ? new Date(updated.closedAt).toISOString() : new Date().toISOString();
        emitWorkflowEvent(tid(req), "ticket_closed", { ticketId: updated.id, ticketNumber: updated.ticketNumber, title: updated.title, priority: updated.priority, closedAt }).catch(err =>
          console.warn("[ticket-service] Failed to emit ticket_closed workflow event:", err)
        );
        publishPlatformEvent(tid(req), "ticket.closed", "ticket", updated.id, { ticketNumber: updated.ticketNumber, title: updated.title, priority: updated.priority, closedAt }, "ticket-service").catch(() => {});
      }
      if (parsed.data.status === "resolved") {
        // P3.6.6 gap 2: notify the reporter when their ticket is resolved
        dispatchSatisfactionSurvey(updated).catch(() => {});
      }
    }
    if (parsed.data.assignedToId !== undefined && parsed.data.assignedToId !== existing.assignedToId) {
      void emitActivityEvent(tid(req), "ticket", updated.id, uid(req), uid(req), "assigned", `Ticket assigned to ${updated.assignedToId ?? "unassigned"}`);
      emitCrmActivity(tid(req), uid(req), "ticket_assigned", updated.id, { from: existing.assignedToId, to: updated.assignedToId });
    }

    // Notify on assignment change or status update
    const notifUrl = process.env["NOTIFICATION_SERVICE_URL"] ?? "http://people-svc:3010";
    if (updated.assignedToId && parsed.data.assignedToId && parsed.data.assignedToId !== uid(req)) {
      fetch(`${notifUrl}/api/notifications/emit`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-tenant-id": tid(req), "x-user-id": "system" },
        body: JSON.stringify({
          userId: updated.assignedToId,
          tenantId: tid(req),
          type: "ticket_updated",
          title: `Ticket assigned to you: ${updated.ticketNumber}`,
          body: updated.title,
          entityType: "ticket",
          entityId: updated.id,
        }),
      }).catch(() => {});
    }

    res.json(updated);
  } catch (_e) { const _msg = _e instanceof Error ? _e.message : String(_e); console.error("[ticket-service] ERROR:", _msg); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
}
router.put("/:id", updateTicket);
router.patch("/:id", updateTicket);

router.delete("/:id", requirePermission("tickets", "delete"), async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    const target = await db.query.ticketsTable.findFirst({ where: and(eq(ticketsTable.id, p(req, "id")), eq(ticketsTable.tenantId, tenantId), branchCond(req)) });
    if (!target) { errorResponse(res, 404, "NOT_FOUND", "Ticket not found"); return; }
    const resource = await checkResourceAccess({ tenantId, branchId: target.branchId, resourceType: "ticket", resourceId: target.id, headers: req.headers, accessLevel: "write" });
    if (!resource) { errorResponse(res, 403, "FORBIDDEN", "Forbidden"); return; }
    // Snapshot into recycle bin + hard delete atomically so a failed snapshot
    // can never leave a half-deleted state.
    const [existing] = await deleteTicketsInTransaction(req, [p(req, "id")], tenantId);
    if (!existing) { errorResponse(res, 404, "NOT_FOUND", "Ticket not found"); return; }
    void emitAuditEvent(tid(req), uid(req), "DELETE", "ticket", existing.id, "ticket-service", "success", { ticketNumber: existing.ticketNumber, title: existing.title });
    res.status(204).send();
  } catch (_e) { const _msg = _e instanceof Error ? _e.message : String(_e); console.error("[ticket-service] ERROR:", _msg); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.post("/:id/escalate", async (req: Request, res: Response) => {
  try {
    const body = req.body ?? {};
    const escalatedToId: string | undefined = body.escalatedToId;
    const reason: string | undefined = body.reason;
    // escalatedToId is optional — if not provided, just bump priority to critical
    const updateData: Record<string, unknown> = { escalatedAt: new Date(), priority: "critical", updatedAt: new Date() };
    if (escalatedToId) updateData.escalatedToId = escalatedToId;
    const client = await pool.connect();
    let updated: typeof ticketsTable.$inferSelect | undefined;
    try {
      await client.query("BEGIN");
      const txDb = drizzle(client, { schema });
      const [updatedRow] = await txDb.update(ticketsTable).set(updateData as Record<string, unknown>).where(and(eq(ticketsTable.id, p(req, "id")), eq(ticketsTable.tenantId, tid(req)), branchCond(req))).returning();
      if (!updatedRow) {
        await client.query("ROLLBACK");
      } else {
        await appendTicketRevision(txDb, {
          tenantId: tid(req),
          ticketId: updatedRow.id,
          changedBy: uid(req) || SYSTEM_USER_ID,
          status: updatedRow.status,
          priority: "critical",
          assigneeId: escalatedToId ?? updatedRow.assignedToId,
          reason: reason ? `escalated: ${reason}` : "escalated",
        });
        if (reason) {
          await txDb.insert(ticketCommentsTable).values({ ticketId: p(req, "id"), tenantId: tid(req), authorId: uid(req), content: `Escalated${escalatedToId ? ` to ${escalatedToId}` : ""}: ${reason}`, isInternal: true });
        }
        await client.query("COMMIT");
        updated = updatedRow;
      }
    } catch (err) {
      try { await client.query("ROLLBACK"); } catch { /* original error wins */ }
      throw err;
    } finally {
      client.release();
    }
    if (!updated) { errorResponse(res, 404, "NOT_FOUND", "Ticket not found"); return; }
    if (escalatedToId) {
      const notifUrl = process.env["NOTIFICATION_SERVICE_URL"] ?? "http://people-svc:3010";
      fetch(`${notifUrl}/api/notifications/emit`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-tenant-id": tid(req), "x-user-id": "system" },
        body: JSON.stringify({
          userId: escalatedToId,
          tenantId: tid(req),
          type: "ticket_escalated",
          title: `Ticket escalated to you: ${updated.ticketNumber}`,
          body: reason ?? updated.title,
          entityType: "ticket",
          entityId: updated.id,
        }),
      }).catch(() => {});
    }
    emitCrmActivity(tid(req), uid(req), "ticket_escalated", updated.id, { priority: "critical", escalatedToId: escalatedToId ?? null }, { reason: reason ?? null });
    res.json(updated);
  } catch (_e) { const _msg = _e instanceof Error ? _e.message : String(_e); console.error("[ticket-service] ERROR:", _msg); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* ── Immutable revision history (P3.6.6 gap 7) ── */
router.get("/:id/revisions", async (req: Request, res: Response) => {
  try {
    const ticket = await db.query.ticketsTable.findFirst({ where: and(eq(ticketsTable.id, p(req, "id")), eq(ticketsTable.tenantId, tid(req)), branchCond(req)) });
    if (!ticket) { errorResponse(res, 404, "NOT_FOUND", "Ticket not found"); return; }
    const revisions = await db.query.ticketRevisionsTable.findMany({
      where: and(eq(ticketRevisionsTable.ticketId, p(req, "id")), eq(ticketRevisionsTable.tenantId, tid(req))),
      orderBy: [desc(ticketRevisionsTable.changedAt)],
    });
    res.json({ revisions });
  } catch (_e) { const _msg = _e instanceof Error ? _e.message : String(_e); console.error("[ticket-service] ERROR:", _msg); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.get("/:id/comments", async (req: Request, res: Response) => {
  try {
    const ticket = await db.query.ticketsTable.findFirst({ where: and(eq(ticketsTable.id, p(req, "id")), eq(ticketsTable.tenantId, tid(req)), branchCond(req)) });
    if (!ticket) { errorResponse(res, 404, "NOT_FOUND", "Ticket not found"); return; }
    const comments = await db.query.ticketCommentsTable.findMany({ where: and(eq(ticketCommentsTable.ticketId, p(req, "id")), eq(ticketCommentsTable.tenantId, tid(req))), orderBy: [desc(ticketCommentsTable.createdAt)] });
    res.json(comments);
  } catch (_e) { const _msg = _e instanceof Error ? _e.message : String(_e); console.error("[ticket-service] ERROR:", _msg); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.post("/:id/comments", async (req: Request, res: Response) => {
  try {
    const parsed = insertCommentSchema.safeParse({ ...req.body, ticketId: p(req, "id"), authorId: uid(req) });
    if (!parsed.success) { errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten()); return; }
    const ticket = await db.query.ticketsTable.findFirst({ where: and(eq(ticketsTable.id, p(req, "id")), eq(ticketsTable.tenantId, tid(req)), branchCond(req)) });
    if (!ticket) { errorResponse(res, 404, "NOT_FOUND", "Ticket not found"); return; }
    const [comment] = await db.insert(ticketCommentsTable).values({ ...parsed.data, tenantId: tid(req) }).returning();
    void emitActivityEvent(tid(req), "ticket", p(req, "id"), uid(req), uid(req), "comment_added", `Comment added by ${uid(req).slice(0, 8)}`, { isInternal: comment.isInternal });
    res.status(201).json(comment);
  } catch (_e) { const _msg = _e instanceof Error ? _e.message : String(_e); console.error("[ticket-service] ERROR:", _msg); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.patch("/:id/comments/:commentId", async (req: Request, res: Response) => {
  try {
    const parsed = commentUpdateSchema.safeParse(req.body);
    if (!parsed.success) { errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten()); return; }
    const { content } = parsed.data;
    const [updated] = await db.update(ticketCommentsTable).set({ content }).where(and(eq(ticketCommentsTable.id, p(req, "commentId")), eq(ticketCommentsTable.authorId, uid(req)), eq(ticketCommentsTable.tenantId, tid(req)))).returning();
    if (!updated) { errorResponse(res, 404, "NOT_FOUND", "Comment not found or unauthorized"); return; }
    res.json(updated);
  } catch (_e) { const _msg = _e instanceof Error ? _e.message : String(_e); console.error("[ticket-service] ERROR:", _msg); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.delete("/:id/comments/:commentId", async (req: Request, res: Response) => {
  try {
    await db.delete(ticketCommentsTable).where(and(eq(ticketCommentsTable.id, p(req, "commentId")), eq(ticketCommentsTable.authorId, uid(req)), eq(ticketCommentsTable.tenantId, tid(req))));
    res.status(204).send();
  } catch (_e) { const _msg = _e instanceof Error ? _e.message : String(_e); console.error("[ticket-service] ERROR:", _msg); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* ── Portal reply ── */
router.post("/:id/portal-reply", async (req: Request, res: Response) => {
  try {
    const parsed = portalReplySchema.safeParse(req.body);
    if (!parsed.success) { errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten()); return; }
    const { content, authorId } = parsed.data;
    // Portal customers aren't users — store a real user UUID when one is given,
    // otherwise leave author_id NULL (column nullable since migration 043).
    const resolvedAuthorId = authorId && isUuid(authorId) ? authorId : undefined;

    const ticket = await db.query.ticketsTable.findFirst({
      where: and(eq(ticketsTable.id, p(req, "id")), eq(ticketsTable.tenantId, tid(req)), branchCond(req))
    });
    if (!ticket) { errorResponse(res, 404, "NOT_FOUND", "Ticket not found"); return; }

    // Add non-internal comment + update ticket status atomically
    const client = await pool.connect();
    let comment: typeof ticketCommentsTable.$inferSelect | undefined;
    try {
      await client.query("BEGIN");
      const txDb = drizzle(client, { schema });
      const [inserted] = await txDb.insert(ticketCommentsTable).values({
        ticketId: p(req, "id"),
        tenantId: tid(req),
        authorId: resolvedAuthorId,
        content,
        isInternal: false,
      }).returning();
      await txDb.update(ticketsTable)
        .set({ status: "in_progress", updatedAt: new Date() })
        .where(and(eq(ticketsTable.id, p(req, "id")), eq(ticketsTable.tenantId, tid(req)), branchCond(req)));
      await client.query("COMMIT");
      comment = inserted;
    } catch (err) {
      try { await client.query("ROLLBACK"); } catch { /* original error wins */ }
      throw err;
    } finally {
      client.release();
    }

    res.status(201).json(comment);
  } catch {
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

/* ── Search ── */

/* ── AI Auto-Categorize ── */
// POST /tickets/:id/auto-categorize — use AI to suggest category and priority
router.post("/:id/auto-categorize", async (req: Request, res: Response) => {
  const tenantId = tid(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }

  const ticket = await db.query.ticketsTable.findFirst({
    where: and(eq(ticketsTable.id, p(req, "id")), eq(ticketsTable.tenantId, tenantId), branchCond(req)),
  });
  if (!ticket) { errorResponse(res, 404, "NOT_FOUND", "Ticket not found"); return; }

  const COPILOT_URL = process.env["COPILOT_SERVICE_URL"] ?? "http://platform-svc:3009";

  const prompt = `Ticket to categorize:
Title: ${ticket.title}
Description: ${ticket.description ?? ""}
Current category: ${ticket.category ?? "none"}
Current priority: ${ticket.priority}

Use the ticket_categorization skill to suggest the best category and priority.`;

  try {
    const aiRes = await fetch(`${COPILOT_URL}/api/copilot/chat`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-tenant-id": tenantId,
        "x-user-id": uid(req) || "system",
      },
      body: JSON.stringify({
        messages: [{ role: "user", content: prompt }],
        entityType: "ticket",
        entityId: ticket.id,
        sessionId: `ticket-categorize-${ticket.id}`,
        skillType: "ticket_categorization",
      }),
    });

    if (!aiRes.ok) throw new Error(`Copilot returned ${aiRes.status}`);

    const rawText = await aiRes.text();
    const lines = rawText.split("\n").filter((l: string) => l.startsWith("data: "));
    let fullText = "";
    for (const line of lines) {
      try {
        const data = JSON.parse(line.slice(6)) as { content?: string };
        if (data.content) fullText += data.content;
      } catch { /* skip */ }
    }
    const cleaned = fullText.replace(/^```(?:json)?\n?/, "").replace(/\n?```$/, "").trim();
    const result = JSON.parse(cleaned) as {
      suggestedCategory?: string;
      suggestedPriority?: string;
      confidence?: string;
      reasoning?: string;
    };
    res.json(result);
  } catch {
    res.json({
      suggestedCategory: ticket.category ?? "general",
      suggestedPriority: ticket.priority,
      confidence: "low",
      reasoning: "AI categorization unavailable — using current values.",
    });
  }
});

router.get("/stats/trend", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    const conditions = [eq(ticketsTable.tenantId, tenantId)];
    const bc = branchCond(req);
    if (bc) conditions.push(bc);
    const all = await db.query.ticketsTable.findMany({ where: and(...conditions), limit: 5000 });
    const now = new Date();
    const points = Array.from({ length: 14 }, (_, i) => {
      const d = new Date(now); d.setDate(d.getDate() - (13 - i)); d.setHours(0,0,0,0);
      const next = new Date(d); next.setDate(next.getDate() + 1);
      const label = d.toLocaleDateString("default", { month: "short", day: "numeric" });
      const opened   = all.filter(t => { const c = new Date(t.createdAt); return c >= d && c < next; }).length;
      const resolved = all.filter(t => { const c = new Date(t.updatedAt ?? t.createdAt); return c >= d && c < next && (t.status === "resolved" || t.status === "closed"); }).length;
      return { date: label, label, opened, resolved };
    });
    res.json(points);
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/** GET /stats/resolution-by-category — avg resolution hours per category */
router.get("/stats/resolution-by-category", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    const conditions = [eq(ticketsTable.tenantId, tenantId)];
    const bc = branchCond(req);
    if (bc) conditions.push(bc);
    const all = await db.query.ticketsTable.findMany({ where: and(...conditions), limit: 5000 });
    const map = new Map<string, number[]>();
    for (const t of all) {
      if (!t.resolvedAt || !t.createdAt) continue;
      const cat = (t as Record<string, unknown>).category as string ?? "General";
      const hours = (new Date(t.resolvedAt).getTime() - new Date(t.createdAt).getTime()) / 3_600_000;
      if (!map.has(cat)) map.set(cat, []);
      map.get(cat)!.push(hours);
    }
    const categories = [...map.entries()].map(([category, hrs]) => ({
      category,
      avgHours: parseFloat((hrs.reduce((a, b) => a + b, 0) / hrs.length).toFixed(1)),
    }));
    res.json(categories);
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/** GET /stats/avg-resolution-time — average hours to resolve */
router.get("/stats/avg-resolution-time", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    const conditions = [eq(ticketsTable.tenantId, tenantId)];
    const bc = branchCond(req);
    if (bc) conditions.push(bc);
    const resolved = await db.query.ticketsTable.findMany({ where: and(...conditions), limit: 5000 });
    const hrs = resolved.filter(t => t.resolvedAt && t.createdAt).map(t =>
      (new Date(t.resolvedAt!).getTime() - new Date(t.createdAt).getTime()) / 3_600_000
    );
    const avg = hrs.length > 0 ? hrs.reduce((a, b) => a + b, 0) / hrs.length : 0;
    res.json({ avgHours: parseFloat(avg.toFixed(1)), hours: parseFloat(avg.toFixed(1)) });
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/** GET /stats/first-contact-resolution — % resolved on first contact */
router.get("/stats/first-contact-resolution", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    const conditions = [eq(ticketsTable.tenantId, tenantId)];
    const bc = branchCond(req);
    if (bc) conditions.push(bc);
    const all = await db.query.ticketsTable.findMany({ where: and(...conditions), limit: 5000 });
    const resolved = all.filter(t => t.status === "resolved" || t.status === "closed");
    const fcr = resolved.filter(t => (t as Record<string, unknown>).firstContactResolved === true).length;
    const rate = resolved.length > 0 ? parseFloat(((fcr / resolved.length) * 100).toFixed(1)) : 0;
    res.json({ rate, pct: rate });
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

export default router;
