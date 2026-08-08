import { Router, Request, Response } from "express";
import { z } from "zod";
import { eq, and, inArray, or, isNull, gte, lte, count } from "drizzle-orm";
import type { AnyColumn } from "drizzle-orm/column";
import { db, pool } from "./db.js";
import {
  mrpWorkOrdersTable,
  mrpWorkOrderOperationsTable,
  mrpRoutingOperationsTable,
  mrpWorkCentersTable,
} from "./schema/index.js";
import { explodeBom } from "./routes/mrpRuns.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";
import { internalAuthHeaders } from "@Opseron/shared/middleware/requireInternalToken.js";

// ─── Types ────────────────────────────────────────────────────────────────────
// Costing for MRP work orders. No cost columns exist on mrp_work_orders, so every
// figure is computed from live source rows: mrp_wo_material_consumption,
// mrp_wo_time_logs, mrp_work_order_operations + mrp_routing_operations
// (labor/machine rates) and finance-svc material costs. Absent data → null,
// never fabricated numbers.

type MrpWorkOrder = typeof mrpWorkOrdersTable.$inferSelect;
type MrpWorkOrderOperation = typeof mrpWorkOrderOperationsTable.$inferSelect;
type MrpRoutingOperation = typeof mrpRoutingOperationsTable.$inferSelect;
type MrpWorkCenter = typeof mrpWorkCentersTable.$inferSelect;

export interface MaterialCostLine {
  skuId: string;
  quantity: number;
  unitCost: number | null;
  lineCost: number | null;
  source: "consumption" | "bom_explosion";
}

export interface LaborCostLine {
  operation: string;
  hours: number;
  rate: number | null;
  lineCost: number | null;
  source: "time_log" | "routing_estimate";
}

export interface OverheadCostLine {
  operation: string;
  machineHours: number;
  rate: number | null;
  lineCost: number | null;
}

export interface WorkOrderCost {
  workOrderId: string;
  productSkuId: string;
  materialCost: number | null;
  laborCost: number | null;
  overheadCost: number | null;
  totalCost: number | null;
  costPerUnit: number | null;
  completedQuantity: number | null;
  currency: string | null;
  variance: {
    estimatedCost: number | null;
    actualCost: number | null;
    variance: number | null;
    variancePct: number | null;
  };
  breakdown: {
    materials: MaterialCostLine[];
    labor: LaborCostLine[];
    overhead: OverheadCostLine[];
  };
}

interface WorkCenterStat {
  name: string;
  costPerHour: number | null;
  hours: number;
  laborCost: number | null;
  overheadCost: number | null;
}

interface WorkOrderCostInternal extends WorkOrderCost {
  workCenterStats: Map<string, WorkCenterStat>;
}

// Raw rows for the (drizzle-unregistered) WO execution tables.
interface MaterialConsumptionRow {
  sku_id: string;
  consumed_qty: string | null;
  scrap_qty: string | null;
  uom: string | null;
}

interface TimeLogRow {
  operation_id: string | null;
  started_at: Date | null;
  ended_at: Date | null;
  duration_minutes: number | null;
}

interface WoOutputRow {
  sku_id: string;
  quantity: string | null;
  quality_status: string | null;
}

interface LoadedCostData {
  consumptionByWo: Map<string, MaterialConsumptionRow[]>;
  timeLogsByWo: Map<string, TimeLogRow[]>;
  outputsByWo: Map<string, WoOutputRow[]>;
  operationsByWo: Map<string, MrpWorkOrderOperation[]>;
  routingOpById: Map<string, MrpRoutingOperation>;
  workCenterById: Map<string, MrpWorkCenter>;
  materialCosts: Map<string, number>;
  unitBoms: Map<string, Map<string, number>>;
  skuNames: Map<string, string>;
}

export interface WorkCenterCostRow {
  workCenterId: string;
  name: string;
  totalCost: number | null;
  costPerHour: number | null;
  hours: number;
}

export interface ProductCostRow {
  productSkuId: string;
  skuName: string | null;
  totalCost: number | null;
  quantity: number;
  costPerUnit: number | null;
}

export interface CostingAnalyticsResult {
  from: string | null;
  to: string | null;
  workOrderCount: number;
  totalMaterialCost: number | null;
  totalLaborCost: number | null;
  totalOverheadCost: number | null;
  totalCost: number | null;
  costPerUnit: number | null;
  avgCostPerUnit: number | null;
  byWorkCenter: WorkCenterCostRow[];
  byProduct: ProductCostRow[];
}

export interface WorkOrderCostVarianceRow {
  workOrderId: string;
  productSkuId: string;
  estimatedCost: number | null;
  actualCost: number | null;
  variance: number | null;
  variancePct: number | null;
}

export interface CostVarianceResult {
  items: WorkOrderCostVarianceRow[];
  summary: {
    totalVariance: number | null;
    favorableCount: number;
    unfavorableCount: number;
  };
}

export interface CostTrendPoint {
  month: string;
  materialCost: number | null;
  laborCost: number | null;
  overheadCost: number | null;
  totalCost: number | null;
}

export interface ProductionAnalyticsResult {
  from: string;
  to: string;
  windowDays: number;
  totalOrders: number;
  completedOrders: number;
  inProgressOrders: number;
  onTimeCompletionRate: number | null;
  avgLeadTimeDays: number | null;
  throughput: number | null;
}

export interface ScrapAnalyticsResult {
  scrapRate: number | null;
  scrappedQuantity: number | null;
  goodQuantity: number | null;
  byReason: Array<{ reason: string; quantity: number }>;
}

// ─── Shared computation helpers ───────────────────────────────────────────────

/** Branch scope condition: a branch sees its own rows plus tenant-global (NULL) rows. */
function branchScope(branchId: string | undefined, column: AnyColumn) {
  return branchId ? or(eq(column, branchId), isNull(column)) : undefined;
}

