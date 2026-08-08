import { Router, Request, Response } from "express";
import { z } from "zod";
import { eq, and, or, isNull, asc, inArray } from "drizzle-orm";
import { db, pool } from "../db.js";
import { mrpBomsTable, mrpBomItemsTable, mrpBomSubstitutesTable, mrpBomApprovalsTable, profilesTable } from "../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";

export const bomsRouter = Router();

const bomStatusSchema = z.enum(["draft", "pending_approval", "active", "obsolete"]);
const bomTypeSchema = z.enum(["engineering", "manufacturing", "phantom", "alternative", "template"]);
const approvalStatusSchema = z.enum(["approved", "rejected"]);
const uuidSchema = z.string().uuid();

const createBomSchema = z.object({
  parentSkuId: z.string().uuid(),
  version: z.string().min(1),
  description: z.string().nullable().optional(),
  type: bomTypeSchema.optional(),
  effectiveFrom: z.coerce.date().nullable().optional(),
  effectiveTo: z.coerce.date().nullable().optional(),
  isTemplate: z.boolean().optional(),
  templateName: z.string().nullable().optional(),
  baseBomId: z.string().uuid().optional(),
});

const patchBomSchema = z.object({
  version: z.string().min(1).optional(),
  description: z.string().nullable().optional(),
  status: z.enum(["draft", "pending_approval", "obsolete"]).optional(),
  type: bomTypeSchema.optional(),
  effectiveFrom: z.coerce.date().nullable().optional(),
  effectiveTo: z.coerce.date().nullable().optional(),
  isLocked: z.boolean().optional(),
  isTemplate: z.boolean().optional(),
  templateName: z.string().nullable().optional(),
});

const addBomItemSchema = z.object({
  componentSkuId: z.string().uuid(),
  quantity: z.number().positive(),
  unit: z.string().default("each"),
  sequence: z.number().int().default(0),
  childBomId: z.string().uuid().nullable().optional(),
  scrapPercentage: z.number().min(0).max(100).default(0),
  yieldPercentage: z.number().min(0).max(100).default(100),
  isOptional: z.boolean().default(false),
  substituteGroupId: z.string().uuid().nullable().optional(),
  isPhantom: z.boolean().default(false),
});

const patchBomItemSchema = z.object({
  componentSkuId: z.string().uuid().optional(),
  quantity: z.number().positive().optional(),
  unit: z.string().optional(),
  sequence: z.number().int().optional(),
  childBomId: z.string().uuid().nullable().optional(),
  scrapPercentage: z.number().min(0).max(100).optional(),
  yieldPercentage: z.number().min(0).max(100).optional(),
  isOptional: z.boolean().optional(),
  substituteGroupId: z.string().uuid().nullable().optional(),
  isPhantom: z.boolean().optional(),
});

const addSubstituteSchema = z.object({
  groupId: z.string().uuid(),
  componentSkuId: z.string().uuid(),
  priority: z.number().int().min(1).default(1),
  isPreferred: z.boolean().default(false),
});

const requestApprovalSchema = z.object({
  requestedById: z.string().uuid().optional(),
});

const decideApprovalSchema = z.object({
  status: approvalStatusSchema,
  decisionNotes: z.string().nullable().optional(),
});

const explodeSchema = z.object({
  quantity: z.number().positive(),
});

function isValidUuid(value: string): boolean {
  return uuidSchema.safeParse(value).success;
}

/** Same branch-scoping pattern as the consolidated MRP router: filter
 * `branch_id = X OR branch_id IS NULL` (NULL rows are tenant-global). */
function bomBranchCond(req: Request): ReturnType<typeof or> {
  const branchId = req.headers["x-branch-id"] as string | undefined;
  return branchId ? or(eq(mrpBomsTable.branchId, branchId), isNull(mrpBomsTable.branchId)) : undefined;
}

