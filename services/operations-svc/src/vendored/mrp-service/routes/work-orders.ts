import { Router, Request, Response } from "express";
import { z } from "zod";
import { eq, and, gt, asc, desc, or, isNull } from "drizzle-orm";
import { db, pool } from "../db.js";
import { emitAuditEvent } from "@Opseron/shared/createService.js";
import { internalAuthHeaders } from "@Opseron/shared/middleware/requireInternalToken.js";
import {
  mrpWorkOrdersTable,
  mrpBomsTable,
  mrpBomItemsTable,
  mrpRoutingsTable,
  mrpRoutingOperationsTable,
  mrpWorkOrderOperationsTable,
  mrpWorkCentersTable,
  mrpCapacityCalendarsTable,
  mrpCapacityExceptionsTable,
  mrpWorkOrderStatusHistoryTable,
  mrpWorkOrderCostsTable,
} from "../schema/index.js";
import { computeWorkOrderCostBreakdown } from "../costing.js";
import { publishWorkOrderUpdated, publishProductionCompleted, publishStockLow } from "../kafka/producer.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";

export const workOrdersRouter = Router();

// ─── Types ────────────────────────────────────────────────────────────────────
type WorkOrder = typeof mrpWorkOrdersTable.$inferSelect;
type WorkOrderPatch = Partial<typeof mrpWorkOrdersTable.$inferInsert>;

type WorkOrderStatus =
  | "draft"
  | "planned"
  | "approved"
  | "released"
  | "in_progress"
  | "paused"
  | "blocked"
  | "completed"
  | "closed"
  | "cancelled";

interface MaterialIssuedRow {
  sku_id: string;
  issued_qty: string | null;
}

interface MaterialOnHandRow {
  quantity_on_hand: string | null;
}

interface WoOutputInsertRow {
  id: string;
  sku_id: string;
  quantity: string;
  quality_status: string | null;
  lot_number: string | null;
  serial_numbers: string[] | null;
}

interface WoOutputRow {
  id: string;
  work_order_id: string;
  sku_id: string;
  quantity: string;
  lot_number: string | null;
  serial_numbers: string[] | null;
  quality_status: string | null;
  produced_at: string | null;
}

interface MaterialRequirementLine {
  componentSkuId: string;
  requiredQuantity: number;
  issuedQuantity: number;
  remainingQuantity: number;
  unit: string;
}

interface MaterialIssueLine {
  componentSkuId: string;
  requestedQuantity: number;
  issuedQuantity: number;
  shortage: boolean;
}

interface MaterialIssueInput {
  componentSkuId: string;
  quantity: number;
  warehouseLocation?: string;
}

// ─── Schemas ──────────────────────────────────────────────────────────────────
const createWorkOrderSchema = z.object({
  productSkuId: z.string().uuid(),
  bomId: z.string().uuid(),
  routingId: z.string().uuid().optional(),
  plannedQuantity: z.number().int().positive(),
  scheduledStart: z.string().datetime(),
  scheduledEnd: z.string().datetime(),
  workCenter: z.string().optional(),
  availableHours: z.number().positive().optional(),
  scheduledHours: z.number().positive().optional(),
  status: z.enum(["draft", "planned"]).optional().default("planned"),
  batchNumber: z.string().optional(),
  priority: z.number().int().min(1).max(10).optional().default(5),
});

const completeWorkOrderSchema = z.object({
  actualQuantity: z.number().int().nonnegative(),
});

const updateWorkOrderSchema = z
  .object({
    priority: z.number().int().min(1).max(10).optional(),
    batchNumber: z.string().optional(),
    scheduledStart: z.string().datetime().optional(),
    scheduledEnd: z.string().datetime().optional(),
    plannedQuantity: z.number().int().positive().optional(),
    bomId: z.string().uuid().optional(),
    workCenter: z.string().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: "At least one editable field is required" });

const transitionSchema = z.object({
  to: z.enum([
    "draft",
    "planned",
    "approved",
    "released",
    "in_progress",
    "paused",
    "blocked",
    "completed",
    "closed",
    "cancelled",
  ]),
  actualQuantity: z.number().int().nonnegative().optional(),
});

const issueItemsSchema = z.object({
  items: z
    .array(
      z.object({
        componentSkuId: z.string().uuid(),
        quantity: z.number().positive(),
        warehouseLocation: z.string().optional(),
      }),
    )
    .min(1),
});

const outputsSchema = z.object({
  quantity: z.number().positive(),
  batchNumber: z.string().optional(),
  serialNumber: z.string().optional(),
  warehouseLocation: z.string().optional().default("main"),
  qualityStatus: z.string().optional().default("pending"),
});

const pauseSchema = z.object({ reason: z.string().optional() });
const blockSchema = z.object({ reason: z.string().min(1) });

// ─── State machine ────────────────────────────────────────────────────────────
const ALLOWED_TRANSITIONS: Record<WorkOrderStatus, WorkOrderStatus[]> = {
  draft: ["approved", "cancelled"],
  planned: ["approved", "released", "cancelled"],
  approved: ["released", "cancelled"],
  released: ["in_progress", "cancelled"],
  in_progress: ["paused", "blocked", "completed"],
  paused: ["in_progress", "blocked", "cancelled"],
  blocked: ["in_progress", "cancelled"],
  completed: ["closed"],
  closed: [],
  cancelled: [],
};

function isTransitionAllowed(from: WorkOrderStatus, to: WorkOrderStatus): boolean {
  return (ALLOWED_TRANSITIONS[from] ?? []).includes(to);
}

function invalidTransition(res: Response, from: WorkOrderStatus, to: string): void {
  errorResponse(res, 409, "CONFLICT", "INVALID_TRANSITION", {
    from,
    to,
    allowed: ALLOWED_TRANSITIONS[from] ?? [],
  });
}

// ─── BOM / scheduling helpers (unchanged) ─────────────────────────────────────
/** Explode BOM components for a given quantity (flat, no aggregation) */
async function getBomComponents(
  bomId: string,
  quantity: number,
): Promise<Array<{ componentSkuId: string; quantity: number; unit: string }>> {
  const items = await db
    .select()
    .from(mrpBomItemsTable)
    .where(eq(mrpBomItemsTable.bomId, bomId));

  return items.map((item) => ({
    componentSkuId: item.componentSkuId,
    quantity: Number(item.quantity) * quantity,
    unit: item.unit,
  }));
}

