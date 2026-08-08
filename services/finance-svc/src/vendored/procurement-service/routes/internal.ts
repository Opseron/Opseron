import { Router, Request, Response } from "express";
import { z } from "zod";
import { eq, and, inArray } from "drizzle-orm";
import pino from "pino";
import { db } from "../db.js";
import { procurementInventoryTable } from "../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";

const logger = pino({ level: process.env["LOG_LEVEL"] ?? "info", base: { service: "procurement-service" } });

export const internalRouter = Router();

const reserveLineSchema = z.object({
  skuId: z.string().uuid(),
  warehouseLocation: z.string().min(1),
  quantity: z.number().int().positive(),
});

const reserveSchema = z.object({
  orderId: z.string().uuid(),
  lines: z.array(reserveLineSchema).min(1),
});

const unreserveLineSchema = z.object({
  skuId: z.string().uuid(),
  warehouseLocation: z.string().min(1),
  quantity: z.number().int().positive(),
});

const unreserveSchema = z.object({
  orderId: z.string().uuid(),
  lines: z.array(unreserveLineSchema).min(1),
});

async function emitLowStockEvent(tenantId: string, skuId: string, availableQuantity: number, reorderPoint: number) {
  const notifUrl = process.env["NOTIFICATION_SERVICE_URL"] ?? "http://localhost:3010";
  try {
    await fetch(`${notifUrl}/api/notifications/emit`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-tenant-id": tenantId, "x-user-id": "system" },
      body: JSON.stringify({
        type: "low_stock",
        entityType: "inventory",
        entityId: skuId,
        payload: { skuId, availableQuantity, reorderPoint },
      }),
    });
  } catch (err) {
    logger.warn({ err, tenantId, skuId }, "[procurement-service] Failed to emit low_stock notification");
  }
}

// POST /internal/reserve — called by commerce-service on order confirmation (Req 9.3, 13.3)
internalRouter.post("/reserve", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = reserveSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const { orderId, lines } = parsed.data;
  const reserved = [];

  for (const line of lines) {
    const [inv] = await db
      .select()
      .from(procurementInventoryTable)
      .where(
        and(
          eq(procurementInventoryTable.tenantId, tenantId),
          eq(procurementInventoryTable.skuId, line.skuId),
          eq(procurementInventoryTable.warehouseLocation, line.warehouseLocation),
        ),
      );

    if (!inv) {
      return errorResponse(res, 422, "INVENTORY_NOT_FOUND", `No inventory record for SKU ${line.skuId} at location ${line.warehouseLocation}`);
    }

    if (inv.availableQuantity < line.quantity) {
      return errorResponse(res, 422, "INSUFFICIENT_INVENTORY", `Available quantity (${inv.availableQuantity}) is less than requested (${line.quantity}) for SKU ${line.skuId}`, { skuId: line.skuId, available: inv.availableQuantity, requested: line.quantity });
    }

    const newReserved = inv.reservedQuantity + line.quantity;
    const newAvailable = inv.onHandQuantity - newReserved;

    await db
      .update(procurementInventoryTable)
      .set({ reservedQuantity: newReserved, availableQuantity: newAvailable, updatedAt: new Date() })
      .where(eq(procurementInventoryTable.id, inv.id));

    reserved.push({ skuId: line.skuId, warehouseLocation: line.warehouseLocation, reservedQuantity: line.quantity });

    // Emit low_stock if available drops below reorder point (Req 13.4)
    if (newAvailable <= inv.reorderPoint) {
      emitLowStockEvent(tenantId, line.skuId, newAvailable, inv.reorderPoint).catch(() => {});
    }
  }

  return res.json({ orderId, reserved });
});

// POST /internal/unreserve — called by commerce-service to release a reservation
// taken by order confirmation (order-confirm compensation). Idempotent: releasing
// more than is currently reserved clamps to zero so repeated compensation runs
// (e.g. after a partial failure) are safe.

/**
 * Idempotent release amount: releasing more than what is currently reserved
 * clamps to the reserved quantity (and never goes negative). A repeated
 * unreserve for an already-fully-released line releases 0 instead of corrupting
 * the counters.
 */
export function computeRelease(reservedQuantity: number, requestedQuantity: number): number {
  if (reservedQuantity <= 0 || requestedQuantity <= 0) return 0;
  return Math.min(reservedQuantity, requestedQuantity);
}