/** Calls sales-svc (catalog module) to check SKU status */
async function checkSkuStatus(
  skuId: string,
  tenantId: string,
): Promise<{ found: boolean; isActive: boolean }> {
  const catalogUrl = process.env["SALES_SERVICE_URL"] ?? "http://localhost:3003";
  try {
    const res = await fetch(`${catalogUrl}/api/catalog/skus/${skuId}/status`, {
      headers: { "x-tenant-id": tenantId },
    });
    if (res.status === 404) return { found: false, isActive: false };
    if (!res.ok) return { found: true, isActive: false };
    const data = (await res.json()) as { isActive?: boolean };
    return { found: true, isActive: data.isActive === true };
  } catch {
    return { found: false, isActive: false };
  }
}

interface ExplodedItem {
  componentSkuId: string;
  totalQuantity: number;
  unit: string;
  level: number;
}

/** Recursively explode a BOM, returning flat aggregated component list */
async function explodeBom(
  bomId: string,
  multiplier: number,
  level: number,
  visited: Set<string>,
): Promise<ExplodedItem[]> {
  if (visited.has(bomId)) return []; // prevent infinite loops
  visited.add(bomId);

  const items = await db
    .select()
    .from(mrpBomItemsTable)
    .where(eq(mrpBomItemsTable.bomId, bomId));

  const results: ExplodedItem[] = [];

  for (const item of items) {
    const qty = Number(item.quantity) * multiplier;

    if (item.childBomId) {
      // Recurse into child BOM
      const childItems = await explodeBom(item.childBomId, qty, level + 1, visited);
      results.push(...childItems);
    } else {
      results.push({
        componentSkuId: item.componentSkuId,
        totalQuantity: qty,
        unit: item.unit,
        level,
      });
    }
  }

  return results;
}

// GET /boms?type=&status= — tenant + branch scoped
bomsRouter.get("/", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const conditions: Array<ReturnType<typeof eq> | ReturnType<typeof or>> = [
    eq(mrpBomsTable.tenantId, tenantId),
  ];

  const typeRaw = req.query["type"];
  if (typeof typeRaw === "string" && typeRaw !== "") {
    const parsed = bomTypeSchema.safeParse(typeRaw);
    if (!parsed.success) {
      return errorResponse(res, 400, "VALIDATION_ERROR", "Invalid type filter", { type: typeRaw });
    }
    conditions.push(eq(mrpBomsTable.type, parsed.data));
  }

  const statusRaw = req.query["status"];
  if (typeof statusRaw === "string" && statusRaw !== "") {
    const parsed = bomStatusSchema.safeParse(statusRaw);
    if (!parsed.success) {
      return errorResponse(res, 400, "VALIDATION_ERROR", "Invalid status filter", { status: statusRaw });
    }
    conditions.push(eq(mrpBomsTable.status, parsed.data));
  }

  const branchCond = bomBranchCond(req);
  if (branchCond) conditions.push(branchCond);

  const boms = await db
    .select()
    .from(mrpBomsTable)
    .where(and(...conditions));

  return res.json(boms);
});

// POST /boms
bomsRouter.post("/", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = createBomSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const branchHeader = req.headers["x-branch-id"] as string | undefined;
  if (branchHeader !== undefined && !isValidUuid(branchHeader)) {
    return errorResponse(res, 400, "VALIDATION_ERROR", "Invalid x-branch-id header");
  }
  const userId = req.headers["x-user-id"] as string | undefined;

  const [bom] = await db
    .insert(mrpBomsTable)
    .values({
      ...parsed.data,
      tenantId,
      status: "draft",
      branchId: branchHeader ?? null,
      createdById: userId ?? null,
    })
    .returning();

  return res.status(201).json(bom);
});

// GET /boms/by-product/:skuId — applicable active BOM(s) for a parent SKU.
// Prefers the active BOM with the highest effective_from <= today and
// (effective_to IS NULL OR effective_to >= today).
bomsRouter.get("/by-product/:skuId", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const skuId = req.params["skuId"] as string;
  if (!isValidUuid(skuId)) return errorResponse(res, 400, "VALIDATION_ERROR", "Invalid skuId");

  const conditions: Array<ReturnType<typeof eq> | ReturnType<typeof or>> = [
    eq(mrpBomsTable.tenantId, tenantId),
    eq(mrpBomsTable.parentSkuId, skuId),
    eq(mrpBomsTable.status, "active"),
  ];
  const branchCond = bomBranchCond(req);
  if (branchCond) conditions.push(branchCond);

  const boms = await db
    .select()
    .from(mrpBomsTable)
    .where(and(...conditions));

  const now = new Date();
  const applicable = boms
    .filter(
      (b) =>
        (b.effectiveFrom === null || b.effectiveFrom.getTime() <= now.getTime()) &&
        (b.effectiveTo === null || b.effectiveTo.getTime() >= now.getTime()),
    )
    .sort(
      (a, b) =>
        (b.effectiveFrom === null ? 0 : b.effectiveFrom.getTime()) -
        (a.effectiveFrom === null ? 0 : a.effectiveFrom.getTime()),
    );

  return res.json({ boms: applicable, applicableBomId: applicable[0]?.id ?? null });
});

