import { eq, and, inArray, or, isNull, lt, asc, desc, gte, sql, count } from "drizzle-orm";
import type { AnyColumn } from "drizzle-orm/column";
import { db } from "./db.js";
import {
  mrpWorkOrdersTable,
  mrpBomsTable,
  mrpInventoryTable,
  mrpPlannedOrdersTable,
  mrpDemandForecastInputsTable,
  mrpQualityInspectionsTable,
  mrpDefectsTable,
  mrpNcrsTable,
  mrpCapaTable,
} from "./schema/index.js";
import { explodeBom } from "./routes/mrpRuns.js";
import { internalAuthHeaders } from "@Opseron/shared/middleware/requireInternalToken.js";

// ─── Shared computation helpers ───────────────────────────────────────────────

const OPEN_WORK_ORDER_STATUSES = ["planned", "released", "in_progress"] as const;
const BLOCKED_OR_PAUSED_STATUSES = ["blocked", "paused"] as const;
const BLOCKED_WORK_ORDER_DAYS = 3;
const MAX_ALERT_SOURCE_ROWS = 20;

export interface MaterialShortage {
  id: string;
  skuId: string;
  skuName: string;
  materialName: string;
  name: string;
  requiredQuantity: number;
  availableQuantity: number;
  shortageQuantity: number;
  requiredQty: number;
  availableQty: number;
  quantity: number;
  reorderPoint: number;
  status: "Critical" | "Low";
  dueDate: string;
}

export interface SupplyChainAlert {
  id: string;
  severity: "critical" | "warning" | "info";
  category: "shortage" | "past_due" | "low_stock" | "blocked_wo";
  message: string;
  skuId?: string;
  workOrderId?: string;
  plannedOrderId?: string;
  dueDate?: string;
}

/** Branch scope condition: a branch sees its own rows plus tenant-global (NULL) rows. */
function branchScope(branchId: string | undefined, column: AnyColumn) {
  return branchId ? or(eq(column, branchId), isNull(column)) : undefined;
}

/**
 * Resolve SKU display names from the sales-svc catalog module
 * (POST /api/catalog/internal/sku-metadata). Best-effort: falls back to skuId.
 */
async function resolveSkuNames(skuIds: string[], tenantId: string): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  if (skuIds.length === 0) return map;
  const catalogUrl = process.env["SALES_SERVICE_URL"] ?? "http://localhost:3003";
  try {
    const res = await fetch(`${catalogUrl}/api/catalog/internal/sku-metadata`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-tenant-id": tenantId, ...internalAuthHeaders() },
      body: JSON.stringify({ skuIds }),
      signal: AbortSignal.timeout(5000),
    });
    if (res.ok) {
      const rows = (await res.json()) as Array<{
        skuId: string;
        productName?: string | null;
        skuCode?: string | null;
      }>;
      for (const row of rows) {
        map.set(row.skuId, row.productName ?? row.skuCode ?? row.skuId);
      }
    }
  } catch {
    // Catalog unreachable — callers fall back to skuId.
  }
  return map;
}

/**
 * Compute material shortages from live data:
 *   demand = Σ(active BOM exploded × open work order planned quantity)
 *   supply = Σ(quantity_on_hand − reserved_quantity) per SKU in mrp_inventory
 *   shortage = supply < demand
 * Tenant + branch scoped (branch rows visible only to their branch; NULL rows are tenant-global).
 */
