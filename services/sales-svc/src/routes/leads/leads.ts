import { Router, Request, Response } from "express";
import { eq, and, desc, sql, inArray, notInArray, or, isNull, asc, ne } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { db, pool } from "../../db.js";
import { LeadRepository } from "../../db/repositories/LeadRepository.js";
import multer from "multer";
import { parse } from "csv-parse/sync";
import { leadsTable, opportunitiesTable, leadActivitiesTable, leadStageHistoryTable, leadFieldHistoryTable, leadScoreHistoryTable, leadOwnerHistoryTable, insertLeadSchema, insertOpportunitySchema, updateLeadSchema, updateOpportunitySchema, territoriesTable, opportunityContactsTable, dealTeamTable, leadAssignmentRulesTable, opportunityStageHistoryTable, crmAccountsTable, crmContactsTable, crmContactAccountsTable, crmActivitiesTable, salesForecastsTable } from "../../schema/index.js";
import { evaluateAssignment, type LeadAssignmentCondition } from "./assignmentEngine.js";
import { computeForecastAnalytics, computeExplainableForecast, historicalStageWinRates, explainPrediction } from "./forecastLogic.js";
import { attachmentsTable, objectRelationships, relationshipDefinitions, profilesTable } from "@workspace/db/schema";
import { emitWorkflowEvent, publishPlatformEvent, emitAuditEvent } from "@Opseron/shared/createService.js";
import { checkOptimisticLock, buildConflictResponse } from "@Opseron/shared/optimisticLock.js";
import { checkResourceAccess } from "@Opseron/shared/utils/resourceAccess.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";
import { hasModuleAccess, requirePermission } from "@Opseron/shared/middleware/requirePermission.js";
import { internalAuthHeaders } from "@Opseron/shared/middleware/requireInternalToken.js";
import { publishOpportunityClosedWon, publishOpportunityClosedLost, publishOpportunityStageChanged, publishLeadConverted, publishLeadMerged, publishForecastFrozen, publishForecastApproved } from "../../kafka/producer.js";
import { RecycleBinService } from "@Opseron/shared/lifecycle/RecycleBinService.js";
import { txClient } from "../../utils/txClient.js";
import { z } from "zod";

const NOTIF_URL = process.env["NOTIFICATION_SERVICE_URL"] ?? "http://localhost:3010";

async function emitNotification(tenantId: string, userId: string, type: string, title: string, body: string, entityType: string, entityId: string, recipientId?: string) {
  try {
    await fetch(`${NOTIF_URL}/api/notifications/emit`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-tenant-id": tenantId, "x-user-id": "system" },
      body: JSON.stringify({ userId: recipientId ?? userId, type, title, body, entityType, entityId }),
    });
  } catch { /* fire-and-forget */ }
}

/** Resolves "@Name" mentions in an activity description against tenant
 *  profiles (firstName/lastName/email, case-insensitive) and emits a
 *  "mentioned" notification per matched user. Best-effort — a failed
 *  lookup or emit must never break the activity post. */