bomsRouter.get("/:id/versions", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const result = await pool.query(`SELECT * FROM mrp_bom_versions WHERE tenant_id=$1 AND bom_id=$2 ORDER BY version_number DESC`, [tenantId, req.params["id"]]);
  return res.json(result.rows);
});

bomsRouter.post("/:id/versions", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  const userId = req.headers["x-user-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [bom] = await db.select().from(mrpBomsTable).where(and(eq(mrpBomsTable.id, req.params["id"] as string), eq(mrpBomsTable.tenantId, tenantId)));
  if (!bom) return errorResponse(res, 404, "NOT_FOUND", "BOM_NOT_FOUND");
  const items = await db.select().from(mrpBomItemsTable).where(eq(mrpBomItemsTable.bomId, bom.id));
  const existing = await pool.query(`SELECT COALESCE(MAX(version_number),0) AS max_version FROM mrp_bom_versions WHERE tenant_id=$1 AND bom_id=$2`, [tenantId, bom.id]);
  const versionNumber = Number(existing.rows[0]?.max_version ?? 0) + 1;
  const result = await pool.query(`INSERT INTO mrp_bom_versions (tenant_id, bom_id, version_number, is_active, snapshot, change_notes, created_by_id) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`, [tenantId, bom.id, versionNumber, req.body?.isActive === true, { bom, items }, req.body?.changeNotes ?? null, userId]);
  return res.status(201).json(result.rows[0]);
});

// GET /boms/:id/full — BOM + items + substitutes + approvals + creator/approver names
bomsRouter.get("/:id/full", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const [bom] = await db
    .select()
    .from(mrpBomsTable)
    .where(and(eq(mrpBomsTable.id, req.params["id"] as string), eq(mrpBomsTable.tenantId, tenantId)));
  if (!bom) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

  const [items, substitutes, approvals] = await Promise.all([
    db
      .select()
      .from(mrpBomItemsTable)
      .where(and(eq(mrpBomItemsTable.bomId, bom.id), eq(mrpBomItemsTable.tenantId, tenantId)))
      .orderBy(asc(mrpBomItemsTable.sequence)),
    db
      .select()
      .from(mrpBomSubstitutesTable)
      .where(and(eq(mrpBomSubstitutesTable.bomId, bom.id), eq(mrpBomSubstitutesTable.tenantId, tenantId))),
    db
      .select()
      .from(mrpBomApprovalsTable)
      .where(and(eq(mrpBomApprovalsTable.bomId, bom.id), eq(mrpBomApprovalsTable.tenantId, tenantId)))
      .orderBy(asc(mrpBomApprovalsTable.createdAt)),
  ]);

  const userIds = [bom.createdById, bom.approvedById].filter((v): v is string => v !== null);
  let createdByName: string | null = null;
  let approvedByName: string | null = null;
  if (userIds.length > 0) {
    const profiles = await db
      .select()
      .from(profilesTable)
      .where(and(eq(profilesTable.tenantId, tenantId), inArray(profilesTable.userId, userIds)));
    const nameByUserId = new Map(profiles.map((p) => [p.userId, `${p.firstName} ${p.lastName}`.trim()]));
    if (bom.createdById !== null) createdByName = nameByUserId.get(bom.createdById) ?? null;
    if (bom.approvedById !== null) approvedByName = nameByUserId.get(bom.approvedById) ?? null;
  }

  return res.json({ ...bom, items, substitutes, approvals, createdByName, approvedByName });
});