internalRouter.post("/unreserve", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = unreserveSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const { orderId, lines } = parsed.data;
  const unreserved = [];

  for (const line of lines) {
    const [inv] = await db
      .select()
      .from(procurementInventoryTable)
      .where(
        and(
          eq(procurementInventoryTable.tenantId, tenantId),
          eq(procurementInventoryTable.skuId, line.skuId),
          eq(procurementInventoryTable.warehouseLocation, line.warehouseLocation),
        ),
      );

    if (!inv) {
      // Nothing reserved for this SKU/location — nothing to release.
      unreserved.push({ skuId: line.skuId, warehouseLocation: line.warehouseLocation, releasedQuantity: 0 });
      continue;
    }

    const released = computeRelease(inv.reservedQuantity, line.quantity);
    const newReserved = inv.reservedQuantity - released;
    const newAvailable = inv.onHandQuantity - newReserved;

    await db
      .update(procurementInventoryTable)
      .set({ reservedQuantity: newReserved, availableQuantity: newAvailable, updatedAt: new Date() })
      .where(eq(procurementInventoryTable.id, inv.id));

    unreserved.push({ skuId: line.skuId, warehouseLocation: line.warehouseLocation, releasedQuantity: released });
  }

  return res.json({ orderId, unreserved });
});

const inventoryAdjustSchema = z.object({
  skuId: z.string().uuid(),
  quantity: z.number().positive(),
  location: z.string().min(1),
  reason: z.string().optional(),
  referenceId: z.string().uuid().optional(),
});

// POST /internal/inventory/adjust — called by commerce-service on return-order
// receipt to restore returned (resalable) inventory back to on-hand stock.
// Previously dead: the route did not exist (404) and the caller defaulted to a
// dead port (P3.6.1 gap 3). Idempotent at the caller level (return receipt is
// gated on the draft→received/completed status claim); a missing inventory
// record is created rather than erroring.
internalRouter.post("/inventory/adjust", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = inventoryAdjustSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const { skuId, quantity, location, reason, referenceId } = parsed.data;
  // Normalize the caller's "default" fallback to the canonical "DEFAULT" location.
  const normalizedLocation = location === "default" ? "DEFAULT" : location;

  const [existing] = await db
    .select()
    .from(procurementInventoryTable)
    .where(
      and(
        eq(procurementInventoryTable.tenantId, tenantId),
        eq(procurementInventoryTable.skuId, skuId),
        eq(procurementInventoryTable.warehouseLocation, normalizedLocation),
      ),
    )
    .limit(1);

  if (!existing) {
    await db.insert(procurementInventoryTable).values({
      tenantId,
      skuId,
      warehouseLocation: normalizedLocation,
      onHandQuantity: quantity,
      reservedQuantity: 0,
      availableQuantity: quantity,
      reorderPoint: 0,
      updatedAt: new Date(),
    });
    logger.info({ tenantId, skuId, quantity, reason }, "Inventory record created via adjust (return receipt)");
  } else {
    await db
      .update(procurementInventoryTable)
      .set({
        onHandQuantity: existing.onHandQuantity + quantity,
        availableQuantity: existing.availableQuantity + quantity,
        updatedAt: new Date(),
      })
      .where(eq(procurementInventoryTable.id, existing.id));
    logger.info({ tenantId, skuId, quantity, reason }, "Inventory restored via adjust (return receipt)");
  }

  const finalAvailable = existing ? existing.availableQuantity + quantity : quantity;
  const reorderPoint = existing?.reorderPoint ?? 0;
  if (finalAvailable <= reorderPoint) {
    void emitLowStockEvent(tenantId, skuId, finalAvailable, reorderPoint).catch(() => {});
  }

  return res.json({
    ok: true,
    skuId,
    warehouseLocation: normalizedLocation,
    adjustedQuantity: quantity,
    onHandQuantity: existing ? existing.onHandQuantity + quantity : quantity,
    availableQuantity: finalAvailable,
    reason,
    referenceId,
  });
});

// GET /internal/skus/:skuId/open-orders — called by catalog-service to check before deactivation
internalRouter.get("/skus/:skuId/open-orders", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  // A SKU has open orders in procurement if there's reserved inventory for it
  const [inv] = await db
    .select()
    .from(procurementInventoryTable)
    .where(
      and(
        eq(procurementInventoryTable.tenantId, tenantId),
        eq(procurementInventoryTable.skuId, req.params["skuId"] as string),
      ),
    );

  const hasOpenOrders = inv ? inv.reservedQuantity > 0 : false;
  return res.json({ hasOpenOrders });
});

