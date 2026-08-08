import { Router, Request, Response } from "express";
import { z } from "zod";
import { eq, and, gte, gt, asc } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import * as schema from "../schema/index.js";
import { db, pool } from "../db.js";
import { mrpQualityInspectionsTable, mrpDefectsTable } from "../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";
import { emitAuditEvent } from "@Opseron/shared/createService.js";

export const qualityInspectionsRouter = Router();
export const defectsRouter = Router();

const createInspectionSchema = z.object({
  workOrderId: z.string().uuid().optional(),
  goodsReceiptId: z.string().uuid().optional(),
  inspectorId: z.string().uuid(),
  productSkuId: z.string().uuid(),
  sampleSize: z.number().int().positive(),
  passQuantity: z.number().int().nonnegative().default(0),
  failQuantity: z.number().int().nonnegative().default(0),
  outcome: z.enum(["pass", "fail", "conditional_pass"]),
  notes: z.string().optional(),
}).refine(
  (data) => data.workOrderId !== undefined || data.goodsReceiptId !== undefined,
  { message: "At least one of workOrderId or goodsReceiptId must be provided" },
);

const patchDefectSchema = z.object({
  status: z.enum(["open", "under_review", "resolved", "closed"]).optional(),
  correctiveAction: z.string().optional(),
  resolvedAt: z.string().datetime().optional(),
});

// GET /quality-inspections
qualityInspectionsRouter.get("/", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const { workOrderId, cursor, limit = "50" } = req.query as Record<string, string | undefined>;
  const limitNum = Math.min(200, Math.max(1, parseInt(limit ?? "50", 10) || 50));

  const conditions = [eq(mrpQualityInspectionsTable.tenantId, tenantId)];
  if (workOrderId) conditions.push(eq(mrpQualityInspectionsTable.workOrderId, workOrderId));
  if (cursor) conditions.push(gt(mrpQualityInspectionsTable.id, cursor));

  const rows = await db
    .select()
    .from(mrpQualityInspectionsTable)
    .where(and(...conditions))
    .orderBy(asc(mrpQualityInspectionsTable.id))
    .limit(limitNum);

  const nextCursor = rows.length === limitNum ? (rows.at(-1)?.id ?? null) : null;
  return res.json({ items: rows, nextCursor });
});

// POST /quality-inspections
qualityInspectionsRouter.post("/", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = createInspectionSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const txDb = drizzle(client, { schema });
    const [inspection] = await txDb
      .insert(mrpQualityInspectionsTable)
      .values({
        tenantId,
        workOrderId: parsed.data.workOrderId ?? null,
        goodsReceiptId: parsed.data.goodsReceiptId ?? null,
        inspectorId: parsed.data.inspectorId,
        productSkuId: parsed.data.productSkuId,
        sampleSize: parsed.data.sampleSize,
        passQuantity: parsed.data.passQuantity,
        failQuantity: parsed.data.failQuantity,
        outcome: parsed.data.outcome,
        notes: parsed.data.notes ?? null,
      })
      .returning();

    // Auto-create defect record if outcome is 'fail'
    if (parsed.data.outcome === "fail") {
      await txDb.insert(mrpDefectsTable).values({
        tenantId,
        inspectionId: inspection.id,
        productSkuId: parsed.data.productSkuId,
        defectType: "quality_failure",
        severity: "medium",
        status: "open",
      });
    }

    await client.query("COMMIT");
    return res.status(201).json(inspection);
  } catch (err) {
    try { await client.query("ROLLBACK"); } catch { /* original error wins */ }
    console.error("[mrp-service] POST /quality-inspections error:", err);
    return errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  } finally {
    client.release();
  }
});

// GET /quality-inspections/:id
qualityInspectionsRouter.get("/:id", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const [inspection] = await db
    .select()
    .from(mrpQualityInspectionsTable)
    .where(
      and(
        eq(mrpQualityInspectionsTable.id, req.params["id"] as string),
        eq(mrpQualityInspectionsTable.tenantId, tenantId),
      ),
    );

  if (!inspection) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

  const defects = await db
    .select()
    .from(mrpDefectsTable)
    .where(eq(mrpDefectsTable.inspectionId, inspection.id));

  return res.json({ ...inspection, defects });
});

