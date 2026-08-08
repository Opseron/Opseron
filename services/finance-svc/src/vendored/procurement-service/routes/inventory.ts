import { Router } from "express";
import { z } from "zod";
import { eq, and, gt } from "drizzle-orm";
import { db } from "../db.js";
import {
  procurementInventoryTable,
  procurementInventoryTransfersTable,
  procurementInventoryCostLayersTable,
} from "../schema/index.js";
import { financeInventoryValuationHistoryTable } from "../../finance-service/schema/index.js";
import { consumeFIFO, consumeAVCO, type ConsumeResult } from "../lib/inventoryCosting.js";
import { emitAuditEvent } from "@Opseron/shared/createService.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";
import { internalAuthHeaders } from "@Opseron/shared/middleware/requireInternalToken.js";

export const inventoryRouter = Router();

const createInventorySchema = z.object({
  skuId: z.string().uuid(),
  warehouseLocation: z.string().min(1),
  onHandQuantity: z.number().int().min(0).default(0),
  reservedQuantity: z.number().int().min(0).default(0),
  reorderPoint: z.number().int().min(0).default(0),
});

const transferSchema = z.object({
  skuId: z.string().uuid(),
  fromLocation: z.string().min(1),
  toLocation: z.string().min(1),
  quantity: z.number().int().positive(),
  notes: z.string().optional(),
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
    console.warn("[procurement-service] Failed to emit low_stock notification:", err);
  }
}

// GET /inventory
inventoryRouter.get("/", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const { cursor, limit = "50" } = req.query as Record<string, string | undefined>;
  const limitNum = Math.min(200, Math.max(1, parseInt(limit ?? "50", 10) || 50));

  const conditions = [eq(procurementInventoryTable.tenantId, tenantId)];
  if (cursor) conditions.push(gt(procurementInventoryTable.id, cursor));

  const rows = await db
    .select()
    .from(procurementInventoryTable)
    .where(and(...conditions))
    .orderBy(procurementInventoryTable.id)
    .limit(limitNum);

  const nextCursor = rows.length === limitNum ? (rows.at(-1)?.id ?? null) : null;
  return res.json({ items: rows, nextCursor });
});

// POST /inventory
inventoryRouter.post("/", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = createInventorySchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const { onHandQuantity, reservedQuantity, ...rest } = parsed.data;
  const availableQuantity = onHandQuantity - reservedQuantity;

  const [row] = await db
    .insert(procurementInventoryTable)
    .values({ ...rest, tenantId, onHandQuantity, reservedQuantity, availableQuantity })
    .returning();

  return res.status(201).json(row);
});

// GET /inventory/valuation — returns inventory value per SKU using cost layers
inventoryRouter.get("/valuation", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  // Aggregate cost layers by skuId + warehouseLocation
  const layers = await db
    .select()
    .from(procurementInventoryCostLayersTable)
    .where(
      and(
        eq(procurementInventoryCostLayersTable.tenantId, tenantId),
        gt(procurementInventoryCostLayersTable.remainingQuantity, "0")
      )
    );

  // Group by skuId
  const valuationMap = new Map<string, { skuId: string; totalQuantity: number; totalValue: number; averageCost: number; currency: string }>();

  for (const layer of layers) {
    const qty = parseFloat(layer.remainingQuantity);
    const cost = parseFloat(layer.unitCost);
    const existing = valuationMap.get(layer.skuId);
    if (existing) {
      existing.totalQuantity += qty;
      existing.totalValue += qty * cost;
      existing.averageCost = existing.totalValue / existing.totalQuantity;
    } else {
      valuationMap.set(layer.skuId, {
        skuId: layer.skuId,
        totalQuantity: qty,
        totalValue: qty * cost,
        averageCost: cost,
        currency: layer.currency,
      });
    }
  }

  const result = Array.from(valuationMap.values()).map(v => ({
    ...v,
    totalQuantity: parseFloat(v.totalQuantity.toFixed(4)),
    totalValue: parseFloat(v.totalValue.toFixed(4)),
    averageCost: parseFloat(v.averageCost.toFixed(4)),
  }));

  return res.json(result);
});

// GET /inventory/alerts — items at or below reorder point
inventoryRouter.get("/alerts", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const rows = await db
    .select()
    .from(procurementInventoryTable)
    .where(eq(procurementInventoryTable.tenantId, tenantId));

  const alerts = rows.filter(r => r.availableQuantity <= r.reorderPoint);
  return res.json(alerts);
});