/**
 * Compute available hours per day from a capacity calendar.
 * Returns 0 for non-work days or exception days.
 */
async function getAvailableHoursForDate(
  tenantId: string,
  calendarId: string | null,
  date: Date,
): Promise<number> {
  const dayNames = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
  const dateStr = date.toISOString().split("T")[0] as string;

  let calendar = null;
  if (calendarId) {
    const [cal] = await db
      .select()
      .from(mrpCapacityCalendarsTable)
      .where(
        and(
          eq(mrpCapacityCalendarsTable.id, calendarId),
          eq(mrpCapacityCalendarsTable.tenantId, tenantId),
        ),
      );
    calendar = cal ?? null;
  }

  if (!calendar) {
    // Fall back to default calendar
    const [def] = await db
      .select()
      .from(mrpCapacityCalendarsTable)
      .where(
        and(
          eq(mrpCapacityCalendarsTable.tenantId, tenantId),
          eq(mrpCapacityCalendarsTable.isDefault, true),
        ),
      );
    calendar = def ?? null;
  }

  if (!calendar) return 8; // default 8h if no calendar configured

  // Check exceptions
  const [exception] = await db
    .select()
    .from(mrpCapacityExceptionsTable)
    .where(
      and(
        eq(mrpCapacityExceptionsTable.calendarId, calendar.id),
        eq(mrpCapacityExceptionsTable.exceptionDate, dateStr),
      ),
    );

  if (exception) return 0;

  const dayName = dayNames[date.getDay()];
  if (!calendar.workDays.includes(dayName)) return 0;

  const [startH = 8, startM = 0] = calendar.standardStartTime.split(":").map(Number);
  const [endH = 17, endM = 0] = calendar.standardEndTime.split(":").map(Number);
  return (endH * 60 + endM - (startH * 60 + startM)) / 60;
}

/**
 * Compute scheduled start/end for an operation given a start date and duration in minutes,
 * skipping non-work days based on the work center's calendar.
 */
async function computeOperationSchedule(
  tenantId: string,
  calendarId: string | null,
  startDate: Date,
  totalMinutes: number,
): Promise<{ scheduledStart: Date; scheduledEnd: Date }> {
  const scheduledStart = new Date(startDate);
  let remainingMinutes = totalMinutes;
  let current = new Date(startDate);

  while (remainingMinutes > 0) {
    const availableHours = await getAvailableHoursForDate(tenantId, calendarId, current);
    const availableMinutes = availableHours * 60;

    if (availableMinutes > 0) {
      remainingMinutes -= availableMinutes;
    }

    if (remainingMinutes > 0) {
      current = new Date(current);
      current.setDate(current.getDate() + 1);
    }
  }

  const scheduledEnd = new Date(current);
  // Add back the overshoot to get precise end time
  const overshootMinutes = Math.abs(remainingMinutes);
  const availableHours = await getAvailableHoursForDate(tenantId, calendarId, current);
  const availableMinutes = availableHours * 60;
  const minutesUsedOnLastDay = availableMinutes - overshootMinutes;
  scheduledEnd.setHours(8, minutesUsedOnLastDay, 0, 0);

  return { scheduledStart, scheduledEnd };
}

/**
 * Generate work order operations from a routing definition.
 * Operations are scheduled sequentially, each starting after the previous ends.
 */
async function generateWorkOrderOperations(
  tenantId: string,
  workOrderId: string,
  routingId: string,
  quantity: number,
  workOrderStart: Date,
  executor: Pick<typeof db, "select" | "insert" | "update" | "delete"> = db,
): Promise<void> {
  const operations = await executor
    .select()
    .from(mrpRoutingOperationsTable)
    .where(eq(mrpRoutingOperationsTable.routingId, routingId));

  if (operations.length === 0) return;

  // Sort by sequence
  operations.sort((a, b) => a.sequence - b.sequence);

  let currentStart = new Date(workOrderStart);

  for (const op of operations) {
    // Fetch work center to get its calendar
    const [wc] = await executor
      .select()
      .from(mrpWorkCentersTable)
      .where(eq(mrpWorkCentersTable.id, op.workCenterId));

    const calendarId = wc?.calendarId ?? null;
    const totalMinutes = op.setupTimeMinutes + op.cycleTimeMinutes * quantity;

    const { scheduledStart, scheduledEnd } = await computeOperationSchedule(
      tenantId,
      calendarId,
      currentStart,
      totalMinutes,
    );

    await executor.insert(mrpWorkOrderOperationsTable).values({
      tenantId,
      workOrderId,
      routingOperationId: op.id,
      sequence: op.sequence,
      operationName: op.operationName,
      workCenterId: op.workCenterId,
      setupTimeMinutes: op.setupTimeMinutes,
      cycleTimeMinutes: op.cycleTimeMinutes,
      scheduledStart,
      scheduledEnd,
      status: "pending",
    });

    // Next operation starts when this one ends
    currentStart = new Date(scheduledEnd);
  }
}

/** Regenerate a work order's operations after a quantity/BOM edit (best-effort). */
async function regenerateWorkOrderOperations(workOrder: WorkOrder, tenantId: string): Promise<void> {
  await db
    .delete(mrpWorkOrderOperationsTable)
    .where(
      and(
        eq(mrpWorkOrderOperationsTable.tenantId, tenantId),
        eq(mrpWorkOrderOperationsTable.workOrderId, workOrder.id),
      ),
    );

  const [routing] = await db
    .select()
    .from(mrpRoutingsTable)
    .where(
      and(
        eq(mrpRoutingsTable.tenantId, tenantId),
        eq(mrpRoutingsTable.productSkuId, workOrder.productSkuId),
        eq(mrpRoutingsTable.isActive, true),
      ),
    )
    .orderBy(desc(mrpRoutingsTable.createdAt))
    .limit(1);

  if (!routing) return;
  await generateWorkOrderOperations(
    tenantId,
    workOrder.id,
    routing.id,
    workOrder.plannedQuantity,
    workOrder.scheduledStart,
    db,
  );
}

// ─── Transition machinery ─────────────────────────────────────────────────────

async function findWorkOrder(tenantId: string, id: string): Promise<WorkOrder | undefined> {
  const [row] = await db
    .select()
    .from(mrpWorkOrdersTable)
    .where(and(eq(mrpWorkOrdersTable.id, id), eq(mrpWorkOrdersTable.tenantId, tenantId)));
  return row;
}