// GET /quality-inspections/:id/defects
qualityInspectionsRouter.get("/:id/defects", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const [inspection] = await db
    .select()
    .from(mrpQualityInspectionsTable)
    .where(
      and(
        eq(mrpQualityInspectionsTable.id, req.params["id"] as string),
        eq(mrpQualityInspectionsTable.tenantId, tenantId),
      ),
    );

  if (!inspection) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

  const defects = await db
    .select()
    .from(mrpDefectsTable)
    .where(eq(mrpDefectsTable.inspectionId, inspection.id));

  return res.json(defects);
});

const addDefectSchema = z.object({
  description: z.string().min(1),
  severity: z.enum(["minor", "major", "critical"]),
});

// POST /quality-inspections/:id/defects
qualityInspectionsRouter.post("/:id/defects", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = addDefectSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const [inspection] = await db
    .select()
    .from(mrpQualityInspectionsTable)
    .where(
      and(
        eq(mrpQualityInspectionsTable.id, req.params["id"] as string),
        eq(mrpQualityInspectionsTable.tenantId, tenantId),
      ),
    );

  if (!inspection) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

  // Map minor/major/critical to the existing severity enum (low/medium/high/critical)
  const severityMap: Record<string, "low" | "medium" | "high" | "critical"> = {
    minor: "low",
    major: "high",
    critical: "critical",
  };

  const [defect] = await db
    .insert(mrpDefectsTable)
    .values({
      tenantId,
      inspectionId: inspection.id,
      productSkuId: inspection.productSkuId,
      defectType: "manual",
      severity: severityMap[parsed.data.severity]!,
      description: parsed.data.description,
      status: "open",
    })
    .returning();

  return res.status(201).json(defect);
});

const patchInspectionSchema = z.object({
  outcome: z.enum(["pass", "fail", "conditional_pass"]).optional(),
  inspectorId: z.string().uuid().optional(),
  productSkuId: z.string().uuid().optional(),
  sampleSize: z.number().int().positive().optional(),
  passQuantity: z.number().int().nonnegative().optional(),
  failQuantity: z.number().int().nonnegative().optional(),
  notes: z.string().optional(),
  inspectedAt: z.string().datetime().optional(),
});

// PATCH /quality-inspections/:id
qualityInspectionsRouter.patch("/:id", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = patchInspectionSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const [existing] = await db
    .select()
    .from(mrpQualityInspectionsTable)
    .where(
      and(
        eq(mrpQualityInspectionsTable.id, req.params["id"] as string),
        eq(mrpQualityInspectionsTable.tenantId, tenantId),
      ),
    );

  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

  const updateData: Record<string, unknown> = {};
  if (parsed.data.outcome !== undefined) updateData["outcome"] = parsed.data.outcome;
  if (parsed.data.inspectorId !== undefined) updateData["inspectorId"] = parsed.data.inspectorId;
  if (parsed.data.productSkuId !== undefined) updateData["productSkuId"] = parsed.data.productSkuId;
  if (parsed.data.sampleSize !== undefined) updateData["sampleSize"] = parsed.data.sampleSize;
  if (parsed.data.passQuantity !== undefined) updateData["passQuantity"] = parsed.data.passQuantity;
  if (parsed.data.failQuantity !== undefined) updateData["failQuantity"] = parsed.data.failQuantity;
  if (parsed.data.notes !== undefined) updateData["notes"] = parsed.data.notes;
  if (parsed.data.inspectedAt !== undefined) updateData["inspectedAt"] = new Date(parsed.data.inspectedAt);

  const [updated] = await db
    .update(mrpQualityInspectionsTable)
    .set(updateData)
    .where(
      and(
        eq(mrpQualityInspectionsTable.id, req.params["id"] as string),
        eq(mrpQualityInspectionsTable.tenantId, tenantId),
      ),
    )
    .returning();

  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "UPDATE", "quality_inspection", updated.id, "mrp-service", "success", { outcome: updated.outcome });

  return res.json(updated);
});

