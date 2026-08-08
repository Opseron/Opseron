import { Router, Request, Response } from "express";
import { z } from "zod";
import { eq, and, asc, desc, count, or, isNull } from "drizzle-orm";
import { randomUUID } from "crypto";
import { db } from "../db.js";
import {
  mrpCalculationRunsTable,
  mrpPlannedOrdersTable,
  mrpBomsTable,
  mrpBomItemsTable,
  mrpCapacityCalendarsTable,
  mrpCapacityExceptionsTable,
  mrpDemandForecastInputsTable,
} from "../schema/index.js";
import { publishPlannedOrderCreated } from "../kafka/producer.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";
import { internalAuthHeaders } from "@Opseron/shared/middleware/requireInternalToken.js";

// ─── Demand Forecast Helper ───────────────────────────────────────────────────

/**
 * Fetch demand forecast inputs stored from procurement-service Kafka events.
 * Returns a map of skuId → effectiveQuantity for the current/upcoming period.
 * REQ-BE-12: these are merged into gross requirements before BOM explosion.
 */
async function fetchStoredDemandForecasts(
  tenantId: string,
): Promise<Map<string, number>> {
  const now = new Date();
  // Current period (YYYY-MM) and next period
  const currentPeriod = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const nextMonth = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  const nextPeriod = `${nextMonth.getFullYear()}-${String(nextMonth.getMonth() + 1).padStart(2, "0")}`;

  const inputs = await db
    .select()
    .from(mrpDemandForecastInputsTable)
    .where(eq(mrpDemandForecastInputsTable.tenantId, tenantId));

  const forecastMap = new Map<string, number>();
  for (const input of inputs) {
    // Include current and next period forecasts as demand inputs
    if (input.forecastPeriod === currentPeriod || input.forecastPeriod === nextPeriod) {
      const existing = forecastMap.get(input.skuId) ?? 0;
      forecastMap.set(input.skuId, existing + input.effectiveQuantity);
    }
  }
  return forecastMap;
}

export const mrpRunsRouter = Router();

// ─── Types ────────────────────────────────────────────────────────────────────

interface PlannedOrder {
  materialSkuId: string;
  quantity: number;
  dueDate: Date;
  estimatedCost: number | null;
  costStaleness: boolean;
  category: string;
}

interface CapacityConflict {
  period: string;
  requiredHours: number;
  availableHours: number;
  overloadedBy: number;
}

interface FinanceMaterialCost {
  skuId: string;
  unitCost: number;
  category: string;
}

// ─── External Service Helpers ─────────────────────────────────────────────────