export async function computeMaterialShortages(
  tenantId: string,
  branchId?: string,
): Promise<MaterialShortage[]> {
  const woConditions = [
    eq(mrpWorkOrdersTable.tenantId, tenantId),
    inArray(mrpWorkOrdersTable.status, [...OPEN_WORK_ORDER_STATUSES]),
  ];
  const woBranch = branchScope(branchId, mrpWorkOrdersTable.branchId);
  if (woBranch) woConditions.push(woBranch);

  const workOrders = await db
    .select({
      id: mrpWorkOrdersTable.id,
      bomId: mrpWorkOrdersTable.bomId,
      plannedQuantity: mrpWorkOrdersTable.plannedQuantity,
      scheduledEnd: mrpWorkOrdersTable.scheduledEnd,
    })
    .from(mrpWorkOrdersTable)
    .where(and(...woConditions));

  if (workOrders.length === 0) return [];

  const bomConditions = [
    eq(mrpBomsTable.tenantId, tenantId),
    eq(mrpBomsTable.status, "active"),
  ];
  const bomBranch = branchScope(branchId, mrpBomsTable.branchId);
  if (bomBranch) bomConditions.push(bomBranch);

  const activeBoms = await db
    .select({ id: mrpBomsTable.id })
    .from(mrpBomsTable)
    .where(and(...bomConditions));
  const activeBomIds = new Set(activeBoms.map((b) => b.id));

  const requirements = new Map<string, { quantity: number; dueDate: Date }>();
  for (const wo of workOrders) {
    if (!activeBomIds.has(wo.bomId)) continue;
    const accumulator = new Map<string, number>();
    try {
      await explodeBom(wo.bomId, wo.plannedQuantity, [], accumulator);
    } catch {
      // A circular BOM only skips that work order; the rest still contribute.
      continue;
    }
    const dueDate = wo.scheduledEnd;
    for (const [skuId, qty] of accumulator.entries()) {
      const existing = requirements.get(skuId);
      const quantity = (existing?.quantity ?? 0) + qty;
      if (!existing || dueDate < existing.dueDate) {
        requirements.set(skuId, { quantity, dueDate });
      } else {
        requirements.set(skuId, { quantity, dueDate: existing.dueDate });
      }
    }
  }

  if (requirements.size === 0) return [];

  const invConditions = [eq(mrpInventoryTable.tenantId, tenantId)];
  const invBranch = branchScope(branchId, mrpInventoryTable.branchId);
  if (invBranch) invConditions.push(invBranch);

  const invRows = await db
    .select({
      skuId: mrpInventoryTable.skuId,
      available: sql<string>`sum(${mrpInventoryTable.quantityOnHand} - ${mrpInventoryTable.reservedQuantity})`,
      reorderPoint: sql<string>`max(${mrpInventoryTable.reorderPoint})`,
    })
    .from(mrpInventoryTable)
    .where(and(...invConditions))
    .groupBy(mrpInventoryTable.skuId);

  const availableBySku = new Map<string, number>();
  const reorderBySku = new Map<string, number>();
  for (const row of invRows) {
    availableBySku.set(row.skuId, Number(row.available ?? 0));
    reorderBySku.set(row.skuId, Number(row.reorderPoint ?? 0));
  }

  const shortages: MaterialShortage[] = [];
  for (const [skuId, { quantity: required, dueDate }] of requirements.entries()) {
    const available = availableBySku.get(skuId) ?? 0;
    if (available >= required) continue;
    shortages.push({
      id: skuId,
      skuId,
      skuName: skuId,
      materialName: skuId,
      name: skuId,
      requiredQuantity: required,
      availableQuantity: available,
      shortageQuantity: required - available,
      requiredQty: required,
      availableQty: available,
      quantity: available,
      reorderPoint: reorderBySku.get(skuId) ?? 0,
      status: available === 0 ? "Critical" : "Low",
      dueDate: dueDate.toISOString(),
    });
  }

  const names = await resolveSkuNames(shortages.map((s) => s.skuId), tenantId);
  for (const shortage of shortages) {
    const name = names.get(shortage.skuId);
    if (name) {
      shortage.skuName = name;
      shortage.materialName = name;
      shortage.name = name;
    }
  }

  shortages.sort((a, b) => b.shortageQuantity - a.shortageQuantity);
  return shortages;
}

/**
 * Compute supply-chain alerts from live data:
 *   shortage   — from computeMaterialShortages (critical when zero available)
 *   past_due   — open planned orders past their due date
 *   low_stock  — mrp_inventory rows at or below safety_stock + reorder_point
 *   blocked_wo — work orders blocked/paused for more than BLOCKED_WORK_ORDER_DAYS
 * Sorted by severity (critical → warning → info).
 */
