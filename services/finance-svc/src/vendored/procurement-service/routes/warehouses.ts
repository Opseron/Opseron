import { Router, Request, Response } from "express";
import { z } from "zod";
import { eq, and, asc } from "drizzle-orm";
import { db } from "../db.js";
import {
  procurementWarehousesTable,
  procurementWarehouseBinsTable,
  procurementPutawayRulesTable,
} from "../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";

export const warehousesRouter = Router();

// ── Putaway suggestion helper ──────────────────────────────────────────────

export async function suggestBin(
  tenantId: string,
  warehouseId: string,
  skuId: string | null,
): Promise<string | null> {
  const rules = await db
    .select()
    .from(procurementPutawayRulesTable)
    .where(
      and(
        eq(procurementPutawayRulesTable.tenantId, tenantId),
        eq(procurementPutawayRulesTable.warehouseId, warehouseId),
        eq(procurementPutawayRulesTable.isActive, true),
      ),
    )
    .orderBy(asc(procurementPutawayRulesTable.priority));

  // First try SKU-specific match, then wildcard
  if (skuId) {
    const specific = rules.find((r) => r.skuId === skuId);
    if (specific) return specific.binId;
  }
  const wildcard = rules.find((r) => r.skuId === null);
  return wildcard?.binId ?? null;
}

// ── Warehouse schemas ──────────────────────────────────────────────────────

const createWarehouseSchema = z.object({
  name: z.string().min(1),
  code: z.string().min(1).max(20),
  address: z.string().optional(),
  isDefault: z.boolean().default(false),
});

const updateWarehouseSchema = createWarehouseSchema.partial();

const createBinSchema = z.object({
  binCode: z.string().min(1).max(50),
  zone: z.string().default("storage"),
  maxCapacity: z.number().int().positive().optional(),
});

const updateBinSchema = createBinSchema.partial();

const createPutawayRuleSchema = z.object({
  binId: z.string().uuid(),
  skuId: z.string().uuid().optional(),
  productCategory: z.string().optional(),
  priority: z.number().int().default(10),
});

// ── Warehouses CRUD ────────────────────────────────────────────────────────

warehousesRouter.get("/", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const warehouses = await db
    .select()
    .from(procurementWarehousesTable)
    .where(eq(procurementWarehousesTable.tenantId, tenantId));

  return res.json(warehouses);
});

warehousesRouter.post("/", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = createWarehouseSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const [warehouse] = await db
    .insert(procurementWarehousesTable)
    .values({ tenantId, ...parsed.data })
    .returning();

  return res.status(201).json(warehouse);
});

warehousesRouter.patch("/:id", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const id = req.params["id"] as string;
  const parsed = updateWarehouseSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const [updated] = await db
    .update(procurementWarehousesTable)
    .set(parsed.data)
    .where(
      and(
        eq(procurementWarehousesTable.id, id),
        eq(procurementWarehousesTable.tenantId, tenantId),
      ),
    )
    .returning();

  if (!updated) return errorResponse(res, 404, "NOT_FOUND", "Warehouse not found");
  return res.json(updated);
});

warehousesRouter.delete("/:id", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const id = req.params["id"] as string;

  const [updated] = await db
    .update(procurementWarehousesTable)
    .set({ isActive: false })
    .where(
      and(
        eq(procurementWarehousesTable.id, id),
        eq(procurementWarehousesTable.tenantId, tenantId),
      ),
    )
    .returning();

  if (!updated) return errorResponse(res, 404, "NOT_FOUND", "Warehouse not found");
  return res.json({ success: true });
});

// ── Bins CRUD ──────────────────────────────────────────────────────────────

warehousesRouter.get("/:id/bins", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const warehouseId = req.params["id"] as string;

  const bins = await db
    .select()
    .from(procurementWarehouseBinsTable)
    .where(
      and(
        eq(procurementWarehouseBinsTable.warehouseId, warehouseId),
        eq(procurementWarehouseBinsTable.tenantId, tenantId),
      ),
    );

  return res.json(bins);
});

warehousesRouter.post("/:id/bins", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const warehouseId = req.params["id"] as string;
  const parsed = createBinSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const [bin] = await db
    .insert(procurementWarehouseBinsTable)
    .values({ tenantId, warehouseId, ...parsed.data })
    .returning();

  return res.status(201).json(bin);
});

warehousesRouter.patch("/:id/bins/:binId", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const warehouseId = req.params["id"] as string;
  const binId = req.params["binId"] as string;
  const parsed = updateBinSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const [updated] = await db
    .update(procurementWarehouseBinsTable)
    .set(parsed.data)
    .where(
      and(
        eq(procurementWarehouseBinsTable.id, binId),
        eq(procurementWarehouseBinsTable.warehouseId, warehouseId),
        eq(procurementWarehouseBinsTable.tenantId, tenantId),
      ),
    )
    .returning();

  if (!updated) return errorResponse(res, 404, "NOT_FOUND", "Bin not found");
  return res.json(updated);
});

warehousesRouter.delete("/:id/bins/:binId", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const warehouseId = req.params["id"] as string;
  const binId = req.params["binId"] as string;

  const [updated] = await db
    .update(procurementWarehouseBinsTable)
    .set({ isActive: false })
    .where(
      and(
        eq(procurementWarehouseBinsTable.id, binId),
        eq(procurementWarehouseBinsTable.warehouseId, warehouseId),
        eq(procurementWarehouseBinsTable.tenantId, tenantId),
      ),
    )
    .returning();

  if (!updated) return errorResponse(res, 404, "NOT_FOUND", "Bin not found");
  return res.json({ success: true });
});

// ── Putaway Rules CRUD ─────────────────────────────────────────────────────

warehousesRouter.get("/:id/putaway-rules", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const warehouseId = req.params["id"] as string;

  const rules = await db
    .select()
    .from(procurementPutawayRulesTable)
    .where(
      and(
        eq(procurementPutawayRulesTable.warehouseId, warehouseId),
        eq(procurementPutawayRulesTable.tenantId, tenantId),
      ),
    )
    .orderBy(asc(procurementPutawayRulesTable.priority));

  return res.json(rules);
});

warehousesRouter.post("/:id/putaway-rules", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const warehouseId = req.params["id"] as string;
  const parsed = createPutawayRuleSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const [rule] = await db
    .insert(procurementPutawayRulesTable)
    .values({ tenantId, warehouseId, ...parsed.data })
    .returning();

  return res.status(201).json(rule);
});

warehousesRouter.delete("/:id/putaway-rules/:ruleId", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const warehouseId = req.params["id"] as string;
  const ruleId = req.params["ruleId"] as string;

  const deleted = await db
    .delete(procurementPutawayRulesTable)
    .where(
      and(
        eq(procurementPutawayRulesTable.id, ruleId),
        eq(procurementPutawayRulesTable.warehouseId, warehouseId),
        eq(procurementPutawayRulesTable.tenantId, tenantId),
      ),
    )
    .returning();

  if (!deleted.length) return errorResponse(res, 404, "NOT_FOUND", "Putaway rule not found");
  return res.json({ success: true });
});