// GET /boms/:id/substitutes
bomsRouter.get("/:id/substitutes", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const [bom] = await db
    .select()
    .from(mrpBomsTable)
    .where(and(eq(mrpBomsTable.id, req.params["id"] as string), eq(mrpBomsTable.tenantId, tenantId)));
  if (!bom) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

  const substitutes = await db
    .select()
    .from(mrpBomSubstitutesTable)
    .where(and(eq(mrpBomSubstitutesTable.bomId, bom.id), eq(mrpBomSubstitutesTable.tenantId, tenantId)));

  return res.json(substitutes);
});

// POST /boms/:id/substitutes
bomsRouter.post("/:id/substitutes", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const [bom] = await db
    .select()
    .from(mrpBomsTable)
    .where(and(eq(mrpBomsTable.id, req.params["id"] as string), eq(mrpBomsTable.tenantId, tenantId)));
  if (!bom) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  if (bom.isLocked) return errorResponse(res, 409, "BOM_LOCKED", "BOM is locked");

  const parsed = addSubstituteSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const [substitute] = await db
    .insert(mrpBomSubstitutesTable)
    .values({
      tenantId,
      bomId: bom.id,
      groupId: parsed.data.groupId,
      componentSkuId: parsed.data.componentSkuId,
      priority: parsed.data.priority,
      isPreferred: parsed.data.isPreferred,
    })
    .returning();

  return res.status(201).json(substitute);
});

// DELETE /boms/:id/substitutes/:subId
bomsRouter.delete("/:id/substitutes/:subId", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const [bom] = await db
    .select()
    .from(mrpBomsTable)
    .where(and(eq(mrpBomsTable.id, req.params["id"] as string), eq(mrpBomsTable.tenantId, tenantId)));
  if (!bom) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  if (bom.isLocked) return errorResponse(res, 409, "BOM_LOCKED", "BOM is locked");

  const deleted = await db
    .delete(mrpBomSubstitutesTable)
    .where(
      and(
        eq(mrpBomSubstitutesTable.id, req.params["subId"] as string),
        eq(mrpBomSubstitutesTable.bomId, bom.id),
        eq(mrpBomSubstitutesTable.tenantId, tenantId),
      ),
    )
    .returning();

  if (deleted.length === 0) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  return res.status(204).send();
});

// GET /boms/:id/approvals
bomsRouter.get("/:id/approvals", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const [bom] = await db
    .select()
    .from(mrpBomsTable)
    .where(and(eq(mrpBomsTable.id, req.params["id"] as string), eq(mrpBomsTable.tenantId, tenantId)));
  if (!bom) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

  const approvals = await db
    .select()
    .from(mrpBomApprovalsTable)
    .where(and(eq(mrpBomApprovalsTable.bomId, bom.id), eq(mrpBomApprovalsTable.tenantId, tenantId)))
    .orderBy(asc(mrpBomApprovalsTable.createdAt));

  return res.json(approvals);
});

// POST /boms/:id/approvals — request approval. Moves a draft BOM to
// pending_approval so an approved decision can activate it.
bomsRouter.post("/:id/approvals", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const [bom] = await db
    .select()
    .from(mrpBomsTable)
    .where(and(eq(mrpBomsTable.id, req.params["id"] as string), eq(mrpBomsTable.tenantId, tenantId)));
  if (!bom) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  if (bom.isLocked) return errorResponse(res, 409, "BOM_LOCKED", "BOM is locked");

  const parsed = requestApprovalSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const requestedById = parsed.data.requestedById ?? (req.headers["x-user-id"] as string | undefined);
  if (!requestedById || !isValidUuid(requestedById)) {
    return errorResponse(res, 400, "VALIDATION_ERROR", "requestedById is required (request body or x-user-id header)");
  }

  const approval = await db.transaction(async (tx) => {
    const [created] = await tx
      .insert(mrpBomApprovalsTable)
      .values({ tenantId, bomId: bom.id, requestedById, status: "pending" })
      .returning();
    if (bom.status === "draft") {
      await tx
        .update(mrpBomsTable)
        .set({ status: "pending_approval", updatedAt: new Date() })
        .where(and(eq(mrpBomsTable.id, bom.id), eq(mrpBomsTable.tenantId, tenantId)));
    }
    return created;
  });

  return res.status(201).json(approval);
});