/**
 * Core transition executor: writes a status-history row, updates the WO status
 * and user-supplied patch columns, and emits a STATUS_CHANGE audit event. It
 * does NOT perform legality checks — callers must validate first (except the
 * dynamic `unblock` path which composes its target status).
 */
async function writeTransition(
  tenantId: string,
  workOrder: WorkOrder,
  to: WorkOrderStatus,
  patch: WorkOrderPatch,
  userId?: string | null,
  notes?: string | null,
): Promise<WorkOrder> {
  const from = workOrder.status;
  const [updated] = await db.transaction(async (tx) => {
    await tx.insert(mrpWorkOrderStatusHistoryTable).values({
      tenantId,
      workOrderId: workOrder.id,
      fromStatus: from,
      toStatus: to,
      changedById: userId ?? workOrder.createdById,
      notes: notes ?? null,
      changedAt: new Date(),
    });
    return tx
      .update(mrpWorkOrdersTable)
      .set({ ...patch, status: to, updatedAt: new Date() })
      .where(
        and(
          eq(mrpWorkOrdersTable.id, workOrder.id),
          eq(mrpWorkOrdersTable.tenantId, tenantId),
        ),
      )
      .returning();
  });

  if (updated) {
    publishWorkOrderUpdated({
      eventId: crypto.randomUUID(),
      eventType: "work_order.updated",
      id: workOrder.id,
      tenantId,
      workOrderId: workOrder.id,
      skuId: workOrder.productSkuId,
      fromStatus: from,
      toStatus: to,
      plannedQuantity: workOrder.plannedQuantity,
      actualQuantity: workOrder.actualQuantity ?? 0,
      changedBy: userId ?? workOrder.createdById,
    }).catch(() => {});
    if (to === "completed") {
      publishProductionCompleted({
        eventId: crypto.randomUUID(),
        eventType: "production.completed",
        id: workOrder.id,
        tenantId,
        workOrderId: workOrder.id,
        productSkuId: workOrder.productSkuId,
        actualQuantity: workOrder.actualQuantity ?? 0,
        completedAt: new Date().toISOString(),
      }).catch(() => {});
    }
  }

  return updated;
}

/**
 * Central transition helper: (a) validates legality, (b) writes status history,
 * (c) updates the WO, (d) emits STATUS_STRING_CHANGE. Returns null on success or
 * an {status,message:INVALID_TRANSITION} marker the router turns into a 409.
 */
async function applyTransition(
  tenantId: string,
  workOrder: WorkOrder,
  to: WorkOrderStatus,
  options: { userId?: string | null; notes?: string | null; patch?: WorkOrderPatch },
): Promise<WorkOrder | null> {
  if (!isTransitionAllowed(workOrder.status, to)) return null;
  const patch = options.patch ?? {};
  const updated = await writeTransition(tenantId, workOrder, to, patch, options.userId, options.notes);

  void emitAuditEvent(
    tenantId,
    options.userId ?? workOrder.createdById,
    "STATUS_CHANGE",
    "work_order",
    updated.id,
    "mrp-service",
    "success",
    { from: workOrder.status, to, productSkuId: workOrder.productSkuId },
  );
  return updated;
}

/**
 * Reserve components via the procurement service. Returns an error message on
 * failure (which the router turns into a 502) or null on success.
 */
async function reserveComponents(tenantId: string, userId: string | null, workOrder: WorkOrder): Promise<string | null> {
  const procurementUrl = process.env["PROCUREMENT_SERVICE_URL"] ?? "http://localhost:3015";
  try {
    const components = await getBomComponents(workOrder.bomId, workOrder.plannedQuantity);
    const reserveRes = await fetch(`${procurementUrl}/api/procurement/internal/reserve`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-tenant-id": tenantId,
        ...(userId ? { "x-user-id": userId } : {}),
        ...internalAuthHeaders(),
      },
      body: JSON.stringify({ workOrderId: workOrder.id, components }),
    });
    if (!reserveRes.ok) {
      const reserveError = await reserveRes.text().catch(() => "");
      return `Component reservation failed (HTTP ${reserveRes.status}): ${reserveError || reserveRes.statusText}`;
    }
    return null;
  } catch (err) {
    return `Component reservation failed: ${(err as Error).message}`;
  }
}

// ─── Inventory helpers ────────────────────────────────────────────────────────