// DELETE /quality-inspections/:id
qualityInspectionsRouter.delete("/:id", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const [existing] = await db
    .select()
    .from(mrpQualityInspectionsTable)
    .where(
      and(
        eq(mrpQualityInspectionsTable.id, req.params["id"] as string),
        eq(mrpQualityInspectionsTable.tenantId, tenantId),
      ),
    );

  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

  await db
    .delete(mrpQualityInspectionsTable)
    .where(
      and(
        eq(mrpQualityInspectionsTable.id, req.params["id"] as string),
        eq(mrpQualityInspectionsTable.tenantId, tenantId),
      ),
    );

  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "DELETE", "quality_inspection", existing.id, "mrp-service", "success");

  return res.status(204).send();
});

// GET /defects
defectsRouter.get("/", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const rows = await db
    .select()
    .from(mrpDefectsTable)
    .where(eq(mrpDefectsTable.tenantId, tenantId));

  let filtered = rows;

  const productSkuFilter = req.query["productSkuId"] as string | undefined;
  if (productSkuFilter) {
    filtered = filtered.filter((r) => r.productSkuId === productSkuFilter);
  }

  const statusFilter = req.query["status"] as string | undefined;
  if (statusFilter) {
    filtered = filtered.filter((r) => r.status === statusFilter);
  }

  return res.json(filtered);
});

// GET /defects/rate — must be registered BEFORE /:id to avoid conflict
defectsRouter.get("/rate", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const productSkuId = req.query["productSkuId"] as string | undefined;
  const windowDays = parseInt((req.query["windowDays"] as string) ?? "30", 10);

  if (!productSkuId) {
    return errorResponse(res, 400, "VALIDATION_ERROR", "productSkuId query param is required");
  }

  const since = new Date();
  since.setDate(since.getDate() - windowDays);

  const inspections = await db
    .select()
    .from(mrpQualityInspectionsTable)
    .where(
      and(
        eq(mrpQualityInspectionsTable.tenantId, tenantId),
        eq(mrpQualityInspectionsTable.productSkuId, productSkuId),
        gte(mrpQualityInspectionsTable.inspectedAt, since),
      ),
    );

  const totalInspected = inspections.reduce((sum, i) => sum + i.sampleSize, 0);
  const totalFailed = inspections.reduce((sum, i) => sum + i.failQuantity, 0);
  const defectRate = totalInspected > 0 ? totalFailed / totalInspected : 0;

  return res.json({
    productSkuId,
    defectRate,
    totalInspected,
    totalFailed,
    windowDays,
  });
});

// PATCH /defects/:id
defectsRouter.patch("/:id", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = patchDefectSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const [existing] = await db
    .select()
    .from(mrpDefectsTable)
    .where(
      and(
        eq(mrpDefectsTable.id, req.params["id"] as string),
        eq(mrpDefectsTable.tenantId, tenantId),
      ),
    );

  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

  const updateData: Record<string, unknown> = { updatedAt: new Date() };
  if (parsed.data.status !== undefined) updateData["status"] = parsed.data.status;
  if (parsed.data.correctiveAction !== undefined) updateData["correctiveAction"] = parsed.data.correctiveAction;
  if (parsed.data.resolvedAt !== undefined) updateData["resolvedAt"] = new Date(parsed.data.resolvedAt);
  if (parsed.data.status === "resolved" && !parsed.data.resolvedAt) {
    updateData["resolvedAt"] = new Date();
  }

  const [updated] = await db
    .update(mrpDefectsTable)
    .set(updateData)
    .where(
      and(
        eq(mrpDefectsTable.id, req.params["id"] as string),
        eq(mrpDefectsTable.tenantId, tenantId),
      ),
    )
    .returning();

  return res.json(updated);
});