export async function computeSupplyChainAlerts(
  tenantId: string,
  branchId?: string,
): Promise<SupplyChainAlert[]> {
  const now = new Date();
  const alerts: SupplyChainAlert[] = [];

  const shortages = await computeMaterialShortages(tenantId, branchId);
  for (const shortage of shortages) {
    alerts.push({
      id: `shortage-${shortage.skuId}`,
      severity: shortage.availableQuantity === 0 ? "critical" : "warning",
      category: "shortage",
      message: `Material shortage: ${shortage.skuName} (${shortage.skuId}) needs ${shortage.requiredQuantity}, only ${shortage.availableQuantity} available`,
      skuId: shortage.skuId,
      dueDate: shortage.dueDate,
    });
  }

  const poConditions = [
    eq(mrpPlannedOrdersTable.tenantId, tenantId),
    eq(mrpPlannedOrdersTable.status, "open"),
    lt(mrpPlannedOrdersTable.dueDate, now),
  ];
  const poBranch = branchScope(branchId, mrpPlannedOrdersTable.branchId);
  if (poBranch) poConditions.push(poBranch);

  const pastDueOrders = await db
    .select({
      id: mrpPlannedOrdersTable.id,
      materialSkuId: mrpPlannedOrdersTable.materialSkuId,
      dueDate: mrpPlannedOrdersTable.dueDate,
    })
    .from(mrpPlannedOrdersTable)
    .where(and(...poConditions))
    .orderBy(asc(mrpPlannedOrdersTable.dueDate))
    .limit(MAX_ALERT_SOURCE_ROWS);

  for (const order of pastDueOrders) {
    alerts.push({
      id: `past_due-${order.id}`,
      severity: "warning",
      category: "past_due",
      message: `Planned order for SKU ${order.materialSkuId} is past due`,
      skuId: order.materialSkuId,
      plannedOrderId: order.id,
      dueDate: order.dueDate.toISOString(),
    });
  }

  const invConditions = [
    eq(mrpInventoryTable.tenantId, tenantId),
    sql`${mrpInventoryTable.quantityOnHand} <= ${mrpInventoryTable.safetyStock} + ${mrpInventoryTable.reorderPoint}`,
  ];
  const invBranch = branchScope(branchId, mrpInventoryTable.branchId);
  if (invBranch) invConditions.push(invBranch);

  const lowStockRows = await db
    .select({
      skuId: mrpInventoryTable.skuId,
      quantityOnHand: mrpInventoryTable.quantityOnHand,
      safetyStock: mrpInventoryTable.safetyStock,
      reorderPoint: mrpInventoryTable.reorderPoint,
    })
    .from(mrpInventoryTable)
    .where(and(...invConditions));

  // One alert per SKU using the worst (lowest on-hand) warehouse row.
  const lowStockBySku = new Map<string, { onHand: number; safety: number; reorder: number }>();
  for (const row of lowStockRows) {
    const onHand = Number(row.quantityOnHand ?? 0);
    const safety = Number(row.safetyStock ?? 0);
    const reorder = Number(row.reorderPoint ?? 0);
    const existing = lowStockBySku.get(row.skuId);
    if (!existing || onHand < existing.onHand) {
      lowStockBySku.set(row.skuId, { onHand, safety, reorder });
    }
  }

  for (const [skuId, value] of lowStockBySku.entries()) {
    alerts.push({
      id: `low_stock-${skuId}`,
      severity: value.onHand === 0 ? "critical" : "warning",
      category: "low_stock",
      message: `SKU ${skuId} is at or below safety stock + reorder point (${value.onHand} on hand, safety ${value.safety}, reorder ${value.reorder})`,
      skuId,
    });
  }

  const blockedSince = new Date(now);
  blockedSince.setDate(blockedSince.getDate() - BLOCKED_WORK_ORDER_DAYS);
  const woConditions = [
    eq(mrpWorkOrdersTable.tenantId, tenantId),
    inArray(mrpWorkOrdersTable.status, [...BLOCKED_OR_PAUSED_STATUSES]),
    lt(mrpWorkOrdersTable.updatedAt, blockedSince),
  ];
  const woBranch = branchScope(branchId, mrpWorkOrdersTable.branchId);
  if (woBranch) woConditions.push(woBranch);

  const blockedWorkOrders = await db
    .select({
      id: mrpWorkOrdersTable.id,
      status: mrpWorkOrdersTable.status,
      updatedAt: mrpWorkOrdersTable.updatedAt,
    })
    .from(mrpWorkOrdersTable)
    .where(and(...woConditions))
    .limit(MAX_ALERT_SOURCE_ROWS);

  for (const wo of blockedWorkOrders) {
    alerts.push({
      id: `blocked_wo-${wo.id}`,
      severity: "info",
      category: "blocked_wo",
      message: `Work order ${wo.id} has been ${wo.status} for more than ${BLOCKED_WORK_ORDER_DAYS} days`,
      workOrderId: wo.id,
      dueDate: wo.updatedAt.toISOString(),
    });
  }

  const severityOrder: Record<SupplyChainAlert["severity"], number> = {
    critical: 0,
    warning: 1,
    info: 2,
  };
  alerts.sort((a, b) => severityOrder[a.severity] - severityOrder[b.severity]);
  return alerts;
}

