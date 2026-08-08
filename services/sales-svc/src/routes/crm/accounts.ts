import { Router } from "express";
import { z } from "zod";
import { eq, and, gte, desc, gt, asc, sql, count, or, isNull, lt, inArray } from "drizzle-orm";
import { db, pool } from "../../db.js";
import { crmAccountsTable, crmContactAccountsTable, crmActivitiesTable, crmAccountHealthScoresTable, accountTeamTable, accountHealthHistoryTable, crmNpsSurveysTable, crmContactsTable, opportunitiesTable, crmMeetingsTable, emailMessagesTable, quotationsTable } from "../../schema/index.js";
import { objectRelationships, relationshipDefinitions, attachmentsTable, configCustomFieldValuesTable, crmAccountOwnerHistoryTable } from "@workspace/db/schema";
import { levenshtein } from "../../utils/levenshtein.js";
import { autoAssignTerritory } from "./territories.js";
import { checkOptimisticLock, buildConflictResponse } from "../../../../shared/optimisticLock.js";
import { emitAuditEvent, publishPlatformEvent } from "../../../../shared/createService.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";
import { internalAuthHeaders } from "@Opseron/shared/middleware/requireInternalToken.js";
import { RecycleBinService } from "@Opseron/shared/lifecycle/RecycleBinService.js";
import { txClient } from "../../utils/txClient.js";
import { publishAccountCreated } from "../../kafka/producer.js";

const TICKET_SERVICE_URL = process.env["TICKET_SERVICE_URL"] ?? "http://localhost:3007";
const COMMERCE_SERVICE_URL = process.env["COMMERCE_SERVICE_URL"] ?? "http://localhost:3003";
const FINANCE_SERVICE_URL = process.env["FINANCE_SERVICE_URL"] ?? "http://localhost:3015";
const MARKETING_SERVICE_URL = process.env["MARKETING_SERVICE_URL"] ?? "http://localhost:3003";
const WORKFLOW_SERVICE_URL = process.env["WORKFLOW_SERVICE_URL"] ?? "http://localhost:3007";
const PROJECT_SERVICE_URL = process.env["PROJECT_SERVICE_URL"] ?? "http://localhost:3007";
const SERVICE_SERVICE_URL = process.env["SERVICE_SERVICE_URL"] ?? "http://localhost:3028";

export const accountsRouter = Router();

const recycleBin = new RecycleBinService(pool);

type TxLike = Pick<typeof db, "select" | "delete" | "insert">;

/** Enforce relationship definition cascade semantics on account delete. */
async function cleanupAccountRelationships(tx: TxLike, tenantId: string, accountId: string): Promise<void> {
  const entityType = "account";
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
          and(eq(objectRelationships.sourceType, entityType), eq(objectRelationships.sourceId, accountId)),
          and(eq(objectRelationships.targetType, entityType), eq(objectRelationships.targetId, accountId)),
        ),
      ))
      .limit(1);
    if (edge) throw Object.assign(new Error(`Account has restricted ${d.relationshipType} relationships`), { status: 409 });
  }
  await tx.delete(objectRelationships).where(and(
    eq(objectRelationships.tenantId, tenantId),
    or(
      and(eq(objectRelationships.sourceType, entityType), eq(objectRelationships.sourceId, accountId)),
      and(eq(objectRelationships.targetType, entityType), eq(objectRelationships.targetId, accountId)),
    ),
  ));
}

const accountAddressSchema = z.object({
  label: z.string().optional(),
  street: z.string().optional(),
  city: z.string().optional(),
  state: z.string().optional(),
  postalCode: z.string().optional(),
  country: z.string().optional(),
});

const createAccountSchema = z.object({
  companyName: z.string().min(1),
  industry: z.string().optional(),
  sizeTier: z.enum(["small", "medium", "large", "enterprise"]).optional(),
  website: z.string().optional(),
  billingAddress: z.string().optional(),
  ownerId: z.string().uuid().optional(),
  segments: z.array(z.string()).optional(),
  taxId: z.string().optional(),
  creditLimit: z.coerce.number().min(0).optional().transform((v) => (v === undefined ? undefined : String(v))),
  preferredCurrency: z.string().optional(),
  paymentTerms: z.string().optional(),
  phone: z.string().optional(),
  email: z.string().email().optional(),
  addresses: z.array(accountAddressSchema).optional(),
});

const patchAccountSchema = createAccountSchema.partial();

const mergeAccountSchema = z.object({
  primaryId: z.string().uuid(),
  duplicateId: z.string().uuid(),
  fieldChoices: z.record(z.enum(["primary", "duplicate"])).optional(),
});

// GET /accounts/duplicates — fuzzy name matching (Levenshtein ≤ 2)
accountsRouter.get("/duplicates", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const accounts = await db
    .select({
      id: crmAccountsTable.id,
      companyName: crmAccountsTable.companyName,
      industry: crmAccountsTable.industry,
      website: crmAccountsTable.website,
      sizeTier: crmAccountsTable.sizeTier,
      createdAt: crmAccountsTable.createdAt,
    })
    .from(crmAccountsTable)
    .where(eq(crmAccountsTable.tenantId, tenantId))
    .limit(1000);

  if (accounts.length < 2) return res.json({ duplicates: [] });

  const duplicates: { account1: typeof accounts[0]; account2: typeof accounts[0]; distance: number }[] = [];

  for (let i = 0; i < accounts.length; i++) {
    for (let j = i + 1; j < accounts.length; j++) {
      const a = accounts[i]!;
      const b = accounts[j]!;
      const nameA = a.companyName.toLowerCase().trim();
      const nameB = b.companyName.toLowerCase().trim();
      const distance = levenshtein(nameA, nameB);
      if (distance <= 2) {
        duplicates.push({ account1: a, account2: b, distance });
      }
    }
  }

  return res.json({ duplicates });
});

// ── Merge helpers ─────────────────────────────────────────────────────────────