// PATCH /boms/:id/approvals/:approvalId — approve or reject
bomsRouter.patch("/:id/approvals/:approvalId", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const approverId = req.headers["x-user-id"] as string | undefined;
  if (!approverId || !isValidUuid(approverId)) {
    return errorResponse(res, 400, "VALIDATION_ERROR", "x-user-id header is required for approval decision");
  }

  const [bom] = await db
    .select()
    .from(mrpBomsTable)
    .where(and(eq(mrpBomsTable.id, req.params["id"] as string), eq(mrpBomsTable.tenantId, tenantId)));
  if (!bom) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  if (bom.isLocked) return errorResponse(res, 409, "BOM_LOCKED", "BOM is locked");

  const parsed = decideApprovalSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const [approval] = await db
    .select()
    .from(mrpBomApprovalsTable)
    .where(
      and(
        eq(mrpBomApprovalsTable.id, req.params["approvalId"] as string),
        eq(mrpBomApprovalsTable.bomId, bom.id),
        eq(mrpBomApprovalsTable.tenantId, tenantId),
      ),
    );
  if (!approval) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  if (approval.status !== "pending") {
    return errorResponse(res, 409, "APPROVAL_ALREADY_DECIDED", "Approval request already decided");
  }

  const decidedAt = new Date();
  const decided = await db.transaction(async (tx) => {
    const [updated] = await tx
      .update(mrpBomApprovalsTable)
      .set({
        status: parsed.data.status,
        decisionNotes: parsed.data.decisionNotes ?? null,
        approverId,
        decidedAt,
      })
      .where(
        and(
          eq(mrpBomApprovalsTable.id, approval.id),
          eq(mrpBomApprovalsTable.tenantId, tenantId),
        ),
      )
      .returning();

    if (parsed.data.status === "approved") {
      const bomPatch: Partial<typeof mrpBomsTable.$inferInsert> = {
        approvedById: approverId,
        approvedAt: decidedAt,
        updatedAt: new Date(),
      };
      if (bom.status === "pending_approval") bomPatch.status = "active";
      await tx
        .update(mrpBomsTable)
        .set(bomPatch)
        .where(and(eq(mrpBomsTable.id, bom.id), eq(mrpBomsTable.tenantId, tenantId)));
    }

    return updated;
  });

  return res.json(decided);
});

// GET /boms/:id
bomsRouter.get("/:id", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const [bom] = await db
    .select()
    .from(mrpBomsTable)
    .where(
      and(
        eq(mrpBomsTable.id, req.params["id"] as string),
        eq(mrpBomsTable.tenantId, tenantId),
      ),
    );

  if (!bom) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

  const items = await db
    .select()
    .from(mrpBomItemsTable)
    .where(eq(mrpBomItemsTable.bomId, bom.id));

  return res.json({ ...bom, items });
});

// PATCH /boms/:id
bomsRouter.patch("/:id", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = patchBomSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const [existing] = await db
    .select()
    .from(mrpBomsTable)
    .where(
      and(
        eq(mrpBomsTable.id, req.params["id"] as string),
        eq(mrpBomsTable.tenantId, tenantId),
      ),
    );

  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  if (existing.isLocked) return errorResponse(res, 409, "BOM_LOCKED", "BOM is locked");
  if (existing.status === "active" && parsed.data.status !== undefined) {
    return errorResponse(res, 422, "ERROR_422", "CANNOT_CHANGE_STATUS_OF_ACTIVE_BOM");
  }

  const [updated] = await db
    .update(mrpBomsTable)
    .set({ ...parsed.data, updatedAt: new Date() })
    .where(
      and(
        eq(mrpBomsTable.id, req.params["id"] as string),
        eq(mrpBomsTable.tenantId, tenantId),
      ),
    )
    .returning();

  return res.json(updated);
});