async function issueMaterials(
  tenantId: string,
  branchId: string | null,
  workOrder: WorkOrder,
  items: MaterialIssueInput[],
): Promise<MaterialIssueLine[]> {
  const client = await pool.connect();
  const lines: MaterialIssueLine[] = [];
  try {
    await client.query("BEGIN");
    const bomItems = items.length === 0 ? [] : (
      await db
        .select()
        .from(mrpBomItemsTable)
        .where(
          and(
            eq(mrpBomItemsTable.tenantId, tenantId),
            eq(mrpBomItemsTable.bomId, workOrder.bomId),
          ),
        )
    );
    const unitBySku = new Map(bomItems.map((b) => [b.componentSkuId, b.unit]));

    for (const it of items) {
      const location = it.warehouseLocation ?? "main";
      const curRes = await client.query<MaterialOnHandRow>(
        `SELECT quantity_on_hand FROM mrp_inventory WHERE tenant_id=$1 AND sku_id=$2 AND warehouse_location=$3`,
        [tenantId, it.componentSkuId, location],
      );
      const onHand = Number(curRes.rows[0]?.quantity_on_hand ?? 0) || 0;
      const shortage = onHand < it.quantity;
      const decrement = Math.min(it.quantity, onHand);

      await client.query(
        `INSERT INTO mrp_inventory (tenant_id, branch_id, sku_id, warehouse_location, quantity_on_hand, reserved_quantity, reorder_point, safety_stock, created_at, updated_at)
         VALUES ($1,$2,$3,$4,$5,0,0,0,now(),now())
         ON CONFLICT (tenant_id, sku_id, warehouse_location)
         DO UPDATE SET quantity_on_hand = mrp_inventory.quantity_on_hand - $5, updated_at = now()`,
        [tenantId, branchId, it.componentSkuId, location, decrement],
      );

      await client.query(
        `INSERT INTO mrp_wo_material_consumption (tenant_id, work_order_id, sku_id, planned_qty, consumed_qty, scrap_qty, uom, recorded_by_id, recorded_at)
         VALUES ($1,$2,$3,$4,$4,0,$5,$6,now())`,
        [
          tenantId,
          workOrder.id,
          it.componentSkuId,
          it.quantity,
          unitBySku.get(it.componentSkuId) ?? "EA",
          workOrder.createdById,
        ],
      );

      lines.push({
        componentSkuId: it.componentSkuId,
        requestedQuantity: it.quantity,
        issuedQuantity: decrement,
        shortage,
      });
    }

    await client.query("COMMIT");
    return lines;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

async function incrementInventory(
  tenantId: string,
  branchId: string | null,
  skuId: string,
  warehouseLocation: string,
  quantity: number,
  qualityStatus?: string | null,
): Promise<void> {
  // Quality gating (R5): only passed output increases available on-hand.
  // failed/rework output is quarantined (recorded in mrp_wo_outputs with its
  // quality_status) but does not increment available inventory.
  const passes = qualityStatus === undefined || qualityStatus === null || qualityStatus === "passed" || qualityStatus === "pending";
  if (!passes) return;
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(
      `INSERT INTO mrp_inventory (tenant_id, branch_id, sku_id, warehouse_location, quantity_on_hand, reserved_quantity, reorder_point, safety_stock, created_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,0,0,0,now(),now())
       ON CONFLICT (tenant_id, sku_id, warehouse_location)
       DO UPDATE SET quantity_on_hand = mrp_inventory.quantity_on_hand + $5, updated_at = now()`,
      [tenantId, branchId, skuId, warehouseLocation, quantity],
    );
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

// ─── Cost snapshot ────────────────────────────────────────────────────────────
// Persists the live cost breakdown (mrp-service/costing.ts) when a work order
// completes so reporting/analytics can read a durable record instead of
// recomputing. Best-effort: a failed snapshot never fails the transition.

async function snapshotWorkOrderCosts(
  tenantId: string,
  workOrder: WorkOrder,
  userId?: string | null,
): Promise<void> {
  try {
    const cost = await computeWorkOrderCostBreakdown(tenantId, workOrder.id);
    if (!cost) return;
    await db.insert(mrpWorkOrderCostsTable).values({
      tenantId,
      branchId: workOrder.branchId,
      workOrderId: workOrder.id,
      materialCost: String(cost.materialCost ?? 0),
      laborCost: String(cost.laborCost ?? 0),
      overheadCost: String(cost.overheadCost ?? 0),
      totalCost: String(cost.totalCost ?? 0),
      actualQuantity: workOrder.actualQuantity ?? 0,
      estimatedCost: String(cost.variance.estimatedCost ?? 0),
      varianceAmount: String(cost.variance.variance ?? 0),
      variancePercent: String(cost.variance.variancePct ?? 0),
      currency: cost.currency ?? "USD",
      snapshottedAt: new Date(),
      recordedById: userId ?? workOrder.createdById,
    }).onConflictDoNothing();
  } catch (err) {
    console.error(`[work-orders] Cost snapshot failed for ${workOrder.id}:`, err);
  }
}

// ─── Endpoints ────────────────────────────────────────────────────────────────

// GET /work-orders
workOrdersRouter.get("/", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const { status, cursor, limit = "50", priority } = req.query as Record<string, string | undefined>;
  const limitNum = Math.min(200, Math.max(1, parseInt(limit ?? "50", 10) || 50));

  const conditions: Array<ReturnType<typeof eq> | ReturnType<typeof gt> | ReturnType<typeof or>> = [
    eq(mrpWorkOrdersTable.tenantId, tenantId),
  ];
  if (cursor) conditions.push(gt(mrpWorkOrdersTable.id, cursor));

  const branchId = req.headers["x-branch-id"] as string | undefined;
  if (branchId) {
    conditions.push(
      or(eq(mrpWorkOrdersTable.branchId, branchId), isNull(mrpWorkOrdersTable.branchId)),
    );
  }

  const rows = await db
    .select()
    .from(mrpWorkOrdersTable)
    .where(and(...conditions))
    .orderBy(asc(mrpWorkOrdersTable.id))
    .limit(limitNum);

  let filtered = status ? rows.filter((r) => r.status === status) : rows;
  if (priority !== undefined) {
    const priorityNum = parseInt(priority, 10);
    if (Number.isFinite(priorityNum)) {
      filtered = filtered.filter((r) => (r.priority ?? 5) === priorityNum);
    }
  }
  const nextCursor = rows.length === limitNum ? (rows.at(-1)?.id ?? null) : null;
  return res.json({ items: filtered, nextCursor });
});

// POST /work-orders
workOrdersRouter.post("/", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  const userId = req.headers["x-user-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  if (!userId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-user-id header");

  const parsed = createWorkOrderSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  // Fetch BOM to get version
  const [bom] = await db
    .select()
    .from(mrpBomsTable)
    .where(
      and(
        eq(mrpBomsTable.id, parsed.data.bomId),
        eq(mrpBomsTable.tenantId, tenantId),
      ),
    );

  if (!bom) return errorResponse(res, 404, "NOT_FOUND", "BOM_NOT_FOUND");

  if (bom.status !== "active" || bom.isLocked) {
    return errorResponse(res, 409, "CONFLICT", "BOM_NOT_ACTIVE", {
      message: "Work orders can only be created from an active, unlocked BOM",
      bomStatus: bom.status,
      bomLocked: bom.isLocked,
    });
  }

  // Validate routing if provided
  if (parsed.data.routingId) {
    const [routing] = await db
      .select()
      .from(mrpRoutingsTable)
      .where(
        and(
          eq(mrpRoutingsTable.id, parsed.data.routingId),
          eq(mrpRoutingsTable.tenantId, tenantId),
        ),
      );
    if (!routing) return errorResponse(res, 404, "NOT_FOUND", "ROUTING_NOT_FOUND");
  }

  const branchId = (req.headers["x-branch-id"] as string | undefined) ?? null;

  const workOrder = await db
    .transaction(async (tx) => {
      const [created] = await tx
        .insert(mrpWorkOrdersTable)
        .values({
          tenantId,
          branchId,
          productSkuId: parsed.data.productSkuId,
          bomId: parsed.data.bomId,
          bomVersion: bom.version,
          plannedQuantity: parsed.data.plannedQuantity,
          scheduledStart: new Date(parsed.data.scheduledStart),
          scheduledEnd: new Date(parsed.data.scheduledEnd),
          workCenter: parsed.data.workCenter ?? null,
          availableHours: parsed.data.availableHours ? String(parsed.data.availableHours) : null,
          scheduledHours: parsed.data.scheduledHours ? String(parsed.data.scheduledHours) : null,
          batchNumber: parsed.data.batchNumber ?? null,
          priority: parsed.data.priority,
          status: parsed.data.status,
          createdById: userId,
        })
        .returning();

      // Generate operations from routing if provided
      if (parsed.data.routingId) {
        await generateWorkOrderOperations(
          tenantId,
          created.id,
          parsed.data.routingId,
          parsed.data.plannedQuantity,
          new Date(parsed.data.scheduledStart),
          tx,
        );
      }

      return created;
    })
    .catch((err) => {
      req.log?.error({ err }, "Failed to create work order");
      return undefined;
    });

  if (!workOrder) return errorResponse(res, 500, "INTERNAL_ERROR", "Failed to create work order");

  void emitAuditEvent(tenantId, userId, "CREATE", "work_order", workOrder.id, "mrp-service", "success", { productSkuId: workOrder.productSkuId, plannedQuantity: workOrder.plannedQuantity, status: workOrder.status });
  return res.status(201).json(workOrder);
});

// PATCH /work-orders/:id
workOrdersRouter.patch("/:id", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = updateWorkOrderSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const [workOrder] = await db
    .select()
    .from(mrpWorkOrdersTable)
    .where(
      and(
        eq(mrpWorkOrdersTable.id, req.params["id"] as string),
        eq(mrpWorkOrdersTable.tenantId, tenantId),
      ),
    );
  if (!workOrder) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

  if (workOrder.status !== "draft" && workOrder.status !== "planned" && workOrder.status !== "approved") {
    return errorResponse(res, 409, "CONFLICT", "WO_LOCKED", { status: workOrder.status });
  }

  const patch: WorkOrderPatch = {};
  if (parsed.data.priority !== undefined) patch.priority = parsed.data.priority;
  if (parsed.data.batchNumber !== undefined) patch.batchNumber = parsed.data.batchNumber;
  if (parsed.data.scheduledStart !== undefined) patch.scheduledStart = new Date(parsed.data.scheduledStart);
  if (parsed.data.scheduledEnd !== undefined) patch.scheduledEnd = new Date(parsed.data.scheduledEnd);
  if (parsed.data.workCenter !== undefined) patch.workCenter = parsed.data.workCenter;

  const bomChanged = parsed.data.bomId !== undefined && parsed.data.bomId !== workOrder.bomId;
  const qtyChanged = parsed.data.plannedQuantity !== undefined && parsed.data.plannedQuantity !== workOrder.plannedQuantity;

  if (bomChanged) {
    const [newBom] = await db
      .select()
      .from(mrpBomsTable)
      .where(
        and(
          eq(mrpBomsTable.id, parsed.data.bomId as string),
          eq(mrpBomsTable.tenantId, tenantId),
        ),
      );
    if (!newBom) return errorResponse(res, 404, "NOT_FOUND", "BOM_NOT_FOUND");
    patch.bomId = newBom.id;
    patch.bomVersion = newBom.version;
  }
  if (parsed.data.plannedQuantity !== undefined) patch.plannedQuantity = parsed.data.plannedQuantity;

  if (Object.keys(patch).length === 0 && !bomChanged && !qtyChanged) {
    return errorResponse(res, 400, "VALIDATION_ERROR", "Nothing to update");
  }

  const [updated] = await db
    .update(mrpWorkOrdersTable)
    .set({ ...patch, updatedAt: new Date() })
    .where(
      and(
        eq(mrpWorkOrdersTable.id, workOrder.id),
        eq(mrpWorkOrdersTable.tenantId, tenantId),
      ),
    )
    .returning();

  if (bomChanged || qtyChanged) {
    await regenerateWorkOrderOperations(updated, tenantId);
  }

  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "UPDATE", "work_order", updated.id, "mrp-service", "success", { patched: Object.keys(patch), productSkuId: updated.productSkuId });
  return res.json(updated);
});