// ─── Decision-engine stats ────────────────────────────────────────────────────
// All functions are tenant + branch scoped and compute from live DB rows.
// Response shaping (labels/values) happens in routes/mrp/index.ts.

/** Per-status work order counts (tenant + branch scoped). */
async function workOrderStatusCounts(
  tenantId: string,
  branchId: string | undefined,
): Promise<Array<{ status: string; count: number }>> {
  const conditions = [eq(mrpWorkOrdersTable.tenantId, tenantId)];
  const woBranch = branchScope(branchId, mrpWorkOrdersTable.branchId);
  if (woBranch) conditions.push(woBranch);
  const rows = await db
    .select({
      status: mrpWorkOrdersTable.status,
      count: count(),
    })
    .from(mrpWorkOrdersTable)
    .where(and(...conditions))
    .groupBy(mrpWorkOrdersTable.status);
  return rows.map((r) => ({ status: r.status, count: Number(r.count) }));
}

export interface EfficiencyStat {
  rate: number;
  efficiency: number;
}

/** Production efficiency = completed work orders / all work orders. */
export async function computeEfficiency(
  tenantId: string,
  branchId?: string,
): Promise<EfficiencyStat> {
  const counts = await workOrderStatusCounts(tenantId, branchId);
  const total = counts.reduce((s, c) => s + c.count, 0);
  const completed = counts
    .filter((c) => c.status === "completed")
    .reduce((s, c) => s + c.count, 0);
  const rate = total > 0 ? Math.round((completed / total) * 1000) / 10 : 0;
  return { rate, efficiency: rate };
}

export interface WipStat {
  count: number;
  units: number;
}

/** Work in progress = count of work orders in in_progress or planned status. */
export async function computeWip(
  tenantId: string,
  branchId?: string,
): Promise<WipStat> {
  const counts = await workOrderStatusCounts(tenantId, branchId);
  const wip = counts
    .filter((c) => c.status === "in_progress" || c.status === "planned")
    .reduce((s, c) => s + c.count, 0);
  return { count: wip, units: wip };
}

export interface OnTimeDeliveryStat {
  rate: number;
  onTimeDelivery: number;
}

/** On-time delivery = completed work orders finished on/before scheduled_end / all completed. */
export async function computeOnTimeDelivery(
  tenantId: string,
  branchId?: string,
): Promise<OnTimeDeliveryStat> {
  const conditions = [
    eq(mrpWorkOrdersTable.tenantId, tenantId),
    eq(mrpWorkOrdersTable.status, "completed"),
  ];
  const woBranch = branchScope(branchId, mrpWorkOrdersTable.branchId);
  if (woBranch) conditions.push(woBranch);

  const [row] = await db
    .select({
      total: count(),
      onTime: sql<string>`count(*) filter (where ${mrpWorkOrdersTable.completedAt} <= ${mrpWorkOrdersTable.scheduledEnd})`,
    })
    .from(mrpWorkOrdersTable)
    .where(and(...conditions));

  const total = Number(row?.total ?? 0);
  const onTime = Number(row?.onTime ?? 0);
  const rate = total > 0 ? Math.round((onTime / total) * 1000) / 10 : 100;
  return { rate, onTimeDelivery: rate };
}

export interface InventoryTurnsStat {
  turns: number;
  inventoryTurns: number;
}

/**
 * Inventory turns = units produced by completed work orders (Σ actual_quantity)
 * divided by total on-hand stock in mrp_inventory. A real proxy for how many
 * times production output cycles through the tracked inventory.
 */