// POST /boms/:id/activate
bomsRouter.post("/:id/activate", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const [bom] = await db
    .select()
    .from(mrpBomsTable)
    .where(
      and(
        eq(mrpBomsTable.id, req.params["id"] as string),
        eq(mrpBomsTable.tenantId, tenantId),
      ),
    );

  if (!bom) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

  const items = await db
    .select()
    .from(mrpBomItemsTable)
    .where(eq(mrpBomItemsTable.bomId, bom.id));

  // Reject activation if BOM has no components
  if (items.length === 0) {
    return errorResponse(res, 422, "ERROR_422", "EMPTY_BOM");
  }

  // Validate all component SKUs are active
  for (const item of items) {
    const { found, isActive } = await checkSkuStatus(item.componentSkuId, tenantId);
    if (!found) {
      return errorResponse(res, 422, "SKU_NOT_FOUND", `Component SKU ${item.componentSkuId} not found`);
    }
    if (!isActive) {
      return errorResponse(res, 422, "SKU_INACTIVE", `Component SKU ${item.componentSkuId} is not active`);
    }
  }

  const [updated] = await db
    .update(mrpBomsTable)
    .set({ status: "active", updatedAt: new Date() })
    .where(
      and(
        eq(mrpBomsTable.id, req.params["id"] as string),
        eq(mrpBomsTable.tenantId, tenantId),
      ),
    )
    .returning();

  return res.json(updated);
});

// POST /boms/:id/clone — copy BOM (type=alternative, baseBomId=source) + items + substitutes
bomsRouter.post("/:id/clone", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const branchHeader = req.headers["x-branch-id"] as string | undefined;
  if (branchHeader !== undefined && !isValidUuid(branchHeader)) {
    return errorResponse(res, 400, "VALIDATION_ERROR", "Invalid x-branch-id header");
  }
  const userId = req.headers["x-user-id"] as string | undefined;

  const [source] = await db
    .select()
    .from(mrpBomsTable)
    .where(
      and(
        eq(mrpBomsTable.id, req.params["id"] as string),
        eq(mrpBomsTable.tenantId, tenantId),
      ),
    );
  if (!source) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

  const [items, substitutes] = await Promise.all([
    db.select().from(mrpBomItemsTable).where(eq(mrpBomItemsTable.bomId, source.id)),
    db.select().from(mrpBomSubstitutesTable).where(eq(mrpBomSubstitutesTable.bomId, source.id)),
  ]);

  const cloned = await db.transaction(async (tx) => {
    const [created] = await tx
      .insert(mrpBomsTable)
      .values({
        tenantId,
        branchId: branchHeader ?? null,
        parentSkuId: source.parentSkuId,
        version: source.version,
        type: "alternative",
        status: "draft",
        description: source.description,
        baseBomId: source.id,
        isTemplate: false,
        isLocked: false,
        createdById: userId ?? null,
      })
      .returning();

    if (items.length > 0) {
      await tx.insert(mrpBomItemsTable).values(
        items.map((item) => ({
          tenantId,
          bomId: created.id,
          componentSkuId: item.componentSkuId,
          childBomId: item.childBomId,
          quantity: item.quantity,
          unit: item.unit,
          sequence: item.sequence,
          scrapPercentage: item.scrapPercentage,
          yieldPercentage: item.yieldPercentage,
          isOptional: item.isOptional,
          substituteGroupId: item.substituteGroupId,
          isPhantom: item.isPhantom,
        })),
      );
    }

    if (substitutes.length > 0) {
      await tx.insert(mrpBomSubstitutesTable).values(
        substitutes.map((s) => ({
          tenantId,
          bomId: created.id,
          groupId: s.groupId,
          componentSkuId: s.componentSkuId,
          priority: s.priority,
          isPreferred: s.isPreferred,
        })),
      );
    }

    return created;
  });

  return res.status(201).json(cloned);
});