/**
 * Repoint generic (entity_type, entity_id) child rows from `fromId` to `toId`.
 * Rows that would collide with an existing `toId` link are dropped first —
 * equivalent of ON CONFLICT DO NOTHING without a unique constraint.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function repointEntityLinks(tx: any, table: any, tenantId: string, entityType: string, fromId: string, toId: string): Promise<number> {
  const rows = await tx
    .select({ id: table.id, entityId: table.entityId })
    .from(table)
    .where(and(
      eq(table.tenantId, tenantId),
      eq(table.entityType, entityType),
      eq(table.entityId, fromId),
    ));
  if (rows.length === 0) return 0;

  const existing = await tx
    .select({ entityId: table.entityId })
    .from(table)
    .where(and(
      eq(table.tenantId, tenantId),
      eq(table.entityType, entityType),
      eq(table.entityId, toId),
    ));
  const existingIds = new Set(existing.map((r: { entityId: string }) => r.entityId));
  const toDrop = rows.filter((r: { entityId: string }) => existingIds.has(r.entityId)).map((r: { id: string }) => r.id);
  if (toDrop.length > 0) {
    await tx.delete(table).where(inArray(table.id, toDrop));
  }

  const updated = await tx
    .update(table)
    .set({ entityId: toId })
    .where(and(
      eq(table.tenantId, tenantId),
      eq(table.entityType, entityType),
      eq(table.entityId, fromId),
    ))
    .returning({ id: table.id });
  return updated.length;
}

/**
 * Repoint objectRelationships edges that reference `fromId` (as the given
 * entity type's source or target) to `toId`. An identical edge already pointing
 * at `toId` is dropped first (dedupe).
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function repointObjectRelationships(tx: any, tenantId: string, entityType: string, fromId: string, toId: string): Promise<number> {
  const edges = await tx
    .select()
    .from(objectRelationships)
    .where(and(
      eq(objectRelationships.tenantId, tenantId),
      or(
        and(eq(objectRelationships.sourceType, entityType), eq(objectRelationships.sourceId, fromId)),
        and(eq(objectRelationships.targetType, entityType), eq(objectRelationships.targetId, fromId)),
      ),
    ));

  let count = 0;
  for (const edge of edges) {
    const sourceId = edge.sourceId === fromId ? toId : edge.sourceId;
    const targetId = edge.targetId === fromId ? toId : edge.targetId;

    const [clash] = await tx
      .select({ id: objectRelationships.id })
      .from(objectRelationships)
      .where(and(
        eq(objectRelationships.tenantId, tenantId),
        eq(objectRelationships.relationshipType, edge.relationshipType),
        eq(objectRelationships.sourceType, edge.sourceType),
        eq(objectRelationships.sourceId, sourceId),
        eq(objectRelationships.targetType, edge.targetType),
        eq(objectRelationships.targetId, targetId),
      ))
      .limit(1);
    if (clash) {
      await tx.delete(objectRelationships).where(eq(objectRelationships.id, edge.id));
      continue;
    }

    if (edge.sourceId === fromId) {
      await tx.update(objectRelationships).set({ sourceId: toId }).where(eq(objectRelationships.id, edge.id));
    } else {
      await tx.update(objectRelationships).set({ targetId: toId }).where(eq(objectRelationships.id, edge.id));
    }
    count++;
  }
  return count;
}

// POST /accounts/merge — reassign all related records to primary, soft-flag duplicate
accountsRouter.post("/merge", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = mergeAccountSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const { primaryId, duplicateId, fieldChoices } = parsed.data;

  if (primaryId === duplicateId) {
    return errorResponse(res, 400, "VALIDATION_ERROR", "primaryId and duplicateId must be different");
  }

  const userId = (req.headers["x-user-id"] as string | undefined) ?? "system";

  let result: {
    contacts: number; activities: number; relationships: number; opportunities: number;
    attachments: number; customFieldValues: number; team: number; healthScores: number; nps: number;
  };
  try {
    result = await db.transaction(async (tx) => {
      // Validate both accounts exist, belong to tenant, and are not already merged
      const [primary] = await tx
        .select()
        .from(crmAccountsTable)
        .where(and(eq(crmAccountsTable.id, primaryId), eq(crmAccountsTable.tenantId, tenantId)));

      if (!primary) throw Object.assign(new Error("PRIMARY_NOT_FOUND"), { status: 404 });
      if (primary.isDeleted || primary.mergedInto) throw Object.assign(new Error("PRIMARY_MERGED"), { status: 409 });

      const [duplicate] = await tx
        .select()
        .from(crmAccountsTable)
        .where(and(eq(crmAccountsTable.id, duplicateId), eq(crmAccountsTable.tenantId, tenantId)));

      if (!duplicate) throw Object.assign(new Error("DUPLICATE_NOT_FOUND"), { status: 404 });
      if (duplicate.isDeleted || duplicate.mergedInto) throw Object.assign(new Error("ALREADY_MERGED"), { status: 409 });

      // Apply field choices — fieldChoices[field] = "duplicate" means take value from duplicate
      if (fieldChoices) {
        const updates: Record<string, unknown> = { updatedAt: new Date() };
        for (const [field, src] of Object.entries(fieldChoices)) {
          const from = src === "duplicate" ? duplicate : primary;
          const val = (from as unknown as Record<string, unknown>)[field];
          if (val !== undefined) updates[field] = val;
        }
        if (Object.keys(updates).length > 0) {
          await tx.update(crmAccountsTable).set(updates as never).where(eq(crmAccountsTable.id, primaryId));
        }
      }

      // ── Child records: duplicate → primary ───────────────────────────────

      // Contact-account junction (dedupe: drop duplicate links already on primary)
      const dupeContactRows = await tx
        .select({ contactId: crmContactAccountsTable.contactId })
        .from(crmContactAccountsTable)
        .where(and(eq(crmContactAccountsTable.accountId, duplicateId), eq(crmContactAccountsTable.tenantId, tenantId)));
      const primaryContactRows = await tx
        .select({ contactId: crmContactAccountsTable.contactId })
        .from(crmContactAccountsTable)
        .where(and(eq(crmContactAccountsTable.accountId, primaryId), eq(crmContactAccountsTable.tenantId, tenantId)));
      const primaryContactSet = new Set(primaryContactRows.map((c) => c.contactId));
      const dupContactDrop = dupeContactRows.filter((c) => primaryContactSet.has(c.contactId)).map((c) => c.contactId);
      if (dupContactDrop.length > 0) {
        await tx.delete(crmContactAccountsTable).where(
          and(eq(crmContactAccountsTable.accountId, duplicateId), inArray(crmContactAccountsTable.contactId, dupContactDrop)),
        );
      }
      const updatedContacts = await tx
        .update(crmContactAccountsTable)
        .set({ accountId: primaryId })
        .where(and(eq(crmContactAccountsTable.accountId, duplicateId), eq(crmContactAccountsTable.tenantId, tenantId)))
        .returning();

      // Activities (incl. notes stored as activity rows)
      const updatedActivities = await tx
        .update(crmActivitiesTable)
        .set({ entityId: primaryId, updatedAt: new Date() })
        .where(and(
          eq(crmActivitiesTable.entityId, duplicateId),
          eq(crmActivitiesTable.entityType, "account"),
          eq(crmActivitiesTable.tenantId, tenantId),
        ))
        .returning();

      // Opportunities (deals)
      const updatedOpportunities = await tx
        .update(opportunitiesTable)
        .set({ accountId: primaryId })
        .where(and(eq(opportunitiesTable.accountId, duplicateId), eq(opportunitiesTable.tenantId, tenantId)))
        .returning();

      // Generic entity-linked records (files/attachments + custom field values)
      const attachments = await repointEntityLinks(tx, attachmentsTable, tenantId, "account", duplicateId, primaryId);
      const customFieldValues = await repointEntityLinks(tx, configCustomFieldValuesTable, tenantId, "account", duplicateId, primaryId);

      // Object relationships (dedupe on identical edge)
      const relationships = await repointObjectRelationships(tx, tenantId, "account", duplicateId, primaryId);

      // Account team (dedupe on (accountId, userId))
      const teamRows = await tx
        .select({ userId: accountTeamTable.userId })
        .from(accountTeamTable)
        .where(eq(accountTeamTable.accountId, duplicateId));
      const primaryTeamRows = await tx
        .select({ userId: accountTeamTable.userId })
        .from(accountTeamTable)
        .where(eq(accountTeamTable.accountId, primaryId));
      const primaryTeamSet = new Set(primaryTeamRows.map((t) => t.userId));
      const teamDrop = teamRows.filter((t) => primaryTeamSet.has(t.userId)).map((t) => t.userId);
      if (teamDrop.length > 0) {
        await tx.delete(accountTeamTable).where(and(eq(accountTeamTable.accountId, duplicateId), inArray(accountTeamTable.userId, teamDrop)));
      }
      const updatedTeam = await tx
        .update(accountTeamTable)
        .set({ accountId: primaryId })
        .where(eq(accountTeamTable.accountId, duplicateId))
        .returning();

      // Health score — unique per account: keep primary's, else move duplicate's
      const [primaryHealth] = await tx
        .select({ id: crmAccountHealthScoresTable.id })
        .from(crmAccountHealthScoresTable)
        .where(and(eq(crmAccountHealthScoresTable.accountId, primaryId), eq(crmAccountHealthScoresTable.tenantId, tenantId)))
        .limit(1);
      const [dupeHealth] = await tx
        .select({ id: crmAccountHealthScoresTable.id })
        .from(crmAccountHealthScoresTable)
        .where(and(eq(crmAccountHealthScoresTable.accountId, duplicateId), eq(crmAccountHealthScoresTable.tenantId, tenantId)))
        .limit(1);
      let healthScores = 0;
      if (dupeHealth) {
        if (primaryHealth) {
          await tx.delete(crmAccountHealthScoresTable).where(eq(crmAccountHealthScoresTable.id, dupeHealth.id));
        } else {
          await tx.update(crmAccountHealthScoresTable).set({ accountId: primaryId }).where(eq(crmAccountHealthScoresTable.id, dupeHealth.id));
          healthScores = 1;
        }
      }

      // NPS surveys
      const updatedNps = await tx
        .update(crmNpsSurveysTable)
        .set({ accountId: primaryId })
        .where(and(eq(crmNpsSurveysTable.accountId, duplicateId), eq(crmNpsSurveysTable.tenantId, tenantId)))
        .returning();

      // Soft-flag the duplicate — never hard-delete (recycle-bin semantics preserved)
      await tx
        .update(crmAccountsTable)
        .set({ isDeleted: true, deletedAt: new Date(), mergedInto: primaryId, updatedAt: new Date() })
        .where(eq(crmAccountsTable.id, duplicateId));

      return {
        contacts: updatedContacts.length,
        activities: updatedActivities.length,
        relationships,
        opportunities: updatedOpportunities.length,
        attachments,
        customFieldValues,
        team: updatedTeam.length,
        healthScores,
        nps: updatedNps.length,
      };
    });
  } catch (err: unknown) {
    const e = err as { status?: number; message?: string };
    if (e.status === 404) return errorResponse(res, 404, "NOT_FOUND", e.message ?? "Not found");
    if (e.status === 409) return errorResponse(res, 409, "CONFLICT", e.message ?? "Conflict");
    throw err;
  }

  void emitAuditEvent(tenantId, userId, "MERGE", "crm_account", primaryId, "crm-service", "success", { primaryId, duplicateId, mergedCount: result });
  void publishPlatformEvent(tenantId, "account.merged", "account", primaryId, { primaryId, duplicateId, mergedCount: result }, userId).catch(() => {});

  return res.json({ success: true, primaryId, mergedCount: result });
});

// GET /accounts
accountsRouter.get("/", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const branchId = req.headers["x-branch-id"];
  const branchIdStr = !branchId || Array.isArray(branchId) ? null : branchId;
  const { cursor, limit = "50" } = req.query as Record<string, string | undefined>;
  const limitNum = Math.min(200, Math.max(1, parseInt(limit ?? "50", 10) || 50));

  const conditions = [eq(crmAccountsTable.tenantId, tenantId)] as Parameters<typeof and>;
  if (branchIdStr) conditions.push(or(eq(crmAccountsTable.branchId, branchIdStr), isNull(crmAccountsTable.branchId)));
  if (cursor) conditions.push(gt(crmAccountsTable.id, cursor));

  const accounts = await db
    .select()
    .from(crmAccountsTable)
    .where(and(...conditions))
    .orderBy(asc(crmAccountsTable.id))
    .limit(limitNum);

  const nextCursor = accounts.length === limitNum ? (accounts.at(-1)?.id ?? null) : null;
  return res.json({ items: accounts, nextCursor });
});

// POST /accounts
accountsRouter.post("/", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = createAccountSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const branchId = req.headers["x-branch-id"];
  const branchIdStr = !branchId || Array.isArray(branchId) ? null : branchId;

  const existing = await db
    .select({ id: crmAccountsTable.id })
    .from(crmAccountsTable)
    .where(and(eq(crmAccountsTable.tenantId, tenantId), sql`LOWER(${crmAccountsTable.companyName}) = LOWER(${parsed.data.companyName})`))
    .limit(1);
  if (existing.length > 0) return errorResponse(res, 409, "CONFLICT", `An account with company name "${parsed.data.companyName}" already exists`);

  const [account] = await db
    .insert(crmAccountsTable)
    .values({ ...parsed.data, tenantId, branchId: branchIdStr })
    .returning();

  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "CREATE", "crm_account", account!.id, "crm-service", "success", { companyName: account!.companyName });

  // Publish account.created so downstream consumers (finance customer master,
  // notifications) react to new accounts (P3.6.1 gap — previously silent).
  void publishAccountCreated({
    tenantId,
    accountId: account!.id,
    companyName: account!.companyName,
    industry: account!.industry ?? null,
    ownerId: account!.ownerId ?? null,
    createdById: req.headers["x-user-id"] as string ?? null,
  });

  // Auto-assign territory based on rules (fire-and-forget on error)
  try {
    const territoryId = await autoAssignTerritory(tenantId, account!);
    if (territoryId) {
      const [updated] = await db
        .update(crmAccountsTable)
        .set({ territoryId, updatedAt: new Date() })
        .where(eq(crmAccountsTable.id, account!.id))
        .returning();
      return res.status(201).json(updated);
    }
  } catch {
    // non-blocking — territory assignment failure should not fail account creation
  }

  return res.status(201).json(account);
});

// GET /accounts/:id — get single account
accountsRouter.get("/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const [account] = await db
    .select()
    .from(crmAccountsTable)
    .where(and(eq(crmAccountsTable.id, req.params.id as string), eq(crmAccountsTable.tenantId, tenantId)));

  if (!account) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  return res.json(account);
});

// GET /accounts/pipeline/summary — MUST be registered before "/:id" so it is not
// intercepted as an account id lookup.
accountsRouter.get("/pipeline/summary", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const leadUrl = process.env["LEAD_SERVICE_URL"] ?? "http://localhost:3003";
  try {
    const response = await fetch(`${leadUrl}/api/leads/opportunities`, { headers: { "x-tenant-id": tenantId } });
    if (!response.ok) {
      return res.json({ totalPipelineValue: 0, weightedPipelineValue: 0, avgDealSize: 0, avgCycleTimeDays: 0 });
    }
    const payload = await response.json() as { opportunities?: Array<Record<string, unknown>> } | Array<Record<string, unknown>>;
    const opportunities = Array.isArray(payload) ? payload : (payload.opportunities ?? []);
    const active = opportunities.filter((opp) => {
      const stage = String(opp.stage ?? "");
      return stage !== "closed_won" && stage !== "closed_lost";
    });
    const totalPipelineValue = active.reduce((sum, opp) => sum + Number(opp.estimatedValue ?? 0), 0);
    const weightedPipelineValue = active.reduce((sum, opp) => sum + (Number(opp.estimatedValue ?? 0) * Number(opp.probability ?? opp.closeProbability ?? 0) / 100), 0);
    const avgDealSize = active.length > 0 ? totalPipelineValue / active.length : 0;
    const closedWonLast90 = opportunities.filter((opp) => {
      const stage = String(opp.stage ?? "");
      if (stage !== "closed_won") return false;
      const changed = new Date(String(opp.stageChangedAt ?? opp.updatedAt ?? opp.createdAt ?? ""));
      return !Number.isNaN(changed.getTime()) && changed >= new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);
    });
    const avgCycleTimeDays = closedWonLast90.length > 0
      ? closedWonLast90.reduce((sum, opp) => {
          const createdAt = new Date(String(opp.createdAt ?? ""));
          const changedAt = new Date(String(opp.stageChangedAt ?? opp.updatedAt ?? opp.createdAt ?? ""));
          if (Number.isNaN(createdAt.getTime()) || Number.isNaN(changedAt.getTime())) return sum;
          return sum + ((changedAt.getTime() - createdAt.getTime()) / (1000 * 60 * 60 * 24));
        }, 0) / closedWonLast90.length
      : 0;
    return res.json({
      totalPipelineValue,
      weightedPipelineValue,
      avgDealSize,
      avgCycleTimeDays: Number(avgCycleTimeDays.toFixed(2)),
    });
  } catch {
    return res.json({ totalPipelineValue: 0, weightedPipelineValue: 0, avgDealSize: 0, avgCycleTimeDays: 0 });
  }
});

// GET /accounts/360/summary — tenant-wide count summary for the Account 360 widget
accountsRouter.get("/360/summary", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const [{ contactsCount }] = await db
    .select({ contactsCount: count() })
    .from(crmContactsTable)
    .where(and(eq(crmContactsTable.tenantId, tenantId), eq(crmContactsTable.isDeleted, false)));
  const [{ opportunitiesCount }] = await db
    .select({ opportunitiesCount: count() })
    .from(opportunitiesTable)
    .where(eq(opportunitiesTable.tenantId, tenantId));
  const [{ documentsCount }] = await db
    .select({ documentsCount: count() })
    .from(attachmentsTable)
    .where(and(
      eq(attachmentsTable.tenantId, tenantId),
      eq(attachmentsTable.entityType, "account"),
      isNull(attachmentsTable.deletedAt),
    ));

  const headers = { "x-tenant-id": tenantId };
  const [invoicesResult, ticketsResult] = await Promise.allSettled([
    fetch(`${FINANCE_SERVICE_URL}/api/finance/customer-invoices`, { headers }).then((r) => r.json()),
    fetch(`${TICKET_SERVICE_URL}/api/tickets`, { headers }).then((r) => r.json()),
  ]);

  const countItems = (r: PromiseSettledResult<unknown>): number => {
    if (r.status !== "fulfilled") return 0;
    const v = r.value as { items?: unknown[] } | unknown[];
    return Array.isArray(v) ? v.length : Array.isArray(v.items) ? v.items.length : 0;
  };

  return res.json({
    contactsCount: Number(contactsCount ?? 0),
    opportunitiesCount: Number(opportunitiesCount ?? 0),
    invoicesCount: countItems(invoicesResult),
    ticketsCount: countItems(ticketsResult),
    documentsCount: Number(documentsCount ?? 0),
  });
});

// POST /accounts/:id/compute-health — compute health score from external services
accountsRouter.post("/:id/compute-health", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const accountId = req.params.id as string;

  const [account] = await db
    .select()
    .from(crmAccountsTable)
    .where(and(eq(crmAccountsTable.id, accountId), eq(crmAccountsTable.tenantId, tenantId)));

  if (!account) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

  // Fetch stats from external services in parallel.
  // Task 28.5: also fetch marketing lead score for the account's originating lead (if any).
  const marketingLeadScorePromise: Promise<{ status: "fulfilled" | "rejected"; value?: number }> =
    account.convertedFromLeadId
      ? fetch(`${MARKETING_SERVICE_URL}/lead-scores/${account.convertedFromLeadId}`, {
          headers: { "x-tenant-id": tenantId },
        })
          .then((r) => (r.ok ? r.json() : null))
          .then((data: { score?: number } | null) => ({
            status: "fulfilled" as const,
            value: typeof data?.score === "number" ? data.score : undefined,
          }))
          .catch(() => ({ status: "rejected" as const }))
      : Promise.resolve({ status: "rejected" as const });

  const [ticketResult, commerceResult, financeResult, marketingResult, serviceResult, marketingLeadScoreResult] =
    await Promise.all([
      Promise.allSettled([
        fetch(`${TICKET_SERVICE_URL}/api/tickets/internal/accounts/${accountId}/ticket-stats`, { headers: internalAuthHeaders() }).then((r) => r.json()),
        fetch(`${COMMERCE_SERVICE_URL}/api/commerce/internal/accounts/${accountId}/contract-stats`, { headers: internalAuthHeaders() }).then((r) => r.json()),
        fetch(`${FINANCE_SERVICE_URL}/api/finance/internal/accounts/${accountId}/payment-stats`, { headers: internalAuthHeaders() }).then((r) => r.json()),
        fetch(`${MARKETING_SERVICE_URL}/api/marketing/internal/accounts/${accountId}/engagement-stats`, { headers: internalAuthHeaders() }).then((r) => r.json()),
        fetch(`${SERVICE_SERVICE_URL}/internal/accounts/${accountId}/service-stats`, { headers: internalAuthHeaders() }).then((r) => r.json()),
      ]),
      marketingLeadScorePromise,
    ]).then(([settled, leadScoreResult]) => [...settled, leadScoreResult] as const);

  // Compute supportTicketScore
  let supportTicketScore: number;
  if (ticketResult.status === "fulfilled") {
    const { openTickets = 0, criticalCount = 0 } = ticketResult.value as { openTickets?: number; avgResolutionDays?: number; criticalCount?: number };
    supportTicketScore = Math.max(0, Math.min(100, 100 - openTickets * 10 - criticalCount * 20));
  } else {
    supportTicketScore = 50;
  }

  // Compute contractRenewalScore
  let contractRenewalScore: number;
  if (commerceResult.status === "fulfilled") {
    const { daysUntilRenewal = 0, hasExpired = false } = commerceResult.value as { activeContracts?: number; daysUntilRenewal?: number; hasExpired?: boolean };
    if (hasExpired) {
      contractRenewalScore = 0;
    } else if (daysUntilRenewal < 30) {
      contractRenewalScore = 40;
    } else if (daysUntilRenewal < 90) {
      contractRenewalScore = 70;
    } else {
      contractRenewalScore = 100;
    }
  } else {
    contractRenewalScore = 50;
  }

  // Compute engagementScore (email/activity engagement from marketing-service)
  let engagementScore: number;
  if (marketingResult.status === "fulfilled") {
    const { emailOpenRate = 0, lastActivityDays = 0 } = marketingResult.value as { emailOpenRate?: number; lastActivityDays?: number; campaignResponses?: number };
    let base: number;
    if (lastActivityDays > 90) {
      base = 20;
    } else if (lastActivityDays > 30) {
      base = 60;
    } else {
      base = 100;
    }
    engagementScore = Math.max(0, Math.min(100, base * (0.5 + emailOpenRate * 0.5)));
  } else {
    engagementScore = 50;
  }

  // Compute paymentScore
  let paymentScore: number;
  if (financeResult.status === "fulfilled") {
    const { overdueInvoices = 0, avgDaysLate = 0 } = financeResult.value as { overdueInvoices?: number; avgDaysLate?: number; totalOverdue?: number };
    paymentScore = Math.max(0, Math.min(100, 100 - overdueInvoices * 15 - avgDaysLate * 2));
  } else {
    paymentScore = 50;
  }

  // Compute serviceScore (10% weight) — based on SLA compliance rate from service-service
  let serviceScore: number;
  if (serviceResult.status === "fulfilled") {
    const { slaComplianceRate = 100 } = serviceResult.value as { slaComplianceRate?: number; totalOrders?: number; breachedOrders?: number };
    serviceScore = Math.max(0, Math.min(100, slaComplianceRate));
  } else {
    serviceScore = 50;
  }

  // Task 28.5 — Compute marketingScore (10% weight) from the account's originating lead score.
  // Uses the marketing-service lead score for the lead that was converted into this account.
  // Falls back to engagementScore (email engagement proxy) when no lead score is available
  // (e.g. accounts created directly, not via lead conversion).
  let marketingScore: number;
  if (marketingLeadScoreResult.status === "fulfilled" && typeof marketingLeadScoreResult.value === "number") {
    marketingScore = Math.max(0, Math.min(100, marketingLeadScoreResult.value));
  } else {
    // Fallback: use email engagement score as a proxy for marketing engagement
    marketingScore = engagementScore;
  }

  // Weighted total (design 4.5):
  //   paymentScore      25%  (finance AR)
  //   ticketSlaScore    20%  (support tickets)
  //   engagementScore   20%  (marketing email/activity engagement)
  //   contractScore     15%  (contract renewal)
  //   serviceScore      10%  (service SLA — task 27.6)
  //   marketingScore    10%  (marketing lead score — task 28.5)
  const healthScore = Math.round(
    paymentScore         * 0.25 +
    supportTicketScore   * 0.20 +
    engagementScore      * 0.20 +
    contractRenewalScore * 0.15 +
    serviceScore         * 0.10 +
    marketingScore       * 0.10,
  );

  const churnRisk = healthScore >= 70 ? "low" : healthScore >= 40 ? "medium" : "high";

  const components = { supportTicketScore, contractRenewalScore, engagementScore, paymentScore, serviceScore, marketingScore };

  // Upsert health score record
  const existing = await db
    .select()
    .from(crmAccountHealthScoresTable)
    .where(and(eq(crmAccountHealthScoresTable.accountId, accountId), eq(crmAccountHealthScoresTable.tenantId, tenantId)));

  let record;
  if (existing.length > 0) {
    const [updated] = await db
      .update(crmAccountHealthScoresTable)
      .set({ healthScore, churnRisk, components: components as unknown as { supportTicketScore: number; contractRenewalScore: number; engagementScore: number; paymentScore: number }, computedAt: new Date() })
      .where(and(eq(crmAccountHealthScoresTable.accountId, accountId), eq(crmAccountHealthScoresTable.tenantId, tenantId)))
      .returning();
    record = updated;
  } else {
    const [inserted] = await db
      .insert(crmAccountHealthScoresTable)
      .values({ tenantId, accountId, healthScore, churnRisk, components: components as unknown as { supportTicketScore: number; contractRenewalScore: number; engagementScore: number; paymentScore: number } })
      .returning();
    record = inserted;
  }

  void emitAuditEvent(tenantId, null, "UPDATE", "crm_account_health_score", record!.id, "crm-service", "success", { accountId, healthScore, churnRisk });

  // Write history snapshot
  await db.insert(accountHealthHistoryTable).values({
    tenantId,
    accountId,
    score: healthScore,
    computedAt: new Date(),
    components: {
      tickets: supportTicketScore,
      payments: paymentScore,
      activity: engagementScore,
      contract: contractRenewalScore,
      service: serviceScore,
      marketing: marketingScore,
    } as unknown as { tickets?: number; payments?: number; activity?: number; nps?: number; contract?: number },
  });

  // Emit workflow event if score < 40 (fire-and-forget)
  if (healthScore < 40) {
    fetch(`${WORKFLOW_SERVICE_URL}/api/workflows/internal/events`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...internalAuthHeaders() },
      body: JSON.stringify({
        eventType: "account_health_critical",
        tenantId,
        payload: { accountId, healthScore, churnRisk },
      }),
    }).catch(() => {
      // fire-and-forget — ignore errors
    });
  }

  return res.json(record);
});

// GET /accounts/:id/health-score — return latest health score for an account
accountsRouter.get("/:id/health-score", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const accountId = req.params.id as string;

  try {
    const [record] = await db
      .select()
      .from(crmAccountHealthScoresTable)
      .where(and(eq(crmAccountHealthScoresTable.accountId, accountId), eq(crmAccountHealthScoresTable.tenantId, tenantId)));

    if (record) return res.json(record);
  } catch {
    // Table may not exist yet or query failed — fall through to default score
  }

  // No persisted score yet — return a default computed score so the UI doesn't 404
  return res.json({
    accountId,
    tenantId,
    score: 70,
    label: "healthy",
    components: {},
    computedAt: new Date().toISOString(),
  });
});

// GET /accounts/:id/health-history — return last 90 days of health score snapshots
accountsRouter.get("/:id/health-history", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const accountId = req.params.id as string;

  const [account] = await db
    .select({ id: crmAccountsTable.id })
    .from(crmAccountsTable)
    .where(and(eq(crmAccountsTable.id, accountId), eq(crmAccountsTable.tenantId, tenantId)));

  if (!account) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

  const since = new Date();
  since.setDate(since.getDate() - 90);

  const history = await db
    .select({
      score: accountHealthHistoryTable.score,
      computedAt: accountHealthHistoryTable.computedAt,
      components: accountHealthHistoryTable.components,
    })
    .from(accountHealthHistoryTable)
    .where(
      and(
        eq(accountHealthHistoryTable.accountId, accountId),
        eq(accountHealthHistoryTable.tenantId, tenantId),
        gte(accountHealthHistoryTable.computedAt, since),
      ),
    )
    .orderBy(desc(accountHealthHistoryTable.computedAt));

  return res.json(history);
});

// GET /accounts/:id/nps-history?cursor=<id>&pageSize=20 (keyset-paginated)
accountsRouter.get("/:id/nps-history", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const accountId = req.params.id as string;
  const cursor = req.query["cursor"] as string | undefined;
  const page = Math.max(1, Number(req.query["page"] ?? 1));
  const pageSize = Math.min(100, Math.max(1, Number(req.query["pageSize"] ?? 20)));

  const [account] = await db
    .select({ id: crmAccountsTable.id })
    .from(crmAccountsTable)
    .where(and(eq(crmAccountsTable.id, accountId), eq(crmAccountsTable.tenantId, tenantId)));
  if (!account) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

  const [{ total }] = await db
    .select({ total: sql<number>`count(*)::int` })
    .from(crmNpsSurveysTable)
    .where(and(eq(crmNpsSurveysTable.tenantId, tenantId), eq(crmNpsSurveysTable.accountId, accountId)));

  const conditions = [eq(crmNpsSurveysTable.tenantId, tenantId), eq(crmNpsSurveysTable.accountId, accountId)] as Parameters<typeof and>;
  if (cursor) conditions.push(lt(crmNpsSurveysTable.id, cursor));

  const rows = await db
    .select({
      id: crmNpsSurveysTable.id,
      score: crmNpsSurveysTable.score,
      comment: crmNpsSurveysTable.comment,
      surveyedAt: crmNpsSurveysTable.respondedAt,
      sentAt: crmNpsSurveysTable.sentAt,
      respondentEmail: crmContactsTable.email,
    })
    .from(crmNpsSurveysTable)
    .leftJoin(crmContactsTable, and(
      eq(crmContactsTable.id, crmNpsSurveysTable.contactId),
      eq(crmContactsTable.tenantId, crmNpsSurveysTable.tenantId),
    ))
    .where(and(...conditions))
    .orderBy(desc(crmNpsSurveysTable.id))
    .limit(pageSize);

  const items = rows.map((row) => {
    const score = row.score ?? 0;
    const category = score >= 9 ? "promoter" : score >= 7 ? "passive" : "detractor";
    return {
      id: row.id,
      score,
      respondentEmail: row.respondentEmail,
      comment: row.comment,
      surveyedAt: row.surveyedAt ?? row.sentAt,
      category,
    };
  });
  const nextCursor = rows.length === pageSize ? (rows.at(-1)?.id ?? null) : null;
  return res.json({ page, pageSize, total: Number(total ?? 0), items, nextCursor });
});

// GET /accounts/:id/children — returns direct child accounts
accountsRouter.get("/:id/children", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const accountId = req.params.id as string;

  const [parent] = await db
    .select({ id: crmAccountsTable.id })
    .from(crmAccountsTable)
    .where(and(eq(crmAccountsTable.id, accountId), eq(crmAccountsTable.tenantId, tenantId)));

  if (!parent) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

  const children = await db
    .select()
    .from(crmAccountsTable)
    .where(and(eq(crmAccountsTable.parentAccountId, accountId), eq(crmAccountsTable.tenantId, tenantId)));

  return res.json(children);
});

const setParentSchema = z.object({
  parentId: z.string().uuid(),
});

// POST /accounts/:id/parent — sets parent_account_id
accountsRouter.post("/:id/parent", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const accountId = req.params.id as string;

  const parsed = setParentSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const { parentId } = parsed.data;

  if (parentId === accountId) {
    return errorResponse(res, 400, "BAD_REQUEST", "An account cannot be its own parent");
  }

  // Verify both accounts exist and belong to tenant
  const [account] = await db
    .select({ id: crmAccountsTable.id })
    .from(crmAccountsTable)
    .where(and(eq(crmAccountsTable.id, accountId), eq(crmAccountsTable.tenantId, tenantId)));

  if (!account) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

  const [parentAccount] = await db
    .select({ id: crmAccountsTable.id })
    .from(crmAccountsTable)
    .where(and(eq(crmAccountsTable.id, parentId), eq(crmAccountsTable.tenantId, tenantId)));

  if (!parentAccount) return errorResponse(res, 404, "NOT_FOUND", "PARENT_NOT_FOUND");

  // Cycle detection: walk up from the proposed parent and reject if any
  // ancestor is the account being reparented.
  let cursorId = parentId;
  const visited = new Set<string>([parentId]);
  while (cursorId) {
    const [ancestor] = await db
      .select({ parentAccountId: crmAccountsTable.parentAccountId })
      .from(crmAccountsTable)
      .where(and(eq(crmAccountsTable.id, cursorId), eq(crmAccountsTable.tenantId, tenantId)));

    if (!ancestor?.parentAccountId) break;
    if (ancestor.parentAccountId === accountId) {
      return errorResponse(res, 400, "BAD_REQUEST", "Setting this parent would create a cycle in the account hierarchy");
    }
    if (visited.has(ancestor.parentAccountId)) break;
    visited.add(ancestor.parentAccountId);
    cursorId = ancestor.parentAccountId;
  }

  const [updated] = await db
    .update(crmAccountsTable)
    .set({ parentAccountId: parentId, updatedAt: new Date() })
    .where(and(eq(crmAccountsTable.id, accountId), eq(crmAccountsTable.tenantId, tenantId)))
    .returning();

  return res.json(updated);
});

// POST /accounts/bulk-delete — delete multiple accounts by IDs (requires write permission)
accountsRouter.post("/bulk-delete", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const ids = (req.body?.ids ?? []) as string[];
  if (!Array.isArray(ids) || ids.some((id) => typeof id !== "string")) {
    return errorResponse(res, 400, "VALIDATION_ERROR", "ids must be an array of strings");
  }
  if (ids.length === 0) {
    return errorResponse(res, 400, "VALIDATION_ERROR", "ids must contain at least one account id");
  }

  // Ensure all IDs are UUIDs (simple regex check)
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  if (ids.some((id) => !uuidRegex.test(id))) {
    return errorResponse(res, 400, "VALIDATION_ERROR", "All ids must be valid UUIDs");
  }

  try {
    await db.transaction(async (tx) => {
      const accounts = await tx
        .select()
        .from(crmAccountsTable)
        .where(and(eq(crmAccountsTable.id, sql<unknown>`ANY(${ids})`), eq(crmAccountsTable.tenantId, tenantId)));
      for (const account of accounts) {
        try {
          await recycleBin.softDelete({
            entityType: "crm_account",
            entityId: account.id,
            originalTable: "crm_accounts",
            originalData: account as unknown as Record<string, unknown>,
            tenantId,
            userId: req.headers["x-user-id"] as string ?? "system",
          }, txClient(tx));
        } catch (_snapErr) { console.warn("[crm-service] Failed to snapshot account for recycle bin:", _snapErr); }
      }
      // Delete any contact‑account links first to avoid foreign‑key errors
      await tx
        .delete(crmContactAccountsTable)
        .where(and(eq(crmContactAccountsTable.accountId, sql<unknown>`ANY(${ids})`), eq(crmContactAccountsTable.tenantId, tenantId)));

      // Delete activities linked to these accounts
      await tx
        .delete(crmActivitiesTable)
        .where(and(eq(crmActivitiesTable.entityId, sql<unknown>`ANY(${ids})`), eq(crmActivitiesTable.entityType, "account"), eq(crmActivitiesTable.tenantId, tenantId)));

      // Finally delete the accounts themselves
      const deleted = await tx
        .delete(crmAccountsTable)
        .where(and(eq(crmAccountsTable.id, sql<unknown>`ANY(${ids})`), eq(crmAccountsTable.tenantId, tenantId)))
        .returning();

      void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "DELETE", "crm_account", deleted.map((d) => d.id).join(","), "crm-service", "success", { count: deleted.length });
    });
    return res.json({ success: true, deletedCount: ids.length });
  } catch (e) {
    console.error(e);
    return errorResponse(res, 500, "INTERNAL_ERROR", "Failed to bulk delete accounts");
  }
});

// DELETE /accounts/:id/parent — clears parent_account_id
accountsRouter.delete("/:id/parent", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const accountId = req.params.id as string;

  const [account] = await db
    .select({ id: crmAccountsTable.id })
    .from(crmAccountsTable)
    .where(and(eq(crmAccountsTable.id, accountId), eq(crmAccountsTable.tenantId, tenantId)));

  if (!account) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

  const [updated] = await db
    .update(crmAccountsTable)
    .set({ parentAccountId: null, updatedAt: new Date() })
    .where(and(eq(crmAccountsTable.id, accountId), eq(crmAccountsTable.tenantId, tenantId)))
    .returning();

  return res.json(updated);
});

// Helper: recursively build account hierarchy tree
type AccountRow = typeof crmAccountsTable.$inferSelect;
type HierarchyNode = AccountRow & { children: HierarchyNode[] };

async function buildHierarchyTree(accountId: string, tenantId: string): Promise<HierarchyNode | null> {
  const [account] = await db
    .select()
    .from(crmAccountsTable)
    .where(and(eq(crmAccountsTable.id, accountId), eq(crmAccountsTable.tenantId, tenantId)));

  if (!account) return null;

  const directChildren = await db
    .select()
    .from(crmAccountsTable)
    .where(and(eq(crmAccountsTable.parentAccountId, accountId), eq(crmAccountsTable.tenantId, tenantId)));

  const children = await Promise.all(
    directChildren.map((child) => buildHierarchyTree(child.id, tenantId)),
  );

  return { ...account, children: children.filter((c): c is HierarchyNode => c !== null) };
}

// GET /accounts/:id/hierarchy — returns full recursive tree
accountsRouter.get("/:id/hierarchy", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const accountId = req.params.id as string;

  const tree = await buildHierarchyTree(accountId, tenantId);
  if (!tree) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

  return res.json(tree);
});

// GET /accounts/:id/360 — BFF aggregating the account's full footprint:
// invoices, tickets, projects, orders (remote services) + opportunities,
// quotations, emails, meetings, activities (local CRM tables).
// Supports an optional `type` query filter (comma-separated) and always
// returns a merged, date-sorted `timeline` alongside the per-type arrays
// (back-compat keys preserved).
accountsRouter.get("/:id/360", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const accountId = req.params.id as string;
  const wants = String(req.query["type"] ?? "").split(",").map(s => s.trim()).filter(Boolean);
  const includeAll = !wants.length;
  const wanted = (key: string) => includeAll || wants.includes(key);

  const [account] = await db
    .select()
    .from(crmAccountsTable)
    .where(and(eq(crmAccountsTable.id, accountId), eq(crmAccountsTable.tenantId, tenantId)));

  if (!account) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

  // Forward identity + branch so downstream consolidated services scope correctly.
  const headers: Record<string, string> = { "x-tenant-id": tenantId };
  const userId = req.headers["x-user-id"];
  if (typeof userId === "string") headers["x-user-id"] = userId;
  const branchId = req.headers["x-branch-id"];
  if (typeof branchId === "string") headers["x-branch-id"] = branchId;
  const F = (url: string) => fetch(url, { headers }).then(r => (r.ok ? r.json() : []));

  // Branch-scope local tables where the column exists (NULL = tenant-global).
  const branchStr = typeof branchId === "string" ? branchId : null;

  const [invoicesResult, ticketsResult, projectsResult, ordersResult, local] = await Promise.all([
    wanted("invoices") ? Promise.allSettled([F(`${FINANCE_SERVICE_URL}/api/finance/customer-invoices?customerId=${accountId}`)]) : Promise.allSettled([]),
    wanted("tickets") ? Promise.allSettled([F(`${TICKET_SERVICE_URL}/api/tickets?accountId=${accountId}`)]) : Promise.allSettled([]),
    wanted("projects") ? Promise.allSettled([F(`${PROJECT_SERVICE_URL}/api/projects?accountId=${accountId}`)]) : Promise.allSettled([]),
    wanted("orders") ? Promise.allSettled([F(`${COMMERCE_SERVICE_URL}/api/commerce/orders?accountId=${accountId}`)]) : Promise.allSettled([]),
    (async () => {
      const out: Record<string, unknown> = {};
      if (wanted("opportunities")) {
        const oppConds = [eq(opportunitiesTable.tenantId, tenantId), eq(opportunitiesTable.accountId, accountId)] as Parameters<typeof and>;
        const oppBf = branchStr ? or(eq(opportunitiesTable.branchId, branchStr), isNull(opportunitiesTable.branchId)) : null;
        if (oppBf) oppConds.push(oppBf);
        out.opportunities = await db.select().from(opportunitiesTable).where(and(...oppConds)).limit(100);
      }
      if (wanted("quotations")) {
        const quoteConds = [eq(quotationsTable.tenantId, tenantId), inArray(
          quotationsTable.opportunityId,
          db.select({ id: opportunitiesTable.id }).from(opportunitiesTable).where(and(
            eq(opportunitiesTable.tenantId, tenantId),
            eq(opportunitiesTable.accountId, accountId),
          )),
        )] as Parameters<typeof and>;
        const quoteBf = branchStr ? or(eq(quotationsTable.branchId, branchStr), isNull(quotationsTable.branchId)) : null;
        if (quoteBf) quoteConds.push(quoteBf);
        out.quotations = await db.select().from(quotationsTable).where(and(...quoteConds)).limit(100);
      }
      if (wanted("emails")) {
        out.emails = await db.select().from(emailMessagesTable).where(and(
          eq(emailMessagesTable.tenantId, tenantId),
          eq(emailMessagesTable.customerEntityType, "account"),
          eq(emailMessagesTable.entityId, accountId),
        )).limit(100);
      }
      if (wanted("meetings")) {
        const mtgConds = [
          eq(crmMeetingsTable.tenantId, tenantId),
          eq(crmMeetingsTable.entityType, "account"),
          eq(crmMeetingsTable.entityId, accountId),
        ] as Parameters<typeof and>;
        const mtgBf = branchStr ? or(eq(crmMeetingsTable.branchId, branchStr), isNull(crmMeetingsTable.branchId)) : null;
        if (mtgBf) mtgConds.push(mtgBf);
        out.meetings = await db.select().from(crmMeetingsTable).where(and(...mtgConds)).limit(100);
      }
      if (wanted("activities")) {
        out.activities = await db.select().from(crmActivitiesTable).where(and(
          eq(crmActivitiesTable.tenantId, tenantId),
          eq(crmActivitiesTable.entityType, "account"),
          eq(crmActivitiesTable.entityId, accountId),
        )).limit(100);
      }
      return out;
    })(),
  ]);

  const coins = (r: PromiseSettledResult<unknown>[]) => r[0]?.status === "fulfilled" ? r[0].value : [];
  const invoices = coins(invoicesResult);
  const tickets = coins(ticketsResult);
  const projects = coins(projectsResult);
  const orders = coins(ordersResult);
  const opportunities = (local.opportunities ?? []) as Array<Record<string, unknown>>;
  const quotations = (local.quotations ?? []) as Array<Record<string, unknown>>;
  const emails = (local.emails ?? []) as Array<Record<string, unknown>>;
  const meetings = (local.meetings ?? []) as Array<Record<string, unknown>>;
  const activities = (local.activities ?? []) as Array<Record<string, unknown>>;

  const items = (v: unknown): Array<Record<string, unknown>> =>
    Array.isArray(v) ? v as Array<Record<string, unknown>> : Array.isArray((v as { items?: unknown[] })?.items) ? (v as { items: unknown[] }).items as Array<Record<string, unknown>> : [];

  // ── Merged timeline (date-keyed, newest first) ──
  type TimelineRow = {
    type: "invoice" | "ticket" | "project" | "order" | "opportunity" | "quotation" | "email" | "meeting" | "activity";
    id: string; title: string; status: string; amount?: number; at: string;
  };
  const timeline: TimelineRow[] = [
    ...items(invoices).map(r => ({ type: "invoice" as const, id: String(r.id ?? ""), title: String(r.invoiceNumber ?? "Invoice"), status: String(r.status ?? ""), amount: Number(r.total ?? r.amount ?? 0) || undefined, at: String(r.issuedAt ?? r.createdAt ?? "") })),
    ...items(tickets).map(r => ({ type: "ticket" as const, id: String(r.id ?? ""), title: String(r.subject ?? "Ticket"), status: String(r.status ?? ""), amount: undefined, at: String(r.createdAt ?? "") })),
    ...items(projects).map(r => ({ type: "project" as const, id: String(r.id ?? ""), title: String(r.name ?? "Project"), status: String(r.status ?? ""), amount: undefined, at: String(r.createdAt ?? r.updatedAt ?? "") })),
    ...items(orders).map(r => ({ type: "order" as const, id: String(r.id ?? ""), title: String(r.orderNumber ?? r.id ?? "Order"), status: String(r.status ?? ""), amount: Number(r.total ?? r.amount ?? 0) || undefined, at: String(r.createdAt ?? "") })),
    ...opportunities.map(r => ({ type: "opportunity" as const, id: String(r.id ?? ""), title: String(r.name ?? "Opportunity"), status: String(r.stage ?? ""), amount: Number(r.estimatedValue ?? 0) || undefined, at: String(r.updatedAt ?? r.createdAt ?? "") })),
    ...quotations.map(r => ({ type: "quotation" as const, id: String(r.id ?? ""), title: String(r.title ?? r.quoteNumber ?? "Quotation"), status: String(r.status ?? ""), amount: Number(r.total ?? 0) || undefined, at: String(r.sentAt ?? r.createdAt ?? "") })),
    ...emails.map(r => ({ type: "email" as const, id: String(r.id ?? ""), title: String(r.subject ?? "Email"), status: String(r.direction ?? ""), amount: undefined, at: String(r.sentAt ?? r.createdAt ?? "") })),
    ...meetings.map(r => ({ type: "meeting" as const, id: String(r.id ?? ""), title: String(r.title ?? "Meeting"), status: String(r.status ?? ""), amount: undefined, at: String(r.startAt ?? r.createdAt ?? "") })),
    ...activities.map(r => ({ type: "activity" as const, id: String(r.id ?? ""), title: String(r.subject ?? "Activity"), status: String(r.status ?? ""), amount: undefined, at: String(r.updatedAt ?? r.createdAt ?? "") })),
  ].sort((a, b) => String(b.at).localeCompare(String(a.at)));

  return res.json({
    account,
    invoices,
    tickets,
    projects,
    orders,
    opportunities,
    quotations,
    emails,
    meetings,
    activities,
    timeline,
  });
});

  // DELETE /accounts/:id — soft delete (mark as deleted)
accountsRouter.delete("/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  try {
    // Snapshot + hard delete atomically — a snapshot failure rolls back the
    // delete (data preserved) and a delete failure rolls back the snapshot.
    const deleted = await db.transaction(async (tx) => {
      const [account] = await tx
        .select()
        .from(crmAccountsTable)
        .where(and(eq(crmAccountsTable.id, req.params.id as string), eq(crmAccountsTable.tenantId, tenantId)));

      if (!account) return undefined;

      await recycleBin.softDelete({
        entityType: "crm_account",
        entityId: account.id,
        originalTable: "crm_accounts",
        originalData: account as unknown as Record<string, unknown>,
        tenantId,
        userId: req.headers["x-user-id"] as string ?? "system",
      }, txClient(tx));

      await cleanupAccountRelationships(tx, tenantId, account.id);

      const [deleted] = await tx
        .delete(crmAccountsTable)
        .where(and(eq(crmAccountsTable.id, req.params.id as string), eq(crmAccountsTable.tenantId, tenantId)))
        .returning();
      return deleted;
    });

    if (!deleted) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

    void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "DELETE", "crm_account", deleted.id, "crm-service", "success", { companyName: deleted.companyName });
    return res.status(204).send();
  } catch (e) {
    const err = e as { status?: number; message?: string };
    if (err.status === 409) return errorResponse(res, 409, "CONFLICT", err.message ?? "Relationship restrict rule blocks account deletion");
    console.error("[crm-service] Account delete failed:", e);
    return errorResponse(res, 500, "INTERNAL_ERROR", "Failed to delete account");
  }
});

// PATCH /accounts/:id
accountsRouter.patch("/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = patchAccountSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  // Optimistic lock check
  const submittedUpdatedAt = (req.body as Record<string, unknown>)["updatedAt"] as string | undefined;
  if (submittedUpdatedAt) {
    const current = await db.query.crmAccountsTable.findFirst({
      where: and(eq(crmAccountsTable.id, req.params.id as string), eq(crmAccountsTable.tenantId, tenantId)),
    });
    if (!current) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
    const lockResult = checkOptimisticLock(current as unknown as Record<string, unknown>, submittedUpdatedAt);
    if (lockResult.isConflict) {
      return res.status(409).json(buildConflictResponse(lockResult, parsed.data as Record<string, unknown>));
    }
  }

  // Capture previous owner for the owner-history ledger before updating
  let previousOwnerId: string | null = null;
  if (parsed.data.ownerId !== undefined) {
    const [current] = await db
      .select({ ownerId: crmAccountsTable.ownerId })
      .from(crmAccountsTable)
      .where(and(eq(crmAccountsTable.id, req.params.id as string), eq(crmAccountsTable.tenantId, tenantId)));
    if (current) previousOwnerId = current.ownerId;
  }

  const [updated] = await db
    .update(crmAccountsTable)
    .set({ ...parsed.data, updatedAt: new Date() })
    .where(
      and(
        eq(crmAccountsTable.id, req.params.id as string),
        eq(crmAccountsTable.tenantId, tenantId),
      ),
    )
    .returning();

  if (!updated) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

  // Record owner reassignment in the history ledger
  if (parsed.data.ownerId !== undefined && parsed.data.ownerId !== previousOwnerId) {
    await db.insert(crmAccountOwnerHistoryTable).values({
      tenantId,
      accountId: updated.id,
      previousOwnerId,
      newOwnerId: parsed.data.ownerId,
      changedBy: (req.headers["x-user-id"] as string | undefined) ?? null,
      reason: "manual",
    });
  }

  return res.json(updated);
});

// ── Account Team endpoints ────────────────────────────────────────────────────

const VALID_TEAM_ROLES = ["owner", "ae", "csm", "tam"] as const;

const addTeamMemberSchema = z.object({
  userId: z.string().uuid(),
  role: z.enum(VALID_TEAM_ROLES),
});

// GET /accounts/:id/team
accountsRouter.get("/:id/team", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const accountId = req.params.id as string;

  const [account] = await db
    .select({ id: crmAccountsTable.id })
    .from(crmAccountsTable)
    .where(and(eq(crmAccountsTable.id, accountId), eq(crmAccountsTable.tenantId, tenantId)));

  if (!account) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

  const members = await db
    .select({ userId: accountTeamTable.userId, role: accountTeamTable.role })
    .from(accountTeamTable)
    .where(eq(accountTeamTable.accountId, accountId));

  return res.json(members);
});

// POST /accounts/:id/team
accountsRouter.post("/:id/team", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const accountId = req.params.id as string;

  const parsed = addTeamMemberSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const { userId, role } = parsed.data;

  const [account] = await db
    .select({ id: crmAccountsTable.id })
    .from(crmAccountsTable)
    .where(and(eq(crmAccountsTable.id, accountId), eq(crmAccountsTable.tenantId, tenantId)));

  if (!account) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

  const [existing] = await db
    .select()
    .from(accountTeamTable)
    .where(and(eq(accountTeamTable.accountId, accountId), eq(accountTeamTable.userId, userId)));

  if (existing) return errorResponse(res, 409, "CONFLICT", "USER_ALREADY_ON_TEAM");

  const [member] = await db
    .insert(accountTeamTable)
    .values({ accountId, userId, role })
    .returning();

  return res.status(201).json(member);
});

// DELETE /accounts/:id/team/:userId
accountsRouter.delete("/:id/team/:userId", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const accountId = req.params.id as string;
  const userId = req.params.userId as string;

  const [account] = await db
    .select({ id: crmAccountsTable.id })
    .from(crmAccountsTable)
    .where(and(eq(crmAccountsTable.id, accountId), eq(crmAccountsTable.tenantId, tenantId)));

  if (!account) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

  const [deleted] = await db
    .delete(accountTeamTable)
    .where(and(eq(accountTeamTable.accountId, accountId), eq(accountTeamTable.userId, userId)))
    .returning();

  if (!deleted) return errorResponse(res, 404, "NOT_FOUND", "MEMBER_NOT_FOUND");

  return res.status(204).send();
});

// GET /accounts/:id/contacts — list contacts linked to this account
accountsRouter.get("/:id/contacts", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const accountId = req.params.id as string;

  const [account] = await db
    .select({ id: crmAccountsTable.id })
    .from(crmAccountsTable)
    .where(and(eq(crmAccountsTable.id, accountId), eq(crmAccountsTable.tenantId, tenantId)));

  if (!account) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

  const contacts = await db
    .select({
      id: crmContactsTable.id,
      firstName: crmContactsTable.firstName,
      lastName: crmContactsTable.lastName,
      email: crmContactsTable.email,
      phone: crmContactsTable.phone,
      jobTitle: crmContactsTable.jobTitle,
      relationshipType: crmContactAccountsTable.relationshipType,
    })
    .from(crmContactAccountsTable)
    .innerJoin(crmContactsTable, eq(crmContactAccountsTable.contactId, crmContactsTable.id))
    .where(
      and(
        eq(crmContactAccountsTable.accountId, accountId),
        eq(crmContactAccountsTable.tenantId, tenantId),
        eq(crmContactsTable.tenantId, tenantId),
        eq(crmContactsTable.isDeleted, false),
      ),
    );

  return res.json(contacts);
});

// GET /accounts/:id/metrics — aggregated metrics for the account
accountsRouter.get("/:id/metrics", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const accountId = req.params.id as string;

  const [account] = await db
    .select({ id: crmAccountsTable.id })
    .from(crmAccountsTable)
    .where(and(eq(crmAccountsTable.id, accountId), eq(crmAccountsTable.tenantId, tenantId)));

  if (!account) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

  // Count related records
  const [contactCount] = await db
    .select({ count: count() })
    .from(crmContactAccountsTable)
    .where(eq(crmContactAccountsTable.accountId, accountId));

  const headers = { "x-tenant-id": tenantId };
  const leadServiceUrl = process.env["LEAD_SERVICE_URL"] ?? "http://localhost:3003";

  // Fetch opportunities from lead service
  const oppsResult = await fetch(`${leadServiceUrl}/api/leads/opportunities?limit=500`, { headers });
  const opps = oppsResult.ok ? (await oppsResult.json()) : [];
  const oppList = Array.isArray(opps) ? opps : (opps as { items?: unknown[] }).items ?? [];
  const accountOpps = oppList.filter((o: Record<string, unknown>) => String(o.accountId ?? o.leadId ?? "") === accountId);
  const opportunityCount = accountOpps.length;
  const openOpportunitiesValue = accountOpps
    .filter((o: Record<string, unknown>) => {
      const stage = String(o.stage ?? "");
      return stage !== "closed_won" && stage !== "closed_lost";
    })
    .reduce((sum: number, o: Record<string, unknown>) => sum + Number(o.estimatedValue ?? 0), 0);

  // External KPI aggregates (best-effort, mirror /360 pattern)
  const [financeResult, ticketResult] = await Promise.allSettled([
    fetch(`${FINANCE_SERVICE_URL}/api/finance/customer-invoices?customerId=${accountId}`, { headers }).then((r) => (r.ok ? r.json() : [])),
    fetch(`${TICKET_SERVICE_URL}/api/tickets?accountId=${accountId}`, { headers }).then((r) => (r.ok ? r.json() : [])),
  ]);

  const invoices = financeResult.status === "fulfilled" ? (Array.isArray(financeResult.value) ? financeResult.value : (financeResult.value as { items?: unknown[] }).items ?? []) : [];
  const tickets = ticketResult.status === "fulfilled" ? (Array.isArray(ticketResult.value) ? ticketResult.value : (ticketResult.value as { items?: unknown[] }).items ?? []) : [];

  const totalRevenue = invoices.reduce((sum: number, inv: Record<string, unknown>) => {
    if (String(inv.status ?? "").toLowerCase() === "paid") return sum + Number(inv.total ?? 0);
    return sum;
  }, 0);
  const openTicketsCount = tickets.filter((t: Record<string, unknown>) => {
    const status = String(t.status ?? "").toLowerCase();
    return status !== "closed" && status !== "resolved" && status !== "cancelled";
  }).length;

  res.json({
    contactCount: Number(contactCount?.count ?? 0),
    opportunityCount,
    totalRevenue,
    openOpportunitiesValue,
    openTicketsCount,
  });
});