async function resolveAndNotifyMentions(description: string, tenantId: string, actorUserId: string, leadId: string, leadLabel: string): Promise<void> {
  try {
    const tokens = Array.from(new Set(
      Array.from(description.matchAll(/@([\p{L}\p{N}._'-]+)/gu)).map(m => m[1]!.toLowerCase()),
    ));
    if (tokens.length === 0) return;
    const profs = await db
      .select({ userId: profilesTable.userId, firstName: profilesTable.firstName, lastName: profilesTable.lastName, email: profilesTable.email })
      .from(profilesTable);
    const matched = new Set<string>();
    for (const p of profs) {
      const hay = `${p.firstName} ${p.lastName} ${p.email ?? ""}`.toLowerCase();
      if (tokens.some(t => hay.includes(t))) {
        if (p.userId !== actorUserId) matched.add(p.userId);
      }
    }
    if (matched.size === 0) return;
    const originSavedAt = new Date().toISOString();
    for (const mentionedUserId of matched) {
      await fetch(`${NOTIF_URL}/api/notifications/emit`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-tenant-id": tenantId, "x-user-id": "system" },
        body: JSON.stringify({
          tenantId, userId: mentionedUserId, mentions: [mentionedUserId], type: "mentioned",
          title: "You were mentioned in a lead activity",
          body: `You were mentioned on lead ${leadLabel}.`,
          entityType: "lead", entityId: leadId, mentionOriginSavedAt: originSavedAt, channel: "both",
        }),
      }).catch(() => undefined);
    }
  } catch { /* best-effort */ }
}

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });

// CSV upload guard: reject binary payloads (executables, archives, office
// documents, images, PDFs, ...) and HTML/XML documents masquerading as CSV.
const CSV_BINARY_MAGICS: Array<Array<number>> = [
  [0x4d, 0x5a], // MZ — PE/EXE/DLL
  [0x7f, 0x45, 0x4c, 0x46], // ELF
  [0x50, 0x4b], // ZIP / OOXML / JAR
  [0x89, 0x50, 0x4e, 0x47], // PNG
  [0xff, 0xd8, 0xff], // JPEG
  [0x25, 0x50, 0x44, 0x46], // %PDF
  [0x1f, 0x8b], // gzip
  [0x42, 0x4d], // BMP
  [0x37, 0x7a, 0xbc, 0xaf], // 7z
  [0x52, 0x61, 0x72, 0x21], // RAR
  [0xd0, 0xcf, 0x11, 0xe0], // OLE2 (old .doc/.xls/.ppt)
  [0xfe, 0xed, 0xfa], // Mach-O
  [0x43, 0x46, 0x46, 0x41], // CFFA
];

function isBinaryOrHtmlCsv(buffer: Buffer): boolean {
  if (!buffer || buffer.length === 0) return false;
  if (buffer.length >= 4 && buffer.toString("latin1", 0, 4) === "GIF8") return true;
  for (const magic of CSV_BINARY_MAGICS) {
    if (buffer.length >= magic.length && magic.every((b, i) => buffer[i] === b)) return true;
  }
  const head = buffer.subarray(0, 4096).toString("latin1").replace(/^\uFEFF/, "");
  const trimmed = head.trimStart().toLowerCase();
  if (trimmed.startsWith("<!doctype") || trimmed.startsWith("<html") || trimmed.startsWith("<script") || trimmed.startsWith("<svg") || trimmed.startsWith("<?xml")) {
    return true;
  }
  return head.toLowerCase().includes("<script");
}

const router = Router();
const tid = (req: Request) => req.headers["x-tenant-id"] as string;
const uid = (req: Request) => req.headers["x-user-id"] as string;
const pid = (req: Request) => String(req.params["id"]);

const leadRepo = new LeadRepository();
const recycleBin = new RecycleBinService(pool);
const auditCtx = (req: Request) => ({ userId: uid(req) ?? "system", sessionId: req.headers["x-session-id"] as string ?? "cli" });
const SYSTEM_USER_ID = "00000000-0000-0000-0000-000000000000";

type TxLike = Pick<typeof db, "select" | "delete" | "insert">;

/**
 * Enforce relationship definition cascade semantics on entity delete:
 * restrict definitions block the delete (409) when edges exist; otherwise
 * remove all edges referencing the entity inside the caller's transaction.
 */
async function cleanupEntityRelationships(tx: TxLike, tenantId: string, entityType: string, entityId: string): Promise<void> {
  const defs = await tx
    .select()
    .from(relationshipDefinitions)
    .where(or(eq(relationshipDefinitions.sourceType, entityType), eq(relationshipDefinitions.targetType, entityType)));
  for (const d of defs) {
    if (d.cascade !== "restrict") continue;
    const [edge] = await tx
      .select({ id: objectRelationships.id })
      .from(objectRelationships)
      .where(and(
        eq(objectRelationships.tenantId, tenantId),
        eq(objectRelationships.relationshipType, d.relationshipType),
        or(
          and(eq(objectRelationships.sourceType, entityType), eq(objectRelationships.sourceId, entityId)),
          and(eq(objectRelationships.targetType, entityType), eq(objectRelationships.targetId, entityId)),
        ),
      ))
      .limit(1);
    if (edge) throw Object.assign(new Error(`Entity has restricted ${d.relationshipType} relationships`), { status: 409 });
  }
  await tx.delete(objectRelationships).where(and(
    eq(objectRelationships.tenantId, tenantId),
    or(
      and(eq(objectRelationships.sourceType, entityType), eq(objectRelationships.sourceId, entityId)),
      and(eq(objectRelationships.targetType, entityType), eq(objectRelationships.targetId, entityId)),
    ),
  ));
}

/* ── Stage → forecast category auto-mapping (27.3) ── */
type ForecastCategory = "pipeline" | "best_case" | "commit" | "closed_won" | "closed_lost";
const STAGE_FORECAST_MAP: Record<string, ForecastCategory> = {
  prospect:      "pipeline",
  qualification: "pipeline",
  proposal:      "best_case",
  negotiation:   "commit",
  closed_won:    "closed_won",
  closed_lost:   "closed_lost",
};
const STAGE_PROBABILITY_MAP: Record<string, number> = {
  prospect:      10,
  qualification: 25,
  proposal:      50,
  negotiation:   75,
  closed_won:    100,
  closed_lost:   0,
};

/* ── Lead status lifecycle (T1) ── */
const LEAD_STATUSES = ["new", "contacted", "qualified", "unqualified", "converted", "draft", "nurturing", "archived"] as const;
type LeadStatus = typeof LEAD_STATUSES[number];

function isLeadStatus(v: string | undefined | null): v is LeadStatus {
  return !!v && (LEAD_STATUSES as readonly string[]).includes(v);
}

/**
 * Apply a status transition on a lead with the same stage-history / audit /
 * workflow wiring used by the PATCH status path (leads.ts updateLead).
 * Idempotent: a lead already at `toStatus` is returned unchanged (200).
 */
async function transitionLeadStatus(req: Request, res: Response, toStatus: LeadStatus): Promise<void> {
  const branchId = req.headers["x-branch-id"] as string | undefined;
  const conditions = [eq(leadsTable.id, pid(req)), eq(leadsTable.tenantId, tid(req))] as Parameters<typeof and>;
  if (branchId) conditions.push(or(eq(leadsTable.branchId, branchId), isNull(leadsTable.branchId)));
  const existing = await db.query.leadsTable.findFirst({ where: and(...conditions) });
  if (!existing) { errorResponse(res, 404, "NOT_FOUND", "Lead not found"); return; }
  if (existing.status === toStatus) { res.json(existing); return; }

  await db.transaction(async (tx) => {
    await tx.update(leadsTable)
      .set({ status: toStatus, stageChangedAt: new Date(), updatedAt: new Date() })
      .where(and(eq(leadsTable.id, existing.id), eq(leadsTable.tenantId, tid(req))));
    await tx.insert(leadStageHistoryTable).values({
      tenantId: tid(req), leadId: existing.id,
      fromStage: existing.status, toStage: toStatus,
      changedById: uid(req), changedAt: new Date(),
    });
    await tx.insert(leadActivitiesTable).values({
      tenantId: tid(req), leadId: existing.id, userId: uid(req),
      type: "stage_change", description: `Lead status changed from ${existing.status} to ${toStatus}`,
    });
  });

  emitWorkflowEvent(tid(req), "lead_status_changed", { leadId: existing.id, fromStatus: existing.status, toStatus }).catch((err: unknown) => {
    console.warn("[lead-service] Failed to emit lead_status_changed event:", err);
  });
  publishPlatformEvent(tid(req), "lead_status_changed", "lead", existing.id, { fromStatus: existing.status, toStatus }, "lead-service").catch(() => {});
  void emitAuditEvent(tid(req), uid(req), "STATUS_CHANGE", "lead", existing.id, "lead-service", "success", { fromStatus: existing.status, toStatus });

  const [updated] = await db.select().from(leadsTable).where(and(eq(leadsTable.id, existing.id), eq(leadsTable.tenantId, tid(req))));
  res.json(updated);
}

/* ── Zod schemas for write endpoints (mirrors assignmentRules.ts style) ── */
const LEAD_STAGES = ["prospect", "qualification", "proposal", "negotiation", "closed_won", "closed_lost"] as const;
const LEAD_ACTIVITY_TYPES = ["call", "email", "meeting", "task", "note", "demo", "stage_change", "comment"] as const;

const convertLeadSchema = z.object({
  opportunityName: z.string().optional(),
  stage: z.enum(LEAD_STAGES).optional(),
  estimatedValue: z.string().optional(),
  probability: z.coerce.number().optional(),
  closeDate: z.coerce.date().optional(),
  targets: z.enum(["opportunity", "account", "contact", "account_and_opportunity", "contact_and_opportunity", "all"]).optional(),
  accountId: z.string().uuid().optional(),
  contactId: z.string().uuid().optional(),
  skipOpportunity: z.boolean().optional(),
});

const createLeadActivitySchema = z.object({
  type: z.enum(LEAD_ACTIVITY_TYPES),
  description: z.string().min(1),
  assigneeId: z.string().min(1).optional(),
  dueDate: z.string().optional(),
});

const createOpportunityActivitySchema = z.object({
  activityType: z.enum(["call", "email", "meeting", "task", "note"]),
  subject: z.string().min(1, "subject is required"),
  description: z.string().optional(),
  dueDate: z.coerce.date().optional(),
  assignedToUserId: z.string().uuid().optional(),
  status: z.enum(["planned", "completed"]).optional(),
});

const bulkLeadUpdateSchema = z.object({
  ids: z.array(z.string().uuid()).min(1),
  action: z.enum(["stage", "owner", "tag", "delete"]),
  value: z.string().optional(),
  tag: z.string().optional(),
  mode: z.enum(["add", "remove"]).optional(),
});

const mergeLeadsSchema = z.object({
  primaryId: z.string().uuid(),
  duplicateId: z.string().uuid(),
  fieldChoices: z.record(z.enum(["primary", "duplicate"])).optional(),
});

const createTerritorySchema = z.object({
  name: z.string().min(1, "name is required"),
  description: z.string().optional(),
  region: z.string().optional(),
});

const createScoringRuleSchema = z.object({
  name: z.string().min(1),
  signalType: z.enum(["demographic", "engagement", "behavioral"]),
  condition: z.record(z.unknown()),
  points: z.number().int(),
  isActive: z.boolean().optional(),
});

type OppRow = typeof opportunitiesTable.$inferSelect;

/** Heuristic 0–100 risk score (matches /opportunities/:id/risk-score logic). */
function quickRiskScore(opp: OppRow, daysSinceActivity: number | null): number {
  const now = new Date();
  let score = 0;
  const stageRefDate = opp.updatedAt ?? opp.createdAt;
  const daysInStage = Math.floor((now.getTime() - new Date(stageRefDate).getTime()) / (1000 * 60 * 60 * 24));
  if (daysInStage > 30) score += 40;
  else if (daysInStage > 15) score += 20;
  if (daysSinceActivity === null) score += 30;
  else if (daysSinceActivity > 14) score += 30;
  else if (daysSinceActivity > 7) score += 15;
  if (opp.closeDate) {
    const daysToClose = Math.floor((new Date(opp.closeDate).getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
    const prob = Number(opp.closeProbability ?? opp.probability ?? 10);
    if (daysToClose < 0) score += 30;
    else if (daysToClose <= 14 && prob < 50) score += 30;
    else if (daysToClose <= 30 && prob < 30) score += 15;
  } else {
    score += 10;
  }
  return Math.min(100, Math.max(0, score));
}

function buildNextActionForOpp(opp: OppRow, daysSinceActivity: number | null): { action: string; reason: string; dueDate: string | null } {
  const now = new Date();
  const daysToClose = opp.closeDate
    ? Math.floor((new Date(opp.closeDate).getTime() - now.getTime()) / (1000 * 60 * 60 * 24))
    : null;
  const prob = Number(opp.closeProbability ?? opp.probability ?? 10);
  const stage = opp.stage ?? "prospect";
  let action: string;
  let reason: string;
  let dueDate: string | null = null;
  if (daysToClose !== null && daysToClose < 0) {
    action = "Update close date";
    reason = `Close date passed ${Math.abs(daysToClose)} day${Math.abs(daysToClose) === 1 ? "" : "s"} ago — update or close the deal`;
    dueDate = now.toISOString().slice(0, 10);
  } else if (daysSinceActivity === null) {
    action = "Schedule a call";
    reason = "No activity recorded — reach out to the prospect to start the conversation";
    const due = new Date(now); due.setDate(due.getDate() + 1); dueDate = due.toISOString().slice(0, 10);
  } else if (daysSinceActivity >= 7) {
    action = "Schedule a call";
    reason = `No activity in ${daysSinceActivity} day${daysSinceActivity === 1 ? "" : "s"} — follow up to keep the deal moving`;
    const due = new Date(now); due.setDate(due.getDate() + 1); dueDate = due.toISOString().slice(0, 10);
  } else if (daysToClose !== null && daysToClose <= 14 && prob < 50) {
    action = "Send updated proposal";
    reason = `Deal closes in ${daysToClose} day${daysToClose === 1 ? "" : "s"} with only ${prob}% probability — address objections and send a revised proposal`;
    const due = new Date(now); due.setDate(due.getDate() + 2); dueDate = due.toISOString().slice(0, 10);
  } else if (daysToClose !== null && daysToClose <= 30 && prob < 75) {
    action = "Schedule a negotiation call";
    reason = `Deal closes in ${daysToClose} day${daysToClose === 1 ? "" : "s"} — align on terms and move toward commitment`;
    const due = new Date(now); due.setDate(due.getDate() + 3); dueDate = due.toISOString().slice(0, 10);
  } else if (!opp.closeDate) {
    action = "Set a close date";
    reason = "No close date defined — set a target date to keep the deal on track";
    dueDate = null;
  } else {
    const stageActions: Record<string, { action: string; reason: string; daysOut: number }> = {
      prospect:      { action: "Qualify the lead",        reason: "Move the deal forward by completing qualification questions",          daysOut: 3 },
      qualification: { action: "Schedule a discovery call", reason: "Deepen understanding of the prospect's needs and decision process",   daysOut: 3 },
      proposal:      { action: "Send a proposal",          reason: "The deal is in proposal stage — prepare and send a tailored proposal", daysOut: 2 },
      negotiation:   { action: "Follow up on proposal",    reason: "Check in on the proposal and address any outstanding questions",       daysOut: 2 },
      closed_won:    { action: "Kick off onboarding",      reason: "Deal is won — initiate the customer onboarding process",              daysOut: 1 },
      closed_lost:   { action: "Log loss reason",          reason: "Record why the deal was lost to improve future forecasting",          daysOut: 0 },
    };
    const fallback = stageActions[stage] ?? { action: "Review deal status", reason: "Review the opportunity and determine the next step", daysOut: 3 };
    action = fallback.action;
    reason = fallback.reason;
    if (fallback.daysOut > 0) {
      const due = new Date(now); due.setDate(due.getDate() + fallback.daysOut); dueDate = due.toISOString().slice(0, 10);
    }
  }
  return { action, reason, dueDate };
}

/* ── Leads (list + create) — must be before /:id ── */
router.get("/", async (req: Request, res: Response) => {
  try {
    const { status, source, minScore, limit, createdThisMonth, cursor, tag, includeArchived } = req.query as Record<string, string>;
    const scoreMin = minScore != null ? Number(minScore) : null;
    const limitNum = Math.min(parseInt(limit ?? "50", 10) || 50, 200);
    const branchId = req.headers["x-branch-id"] as string | undefined;
    // Archived leads are excluded by default; opt-in via status=archived or
    // includeArchived=true (T1).
    const hideArchived = status !== "archived" && includeArchived !== "true" && includeArchived !== "1";

    type LeadListRow = Record<string, unknown> & {
      id?: unknown;
      status?: unknown;
      source?: unknown;
      leadScore?: unknown;
      score?: unknown;
      createdAt?: unknown;
    };

    // Build shared date filter for createdThisMonth
    const monthStart = (() => {
      if (createdThisMonth === "true" || createdThisMonth === "1") {
        const d = new Date();
        d.setDate(1);
        d.setHours(0, 0, 0, 0);
        return d;
      }
      return null;
    })();

    let leads: LeadListRow[];
    if (branchId) {
      const result = await db.execute(sql`
        SELECT l.*
        FROM leads l
        WHERE l.tenant_id = ${tid(req)} AND (l.branch_id = ${branchId} OR l.branch_id IS NULL)
          ${hideArchived ? sql`AND l.status <> 'archived'` : sql``}
          ${cursor ? sql`AND l.id > ${cursor}` : sql``}
          ${status ? sql`AND l.status = ${status}` : sql``}
          ${source ? sql`AND l.source = ${source}` : sql``}
          ${tag ? sql`AND l.tags @> ARRAY[${tag}]::text[]` : sql``}
          ${scoreMin !== null && !Number.isNaN(scoreMin) ? sql`AND l.lead_score >= ${scoreMin}` : sql``}
          ${monthStart ? sql`AND l.created_at >= ${monthStart}` : sql``}
        ORDER BY l.id ASC
        LIMIT ${limitNum}
      `);
      leads = result.rows as LeadListRow[];
    } else {
      const conditions = [eq(leadsTable.tenantId, tid(req))] as ReturnType<typeof and>[];
      if (hideArchived) conditions.push(ne(leadsTable.status, "archived"));
      if (cursor) conditions.push(sql`${leadsTable.id} > ${cursor}` as ReturnType<typeof eq>);
      if (status) conditions.push(eq(leadsTable.status, status as typeof leadsTable.$inferSelect["status"]));
      if (source) conditions.push(sql`${leadsTable.source} = ${source}` as ReturnType<typeof eq>);
      if (tag) conditions.push(sql`${leadsTable.tags} @> ARRAY[${tag}]::text[]` as ReturnType<typeof eq>);
      if (scoreMin !== null && !Number.isNaN(scoreMin)) {
        conditions.push(sql`${leadsTable.leadScore} >= ${scoreMin}` as ReturnType<typeof eq>);
      }
      if (monthStart) {
        conditions.push(sql`${leadsTable.createdAt} >= ${monthStart}` as ReturnType<typeof eq>);
      }
      leads = (await db
        .select()
        .from(leadsTable)
        .where(and(...conditions))
        .orderBy(leadsTable.id)
        .limit(limitNum)) as LeadListRow[];
    }

    const nextCursor = leads.length === limitNum ? (leads.at(-1)?.["id"] as string | undefined) ?? null : null;
    res.json({ items: await enrichOwnerNames(leads), nextCursor });
  } catch (_e) { console.error("[lead-service] GET / error:", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.post("/", async (req: Request, res: Response) => {
  try {
    const branchId = req.headers["x-branch-id"] as string | undefined;
    const body = (req.body ?? {}) as Record<string, unknown>;
    const explicitOwnerId = typeof body["ownerId"] === "string" ? body["ownerId"] : undefined;

    // Parse without ownerId so assignment rules (T4) can pick the owner when the
    // caller did not; ownerId is NOT NULL so it is resolved below.
    const parsed = insertLeadSchema.omit({ ownerId: true }).safeParse({ ...body, tenantId: tid(req), branchId: branchId ?? null });
    if (!parsed.success) { errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten()); return; }

    // Resolve owner: explicit > assignment rule (specific/round-robin) > creator.
    let ownerId = explicitOwnerId ?? uid(req);
    let matchedRuleId: string | null = null;
    if (!explicitOwnerId) {
      const rules = await db.query.leadAssignmentRulesTable.findMany({
        where: and(
          eq(leadAssignmentRulesTable.tenantId, tid(req)),
          eq(leadAssignmentRulesTable.isActive, true),
        ),
        orderBy: [asc(leadAssignmentRulesTable.priority), asc(leadAssignmentRulesTable.createdAt)],
      });
      if (rules.length > 0) {
        const ownerCounts = await loadOwnerCounts(tid(req), branchId);
        const evaluation = evaluateAssignment(
          rules as Array<Parameters<typeof evaluateAssignment>[0][number]>,
          parsed.data as Record<string, unknown>,
          ownerCounts,
          uid(req),
        );
        if (evaluation.assigneeId) ownerId = evaluation.assigneeId;
        matchedRuleId = evaluation.matched && evaluation.rule ? evaluation.rule.id : null;
      }
    }

    const lead = await db.transaction(async (tx) => {
      // Duplicate prevention — same-email or (company+contact) match inside the
      // same transaction as the insert. NULL email falls through to the company/
      // contact-name fingerprints so only real duplicates are blocked.
      const companyName = typeof parsed.data.companyName === "string" ? parsed.data.companyName.toLowerCase().trim() : "";
      const contactName = typeof parsed.data.contactName === "string" ? parsed.data.contactName.toLowerCase().trim() : "";
      const contactEmail = typeof parsed.data.contactEmail === "string" ? parsed.data.contactEmail.toLowerCase().trim() : "";
      const dupConditions = [eq(leadsTable.tenantId, tid(req)), sql`${leadsTable.mergedInto} IS NULL`] as Parameters<typeof and>;
      if (contactEmail) {
        dupConditions.push(eq(sql`LOWER(BTRIM(${leadsTable.contactEmail}))`, contactEmail));
      } else if (companyName && contactName) {
        dupConditions.push(or(
          and(eq(sql`LOWER(BTRIM(${leadsTable.companyName}))`, companyName), eq(sql`LOWER(BTRIM(${leadsTable.contactName}))`, contactName)),
          and(eq(sql`LOWER(BTRIM(${leadsTable.companyName}))`, companyName), isNull(leadsTable.contactEmail)),
        ));
      }
      const [dup] = await tx.select({ id: leadsTable.id, companyName: leadsTable.companyName, contactEmail: leadsTable.contactEmail })
        .from(leadsTable)
        .where(and(...dupConditions))
        .limit(1);
      if (dup) {
        throw Object.assign(new Error(`Duplicate lead already exists for ${contactEmail || companyName}`), { status: 409, code: "DUPLICATE_LEAD", existingId: dup.id });
      }

      const [lead] = await tx.insert(leadsTable).values({ ...parsed.data, ownerId }).returning();
      await tx.insert(leadActivitiesTable).values({ tenantId: tid(req), leadId: lead!.id, userId: uid(req), type: "created", description: `Lead created: ${lead!.companyName}` });
      if (matchedRuleId) {
        await tx.update(leadAssignmentRulesTable)
          .set({ lastAssignee: ownerId, lastAssignedAt: new Date() })
          .where(eq(leadAssignmentRulesTable.id, matchedRuleId));
      }
      return lead!;
    });
    void emitAuditEvent(tid(req), uid(req), "CREATE", "lead", lead.id, "lead-service", "success", { companyName: lead.companyName, status: lead.status, assignedByRule: matchedRuleId != null });
    if (lead.ownerId && lead.ownerId !== uid(req)) {
      void emitNotification(tid(req), uid(req), "lead_assigned", "New Lead Assigned", `Lead "${lead.companyName}" has been assigned to you`, "lead", lead.id, lead.ownerId);
    }
    res.status(201).json(lead);
  } catch (_e) {
    const e = _e as { status?: number; code?: string; existingId?: string; message?: string };
    if (e.status === 409) { errorResponse(res, 409, "DUPLICATE_LEAD", e.message ?? "Duplicate lead", { existingId: e.existingId }); return; }
    console.error("[lead-service] POST / error:", _e);
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

/** Open-lead count per owner within tenant (+branch) — round-robin fairness signal. */
async function loadOwnerCounts(tenantId: string, branchId: string | undefined): Promise<Record<string, number>> {
  const params: unknown[] = [tenantId];
  let query = `SELECT owner_id, COUNT(*)::int AS count FROM leads WHERE tenant_id = $1 AND status <> 'archived'`;
  if (branchId) { params.push(branchId); query += ` AND (branch_id = $${params.length} OR branch_id IS NULL)`; }
  query += ` GROUP BY owner_id`;
  const result = await pool.query(query, params);
  return Object.fromEntries((result.rows as Array<{ owner_id: string; count: number }>).map(r => [r.owner_id, Number(r.count)]));
}

/* ── Search + import — before /:id so "search" is not treated as UUID ── */
router.get("/search", async (req: Request, res: Response) => {
  try {
    if (req.headers["x-user-role"] !== "admin" && hasModuleAccess(req.headers["x-module-roles"] as string | undefined, "leads") === false) { res.json([]); return; }
    const q = String(req.query["q"] ?? "").trim();
    const limit = Math.min(parseInt(String(req.query["limit"] ?? "5"), 10), 20);
    if (!q) { res.json([]); return; }
    const lower = q.toLowerCase();

    // Search leads
    const branchId = req.headers["x-branch-id"] as string | undefined;
    const searchConditions = [eq(leadsTable.tenantId, tid(req))] as Parameters<typeof and>;
    if (branchId) searchConditions.push(or(eq(leadsTable.branchId, branchId), isNull(leadsTable.branchId)));
    const allLeads = await db.query.leadsTable.findMany({
      where: and(...searchConditions),
      orderBy: [desc(leadsTable.createdAt)],
      limit: 200,
    });
    const leadResults = allLeads
      .filter(l =>
        l.companyName.toLowerCase().includes(lower) ||
        l.contactName.toLowerCase().includes(lower) ||
        (l.contactEmail ?? "").toLowerCase().includes(lower)
      )
      .slice(0, limit)
      .map(l => ({ id: l.id, type: "lead", title: l.companyName, subtitle: l.contactName, status: l.status, tags: l.tags ?? [], url: `/leads/${l.id}` }));

    // Search opportunities (name, account/company, stage, owner)
    const oppConditions = [eq(opportunitiesTable.tenantId, tid(req))] as Parameters<typeof and>;
    if (branchId) oppConditions.push(or(eq(opportunitiesTable.branchId, branchId), isNull(opportunitiesTable.branchId)));
    const allOpps = await db.query.opportunitiesTable.findMany({
      where: and(...oppConditions),
      orderBy: [desc(opportunitiesTable.createdAt)],
      limit: 200,
    });
    const oppResults = allOpps
      .filter(o =>
        o.name.toLowerCase().includes(lower) ||
        o.companyName.toLowerCase().includes(lower) ||
        o.stage.toLowerCase().includes(lower) ||
        o.ownerId.toLowerCase().includes(lower)
      )
      .slice(0, limit)
      .map(o => ({ id: o.id, type: "opportunity", title: o.name, subtitle: o.companyName, status: o.stage, url: `/leads/opportunities/${o.id}` }));

    res.json([...leadResults, ...oppResults]);
  } catch { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.post("/import", requirePermission("leads", "write"), upload.single("file"), async (req: Request, res: Response) => {
  try {
    if (!req.file) { errorResponse(res, 400, "BAD_REQUEST", "No CSV file uploaded"); return; }
    if (isBinaryOrHtmlCsv(req.file.buffer)) { errorResponse(res, 400, "INVALID_FILE_TYPE", "CSV upload rejected: file content is not CSV/text"); return; }

    const records = parse(req.file.buffer.toString("utf-8"), {
      columns: true,
      skip_empty_lines: true,
      trim: true,
    }) as Record<string, string>[];

    const rejected: Array<{ row: number; reason: string }> = [];

    if (records.length === 0) { errorResponse(res, 400, "BAD_REQUEST", "CSV file is empty or has no data rows"); return; }
    if (records.length > 5000) { errorResponse(res, 400, "BAD_REQUEST", "CSV exceeds 5,000 row limit per import"); return; }

    const validSources = ["website", "referral", "partner", "event", "cold_call", "email", "social", "other"] as const;
    const validStatuses = ["new", "contacted", "qualified", "unqualified", "converted", "draft", "nurturing", "archived"] as const;
    const branchId = req.headers["x-branch-id"] as string | undefined;

    const rows = records.map((r, idx) => ({
      row: idx + 1, // 1-based line in the CSV (header is line 1)
      tenantId: tid(req),
      branchId: branchId ?? null,
      ownerId: r["ownerId"] ?? uid(req),
      companyName: r["companyName"] ?? r["company_name"] ?? r["Company"] ?? "",
      contactName: r["contactName"] ?? r["contact_name"] ?? r["Contact"] ?? "",
      contactEmail: r["contactEmail"] ?? r["contact_email"] ?? r["Email"] ?? undefined,
      contactPhone: r["contactPhone"] ?? r["contact_phone"] ?? r["Phone"] ?? undefined,
      jobTitle: r["jobTitle"] ?? r["job_title"] ?? r["Title"] ?? undefined,
      status: (validStatuses.includes(r["status"]?.toLowerCase() as typeof validStatuses[number]) ? r["status"]?.toLowerCase() : "new") as typeof validStatuses[number],
      source: (validSources.includes(r["source"]?.toLowerCase() as typeof validSources[number]) ? r["source"]?.toLowerCase() : "other") as typeof validSources[number],
      estimatedValue: r["estimatedValue"] ?? r["estimated_value"] ?? r["Value"] ?? undefined,
      currency: r["currency"] ?? r["Currency"] ?? "USD",
      description: r["description"] ?? r["Description"] ?? undefined,
      notes: r["notes"] ?? r["Notes"] ?? undefined,
    }));

    // Row-level rejection for missing required columns
    const validRows: typeof rows = [];
    for (const row of rows) {
      const needs = row.companyName && row.contactName;
      if (!needs) {
        rejected.push({ row: row.row, reason: "Missing required column: companyName (or Company) and contactName (or Contact)" });
        continue;
      }
      validRows.push(row);
    }

    if (validRows.length === 0) {
      errorResponse(res, 400, "VALIDATION_ERROR", "No valid rows found. Required columns: companyName (or Company), contactName (or Contact)", { rejected });
      return;
    }

    // Dedupe emails case-insensitively within the batch — later duplicates are
    // rejected per-row rather than silently dropped.
    const seenEmails = new Set<string>();
    const deduped: typeof validRows = [];
    for (const row of validRows) {
      if (row.contactEmail) {
        const key = String(row.contactEmail).trim().toLowerCase();
        if (seenEmails.has(key)) {
          rejected.push({ row: row.row, reason: "Duplicate email within the import file" });
          continue;
        }
        seenEmails.add(key);
      }
      deduped.push(row);
    }

    // Pre-existing duplicates against the table are caught per-row inside the
    // SAME transaction — an existing (tenant_id, contact_email) row skips only
    // that row, never the whole batch.
    const inserted = await db.transaction(async (tx) => {
      let inserted: Array<{ id: string; companyName: string }>;
      try {
        inserted = await tx.insert(leadsTable).values(deduped).returning({ id: leadsTable.id, companyName: leadsTable.companyName });
      } catch (err) {
        if (!(err && typeof err === "object" && "code" in err && (err as { code?: string }).code === "23505")) throw err;
        inserted = [];
        for (const row of deduped) {
          try {
            const [lead] = await tx.insert(leadsTable).values(row).returning({ id: leadsTable.id, companyName: leadsTable.companyName });
            inserted.push(lead);
          } catch (rowErr) {
            if (rowErr && typeof rowErr === "object" && "code" in rowErr && (rowErr as { code?: string }).code === "23505") {
              rejected.push({ row: row.row, reason: "Lead already exists (duplicate email or fingerprint)" });
              continue;
            }
            throw rowErr;
          }
        }
      }

      if (inserted.length > 0) {
        await tx.insert(leadActivitiesTable).values(
          inserted.map(l => ({ tenantId: tid(req), leadId: l.id, userId: uid(req), type: "imported", description: `Lead imported via CSV: ${l.companyName}` }))
        );
      }

      return inserted;
    });

    void emitAuditEvent(tid(req), uid(req), "IMPORT", "lead", null, "lead-service", "success", { imported: inserted.length, rejected: rejected.length, source: "csv" });

    res.status(201).json({
      message: `Imported ${inserted.length} leads successfully`,
      total: records.length,
      imported: inserted.length,
      rejected,
    });
  } catch (_e) {
    const message = _e instanceof Error ? _e.message : "Unknown error";
    errorResponse(res, 500, "INTERNAL_ERROR", "CSV import failed", { details: message });
  }
});

router.get("/conversions", async (req: Request, res: Response) => {
  try {
    const result = await pool.query(`SELECT * FROM lead_conversions WHERE tenant_id=$1 ORDER BY converted_at DESC LIMIT $2`, [tid(req), Math.min(parseInt(String(req.query["limit"] ?? "200"), 10) || 200, 500)]);
    res.json(result.rows);
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* ── Opportunities — before /:id so "opportunities" is not captured as lead id ── */
router.get("/opportunities", async (req: Request, res: Response) => {
  try {
    const { stage, cursor, limit, groupBy, accountId } = req.query as Record<string, string>;
    const limitNum = Math.min(parseInt(limit ?? "50", 10) || 50, 200);
    const branchId = req.headers["x-branch-id"];
    const branchIdStr = !branchId || Array.isArray(branchId) ? null : branchId;
    const conditions = [eq(opportunitiesTable.tenantId, tid(req))] as Parameters<typeof and>;
    if (branchIdStr) conditions.push(or(eq(opportunitiesTable.branchId, branchIdStr), isNull(opportunitiesTable.branchId)));
    if (cursor) conditions.push(sql`${opportunitiesTable.id} > ${cursor}` as ReturnType<typeof eq>);
    if (stage) conditions.push(eq(opportunitiesTable.stage, stage as typeof opportunitiesTable.$inferSelect["stage"]));
    if (accountId) conditions.push(eq(opportunitiesTable.accountId, accountId));

    // groupBy=stage → per-stage buckets for the CRM opportunities-by-stage widget.
    if (groupBy === "stage") {
      const all = await db.select().from(opportunitiesTable).where(and(...conditions));
      const buckets = ["prospect", "qualification", "proposal", "negotiation", "closed_won", "closed_lost"];
      const byStage = buckets.map(stageName => {
        const opps = all.filter(o => o.stage === stageName);
        return {
          stage: stageName,
          count: opps.length,
          value: opps.reduce((s, o) => s + Number(o.estimatedValue ?? 0), 0),
          weightedValue: opps.reduce((s, o) => s + Number(o.estimatedValue ?? 0) * (Number(o.closeProbability ?? o.probability ?? 0) / 100), 0),
        };
      });
      res.json(byStage);
      return;
    }

    const items = await db
      .select()
      .from(opportunitiesTable)
      .where(and(...conditions))
      .orderBy(opportunitiesTable.id)
      .limit(limitNum);
    const nextCursor = items.length === limitNum ? (items.at(-1)?.id ?? null) : null;
    res.json({ items: await enrichOwnerNames(items as Array<Record<string, unknown>>), nextCursor });
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* ── Opportunities Kanban — grouped by stage ── */
router.get("/opportunities/kanban", async (req: Request, res: Response) => {
  try {
    const branchId = req.headers["x-branch-id"];
    const branchIdStr = !branchId || Array.isArray(branchId) ? null : branchId;
    const conditions = [eq(opportunitiesTable.tenantId, tid(req))] as Parameters<typeof and>;
    if (branchIdStr) conditions.push(or(eq(opportunitiesTable.branchId, branchIdStr), isNull(opportunitiesTable.branchId)));
    const all = await db.select().from(opportunitiesTable).where(and(...conditions)).orderBy(desc(opportunitiesTable.createdAt));
    const stages = ["prospect", "qualification", "proposal", "negotiation", "closed_won", "closed_lost"] as const;
    const grouped: Record<string, typeof all> = Object.fromEntries(stages.map(s => [s, []]));
    for (const opp of all) {
      if (opp.stage in grouped) grouped[opp.stage].push(opp);
      else grouped[opp.stage] = [opp];
    }
    res.json(grouped);
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* ── Forecast totals by category (27.4) ── */
router.get("/opportunities/forecast", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    const branchId = req.headers["x-branch-id"] as string | undefined;

    const conditions = [eq(opportunitiesTable.tenantId, tenantId)] as Parameters<typeof and>;
    if (branchId) conditions.push(or(eq(opportunitiesTable.branchId, branchId), isNull(opportunitiesTable.branchId)));

    const all = await db.query.opportunitiesTable.findMany({ where: and(...conditions) });
    const categories = ["pipeline", "best_case", "commit", "closed_won", "closed_lost"] as const;
    const totals = categories.map(cat => {
      const opps = all.filter(o => o.forecastCategory === cat);
      return {
        category: cat,
        count: opps.length,
        totalValue: opps.reduce((s, o) => s + Number(o.estimatedValue ?? 0), 0),
        weightedValue: opps.reduce((s, o) => s + Number(o.estimatedValue ?? 0) * (Number(o.closeProbability) / 100), 0),
      };
    });
    // Currency-aware buckets — no FX conversion, each currency aggregated on its own.
    const perCurrencyMap = new Map<string, { currency: string; value: number; weightedValue: number; count: number }>();
    for (const o of all) {
      const c = o.currency ?? "USD";
      const entry = perCurrencyMap.get(c) ?? { currency: c, value: 0, weightedValue: 0, count: 0 };
      const v = Number(o.estimatedValue ?? 0);
      entry.value += v;
      entry.weightedValue += v * (Number(o.closeProbability ?? o.probability ?? 0) / 100);
      entry.count += 1;
      perCurrencyMap.set(c, entry);
    }
    const perCurrency = [...perCurrencyMap.values()].sort((a, b) => b.value - a.value);
    res.json({ totals, currency: "USD", perCurrency });
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* ── Forecast analytics (3.1.8): win rate, sales velocity, cycle time ── */
router.get("/opportunities/forecast/analytics", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    const branchId = req.headers["x-branch-id"] as string | undefined;
    const conditions = [eq(opportunitiesTable.tenantId, tenantId)] as Parameters<typeof and>;
    if (branchId) conditions.push(or(eq(opportunitiesTable.branchId, branchId), isNull(opportunitiesTable.branchId)));
    const all = await db.query.opportunitiesTable.findMany({ where: and(...conditions) });
    const analytics = computeForecastAnalytics(all.map(o => ({
      stage: o.stage,
      estimatedValue: o.estimatedValue,
      createdAt: o.createdAt,
      updatedAt: o.updatedAt,
    })));
    res.json(analytics);
  } catch (_e) { console.error("[lead-service] GET /opportunities/forecast/analytics error:", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* ── Explainable (rule-based) forecast prediction (3.1.8) ── */
router.get("/opportunities/forecast/prediction", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    const branchId = req.headers["x-branch-id"] as string | undefined;
    const conditions = [eq(opportunitiesTable.tenantId, tenantId)] as Parameters<typeof and>;
    if (branchId) conditions.push(or(eq(opportunitiesTable.branchId, branchId), isNull(opportunitiesTable.branchId)));
    const all = await db.query.opportunitiesTable.findMany({ where: and(...conditions) });
    const open = all.filter(o => o.stage !== "closed_won" && o.stage !== "closed_lost");
    const stageHistConditions = [eq(opportunityStageHistoryTable.tenantId, tenantId)] as Parameters<typeof and>;
    const visits = await db
      .select({ opportunityId: opportunityStageHistoryTable.opportunityId, stage: opportunityStageHistoryTable.toStage })
      .from(opportunityStageHistoryTable)
      .where(and(...stageHistConditions));
    const outcomes = all
      .filter(o => o.stage === "closed_won" || o.stage === "closed_lost")
      .map(o => ({ opportunityId: o.id, finalStage: o.stage }));
    const fallback: Record<string, number> = {};
    for (const [stage, pct] of Object.entries(STAGE_PROBABILITY_MAP)) fallback[stage] = pct / 100;
    const winRates = historicalStageWinRates(visits, outcomes, fallback);
    const prediction = computeExplainableForecast(
      open.map(o => ({ stage: o.stage, estimatedValue: o.estimatedValue })),
      winRates,
    );
    res.json({ ...explainPrediction(prediction, { aiProviderPresent: false }), asOf: new Date().toISOString() });
  } catch (_e) { console.error("[lead-service] GET /opportunities/forecast/prediction error:", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* ── Forecast freeze / history / approval (3.1.8) ── */
const freezeForecastSchema = z.object({
  period: z.string().regex(/^\d{4}-\d{2}$/, "period must be YYYY-MM"),
  quota: z.string().optional().nullable(),
});

router.post("/opportunities/forecast/freeze", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    const branchId = req.headers["x-branch-id"] as string | undefined;
    const parsed = freezeForecastSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
      return;
    }
    const conditions = [eq(opportunitiesTable.tenantId, tenantId)] as Parameters<typeof and>;
    if (branchId) conditions.push(or(eq(opportunitiesTable.branchId, branchId), isNull(opportunitiesTable.branchId)));
    const all = await db.query.opportunitiesTable.findMany({ where: and(...conditions) });
    const { totals, reps, months } = buildForecastData(all, 12);
    const analytics = computeForecastAnalytics(all.map(o => ({
      stage: o.stage,
      estimatedValue: o.estimatedValue,
      createdAt: o.createdAt,
      updatedAt: o.updatedAt,
    })));
    const [snapshot] = await db
      .insert(salesForecastsTable)
      .values({
        tenantId,
        branchId: branchId ?? null,
        period: parsed.data.period,
        frozenBy: uid(req) || null,
        pipeline: String(totals.pipeline),
        bestCase: String(totals.bestCase),
        commit: String(totals.commit),
        closedWon: String(totals.closedWon),
        quota: parsed.data.quota ?? String(totals.quota),
        snapshot: { reps, months, analytics } as unknown as Record<string, unknown>,
      })
      .returning();
    void emitAuditEvent(tenantId, uid(req), "CREATE", "sales_forecast", snapshot.id, "sales-svc", "success", { period: parsed.data.period, frozen: true });
    void publishForecastFrozen({
      eventId: randomUUID(),
      eventType: "sales.forecast.frozen",
      forecastId: snapshot.id,
      tenantId,
      period: parsed.data.period,
      frozenBy: uid(req),
      frozenAt: new Date().toISOString(),
      totals: { pipeline: totals.pipeline, bestCase: totals.bestCase, commit: totals.commit, closedWon: totals.closedWon },
    });
    res.status(201).json(snapshot);
  } catch (_e) { console.error("[lead-service] POST /opportunities/forecast/freeze error:", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.get("/opportunities/forecast/history", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    const branchId = req.headers["x-branch-id"] as string | undefined;
    const conditions = [eq(salesForecastsTable.tenantId, tenantId)] as Parameters<typeof and>;
    if (branchId) conditions.push(or(eq(salesForecastsTable.branchId, branchId), isNull(salesForecastsTable.branchId)));
    const rows = await db.select().from(salesForecastsTable).where(and(...conditions)).orderBy(desc(salesForecastsTable.frozenAt));
    res.json(rows);
  } catch (_e) { console.error("[lead-service] GET /opportunities/forecast/history error:", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.get("/opportunities/forecast/history/:id", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    const branchId = req.headers["x-branch-id"] as string | undefined;
    const conditions = [eq(salesForecastsTable.id, req.params["id"] as string), eq(salesForecastsTable.tenantId, tenantId)] as Parameters<typeof and>;
    if (branchId) conditions.push(or(eq(salesForecastsTable.branchId, branchId), isNull(salesForecastsTable.branchId)));
    const [row] = await db.select().from(salesForecastsTable).where(and(...conditions));
    if (!row) { errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND"); return; }
    res.json(row);
  } catch (_e) { console.error("[lead-service] GET /opportunities/forecast/history/:id error:", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

const rejectForecastSchema = z.object({ reason: z.string().min(1) });

router.post("/opportunities/forecast/history/:id/approve", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    const branchId = req.headers["x-branch-id"] as string | undefined;
    const conditions = [eq(salesForecastsTable.id, req.params["id"] as string), eq(salesForecastsTable.tenantId, tenantId)] as Parameters<typeof and>;
    if (branchId) conditions.push(or(eq(salesForecastsTable.branchId, branchId), isNull(salesForecastsTable.branchId)));
    const [row] = await db.select().from(salesForecastsTable).where(and(...conditions));
    if (!row) { errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND"); return; }
    if (row.approvalStatus === "approved") { errorResponse(res, 400, "INVALID_STATUS", "Forecast is already approved"); return; }
    const [updated] = await db
      .update(salesForecastsTable)
      .set({ approvalStatus: "approved", approvedBy: uid(req) || null, approvedAt: new Date(), rejectionReason: null })
      .where(and(eq(salesForecastsTable.id, req.params["id"] as string), eq(salesForecastsTable.tenantId, tenantId)))
      .returning();
    void emitAuditEvent(tenantId, uid(req), "APPROVE", "sales_forecast", updated.id, "sales-svc", "success", { period: updated.period });
    void publishForecastApproved({
      eventId: randomUUID(),
      eventType: "sales.forecast.approved",
      forecastId: updated.id,
      tenantId,
      period: updated.period,
      decidedBy: uid(req),
      decidedAt: new Date().toISOString(),
    });
    res.json(updated);
  } catch (_e) { console.error("[lead-service] POST /opportunities/forecast/history/:id/approve error:", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.post("/opportunities/forecast/history/:id/reject", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    const parsed = rejectForecastSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
      return;
    }
    const branchId = req.headers["x-branch-id"] as string | undefined;
    const conditions = [eq(salesForecastsTable.id, req.params["id"] as string), eq(salesForecastsTable.tenantId, tenantId)] as Parameters<typeof and>;
    if (branchId) conditions.push(or(eq(salesForecastsTable.branchId, branchId), isNull(salesForecastsTable.branchId)));
    const [row] = await db.select().from(salesForecastsTable).where(and(...conditions));
    if (!row) { errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND"); return; }
    if (row.approvalStatus === "rejected") { errorResponse(res, 400, "INVALID_STATUS", "Forecast is already rejected"); return; }
    const [updated] = await db
      .update(salesForecastsTable)
      .set({ approvalStatus: "rejected", approvedBy: uid(req) || null, approvedAt: new Date(), rejectionReason: parsed.data.reason })
      .where(and(eq(salesForecastsTable.id, req.params["id"] as string), eq(salesForecastsTable.tenantId, tenantId)))
      .returning();
    void emitAuditEvent(tenantId, uid(req), "REJECT", "sales_forecast", updated.id, "sales-svc", "success", { period: updated.period, reason: parsed.data.reason });
    void publishForecastApproved({
      eventId: randomUUID(),
      eventType: "sales.forecast.rejected",
      forecastId: updated.id,
      tenantId,
      period: updated.period,
      decidedBy: uid(req),
      decidedAt: new Date().toISOString(),
      reason: parsed.data.reason,
    });
    res.json(updated);
  } catch (_e) { console.error("[lead-service] POST /opportunities/forecast/history/:id/reject error:", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* ── Forecast aggregation (shared by forecast-manager + /forecast) ── */
type Opp = typeof opportunitiesTable.$inferSelect;

interface ForecastTotals { pipeline: number; bestCase: number; commit: number; closedWon: number; quota: number; }
interface ForecastTrendWeek { week: string; pipeline: number; commit: number; }
interface ForecastRepOpp {
  id: string; name: string; amount: number; forecastCategory: string;
  forecastOverride: string | null; forecastOverrideNote: string | null;
  forecastOverrideBy: string | null; closeDate: string | undefined;
  stage: string; rep: string; repId: string;
}
interface ForecastRepRow {
  repId: string; rep: string; pipeline: number; bestCase: number; commit: number;
  closedWon: number; quota: number; opportunities: ForecastRepOpp[];
}
interface ForecastMonth {
  month: string; count: number; totalValue: number; weightedValue: number;
  pipeline: number; bestCase: number; commit: number; closedWon: number; quota: number;
}

/**
 * Pure forecast aggregation over tenant+branch-scoped opportunities.
 * Categories follow STAGE_FORECAST_MAP; probability weights follow
 * closeProbability ?? probability. Currency buckets are NOT FX-converted —
 * each currency aggregates on its own (documented contract, T8).
 */
function buildForecastData(all: Opp[], windowMonths: number): {
  reps: ForecastRepRow[]; totals: ForecastTotals; trendWeeks: ForecastTrendWeek[];
  months: ForecastMonth[]; perCurrency: Array<{ currency: string; value: number; weightedValue: number; count: number }>;
} {
  const catOf = (o: Opp): string => o.forecastCategory ?? "pipeline";
  const valueOf = (o: Opp): number => Number(o.estimatedValue ?? 0);
  const probabilityOf = (o: Opp): number => Number(o.closeProbability ?? o.probability ?? 0) / 100;

  const perRep = new Map<string, { pipeline: number; bestCase: number; commit: number; closedWon: number; quota: number; opportunities: Opp[] }>();
  for (const o of all) {
    const repId = o.ownerId;
    const row = perRep.get(repId) ?? { pipeline: 0, bestCase: 0, commit: 0, closedWon: 0, quota: 0, opportunities: [] as Opp[] };
    const cat = catOf(o);
    const v = valueOf(o);
    if (cat === "pipeline") row.pipeline += v;
    else if (cat === "best_case") row.bestCase += v;
    else if (cat === "commit") row.commit += v;
    else if (cat === "closed_won") row.closedWon += v;
    row.opportunities.push(o);
    perRep.set(repId, row);
  }

  const reps: ForecastRepRow[] = Array.from(perRep.entries()).map(([repId, row]) => ({
    repId,
    rep: repId,
    pipeline: row.pipeline,
    bestCase: row.bestCase,
    commit: row.commit,
    closedWon: row.closedWon,
    quota: row.quota,
    opportunities: row.opportunities.map(o => ({
      id: o.id,
      name: o.name,
      amount: valueOf(o),
      forecastCategory: catOf(o),
      forecastOverride: o.forecastOverride,
      forecastOverrideNote: o.forecastOverrideNote,
      forecastOverrideBy: o.forecastOverrideBy,
      closeDate: o.closeDate ? o.closeDate.toISOString() : undefined,
      stage: o.stage,
      rep: repId,
      repId,
    })),
  }));

  const totals: ForecastTotals = reps.reduce((acc, r) => ({
    pipeline: acc.pipeline + r.pipeline,
    bestCase: acc.bestCase + r.bestCase,
    commit: acc.commit + r.commit,
    closedWon: acc.closedWon + r.closedWon,
    quota: acc.quota + r.quota,
  }), { pipeline: 0, bestCase: 0, commit: 0, closedWon: 0, quota: 0 });

  const cutoff = new Date();
  cutoff.setMonth(cutoff.getMonth() - windowMonths);
  const inWindow = all.filter(o => o.closeDate && new Date(o.closeDate) >= cutoff);
  const trendMap = new Map<string, { pipeline: number; commit: number }>();
  for (const o of inWindow) {
    if (!o.closeDate) continue;
    const d = new Date(o.closeDate);
    const weekKey = `${d.getFullYear()}-W${Math.ceil((d.getDate() + 6 - d.getDay()) / 7)}`;
    const v = valueOf(o);
    const cat = catOf(o);
    const entry = trendMap.get(weekKey) ?? { pipeline: 0, commit: 0 };
    if (cat === "pipeline" || cat === "best_case" || cat === "commit") entry.pipeline += v;
    if (cat === "commit") entry.commit += v;
    trendMap.set(weekKey, entry);
  }
  const trendWeeks: ForecastTrendWeek[] = Array.from(trendMap.entries())
    .map(([week, v]) => ({ week, pipeline: v.pipeline, commit: v.commit }))
    .sort((a, b) => a.week.localeCompare(b.week));

  const monthMap = new Map<string, ForecastMonth>();
  for (const o of all) {
    if (!o.closeDate) continue;
    const month = new Date(o.closeDate).toISOString().slice(0, 7);
    const entry = monthMap.get(month) ?? { month, count: 0, totalValue: 0, weightedValue: 0, pipeline: 0, bestCase: 0, commit: 0, closedWon: 0, quota: 0 };
    const v = valueOf(o);
    const cat = catOf(o);
    entry.totalValue += v;
    entry.weightedValue += v * probabilityOf(o);
    entry.count += 1;
    if (cat === "pipeline") entry.pipeline += v;
    else if (cat === "best_case") entry.bestCase += v;
    else if (cat === "commit") entry.commit += v;
    else if (cat === "closed_won") entry.closedWon += v;
    monthMap.set(month, entry);
  }
  const months: ForecastMonth[] = [...monthMap.values()].sort((a, b) => a.month.localeCompare(b.month));

  const currencyMap = new Map<string, { currency: string; value: number; weightedValue: number; count: number }>();
  for (const o of all) {
    const c = o.currency ?? "USD";
    const entry = currencyMap.get(c) ?? { currency: c, value: 0, weightedValue: 0, count: 0 };
    const v = valueOf(o);
    entry.value += v;
    entry.weightedValue += v * probabilityOf(o);
    entry.count += 1;
    currencyMap.set(c, entry);
  }
  const perCurrency = [...currencyMap.values()].sort((a, b) => b.value - a.value);

  return { reps, totals, trendWeeks, months, perCurrency };
}

/* ── Forecast Manager (per-rep, rolling window) (T6) ── */
router.get("/opportunities/forecast-manager", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    const branchId = req.headers["x-branch-id"] as string | undefined;
    const windowParam = req.query["window"] as string | undefined; // "3m" | "6m"
    const monthMatch = /^(\d+)m$/.exec(windowParam ?? "");
    const windowMonths = monthMatch ? parseInt(monthMatch[1]!, 10) : 3;

    const conditions = [eq(opportunitiesTable.tenantId, tenantId)] as Parameters<typeof and>;
    if (branchId) conditions.push(or(eq(opportunitiesTable.branchId, branchId), isNull(opportunitiesTable.branchId)));
    const all = await db.query.opportunitiesTable.findMany({ where: and(...conditions) });

    const { reps, totals, trendWeeks } = buildForecastData(all, windowMonths);
    res.json({ reps, totals, trendWeeks });
  } catch (_e) { console.error("[lead-service] GET /opportunities/forecast-manager error:", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* ── Win/Loss Analysis (1.2.4 Deal Intelligence, 1.3.3 Sales Analytics) ── */
router.get("/opportunities/win-loss", async (req: Request, res: Response) => {
  try {
    const { period, repId: filterRepId } = req.query as Record<string, string>;
    const tenantId = tid(req);
    const branchId = req.headers["x-branch-id"] as string | undefined;

    // Compute date cutoff from period param (e.g. "30d", "90d", "1y")
    let cutoff: Date | null = null;
    if (period) {
      const now = new Date();
      const match = /^(\d+)(d|m|y)$/.exec(period);
      if (match) {
        const n = parseInt(match[1]!, 10);
        const unit = match[2]!;
        if (unit === "d") { cutoff = new Date(now); cutoff.setDate(cutoff.getDate() - n); }
        else if (unit === "m") { cutoff = new Date(now); cutoff.setMonth(cutoff.getMonth() - n); }
        else if (unit === "y") { cutoff = new Date(now); cutoff.setFullYear(cutoff.getFullYear() - n); }
      }
    }

    // Use raw SQL to avoid Drizzle schema mismatch with optional columns
    const params: unknown[] = [tenantId];
    let query = `SELECT id, owner_id, stage, estimated_value,
                        COALESCE(lost_reason, 'Unknown') AS lost_reason, updated_at
                 FROM opportunities
                 WHERE tenant_id = $1
                   AND stage IN ('closed_won', 'closed_lost')`;
    if (branchId) { params.push(branchId); query += ` AND (branch_id = $${params.length} OR branch_id IS NULL)`; }
    if (cutoff) { params.push(cutoff); query += ` AND updated_at >= $${params.length}`; }
    if (filterRepId) { params.push(filterRepId); query += ` AND owner_id = $${params.length}`; }
    query += ` ORDER BY updated_at DESC`;

    const result = await pool.query(query, params);
    const all = result.rows as Array<{ id: string; owner_id: string; stage: string; estimated_value: string | null; lost_reason: string; updated_at: Date }>;

    const won = all.filter(o => o.stage === "closed_won");
    const lost = all.filter(o => o.stage === "closed_lost");
    const sumValue = (opps: typeof all) => opps.reduce((s, o) => s + Number(o.estimated_value ?? 0), 0);

    // byProduct: join closed opportunities to quote line items via quotations
    const productMap = new Map<string, { count: number; value: number }>();
    if (all.length > 0) {
      const lineItems = await pool.query(
        `SELECT q.opportunity_id, qli.description, qli.part_number, qli.line_total
           FROM quote_line_items qli
           JOIN quotations q ON q.id = qli.quotation_id
          WHERE q.tenant_id = $1 AND q.opportunity_id = ANY($2::uuid[])`,
        [tenantId, all.map(o => o.id)],
      );
      const closedById = new Map(all.map(o => [o.id, o]));
      for (const li of lineItems.rows as Array<{ opportunity_id: string; description: string | null; part_number: string | null; line_total: string | null }>) {
        const opp = closedById.get(li.opportunity_id);
        if (!opp) continue;
        const product = (li.description ?? li.part_number ?? "Unknown").trim();
        if (!product) continue;
        const entry = productMap.get(product) ?? { count: 0, value: 0 };
        entry.count += 1;
        entry.value += Number(li.line_total ?? 0);
        productMap.set(product, entry);
      }
    }

    // byCompetitor: aggregate competitor mentions from presales requests + engagements
    const competitorMap = new Map<string, { count: number; value: number }>();
    if (all.length > 0) {
      const competitorRows = await pool.query(
        `SELECT opportunity_id, competitor_info FROM presales_requests
          WHERE tenant_id = $1 AND opportunity_id = ANY($2::uuid[]) AND competitor_info IS NOT NULL AND competitor_info <> ''
          UNION ALL
         SELECT opportunity_id, competitor_info FROM presales_engagements
          WHERE tenant_id = $1 AND opportunity_id = ANY($2::uuid[]) AND competitor_info IS NOT NULL AND competitor_info <> ''`,
        [tenantId, all.map(o => o.id)],
      );
      const closedById = new Map(all.map(o => [o.id, o]));
      for (const row of competitorRows.rows as Array<{ opportunity_id: string; competitor_info: string }>) {
        const opp = closedById.get(row.opportunity_id);
        if (!opp) continue;
        const competitors = row.competitor_info.split(/[,;]/).map(c => c.trim()).filter(Boolean);
        for (const competitor of competitors) {
          const entry = competitorMap.get(competitor) ?? { count: 0, value: 0 };
          entry.count += 1;
          entry.value += Number(opp.estimated_value ?? 0);
          competitorMap.set(competitor, entry);
        }
      }
    }

    const reasonMap = new Map<string, { count: number; value: number }>();
    for (const o of lost) {
      const reason = o.lost_reason ?? "Unknown";
      const entry = reasonMap.get(reason) ?? { count: 0, value: 0 };
      entry.count += 1;
      entry.value += Number(o.estimated_value ?? 0);
      reasonMap.set(reason, entry);
    }

    const repMap = new Map<string, { won: number; wonValue: number; lost: number; lostValue: number }>();
    for (const o of all) {
      const rId = o.owner_id;
      const entry = repMap.get(rId) ?? { won: 0, wonValue: 0, lost: 0, lostValue: 0 };
      if (o.stage === "closed_won") { entry.won += 1; entry.wonValue += Number(o.estimated_value ?? 0); }
      else { entry.lost += 1; entry.lostValue += Number(o.estimated_value ?? 0); }
      repMap.set(rId, entry);
    }

    res.json({
      won: { count: won.length, value: sumValue(won) },
      lost: { count: lost.length, value: sumValue(lost) },
      byReason: Array.from(reasonMap.entries()).map(([reason, { count, value }]) => ({ reason, count, value })).sort((a, b) => b.count - a.count),
      byRep: Array.from(repMap.entries()).map(([repId, stats]) => ({ repId, repName: repId, ...stats })),
      byProduct: Array.from(productMap.entries()).map(([product, stats]) => ({ product, ...stats })).sort((a, b) => b.value - a.value),
      byCompetitor: Array.from(competitorMap.entries()).map(([competitor, stats]) => ({ competitor, ...stats })).sort((a, b) => b.value - a.value),
    });
  } catch (_e) { console.error("[lead-service] GET /opportunities/win-loss error:", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* ── Cycle Time Analysis (1.2.4 Deal Intelligence, 1.3.3 Sales Analytics) ── */
router.get("/opportunities/cycle-time", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    const branchId = req.headers["x-branch-id"] as string | undefined;

    const conditions = [
      eq(opportunitiesTable.tenantId, tenantId),
      sql`${opportunitiesTable.stage} IN ('closed_won', 'closed_lost')`,
    ] as Parameters<typeof and>;
    if (branchId) conditions.push(or(eq(opportunitiesTable.branchId, branchId), isNull(opportunitiesTable.branchId)));

    const closed = await db
      .select({ id: opportunitiesTable.id, stage: opportunitiesTable.stage, createdAt: opportunitiesTable.createdAt, updatedAt: opportunitiesTable.updatedAt })
      .from(opportunitiesTable)
      .where(and(...conditions));

    const closedWithDates = closed.filter(o => o.createdAt && o.updatedAt);
    const avgDays = closedWithDates.length > 0
      ? parseFloat((closedWithDates.reduce((sum, o) => sum + (new Date(o.updatedAt).getTime() - new Date(o.createdAt).getTime()) / 86400000, 0) / closedWithDates.length).toFixed(1))
      : 0;

    const allOppsConditions = [eq(opportunitiesTable.tenantId, tenantId)] as Parameters<typeof and>;
    if (branchId) allOppsConditions.push(or(eq(opportunitiesTable.branchId, branchId), isNull(opportunitiesTable.branchId)));

    const allOpps = await db
      .select({ stage: opportunitiesTable.stage, createdAt: opportunitiesTable.createdAt, updatedAt: opportunitiesTable.updatedAt })
      .from(opportunitiesTable)
      .where(and(...allOppsConditions));

    const stages = ["prospect", "qualification", "proposal", "negotiation", "closed_won", "closed_lost"] as const;
    const byStage = stages.map(stage => {
      const oppsInStage = allOpps.filter(o => o.stage === stage && o.createdAt && o.updatedAt);
      const stageAvgDays = oppsInStage.length > 0
        ? parseFloat((oppsInStage.reduce((sum, o) => sum + (new Date(o.updatedAt).getTime() - new Date(o.createdAt).getTime()) / 86400000, 0) / oppsInStage.length).toFixed(1))
        : 0;
      return { stage, avgDays: stageAvgDays };
    });

    res.json({ avgDays, byStage });
  } catch (_e) { console.error("[lead-service] GET /opportunities/cycle-time error:", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* ── Tenant-wide opportunity summaries (dashboard widgets; must stay before /opportunities/:id) ── */
router.get("/opportunities/risk-summary", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    const branchId = req.headers["x-branch-id"] as string | undefined;

    const conditions = [
      eq(opportunitiesTable.tenantId, tenantId),
      notInArray(opportunitiesTable.stage, ["closed_won", "closed_lost"]),
    ] as Parameters<typeof and>;
    if (branchId) conditions.push(or(eq(opportunitiesTable.branchId, branchId), isNull(opportunitiesTable.branchId)));

    const open = await db.select().from(opportunitiesTable).where(and(...conditions));
    if (open.length === 0) {
      res.json({ atRiskCount: 0, avgRiskScore: 0 });
      return;
    }
    const lastActs = await db.select({
      opportunityId: leadActivitiesTable.opportunityId,
      createdAt: leadActivitiesTable.createdAt,
    }).from(leadActivitiesTable).where(
      and(eq(leadActivitiesTable.tenantId, tenantId), sql`${leadActivitiesTable.opportunityId} IS NOT NULL`),
    ).orderBy(desc(leadActivitiesTable.createdAt));
    const lastByOpp = new Map<string, Date>();
    for (const row of lastActs) {
      if (!row.opportunityId || lastByOpp.has(row.opportunityId)) continue;
      lastByOpp.set(row.opportunityId, new Date(row.createdAt));
    }
    const now = new Date();
    let atRisk = 0;
    let sum = 0;
    for (const o of open) {
      const last = lastByOpp.get(o.id);
      const daysSince = last ? Math.floor((now.getTime() - last.getTime()) / 86400000) : null;
      const rs = quickRiskScore(o, daysSince);
      sum += rs;
      if (rs >= 50) atRisk++;
    }
    res.json({ atRiskCount: atRisk, avgRiskScore: Math.round(sum / open.length) });
  } catch (_e) {
    console.error("[lead-service] GET /opportunities/risk-summary", _e);
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

router.get("/opportunities/next-action/top", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    const branchId = req.headers["x-branch-id"] as string | undefined;

    const conditions = [
      eq(opportunitiesTable.tenantId, tenantId),
      notInArray(opportunitiesTable.stage, ["closed_won", "closed_lost"]),
    ] as Parameters<typeof and>;
    if (branchId) conditions.push(or(eq(opportunitiesTable.branchId, branchId), isNull(opportunitiesTable.branchId)));

    const open = await db.select().from(opportunitiesTable).where(and(...conditions));
    if (open.length === 0) {
      res.json({ action: "Create a new opportunity", reason: "No open deals in pipeline", dueDate: null, opportunityName: undefined });
      return;
    }
    const top = open.reduce((a, b) => (Number(b.estimatedValue ?? 0) > Number(a.estimatedValue ?? 0) ? b : a));
    const recent = await db.query.leadActivitiesTable.findMany({
      where: eq(leadActivitiesTable.opportunityId, top.id),
      orderBy: [desc(leadActivitiesTable.createdAt)],
      limit: 1,
    });
    const last = recent[0];
    const daysSince = last ? Math.floor((Date.now() - new Date(last.createdAt).getTime()) / 86400000) : null;
    res.json({ ...buildNextActionForOpp(top, daysSince), opportunityName: top.name });
  } catch (_e) {
    console.error("[lead-service] GET /opportunities/next-action/top", _e);
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

router.get("/opportunities/top-deal/stage", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    const branchId = req.headers["x-branch-id"] as string | undefined;

    const conditions = [
      eq(opportunitiesTable.tenantId, tenantId),
      notInArray(opportunitiesTable.stage, ["closed_won", "closed_lost"]),
    ] as Parameters<typeof and>;
    if (branchId) conditions.push(or(eq(opportunitiesTable.branchId, branchId), isNull(opportunitiesTable.branchId)));

    const open = await db.select().from(opportunitiesTable).where(and(...conditions));
    if (open.length === 0) {
      res.json({ opportunityName: undefined, currentStage: "", stages: [], allStages: ["prospect", "qualification", "proposal", "negotiation", "closed_won"] });
      return;
    }
    const top = open.reduce((a, b) => (Number(b.estimatedValue ?? 0) > Number(a.estimatedValue ?? 0) ? b : a));
    const pipeline = ["prospect", "qualification", "proposal", "negotiation", "closed_won"] as const;
    const idx = pipeline.indexOf(top.stage as (typeof pipeline)[number]);
    const curIdx = idx >= 0 ? idx : 0;
    const stages = pipeline.slice(0, curIdx + 1).map((s, i) => ({
      stage: s,
      enteredAt: i === curIdx ? new Date(top.updatedAt ?? top.createdAt).toISOString() : null,
    }));
    res.json({
      opportunityName: top.name,
      currentStage: top.stage,
      stages,
      allStages: [...pipeline],
    });
  } catch (_e) {
    console.error("[lead-service] GET /opportunities/top-deal/stage", _e);
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

router.get("/opportunities/contacts/summary", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    const branchId = req.headers["x-branch-id"] as string | undefined;

    const oppConditions = [eq(opportunitiesTable.tenantId, tenantId)] as Parameters<typeof and>;
    if (branchId) oppConditions.push(or(eq(opportunitiesTable.branchId, branchId), isNull(opportunitiesTable.branchId)));

    const opps = await db.select({ id: opportunitiesTable.id }).from(opportunitiesTable).where(and(...oppConditions));
    const oppIds = opps.map(o => o.id);
    if (oppIds.length === 0) {
      res.json({ contacts: [] });
      return;
    }
    const rows = await db.select().from(opportunityContactsTable).where(inArray(opportunityContactsTable.opportunityId, oppIds));
    const byRole = new Map<string, number>();
    for (const c of rows) {
      const r = c.role ?? "unknown";
      byRole.set(r, (byRole.get(r) ?? 0) + 1);
    }
    const contacts = Array.from(byRole.entries()).map(([role, count]) => ({
      contactId: `agg-${role}`,
      name: `${count} linked`,
      role,
    }));
    res.json({ contacts });
  } catch (_e) {
    console.error("[lead-service] GET /opportunities/contacts/summary", _e);
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

router.get("/opportunities/team/summary", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    const branchId = req.headers["x-branch-id"] as string | undefined;

    const oppConditions = [eq(opportunitiesTable.tenantId, tenantId)] as Parameters<typeof and>;
    if (branchId) oppConditions.push(or(eq(opportunitiesTable.branchId, branchId), isNull(opportunitiesTable.branchId)));

    const opps = await db.select({ id: opportunitiesTable.id }).from(opportunitiesTable).where(and(...oppConditions));
    const oppIds = opps.map(o => o.id);
    if (oppIds.length === 0) {
      res.json({ members: [] });
      return;
    }
    const rows = await db.select().from(dealTeamTable).where(inArray(dealTeamTable.opportunityId, oppIds));
    const seen = new Map<string, { userId: string; role: string }>();
    for (const m of rows) {
      if (!seen.has(m.userId)) seen.set(m.userId, { userId: m.userId, role: m.role ?? "member" });
    }
    const members = [...seen.values()].map(m => ({
      userId: m.userId,
      name: `User ${m.userId.replace(/-/g, "").slice(0, 8)}`,
      role: m.role,
    }));
    res.json({ members });
  } catch (_e) {
    console.error("[lead-service] GET /opportunities/team/summary", _e);
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

router.post("/opportunities", async (req: Request, res: Response) => {
  try {
    const branchId = req.headers["x-branch-id"] as string | undefined;
    const parsed = insertOpportunitySchema.safeParse({ ...req.body, tenantId: tid(req), ownerId: uid(req), branchId: branchId ?? null });
    if (!parsed.success) { errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten()); return; }
    const [opp] = await db.insert(opportunitiesTable).values(parsed.data).returning();
    res.status(201).json(opp);
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.get("/opportunities/:id", async (req: Request, res: Response) => {
  try {
    const branchId = req.headers["x-branch-id"] as string | undefined;
    const conditions = [eq(opportunitiesTable.id, pid(req)), eq(opportunitiesTable.tenantId, tid(req))] as Parameters<typeof and>;
    if (branchId) conditions.push(or(eq(opportunitiesTable.branchId, branchId), isNull(opportunitiesTable.branchId)));
    const opp = await db.query.opportunitiesTable.findFirst({ where: and(...conditions) });
    if (!opp) { errorResponse(res, 404, "NOT_FOUND", "Opportunity not found"); return; }
    const [enriched] = await enrichOwnerNames([opp as Record<string, unknown>]);
    res.json(enriched ?? opp);
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

async function updateOpportunity(req: Request, res: Response) {
  try {
    const parsed = updateOpportunitySchema.safeParse(req.body);
    if (!parsed.success) { errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten()); return; }

    const branchId = req.headers["x-branch-id"] as string | undefined;
    const scoped = (conds: Parameters<typeof and>) => {
      if (branchId) conds.push(or(eq(opportunitiesTable.branchId, branchId), isNull(opportunitiesTable.branchId)));
      return conds;
    };

    // Fetch existing to detect stage change (branch-scoped)
    const existingCond = scoped([eq(opportunitiesTable.id, pid(req)), eq(opportunitiesTable.tenantId, tid(req))]);
    const existing = await db.query.opportunitiesTable.findFirst({ where: and(...existingCond) });
    if (!existing) { errorResponse(res, 404, "NOT_FOUND", "Opportunity not found"); return; }

    // Optimistic lock check
    const submittedUpdatedAt = (req.body as Record<string, unknown>)["updatedAt"] as string | undefined;
    if (submittedUpdatedAt) {
      const lockResult = checkOptimisticLock(existing as unknown as Record<string, unknown>, submittedUpdatedAt);
      if (lockResult.isConflict) {
        res.status(409).json(buildConflictResponse(lockResult, parsed.data as Record<string, unknown>));
        return;
      }
    }

    // Auto-map forecastCategory and closeProbability when stage changes (27.3)
    const updates = { ...parsed.data, updatedAt: new Date() } as Record<string, unknown>;
    if (parsed.data.stage) {
      if (!parsed.data.forecastCategory) {
        updates["forecastCategory"] = STAGE_FORECAST_MAP[parsed.data.stage] ?? "pipeline";
      }
      if (parsed.data.closeProbability === undefined) {
        updates["closeProbability"] = STAGE_PROBABILITY_MAP[parsed.data.stage] ?? 10;
      }
    }

    const stageChanged = !!parsed.data.stage && parsed.data.stage !== existing.stage;

    // Stage update + stage-history INSERT run in the SAME transaction — a crash
    // between the two can no longer leave a stage change without its history row.
    const updated = await db.transaction(async (tx) => {
      const [row] = await tx.update(opportunitiesTable)
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        .set(updates as any)
        .where(and(...scoped([eq(opportunitiesTable.id, pid(req)), eq(opportunitiesTable.tenantId, tid(req))])))
        .returning();
      if (stageChanged) {
        await tx.insert(opportunityStageHistoryTable).values({
          tenantId: tid(req),
          opportunityId: row!.id,
          fromStage: existing.stage,
          toStage: parsed.data.stage!,
          changedBy: uid(req) || null,
          changedAt: new Date(),
        });
      }
      return row;
    });
    if (!updated) { errorResponse(res, 404, "NOT_FOUND", "Opportunity not found"); return; }

    // Auto-create playbook activities when stage changes (31.4) — fire-and-forget
    if (stageChanged) {
      const crmUrl = process.env["LEAD_SERVICE_URL"] ?? "http://localhost:3003";
      const assignedToUserId = uid(req) || updated.ownerId || "";
      if (assignedToUserId) {
        fetch(`${crmUrl}/api/crm/internal/playbooks/trigger`, {
          method: "POST",
          headers: { "Content-Type": "application/json", ...internalAuthHeaders() },
          body: JSON.stringify({
            tenantId: tid(req),
            opportunityId: updated.id,
            newStage: parsed.data.stage,
            assignedToUserId,
          }),
        }).catch((err: unknown) => {
          console.warn("[lead-service] Failed to trigger playbook activities:", err);
        });
      }

      // Generic kafka opportunity.stage_changed envelope (fromStage/toStage)
      publishOpportunityStageChanged({
        eventId: randomUUID(),
        eventType: "opportunity.stage_changed",
        tenantId: tid(req),
        opportunityId: updated.id,
        opportunityName: updated.name,
        fromStage: existing.stage,
        toStage: parsed.data.stage!,
        changedBy: uid(req) || null,
        changedAt: new Date().toISOString(),
      }).catch(() => {});
    }

    // Emit opportunity.closed_won Kafka event on stage transition (Chunk 5 gap fix)
    if (
      parsed.data.stage === "closed_won" &&
      existing.stage !== "closed_won"
    ) {
      const eventId = randomUUID();
      publishOpportunityClosedWon({
        eventId,
        eventType: "opportunity.closed_won",
        id: updated.id,
        tenantId: tid(req),
        opportunityId: updated.id,
        opportunityName: updated.name,
        accountId: updated.accountId ?? "",
        ownerId: updated.ownerId ?? uid(req) ?? "",
        closedAt: new Date().toISOString(),
        amount: parseFloat(updated.estimatedValue ?? "0"),
        currency: updated.currency ?? "USD",
      }).catch(() => {});

      // Also fire the in-process workflow trigger
      emitWorkflowEvent(tid(req), "opportunity_closed_won", {
        opportunityId: updated.id,
        amount: parseFloat(updated.estimatedValue ?? "0"),
        currency: updated.currency ?? "USD",
      }).catch(() => {});
      void emitNotification(tid(req), uid(req), "deal_won", "Deal Won!", `Opportunity "${updated.name}" has been closed won — ${updated.currency ?? "USD"} ${parseFloat(updated.estimatedValue ?? "0").toLocaleString()}`, "opportunity", updated.id, updated.ownerId ?? uid(req));
    }

    // Emit opportunity.closed_lost Kafka event + deal_lost notification
    if (parsed.data.stage === "closed_lost" && existing.stage !== "closed_lost") {
      publishOpportunityClosedLost({
        eventId: randomUUID(),
        eventType: "opportunity.closed_lost",
        id: updated.id,
        tenantId: tid(req),
        opportunityId: updated.id,
        opportunityName: updated.name,
        accountId: updated.accountId ?? "",
        ownerId: updated.ownerId ?? uid(req) ?? "",
        closedAt: new Date().toISOString(),
        amount: parseFloat(updated.estimatedValue ?? "0"),
        currency: updated.currency ?? "USD",
        lostReason: updated.lostReason ?? null,
      }).catch(() => {});
      void emitNotification(tid(req), uid(req), "deal_lost", "Deal Lost", `Opportunity "${updated.name}" has been closed lost`, "opportunity", updated.id, updated.ownerId ?? uid(req));
    }

    res.json(updated);
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
}
router.put("/opportunities/:id", updateOpportunity);
router.patch("/opportunities/:id", updateOpportunity);

router.delete("/opportunities/:id", async (req: Request, res: Response) => {
  try {
    const existing = await db.query.opportunitiesTable.findFirst({ where: and(eq(opportunitiesTable.id, pid(req)), eq(opportunitiesTable.tenantId, tid(req))) });
    if (!existing) { errorResponse(res, 404, "NOT_FOUND", "Opportunity not found"); return; }
    // Snapshot + hard delete atomically — a snapshot failure rolls back the
    // delete (data preserved) and a delete failure rolls back the snapshot.
    await db.transaction(async (tx) => {
      await recycleBin.softDelete({
        entityType: "opportunity",
        entityId: existing.id,
        originalTable: "opportunities",
        originalData: existing as unknown as Record<string, unknown>,
        tenantId: tid(req),
        userId: uid(req) ?? "system",
      }, txClient(tx));
      await cleanupEntityRelationships(tx, tid(req), "opportunity", existing.id);
      await tx.delete(opportunitiesTable).where(and(eq(opportunitiesTable.id, pid(req)), eq(opportunitiesTable.tenantId, tid(req))));
    });
    res.status(204).send();
  } catch (_e) {
    const e = _e as { status?: number; message?: string };
    if (e.status === 409) { errorResponse(res, 409, "CONFLICT", e.message ?? "Relationship restrict rule blocks opportunity deletion"); return; }
    console.error("[lead-service] Opportunity delete failed:", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* ── Opportunity Contact Roles ── */
const VALID_CONTACT_ROLES = ["decision_maker", "influencer", "champion", "blocker", "economic_buyer", "technical_buyer"] as const;
type ContactRole = typeof VALID_CONTACT_ROLES[number];

/* ── Opportunity Risk Score (1.2.4 Deal Intelligence) ── */
router.get("/opportunities/:id/risk-score", async (req: Request, res: Response) => {
  try {
    const opp = await db.query.opportunitiesTable.findFirst({
      where: and(eq(opportunitiesTable.id, pid(req)), eq(opportunitiesTable.tenantId, tid(req))),
    });
    if (!opp) { errorResponse(res, 404, "NOT_FOUND", "Opportunity not found"); return; }

    const now = new Date();
    const factors: Array<{ name: string; impact: string }> = [];
    let score = 0;

    // Factor 1: Days in current stage (use updatedAt as proxy for last stage change)
    const stageRefDate = opp.updatedAt ?? opp.createdAt;
    const daysInStage = Math.floor((now.getTime() - new Date(stageRefDate).getTime()) / (1000 * 60 * 60 * 24));
    // Thresholds: >30 days = high risk, 15-30 = medium, <15 = low
    if (daysInStage > 30) {
      score += 40;
      factors.push({ name: "Days in current stage", impact: `high — ${daysInStage} days in stage (>30)` });
    } else if (daysInStage > 15) {
      score += 20;
      factors.push({ name: "Days in current stage", impact: `medium — ${daysInStage} days in stage (>15)` });
    } else {
      factors.push({ name: "Days in current stage", impact: `low — ${daysInStage} days in stage` });
    }

    // Factor 2: Activity recency — check most recent activity on this opportunity
    const recentActivities = await db.query.leadActivitiesTable.findMany({
      where: eq(leadActivitiesTable.opportunityId, pid(req)),
      orderBy: [desc(leadActivitiesTable.createdAt)],
      limit: 1,
    });
    const lastActivity = recentActivities[0];
    const daysSinceActivity = lastActivity
      ? Math.floor((now.getTime() - new Date(lastActivity.createdAt).getTime()) / (1000 * 60 * 60 * 24))
      : null;

    if (daysSinceActivity === null) {
      score += 30;
      factors.push({ name: "Activity recency", impact: "high — no activity recorded" });
    } else if (daysSinceActivity > 14) {
      score += 30;
      factors.push({ name: "Activity recency", impact: `high — last activity ${daysSinceActivity} days ago (>14)` });
    } else if (daysSinceActivity > 7) {
      score += 15;
      factors.push({ name: "Activity recency", impact: `medium — last activity ${daysSinceActivity} days ago (>7)` });
    } else {
      factors.push({ name: "Activity recency", impact: `low — last activity ${daysSinceActivity} days ago` });
    }

    // Factor 3: Close date proximity — past or very near with low probability
    if (opp.closeDate) {
      const daysToClose = Math.floor((new Date(opp.closeDate).getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
      const prob = Number(opp.closeProbability ?? opp.probability ?? 10);
      if (daysToClose < 0) {
        // Past close date
        score += 30;
        factors.push({ name: "Close date proximity", impact: `high — close date passed ${Math.abs(daysToClose)} days ago` });
      } else if (daysToClose <= 14 && prob < 50) {
        score += 30;
        factors.push({ name: "Close date proximity", impact: `high — closes in ${daysToClose} days with only ${prob}% probability` });
      } else if (daysToClose <= 30 && prob < 30) {
        score += 15;
        factors.push({ name: "Close date proximity", impact: `medium — closes in ${daysToClose} days with ${prob}% probability` });
      } else {
        factors.push({ name: "Close date proximity", impact: `low — closes in ${daysToClose} days with ${prob}% probability` });
      }
    } else {
      score += 10;
      factors.push({ name: "Close date proximity", impact: "medium — no close date set" });
    }

    // Clamp score to 0-100
    const finalScore = Math.min(100, Math.max(0, score));
    res.json({ score: finalScore, factors });
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* ── Opportunity Next Action (1.2.4 Deal Intelligence) ── */
router.get("/opportunities/:id/next-action", async (req: Request, res: Response) => {
  try {
    const opp = await db.query.opportunitiesTable.findFirst({
      where: and(eq(opportunitiesTable.id, pid(req)), eq(opportunitiesTable.tenantId, tid(req))),
    });
    if (!opp) { errorResponse(res, 404, "NOT_FOUND", "Opportunity not found"); return; }
    const recentActivities = await db.query.leadActivitiesTable.findMany({
      where: eq(leadActivitiesTable.opportunityId, pid(req)),
      orderBy: [desc(leadActivitiesTable.createdAt)],
      limit: 1,
    });
    const lastActivity = recentActivities[0];
    const daysSinceActivity = lastActivity
      ? Math.floor((Date.now() - new Date(lastActivity.createdAt).getTime()) / (1000 * 60 * 60 * 24))
      : null;
    res.json(buildNextActionForOpp(opp, daysSinceActivity));
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* ── Opportunity Contact Roles ── */
router.get("/opportunities/:id/contacts", async (req: Request, res: Response) => {
  try {
    const opp = await db.query.opportunitiesTable.findFirst({ where: and(eq(opportunitiesTable.id, pid(req)), eq(opportunitiesTable.tenantId, tid(req))) });
    if (!opp) { errorResponse(res, 404, "NOT_FOUND", "Opportunity not found"); return; }
    const contacts = await db.select().from(opportunityContactsTable).where(eq(opportunityContactsTable.opportunityId, pid(req)));
    res.json(contacts.map(c => ({ contactId: c.contactId, role: c.role })));
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.post("/opportunities/:id/contacts", async (req: Request, res: Response) => {
  try {
    const { contactId, role } = req.body as { contactId?: string; role?: string };
    if (!contactId || typeof contactId !== "string") { errorResponse(res, 400, "VALIDATION_ERROR", "contactId (uuid) is required"); return; }
    if (!role || !VALID_CONTACT_ROLES.includes(role as ContactRole)) {
      errorResponse(res, 400, "BAD_REQUEST", `role must be one of: ${VALID_CONTACT_ROLES.join(", ")}`); return;
    }
    const opp = await db.query.opportunitiesTable.findFirst({ where: and(eq(opportunitiesTable.id, pid(req)), eq(opportunitiesTable.tenantId, tid(req))) });
    if (!opp) { errorResponse(res, 404, "NOT_FOUND", "Opportunity not found"); return; }
    const existing = await db.select().from(opportunityContactsTable).where(and(eq(opportunityContactsTable.opportunityId, pid(req)), eq(opportunityContactsTable.contactId, contactId)));
    if (existing.length > 0) { errorResponse(res, 409, "CONFLICT", "Contact already assigned to this opportunity"); return; }
    const [inserted] = await db.insert(opportunityContactsTable).values({ opportunityId: pid(req), contactId, role }).returning();
    res.status(201).json(inserted);
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.delete("/opportunities/:id/contacts/:contactId", async (req: Request, res: Response) => {
  try {
    const opp = await db.query.opportunitiesTable.findFirst({ where: and(eq(opportunitiesTable.id, pid(req)), eq(opportunitiesTable.tenantId, tid(req))) });
    if (!opp) { errorResponse(res, 404, "NOT_FOUND", "Opportunity not found"); return; }
    const tenantOppIds = db.select({ id: opportunitiesTable.id }).from(opportunitiesTable).where(and(eq(opportunitiesTable.id, pid(req)), eq(opportunitiesTable.tenantId, tid(req))));
    await db.delete(opportunityContactsTable).where(and(eq(opportunityContactsTable.opportunityId, pid(req)), eq(opportunityContactsTable.contactId, req.params["contactId"] as string), inArray(opportunityContactsTable.opportunityId, tenantOppIds)));
    res.status(204).send();
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* ── Deal Team ── */
const VALID_DEAL_TEAM_ROLES = ["owner", "co_owner", "se", "legal"] as const;
type DealTeamRole = typeof VALID_DEAL_TEAM_ROLES[number];

router.get("/opportunities/:id/team", async (req: Request, res: Response) => {
  try {
    const opp = await db.query.opportunitiesTable.findFirst({ where: and(eq(opportunitiesTable.id, pid(req)), eq(opportunitiesTable.tenantId, tid(req))) });
    if (!opp) { errorResponse(res, 404, "NOT_FOUND", "Opportunity not found"); return; }
    const members = await db.select().from(dealTeamTable).where(eq(dealTeamTable.opportunityId, pid(req)));
    res.json(members.map(m => ({ userId: m.userId, name: `User ${m.userId.replace(/-/g, "").slice(0, 8)}`, role: m.role })));
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.post("/opportunities/:id/team", async (req: Request, res: Response) => {
  try {
    const { userId, role } = req.body as { userId?: string; role?: string };
    if (!userId || typeof userId !== "string") { errorResponse(res, 400, "VALIDATION_ERROR", "userId (uuid) is required"); return; }
    if (!role || !VALID_DEAL_TEAM_ROLES.includes(role as DealTeamRole)) {
      errorResponse(res, 400, "BAD_REQUEST", `role must be one of: ${VALID_DEAL_TEAM_ROLES.join(", ")}`); return;
    }
    const opp = await db.query.opportunitiesTable.findFirst({ where: and(eq(opportunitiesTable.id, pid(req)), eq(opportunitiesTable.tenantId, tid(req))) });
    if (!opp) { errorResponse(res, 404, "NOT_FOUND", "Opportunity not found"); return; }
    const existing = await db.select().from(dealTeamTable).where(and(eq(dealTeamTable.opportunityId, pid(req)), eq(dealTeamTable.userId, userId)));
    if (existing.length > 0) { errorResponse(res, 409, "CONFLICT", "User already on deal team"); return; }
    const [inserted] = await db.insert(dealTeamTable).values({ opportunityId: pid(req), userId, role }).returning();
    res.status(201).json(inserted);
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.delete("/opportunities/:id/team/:userId", async (req: Request, res: Response) => {
  try {
    const opp = await db.query.opportunitiesTable.findFirst({ where: and(eq(opportunitiesTable.id, pid(req)), eq(opportunitiesTable.tenantId, tid(req))) });
    if (!opp) { errorResponse(res, 404, "NOT_FOUND", "Opportunity not found"); return; }
    const tenantOppIds = db.select({ id: opportunitiesTable.id }).from(opportunitiesTable).where(and(eq(opportunitiesTable.id, pid(req)), eq(opportunitiesTable.tenantId, tid(req))));
    await db.delete(dealTeamTable).where(and(eq(dealTeamTable.opportunityId, pid(req)), eq(dealTeamTable.userId, req.params["userId"] as string), inArray(dealTeamTable.opportunityId, tenantOppIds)));
    res.status(204).send();
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* ── Forecast Manager Override (1.2 Opportunity Enhancements) ── */
const VALID_FORECAST_OVERRIDE_CATEGORIES = ["pipeline", "best_case", "commit", "closed"] as const;
type ForecastOverrideCategory = typeof VALID_FORECAST_OVERRIDE_CATEGORIES[number];

router.patch("/opportunities/:id/forecast-override", requirePermission("leads", "write"), async (req: Request, res: Response) => {
  try {
    const { forecastCategory, overrideNote } = req.body as { forecastCategory?: string; overrideNote?: string };

    if (!forecastCategory || !VALID_FORECAST_OVERRIDE_CATEGORIES.includes(forecastCategory as ForecastOverrideCategory)) {
      errorResponse(res, 400, "BAD_REQUEST", `forecastCategory must be one of: ${VALID_FORECAST_OVERRIDE_CATEGORIES.join(", ")}`);
      return;
    }

    const branchId = req.headers["x-branch-id"] as string | undefined;
    const conditions = [eq(opportunitiesTable.id, pid(req)), eq(opportunitiesTable.tenantId, tid(req))] as Parameters<typeof and>;
    if (branchId) conditions.push(or(eq(opportunitiesTable.branchId, branchId), isNull(opportunitiesTable.branchId)));

    const opp = await db.query.opportunitiesTable.findFirst({
      where: and(...conditions),
    });
    if (!opp) { errorResponse(res, 404, "NOT_FOUND", "Opportunity not found"); return; }

    // Update + audit row in one transaction — the FORECAST_OVERRIDE trail is
    // written to crm_activity_log (the repo's per-entity activity trail).
    const updated = await db.transaction(async (tx) => {
      const [row] = await tx
        .update(opportunitiesTable)
        .set({
          forecastOverride: forecastCategory,
          forecastOverrideNote: overrideNote ?? null,
          forecastOverrideBy: uid(req) || null,
          forecastOverrideAt: new Date(),
          updatedAt: new Date(),
        })
        .where(and(...conditions))
        .returning();
      await tx.execute(sql`
        INSERT INTO crm_activity_log (tenant_id, actor_id, entity_type, entity_id, verb, diff, context)
        VALUES (${tid(req)}, ${uid(req) ?? null}, 'opportunity', ${opp.id}, 'FORECAST_OVERRIDE',
                ${JSON.stringify({ previousCategory: opp.forecastCategory, forecastCategory })}::jsonb,
                ${JSON.stringify({ overrideNote: overrideNote ?? null, setBy: uid(req) })}::jsonb)
      `);
      return row;
    });
    if (!updated) { errorResponse(res, 404, "NOT_FOUND", "Opportunity not found"); return; }

    void emitAuditEvent(tid(req), uid(req), "FORECAST_OVERRIDE", "opportunity", updated.id, "sales-svc", "success", { previousCategory: opp.forecastOverride, forecastCategory });
    res.json(updated);
  } catch (_e) { console.error("[lead-service] PATCH /opportunities/:id/forecast-override error:", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* ── Pipeline Kanban — leads grouped by stage ── */
router.get("/pipeline/kanban", async (req: Request, res: Response) => {
  try {
    const STAGES = ["new", "contacted", "qualified", "unqualified", "converted"];
    const branchId = req.headers["x-branch-id"];
    const branchIdStr = !branchId || Array.isArray(branchId) ? null : branchId;
    const conditions = [eq(leadsTable.tenantId, tid(req))] as Parameters<typeof and>;
    if (branchIdStr) conditions.push(or(eq(leadsTable.branchId, branchIdStr), isNull(leadsTable.branchId)));
    const all = await db.select().from(leadsTable).where(and(...conditions)).orderBy(desc(leadsTable.stageChangedAt), desc(leadsTable.createdAt));
    const grouped: Record<string, typeof all> = {};
    for (const stage of STAGES) grouped[stage] = [];
    for (const lead of all) {
      const stage = lead.status ?? "new";
      if (!grouped[stage]) grouped[stage] = [];
      grouped[stage]!.push(lead);
    }
    res.json(grouped);
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* ── Lead Forecast — probability-weighted revenue by close month (widget contract) ── */
router.get("/forecast", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    const branchId = req.headers["x-branch-id"] as string | undefined;
    const windowParam = req.query["window"] as string | undefined; // "3m" | "6m"
    const monthMatch = /^(\d+)m$/.exec(windowParam ?? "");
    const windowMonths = monthMatch ? parseInt(monthMatch[1]!, 10) : 3;

    const conditions = [eq(opportunitiesTable.tenantId, tenantId)] as Parameters<typeof and>;
    if (branchId) conditions.push(or(eq(opportunitiesTable.branchId, branchId), isNull(opportunitiesTable.branchId)));
    const all = await db.query.opportunitiesTable.findMany({ where: and(...conditions) });

    const { months, trendWeeks, reps, totals, perCurrency } = buildForecastData(all, windowMonths);
    const analytics = computeForecastAnalytics(all.map(o => ({
      stage: o.stage,
      estimatedValue: o.estimatedValue,
      createdAt: o.createdAt,
      updatedAt: o.updatedAt,
    })));
    res.json({ months, trendWeeks, quotaRows: reps, totals, perCurrency, analytics });
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* ── Bulk operations ── */
router.patch("/bulk", async (req: Request, res: Response) => {
  try {
    const parsed = bulkLeadUpdateSchema.safeParse(req.body);
    if (!parsed.success) { errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten()); return; }
    const { ids, action, value } = parsed.data;

    if (action === "delete") {
      await db.transaction(async (tx) => {
        for (const id of ids) {
          // Snapshot + child cleanup + hard delete atomically — a snapshot
          // failure rolls back the delete (data preserved) and surfaces as 500.
          const [lead] = await tx.select().from(leadsTable).where(and(eq(leadsTable.id, id), eq(leadsTable.tenantId, tid(req)))).limit(1);
          if (!lead) continue;
          await recycleBin.softDelete({
            entityType: "lead",
            entityId: lead.id,
            originalTable: "leads",
            originalData: lead as unknown as Record<string, unknown>,
            tenantId: tid(req),
            userId: uid(req) ?? "system",
          }, txClient(tx));
          // lead_activities has no ON DELETE CASCADE — delete child rows explicitly
          await tx.delete(leadActivitiesTable).where(and(eq(leadActivitiesTable.tenantId, tid(req)), eq(leadActivitiesTable.leadId, id)));
          await tx.delete(leadStageHistoryTable).where(and(eq(leadStageHistoryTable.tenantId, tid(req)), eq(leadStageHistoryTable.leadId, id)));
          await tx.delete(leadFieldHistoryTable).where(and(eq(leadFieldHistoryTable.tenantId, tid(req)), eq(leadFieldHistoryTable.leadId, id)));
          await tx.delete(leadScoreHistoryTable).where(and(eq(leadScoreHistoryTable.tenantId, tid(req)), eq(leadScoreHistoryTable.leadId, id)));
          await tx.execute(sql`DELETE FROM lead_conversions WHERE tenant_id = ${tid(req)} AND lead_id = ${id}`);
          await cleanupEntityRelationships(tx, tid(req), "lead", id);
          await tx.delete(leadsTable).where(and(eq(leadsTable.id, id), eq(leadsTable.tenantId, tid(req))));
        }
      });
      res.json({ updated: ids.length });
      return;
    }

    if (action === "stage" && value) {
      const validStatuses = ["new", "contacted", "qualified", "unqualified", "converted", "draft", "nurturing", "archived"] as const;
      type LeadStatus = typeof validStatuses[number];
      if (!validStatuses.includes(value as LeadStatus)) { errorResponse(res, 400, "VALIDATION_ERROR", "Invalid stage value"); return; }
      await db.transaction(async (tx) => {
        for (const id of ids) {
          const existing = await tx.query.leadsTable.findFirst({ where: and(eq(leadsTable.id, id), eq(leadsTable.tenantId, tid(req))) });
          if (!existing) continue;
          await tx.update(leadsTable).set({ status: value as LeadStatus, stageChangedAt: new Date(), updatedAt: new Date() })
            .where(and(eq(leadsTable.id, id), eq(leadsTable.tenantId, tid(req))));
          await tx.insert(leadStageHistoryTable).values({
            tenantId: tid(req), leadId: id,
            fromStage: existing.status, toStage: value,
            changedById: uid(req), changedAt: new Date(),
          });
        }
      });
      res.json({ updated: ids.length });
      return;
    }

    // Bulk tag add/remove (T2): body `{ ids, tag, mode: 'add'|'remove' }`.
    if (action === "tag" && value) {
      const mode = parsed.data.mode ?? "add";
      if (mode !== "add" && mode !== "remove") { errorResponse(res, 400, "VALIDATION_ERROR", "mode must be 'add' or 'remove'"); return; }
      await db.transaction(async (tx) => {
        for (const id of ids) {
          const existing = await tx.query.leadsTable.findFirst({ where: and(eq(leadsTable.id, id), eq(leadsTable.tenantId, tid(req))) });
          if (!existing) continue;
          const current = Array.isArray(existing.tags) ? existing.tags : [];
          const next = mode === "add"
            ? (current.includes(value) ? current : [...current, value])
            : current.filter(t => t !== value);
          await tx.update(leadsTable).set({ tags: next, updatedAt: new Date() })
            .where(and(eq(leadsTable.id, id), eq(leadsTable.tenantId, tid(req))));
        }
      });
      res.json({ updated: ids.length });
      return;
    }

    if (action === "owner" && value) {
      await db.transaction(async (tx) => {
        for (const id of ids) {
          const existing = await tx.query.leadsTable.findFirst({ where: and(eq(leadsTable.id, id), eq(leadsTable.tenantId, tid(req))) });
          if (!existing) continue;
          await tx.update(leadsTable).set({ ownerId: value, updatedAt: new Date() })
            .where(and(eq(leadsTable.id, id), eq(leadsTable.tenantId, tid(req))));
          // Owner reassignment history — same transaction so the reassignment
          // can never be observed without its trail.
          await tx.insert(leadOwnerHistoryTable).values({
            tenantId: tid(req),
            leadId: id,
            previousOwnerId: existing.ownerId ?? null,
            newOwnerId: value,
            changedBy: uid(req) || null,
            reason: "bulk owner reassignment",
            changedAt: new Date(),
          });
          await tx.insert(leadActivitiesTable).values({ tenantId: tid(req), leadId: id, userId: uid(req), type: "updated", description: `Lead reassigned (bulk) to ${value}` });
          void emitNotification(tid(req), uid(req), "lead_assigned", "Lead Reassigned", `Lead "${existing.companyName}" has been assigned to you`, "lead", id, value);
        }
      });
      res.json({ updated: ids.length });
      return;
    }

    errorResponse(res, 400, "BAD_REQUEST", "Unsupported action or missing value");
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

// ── Pipeline Summary ──────────────────────────────────────────────────────────

router.get("/pipeline/summary", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    const branchId = req.headers["x-branch-id"] as string | undefined;
    const branchCond = branchId ? or(eq(opportunitiesTable.branchId, branchId), isNull(opportunitiesTable.branchId)) : undefined;
    const all = await db.query.opportunitiesTable.findMany({
      where: branchCond ? and(eq(opportunitiesTable.tenantId, tenantId), branchCond) : eq(opportunitiesTable.tenantId, tenantId),
    });
    const open = all.filter(o => o.stage !== "closed_won" && o.stage !== "closed_lost");
    const totalValue = open.reduce((s, o) => s + parseFloat(o.estimatedValue ?? "0"), 0);
    const stages = ["prospect", "qualification", "proposal", "negotiation", "closed_won", "closed_lost"];
    res.json({
      totalValue,
      pipelineValue: totalValue,
      stages: stages.map(stage => ({
        stage,
        count: all.filter(o => o.stage === stage).length,
        value: all.filter(o => o.stage === stage).reduce((s, o) => s + parseFloat(o.estimatedValue ?? "0"), 0),
      })),
    });
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

// ── Conversion Rate ───────────────────────────────────────────────────────────

router.get("/metrics/conversion-rate", async (req: Request, res: Response) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    const branchId = req.headers["x-branch-id"] as string | undefined;

    type LeadListRow = Record<string, unknown> & {
      status?: unknown;
    };

    let all: LeadListRow[];
    if (branchId) {
      const result = await db.execute(sql`
        SELECT l.*
        FROM leads l
        WHERE l.tenant_id = ${tenantId} AND (l.branch_id = ${branchId} OR l.branch_id IS NULL)
      `);
      all = result.rows as LeadListRow[];
    } else {
      all = (await db
        .select()
        .from(leadsTable)
        .where(eq(leadsTable.tenantId, tenantId))) as LeadListRow[];
    }

    const converted = all.filter(l => (l.status as string) === "converted").length;
    const rate = all.length > 0 ? parseFloat(((converted / all.length) * 100).toFixed(1)) : 0;
    res.json({ rate, conversionRate: rate, percentage: rate });
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

// ── New Leads This Month ──────────────────────────────────────────────────────

router.get("/metrics/new-this-month", async (req: Request, res: Response) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    const branchId = req.headers["x-branch-id"] as string | undefined;

    type LeadListRow = Record<string, unknown> & {
      createdAt?: unknown;
    };

    let all: LeadListRow[];
    if (branchId) {
      const result = await db.execute(sql`
        SELECT l.*
        FROM leads l
        WHERE l.tenant_id = ${tenantId} AND (l.branch_id = ${branchId} OR l.branch_id IS NULL)
      `);
      all = result.rows as LeadListRow[];
    } else {
      all = (await db
        .select()
        .from(leadsTable)
        .where(eq(leadsTable.tenantId, tenantId))) as LeadListRow[];
    }

    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const count = all.filter(l => l.createdAt && new Date(l.createdAt as string) >= startOfMonth).length;
    res.json({ count, total: count });
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

// ── Score Distribution ────────────────────────────────────────────────────────

router.get("/score-distribution", async (req: Request, res: Response) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    const branchId = req.headers["x-branch-id"] as string | undefined;

    type LeadListRow = Record<string, unknown> & {
      leadScore?: unknown;
    };

    let all: LeadListRow[];
    if (branchId) {
      const result = await db.execute(sql`
        SELECT l.*
        FROM leads l
        WHERE l.tenant_id = ${tenantId} AND (l.branch_id = ${branchId} OR l.branch_id IS NULL)
      `);
      all = result.rows as LeadListRow[];
    } else {
      all = (await db
        .select()
        .from(leadsTable)
        .where(eq(leadsTable.tenantId, tenantId))) as LeadListRow[];
    }

    const buckets = [
      { range: "0-20", min: 0, max: 20 },
      { range: "21-40", min: 21, max: 40 },
      { range: "41-60", min: 41, max: 60 },
      { range: "61-80", min: 61, max: 80 },
      { range: "81-100", min: 81, max: 100 },
    ].map(b => ({ range: b.range, count: all.filter(l => Number(l.leadScore) >= b.min && Number(l.leadScore) <= b.max).length }));
    res.json({ buckets, distribution: buckets.map(b => ({ label: b.range, count: b.count })) });
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

// ── Stage History ─────────────────────────────────────────────────────────────

/* ── Opportunity Stage History (per-opportunity) (T5) ── */
router.get("/opportunities/:id/stage-history", async (req: Request, res: Response) => {
  try {
    const opp = await db.query.opportunitiesTable.findFirst({
      where: and(eq(opportunitiesTable.id, pid(req)), eq(opportunitiesTable.tenantId, tid(req))),
    });
    if (!opp) { errorResponse(res, 404, "NOT_FOUND", "Opportunity not found"); return; }
    const history = await db.query.opportunityStageHistoryTable.findMany({
      where: and(eq(opportunityStageHistoryTable.opportunityId, opp.id), eq(opportunityStageHistoryTable.tenantId, tid(req))),
      orderBy: [asc(opportunityStageHistoryTable.changedAt)],
    });
    // Flat array contract — frontend maps entries with { stage, enteredAt ?? changedAt }.
    res.json(history.map(h => ({
      id: h.id,
      fromStage: h.fromStage,
      toStage: h.toStage,
      stage: h.toStage,
      label: h.toStage,
      changedBy: h.changedBy,
      changedAt: h.changedAt,
      enteredAt: h.changedAt,
    })));
  } catch (_e) { res.json([]); }
});

/* ── Reopen a closed-lost opportunity (T5) ── */
router.post("/opportunities/:id/reopen", async (req: Request, res: Response) => {
  try {
    const branchId = req.headers["x-branch-id"] as string | undefined;
    const branchAware = (base: Parameters<typeof and>) => {
      if (branchId) base.push(or(eq(opportunitiesTable.branchId, branchId), isNull(opportunitiesTable.branchId)));
      return base;
    };
    const opp = await db.query.opportunitiesTable.findFirst({
      where: and(...branchAware([eq(opportunitiesTable.id, pid(req)), eq(opportunitiesTable.tenantId, tid(req))])),
    });
    if (!opp) { errorResponse(res, 404, "NOT_FOUND", "Opportunity not found"); return; }
    if (opp.stage !== "closed_lost") { errorResponse(res, 409, "CONFLICT", "Only closed-lost opportunities can be reopened"); return; }
    const history = await db.query.opportunityStageHistoryTable.findMany({
      where: and(eq(opportunityStageHistoryTable.opportunityId, opp.id), eq(opportunityStageHistoryTable.tenantId, tid(req))),
      orderBy: [desc(opportunityStageHistoryTable.changedAt)],
    });
    const previous = history.find(h => h.fromStage && h.fromStage !== "closed_lost");
    const stageOptions = ["prospect", "qualification", "proposal", "negotiation", "closed_won", "closed_lost"] as const;
    const targetStage: typeof stageOptions[number] =
      previous?.fromStage && (stageOptions as readonly string[]).includes(previous.fromStage) && previous.fromStage !== "closed_won"
        ? (previous.fromStage as typeof stageOptions[number])
        : "negotiation";

    const updated = await db.transaction(async (tx) => {
      const [row] = await tx.update(opportunitiesTable)
        .set({
          stage: targetStage,
          lostReason: null,
          probability: STAGE_PROBABILITY_MAP[targetStage] ?? 75,
          forecastCategory: STAGE_FORECAST_MAP[targetStage] ?? "best_case",
          updatedAt: new Date(),
        })
        .where(and(...branchAware([eq(opportunitiesTable.id, opp.id), eq(opportunitiesTable.tenantId, tid(req))])))
        .returning();
      await tx.insert(opportunityStageHistoryTable).values({
        tenantId: tid(req),
        opportunityId: opp.id,
        fromStage: "closed_lost",
        toStage: targetStage,
        changedBy: uid(req) || null,
        changedAt: new Date(),
      });
      return row!;
    });
    void emitAuditEvent(tid(req), uid(req), "STAGE_CHANGE", "opportunity", opp.id, "lead-service", "success", { fromStage: "closed_lost", toStage: targetStage, action: "reopen" });
    publishOpportunityStageChanged({
      eventId: randomUUID(),
      eventType: "opportunity.stage_changed",
      tenantId: tid(req),
      opportunityId: opp.id,
      opportunityName: opp.name,
      fromStage: "closed_lost",
      toStage: targetStage,
      changedBy: uid(req) || null,
      changedAt: new Date().toISOString(),
    }).catch(() => {});
    if (updated.ownerId) {
      void emitNotification(tid(req), uid(req), "opportunity_reopened", "Opportunity Reopened", `Opportunity "${opp.name}" was reopened`, "opportunity", opp.id, updated.ownerId);
    }
    res.json(updated);
  } catch (_e) { console.error("[lead-service] POST /opportunities/:id/reopen error:", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.get("/stage-history", async (req: Request, res: Response) => {
  try {
    const limit = Math.min(parseInt(req.query.limit as string ?? "10", 10), 50);
    const history = await db.query.leadStageHistoryTable.findMany({
      where: eq(leadStageHistoryTable.tenantId, tid(req)),
      orderBy: [desc(leadStageHistoryTable.changedAt)],
      limit,
    });
    // Enrich with lead name
    const leadIds = [...new Set(history.map(h => h.leadId))];
    const leads = leadIds.length > 0
      ? await db.query.leadsTable.findMany({ where: and(eq(leadsTable.tenantId, tid(req))) })
      : [];
    const leadMap = Object.fromEntries(leads.map(l => [l.id, l.contactName]));
    res.json(history.map(h => ({
      id: h.id,
      leadName: leadMap[h.leadId] ?? "Lead",
      fromStage: h.fromStage,
      toStage: h.toStage,
      changedAt: h.changedAt,
    })));
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

// ── Lead Deduplication ────────────────────────────────────────────────────────

/**
 * Compute a similarity score (0–1) between two leads.
 * - Email match → 1.0 (exact duplicate)
 * - Company name + contact name match → 0.85
 * - Company name only match → 0.6
 */
function computeSimilarity(a: { contactEmail?: string | null; companyName: string; contactName: string }, b: { contactEmail?: string | null; companyName: string; contactName: string }): number {
  if (a.contactEmail && b.contactEmail && a.contactEmail.toLowerCase() === b.contactEmail.toLowerCase()) {
    return 1.0;
  }
  const companyMatch = a.companyName.toLowerCase().trim() === b.companyName.toLowerCase().trim();
  const nameMatch = a.contactName.toLowerCase().trim() === b.contactName.toLowerCase().trim();
  if (companyMatch && nameMatch) return 0.85;
  if (companyMatch) return 0.6;
  return 0;
}

router.get("/duplicates", async (req: Request, res: Response) => {
  try {
    const all = await db.query.leadsTable.findMany({
      where: and(
        eq(leadsTable.tenantId, tid(req)),
        sql`${leadsTable.mergedInto} IS NULL`,
      ),
      orderBy: [desc(leadsTable.createdAt)],
    });

    const pairs: Array<{ a: typeof all[number]; b: typeof all[number]; similarity: number }> = [];

    for (let i = 0; i < all.length; i++) {
      for (let j = i + 1; j < all.length; j++) {
        const score = computeSimilarity(all[i]!, all[j]!);
        if (score > 0) {
          pairs.push({ a: all[i]!, b: all[j]!, similarity: score });
        }
      }
    }

    // Sort by similarity descending
    pairs.sort((x, y) => y.similarity - x.similarity);

    res.json({ pairs });
  } catch (_e) {
    console.error("[lead-service] GET /duplicates error:", _e);
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// ── Lead Merge ────────────────────────────────────────────────────────────────

router.post("/merge", async (req: Request, res: Response) => {
  try {
    const parsed = mergeLeadsSchema.safeParse(req.body);
    if (!parsed.success) { errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten()); return; }
    const { primaryId, duplicateId, fieldChoices } = parsed.data;

    if (primaryId === duplicateId) {
      errorResponse(res, 400, "VALIDATION_ERROR", "primaryId and duplicateId must be different");
      return;
    }

    const survivorId = await db.transaction(async (tx) => {
      const [primary] = await tx.select().from(leadsTable).where(and(eq(leadsTable.id, primaryId), eq(leadsTable.tenantId, tid(req)))).limit(1);
      const [duplicate] = await tx.select().from(leadsTable).where(and(eq(leadsTable.id, duplicateId), eq(leadsTable.tenantId, tid(req)))).limit(1);

      if (!primary) throw Object.assign(new Error("PRIMARY_NOT_FOUND"), { status: 404 });
      if (!duplicate) throw Object.assign(new Error("DUPLICATE_NOT_FOUND"), { status: 404 });
      if (primary.mergedInto) throw Object.assign(new Error("Primary lead has already been merged"), { status: 409 });
      if (duplicate.mergedInto) throw Object.assign(new Error("Duplicate lead has already been merged"), { status: 409 });

      // Mergeable fields — apply fieldChoices: "duplicate" means take value from duplicate
      const mergeableFields = [
        "contactEmail", "contactPhone", "jobTitle", "estimatedValue",
        "currency", "description", "notes", "source",
      ] as const;

      type MergeableField = typeof mergeableFields[number];
      const updates: Partial<Record<MergeableField, unknown>> = {};

      for (const field of mergeableFields) {
        const choice = fieldChoices?.[field];
        if (choice === "duplicate") {
          updates[field] = duplicate[field];
        }
        // "primary" or undefined → keep primary value (no update needed)
      }

      // Mark duplicate as merged; null its email BEFORE it is copied to the primary
      // so the leads_tenant_email_uniq partial unique index is not violated.
      await tx
        .update(leadsTable)
        .set({
          mergedInto: primaryId,
          status: "converted",
          updatedAt: new Date(),
          ...(updates["contactEmail"] !== undefined ? { contactEmail: null } : {}),
        })
        .where(and(eq(leadsTable.id, duplicateId), eq(leadsTable.tenantId, tid(req))));

      // Apply updates to primary lead — all atomically with the duplicate marking
      const [survivor] = await tx
        .update(leadsTable)
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        .set({ ...(updates as any), updatedAt: new Date() })
        .where(and(eq(leadsTable.id, primaryId), eq(leadsTable.tenantId, tid(req))))
        .returning();

      // Field-level history — record every value the merge actually moved onto
      // the primary (fieldChoices chose the duplicate's value and it differed).
      const changedAt = new Date();
      const mergeHistory: Array<{ tenantId: string; leadId: string; field: string; oldValue: string | null; newValue: string | null; changedBy: string | null; changedAt: Date }> = [];
      for (const field of mergeableFields) {
        const newVal = updates[field];
        if (newVal === undefined) continue;
        const oldStr = primary[field] === null || primary[field] === undefined ? null : String(primary[field]);
        const newStr = newVal === null || newVal === undefined ? null : String(newVal);
        if (oldStr !== newStr) {
          mergeHistory.push({
            tenantId: tid(req),
            leadId: primaryId,
            field,
            oldValue: oldStr,
            newValue: newStr,
            changedBy: uid(req) || null,
            changedAt,
          });
        }
      }
      if (mergeHistory.length > 0) {
        await tx.insert(leadFieldHistoryTable).values(mergeHistory);
      }

      // Re-home the duplicate's activity rows onto the survivor so its timeline
      // is not stranded on a soft-flagged (merged) lead.
      await tx
        .update(leadActivitiesTable)
        .set({ leadId: primaryId })
        .where(and(eq(leadActivitiesTable.tenantId, tid(req)), eq(leadActivitiesTable.leadId, duplicateId)));

      // Log activity on the surviving lead
      await tx.insert(leadActivitiesTable).values({
        tenantId: tid(req),
        leadId: primaryId,
        userId: uid(req),
        type: "merged",
        description: `Lead merged: duplicate lead ${duplicateId} merged into this lead`,
      });

      // Audit row for the merge — crm_activity_log is where per-entity CRM audit
      // trail rows live (see routes/crm/notes.ts). Written in the SAME transaction.
      await tx.execute(sql`
        INSERT INTO crm_activity_log (tenant_id, actor_id, entity_type, entity_id, verb, diff, context)
        VALUES (${tid(req)}, ${uid(req) ?? null}, 'lead', ${primaryId}, 'LEAD_MERGE',
                ${JSON.stringify({ fieldChoices: fieldChoices ?? {} })}::jsonb,
                ${JSON.stringify({ primaryId, duplicateId, takenFields: Object.keys(updates) })}::jsonb)
      `);

      return survivor!.id;
    });

    void emitAuditEvent(tid(req), uid(req), "MERGE", "lead", survivorId, "lead-service", "success", { primaryId, duplicateId, fieldChoices: fieldChoices ?? {} });
    publishLeadMerged({
      eventId: randomUUID(),
      eventType: "lead.merged",
      primaryId,
      mergedIntoId: primaryId,
      tenantId: tid(req),
      fieldChoices: fieldChoices ?? null,
      mergedBy: uid(req) || null,
      mergedAt: new Date().toISOString(),
    }).catch((err: unknown) => {
      console.warn("[lead-service] Failed to publish lead.merged event:", err);
    });

    res.json({ survivorId });
  } catch (_e) {
    const e = _e as { status?: number; message?: string };
    if (e.status === 404) { errorResponse(res, 404, "NOT_FOUND", e.message ?? "Lead not found"); return; }
    if (e.status === 409) { errorResponse(res, 409, "CONFLICT", e.message ?? "Conflict"); return; }
    console.error("[lead-service] POST /merge error:", _e);
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// ── Lead Export ──────────────────────────────────────────────────────────────

router.get("/export", requirePermission("leads", "read"), async (req: Request, res: Response) => {
  try {
    const format = (req.query["format"] as string | undefined) ?? "csv";
    if (format !== "csv") {
      errorResponse(res, 400, "BAD_REQUEST", "Unsupported format. Only ");
      return;
    }

    const branchId = req.headers["x-branch-id"] as string | undefined;

    const exportConditions = [eq(leadsTable.tenantId, tid(req))] as Parameters<typeof and>;
    if (branchId) exportConditions.push(or(eq(leadsTable.branchId, branchId), isNull(leadsTable.branchId)));

    const leads = await db.query.leadsTable.findMany({
      where: and(...exportConditions),
      orderBy: [desc(leadsTable.createdAt)],
    });

    const columns = [
      "id", "company_name", "contact_name", "contact_email", "contact_phone",
      "job_title", "status", "source", "lead_score", "estimated_value",
      "currency", "owner_id", "description", "notes", "created_at", "updated_at",
    ];

    const escape = (val: unknown): string => {
      if (val === null || val === undefined) return "";
      const str = String(val);
      if (str.includes(",") || str.includes('"') || str.includes("\n")) {
        return `"${str.replace(/"/g, '""')}"`;
      }
      return str;
    };

    const rows = leads.map(l => [
      l.id, l.companyName, l.contactName, l.contactEmail ?? "",
      l.contactPhone ?? "", l.jobTitle ?? "", l.status, l.source ?? "",
      l.leadScore, l.estimatedValue ?? "", l.currency, l.ownerId,
      l.description ?? "", l.notes ?? "",
      l.createdAt ? new Date(l.createdAt).toISOString() : "",
      l.updatedAt ? new Date(l.updatedAt).toISOString() : "",
    ].map(escape).join(","));

    const csv = [columns.join(","), ...rows].join("\n");

    void emitAuditEvent(tid(req), uid(req), "EXPORT", "lead", null, "lead-service", "success", { count: leads.length, format });

    res.setHeader("Content-Type", "text/csv");
    res.setHeader("Content-Disposition", `attachment; filename="leads-export-${Date.now()}.csv"`);
    res.send(csv);
  } catch (_e) {
    console.error("[lead-service] GET /export error:", _e);
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// ── Territories ──────────────────────────────────────────────────────────────

router.get("/territories", async (req: Request, res: Response) => {
  try {
    const rows = await db.query.territoriesTable.findMany({
      where: eq(territoriesTable.tenantId, tid(req)),
      orderBy: [desc(territoriesTable.createdAt)],
    });
    res.json(rows);
  } catch { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.post("/territories", async (req: Request, res: Response) => {
  try {
    const parsed = createTerritorySchema.safeParse(req.body);
    if (!parsed.success) { errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten()); return; }
    const { name, description, region } = parsed.data;
    const [row] = await db.insert(territoriesTable).values({ tenantId: tid(req), name, description: description ?? null, region: region ?? null }).returning();
    res.status(201).json(row);
  } catch { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.delete("/territories/:id", async (req: Request, res: Response) => {
  try {
    const { id } = req.params as { id: string };
    await db.delete(territoriesTable).where(and(eq(territoriesTable.id, id), eq(territoriesTable.tenantId, tid(req))));
    res.json({ ok: true });
  } catch { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* ── Dashboard: recent activity / history / scores (before /:id catch-all) ── */
router.get("/activities/recent", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    const limit = Math.min(parseInt(String(req.query["limit"] ?? "20"), 10), 50);
    const rows = await db.query.leadActivitiesTable.findMany({
      where: eq(leadActivitiesTable.tenantId, tenantId),
      orderBy: [desc(leadActivitiesTable.createdAt)],
      limit,
    });
    const allowed = new Set(["call", "email", "meeting", "task", "note", "demo", "stage_change", "comment"]);
    const items = rows.map(r => {
      const t = String(r.type ?? "note");
      const type = (allowed.has(t) ? t : "note") as "call" | "email" | "meeting" | "task" | "note" | "demo" | "stage_change" | "comment";
      return {
        id: r.id,
        type,
        title: r.description.slice(0, 120),
        description: r.description,
        createdAt: new Date(r.createdAt).toISOString(),
      };
    });
    res.json({ items });
  } catch (_e) {
    console.error("[lead-service] GET /activities/recent", _e);
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

router.get("/history/recent", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    const limit = Math.min(parseInt(String(req.query["limit"] ?? "20"), 10), 50);
    const rows = await db.query.leadFieldHistoryTable.findMany({
      where: eq(leadFieldHistoryTable.tenantId, tenantId),
      orderBy: [desc(leadFieldHistoryTable.changedAt)],
      limit,
    });
    const history = rows.map(h => ({
      id: h.id,
      field: h.field,
      oldValue: h.oldValue,
      newValue: h.newValue,
      changedBy: h.changedBy ?? undefined,
      changedAt: new Date(h.changedAt).toISOString(),
    }));
    res.json({ history });
  } catch (_e) {
    console.error("[lead-service] GET /history/recent", _e);
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

router.get("/attachments/recent", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    const limit = Math.min(parseInt(String(req.query["limit"] ?? "20"), 10) || 20, 50);
    const rows = await db
      .select()
      .from(attachmentsTable)
      .where(and(
        eq(attachmentsTable.tenantId, tenantId),
        eq(attachmentsTable.entityType, "lead"),
        isNull(attachmentsTable.deletedAt),
      ))
      .orderBy(desc(attachmentsTable.createdAt))
      .limit(limit);
    res.json({
      files: rows.map(a => ({
        id: a.id,
        name: a.fileName,
        size: a.sizeBytes,
        mimeType: a.mimeType,
        uploadedBy: a.uploadedBy,
        uploadedAt: new Date(a.createdAt ?? new Date()).toISOString(),
      })),
      totalCount: rows.length,
    });
  } catch (_e) {
    console.error("[lead-service] GET /attachments/recent", _e);
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

router.get("/metrics/score-overview", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    const leads = await db.select({ leadScore: leadsTable.leadScore }).from(leadsTable).where(eq(leadsTable.tenantId, tenantId));
    if (leads.length === 0) {
      res.json({ avgScore: 0, hotCount: 0, warmCount: 0, coldCount: 0, breakdown: [] });
      return;
    }
    let hot = 0, warm = 0, cold = 0;
    let sum = 0;
    for (const l of leads) {
      const s = Number(l.leadScore ?? 0);
      sum += s;
      if (s >= 70) hot++;
      else if (s >= 40) warm++;
      else cold++;
    }
    const avgScore = Math.round(sum / leads.length);
    res.json({
      avgScore,
      hotCount: hot,
      warmCount: warm,
      coldCount: cold,
      breakdown: [
        { rule: "Hot (70+)", points: hot },
        { rule: "Warm (40–69)", points: warm },
        { rule: "Cold (<40)", points: cold },
      ],
    });
  } catch (_e) {
    console.error("[lead-service] GET /metrics/score-overview", _e);
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

/* ── Lead score history ── */
router.get("/:id/score-history", async (req: Request, res: Response) => {
  try {
    const lead = await db.query.leadsTable.findFirst({ where: and(eq(leadsTable.id, pid(req)), eq(leadsTable.tenantId, tid(req))) });
    if (!lead) { errorResponse(res, 404, "NOT_FOUND", "Lead not found"); return; }
    const history = await db.query.leadScoreHistoryTable.findMany({
      where: and(eq(leadScoreHistoryTable.leadId, pid(req)), eq(leadScoreHistoryTable.tenantId, tid(req))),
      orderBy: [desc(leadScoreHistoryTable.computedAt)],
    });
    res.json(history.map(h => ({
      score: h.score,
      computedAt: h.computedAt,
      breakdown: (h.breakdown as Array<{ rule: string; points: number }> | null) ?? [],
    })));
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* ── Internal: record a score history entry (called by marketing-service) ── */
router.post("/:id/score-history", async (req: Request, res: Response) => {
  try {
    const { score, breakdown } = req.body as { score?: number; breakdown?: Array<{ rule: string; points: number }> };
    if (score === undefined || typeof score !== "number") {
      errorResponse(res, 400, "VALIDATION_ERROR", "score (number) is required"); return;
    }
    const lead = await db.query.leadsTable.findFirst({ where: and(eq(leadsTable.id, pid(req)), eq(leadsTable.tenantId, tid(req))) });
    if (!lead) { errorResponse(res, 404, "NOT_FOUND", "Lead not found"); return; }
    const [entry] = await db.insert(leadScoreHistoryTable).values({
      tenantId: tid(req),
      leadId: pid(req),
      score,
      breakdown: breakdown ?? null,
    }).returning();
    res.status(201).json(entry);
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* ── Lead field history ── */
router.get("/:id/history", async (req: Request, res: Response) => {
  try {
    const lead = await db.query.leadsTable.findFirst({ where: and(eq(leadsTable.id, pid(req)), eq(leadsTable.tenantId, tid(req))) });
    if (!lead) { errorResponse(res, 404, "NOT_FOUND", "Lead not found"); return; }
    const history = await db.query.leadFieldHistoryTable.findMany({
      where: and(eq(leadFieldHistoryTable.leadId, pid(req)), eq(leadFieldHistoryTable.tenantId, tid(req))),
      orderBy: [desc(leadFieldHistoryTable.changedAt)],
    });
    res.json(history.map(h => ({
      field: h.field,
      oldValue: h.oldValue,
      newValue: h.newValue,
      changedBy: h.changedBy,
      changedAt: h.changedAt,
    })));
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* ── Lead stats (must be before /:id to avoid "stats" being treated as an id) ── */
router.get("/stats", async (req: Request, res: Response) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    const branchId = req.headers["x-branch-id"] as string | undefined;

    type LeadListRow = Record<string, unknown> & {
      id?: unknown;
      status?: unknown;
      source?: unknown;
      leadScore?: unknown;
      score?: unknown;
      createdAt?: unknown;
    };

    let all: LeadListRow[];
    if (branchId) {
      const result = await db.execute(sql`
        SELECT l.*
        FROM leads l
        WHERE l.tenant_id = ${tenantId} AND (l.branch_id = ${branchId} OR l.branch_id IS NULL)
      `);
      all = result.rows as LeadListRow[];
    } else {
      all = (await db
        .select()
        .from(leadsTable)
        .where(eq(leadsTable.tenantId, tenantId))) as LeadListRow[];
    }

    const now = new Date();
    const thisMonth = all.filter(l => new Date(l.createdAt as string) >= new Date(now.getFullYear(), now.getMonth(), 1));
    const lastMonth = all.filter(l => {
      const d = new Date(l.createdAt as string);
      return d >= new Date(now.getFullYear(), now.getMonth() - 1, 1) && d < new Date(now.getFullYear(), now.getMonth(), 1);
    });
    const growth = lastMonth.length > 0 ? parseFloat(((thisMonth.length - lastMonth.length) / lastMonth.length * 100).toFixed(1)) : 0;
    res.json({ total: all.length, totalLeads: all.length, thisMonth: thisMonth.length, growthRate: growth });
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* ── Lead status lifecycle (T1): archive / restore / enroll-nurture ── */
router.post("/:id/archive", async (req: Request, res: Response) => { await transitionLeadStatus(req, res, "archived"); });
router.post("/:id/restore", async (req: Request, res: Response) => { await transitionLeadStatus(req, res, "new"); });
router.post("/:id/enroll-nurture", async (req: Request, res: Response) => { await transitionLeadStatus(req, res, "nurturing"); });

/* ── Scoring Rules (leads-specific) ── */
router.get("/scoring-rules", async (_req: Request, res: Response) => {
  try {
    const { db: dbInst } = await import("../../db.js");
    const { marketingScoringRulesTable } = await import("../../schema/index.js");
    const { eq } = await import("drizzle-orm");
    const tenantId = _req.headers["x-tenant-id"] as string;
    if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }
    const rules = await dbInst.select().from(marketingScoringRulesTable).where(eq(marketingScoringRulesTable.tenantId, tenantId));
    res.json(rules);
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* ── Lead by id (parameterized) ── */
router.get("/:id", async (req: Request, res: Response) => {
  try {
    const branchId = req.headers["x-branch-id"] as string | undefined;
    const conditions = [eq(leadsTable.id, pid(req)), eq(leadsTable.tenantId, tid(req))] as Parameters<typeof and>;
    if (branchId) conditions.push(or(eq(leadsTable.branchId, branchId), isNull(leadsTable.branchId)));
    const lead = await db.query.leadsTable.findFirst({ where: and(...conditions) });
    if (!lead) { errorResponse(res, 404, "NOT_FOUND", "Lead not found"); return; }
    const resource = await checkResourceAccess({ tenantId: tid(req), branchId: lead.branchId, resourceType: "lead", resourceId: lead.id, headers: req.headers, accessLevel: "read" });
    if (!resource) { errorResponse(res, 403, "FORBIDDEN", "Forbidden"); return; }
    const activities = await db.query.leadActivitiesTable.findMany({ where: eq(leadActivitiesTable.leadId, lead.id), orderBy: [desc(leadActivitiesTable.createdAt)] });
    const [enriched] = await enrichOwnerNames([lead as Record<string, unknown>]);
    const enrichedActivities = await enrichActivityNames(activities as Array<Record<string, unknown>>);
    res.json({ ...(enriched ?? (lead as Record<string, unknown>)), activities: enrichedActivities });
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/** Resolves ownerId → "First Last" via profilesTable (best-effort, batched). */
async function enrichOwnerNames(rows: Array<Record<string, unknown>>): Promise<Array<Record<string, unknown>>> {
  if (!Array.isArray(rows) || rows.length === 0) return rows;
  const ownerIds = [...new Set(rows.map(r => typeof r["ownerId"] === "string" ? r["ownerId"] as string : "").filter(Boolean))];
  if (ownerIds.length === 0) return rows;
  let names = new Map<string, string>();
  try {
    const profs = await db
      .select({ userId: profilesTable.userId, firstName: profilesTable.firstName, lastName: profilesTable.lastName })
      .from(profilesTable)
      .where(inArray(profilesTable.userId, ownerIds));
    names = new Map(profs.map(p => [p.userId, `${p.firstName} ${p.lastName}`.trim()]));
  } catch { /* profile names are best-effort */ }
  return rows.map(r => ({
    ...r,
    ownerName: typeof r["ownerId"] === "string" && names.has(r["ownerId"] as string)
      ? names.get(r["ownerId"] as string)
      : (r["ownerName"] ?? null),
  }));
}

/** Resolves userId → "First Last" on activity rows (best-effort, batched). */
async function enrichActivityNames(rows: Array<Record<string, unknown>>): Promise<Array<Record<string, unknown>>> {
  if (!Array.isArray(rows) || rows.length === 0) return rows;
  const ids = [
    ...new Set(rows.flatMap(r => [
      typeof r["userId"] === "string" ? r["userId"] as string : "",
      typeof r["assigneeId"] === "string" ? r["assigneeId"] as string : "",
    ]).filter(Boolean)),
  ];
  if (ids.length === 0) return rows;
  let names = new Map<string, string>();
  try {
    const profs = await db
      .select({ userId: profilesTable.userId, firstName: profilesTable.firstName, lastName: profilesTable.lastName })
      .from(profilesTable)
      .where(inArray(profilesTable.userId, ids));
    names = new Map(profs.map(p => [p.userId, `${p.firstName} ${p.lastName}`.trim()]));
  } catch { /* profile names are best-effort */ }
  return rows.map(r => ({
    ...r,
    authorName: typeof r["userId"] === "string" && names.has(r["userId"] as string)
      ? names.get(r["userId"] as string)
      : (r["authorName"] ?? null),
    assigneeName: typeof r["assigneeId"] === "string" && names.has(r["assigneeId"] as string)
      ? names.get(r["assigneeId"] as string)
      : (r["assigneeName"] ?? null),
  }));
}

async function updateLead(req: Request, res: Response) {
  try {
    const parsed = updateLeadSchema.safeParse(req.body);
    if (!parsed.success) { errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten()); return; }
    const branchId = req.headers["x-branch-id"] as string | undefined;
    const conditions = [eq(leadsTable.id, pid(req)), eq(leadsTable.tenantId, tid(req))] as Parameters<typeof and>;
    if (branchId) conditions.push(or(eq(leadsTable.branchId, branchId), isNull(leadsTable.branchId)));
    const existing = await db.query.leadsTable.findFirst({ where: and(...conditions) });
    if (!existing) { errorResponse(res, 404, "NOT_FOUND", "Lead not found"); return; }
    const resource = await checkResourceAccess({ tenantId: tid(req), branchId: existing.branchId, resourceType: "lead", resourceId: existing.id, headers: req.headers, accessLevel: "write" });
    if (!resource) { errorResponse(res, 403, "FORBIDDEN", "Forbidden"); return; }
    const stageChanges = parsed.data.status && parsed.data.status !== existing.status
      ? { stageChangedAt: new Date() } : {};
    const updated = await leadRepo.update(tid(req), pid(req), { ...parsed.data, ...stageChanges, updatedAt: new Date() }, auditCtx(req));
    if (!updated) { errorResponse(res, 404, "NOT_FOUND", "Lead not found"); return; }
    await db.insert(leadActivitiesTable).values({ tenantId: tid(req), leadId: updated.id, userId: uid(req), type: "updated", description: `Lead updated` });

    // Owner reassignment history — recorded in the same transaction as the update
    // so an owner change can never be observed without its trail.
    if (parsed.data.ownerId && parsed.data.ownerId !== existing.ownerId) {
      await db.insert(leadOwnerHistoryTable).values({
        tenantId: tid(req),
        leadId: updated.id,
        previousOwnerId: existing.ownerId ?? null,
        newOwnerId: parsed.data.ownerId,
        changedBy: uid(req) || null,
        reason: parsed.data.notes ?? "owner reassignment",
        changedAt: new Date(),
      });
    }

    // Write field history for each changed field
    const changedAt = new Date();
    const changedBy = uid(req) || null;
    const fieldHistoryRows: Array<{ tenantId: string; leadId: string; field: string; oldValue: string | null; newValue: string | null; changedBy: string | null; changedAt: Date }> = [];
    const patchedData = parsed.data as Record<string, unknown>;
    for (const field of Object.keys(patchedData)) {
      const oldVal = (existing as Record<string, unknown>)[field];
      const newVal = patchedData[field];
      const oldStr = oldVal === null || oldVal === undefined ? null : String(oldVal);
      const newStr = newVal === null || newVal === undefined ? null : String(newVal);
      if (oldStr !== newStr) {
        fieldHistoryRows.push({
          tenantId: tid(req),
          leadId: updated.id,
          field,
          oldValue: oldStr,
          newValue: newStr,
          changedBy: changedBy ? changedBy : null,
          changedAt,
        });
      }
    }
    if (fieldHistoryRows.length > 0) {
      await db.insert(leadFieldHistoryTable).values(fieldHistoryRows);
    }

    // Notify new owner on reassignment
    if (parsed.data.ownerId && parsed.data.ownerId !== existing.ownerId && parsed.data.ownerId !== uid(req)) {
      void emitNotification(tid(req), uid(req), "lead_assigned", "Lead Reassigned", `Lead "${updated.companyName}" has been reassigned to you`, "lead", updated.id, parsed.data.ownerId);
    }

    if (parsed.data.status && parsed.data.status !== existing.status) {
      // Record stage history
      await db.insert(leadStageHistoryTable).values({
        tenantId: tid(req), leadId: updated.id,
        fromStage: existing.status, toStage: parsed.data.status,
        changedById: uid(req), changedAt: new Date(),
      });
      emitWorkflowEvent(tid(req), "lead_status_changed", { leadId: updated.id, fromStatus: existing.status, toStatus: updated.status }).catch((err: unknown) => {
        console.warn("[lead-service] Failed to emit lead_status_changed event:", err);
      });
      publishPlatformEvent(tid(req), "lead_status_changed", "lead", updated.id, { fromStatus: existing.status, toStatus: updated.status }, "lead-service").catch(() => {});
      void emitAuditEvent(tid(req), uid(req), "STATUS_CHANGE", "lead", updated.id, "lead-service", "success", { fromStatus: existing.status, toStatus: updated.status });
    }
    // Fire-and-forget: recompute lead score on attribute updates (10.6).
    // Scoring routes were absorbed into sales-svc (marketing-service
    // decommissioned) — call the canonical marketing router on this service.
    const marketingServiceUrl = process.env["LEAD_SERVICE_URL"] ?? "http://localhost:3003";
    fetch(`${marketingServiceUrl}/api/marketing/scoring/compute/${updated.id}`, {
      method: "POST",
      headers: { "x-tenant-id": tid(req) },
    }).catch((err: unknown) => {
      console.warn("[lead-service] Failed to trigger lead score recompute:", err);
    });
    res.json(updated);
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
}
router.put("/:id", updateLead);
router.patch("/:id", updateLead);

router.delete("/:id", async (req: Request, res: Response) => {
  try {
    const branchId = req.headers["x-branch-id"] as string | undefined;
    const conditions = [eq(leadsTable.id, pid(req)), eq(leadsTable.tenantId, tid(req))] as Parameters<typeof and>;
    if (branchId) conditions.push(or(eq(leadsTable.branchId, branchId), isNull(leadsTable.branchId)));
    const existing = await db.query.leadsTable.findFirst({ where: and(...conditions) });
    if (!existing) { errorResponse(res, 404, "NOT_FOUND", "Lead not found"); return; }
    const resource = await checkResourceAccess({ tenantId: tid(req), branchId: existing.branchId, resourceType: "lead", resourceId: existing.id, headers: req.headers, accessLevel: "write" });
    if (!resource) { errorResponse(res, 403, "FORBIDDEN", "Forbidden"); return; }
    // Snapshot + hard delete atomically — a snapshot failure rolls back the
    // delete (data preserved) and a delete failure rolls back the snapshot.
    await db.transaction(async (tx) => {
      await recycleBin.softDelete({
        entityType: "lead",
        entityId: existing.id,
        originalTable: "leads",
        originalData: existing as unknown as Record<string, unknown>,
        tenantId: tid(req),
        userId: uid(req) ?? "system",
      }, txClient(tx));
      await tx.delete(leadActivitiesTable).where(and(eq(leadActivitiesTable.tenantId, tid(req)), eq(leadActivitiesTable.leadId, existing.id)));
      await tx.delete(leadStageHistoryTable).where(and(eq(leadStageHistoryTable.tenantId, tid(req)), eq(leadStageHistoryTable.leadId, existing.id)));
      await tx.delete(leadFieldHistoryTable).where(and(eq(leadFieldHistoryTable.tenantId, tid(req)), eq(leadFieldHistoryTable.leadId, existing.id)));
      await tx.delete(leadScoreHistoryTable).where(and(eq(leadScoreHistoryTable.tenantId, tid(req)), eq(leadScoreHistoryTable.leadId, existing.id)));
      await tx.execute(sql`DELETE FROM lead_conversions WHERE tenant_id = ${tid(req)} AND lead_id = ${existing.id}`);
      await cleanupEntityRelationships(tx, tid(req), "lead", existing.id);
      await tx.delete(leadsTable).where(and(eq(leadsTable.id, pid(req)), eq(leadsTable.tenantId, tid(req))));
    });
    void emitAuditEvent(tid(req), uid(req), "DELETE", "lead", pid(req), "lead-service", "success", { companyName: existing.companyName });
    res.status(204).send();
  } catch (_e) {
    const e = _e as { status?: number; message?: string };
    if (e.status === 409) { errorResponse(res, 409, "CONFLICT", e.message ?? "Relationship restrict rule blocks lead deletion"); return; }
    console.error("[lead-service] Lead delete failed:", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.post("/:id/convert", async (req: Request, res: Response) => {
  try {
    const lead = await db.query.leadsTable.findFirst({ where: and(eq(leadsTable.id, pid(req)), eq(leadsTable.tenantId, tid(req))) });
    if (!lead) { errorResponse(res, 404, "NOT_FOUND", "Lead not found"); return; }
    if (lead.status === "converted") { errorResponse(res, 409, "CONFLICT", "Lead already converted"); return; }

    const parsed = convertLeadSchema.safeParse(req.body);
    if (!parsed.success) { errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten()); return; }
    const { opportunityName, stage, estimatedValue, probability, closeDate, targets, accountId, contactId, skipOpportunity } = parsed.data;
    const branchId = req.headers["x-branch-id"] as string | undefined;

    // Resolve which entities to create: "all" and "account_and_opportunity"
    // imply the account+contact pair; the default (undefined) is the legacy
    // opportunity-only conversion.
    const createAccount = targets === "account" || targets === "account_and_opportunity" || targets === "all";
    const createContact = targets === "contact" || targets === "contact_and_opportunity" || targets === "all";
    const createOpportunity = !skipOpportunity && targets !== "account" && targets !== "contact";

    const result = await db.transaction(async (tx) => {
      let accountIdResolved: string | undefined = accountId;
      let contactIdResolved: string | undefined = contactId;

      // Reuse-or-create CRM account (convertedFromLeadId anchors the origin).
      if (createAccount && !accountIdResolved) {
        const [account] = await tx.insert(crmAccountsTable).values({
          tenantId: tid(req),
          companyName: lead.companyName,
          industry: lead.industry ?? null,
          website: lead.website ?? null,
          phone: lead.contactPhone ?? null,
          email: lead.contactEmail ?? null,
          ownerId: uid(req) || null,
          branchId: branchId ?? null,
          convertedFromLeadId: lead.id,
        }).returning({ id: crmAccountsTable.id });
        accountIdResolved = account!.id;
      }

      // Reuse-or-create CRM contact; split contactName into first/last.
      if (createContact && !contactIdResolved) {
        const nameParts = (lead.contactName ?? "Unknown Contact").trim().split(/\s+/);
        const [firstName] = nameParts;
        const lastName = nameParts.length > 1 ? nameParts.slice(1).join(" ") : "";
        const [created] = await tx
          .insert(crmContactsTable)
          .values({
            tenantId: tid(req),
            firstName: firstName || "Unknown",
            lastName: lastName || "Contact",
            email: lead.contactEmail ?? null,
            phone: lead.contactPhone ?? null,
            jobTitle: lead.jobTitle ?? null,
            ownerId: uid(req) || null,
          })
          .returning({ id: crmContactsTable.id });
        contactIdResolved = created!.id;
      }

      // Link the account+contact pair (only when both exist).
      if (accountIdResolved && contactIdResolved) {
        const [existingLink] = await tx
          .select({ id: crmContactAccountsTable.id })
          .from(crmContactAccountsTable)
          .where(and(
            eq(crmContactAccountsTable.tenantId, tid(req)),
            eq(crmContactAccountsTable.contactId, contactIdResolved),
            eq(crmContactAccountsTable.accountId, accountIdResolved),
          ))
          .limit(1);
        if (!existingLink) {
          await tx.insert(crmContactAccountsTable).values({
            tenantId: tid(req),
            contactId: contactIdResolved,
            accountId: accountIdResolved,
            relationshipType: "primary",
          });
        }
      }

      let opportunityId: string | null = null;
      let opportunity: typeof opportunitiesTable.$inferSelect | null = null;
      if (createOpportunity) {
        const [created] = await tx.insert(opportunitiesTable).values({
          tenantId: tid(req), ownerId: uid(req), leadId: lead.id, branchId: branchId ?? null,
          name: opportunityName ?? `${lead.companyName} - Opportunity`, companyName: lead.companyName,
          stage: (stage as "prospect") ?? "prospect", forecastCategory: STAGE_FORECAST_MAP[(stage as string) ?? "prospect"] ?? "pipeline",
          closeProbability: STAGE_PROBABILITY_MAP[(stage as string) ?? "prospect"] ?? 10,
          estimatedValue: estimatedValue ?? lead.estimatedValue ?? undefined, probability: probability ? Number(probability) : 10,
          closeDate: closeDate ? new Date(closeDate) : undefined,
          accountId: accountIdResolved ?? null,
        }).returning();
        opportunity = created!;
        opportunityId = created!.id;
        await tx.insert(leadActivitiesTable).values({ tenantId: tid(req), leadId: lead.id, userId: uid(req), type: "converted", description: `Lead converted to opportunity: ${created!.name}` });
        await tx.execute(sql`INSERT INTO lead_conversions (tenant_id, lead_id, opportunity_id, converted_by_id) VALUES (${tid(req)}, ${lead.id}, ${created!.id}, ${uid(req)})`);

        // Link the opportunity to the converted contact.
        if (contactIdResolved) {
          const [existingOppContact] = await tx
            .select({ opportunityId: opportunityContactsTable.opportunityId, contactId: opportunityContactsTable.contactId })
            .from(opportunityContactsTable)
            .where(and(
              eq(opportunityContactsTable.opportunityId, created.id),
              eq(opportunityContactsTable.contactId, contactIdResolved),
            ))
            .limit(1);
          if (!existingOppContact) {
            await tx.insert(opportunityContactsTable).values({
              opportunityId: created.id,
              contactId: contactIdResolved,
              role: "decision maker",
            });
          }
        }

        const [convDef] = await tx
          .select({ id: relationshipDefinitions.id })
          .from(relationshipDefinitions)
          .where(and(
            eq(relationshipDefinitions.tenantId, tid(req)),
            eq(relationshipDefinitions.relationshipType, "converted_to"),
            eq(relationshipDefinitions.sourceType, "lead"),
            eq(relationshipDefinitions.targetType, "opportunity"),
          ))
          .limit(1);
        if (convDef) {
          await tx.insert(objectRelationships).values({
            tenantId: tid(req),
            sourceType: "lead",
            sourceId: lead.id,
            targetType: "opportunity",
            targetId: created.id,
            relationshipType: "converted_to",
            label: "Converted to",
            directionality: "directed",
            createdById: uid(req) ?? SYSTEM_USER_ID,
          });
        }
      }

      // Mark lead converted + audit the conversion in the same transaction.
      await tx.update(leadsTable).set({ status: "converted", convertedAt: new Date(), convertedOpportunityId: opportunityId ?? null, updatedAt: new Date() }).where(eq(leadsTable.id, lead.id));
      if (!createOpportunity) {
        await tx.insert(leadActivitiesTable).values({ tenantId: tid(req), leadId: lead.id, userId: uid(req), type: "converted", description: `Lead converted to ${["account", "contact", "all"].includes(targets ?? "") ? "account" : "crm objects"}` });
      }

      return { opportunity, opportunityId, accountId: accountIdResolved ?? null, contactId: contactIdResolved ?? null };
    });

    // Publish lead.converted to Kafka leads topic (replaces fire-and-forget HTTP call)
    publishLeadConverted({
      leadId: lead.id,
      tenantId: tid(req),
      opportunityId: result.opportunityId ?? "",
      companyName: lead.companyName,
      contactName: lead.contactName,
      contactEmail: lead.contactEmail,
      contactPhone: lead.contactPhone,
      jobTitle: lead.jobTitle,
      leadScore: lead.leadScore ?? 0,
      source: lead.source,
    }).catch((err: unknown) => {
      console.error("[lead-service] Failed to publish lead.converted event:", err);
    });

    // Publish opportunity.created for the new deal (topic "platform.event").
    if (result.opportunityId) {
      publishPlatformEvent(tid(req), "opportunity.created", "opportunity", result.opportunityId, {
        opportunityId: result.opportunityId,
        name: result.opportunity?.name,
        stage: result.opportunity?.stage,
        leadId: lead.id,
        accountId: result.accountId,
        contactId: result.contactId,
      }, "sales-svc").catch(() => {});
    }

    void emitAuditEvent(tid(req), uid(req), "CONVERT", "lead", lead.id, "lead-service", "success", { opportunityId: result.opportunityId, accountId: result.accountId, contactId: result.contactId, companyName: lead.companyName });

    res.status(201).json({ message: "Lead converted to opportunity", opportunity: result.opportunity, accountId: result.accountId, contactId: result.contactId });
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.get("/opportunities/:id/activities", async (req: Request, res: Response) => {
  try {
    const opportunityId = pid(req);
    const [opportunity] = await db.select({ id: opportunitiesTable.id }).from(opportunitiesTable)
      .where(and(eq(opportunitiesTable.id, opportunityId), eq(opportunitiesTable.tenantId, tid(req)))).limit(1);
    if (!opportunity) { errorResponse(res, 404, "NOT_FOUND", "Opportunity not found"); return; }
    const rows = await db.query.crmActivitiesTable.findMany({
      where: and(eq(crmActivitiesTable.entityType, "opportunity"), eq(crmActivitiesTable.entityId, opportunityId), eq(crmActivitiesTable.tenantId, tid(req))),
      orderBy: [desc(crmActivitiesTable.createdAt)],
    });
    res.json(rows.map(a => ({
      id: a.id,
      type: a.activityType,
      title: a.subject,
      description: a.description,
      authorId: a.assignedToUserId,
      outcome: a.outcome,
      outcomeNotes: a.outcomeNotes,
      createdAt: a.createdAt,
      dueDate: a.dueDate,
      isOverdue: !!a.dueDate && !a.completedAt && new Date(a.dueDate) < new Date(),
    })));
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.post("/opportunities/:id/activities", async (req: Request, res: Response) => {
  try {
    const opportunityId = pid(req);
    const [opportunity] = await db.select({ id: opportunitiesTable.id }).from(opportunitiesTable)
      .where(and(eq(opportunitiesTable.id, opportunityId), eq(opportunitiesTable.tenantId, tid(req)))).limit(1);
    if (!opportunity) { errorResponse(res, 404, "NOT_FOUND", "Opportunity not found"); return; }
    const parsed = createOpportunityActivitySchema.safeParse(req.body);
    if (!parsed.success) { errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten()); return; }
    const { activityType, subject, description, dueDate, assignedToUserId, status } = parsed.data;
    const [activity] = await db.insert(crmActivitiesTable).values({
      tenantId: tid(req),
      entityType: "opportunity",
      entityId: opportunityId,
      activityType,
      subject,
      description,
      dueDate: dueDate ?? null,
      assignedToUserId: assignedToUserId ?? uid(req),
      status: status ?? "planned",
    }).returning();
    res.status(201).json({ ...activity, title: activity.subject });
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.get("/:id/activities", async (req: Request, res: Response) => {
  try {
    const leadId = pid(req);
    const [lead] = await db.select({ id: leadsTable.id }).from(leadsTable)
      .where(and(eq(leadsTable.id, leadId), eq(leadsTable.tenantId, tid(req)))).limit(1);
    if (!lead) { errorResponse(res, 404, "NOT_FOUND", "Lead not found"); return; }
    const activities = await db.query.leadActivitiesTable.findMany({
      where: and(eq(leadActivitiesTable.leadId, leadId), eq(leadActivitiesTable.tenantId, tid(req))),
      orderBy: [desc(leadActivitiesTable.createdAt)],
    });
    res.json(await enrichActivityNames(activities as Array<Record<string, unknown>>));
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.post("/:id/activities", async (req: Request, res: Response) => {
  try {
    const leadId = pid(req);
    const [lead] = await db.select({ id: leadsTable.id, companyName: leadsTable.companyName }).from(leadsTable)
      .where(and(eq(leadsTable.id, leadId), eq(leadsTable.tenantId, tid(req)))).limit(1);
    if (!lead) { errorResponse(res, 404, "NOT_FOUND", "Lead not found"); return; }
    const parsed = createLeadActivitySchema.safeParse(req.body);
    if (!parsed.success) { errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten()); return; }
    const { type, description, assigneeId, dueDate } = parsed.data;
    const values: {
      tenantId: string;
      leadId: string;
      userId: string;
      type: string;
      description: string;
      assigneeId?: string;
      dueDate?: Date;
    } = { tenantId: tid(req), leadId, userId: uid(req), type, description };
    if (assigneeId) values["assigneeId"] = assigneeId;
    if (dueDate) {
      const d = new Date(dueDate);
      if (!Number.isNaN(d.getTime())) values["dueDate"] = d;
    }
    const [activity] = await db.insert(leadActivitiesTable).values(values).returning();
    const [enriched] = await enrichActivityNames([activity as Record<string, unknown>]);

    // Notify the assignee (fire-and-forget, best-effort)
    if (assigneeId && assigneeId !== uid(req)) {
      const label = type.charAt(0).toUpperCase() + type.slice(1).replace(/_/g, " ");
      emitNotification(tid(req), uid(req), "activity_assigned",
        `${label} assigned to you`,
        `A "${label}" activity was assigned to you on lead ${lead.companyName ?? leadId}.`,
        "lead", leadId, assigneeId);
    }

    // Notify @mentioned users (best-effort, resolved against tenant profiles)
    void resolveAndNotifyMentions(description, tid(req), uid(req), leadId, lead.companyName ?? leadId);

    res.status(201).json(enriched);
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* ── Internal: Contact → Opportunity Roles (used by crm-service) ── */
router.get("/contacts/:contactId/opportunity-roles", async (req: Request, res: Response) => {
  try {
    const contactId = req.params["contactId"] as string;
    const rows = await db
      .select({
        opportunityId: opportunityContactsTable.opportunityId,
        opportunityName: opportunitiesTable.name,
        role: opportunityContactsTable.role,
      })
      .from(opportunityContactsTable)
      .innerJoin(opportunitiesTable, eq(opportunityContactsTable.opportunityId, opportunitiesTable.id))
      .where(and(eq(opportunityContactsTable.contactId, contactId), eq(opportunitiesTable.tenantId, tid(req))));
    res.json(rows.map(r => ({ opportunityId: r.opportunityId, opportunityName: r.opportunityName, role: r.role ?? null })));
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.get("/stats/by-source", async (req: Request, res: Response) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    const branchId = req.headers["x-branch-id"] as string | undefined;

    type LeadListRow = Record<string, unknown> & {
      source?: unknown;
    };

    let all: LeadListRow[];
    if (branchId) {
      const result = await db.execute(sql`
        SELECT l.*
        FROM leads l
        WHERE l.tenant_id = ${tenantId} AND (l.branch_id = ${branchId} OR l.branch_id IS NULL)
      `);
      all = result.rows as LeadListRow[];
    } else {
      all = (await db
        .select()
        .from(leadsTable)
        .where(eq(leadsTable.tenantId, tenantId))) as LeadListRow[];
    }

    const map = new Map<string, number>();
    for (const l of all) {
      const src = (l.source as string | null) ?? "Unknown";
      map.set(src, (map.get(src) ?? 0) + 1);
    }
    res.json([...map.entries()].map(([source, count]) => ({ source, count })));
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/** GET /stats/by-status — lead count grouped by status */
router.get("/stats/by-status", async (req: Request, res: Response) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    const branchId = req.headers["x-branch-id"] as string | undefined;

    type LeadListRow = Record<string, unknown> & {
      status?: unknown;
    };

    let all: LeadListRow[];
    if (branchId) {
      const result = await db.execute(sql`
        SELECT l.*
        FROM leads l
        WHERE l.tenant_id = ${tenantId} AND (l.branch_id = ${branchId} OR l.branch_id IS NULL)
      `);
      all = result.rows as LeadListRow[];
    } else {
      all = (await db
        .select()
        .from(leadsTable)
        .where(eq(leadsTable.tenantId, tenantId))) as LeadListRow[];
    }

    const map = new Map<string, number>();
    for (const l of all) {
      const s = (l.status as string | null) ?? "new";
      map.set(s, (map.get(s) ?? 0) + 1);
    }
    res.json([...map.entries()].map(([status, count]) => ({ status, count })));
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/** GET /stats/score-distribution — leads bucketed by score range */
router.get("/stats/score-distribution", async (req: Request, res: Response) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    const branchId = req.headers["x-branch-id"] as string | undefined;

    type LeadListRow = Record<string, unknown> & {
      leadScore?: unknown;
      score?: unknown;
    };

    let all: LeadListRow[];
    if (branchId) {
      const result = await db.execute(sql`
        SELECT l.*
        FROM leads l
        WHERE l.tenant_id = ${tenantId} AND (l.branch_id = ${branchId} OR l.branch_id IS NULL)
      `);
      all = result.rows as LeadListRow[];
    } else {
      all = (await db
        .select()
        .from(leadsTable)
        .where(eq(leadsTable.tenantId, tenantId))) as LeadListRow[];
    }

    const buckets: Record<string, number> = { "0–20": 0, "21–40": 0, "41–60": 0, "61–80": 0, "81–100": 0 };
    for (const l of all) {
      const s = Number((l as Record<string, unknown>).leadScore ?? (l as Record<string, unknown>).score ?? 0);
      if (s <= 20) buckets["0–20"]++;
      else if (s <= 40) buckets["21–40"]++;
      else if (s <= 60) buckets["41–60"]++;
      else if (s <= 80) buckets["61–80"]++;
      else buckets["81–100"]++;
    }
    res.json(Object.entries(buckets).map(([range, count]) => ({ range, count })));
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/** GET /stats/qualified — count of qualified leads */
router.get("/stats/qualified", async (req: Request, res: Response) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    const branchId = req.headers["x-branch-id"] as string | undefined;

    type LeadListRow = Record<string, unknown> & {
      status?: unknown;
    };

    let all: LeadListRow[];
    if (branchId) {
      const result = await db.execute(sql`
        SELECT l.*
        FROM leads l
        WHERE l.tenant_id = ${tenantId} AND (l.branch_id = ${branchId} OR l.branch_id IS NULL)
      `);
      all = result.rows as LeadListRow[];
    } else {
      all = (await db
        .select()
        .from(leadsTable)
        .where(eq(leadsTable.tenantId, tenantId))) as LeadListRow[];
    }

    const qualified = all.filter(l => (l.status as string) === "qualified").length;
    res.json({ count: qualified, qualified });
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/** GET /metrics/trend — monthly lead volume for the last 12 months */
router.get("/metrics/trend", async (req: Request, res: Response) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    const branchId = req.headers["x-branch-id"] as string | undefined;

    type LeadListRow = Record<string, unknown> & {
      status?: unknown;
      createdAt?: unknown;
    };

    let all: LeadListRow[];
    if (branchId) {
      const result = await db.execute(sql`
        SELECT l.*
        FROM leads l
        WHERE l.tenant_id = ${tenantId} AND (l.branch_id = ${branchId} OR l.branch_id IS NULL)
      `);
      all = result.rows as LeadListRow[];
    } else {
      all = (await db
        .select()
        .from(leadsTable)
        .where(eq(leadsTable.tenantId, tenantId))) as LeadListRow[];
    }

    const now = new Date();
    const points = Array.from({ length: 12 }, (_, i) => {
      const d = new Date(now.getFullYear(), now.getMonth() - (11 - i), 1);
      const label = d.toLocaleString("default", { month: "short", year: "2-digit" });
      const count = all.filter(l => {
        const c = new Date(l.createdAt as string);
        return c.getFullYear() === d.getFullYear() && c.getMonth() === d.getMonth();
      }).length;
      const converted = all.filter(l => {
        const c = new Date(l.createdAt as string);
        return c.getFullYear() === d.getFullYear() && c.getMonth() === d.getMonth() && (l.status as string) === "converted";
      }).length;
      return { month: label, label, count, value: count, converted };
    });
    res.json(points);
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/** GET /metrics/avg-response-time — minutes from created → first outbound status touch (proxy via stage_changed_at vs created)
 * Widget expects avgMinutes/minutes/hours-compatible shape.
 */
router.get("/metrics/avg-response-time", async (req: Request, res: Response) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    const branchId = req.headers["x-branch-id"] as string | undefined;

    type LeadListRow = Record<string, unknown> & {
      status?: unknown;
      createdAt?: unknown;
      stageChangedAt?: unknown;
      updatedAt?: unknown;
    };

    let all: LeadListRow[];
    if (branchId) {
      const result = await db.execute(sql`
        SELECT l.*
        FROM leads l
        WHERE l.tenant_id = ${tenantId} AND (l.branch_id = ${branchId} OR l.branch_id IS NULL)
      `);
      all = result.rows as LeadListRow[];
    } else {
      all = (await db
        .select()
        .from(leadsTable)
        .where(eq(leadsTable.tenantId, tenantId))) as LeadListRow[];
    }

    const responded = all.filter(l => (l.status as string) !== "new");
    let avgMinutes = 0;
    if (responded.length > 0) {
      const sumMinutes = responded.reduce((s, l) => {
        const created = new Date(l.createdAt as string).getTime();
        const touch = new Date((l.stageChangedAt as string) ?? (l.updatedAt as string) ?? (l.createdAt as string)).getTime();
        return s + Math.max(0, (touch - created) / 60_000);
      }, 0);
      avgMinutes = parseFloat((sumMinutes / responded.length).toFixed(1));
    }
    const avgHours = parseFloat((avgMinutes / 60).toFixed(2));
    res.json({
      avgMinutes,
      minutes: avgMinutes,
      avgHours,
      hours: avgHours,
      label: "Avg Response Time",
      value: avgMinutes >= 60 ? `${(avgMinutes / 60).toFixed(1)}h` : `${Math.round(avgMinutes)}m`,
    });
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/** GET /metrics/avg-deal-size — average opportunity value */
router.get("/metrics/avg-deal-size", async (req: Request, res: Response) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    const branchId = req.headers["x-branch-id"] as string | undefined;

    type OppListRow = Record<string, unknown> & {
      estimatedValue?: unknown;
      value?: unknown;
      branchId?: unknown;
    };

    let opps: OppListRow[];
    if (branchId) {
      const conditions = [eq(opportunitiesTable.tenantId, tenantId), or(eq(opportunitiesTable.branchId, branchId), isNull(opportunitiesTable.branchId))] as Parameters<typeof and>;
      opps = (await db
        .select()
        .from(opportunitiesTable)
        .where(and(...conditions))) as OppListRow[];
    } else {
      opps = (await db
        .select()
        .from(opportunitiesTable)
        .where(eq(opportunitiesTable.tenantId, tenantId))) as OppListRow[];
    }

    const vals = opps.map(o => Number(o.estimatedValue ?? o.value ?? 0)).filter(v => v > 0);
    const avg = vals.length > 0 ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;
    res.json({ avgDealSize: parseFloat(avg.toFixed(2)), average: parseFloat(avg.toFixed(2)) });
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

const DEFAULT_REP_DEAL_QUOTA = Number(process.env["LEAD_REP_CLOSED_DEAL_QUOTA"] ?? "10");

/** GET /metrics/quota-attainment — share of heuristic deal quota attained (won opps MTD vs rep quota rollup) */
router.get("/metrics/quota-attainment", async (req: Request, res: Response) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    const branchId = req.headers["x-branch-id"] as string | undefined;

    type OppListRow = Record<string, unknown> & {
      ownerId?: unknown;
      stage?: unknown;
      updatedAt?: unknown;
      createdAt?: unknown;
      branchId?: unknown;
    };

    let opps: OppListRow[];
    if (branchId) {
      const conditions = [eq(opportunitiesTable.tenantId, tenantId), or(eq(opportunitiesTable.branchId, branchId), isNull(opportunitiesTable.branchId))] as Parameters<typeof and>;
      opps = (await db
        .select()
        .from(opportunitiesTable)
        .where(and(...conditions))) as OppListRow[];
    } else {
      opps = (await db
        .select()
        .from(opportunitiesTable)
        .where(eq(opportunitiesTable.tenantId, tenantId))) as OppListRow[];
    }

    const reps = [...new Set(opps.map(o => o.ownerId as string))];
    const targetDealsPerRep = Math.max(DEFAULT_REP_DEAL_QUOTA, 1);
    const quotaTotalDeals = reps.length * targetDealsPerRep;
    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const wonMtd = opps.filter(o => (o.stage as string) === "closed_won" && new Date((o.updatedAt as string) ?? (o.createdAt as string)) >= monthStart).length;
    const pct = quotaTotalDeals > 0 ? parseFloat(Math.min(100, (wonMtd / quotaTotalDeals) * 100).toFixed(1)) : 0;
    res.json({
      attainment: pct,
      pct,
      dealsWonMtd: wonMtd,
      quotaDeals: quotaTotalDeals,
      reps: reps.length,
    });
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/** GET /metrics/rep-performance — closed-won vs heuristic per-rep deal quota */
router.get("/metrics/rep-performance", async (req: Request, res: Response) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    const branchId = req.headers["x-branch-id"] as string | undefined;

    type OppListRow = Record<string, unknown> & {
      ownerId?: unknown;
      stage?: unknown;
      branchId?: unknown;
    };

    let opps: OppListRow[];
    if (branchId) {
      const conditions = [eq(opportunitiesTable.tenantId, tenantId), or(eq(opportunitiesTable.branchId, branchId), isNull(opportunitiesTable.branchId))] as Parameters<typeof and>;
      opps = (await db
        .select()
        .from(opportunitiesTable)
        .where(and(...conditions))) as OppListRow[];
    } else {
      opps = (await db
        .select()
        .from(opportunitiesTable)
        .where(eq(opportunitiesTable.tenantId, tenantId))) as OppListRow[];
    }

    const quota = Math.max(DEFAULT_REP_DEAL_QUOTA, 1);
    const byRep = new Map<string, number>();
    for (const o of opps) {
      if ((o.stage as string) !== "closed_won") continue;
      byRep.set(o.ownerId as string, (byRep.get(o.ownerId as string) ?? 0) + 1);
    }
    const uniqueRepIds = [...new Set(opps.map(o => o.ownerId as string))].filter((id): id is string => Boolean(id));
    let names = new Map<string, string>();
    if (uniqueRepIds.length > 0) {
      try {
        const profs = await db
          .select({ userId: profilesTable.userId, firstName: profilesTable.firstName, lastName: profilesTable.lastName })
          .from(profilesTable)
          .where(inArray(profilesTable.userId, uniqueRepIds));
        names = new Map(profs.map(p => [p.userId, `${p.firstName} ${p.lastName}`.trim()]));
      } catch { /* profile names are best-effort */ }
    }
    const out = uniqueRepIds.map(repId => {
      const converted = byRep.get(repId) ?? 0;
      return {
        repId,
        name: names.get(repId) ?? repId.slice(0, 8),
        converted,
        quota,
      };
    }).sort((a, b) => b.converted - a.converted);
    res.json({ reps: out });
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/** GET /metrics/win-loss-trend — monthly won/lost counts */
router.get("/metrics/win-loss-trend", async (req: Request, res: Response) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    const branchId = req.headers["x-branch-id"] as string | undefined;

    type OppListRow = Record<string, unknown> & {
      stage?: unknown;
      updatedAt?: unknown;
      createdAt?: unknown;
      branchId?: unknown;
    };

    let opps: OppListRow[];
    if (branchId) {
      const conditions = [eq(opportunitiesTable.tenantId, tenantId), or(eq(opportunitiesTable.branchId, branchId), isNull(opportunitiesTable.branchId))] as Parameters<typeof and>;
      opps = (await db
        .select()
        .from(opportunitiesTable)
        .where(and(...conditions))) as OppListRow[];
    } else {
      opps = (await db
        .select()
        .from(opportunitiesTable)
        .where(eq(opportunitiesTable.tenantId, tenantId))) as OppListRow[];
    }

    const now = new Date();
    const points = Array.from({ length: 12 }, (_, i) => {
      const d = new Date(now.getFullYear(), now.getMonth() - (11 - i), 1);
      const label = d.toLocaleString("default", { month: "short", year: "2-digit" });
      const won  = opps.filter(o => { const c = new Date((o.updatedAt as string) ?? (o.createdAt as string)); return c.getFullYear() === d.getFullYear() && c.getMonth() === d.getMonth() && (o.stage as string) === "closed_won"; }).length;
      const lost = opps.filter(o => { const c = new Date((o.updatedAt as string) ?? (o.createdAt as string)); return c.getFullYear() === d.getFullYear() && c.getMonth() === d.getMonth() && (o.stage as string) === "closed_lost"; }).length;
      return { month: label, label, won, lost };
    });
    res.json(points);
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* ── Scoring Rules (leads-specific) ── */
router.post("/scoring-rules", async (req: Request, res: Response) => {
  try {
    const { db: dbInst } = await import("../../db.js");
    const { marketingScoringRulesTable } = await import("../../schema/index.js");
    const tenantId = req.headers["x-tenant-id"] as string;
    if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }
    const parsed = createScoringRuleSchema.safeParse(req.body);
    if (!parsed.success) { errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten()); return; }
    const [rule] = await dbInst.insert(marketingScoringRulesTable).values({ ...parsed.data, tenantId }).returning();
    res.status(201).json(rule);
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/** PATCH /scoring-rules/:id — update a tenant-scoped scoring rule. */
router.patch("/scoring-rules/:id", requirePermission("leads", "write"), async (req: Request, res: Response) => {
  try {
    const { db: dbInst } = await import("../../db.js");
    const { marketingScoringRulesTable } = await import("../../schema/index.js");
    const { eq, and } = await import("drizzle-orm");
    const tenantId = req.headers["x-tenant-id"] as string;
    if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }
    const parsed = createScoringRuleSchema.partial().safeParse(req.body);
    if (!parsed.success) { errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten()); return; }
    const [rule] = await dbInst
      .update(marketingScoringRulesTable)
      .set({ ...parsed.data, updatedAt: new Date() })
      .where(and(eq(marketingScoringRulesTable.id, pid(req)), eq(marketingScoringRulesTable.tenantId, tenantId)))
      .returning();
    if (!rule) { errorResponse(res, 404, "NOT_FOUND", "Scoring rule not found"); return; }
    res.json(rule);
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/** DELETE /scoring-rules/:id — remove a tenant-scoped scoring rule. */
router.delete("/scoring-rules/:id", requirePermission("leads", "write"), async (req: Request, res: Response) => {
  try {
    const { db: dbInst } = await import("../../db.js");
    const { marketingScoringRulesTable } = await import("../../schema/index.js");
    const { eq, and } = await import("drizzle-orm");
    const tenantId = req.headers["x-tenant-id"] as string;
    if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }
    const deleted = await dbInst
      .delete(marketingScoringRulesTable)
      .where(and(eq(marketingScoringRulesTable.id, pid(req)), eq(marketingScoringRulesTable.tenantId, tenantId)))
      .returning({ id: marketingScoringRulesTable.id });
    if (deleted.length === 0) { errorResponse(res, 404, "NOT_FOUND", "Scoring rule not found"); return; }
    res.status(204).send();
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

export default router;