// POST /boms/:id/items
bomsRouter.post("/:id/items", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const [bom] = await db
    .select()
    .from(mrpBomsTable)
    .where(
      and(
        eq(mrpBomsTable.id, req.params["id"] as string),
        eq(mrpBomsTable.tenantId, tenantId),
      ),
    );

  if (!bom) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  if (bom.isLocked) return errorResponse(res, 409, "BOM_LOCKED", "BOM is locked");

  const parsed = addBomItemSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const [item] = await db
    .insert(mrpBomItemsTable)
    .values({
      tenantId,
      bomId: bom.id,
      componentSkuId: parsed.data.componentSkuId,
      childBomId: parsed.data.childBomId ?? null,
      quantity: String(parsed.data.quantity),
      unit: parsed.data.unit,
      sequence: parsed.data.sequence,
      scrapPercentage: String(parsed.data.scrapPercentage),
      yieldPercentage: String(parsed.data.yieldPercentage),
      isOptional: parsed.data.isOptional,
      substituteGroupId: parsed.data.substituteGroupId ?? null,
      isPhantom: parsed.data.isPhantom,
    })
    .returning();

  return res.status(201).json(item);
});

// PATCH /boms/:id/items/:itemId
bomsRouter.patch("/:id/items/:itemId", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const [bom] = await db
    .select()
    .from(mrpBomsTable)
    .where(
      and(
        eq(mrpBomsTable.id, req.params["id"] as string),
        eq(mrpBomsTable.tenantId, tenantId),
      ),
    );

  if (!bom) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  if (bom.isLocked) return errorResponse(res, 409, "BOM_LOCKED", "BOM is locked");

  const parsed = patchBomItemSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const [item] = await db
    .select()
    .from(mrpBomItemsTable)
    .where(
      and(
        eq(mrpBomItemsTable.id, req.params["itemId"] as string),
        eq(mrpBomItemsTable.bomId, bom.id),
        eq(mrpBomItemsTable.tenantId, tenantId),
      ),
    );
  if (!item) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

  const [updated] = await db
    .update(mrpBomItemsTable)
    .set({
      componentSkuId: parsed.data.componentSkuId,
      quantity: parsed.data.quantity !== undefined ? String(parsed.data.quantity) : undefined,
      unit: parsed.data.unit,
      sequence: parsed.data.sequence,
      childBomId: parsed.data.childBomId,
      scrapPercentage: parsed.data.scrapPercentage !== undefined ? String(parsed.data.scrapPercentage) : undefined,
      yieldPercentage: parsed.data.yieldPercentage !== undefined ? String(parsed.data.yieldPercentage) : undefined,
      isOptional: parsed.data.isOptional,
      substituteGroupId: parsed.data.substituteGroupId,
      isPhantom: parsed.data.isPhantom,
    })
    .where(
      and(
        eq(mrpBomItemsTable.id, item.id),
        eq(mrpBomItemsTable.tenantId, tenantId),
      ),
    )
    .returning();

  return res.json(updated);
});

// DELETE /boms/:id/items/:itemId
bomsRouter.delete("/:id/items/:itemId", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const [bom] = await db
    .select()
    .from(mrpBomsTable)
    .where(
      and(
        eq(mrpBomsTable.id, req.params["id"] as string),
        eq(mrpBomsTable.tenantId, tenantId),
      ),
    );

  if (!bom) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  if (bom.isLocked) return errorResponse(res, 409, "BOM_LOCKED", "BOM is locked");

  const deleted = await db
    .delete(mrpBomItemsTable)
    .where(
      and(
        eq(mrpBomItemsTable.id, req.params["itemId"] as string),
        eq(mrpBomItemsTable.bomId, bom.id),
        eq(mrpBomItemsTable.tenantId, tenantId),
      ),
    )
    .returning();

  if (deleted.length === 0) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  return res.status(204).send();
});

// POST /boms/:id/explode
bomsRouter.post("/:id/explode", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = explodeSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const [bom] = await db
    .select()
    .from(mrpBomsTable)
    .where(
      and(
        eq(mrpBomsTable.id, req.params["id"] as string),
        eq(mrpBomsTable.tenantId, tenantId),
      ),
    );

  if (!bom) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

  const visited = new Set<string>();
  const exploded = await explodeBom(bom.id, parsed.data.quantity, 1, visited);

  // Aggregate same componentSkuId across levels
  const aggregated = new Map<string, ExplodedItem>();
  for (const item of exploded) {
    const existing = aggregated.get(item.componentSkuId);
    if (existing) {
      existing.totalQuantity += item.totalQuantity;
    } else {
      aggregated.set(item.componentSkuId, { ...item });
    }
  }

  return res.json(Array.from(aggregated.values()));
});