export async function computeInventoryTurns(
  tenantId: string,
  branchId?: string,
): Promise<InventoryTurnsStat> {
  const producedConditions = [
    eq(mrpWorkOrdersTable.tenantId, tenantId),
    eq(mrpWorkOrdersTable.status, "completed"),
  ];
  const producedBranch = branchScope(branchId, mrpWorkOrdersTable.branchId);
  if (producedBranch) producedConditions.push(producedBranch);

  const [producedRow] = await db
    .select({
      value: sql<string>`coalesce(sum(${mrpWorkOrdersTable.actualQuantity}), 0)`,
    })
    .from(mrpWorkOrdersTable)
    .where(and(...producedConditions));

  const invConditions = [eq(mrpInventoryTable.tenantId, tenantId)];
  const invBranch = branchScope(branchId, mrpInventoryTable.branchId);
  if (invBranch) invConditions.push(invBranch);

  const [onHandRow] = await db
    .select({
      value: sql<string>`coalesce(sum(${mrpInventoryTable.quantityOnHand}), 0)`,
    })
    .from(mrpInventoryTable)
    .where(and(...invConditions));

  const produced = Number(producedRow?.value ?? 0);
  const onHand = Number(onHandRow?.value ?? 0);
  const turns = onHand > 0 ? Math.round((produced / onHand) * 10) / 10 : 0;
  return { turns, inventoryTurns: turns };
}

export interface CapacityUtilizationStat {
  utilizationRate: number;
  rate: number;
}

/**
 * Capacity utilization = active work orders (in_progress or released) as a
 * fraction of all work orders. Real count ratio, tenant + branch scoped.
 */
export async function computeCapacityUtilization(
  tenantId: string,
  branchId?: string,
): Promise<CapacityUtilizationStat> {
  const counts = await workOrderStatusCounts(tenantId, branchId);
  const total = counts.reduce((s, c) => s + c.count, 0);
  const active = counts
    .filter((c) => c.status === "in_progress" || c.status === "released")
    .reduce((s, c) => s + c.count, 0);
  const rate = total > 0 ? Math.round((active / total) * 1000) / 10 : 0;
  return { utilizationRate: rate, rate };
}

export interface ProductionLineStat {
  name: string;
  inProgress: number;
  planned: number;
  overdue: number;
}

export interface ProductionScheduleStat {
  lines: ProductionLineStat[];
}

/**
 * Production schedule = work order load grouped by production line
 * (mrp_work_orders.work_center, falling back to "Line 1"). Overdue counts work
 * orders whose scheduled_end is in the past and that are not terminal.
 */
export async function computeProductionSchedule(
  tenantId: string,
  branchId?: string,
): Promise<ProductionScheduleStat> {
  const conditions = [eq(mrpWorkOrdersTable.tenantId, tenantId)];
  const woBranch = branchScope(branchId, mrpWorkOrdersTable.branchId);
  if (woBranch) conditions.push(woBranch);

  const orders = await db
    .select({
      status: mrpWorkOrdersTable.status,
      workCenter: mrpWorkOrdersTable.workCenter,
      scheduledEnd: mrpWorkOrdersTable.scheduledEnd,
    })
    .from(mrpWorkOrdersTable)
    .where(and(...conditions));

  const now = new Date();
  const byLine = new Map<string, ProductionLineStat>();
  for (const o of orders) {
    const name = o.workCenter ?? "Line 1";
    let line = byLine.get(name);
    if (!line) {
      line = { name, inProgress: 0, planned: 0, overdue: 0 };
      byLine.set(name, line);
    }
    if (o.status === "in_progress") line.inProgress++;
    else if (o.status === "planned" || o.status === "approved" || o.status === "released") line.planned++;
    if (
      o.scheduledEnd &&
      o.scheduledEnd.getTime() < now.getTime() &&
      o.status !== "completed" &&
      o.status !== "closed" &&
      o.status !== "cancelled"
    ) {
      line.overdue++;
    }
  }

  const lines = [...byLine.values()].sort(
    (a, b) => b.inProgress + b.planned - (a.inProgress + a.planned),
  );
  return { lines };
}

export interface DemandForecastPoint {
  key: string;
  month: string;
  actual: number;
  forecast: number;
}

export interface DemandForecastStat {
  points: DemandForecastPoint[];
  months: DemandForecastPoint[];
}

const MONTH_NAMES = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
] as const;

function shortMonthName(period: string): string {
  const m = period.match(/^(\d{4})-(\d{2})$/);
  if (!m) return period;
  const idx = Number(m[2]);
  return MONTH_NAMES[idx - 1] ?? period;
}