// GET /work-orders/:id/operations
workOrdersRouter.get("/:id/operations", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const workOrder = await findWorkOrder(tenantId, req.params["id"] as string);
  if (!workOrder) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

  const operations = await db
    .select()
    .from(mrpWorkOrderOperationsTable)
    .where(
      and(
        eq(mrpWorkOrderOperationsTable.tenantId, tenantId),
        eq(mrpWorkOrderOperationsTable.workOrderId, workOrder.id),
      ),
    )
    .orderBy(asc(mrpWorkOrderOperationsTable.sequence));

  return res.json(operations);
});

workOrdersRouter.get("/:id/time-logs", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const result = await pool.query<{
    id: string;
    operation_id: string | null;
    operator_id: string | null;
    started_at: Date | null;
    ended_at: Date | null;
    duration_minutes: number | null;
    notes: string | null;
  }>(
    `SELECT id, operation_id, operator_id, started_at, ended_at, duration_minutes, notes
     FROM mrp_wo_time_logs WHERE tenant_id=$1 AND work_order_id=$2 ORDER BY started_at DESC`,
    [tenantId, req.params["id"]],
  );
  return res.json(result.rows);
});

workOrdersRouter.post("/:id/time-logs", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  const userId = req.headers["x-user-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const { operationId, operatorId = userId, startedAt, endedAt, notes } = req.body as Record<string, unknown>;
  if (!operatorId || !startedAt) return errorResponse(res, 400, "VALIDATION_ERROR", "operatorId and startedAt are required");
  const start = new Date(String(startedAt));
  const end = endedAt ? new Date(String(endedAt)) : null;
  const duration = end ? Math.max(0, Math.round((end.getTime() - start.getTime()) / 60000)) : null;
  const result = await pool.query(
    `INSERT INTO mrp_wo_time_logs (tenant_id, work_order_id, operation_id, operator_id, started_at, ended_at, duration_minutes, notes) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
    [tenantId, req.params["id"], operationId ?? null, operatorId, start, end, duration, notes ?? null],
  );
  return res.status(201).json(result.rows[0]);
});

// GET /work-orders/:id
workOrdersRouter.get("/:id", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const workOrder = await findWorkOrder(tenantId, req.params["id"] as string);
  if (!workOrder) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  return res.json(workOrder);
});

// POST /work-orders/:id/approve
workOrdersRouter.post("/:id/approve", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  const userId = req.headers["x-user-id"] as string | null;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const workOrder = await findWorkOrder(tenantId, req.params["id"] as string);
  if (!workOrder) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

  if (!isTransitionAllowed(workOrder.status, "approved")) {
    return invalidTransition(res, workOrder.status, "approved");
  }
  const updated = await applyTransition(tenantId, workOrder, "approved", { userId });
  if (!updated) return errorResponse(res, 500, "INTERNAL_ERROR", "Failed to approve work order");
  return res.json(updated);
});

// POST /work-orders/:id/release
workOrdersRouter.post("/:id/release", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  const userId = req.headers["x-user-id"] as string | null;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const workOrder = await findWorkOrder(tenantId, req.params["id"] as string);
  if (!workOrder) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

  if (!isTransitionAllowed(workOrder.status, "released")) {
    return invalidTransition(res, workOrder.status, "released");
  }

  const reserveError = await reserveComponents(tenantId, userId, workOrder);
  if (reserveError) {
    req.log?.warn({ workOrderId: workOrder.id }, reserveError);
    return errorResponse(res, 502, "RESERVE_FAILED", reserveError);
  }

  const updated = await applyTransition(tenantId, workOrder, "released", {
    userId,
    patch: { releasedAt: new Date() },
  });
  if (!updated) return errorResponse(res, 500, "INTERNAL_ERROR", "Failed to release work order");
  return res.json(updated);
});

// POST /work-orders/:id/start
workOrdersRouter.post("/:id/start", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  const userId = req.headers["x-user-id"] as string | null;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const workOrder = await findWorkOrder(tenantId, req.params["id"] as string);
  if (!workOrder) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

  if (!isTransitionAllowed(workOrder.status, "in_progress")) {
    return invalidTransition(res, workOrder.status, "in_progress");
  }
  const updated = await applyTransition(tenantId, workOrder, "in_progress", {
    userId,
    patch: { actualStart: new Date(), pausedAt: null },
  });
  if (!updated) return errorResponse(res, 500, "INTERNAL_ERROR", "Failed to start work order");
  return res.json(updated);
});

// POST /work-orders/:id/complete
workOrdersRouter.post("/:id/complete", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  const userId = req.headers["x-user-id"] as string | null;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = completeWorkOrderSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const workOrder = await findWorkOrder(tenantId, req.params["id"] as string);
  if (!workOrder) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

  if (!isTransitionAllowed(workOrder.status, "completed")) {
    return invalidTransition(res, workOrder.status, "completed");
  }
  const updated = await applyTransition(tenantId, workOrder, "completed", {
    userId,
    patch: { completedAt: new Date(), actualEnd: new Date(), actualQuantity: parsed.data.actualQuantity },
  });
  if (!updated) return errorResponse(res, 500, "INTERNAL_ERROR", "Failed to complete work order");
  void snapshotWorkOrderCosts(tenantId, updated, userId);
  return res.json(updated);
});

// POST /work-orders/:id/pause
workOrdersRouter.post("/:id/pause", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  const userId = req.headers["x-user-id"] as string | null;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = pauseSchema.safeParse(req.body ?? {});
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const workOrder = await findWorkOrder(tenantId, req.params["id"] as string);
  if (!workOrder) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

  if (!isTransitionAllowed(workOrder.status, "paused")) {
    return invalidTransition(res, workOrder.status, "paused");
  }
  const updated = await applyTransition(tenantId, workOrder, "paused", {
    userId,
    notes: parsed.data.reason ?? null,
    patch: { pausedAt: new Date() },
  });
  if (!updated) return errorResponse(res, 500, "INTERNAL_ERROR", "Failed to pause work order");
  return res.json(updated);
});

// POST /work-orders/:id/resume
workOrdersRouter.post("/:id/resume", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  const userId = req.headers["x-user-id"] as string | null;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const workOrder = await findWorkOrder(tenantId, req.params["id"] as string);
  if (!workOrder) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

  if (!isTransitionAllowed(workOrder.status, "in_progress")) {
    return invalidTransition(res, workOrder.status, "in_progress");
  }
  const updated = await applyTransition(tenantId, workOrder, "in_progress", {
    userId,
    patch: { pausedAt: null },
  });
  if (!updated) return errorResponse(res, 500, "INTERNAL_ERROR", "Failed to resume work order");
  return res.json(updated);
});

// POST /work-orders/:id/block
workOrdersRouter.post("/:id/block", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  const userId = req.headers["x-user-id"] as string | null;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = blockSchema.safeParse(req.body ?? {});
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const workOrder = await findWorkOrder(tenantId, req.params["id"] as string);
  if (!workOrder) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

  if (!isTransitionAllowed(workOrder.status, "blocked")) {
    return invalidTransition(res, workOrder.status, "blocked");
  }
  const updated = await applyTransition(tenantId, workOrder, "blocked", {
    userId,
    notes: parsed.data.reason,
    patch: { blockReason: parsed.data.reason },
  });
  if (!updated) return errorResponse(res, 500, "INTERNAL_ERROR", "Failed to block work order");
  return res.json(updated);
});

// POST /work-orders/:id/unblock
workOrdersRouter.post("/:id/unblock", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  const userId = req.headers["x-user-id"] as string | null;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const workOrder = await findWorkOrder(tenantId, req.params["id"] as string);
  if (!workOrder) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

  if (workOrder.status !== "blocked") {
    return errorResponse(res, 409, "CONFLICT", "INVALID_TRANSITION", {
      from: workOrder.status,
      to: "blocked",
      allowed: ALLOWED_TRANSITIONS[workOrder.status] ?? [],
    });
  }

  // Revert to the status the WO was in before it was blocked (from prior history),
  // defaulting to in_progress.
  const [prior] = await db
    .select()
    .from(mrpWorkOrderStatusHistoryTable)
    .where(
      and(
        eq(mrpWorkOrderStatusHistoryTable.tenantId, tenantId),
        eq(mrpWorkOrderStatusHistoryTable.workOrderId, workOrder.id),
        eq(mrpWorkOrderStatusHistoryTable.toStatus, "blocked"),
      ),
    )
    .orderBy(desc(mrpWorkOrderStatusHistoryTable.changedAt))
    .limit(1);

  const targets = ["in_progress", "released", "paused", "completed"];
  const to: WorkOrderStatus =
    prior?.fromStatus && targets.includes(prior.fromStatus) ? (prior.fromStatus as WorkOrderStatus) : "in_progress";

  const updated = await writeTransition(
    tenantId,
    workOrder,
    to,
    { blockReason: null, pausedAt: null },
    userId,
    prior?.notes ?? null,
  );

  void emitAuditEvent(tenantId, userId ?? workOrder.createdById, "STATUS_CHANGE", "work_order", updated.id, "mrp-service", "success", {
    from: workOrder.status,
    to,
    productSkuId: workOrder.productSkuId,
  });
  return res.json(updated);
});

// POST /work-orders/:id/close
workOrdersRouter.post("/:id/close", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  const userId = req.headers["x-user-id"] as string | null;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const workOrder = await findWorkOrder(tenantId, req.params["id"] as string);
  if (!workOrder) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

  if (!isTransitionAllowed(workOrder.status, "closed")) {
    return invalidTransition(res, workOrder.status, "closed");
  }
  const updated = await applyTransition(tenantId, workOrder, "closed", { userId });
  if (!updated) return errorResponse(res, 500, "INTERNAL_ERROR", "Failed to close work order");
  return res.json(updated);
});

// POST /work-orders/:id/transitions — unified state machine endpoint
workOrdersRouter.post("/:id/transitions", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  const userId = req.headers["x-user-id"] as string | null;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = transitionSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const workOrder = await findWorkOrder(tenantId, req.params["id"] as string);
  if (!workOrder) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

  const to = parsed.data.to;
  if (!isTransitionAllowed(workOrder.status, to)) {
    return invalidTransition(res, workOrder.status, to);
  }

  const patch: WorkOrderPatch = {};

  if (to === "released") {
    const reserveError = await reserveComponents(tenantId, userId, workOrder);
    if (reserveError) {
      req.log?.warn({ workOrderId: workOrder.id }, reserveError);
      return errorResponse(res, 502, "RESERVE_FAILED", reserveError);
    }
    patch.releasedAt = new Date();
  } else if (to === "in_progress") {
    patch.actualStart = new Date();
    patch.pausedAt = null;
  } else if (to === "paused") {
    patch.pausedAt = new Date();
  } else if (to === "blocked") {
    const reason = (req.body as Record<string, unknown>)?.["reason"];
    if (typeof reason !== "string" || reason.length === 0) {
      return errorResponse(res, 400, "VALIDATION_ERROR", "reason is required when transitioning to blocked");
    }
    patch.blockReason = reason;
  } else if (to === "completed") {
    if (parsed.data.actualQuantity === undefined) {
      return errorResponse(res, 400, "VALIDATION_ERROR", "actualQuantity is required when transitioning to completed");
    }
    patch.completedAt = new Date();
    patch.actualEnd = new Date();
    patch.actualQuantity = parsed.data.actualQuantity;
  }

  const updated = await applyTransition(tenantId, workOrder, to, { userId, patch });
  if (!updated) return errorResponse(res, 500, "INTERNAL_ERROR", "Failed to apply transition");
  if (to === "completed") {
    void snapshotWorkOrderCosts(tenantId, updated, userId);
  }
  return res.json(updated);
});

// POST /work-orders/:id/cancel
workOrdersRouter.post("/:id/cancel", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  const userId = req.headers["x-user-id"] as string | null;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const workOrder = await findWorkOrder(tenantId, req.params["id"] as string);
  if (!workOrder) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

  if (!isTransitionAllowed(workOrder.status, "cancelled")) {
    return invalidTransition(res, workOrder.status, "cancelled");
  }
  const updated = await applyTransition(tenantId, workOrder, "cancelled", { userId });
  if (!updated) return errorResponse(res, 500, "INTERNAL_ERROR", "Failed to cancel work order");
  return res.json(updated);
});

// GET /work-orders/:id/materials
workOrdersRouter.get("/:id/materials", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const workOrder = await findWorkOrder(tenantId, req.params["id"] as string);
  if (!workOrder) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

  const bomItems = await db
    .select()
    .from(mrpBomItemsTable)
    .where(
      and(
        eq(mrpBomItemsTable.tenantId, tenantId),
        eq(mrpBomItemsTable.bomId, workOrder.bomId),
      ),
    );

  const issuedRes = await pool.query<MaterialIssuedRow>(
    `SELECT sku_id, COALESCE(SUM(consumed_qty), 0)::text AS issued_qty
     FROM mrp_wo_material_consumption
     WHERE tenant_id=$1 AND work_order_id=$2
     GROUP BY sku_id`,
    [tenantId, workOrder.id],
  );
  const issuedBySku = new Map(issuedRes.rows.map((r) => [r.sku_id, Number(r.issued_qty) || 0]));

  const items: MaterialRequirementLine[] = [];
  let short = false;
  for (const item of bomItems) {
    const base = Number(item.quantity) * workOrder.plannedQuantity;
    let required = base;
    if (item.yieldPercentage != null) {
      const yieldPct = Number(item.yieldPercentage);
      if (yieldPct > 0) required = required / (yieldPct / 100);
    }
    if (item.scrapPercentage != null) {
      required = required * (1 + Number(item.scrapPercentage) / 100);
    }
    const issuedQuantity = issuedBySku.get(item.componentSkuId) ?? 0;
    const remainingQuantity = Math.max(0, required - issuedQuantity);
    items.push({
      componentSkuId: item.componentSkuId,
      requiredQuantity: required,
      issuedQuantity,
      remainingQuantity,
      unit: item.unit,
    });
  }

  if (items.some((i) => i.remainingQuantity > 0)) short = true;
  return res.json({ items, short });
});

// POST /work-orders/:id/materials/issue
workOrdersRouter.post("/:id/materials/issue", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  const userId = req.headers["x-user-id"] as string | null;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = issueItemsSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const workOrder = await findWorkOrder(tenantId, req.params["id"] as string);
  if (!workOrder) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

  if (workOrder.status !== "released" && workOrder.status !== "in_progress") {
    return errorResponse(res, 409, "CONFLICT", "INVALID_STATE", {
      message: "Material can only be issued to a released or in_progress work order",
      currentStatus: workOrder.status,
    });
  }

  const branchId = (req.headers["x-branch-id"] as string | undefined) ?? null;
  const issued = await issueMaterials(tenantId, branchId, workOrder, parsed.data.items);

  const shortLines = issued.filter((i) => i.shortage);
  if (shortLines.length > 0 && workOrder.status === "in_progress") {
    await applyTransition(tenantId, workOrder, "blocked", {
      userId,
      notes: `Auto-blocked: material shortage on ${shortLines.map((i) => i.componentSkuId).join(", ")}`,
    });
  }
  for (const line of shortLines) {
    void publishStockLow({
      eventId: crypto.randomUUID(),
      eventType: "stock.low",
      tenantId,
      skuId: line.componentSkuId,
      warehouseLocation: "main",
      currentQuantity: 0,
      reorderPoint: 0,
    });
  }

  void emitAuditEvent(tenantId, userId ?? workOrder.createdById, "MATERIAL_ISSUE", "work_order", workOrder.id, "mrp-service", "success", {
    items: issued.map((i) => ({ skuId: i.componentSkuId, quantity: i.requestedQuantity, shortage: i.shortage })),
  });
  return res.status(201).json({ items: issued });
});

// POST /work-orders/:id/materials/backflush
workOrdersRouter.post("/:id/materials/backflush", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  const userId = req.headers["x-user-id"] as string | null;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const workOrder = await findWorkOrder(tenantId, req.params["id"] as string);
  if (!workOrder) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

  if (workOrder.status !== "released" && workOrder.status !== "in_progress") {
    return errorResponse(res, 409, "CONFLICT", "INVALID_STATE", {
      message: "Material can only be backflushed to a released or in_progress work order",
      currentStatus: workOrder.status,
    });
  }

  const bomItems = await db
    .select()
    .from(mrpBomItemsTable)
    .where(
      and(
        eq(mrpBomItemsTable.tenantId, tenantId),
        eq(mrpBomItemsTable.bomId, workOrder.bomId),
      ),
    );

  const inputItems: MaterialIssueInput[] = bomItems.map((b) => ({
    componentSkuId: b.componentSkuId,
    quantity: Number(b.quantity) * workOrder.plannedQuantity,
  }));

  const branchId = (req.headers["x-branch-id"] as string | undefined) ?? null;
  const issued = await issueMaterials(tenantId, branchId, workOrder, inputItems);

  const shortLines = issued.filter((i) => i.shortage);
  if (shortLines.length > 0 && workOrder.status === "in_progress") {
    await applyTransition(tenantId, workOrder, "blocked", {
      userId,
      notes: `Auto-blocked (backflush): material shortage on ${shortLines.map((i) => i.componentSkuId).join(", ")}`,
    });
  }
  for (const line of shortLines) {
    void publishStockLow({
      eventId: crypto.randomUUID(),
      eventType: "stock.low",
      tenantId,
      skuId: line.componentSkuId,
      warehouseLocation: "main",
      currentQuantity: 0,
      reorderPoint: 0,
    });
  }

  void emitAuditEvent(tenantId, userId ?? workOrder.createdById, "BACKFLUSH", "work_order", workOrder.id, "mrp-service", "success", {
    items: issued.map((i) => ({ skuId: i.componentSkuId, quantity: i.requestedQuantity, shortage: i.shortage })),
  });
  return res.status(201).json({ items: issued });
});

// POST /work-orders/:id/outputs
workOrdersRouter.post("/:id/outputs", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  const userId = req.headers["x-user-id"] as string | null;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = outputsSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const workOrder = await findWorkOrder(tenantId, req.params["id"] as string);
  if (!workOrder) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

  if (workOrder.status !== "in_progress" && workOrder.status !== "completed") {
    return errorResponse(res, 409, "CONFLICT", "INVALID_STATE", {
      message: "Outputs can only be recorded for an in_progress or completed work order",
      currentStatus: workOrder.status,
    });
  }

  const branchId = (req.headers["x-branch-id"] as string | undefined) ?? null;

  const serialNumbers = parsed.data.serialNumber ? [parsed.data.serialNumber] : null;

  const createdRes = await pool.query<WoOutputInsertRow>(
    `INSERT INTO mrp_wo_outputs (tenant_id, work_order_id, sku_id, quantity, lot_number, serial_numbers, quality_status)
     VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id, sku_id, quantity, lot_number, serial_numbers, quality_status`,
    [
      tenantId,
      workOrder.id,
      workOrder.productSkuId,
      parsed.data.quantity,
      parsed.data.batchNumber ?? null,
      serialNumbers,
      parsed.data.qualityStatus,
    ],
  );
  const created = createdRes.rows[0];

  await incrementInventory(
    tenantId,
    branchId,
    workOrder.productSkuId,
    parsed.data.warehouseLocation,
    parsed.data.quantity,
    parsed.data.qualityStatus,
  );

  void emitAuditEvent(tenantId, userId ?? workOrder.createdById, "OUTPUT", "work_order", workOrder.id, "mrp-service", "success", {
    skuId: workOrder.productSkuId,
    quantity: parsed.data.quantity,
    qualityStatus: parsed.data.qualityStatus,
  });
  return res.status(201).json({ created });
});

// GET /work-orders/:id/outputs
workOrdersRouter.get("/:id/outputs", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const workOrder = await findWorkOrder(tenantId, req.params["id"] as string);
  if (!workOrder) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

  const result = await pool.query(
    `SELECT id, work_order_id, sku_id, quantity, lot_number, serial_numbers, quality_status, produced_at
     FROM mrp_wo_outputs
     WHERE tenant_id=$1 AND work_order_id=$2
     ORDER BY produced_at DESC`,
    [tenantId, workOrder.id],
  );
  return res.json(result.rows as WoOutputRow[]);
});

// GET /work-orders/:id/status-history
workOrdersRouter.get("/:id/status-history", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const workOrder = await findWorkOrder(tenantId, req.params["id"] as string);
  if (!workOrder) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

  const history = await db
    .select()
    .from(mrpWorkOrderStatusHistoryTable)
    .where(
      and(
        eq(mrpWorkOrderStatusHistoryTable.tenantId, tenantId),
        eq(mrpWorkOrderStatusHistoryTable.workOrderId, workOrder.id),
      ),
    )
    .orderBy(desc(mrpWorkOrderStatusHistoryTable.changedAt));

  return res.json(history);
});