// GET /inventory/:id
inventoryRouter.get("/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const [row] = await db
    .select()
    .from(procurementInventoryTable)
    .where(
      and(
        eq(procurementInventoryTable.id, req.params.id as string),
        eq(procurementInventoryTable.tenantId, tenantId),
      ),
    );

  if (!row) return errorResponse(res, 404, "NOT_FOUND", "Inventory record not found");
  return res.json(row);
});

// POST /inventory/transfer — move stock between locations (Req 13.5)
inventoryRouter.post("/transfer", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  const userId = req.headers["x-user-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = transferSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const { skuId, fromLocation, toLocation, quantity, notes } = parsed.data;

  // Fetch source inventory
  const [source] = await db
    .select()
    .from(procurementInventoryTable)
    .where(
      and(
        eq(procurementInventoryTable.tenantId, tenantId),
        eq(procurementInventoryTable.skuId, skuId),
        eq(procurementInventoryTable.warehouseLocation, fromLocation),
      ),
    );

  if (!source) return errorResponse(res, 404, "NOT_FOUND", "Source inventory record not found");
  if (source.availableQuantity < quantity) {
    return errorResponse(res, 422, "INSUFFICIENT_AVAILABLE_QUANTITY", `Available quantity (${source.availableQuantity}) is less than transfer quantity (${quantity})`);
  }

  // Deduct from source
  const newSourceOnHand = source.onHandQuantity - quantity;
  const newSourceAvailable = newSourceOnHand - source.reservedQuantity;
  await db
    .update(procurementInventoryTable)
    .set({ onHandQuantity: newSourceOnHand, availableQuantity: newSourceAvailable, updatedAt: new Date() })
    .where(eq(procurementInventoryTable.id, source.id));

  // Add to destination (upsert)
  const [dest] = await db
    .select()
    .from(procurementInventoryTable)
    .where(
      and(
        eq(procurementInventoryTable.tenantId, tenantId),
        eq(procurementInventoryTable.skuId, skuId),
        eq(procurementInventoryTable.warehouseLocation, toLocation),
      ),
    );

  if (dest) {
    const newDestOnHand = dest.onHandQuantity + quantity;
    const newDestAvailable = newDestOnHand - dest.reservedQuantity;
    await db
      .update(procurementInventoryTable)
      .set({ onHandQuantity: newDestOnHand, availableQuantity: newDestAvailable, updatedAt: new Date() })
      .where(eq(procurementInventoryTable.id, dest.id));
  } else {
    await db.insert(procurementInventoryTable).values({
      tenantId,
      skuId,
      warehouseLocation: toLocation,
      onHandQuantity: quantity,
      reservedQuantity: 0,
      availableQuantity: quantity,
    });
  }

  // Audit log
  const [transfer] = await db
    .insert(procurementInventoryTransfersTable)
    .values({
      tenantId,
      skuId,
      fromLocation,
      toLocation,
      quantity,
      transferredById: userId ?? "system",
      notes,
    })
    .returning();

  // Emit low_stock if source drops below reorder point (Req 13.4)
  if (newSourceAvailable <= source.reorderPoint) {
    emitLowStockEvent(tenantId, skuId, newSourceAvailable, source.reorderPoint).catch(() => {});
  }

  return res.status(201).json(transfer);
});

// POST /inventory/issue — consume inventory (issue) for production/consumption,
// deducting on-hand stock and cost layers and posting COGS to finance.
const issueSchema = z.object({
  skuId: z.string().uuid(),
  warehouseLocation: z.string().min(1),
  quantity: z.number().int().positive(),
  costingMethod: z.enum(["fifo", "avco"]).default("fifo"),
  reason: z.string().optional(),
});