/** Fetch open sales orders from Commerce_Service */
async function fetchOpenSalesOrders(
  tenantId: string,
): Promise<Array<{ skuId: string; quantity: number; dueDate?: string }>> {
  const commerceUrl = process.env["COMMERCE_SERVICE_URL"] ?? "http://localhost:3003";
  try {
    const res = await fetch(`${commerceUrl}/internal/open-sales-orders`, {
      headers: { "Content-Type": "application/json", "x-tenant-id": tenantId, ...internalAuthHeaders() },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return [];
    return (await res.json()) as Array<{ skuId: string; quantity: number; dueDate?: string }>;
  } catch {
    return [];
  }
}

/** Fetch inventory levels from Procurement_Service */
async function fetchInventoryLevels(
  skuIds: string[],
  tenantId: string,
): Promise<Map<string, { onHand: number; scheduledReceipts: number }>> {
  const procurementUrl = process.env["PROCUREMENT_SERVICE_URL"] ?? "http://localhost:3015";
  try {
    const res = await fetch(`${procurementUrl}/api/procurement/internal/inventory-levels`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-tenant-id": tenantId, ...internalAuthHeaders() },
      body: JSON.stringify({ skuIds }),
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return new Map();
    const data = (await res.json()) as Array<{
      skuId: string;
      onHand: number;
      scheduledReceipts: number;
    }>;
    const map = new Map<string, { onHand: number; scheduledReceipts: number }>();
    for (const item of data) map.set(item.skuId, item);
    return map;
  } catch {
    return new Map();
  }
}

/** Fetch material metadata (lead time, order multiple, category) from sales-svc (catalog module) */
async function fetchMaterialMetadata(
  skuIds: string[],
  tenantId: string,
): Promise<Map<string, { leadTimeDays: number; orderMultiple: number; category: string }>> {
  const catalogUrl = process.env["SALES_SERVICE_URL"] ?? "http://localhost:3003";
  try {
    const res = await fetch(`${catalogUrl}/api/catalog/internal/sku-metadata`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-tenant-id": tenantId, ...internalAuthHeaders() },
      body: JSON.stringify({ skuIds }),
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return new Map();
    const data = (await res.json()) as Array<{
      skuId: string;
      leadTimeDays: number;
      orderMultiple: number;
      category: string;
    }>;
    const map = new Map<string, { leadTimeDays: number; orderMultiple: number; category: string }>();
    for (const item of data) map.set(item.skuId, item);
    return map;
  } catch {
    return new Map();
  }
}

/** Fetch material costs from Finance_Service */
async function fetchMaterialCosts(
  skuIds: string[],
  tenantId: string,
): Promise<{ costs: Map<string, FinanceMaterialCost>; stale: boolean }> {
  const financeUrl = process.env["FINANCE_SERVICE_URL"] ?? "http://localhost:3015";
  try {
    const res = await fetch(`${financeUrl}/internal/material-costs`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-tenant-id": tenantId, ...internalAuthHeaders() },
      body: JSON.stringify({ skuIds }),
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return { costs: new Map(), stale: true };
    const data = (await res.json()) as FinanceMaterialCost[];
    const map = new Map<string, FinanceMaterialCost>();
    for (const item of data) map.set(item.skuId, item);
    return { costs: map, stale: false };
  } catch {
    return { costs: new Map(), stale: true };
  }
}

// ─── BOM Explosion ────────────────────────────────────────────────────────────

/**
 * Recursively explode a BOM up to MAX_DEPTH levels.
 * Throws with CIRCULAR_BOM_REFERENCE if a cycle is detected.
 * Uses `path` (ordered ancestor chain) for cycle detection rather than a flat
 * visited set so the same sub-BOM can appear in different branches.
 */
const MAX_BOM_DEPTH = 10;

export async function explodeBom(
  bomId: string,
  grossQty: number,
  path: string[],          // ancestor bomIds — used for cycle detection
  accumulator: Map<string, number>,
  depth: number = 0,
): Promise<void> {
  if (depth >= MAX_BOM_DEPTH) return; // hard depth cap

  if (path.includes(bomId)) {
    throw Object.assign(new Error(`CIRCULAR_BOM_REFERENCE`), { bomId });
  }

  const items = await db
    .select()
    .from(mrpBomItemsTable)
    .where(eq(mrpBomItemsTable.bomId, bomId));

  const newPath = [...path, bomId];

  for (const item of items) {
    const qty = Number(item.quantity) * grossQty;

    if (item.childBomId) {
      // Recurse into sub-assembly BOM
      await explodeBom(item.childBomId, qty, newPath, accumulator, depth + 1);
    } else {
      const existing = accumulator.get(item.componentSkuId) ?? 0;
      accumulator.set(item.componentSkuId, existing + qty);
    }
  }
}

// ─── Capacity Helpers ─────────────────────────────────────────────────────────

function computeAvailableHours(
  date: Date,
  calendars: Array<{
    standardStartTime: string;
    standardEndTime: string;
    workDays: string[];
  }>,
  exceptions: Array<{ exceptionDate: string; exceptionType: string }>,
): number {
  const dayNames = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
  const dayName = dayNames[date.getDay()];
  const dateStr = date.toISOString().split("T")[0];

  const isException = exceptions.some((e) => e.exceptionDate === dateStr);
  if (isException) return 0;

  const calendar = calendars[0];
  if (!calendar) return 8;

  if (!calendar.workDays.includes(dayName!)) return 0;

  const [startH, startM] = calendar.standardStartTime.split(":").map(Number);
  const [endH, endM] = calendar.standardEndTime.split(":").map(Number);
  return (endH! * 60 + endM! - (startH! * 60 + startM!)) / 60;
}

function checkCapacityConstraints(
  plannedOrders: PlannedOrder[],
  calendars: Array<{
    standardStartTime: string;
    standardEndTime: string;
    workDays: string[];
  }>,
  exceptions: Array<{ exceptionDate: string; exceptionType: string }>,
): CapacityConflict[] {
  const periodLoad = new Map<string, number>();
  for (const order of plannedOrders) {
    const period = order.dueDate.toISOString().split("T")[0]!;
    const existing = periodLoad.get(period) ?? 0;
    periodLoad.set(period, existing + order.quantity / 100);
  }

  const conflicts: CapacityConflict[] = [];
  for (const [period, requiredHours] of periodLoad.entries()) {
    const date = new Date(period);
    const availableHours = computeAvailableHours(date, calendars, exceptions);
    if (requiredHours > availableHours) {
      conflicts.push({
        period,
        requiredHours: Math.round(requiredHours * 100) / 100,
        availableHours,
        overloadedBy: Math.round((requiredHours - availableHours) * 100) / 100,
      });
    }
  }
  return conflicts;
}

// ─── Core MRP Algorithm ───────────────────────────────────────────────────────

async function runMrpCalculation(
  tenantId: string,
  runId: string,
  grossRequirements: Array<{ skuId: string; quantity: number; dueDate?: string }>,
): Promise<{
  plannedOrders: PlannedOrder[];
  capacityConflicts: CapacityConflict[];
  componentCount: number;
  forecastInputCount: number;
}> {
  // Step 1: Merge demand forecast inputs from procurement-service (REQ-BE-12)
  // Stored forecasts are fetched from mrp_demand_forecast_inputs (populated via Kafka).
  // They are merged into gross requirements so forecast demand drives MRP alongside open orders.
  const forecastMap = await fetchStoredDemandForecasts(tenantId);
  const mergedRequirements = [...grossRequirements];
  for (const [skuId, forecastQty] of forecastMap.entries()) {
    const existing = mergedRequirements.find((r) => r.skuId === skuId);
    if (existing) {
      existing.quantity += forecastQty;
    } else {
      mergedRequirements.push({ skuId, quantity: forecastQty });
    }
  }

  // Step 2: Explode multi-level BOMs to get all component requirements
  const componentAccumulator = new Map<string, number>();

  const activeBoms = await db
    .select()
    .from(mrpBomsTable)
    .where(and(eq(mrpBomsTable.tenantId, tenantId), eq(mrpBomsTable.status, "active")));

  const bomBySkuId = new Map(activeBoms.map((b) => [b.parentSkuId, b]));

  for (const req of mergedRequirements) {
    const bom = bomBySkuId.get(req.skuId);
    if (bom) {
      // explodeBom throws on circular reference — let it propagate
      await explodeBom(bom.id, req.quantity, [], componentAccumulator);
    } else {
      // No BOM — treat as a purchased material
      const existing = componentAccumulator.get(req.skuId) ?? 0;
      componentAccumulator.set(req.skuId, existing + req.quantity);
    }
  }

  const allSkuIds = Array.from(componentAccumulator.keys());
  const componentCount = allSkuIds.length;

  // Step 3: Fetch inventory levels, metadata, and costs in parallel
  const [inventoryMap, metadataMap, { costs: costMap, stale: costsStale }] = await Promise.all([
    fetchInventoryLevels(allSkuIds, tenantId),
    fetchMaterialMetadata(allSkuIds, tenantId),
    fetchMaterialCosts(allSkuIds, tenantId),
  ]);

  // Step 4: Compute net requirements and generate planned orders
  const plannedOrders: PlannedOrder[] = [];
  const now = new Date();

  for (const [skuId, grossQty] of componentAccumulator.entries()) {
    const inventory = inventoryMap.get(skuId) ?? { onHand: 0, scheduledReceipts: 0 };
    const metadata = metadataMap.get(skuId) ?? {
      leadTimeDays: 1,
      orderMultiple: 1,
      category: "uncategorized",
    };

    // Net requirement = max(0, gross - onHand - scheduledReceipts)
    const netRequirement = Math.max(
      0,
      grossQty - inventory.onHand - inventory.scheduledReceipts,
    );

    if (netRequirement <= 0) continue;

    // Round up to nearest order multiple
    const orderMultiple = metadata.orderMultiple > 0 ? metadata.orderMultiple : 1;
    const orderedQty = Math.ceil(netRequirement / orderMultiple) * orderMultiple;

    // Due date = now + lead time
    const dueDate = new Date(now);
    dueDate.setDate(dueDate.getDate() + metadata.leadTimeDays);

    const costInfo = costMap.get(skuId);
    const estimatedCost = costInfo ? costInfo.unitCost * orderedQty : null;
    const costStaleness = costsStale || costInfo === undefined;

    plannedOrders.push({
      materialSkuId: skuId,
      quantity: orderedQty,
      dueDate,
      estimatedCost,
      costStaleness,
      category: metadata.category,
    });
  }

  // Step 5: Check capacity constraints
  const [calendars, exceptions] = await Promise.all([
    db
      .select()
      .from(mrpCapacityCalendarsTable)
      .where(eq(mrpCapacityCalendarsTable.tenantId, tenantId)),
    db
      .select()
      .from(mrpCapacityExceptionsTable)
      .where(eq(mrpCapacityExceptionsTable.tenantId, tenantId)),
  ]);

  const capacityConflicts = checkCapacityConstraints(plannedOrders, calendars, exceptions);

  // Step 6: Persist planned orders
  if (plannedOrders.length > 0) {
    const insertedOrders = await db.insert(mrpPlannedOrdersTable).values(
      plannedOrders.map((o) => ({
        tenantId,
        runId,
        materialSkuId: o.materialSkuId,
        quantity: String(o.quantity),
        dueDate: o.dueDate,
        estimatedCost: o.estimatedCost !== null ? String(o.estimatedCost) : null,
        costStaleness: o.costStaleness,
        status: "open" as const,
      })),
    ).returning({ id: mrpPlannedOrdersTable.id });

    // Step 7: Publish planned_order.created events (fire-and-forget)
    for (let i = 0; i < insertedOrders.length; i++) {
      const order = plannedOrders[i]!;
      const inserted = insertedOrders[i]!;
      publishPlannedOrderCreated({
        eventId: randomUUID(),
        eventType: "planned_order.created",
        id: inserted.id,
        tenantId,
        plannedOrderId: inserted.id,
        skuId: order.materialSkuId,
        quantity: order.quantity,
        requiredDate: order.dueDate.toISOString(),
      });
    }
  }

  return { plannedOrders, capacityConflicts, componentCount, forecastInputCount: forecastMap.size };
}

// ─── Route Schemas ────────────────────────────────────────────────────────────

const triggerMrpSchema = z.object({
  // Optional: if omitted, open sales orders are fetched from Commerce_Service
  grossRequirements: z
    .array(
      z.object({
        skuId: z.string().uuid(),
        quantity: z.number().positive(),
      }),
    )
    .optional(),
});

// ─── Routes ───────────────────────────────────────────────────────────────────

// GET /mrp-runs — list all runs for tenant (most recent first)
mrpRunsRouter.get("/", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const runs = await db
    .select()
    .from(mrpCalculationRunsTable)
    .where(eq(mrpCalculationRunsTable.tenantId, tenantId))
    .orderBy(desc(mrpCalculationRunsTable.startedAt))
    .limit(50);

  // Normalise field names: expose startedAt as createdAt for frontend compatibility
  return res.json(
    runs.map((r) => ({
      ...r,
      createdAt: r.startedAt,
      componentCount: 0,
      plannedOrderCount: 0,
      capacityConflicts: (r.capacityConflicts as unknown[]) ?? [],
    })),
  );
});

// GET /mrp-runs/demand-forecast-inputs — list demand forecast inputs received from procurement-service
// IMPORTANT: must be registered BEFORE /:id to avoid Express matching "demand-forecast-inputs" as an id.
// Used by the MRP run detail page to show which forecasts were used as demand inputs (REQ-BE-12).
mrpRunsRouter.get("/demand-forecast-inputs", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const inputs = await db
    .select()
    .from(mrpDemandForecastInputsTable)
    .where(eq(mrpDemandForecastInputsTable.tenantId, tenantId))
    .orderBy(desc(mrpDemandForecastInputsTable.receivedAt))
    .limit(200);

  return res.json(inputs);
});

// POST /mrp-runs — trigger MRP calculation
mrpRunsRouter.post("/", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  const userId = req.headers["x-user-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  if (!userId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-user-id header");

  const parsed = triggerMrpSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  // Resolve gross requirements: use provided ones or fetch from Commerce_Service
  let grossRequirements: Array<{ skuId: string; quantity: number; dueDate?: string }>;
  if (parsed.data.grossRequirements && parsed.data.grossRequirements.length > 0) {
    grossRequirements = parsed.data.grossRequirements;
  } else {
    grossRequirements = await fetchOpenSalesOrders(tenantId);
    if (grossRequirements.length === 0) {
      return errorResponse(res, 422, "NO_DEMAND", "No open sales orders found and no gross requirements provided");
    }
  }

  const [runRecord] = await db
    .insert(mrpCalculationRunsTable)
    .values({ tenantId, status: "running", triggeredById: userId })
    .returning();

  const TIMEOUT_MS = 10_000;

  try {
    const result = await Promise.race([
      runMrpCalculation(tenantId, runRecord!.id, grossRequirements),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("MRP_TIMEOUT")), TIMEOUT_MS),
      ),
    ]);

    await db
      .update(mrpCalculationRunsTable)
      .set({
        status: "completed",
        completedAt: new Date(),
        capacityConflicts:
          result.capacityConflicts.length > 0 ? result.capacityConflicts : null,
      })
      .where(eq(mrpCalculationRunsTable.id, runRecord!.id));

    return res.status(201).json({
      runId: runRecord!.id,
      status: "completed",
      componentCount: result.componentCount,
      plannedOrderCount: result.plannedOrders.length,
      capacityConflicts: result.capacityConflicts,
      forecastInputCount: result.forecastInputCount,
    });
  } catch (err) {
    const isTimeout = err instanceof Error && err.message === "MRP_TIMEOUT";
    const isCircular =
      err instanceof Error && err.message === "CIRCULAR_BOM_REFERENCE";

    await db
      .update(mrpCalculationRunsTable)
      .set({ status: "failed", completedAt: new Date() })
      .where(eq(mrpCalculationRunsTable.id, runRecord!.id));

    if (isCircular) {
      const bomId = (err as Error & { bomId?: string }).bomId;
      return errorResponse(res, 422, "CIRCULAR_BOM_REFERENCE", "A circular BOM reference was detected", { bomId });
    }

    if (isTimeout) {
      return res.status(504).json({
        error: "MRP_TIMEOUT",
        message: "MRP calculation exceeded 10 second limit",
        runId: runRecord!.id,
      });
    }

    req.log?.error({ err }, "MRP calculation failed");
    return errorResponse(res, 500, "INTERNAL_ERROR", "MRP_CALCULATION_FAILED");
  }
});