/**
 * Demand forecast = actual demand (completed work-order actual_quantity per
 * completion month) vs forecast (mrp_demand_forecast_inputs.effective_quantity
 * per forecast_period, which is "YYYY-MM"). Sorted chronologically.
 */
export async function computeDemandForecast(
  tenantId: string,
  branchId?: string,
): Promise<DemandForecastStat> {
  const fcConditions = [eq(mrpDemandForecastInputsTable.tenantId, tenantId)];
  const fcBranch = branchScope(branchId, mrpDemandForecastInputsTable.branchId);
  if (fcBranch) fcConditions.push(fcBranch);

  const forecastRows = await db
    .select({
      period: mrpDemandForecastInputsTable.forecastPeriod,
      qty: sql<string>`coalesce(sum(${mrpDemandForecastInputsTable.effectiveQuantity}), 0)`,
    })
    .from(mrpDemandForecastInputsTable)
    .where(and(...fcConditions))
    .groupBy(mrpDemandForecastInputsTable.forecastPeriod);

  const woConditions = [
    eq(mrpWorkOrdersTable.tenantId, tenantId),
    eq(mrpWorkOrdersTable.status, "completed"),
  ];
  const woBranch = branchScope(branchId, mrpWorkOrdersTable.branchId);
  if (woBranch) woConditions.push(woBranch);

  const actualRows = await db
    .select({
      period: sql<string>`to_char(${mrpWorkOrdersTable.completedAt}, 'YYYY-MM')`,
      qty: sql<string>`coalesce(sum(${mrpWorkOrdersTable.actualQuantity}), 0)`,
    })
    .from(mrpWorkOrdersTable)
    .where(and(...woConditions))
    .groupBy(sql`to_char(${mrpWorkOrdersTable.completedAt}, 'YYYY-MM')`);

  const periodRe = /^\d{4}-\d{2}$/;
  const byPeriod = new Map<string, DemandForecastPoint>();
  for (const f of forecastRows) {
    if (!periodRe.test(f.period)) continue;
    byPeriod.set(f.period, {
      key: f.period,
      month: shortMonthName(f.period),
      actual: 0,
      forecast: Number(f.qty ?? 0),
    });
  }
  for (const a of actualRows) {
    if (!a.period || !periodRe.test(a.period)) continue;
    const existing = byPeriod.get(a.period) ?? {
      key: a.period,
      month: shortMonthName(a.period),
      actual: 0,
      forecast: 0,
    };
    existing.actual = Number(a.qty ?? 0);
    byPeriod.set(a.period, existing);
  }

  const points = [...byPeriod.values()].sort((a, b) => a.key.localeCompare(b.key));
  return { points, months: points };
}

// ─── Quality metrics (NCR / CAPA / defects) ──────────────────────────────────
// All computations are real DB aggregations. The quality tables
// (mrp_quality_inspections, mrp_defects, mrp_ncrs, mrp_capa) carry no branch_id,
// so these stats are tenant-scoped only.

export interface QualityMetricsStat {
  totalInspections: number;
  passedInspections: number;
  failedInspections: number;
  defectRate: number;
  defectsBySeverity: { low: number; medium: number; high: number; critical: number };
  openNcrCount: number;
  openCapaCount: number;
  avgTimeToCloseNcrDays: number;
  from: string;
  to: string;
}

/**
 * Quality metrics over [from, to):
 *   - inspection counts keyed off inspected_at; pass = pass OR conditional_pass
 *   - defect severity distribution from mrp_defects created in the window
 *   - open NCR/CAPA counts are current-state snapshots (not windowed)
 *   - avg time-to-close uses updated_at as a close-time proxy: the schema has no
 *     closed_at column, and updated_at is written on every status change.
 */