function toNumber(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function monthKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

/** Sum of present (non-null) values; null when nothing is present. */
function sumPresent(values: Array<number | null>): number | null {
  const present = values.filter((v): v is number => v !== null);
  if (present.length === 0) return null;
  return present.reduce((s, v) => s + v, 0);
}

function addWorkCenterStat(
  workCenterStats: Map<string, WorkCenterStat>,
  workCenterId: string,
  name: string,
  costPerHour: number | null,
  hours: number,
  laborCost: number | null,
  overheadCost: number | null,
): void {
  const existing = workCenterStats.get(workCenterId);
  if (!existing) {
    workCenterStats.set(workCenterId, { name, costPerHour, hours, laborCost, overheadCost });
    return;
  }
  existing.hours += hours;
  if (laborCost != null) existing.laborCost = (existing.laborCost ?? 0) + laborCost;
  if (overheadCost != null) existing.overheadCost = (existing.overheadCost ?? 0) + overheadCost;
  if (existing.costPerHour == null && costPerHour != null) existing.costPerHour = costPerHour;
}

/**
 * Fetch material unit costs from finance-svc (POST /internal/material-costs,
 * returns rows with skuId + unitCost). Best-effort: unreachable → empty map.
 * Mirrors the fetchMaterialCosts pattern in routes/mrpRuns.ts.
 */
async function fetchMaterialCosts(
  skuIds: string[],
  tenantId: string,
): Promise<Map<string, number>> {
  const costs = new Map<string, number>();
  if (skuIds.length === 0) return costs;
  const financeUrl = process.env["FINANCE_SERVICE_URL"] ?? "http://localhost:3015";
  try {
    const res = await fetch(`${financeUrl}/internal/material-costs`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-tenant-id": tenantId, ...internalAuthHeaders() },
      body: JSON.stringify({ skuIds }),
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return costs;
    const data = (await res.json()) as Array<{ skuId: string; unitCost: number | string }>;
    for (const item of data) {
      const unitCost = toNumber(item.unitCost);
      if (unitCost != null) costs.set(item.skuId, unitCost);
    }
  } catch {
    // Finance unreachable — callers report null material costs, not fake ones.
  }
  return costs;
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
 * Load every cost-relevant source row for a set of work orders in one pass:
 * material consumption, time logs, outputs (raw tables via pool), work-order
 * operations, routing operations and work centers (drizzle), plus finance unit
 * costs for all involved SKUs and per-unit BOM explosions for estimation.
 */
async function loadCostData(woRows: MrpWorkOrder[], tenantId: string): Promise<LoadedCostData> {
  const data: LoadedCostData = {
    consumptionByWo: new Map(),
    timeLogsByWo: new Map(),
    outputsByWo: new Map(),
    operationsByWo: new Map(),
    routingOpById: new Map(),
    workCenterById: new Map(),
    materialCosts: new Map(),
    unitBoms: new Map(),
    skuNames: new Map(),
  };
  const woIds = woRows.map((w) => w.id);
  if (woIds.length === 0) return data;

  const [consumptionRes, timeLogsRes, outputsRes] = await Promise.all([
    pool.query(
      `SELECT work_order_id, sku_id, consumed_qty, scrap_qty, uom
       FROM mrp_wo_material_consumption
       WHERE tenant_id = $1 AND work_order_id = ANY($2::uuid[])`,
      [tenantId, woIds],
    ),
    pool.query(
      `SELECT work_order_id, operation_id, started_at, ended_at, duration_minutes
       FROM mrp_wo_time_logs
       WHERE tenant_id = $1 AND work_order_id = ANY($2::uuid[])`,
      [tenantId, woIds],
    ),
    pool.query(
      `SELECT work_order_id, sku_id, quantity, quality_status
       FROM mrp_wo_outputs
       WHERE tenant_id = $1 AND work_order_id = ANY($2::uuid[])`,
      [tenantId, woIds],
    ),
  ]);

  const consumptionRows = consumptionRes.rows as Array<
    MaterialConsumptionRow & { work_order_id: string }
  >;
  const timeLogRows = timeLogsRes.rows as Array<TimeLogRow & { work_order_id: string }>;
  const outputRows = outputsRes.rows as Array<WoOutputRow & { work_order_id: string }>;

  for (const row of consumptionRows) {
    const list = data.consumptionByWo.get(row.work_order_id) ?? [];
    list.push({
      sku_id: row.sku_id,
      consumed_qty: row.consumed_qty,
      scrap_qty: row.scrap_qty,
      uom: row.uom,
    });
    data.consumptionByWo.set(row.work_order_id, list);
  }
  for (const row of timeLogRows) {
    const list = data.timeLogsByWo.get(row.work_order_id) ?? [];
    list.push({
      operation_id: row.operation_id,
      started_at: row.started_at,
      ended_at: row.ended_at,
      duration_minutes: row.duration_minutes,
    });
    data.timeLogsByWo.set(row.work_order_id, list);
  }
  for (const row of outputRows) {
    const list = data.outputsByWo.get(row.work_order_id) ?? [];
    list.push({
      sku_id: row.sku_id,
      quantity: row.quantity,
      quality_status: row.quality_status,
    });
    data.outputsByWo.set(row.work_order_id, list);
  }

  const operations = await db
    .select()
    .from(mrpWorkOrderOperationsTable)
    .where(
      and(
        eq(mrpWorkOrderOperationsTable.tenantId, tenantId),
        inArray(mrpWorkOrderOperationsTable.workOrderId, woIds),
      ),
    );
  for (const op of operations) {
    const list = data.operationsByWo.get(op.workOrderId) ?? [];
    list.push(op);
    data.operationsByWo.set(op.workOrderId, list);
  }

  const routingOpIds = [...new Set(
    operations
      .map((op) => op.routingOperationId)
      .filter((id): id is string => id != null),
  )];
  if (routingOpIds.length > 0) {
    const routingOps = await db
      .select()
      .from(mrpRoutingOperationsTable)
      .where(inArray(mrpRoutingOperationsTable.id, routingOpIds));
    for (const ro of routingOps) data.routingOpById.set(ro.id, ro);
  }

  const workCenterIds = [...new Set(operations.map((op) => op.workCenterId))];
  if (workCenterIds.length > 0) {
    const workCenters = await db
      .select()
      .from(mrpWorkCentersTable)
      .where(
        and(
          eq(mrpWorkCentersTable.tenantId, tenantId),
          inArray(mrpWorkCentersTable.id, workCenterIds),
        ),
      );
    for (const wc of workCenters) data.workCenterById.set(wc.id, wc);
  }

  // Material SKU universe = consumed SKUs + every BOM leaf component.
  const skuIds = new Set<string>();
  for (const row of consumptionRows) skuIds.add(row.sku_id);

  const bomIds = [...new Set(woRows.map((w) => w.bomId))];
  for (const bomId of bomIds) {
    const accumulator = new Map<string, number>();
    try {
      await explodeBom(bomId, 1, [], accumulator);
    } catch {
      // A circular BOM only skips that work order's estimate; others still cost.
    }
    for (const skuId of accumulator.keys()) skuIds.add(skuId);
    data.unitBoms.set(bomId, accumulator);
  }

  data.materialCosts = await fetchMaterialCosts([...skuIds], tenantId);
  data.skuNames = await resolveSkuNames([...new Set(woRows.map((w) => w.productSkuId))], tenantId);
  return data;
}

/**
 * Compute the full cost picture for a single work order from already-loaded
 * source data. Every figure is a real sum over consumption/time/routing rows
 * scaled by finance unit costs; anything missing stays null.
 */
function computeWorkOrderCost(wo: MrpWorkOrder, data: LoadedCostData): WorkOrderCostInternal {
  const consumption = data.consumptionByWo.get(wo.id) ?? [];
  const timeLogs = data.timeLogsByWo.get(wo.id) ?? [];
  const operations = data.operationsByWo.get(wo.id) ?? [];
  const unitBom = data.unitBoms.get(wo.bomId) ?? null;

  // ── Material cost: actual consumption × finance unit cost; falls back to a
  //    BOM explosion × produced quantity when no consumption was recorded.
  const materials: MaterialCostLine[] = [];
  if (consumption.length > 0) {
    for (const row of consumption) {
      const quantity = toNumber(row.consumed_qty) ?? 0;
      const unitCost = data.materialCosts.get(row.sku_id) ?? null;
      materials.push({
        skuId: row.sku_id,
        quantity,
        unitCost: unitCost != null ? round2(unitCost) : null,
        lineCost: unitCost != null ? round2(quantity * unitCost) : null,
        source: "consumption",
      });
    }
  } else if (unitBom && unitBom.size > 0) {
    const producedQuantity = wo.actualQuantity ?? wo.plannedQuantity;
    for (const [skuId, unitQty] of unitBom.entries()) {
      const quantity = unitQty * producedQuantity;
      const unitCost = data.materialCosts.get(skuId) ?? null;
      materials.push({
        skuId,
        quantity: round2(quantity),
        unitCost: unitCost != null ? round2(unitCost) : null,
        lineCost: unitCost != null ? round2(quantity * unitCost) : null,
        source: "bom_explosion",
      });
    }
  }
  const materialCost = sumPresent(materials.map((m) => m.lineCost));

  // ── Labor + overhead: prefer operator time logs (× work center cost_per_hour),
  //    fall back to routing setup+cycle minutes × routing labor/machine rates.
  const workCenterStats = new Map<string, WorkCenterStat>();
  const opsById = new Map(operations.map((op) => [op.id, op]));

  const labor: LaborCostLine[] = [];
  if (timeLogs.length > 0) {
    const grouped = new Map<
      string,
      { hours: number; workCenterId: string | null; operationName: string }
    >();
    for (const log of timeLogs) {
      const durMin = toNumber(log.duration_minutes);
      let hours = durMin != null ? durMin / 60 : null;
      if (hours === null && log.started_at && log.ended_at) {
        const start = log.started_at.getTime();
        const end = log.ended_at.getTime();
        if (Number.isFinite(start) && Number.isFinite(end)) {
          hours = Math.max(0, end - start) / 3600000;
        }
      }
      if (hours === null) continue;
      const op = log.operation_id ? opsById.get(log.operation_id) : undefined;
      const key = log.operation_id ?? "unassigned";
      const existing = grouped.get(key);
      if (existing) {
        existing.hours += hours;
      } else {
        grouped.set(key, {
          hours,
          workCenterId: op?.workCenterId ?? null,
          operationName: op?.operationName ?? "Unassigned",
        });
      }
    }
    for (const [key, g] of grouped.entries()) {
      const wc = g.workCenterId ? data.workCenterById.get(g.workCenterId) : undefined;
      const rate = toNumber(wc?.costPerHour);
      const lineCost = rate != null ? round2(g.hours * rate) : null;
      labor.push({
        operation: g.operationName,
        hours: round2(g.hours),
        rate: rate != null ? round2(rate) : null,
        lineCost,
        source: "time_log",
      });
      if (g.workCenterId) {
        addWorkCenterStat(
          workCenterStats,
          g.workCenterId,
          wc?.name ?? g.workCenterId,
          rate,
          g.hours,
          lineCost,
          null,
        );
      }
    }
  } else {
    for (const op of operations) {
      const routingOp = op.routingOperationId
        ? data.routingOpById.get(op.routingOperationId)
        : undefined;
      const hours = (op.setupTimeMinutes + op.cycleTimeMinutes) / 60;
      const rate = toNumber(routingOp?.laborCostPerHour);
      const lineCost = rate != null ? round2(hours * rate) : null;
      labor.push({
        operation: op.operationName,
        hours: round2(hours),
        rate: rate != null ? round2(rate) : null,
        lineCost,
        source: "routing_estimate",
      });
      const wc = data.workCenterById.get(op.workCenterId);
      addWorkCenterStat(
        workCenterStats,
        op.workCenterId,
        wc?.name ?? op.workCenterId,
        toNumber(wc?.costPerHour),
        hours,
        lineCost,
        null,
      );
    }
  }
  const laborCost = sumPresent(labor.map((l) => l.lineCost));

  // ── Overhead: machine cost from routing ops × machineCostPerHour.
  const overhead: OverheadCostLine[] = [];
  for (const op of operations) {
    const routingOp = op.routingOperationId
      ? data.routingOpById.get(op.routingOperationId)
      : undefined;
    const machineHours = (op.setupTimeMinutes + op.cycleTimeMinutes) / 60;
    const rate = toNumber(routingOp?.machineCostPerHour);
    const lineCost = rate != null ? round2(machineHours * rate) : null;
    overhead.push({
      operation: op.operationName,
      machineHours: round2(machineHours),
      rate: rate != null ? round2(rate) : null,
      lineCost,
    });
    const stat = workCenterStats.get(op.workCenterId);
    if (stat) {
      if (lineCost != null) stat.overheadCost = (stat.overheadCost ?? 0) + lineCost;
    }
  }
  const overheadCost = sumPresent(overhead.map((o) => o.lineCost));

  const totalCost = sumPresent([materialCost, laborCost, overheadCost]);
  const completedQuantity = wo.actualQuantity ?? 0;
  const costPerUnit = totalCost != null && completedQuantity > 0 ? round2(totalCost / completedQuantity) : null;

  let currency: string | null = null;
  for (const op of operations) {
    const wc = data.workCenterById.get(op.workCenterId);
    if (wc?.currency) {
      currency = wc.currency;
      break;
    }
  }

  // ── Estimated (planned) cost for variance: BOM × planned qty × finance unit
  //    cost + routing setup+cycle minutes × routing labor/machine rates.
  let estimatedMaterial: number | null = null;
  if (unitBom && unitBom.size > 0) {
    const estimatedLines: Array<number | null> = [];
    for (const [skuId, unitQty] of unitBom.entries()) {
      const unitCost = data.materialCosts.get(skuId);
      estimatedLines.push(unitCost != null ? unitQty * wo.plannedQuantity * unitCost : null);
    }
    estimatedMaterial = sumPresent(estimatedLines);
  }
  const estimatedLaborLines: Array<number | null> = [];
  const estimatedOverheadLines: Array<number | null> = [];
  for (const op of operations) {
    const routingOp = op.routingOperationId
      ? data.routingOpById.get(op.routingOperationId)
      : undefined;
    const hours = (op.setupTimeMinutes + op.cycleTimeMinutes) / 60;
    const laborRate = toNumber(routingOp?.laborCostPerHour);
    const machineRate = toNumber(routingOp?.machineCostPerHour);
    if (laborRate != null) estimatedLaborLines.push(hours * laborRate);
    if (machineRate != null) estimatedOverheadLines.push(hours * machineRate);
  }
  const estimatedLabor = sumPresent(estimatedLaborLines);
  const estimatedOverhead = sumPresent(estimatedOverheadLines);
  const estimatedTotal = sumPresent([estimatedMaterial, estimatedLabor, estimatedOverhead]);

  const variance = estimatedTotal != null && totalCost != null ? round2(totalCost - estimatedTotal) : null;
  const variancePct =
    variance != null && estimatedTotal !== null && estimatedTotal !== 0
      ? round2((variance / estimatedTotal) * 100)
      : null;

  for (const stat of workCenterStats.values()) {
    stat.hours = round2(stat.hours);
    stat.laborCost = stat.laborCost != null ? round2(stat.laborCost) : null;
    stat.overheadCost = stat.overheadCost != null ? round2(stat.overheadCost) : null;
    stat.costPerHour = stat.costPerHour != null ? round2(stat.costPerHour) : null;
  }

  return {
    workOrderId: wo.id,
    productSkuId: wo.productSkuId,
    materialCost: materialCost != null ? round2(materialCost) : null,
    laborCost: laborCost != null ? round2(laborCost) : null,
    overheadCost: overheadCost != null ? round2(overheadCost) : null,
    totalCost: totalCost != null ? round2(totalCost) : null,
    costPerUnit,
    completedQuantity,
    currency,
    variance: { estimatedCost: estimatedTotal, actualCost: totalCost, variance, variancePct },
    breakdown: { materials, labor, overhead },
    workCenterStats,
  };
}

function publicCost(cost: WorkOrderCostInternal): WorkOrderCost {
  return {
    workOrderId: cost.workOrderId,
    productSkuId: cost.productSkuId,
    materialCost: cost.materialCost,
    laborCost: cost.laborCost,
    overheadCost: cost.overheadCost,
    totalCost: cost.totalCost,
    costPerUnit: cost.costPerUnit,
    completedQuantity: cost.completedQuantity,
    currency: cost.currency,
    variance: cost.variance,
    breakdown: cost.breakdown,
  };
}

// ─── Public computations ──────────────────────────────────────────────────────

/** Full cost breakdown for a single work order (tenant + branch scoped). */
export async function computeWorkOrderCostBreakdown(
  tenantId: string,
  workOrderId: string,
  branchId?: string,
): Promise<WorkOrderCost | null> {
  const conditions: Array<ReturnType<typeof eq> | ReturnType<typeof or>> = [
    eq(mrpWorkOrdersTable.id, workOrderId),
    eq(mrpWorkOrdersTable.tenantId, tenantId),
  ];
  const branch = branchScope(branchId, mrpWorkOrdersTable.branchId);
  if (branch) conditions.push(branch);

  const [wo] = await db.select().from(mrpWorkOrdersTable).where(and(...conditions));
  if (!wo) return null;

  const data = await loadCostData([wo], tenantId);
  return publicCost(computeWorkOrderCost(wo, data));
}

/** Aggregate costing over completed work orders in a window (tenant + branch). */
export async function computeCostingAnalytics(
  tenantId: string,
  from: Date | null,
  to: Date | null,
  branchId?: string,
): Promise<CostingAnalyticsResult> {
  const conditions: Array<ReturnType<typeof eq> | ReturnType<typeof gte> | ReturnType<typeof lte> | ReturnType<typeof or>> = [
    eq(mrpWorkOrdersTable.tenantId, tenantId),
    eq(mrpWorkOrdersTable.status, "completed"),
  ];
  const branch = branchScope(branchId, mrpWorkOrdersTable.branchId);
  if (branch) conditions.push(branch);
  if (from) conditions.push(gte(mrpWorkOrdersTable.completedAt, from));
  if (to) conditions.push(lte(mrpWorkOrdersTable.completedAt, to));

  const woRows = await db.select().from(mrpWorkOrdersTable).where(and(...conditions));
  const empty: CostingAnalyticsResult = {
    from: from ? from.toISOString() : null,
    to: to ? to.toISOString() : null,
    workOrderCount: 0,
    totalMaterialCost: null,
    totalLaborCost: null,
    totalOverheadCost: null,
    totalCost: null,
    costPerUnit: null,
    avgCostPerUnit: null,
    byWorkCenter: [],
    byProduct: [],
  };
  if (woRows.length === 0) return empty;

  const data = await loadCostData(woRows, tenantId);
  const costs = woRows.map((wo) => computeWorkOrderCost(wo, data));

  let totalMaterial = 0;
  let totalLabor = 0;
  let totalOverhead = 0;
  let totalCost = 0;
  let totalQty = 0;
  let hadMaterial = false;
  let hadLabor = false;
  let hadOverhead = false;
  let hadTotal = false;
  let sumPerUnit = 0;
  let perUnitCount = 0;

  const byWorkCenter = new Map<string, WorkCenterCostRow>();
  const byProduct = new Map<string, ProductCostRow>();

  for (const c of costs) {
    if (c.materialCost != null) { totalMaterial += c.materialCost; hadMaterial = true; }
    if (c.laborCost != null) { totalLabor += c.laborCost; hadLabor = true; }
    if (c.overheadCost != null) { totalOverhead += c.overheadCost; hadOverhead = true; }
    if (c.totalCost != null) { totalCost += c.totalCost; hadTotal = true; }
    totalQty += c.completedQuantity ?? 0;
    if (c.costPerUnit != null) { sumPerUnit += c.costPerUnit; perUnitCount++; }

    for (const [wcId, stat] of c.workCenterStats.entries()) {
      const existing = byWorkCenter.get(wcId) ?? {
        workCenterId: wcId,
        name: stat.name,
        totalCost: null,
        costPerHour: stat.costPerHour,
        hours: 0,
      };
      existing.hours += stat.hours;
      const wcCost = sumPresent([stat.laborCost, stat.overheadCost]);
      if (wcCost != null) existing.totalCost = (existing.totalCost ?? 0) + wcCost;
      if (existing.costPerHour == null && stat.costPerHour != null) existing.costPerHour = stat.costPerHour;
      byWorkCenter.set(wcId, existing);
    }

    const product = byProduct.get(c.productSkuId) ?? {
      productSkuId: c.productSkuId,
      skuName: data.skuNames.get(c.productSkuId) ?? null,
      totalCost: null,
      quantity: 0,
      costPerUnit: null,
    };
    if (c.totalCost != null) product.totalCost = (product.totalCost ?? 0) + c.totalCost;
    product.quantity += c.completedQuantity ?? 0;
    byProduct.set(c.productSkuId, product);
  }

  const byWorkCenterRows = [...byWorkCenter.values()]
    .map((wc) => ({
      workCenterId: wc.workCenterId,
      name: wc.name,
      totalCost: wc.totalCost != null ? round2(wc.totalCost) : null,
      costPerHour: wc.costPerHour,
      hours: round2(wc.hours),
    }))
    .sort((a, b) => b.hours - a.hours);

  const byProductRows = [...byProduct.values()].map((p) => ({
    productSkuId: p.productSkuId,
    skuName: p.skuName,
    totalCost: p.totalCost != null ? round2(p.totalCost) : null,
    quantity: p.quantity,
    costPerUnit: p.totalCost != null && p.quantity > 0 ? round2(p.totalCost / p.quantity) : null,
  }));

  return {
    from: from ? from.toISOString() : null,
    to: to ? to.toISOString() : null,
    workOrderCount: woRows.length,
    totalMaterialCost: hadMaterial ? round2(totalMaterial) : null,
    totalLaborCost: hadLabor ? round2(totalLabor) : null,
    totalOverheadCost: hadOverhead ? round2(totalOverhead) : null,
    totalCost: hadTotal ? round2(totalCost) : null,
    costPerUnit: hadTotal && totalQty > 0 ? round2(totalCost / totalQty) : null,
    avgCostPerUnit: perUnitCount > 0 ? round2(sumPerUnit / perUnitCount) : null,
    byWorkCenter: byWorkCenterRows,
    byProduct: byProductRows,
  };
}

/**
 * Estimated-vs-actual variance for completed work orders. Estimated comes from
 * BOM explosion × finance unit cost + routing labor/machine rates (planned);
 * actual comes from consumption + time logs + routing machine cost. Rows where
 * either side is unavailable are reported with nulls, never fabricated numbers.
 */
export async function computeCostVariance(
  tenantId: string,
  from: Date | null,
  to: Date | null,
  branchId?: string,
): Promise<CostVarianceResult> {
  const conditions: Array<ReturnType<typeof eq> | ReturnType<typeof gte> | ReturnType<typeof lte> | ReturnType<typeof or>> = [
    eq(mrpWorkOrdersTable.tenantId, tenantId),
    eq(mrpWorkOrdersTable.status, "completed"),
  ];
  const branch = branchScope(branchId, mrpWorkOrdersTable.branchId);
  if (branch) conditions.push(branch);
  if (from) conditions.push(gte(mrpWorkOrdersTable.completedAt, from));
  if (to) conditions.push(lte(mrpWorkOrdersTable.completedAt, to));

  const woRows = await db.select().from(mrpWorkOrdersTable).where(and(...conditions));
  if (woRows.length === 0) {
    return { items: [], summary: { totalVariance: null, favorableCount: 0, unfavorableCount: 0 } };
  }

  const data = await loadCostData(woRows, tenantId);
  const items: WorkOrderCostVarianceRow[] = [];
  let totalVariance = 0;
  let hadVariance = false;
  let favorableCount = 0;
  let unfavorableCount = 0;

  for (const wo of woRows) {
    const cost = computeWorkOrderCost(wo, data);
    items.push({
      workOrderId: cost.workOrderId,
      productSkuId: cost.productSkuId,
      estimatedCost: cost.variance.estimatedCost,
      actualCost: cost.variance.actualCost,
      variance: cost.variance.variance,
      variancePct: cost.variance.variancePct,
    });
    if (cost.variance.variance != null) {
      totalVariance += cost.variance.variance;
      hadVariance = true;
      if (cost.variance.variance < 0) favorableCount++;
      else if (cost.variance.variance > 0) unfavorableCount++;
    }
  }

  return {
    items,
    summary: {
      totalVariance: hadVariance ? round2(totalVariance) : null,
      favorableCount,
      unfavorableCount,
    },
  };
}

/** Monthly spend (material/labor/overhead/total) over a window, zero-filled. */
export async function computeCostTrend(
  tenantId: string,
  from: Date,
  to: Date,
  branchId?: string,
): Promise<CostTrendPoint[]> {
  const conditions: Array<ReturnType<typeof eq> | ReturnType<typeof gte> | ReturnType<typeof lte> | ReturnType<typeof or>> = [
    eq(mrpWorkOrdersTable.tenantId, tenantId),
    eq(mrpWorkOrdersTable.status, "completed"),
    gte(mrpWorkOrdersTable.completedAt, from),
    lte(mrpWorkOrdersTable.completedAt, to),
  ];
  const branch = branchScope(branchId, mrpWorkOrdersTable.branchId);
  if (branch) conditions.push(branch);

  const woRows = await db.select().from(mrpWorkOrdersTable).where(and(...conditions));

  const perMonth = new Map<
    string,
    { material: number; labor: number; overhead: number; total: number; hadMaterial: boolean; hadLabor: boolean; hadOverhead: boolean; hadTotal: boolean; count: number }
  >();
  if (woRows.length > 0) {
    const data = await loadCostData(woRows, tenantId);
    for (const wo of woRows) {
      const cost = computeWorkOrderCost(wo, data);
      const key = monthKey(wo.completedAt ?? wo.actualEnd ?? wo.scheduledEnd);
      const m = perMonth.get(key) ?? {
        material: 0, labor: 0, overhead: 0, total: 0,
        hadMaterial: false, hadLabor: false, hadOverhead: false, hadTotal: false, count: 0,
      };
      m.count++;
      if (cost.materialCost != null) { m.material += cost.materialCost; m.hadMaterial = true; }
      if (cost.laborCost != null) { m.labor += cost.laborCost; m.hadLabor = true; }
      if (cost.overheadCost != null) { m.overhead += cost.overheadCost; m.hadOverhead = true; }
      if (cost.totalCost != null) { m.total += cost.totalCost; m.hadTotal = true; }
      perMonth.set(key, m);
    }
  }

  // Zero-filled months across [from, to] so trend charts stay contiguous.
  const points: CostTrendPoint[] = [];
  const cursor = new Date(from.getFullYear(), from.getMonth(), 1);
  const last = new Date(to.getFullYear(), to.getMonth(), 1);
  while (cursor.getTime() <= last.getTime()) {
    const key = monthKey(cursor);
    const m = perMonth.get(key);
    points.push({
      month: key,
      materialCost: m ? (m.hadMaterial ? round2(m.material) : null) : 0,
      laborCost: m ? (m.hadLabor ? round2(m.labor) : null) : 0,
      overheadCost: m ? (m.hadOverhead ? round2(m.overhead) : null) : 0,
      totalCost: m ? (m.hadTotal ? round2(m.total) : null) : 0,
    });
    cursor.setMonth(cursor.getMonth() + 1);
  }
  return points;
}

/** Production volume / lead-time / on-time statistics over a window. */
export async function computeProductionAnalytics(
  tenantId: string,
  from: Date,
  to: Date,
  branchId?: string,
): Promise<ProductionAnalyticsResult> {
  const base: Array<ReturnType<typeof eq> | ReturnType<typeof gte> | ReturnType<typeof lte> | ReturnType<typeof or>> = [
    eq(mrpWorkOrdersTable.tenantId, tenantId),
  ];
  const branch = branchScope(branchId, mrpWorkOrdersTable.branchId);
  if (branch) base.push(branch);

  const [totalRow] = await db
    .select({ value: count() })
    .from(mrpWorkOrdersTable)
    .where(and(...base, gte(mrpWorkOrdersTable.createdAt, from), lte(mrpWorkOrdersTable.createdAt, to)));

  const [inProgressRow] = await db
    .select({ value: count() })
    .from(mrpWorkOrdersTable)
    .where(and(...base, eq(mrpWorkOrdersTable.status, "in_progress"), gte(mrpWorkOrdersTable.updatedAt, from), lte(mrpWorkOrdersTable.updatedAt, to)));

  const completedConditions = [...base, eq(mrpWorkOrdersTable.status, "completed")] as Array<
    ReturnType<typeof eq> | ReturnType<typeof gte> | ReturnType<typeof lte> | ReturnType<typeof or>
  >;
  completedConditions.push(gte(mrpWorkOrdersTable.completedAt, from), lte(mrpWorkOrdersTable.completedAt, to));
  const completedRows = await db
    .select({
      actualQuantity: mrpWorkOrdersTable.actualQuantity,
      scheduledStart: mrpWorkOrdersTable.scheduledStart,
      scheduledEnd: mrpWorkOrdersTable.scheduledEnd,
      actualStart: mrpWorkOrdersTable.actualStart,
      actualEnd: mrpWorkOrdersTable.actualEnd,
      completedAt: mrpWorkOrdersTable.completedAt,
    })
    .from(mrpWorkOrdersTable)
    .where(and(...completedConditions));

  const completedOrders = completedRows.length;
  let onTime = 0;
  let leadTimeSum = 0;
  let leadTimeCount = 0;
  let producedQty = 0;
  for (const row of completedRows) {
    producedQty += row.actualQuantity ?? 0;
    if (row.completedAt && row.scheduledEnd && row.completedAt.getTime() <= row.scheduledEnd.getTime()) {
      onTime++;
    }
    if (row.actualEnd) {
      const start = row.actualStart ?? row.scheduledStart;
      if (start) {
        const leadDays = (row.actualEnd.getTime() - start.getTime()) / 86400000;
        leadTimeSum += leadDays;
        leadTimeCount++;
      }
    }
  }

  const windowDays = Math.max(1, Math.round((to.getTime() - from.getTime()) / 86400000) + 1);

  return {
    from: from.toISOString(),
    to: to.toISOString(),
    windowDays,
    totalOrders: Number(totalRow?.value ?? 0),
    completedOrders,
    inProgressOrders: Number(inProgressRow?.value ?? 0),
    onTimeCompletionRate: completedOrders > 0 ? Math.round((onTime / completedOrders) * 1000) / 10 : null,
    avgLeadTimeDays: leadTimeCount > 0 ? Math.round((leadTimeSum / leadTimeCount) * 100) / 100 : null,
    throughput: producedQty > 0 ? Math.round((producedQty / windowDays) * 100) / 100 : null,
  };
}

/**
 * Scrap analytics over completed work orders: material scrap from
 * mrp_wo_material_consumption.scrap_qty plus failed/rework output from
 * mrp_wo_outputs; good output = passed outputs (fallback: WO actual qty when no
 * outputs exist). Reasons come from output quality_status + material scrap.
 */
export async function computeScrapAnalytics(
  tenantId: string,
  from: Date,
  to: Date,
  branchId?: string,
): Promise<ScrapAnalyticsResult> {
  const conditions: Array<ReturnType<typeof eq> | ReturnType<typeof gte> | ReturnType<typeof lte> | ReturnType<typeof or>> = [
    eq(mrpWorkOrdersTable.tenantId, tenantId),
    eq(mrpWorkOrdersTable.status, "completed"),
    gte(mrpWorkOrdersTable.completedAt, from),
    lte(mrpWorkOrdersTable.completedAt, to),
  ];
  const branch = branchScope(branchId, mrpWorkOrdersTable.branchId);
  if (branch) conditions.push(branch);

  const woRows = await db
    .select()
    .from(mrpWorkOrdersTable)
    .where(and(...conditions));

  const empty: ScrapAnalyticsResult = { scrapRate: null, scrappedQuantity: null, goodQuantity: null, byReason: [] };
  if (woRows.length === 0) return empty;

  const data = await loadCostData(woRows, tenantId);

  let materialScrap = 0;
  let materialScrapPresent = false;
  for (const wo of woRows) {
    const consumption = data.consumptionByWo.get(wo.id) ?? [];
    for (const row of consumption) {
      const scrap = toNumber(row.scrap_qty);
      if (scrap != null) {
        materialScrap += scrap;
        materialScrapPresent = true;
      }
    }
  }

  let failedOutput = 0;
  let reworkOutput = 0;
  let passedOutput = 0;
  let anyOutput = false;
  for (const wo of woRows) {
    const outputs = data.outputsByWo.get(wo.id) ?? [];
    for (const row of outputs) {
      const qty = toNumber(row.quantity);
      if (qty == null) continue;
      anyOutput = true;
      if (row.quality_status === "failed") failedOutput += qty;
      else if (row.quality_status === "rework") reworkOutput += qty;
      else if (row.quality_status === "passed") passedOutput += qty;
    }
  }

  const byReason: Array<{ reason: string; quantity: number }> = [];
  if (materialScrapPresent && materialScrap > 0) byReason.push({ reason: "material_scrap", quantity: round2(materialScrap) });
  if (failedOutput > 0) byReason.push({ reason: "failed_output", quantity: round2(failedOutput) });
  if (reworkOutput > 0) byReason.push({ reason: "rework_output", quantity: round2(reworkOutput) });

  const scrappedQuantity = materialScrap + failedOutput + reworkOutput;
  let goodQuantity: number | null;
  if (anyOutput) {
    goodQuantity = passedOutput;
  } else {
    let produced = 0;
    for (const wo of woRows) produced += wo.actualQuantity ?? 0;
    goodQuantity = produced;
  }
  const scrapAndGood = (goodQuantity ?? 0) + scrappedQuantity;

  return {
    scrapRate: scrapAndGood > 0 ? Math.round((scrappedQuantity / scrapAndGood) * 1000) / 10 : null,
    scrappedQuantity: round2(scrappedQuantity),
    goodQuantity: goodQuantity != null ? round2(goodQuantity) : null,
    byReason,
  };
}

// ─── Router ───────────────────────────────────────────────────────────────────

export const costingRouter = Router();

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const workOrderIdSchema = z.object({ id: z.string().uuid() });
const windowSchema = z.object({
  from: z.string().regex(ISO_DATE_RE).optional(),
  to: z.string().regex(ISO_DATE_RE).optional(),
});

const MONTH_MS = 1000 * 60 * 60 * 24 * 30;

function parseIsoDate(raw: string): Date | null {
  const m = ISO_DATE_RE.exec(raw);
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  if (Number.isNaN(d.getTime())) return null;
  d.setHours(0, 0, 0, 0);
  return d;
}

/**
 * Resolve an optional from/to window. Defaults to the trailing 6 months.
 * Returns [from, to] both as start-of-day local dates (from ≤ to).
 */
function resolveWindow(fromRaw: string | undefined, toRaw: string | undefined): { from: Date; to: Date } | null {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const from = fromRaw ? parseIsoDate(fromRaw) : new Date(today.getTime() - 6 * MONTH_MS);
  const to = toRaw ? parseIsoDate(toRaw) : today;
  if (!from || !to) return null;
  from.setHours(0, 0, 0, 0);
  to.setHours(0, 0, 0, 0);
  if (to.getTime() < from.getTime()) return null;
  return { from, to };
}

const tenantOr400 = (req: Request, res: Response): string | null => {
  const tenantId = req.headers["x-tenant-id"] as string | undefined;
  if (!tenantId) {
    errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
    return null;
  }
  return tenantId;
};

costingRouter.get("/work-orders/:id", async (req: Request, res: Response) => {
  const tenantId = tenantOr400(req, res);
  if (!tenantId) return;
  const parsed = workOrderIdSchema.safeParse(req.params);
  if (!parsed.success) {
    return errorResponse(res, 400, "VALIDATION_ERROR", "work order id must be a UUID");
  }
  const branchId = req.headers["x-branch-id"] as string | undefined;
  try {
    const cost = await computeWorkOrderCostBreakdown(tenantId, parsed.data.id, branchId);
    if (!cost) return errorResponse(res, 404, "NOT_FOUND", "Work order not found");
    return res.json(cost);
  } catch (err) {
    console.error("[mrp] GET /costing/work-orders/:id error:", err);
    return errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

costingRouter.get("/analytics", async (req: Request, res: Response) => {
  const tenantId = tenantOr400(req, res);
  if (!tenantId) return;
  const parsed = windowSchema.safeParse(req.query);
  if (!parsed.success) {
    return errorResponse(res, 400, "VALIDATION_ERROR", "from and to must be ISO dates (YYYY-MM-DD)");
  }
  const branchId = req.headers["x-branch-id"] as string | undefined;
  const { from, to } = parsed.data;
  const fromDate = from ? parseIsoDate(from) : null;
  const toDate = to ? parseIsoDate(to) : null;
  if ((from && !fromDate) || (to && !toDate)) {
    return errorResponse(res, 400, "VALIDATION_ERROR", "from and to must be ISO dates (YYYY-MM-DD)");
  }
  if (fromDate && toDate && toDate.getTime() < fromDate.getTime()) {
    return errorResponse(res, 400, "VALIDATION_ERROR", "to must be on or after from");
  }
  try {
    const result = await computeCostingAnalytics(tenantId, fromDate, toDate, branchId);
    return res.json(result);
  } catch (err) {
    console.error("[mrp] GET /costing/analytics error:", err);
    return errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

costingRouter.get("/variance", async (req: Request, res: Response) => {
  const tenantId = tenantOr400(req, res);
  if (!tenantId) return;
  const parsed = windowSchema.safeParse(req.query);
  if (!parsed.success) {
    return errorResponse(res, 400, "VALIDATION_ERROR", "from and to must be ISO dates (YYYY-MM-DD)");
  }
  const branchId = req.headers["x-branch-id"] as string | undefined;
  const { from, to } = parsed.data;
  const fromDate = from ? parseIsoDate(from) : null;
  const toDate = to ? parseIsoDate(to) : null;
  if ((from && !fromDate) || (to && !toDate)) {
    return errorResponse(res, 400, "VALIDATION_ERROR", "from and to must be ISO dates (YYYY-MM-DD)");
  }
  if (fromDate && toDate && toDate.getTime() < fromDate.getTime()) {
    return errorResponse(res, 400, "VALIDATION_ERROR", "to must be on or after from");
  }
  try {
    const result = await computeCostVariance(tenantId, fromDate, toDate, branchId);
    return res.json(result);
  } catch (err) {
    console.error("[mrp] GET /costing/variance error:", err);
    return errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

costingRouter.get("/cost-trend", async (req: Request, res: Response) => {
  const tenantId = tenantOr400(req, res);
  if (!tenantId) return;
  const parsed = windowSchema.safeParse(req.query);
  if (!parsed.success) {
    return errorResponse(res, 400, "VALIDATION_ERROR", "from and to must be ISO dates (YYYY-MM-DD)");
  }
  const branchId = req.headers["x-branch-id"] as string | undefined;
  const window = resolveWindow(parsed.data.from, parsed.data.to);
  if (!window) {
    return errorResponse(res, 400, "VALIDATION_ERROR", "from and to must be ISO dates (YYYY-MM-DD), with to on or after from");
  }
  try {
    const points = await computeCostTrend(tenantId, window.from, window.to, branchId);
    return res.json(points);
  } catch (err) {
    console.error("[mrp] GET /analytics/cost-trend error:", err);
    return errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

costingRouter.get("/production", async (req: Request, res: Response) => {
  const tenantId = tenantOr400(req, res);
  if (!tenantId) return;
  const parsed = windowSchema.safeParse(req.query);
  if (!parsed.success) {
    return errorResponse(res, 400, "VALIDATION_ERROR", "from and to must be ISO dates (YYYY-MM-DD)");
  }
  const branchId = req.headers["x-branch-id"] as string | undefined;
  const window = resolveWindow(parsed.data.from, parsed.data.to);
  if (!window) {
    return errorResponse(res, 400, "VALIDATION_ERROR", "from and to must be ISO dates (YYYY-MM-DD), with to on or after from");
  }
  try {
    const result = await computeProductionAnalytics(tenantId, window.from, window.to, branchId);
    return res.json(result);
  } catch (err) {
    console.error("[mrp] GET /analytics/production error:", err);
    return errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

costingRouter.get("/scrap", async (req: Request, res: Response) => {
  const tenantId = tenantOr400(req, res);
  if (!tenantId) return;
  const parsed = windowSchema.safeParse(req.query);
  if (!parsed.success) {
    return errorResponse(res, 400, "VALIDATION_ERROR", "from and to must be ISO dates (YYYY-MM-DD)");
  }
  const branchId = req.headers["x-branch-id"] as string | undefined;
  const window = resolveWindow(parsed.data.from, parsed.data.to);
  if (!window) {
    return errorResponse(res, 400, "VALIDATION_ERROR", "from and to must be ISO dates (YYYY-MM-DD), with to on or after from");
  }
  try {
    const result = await computeScrapAnalytics(tenantId, window.from, window.to, branchId);
    return res.json(result);
  } catch (err) {
    console.error("[mrp] GET /analytics/scrap error:", err);
    return errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});