// GET /mrp-runs/:id — poll run status
mrpRunsRouter.get("/:id", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const [run] = await db
    .select()
    .from(mrpCalculationRunsTable)
    .where(
      and(
        eq(mrpCalculationRunsTable.id, req.params["id"] as string),
        eq(mrpCalculationRunsTable.tenantId, tenantId),
      ),
    );

  if (!run) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  return res.json(run);
});

// GET /mrp-runs/:id/planned-orders — paginated planned orders for a run.
// ?page=1&limit=50 (defaults page=1, limit=50). Returns { data, total, page, limit, totalPages }.
// total is a full COUNT over the same tenant+branch scope as the page query.
mrpRunsRouter.get("/:id/planned-orders", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const branchId = req.headers["x-branch-id"] as string | undefined;

  const [run] = await db
    .select()
    .from(mrpCalculationRunsTable)
    .where(
      and(
        eq(mrpCalculationRunsTable.id, req.params["id"] as string),
        eq(mrpCalculationRunsTable.tenantId, tenantId),
      ),
    );

  if (!run) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

  const pageRaw = parseInt((req.query["page"] as string) ?? "1", 10);
  const page = Number.isFinite(pageRaw) && pageRaw > 0 ? pageRaw : 1;
  const limitRaw = parseInt((req.query["limit"] as string) ?? "50", 10);
  const limit = Math.min(200, Math.max(1, Number.isFinite(limitRaw) ? limitRaw : 50));
  const offset = (page - 1) * limit;

  const conditions = [
    eq(mrpPlannedOrdersTable.runId, run.id),
    eq(mrpPlannedOrdersTable.tenantId, tenantId),
  ];
  const branchCond = branchId
    ? or(eq(mrpPlannedOrdersTable.branchId, branchId), isNull(mrpPlannedOrdersTable.branchId))
    : undefined;
  if (branchCond) conditions.push(branchCond);

  const [{ total }] = await db
    .select({ total: count() })
    .from(mrpPlannedOrdersTable)
    .where(and(...conditions));

  const orders = await db
    .select()
    .from(mrpPlannedOrdersTable)
    .where(and(...conditions))
    .orderBy(asc(mrpPlannedOrdersTable.dueDate))
    .limit(limit)
    .offset(offset);

  return res.json({
    data: orders,
    total: Number(total),
    page,
    limit,
    totalPages: Math.ceil(Number(total) / limit),
  });
});