export async function computeQualityMetrics(
  tenantId: string,
  from: Date,
  to: Date,
): Promise<QualityMetricsStat> {
  const [inspRow] = await db
    .select({
      total: count(),
      passed: sql<number>`count(*) filter (where ${mrpQualityInspectionsTable.outcome} = 'pass' or ${mrpQualityInspectionsTable.outcome} = 'conditional_pass')`,
      failed: sql<number>`count(*) filter (where ${mrpQualityInspectionsTable.outcome} = 'fail')`,
    })
    .from(mrpQualityInspectionsTable)
    .where(
      and(
        eq(mrpQualityInspectionsTable.tenantId, tenantId),
        gte(mrpQualityInspectionsTable.inspectedAt, from),
        lt(mrpQualityInspectionsTable.inspectedAt, to),
      ),
    );

  const totalInspections = Number(inspRow?.total ?? 0);
  const passedInspections = Number(inspRow?.passed ?? 0);
  const failedInspections = Number(inspRow?.failed ?? 0);
  const defectRate = totalInspections > 0 ? Math.round((failedInspections / totalInspections) * 1000) / 10 : 0;

  const severityRows = await db
    .select({ severity: mrpDefectsTable.severity, total: count() })
    .from(mrpDefectsTable)
    .where(
      and(
        eq(mrpDefectsTable.tenantId, tenantId),
        gte(mrpDefectsTable.createdAt, from),
        lt(mrpDefectsTable.createdAt, to),
      ),
    )
    .groupBy(mrpDefectsTable.severity);

  const defectsBySeverity = { low: 0, medium: 0, high: 0, critical: 0 };
  for (const row of severityRows) {
    defectsBySeverity[row.severity] = Number(row.total ?? 0);
  }

  const [openNcr] = await db
    .select({ total: count() })
    .from(mrpNcrsTable)
    .where(
      and(
        eq(mrpNcrsTable.tenantId, tenantId),
        inArray(mrpNcrsTable.status, ["open", "investigating"]),
      ),
    );

  const [openCapa] = await db
    .select({ total: count() })
    .from(mrpCapaTable)
    .where(
      and(
        eq(mrpCapaTable.tenantId, tenantId),
        inArray(mrpCapaTable.status, ["open", "in_progress", "implemented"]),
      ),
    );

  const [closeRow] = await db
    .select({
      avgDays: sql<number>`coalesce(avg(extract(epoch from (${mrpNcrsTable.updatedAt} - ${mrpNcrsTable.createdAt})) / 86400), 0)`,
    })
    .from(mrpNcrsTable)
    .where(
      and(
        eq(mrpNcrsTable.tenantId, tenantId),
        eq(mrpNcrsTable.status, "closed"),
        gte(mrpNcrsTable.createdAt, from),
        lt(mrpNcrsTable.createdAt, to),
      ),
    );

  const avgTimeToCloseNcrDays = Math.round(Number(closeRow?.avgDays ?? 0) * 10) / 10;

  return {
    totalInspections,
    passedInspections,
    failedInspections,
    defectRate,
    defectsBySeverity,
    openNcrCount: Number(openNcr?.total ?? 0),
    openCapaCount: Number(openCapa?.total ?? 0),
    avgTimeToCloseNcrDays,
    from: from.toISOString(),
    to: to.toISOString(),
  };
}

export interface DefectParetoRow {
  defectType: string;
  count: number;
  percentage: number;
  cumulativeCount: number;
  cumulativePercentage: number;
}

export interface DefectsParetoStat {
  data: DefectParetoRow[];
  total: number;
}

/**
 * Defect Pareto: mrp_defects grouped by defect_type over [from, to), sorted by
 * count descending, with per-row percentage + cumulative count/percentage of the
 * grand total for the window.
 */
export async function computeDefectsPareto(
  tenantId: string,
  from: Date,
  to: Date,
  limit = 10,
): Promise<DefectsParetoStat> {
  const groups = await db
    .select({ defectType: mrpDefectsTable.defectType, total: count() })
    .from(mrpDefectsTable)
    .where(
      and(
        eq(mrpDefectsTable.tenantId, tenantId),
        gte(mrpDefectsTable.createdAt, from),
        lt(mrpDefectsTable.createdAt, to),
      ),
    )
    .groupBy(mrpDefectsTable.defectType)
    .orderBy(desc(count()));

  const grandTotal = groups.reduce((sum, group) => sum + Number(group.total ?? 0), 0);
  const data: DefectParetoRow[] = [];
  let running = 0;
  for (const group of groups.slice(0, Math.max(1, limit))) {
    const countValue = Number(group.total ?? 0);
    running += countValue;
    data.push({
      defectType: group.defectType,
      count: countValue,
      percentage: grandTotal > 0 ? Math.round((countValue / grandTotal) * 1000) / 10 : 0,
      cumulativeCount: running,
      cumulativePercentage: grandTotal > 0 ? Math.round((running / grandTotal) * 1000) / 10 : 0,
    });
  }
  return { data, total: grandTotal };
}