const inventoryLevelsSchema = z.object({
  skuIds: z.array(z.string().uuid()).min(1),
});

// POST /internal/inventory-levels — called by mrp-service during netting to get
// current on-hand/available per SKU. R1: this used to 404 (no matching route),
// which forced MRP to treat every SKU as zero-stock.
internalRouter.post("/inventory-levels", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = inventoryLevelsSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const rows = await db
    .select()
    .from(procurementInventoryTable)
    .where(
      and(
        eq(procurementInventoryTable.tenantId, tenantId),
        inArray(procurementInventoryTable.skuId, parsed.data.skuIds),
      ),
    );

  // scheduledReceipts are not tracked here (in-transit PO quantities are
  // computed separately by mrpRuns) — reported as 0, matching the MRP contract.
  return res.json(
    rows.map((r) => ({
      skuId: r.skuId,
      onHand: r.onHandQuantity,
      available: r.availableQuantity,
      reserved: r.reservedQuantity,
      reorderPoint: r.reorderPoint,
      scheduledReceipts: 0,
    })),
  );
});

// ── KPI stats endpoints — called by reports-service kpiComputation ────────────

import { sql } from "drizzle-orm";
import { procurementPurchaseOrdersTable, procurementPoLineItemsTable } from "../schema/index.js";

/**
 * GET /internal/stats/accounts-payable?tenantId=
 * Returns total value of approved/partially-received POs (accounts payable proxy).
 */
internalRouter.get("/stats/accounts-payable", async (req: Request, res: Response) => {
  const tenantId = (req.query["tenantId"] ?? req.headers["x-tenant-id"]) as string | undefined;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "tenantId is required");

  try {
    const [row] = await db
      .select({
        value: sql<number>`coalesce(sum(${procurementPurchaseOrdersTable.total}::numeric), 0)::float`,
        currency: sql<string>`coalesce(max(${procurementPurchaseOrdersTable.currency}), 'USD')`,
      })
      .from(procurementPurchaseOrdersTable)
      .where(
        and(
          eq(procurementPurchaseOrdersTable.tenantId, tenantId),
          sql`${procurementPurchaseOrdersTable.status} in ('approved', 'partially_received')`,
        ),
      );
    return res.json({ value: row?.value ?? 0, currency: row?.currency ?? "USD" });
  } catch {
    return res.json({ value: 0, currency: "USD" });
  }
});

/**
 * GET /internal/stats/inventory-turnover?tenantId=
 * Returns inventory turnover ratio (COGS / avg on-hand).
 */
internalRouter.get("/stats/inventory-turnover", async (req: Request, res: Response) => {
  const tenantId = (req.query["tenantId"] ?? req.headers["x-tenant-id"]) as string | undefined;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "tenantId is required");

  try {
    const [cogsRow] = await db
      .select({
        cogs: sql<number>`coalesce(sum(${procurementPoLineItemsTable.lineTotal}::numeric), 0)::float`,
      })
      .from(procurementPoLineItemsTable)
      .innerJoin(
        procurementPurchaseOrdersTable,
        eq(procurementPoLineItemsTable.purchaseOrderId, procurementPurchaseOrdersTable.id),
      )
      .where(
        and(
          eq(procurementPoLineItemsTable.tenantId, tenantId),
          sql`${procurementPurchaseOrdersTable.status} in ('partially_received', 'received')`,
          sql`${procurementPurchaseOrdersTable.createdAt} >= now() - interval '12 months'`,
        ),
      );

    const [avgRow] = await db
      .select({
        avgOnHand: sql<number>`coalesce(avg(${procurementInventoryTable.onHandQuantity}), 0)::float`,
      })
      .from(procurementInventoryTable)
      .where(eq(procurementInventoryTable.tenantId, tenantId));

    const cogs = cogsRow?.cogs ?? 0;
    const avg  = avgRow?.avgOnHand ?? 0;
    const turnover = avg === 0 ? 0 : Math.round((cogs / avg) * 100) / 100;
    return res.json({ value: turnover });
  } catch {
    return res.json({ value: 0 });
  }
});