inventoryRouter.post("/issue", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  const userId = req.headers["x-user-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = issueSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const { skuId, warehouseLocation, quantity, costingMethod, reason } = parsed.data;

  // Check availability
  const [inventoryRow] = await db
    .select()
    .from(procurementInventoryTable)
    .where(
      and(
        eq(procurementInventoryTable.tenantId, tenantId),
        eq(procurementInventoryTable.skuId, skuId),
        eq(procurementInventoryTable.warehouseLocation, warehouseLocation),
      ),
    );

  if (!inventoryRow) return errorResponse(res, 404, "NOT_FOUND", "Inventory record not found");
  if (inventoryRow.onHandQuantity < quantity) {
    return errorResponse(res, 422, "INSUFFICIENT_INVENTORY", `On-hand quantity (${inventoryRow.onHandQuantity}) is less than issue quantity (${quantity})`);
  }

  const now = new Date();
  const periodYear = now.getFullYear();
  const periodMonth = now.getMonth() + 1;

  let consume: ConsumeResult;
  let newAvailable: number;
  try {
    const result = await db.transaction(async (tx) => {
      // Consume cost layers (FIFO or AVCO) within the same transaction
      const consumed = costingMethod === "avco"
        ? await consumeAVCO(tenantId, skuId, warehouseLocation, quantity, tx)
        : await consumeFIFO(tenantId, skuId, warehouseLocation, quantity, tx);

      // Deduct on-hand inventory
      const newOnHand = inventoryRow.onHandQuantity - quantity;
      const available = newOnHand - inventoryRow.reservedQuantity;
      await tx
        .update(procurementInventoryTable)
        .set({ onHandQuantity: newOnHand, availableQuantity: available, updatedAt: now })
        .where(eq(procurementInventoryTable.id, inventoryRow.id));

      // Write valuation history snapshot (quantity consumed, unit cost, method)
      const unitCost = quantity > 0 ? consumed.totalCost / quantity : 0;
      await tx.insert(financeInventoryValuationHistoryTable).values({
        tenantId,
        itemId: skuId,
        warehouseId: null,
        valuationMethod: costingMethod,
        periodYear,
        periodMonth,
        quantity: quantity.toFixed(4),
        unitCost: unitCost.toFixed(4),
        totalValue: consumed.totalCost.toFixed(2),
        snapshotAt: now,
        createdById: userId || null,
      });

      return { consumed, newAvailable: available };
    });
    consume = result.consumed;
    newAvailable = result.newAvailable;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[inventory] POST /inventory/issue error:", message);
    return errorResponse(res, 422, "CONSUMPTION_FAILED", message);
  }

  // After the transaction: post COGS to finance and AWAIT the response. If the
  // finance POST fails, stock is already deducted — do NOT roll back; instead
  // emit an audit event with outcome "failure" so the gap is visible.
  const financeUrl = process.env["FINANCE_SERVICE_URL"] ?? "http://localhost:3015";
  let cogsRecorded = false;
  try {
    const cogsRes = await fetch(`${financeUrl}/api/finance/internal/cogs-recorded`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-tenant-id": tenantId, ...internalAuthHeaders() },
      body: JSON.stringify({
        eventType: "cogs_recorded",
        tenantId,
        payload: {
          skuId,
          warehouseLocation,
          quantity,
          totalCost: consume.totalCost,
          currency: consume.currency,
          costingMethod,
          recordedAt: now.toISOString(),
        },
      }),
    });
    cogsRecorded = cogsRes.ok;
    if (!cogsRes.ok) {
      console.warn(`[inventory] cogs-recorded returned ${cogsRes.status}`);
    }
  } catch (err) {
    console.warn("[inventory] Failed to record COGS with finance-service:", err);
  }

  const outcome = cogsRecorded ? "success" : "failure";
  void emitAuditEvent(
    tenantId,
    userId || null,
    "CREATE",
    "inventory_issue",
    skuId,
    "finance-service",
    outcome,
    { skuId, warehouseLocation, quantity, totalCost: consume.totalCost, currency: consume.currency, costingMethod, reason, cogsRecorded },
  );

  // Emit low_stock if the issue drops the location at/below its reorder point
  if (newAvailable <= inventoryRow.reorderPoint) {
    emitLowStockEvent(tenantId, skuId, newAvailable, inventoryRow.reorderPoint).catch(() => {});
  }

  const body: Record<string, unknown> = {
    skuId,
    warehouseLocation,
    quantity,
    totalCost: consume.totalCost,
    currency: consume.currency,
    costingMethod,
    layersConsumed: consume.layersConsumed,
    cogsRecorded,
  };
  if (!cogsRecorded) {
    body["warning"] = "Stock consumed but COGS journal could not be recorded with finance-service";
  }
  return res.status(201).json(body);
});