// POST /mrp-runs/:id/planned-orders/:orderId/convert
// Convert a planned order into a Purchase Request in Procurement_Service
mrpRunsRouter.post(
  "/:id/planned-orders/:orderId/convert",
  async (req: Request, res: Response) => {
    const tenantId = req.headers["x-tenant-id"] as string;
    const userId = req.headers["x-user-id"] as string;
    if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

    const [run] = await db
      .select()
      .from(mrpCalculationRunsTable)
      .where(
        and(
          eq(mrpCalculationRunsTable.id, req.params["id"] as string),
          eq(mrpCalculationRunsTable.tenantId, tenantId),
        ),
      );

    if (!run) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

    const [order] = await db
      .select()
      .from(mrpPlannedOrdersTable)
      .where(
        and(
          eq(mrpPlannedOrdersTable.id, req.params["orderId"] as string),
          eq(mrpPlannedOrdersTable.runId, run.id),
          eq(mrpPlannedOrdersTable.tenantId, tenantId),
        ),
      );

    if (!order) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
    if (order.status === "converted") {
      return errorResponse(res, 409, "CONFLICT", "ALREADY_CONVERTED", { purchaseRequestId: order.purchaseRequestId });
    }

    // Create Purchase Request in Procurement_Service
    const procurementUrl = process.env["PROCUREMENT_SERVICE_URL"] ?? "http://localhost:3015";
    let purchaseRequestId: string;
    try {
      const prRes = await fetch(`${procurementUrl}/purchase-requests`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-tenant-id": tenantId,
          ...(userId ? { "x-user-id": userId } : {}),
        },
        body: JSON.stringify({
          skuId: order.materialSkuId,
          quantity: Number(order.quantity),
          requiredDate: order.dueDate,
          source: "mrp",
          mrpRunId: run.id,
          mrpPlannedOrderId: order.id,
        }),
        signal: AbortSignal.timeout(8000),
      });

      if (!prRes.ok) {
        const errBody = await prRes.json().catch(() => ({}));
        return res.status(502).json({
          error: "PROCUREMENT_SERVICE_ERROR",
          detail: errBody,
        });
      }

      const prData = (await prRes.json()) as { id: string };
      purchaseRequestId = prData.id;
    } catch (err) {
      req.log?.error({ err }, "Failed to create purchase request");
      return res.status(502).json({ error: "PROCUREMENT_SERVICE_UNAVAILABLE" });
    }

    // Mark planned order as converted
    const [updated] = await db
      .update(mrpPlannedOrdersTable)
      .set({ status: "converted", purchaseRequestId })
      .where(eq(mrpPlannedOrdersTable.id, order.id))
      .returning();

    return res.status(201).json({ plannedOrder: updated, purchaseRequestId });
  },
);

// GET /mrp-runs/:id/cost-summary — cost breakdown by material category
mrpRunsRouter.get("/:id/cost-summary", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const [run] = await db
    .select()
    .from(mrpCalculationRunsTable)
    .where(
      and(
        eq(mrpCalculationRunsTable.id, req.params["id"] as string),
        eq(mrpCalculationRunsTable.tenantId, tenantId),
      ),
    );

  if (!run) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

  const orders = await db
    .select()
    .from(mrpPlannedOrdersTable)
    .where(
      and(
        eq(mrpPlannedOrdersTable.runId, run.id),
        eq(mrpPlannedOrdersTable.tenantId, tenantId),
      ),
    );

  const skuIds = [...new Set(orders.map((o) => o.materialSkuId))];
  const catalogUrl = process.env["SALES_SERVICE_URL"] ?? "http://localhost:3003";
  let categoryMap = new Map<string, string>();
  try {
    const res2 = await fetch(`${catalogUrl}/api/catalog/internal/sku-metadata`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-tenant-id": tenantId, ...internalAuthHeaders() },
      body: JSON.stringify({ skuIds }),
      signal: AbortSignal.timeout(5000),
    });
    if (res2.ok) {
      const data = (await res2.json()) as Array<{ skuId: string; category: string }>;
      categoryMap = new Map(data.map((d) => [d.skuId, d.category]));
    }
  } catch {
    // fallback to "uncategorized"
  }

  const summary = new Map<
    string,
    { totalCost: number; orderCount: number; hasStaleCosts: boolean }
  >();

  for (const order of orders) {
    const category = categoryMap.get(order.materialSkuId) ?? "uncategorized";
    const existing = summary.get(category) ?? {
      totalCost: 0,
      orderCount: 0,
      hasStaleCosts: false,
    };
    existing.totalCost += order.estimatedCost ? Number(order.estimatedCost) : 0;
    existing.orderCount += 1;
    if (order.costStaleness) existing.hasStaleCosts = true;
    summary.set(category, existing);
  }

  const breakdown = Array.from(summary.entries()).map(([category, data]) => ({
    category,
    totalEstimatedCost: Math.round(data.totalCost * 100) / 100,
    orderCount: data.orderCount,
    hasStaleCosts: data.hasStaleCosts,
  }));

  const grandTotal = breakdown.reduce((sum, b) => sum + b.totalEstimatedCost, 0);

  return res.json({
    runId: run.id,
    grandTotal: Math.round(grandTotal * 100) / 100,
    breakdown,
    hasStaleCosts: breakdown.some((b) => b.hasStaleCosts),
  });
});

// POST /internal/mrp/refresh-demand — called by job-service to trigger MRP demand refresh for a tenant
mrpRunsRouter.post("/internal/mrp/refresh-demand", async (req: Request, res: Response) => {
  try {
    const tenantId = (req.body?.tenantId as string | undefined) ?? (req.headers["x-tenant-id"] as string | undefined);
    if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing tenantId");

    // Find the latest MRP run for this tenant and re-trigger demand calculation
    const [latestRun] = await db
      .select()
      .from(mrpCalculationRunsTable)
      .where(eq(mrpCalculationRunsTable.tenantId, tenantId))
      .orderBy(desc(mrpCalculationRunsTable.startedAt))
      .limit(1);

    if (!latestRun) {
      return res.json({ refreshed: false, message: "No MRP runs found for tenant" });
    }

    // Update the run status to indicate a refresh was triggered
    await db
      .update(mrpCalculationRunsTable)
      .set({ status: "pending" })
      .where(and(eq(mrpCalculationRunsTable.id, latestRun.id), eq(mrpCalculationRunsTable.tenantId, tenantId)));

    return res.json({ refreshed: true, runId: latestRun.id });
  } catch (err) {
    console.error("[mrp] POST /internal/mrp/refresh-demand error:", err);
    return errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});
