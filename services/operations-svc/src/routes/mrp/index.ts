import { Router, Request, Response } from 'express';
import { pool } from '../../db.js';
const router = Router();

import { workCentersRouter, routingsRouter } from '../../vendored/mrp-service/routes/workCenters.js';
import { workOrdersRouter } from '../../vendored/mrp-service/routes/work-orders.js';
import { qualityInspectionsRouter, defectsRouter } from '../../vendored/mrp-service/routes/quality-inspections.js';
import { ncrRouter, capaRouter, inspectionPlansRouter } from '../../vendored/mrp-service/routes/ncr-capa.js';
import { mrpRunsRouter } from '../../vendored/mrp-service/routes/mrpRuns.js';
import { dlqRouter as mrpDlqRouter } from '../../vendored/mrp-service/routes/dlq.js';
import { capacityCalendarsRouter } from '../../vendored/mrp-service/routes/capacityCalendars.js';
import { capacityRouter } from '../../vendored/mrp-service/routes/capacity.js';
import { bomsRouter } from '../../vendored/mrp-service/routes/boms.js';
import { costingRouter } from '../../vendored/mrp-service/costing.js';
import {
  computeMaterialShortages,
  computeSupplyChainAlerts,
  computeEfficiency,
  computeWip,
  computeOnTimeDelivery,
  computeInventoryTurns,
  computeCapacityUtilization,
  computeProductionSchedule,
  computeDemandForecast,
  computeQualityMetrics,
  computeDefectsPareto,
} from '../../vendored/mrp-service/stats.js';
import { hasModuleAccess, requirePermission } from '@Opseron/shared/middleware/requirePermission.js';
import { errorResponse } from '@Opseron/shared/errorResponse.js';
import { and, asc, eq, inArray, isNull, or } from 'drizzle-orm';
import { db } from '../../vendored/mrp-service/db.js';
import {
  mrpCapacityCalendarsTable,
  mrpCapacityExceptionsTable,
  mrpRoutingOperationsTable,
  mrpWorkCentersTable,
  mrpWorkOrderOperationsTable,
  mrpWorkOrdersTable,
} from '../../vendored/mrp-service/schema/index.js';

const tid = (req: Request) => req.headers['x-tenant-id'] as string;

// P1: the write guard in the vendored mrp-service/app.ts is dead code —
// the consolidated server mounts this router directly. Lift it here so
// state-changing MRP routes keep requiring write/delete permission.
const mrpWriteGuard = requirePermission('mrp_work_orders', 'write');
router.use((req, res, next) => {
  if (req.path.startsWith('/internal')) return next();
  if (req.method === 'OPTIONS' || req.method === 'GET' || req.method === 'HEAD') return next();
  if (req.method === 'POST' || req.method === 'PATCH') {
    return mrpWriteGuard(req, res, next);
  }
  if (req.method === 'DELETE') {
    return requirePermission('mrp_work_orders', 'delete')(req, res, next);
  }
  next();
});

router.get('/search', async (req: Request, res: Response) => {
  try {
    if (req.headers['x-user-role'] !== 'admin' && hasModuleAccess(req.headers['x-module-roles'] as string | undefined, 'mrp') === false) { res.json([]); return; }
    const q = String(req.query['q'] ?? '').trim();
    const limit = Math.min(parseInt(String(req.query['limit'] ?? '5'), 10), 20);
    if (!q) { res.json([]); return; }
    const pattern = `%${q}%`;
    const woResult = await pool.query(
      `SELECT id, work_center AS name, status FROM mrp_work_orders
       WHERE tenant_id = $1 AND (work_center ILIKE $2 OR status ILIKE $2 OR id::text ILIKE $2)
       ORDER BY created_at DESC LIMIT $3`,
      [tid(req), pattern, limit],
    );
    const items = (woResult.rows as Array<{ id: string; name: string; status: string }>).map(r => ({
      id: r.id, type: 'work_order', title: r.name, subtitle: r.status, status: r.status, url: `/mrp/work-orders/${r.id}`,
    }));
    res.json(items);
  } catch { res.json([]); }
});

router.get('/stats/efficiency', async (req: Request, res: Response) => {
  const tenantId = tid(req);
  if (!tenantId) return errorResponse(res, 400, 'BAD_REQUEST', 'Missing x-tenant-id header');
  const branchId = req.headers['x-branch-id'] as string | undefined;
  try {
    const stat = await computeEfficiency(tenantId, branchId);
    res.json({ ...stat, label: 'Production Efficiency', value: `${stat.rate}%` });
  } catch (err) {
    console.error('[mrp] GET /stats/efficiency error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.get('/stats/wip', async (req: Request, res: Response) => {
  const tenantId = tid(req);
  if (!tenantId) return errorResponse(res, 400, 'BAD_REQUEST', 'Missing x-tenant-id header');
  const branchId = req.headers['x-branch-id'] as string | undefined;
  try {
    const stat = await computeWip(tenantId, branchId);
    res.json({ ...stat, label: 'Work in Progress', value: String(stat.units) });
  } catch (err) {
    console.error('[mrp] GET /stats/wip error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.get('/stats/on-time-delivery', async (req: Request, res: Response) => {
  const tenantId = tid(req);
  if (!tenantId) return errorResponse(res, 400, 'BAD_REQUEST', 'Missing x-tenant-id header');
  const branchId = req.headers['x-branch-id'] as string | undefined;
  try {
    const stat = await computeOnTimeDelivery(tenantId, branchId);
    res.json({ ...stat, label: 'On-Time Delivery', value: `${stat.rate}%` });
  } catch (err) {
    console.error('[mrp] GET /stats/on-time-delivery error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.get('/stats/materials/shortages', async (req: Request, res: Response) => {
  const tenantId = tid(req);
  if (!tenantId) return errorResponse(res, 400, 'BAD_REQUEST', 'Missing x-tenant-id header');
  const branchId = req.headers['x-branch-id'] as string | undefined;
  try {
    const shortages = await computeMaterialShortages(tenantId, branchId);
    const raw = req.query['limit'];
    const limit = typeof raw === 'string' && raw !== '' ? parseInt(raw, 10) : NaN;
    const items = Number.isFinite(limit) && limit > 0 ? shortages.slice(0, limit) : shortages;
    res.json({ items, count: items.length });
  } catch (err) {
    console.error('[mrp] GET /stats/materials/shortages error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.get('/stats/alerts/supply-chain', async (req: Request, res: Response) => {
  const tenantId = tid(req);
  if (!tenantId) return errorResponse(res, 400, 'BAD_REQUEST', 'Missing x-tenant-id header');
  const branchId = req.headers['x-branch-id'] as string | undefined;
  try {
    const alerts = await computeSupplyChainAlerts(tenantId, branchId);
    const raw = req.query['limit'];
    const limit = typeof raw === 'string' && raw !== '' ? parseInt(raw, 10) : NaN;
    const items = Number.isFinite(limit) && limit > 0 ? alerts.slice(0, limit) : alerts;
    res.json({ alerts: items, count: items.length });
  } catch (err) {
    console.error('[mrp] GET /stats/alerts/supply-chain error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.get('/stats/inventory-turns', async (req: Request, res: Response) => {
  const tenantId = tid(req);
  if (!tenantId) return errorResponse(res, 400, 'BAD_REQUEST', 'Missing x-tenant-id header');
  const branchId = req.headers['x-branch-id'] as string | undefined;
  try {
    const stat = await computeInventoryTurns(tenantId, branchId);
    res.json({ ...stat, label: 'Inventory Turns', value: `${stat.turns}x` });
  } catch (err) {
    console.error('[mrp] GET /stats/inventory-turns error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.get('/stats/capacity/utilization', async (req: Request, res: Response) => {
  const tenantId = tid(req);
  if (!tenantId) return errorResponse(res, 400, 'BAD_REQUEST', 'Missing x-tenant-id header');
  const branchId = req.headers['x-branch-id'] as string | undefined;
  try {
    const stat = await computeCapacityUtilization(tenantId, branchId);
    res.json({ ...stat, label: 'Capacity Utilization', value: `${stat.rate}%` });
  } catch (err) {
    console.error('[mrp] GET /stats/capacity/utilization error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.get('/stats/production-schedule', async (req: Request, res: Response) => {
  const tenantId = tid(req);
  if (!tenantId) return errorResponse(res, 400, 'BAD_REQUEST', 'Missing x-tenant-id header');
  const branchId = req.headers['x-branch-id'] as string | undefined;
  try {
    const stat = await computeProductionSchedule(tenantId, branchId);
    res.json(stat);
  } catch (err) {
    console.error('[mrp] GET /stats/production-schedule error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.get('/stats/demand-forecast', async (req: Request, res: Response) => {
  const tenantId = tid(req);
  if (!tenantId) return errorResponse(res, 400, 'BAD_REQUEST', 'Missing x-tenant-id header');
  const branchId = req.headers['x-branch-id'] as string | undefined;
  try {
    const stat = await computeDemandForecast(tenantId, branchId);
    res.json(stat);
  } catch (err) {
    console.error('[mrp] GET /stats/demand-forecast error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

/** Parse the ?from&to window (defaults: last 30 days). `to` is exclusive. */
function qualityWindow(req: Request): { from: Date; to: Date } | null {
  const to = req.query['to'] ? new Date(String(req.query['to'])) : new Date();
  const fromRaw = req.query['from'];
  const from = fromRaw ? new Date(String(fromRaw)) : new Date(to.getTime() - 30 * 86_400_000);
  if (Number.isNaN(to.getTime()) || Number.isNaN(from.getTime())) return null;
  if (to.getTime() <= from.getTime()) return null;
  return { from, to };
}

router.get('/quality-metrics', async (req: Request, res: Response) => {
  const tenantId = tid(req);
  if (!tenantId) return errorResponse(res, 400, 'BAD_REQUEST', 'Missing x-tenant-id header');
  const window = qualityWindow(req);
  if (!window) return errorResponse(res, 400, 'VALIDATION_ERROR', 'from and to must be valid dates and to must be after from');
  try {
    const stat = await computeQualityMetrics(tenantId, window.from, window.to);
    res.json(stat);
  } catch (err) {
    console.error('[mrp] GET /quality-metrics error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.get('/defects-pareto', async (req: Request, res: Response) => {
  const tenantId = tid(req);
  if (!tenantId) return errorResponse(res, 400, 'BAD_REQUEST', 'Missing x-tenant-id header');
  const window = qualityWindow(req);
  if (!window) return errorResponse(res, 400, 'VALIDATION_ERROR', 'from and to must be valid dates and to must be after from');
  const raw = req.query['limit'];
  const parsedLimit = typeof raw === 'string' && raw !== '' ? parseInt(raw, 10) : NaN;
  const limit = Number.isFinite(parsedLimit) ? Math.min(50, Math.max(1, parsedLimit)) : 10;
  try {
    const stat = await computeDefectsPareto(tenantId, window.from, window.to, limit);
    res.json(stat);
  } catch (err) {
    console.error('[mrp] GET /defects-pareto error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY_NAMES = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;
// Statuses that represent scheduled/in-flight production load on a work center.
const ACTIVE_WORK_ORDER_STATUSES = ["planned", "released", "in_progress"] as const;

function parseIsoDate(raw: string): Date | null {
  const m = ISO_DATE_RE.exec(raw);
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  if (Number.isNaN(d.getTime())) return null;
  d.setHours(0, 0, 0, 0);
  return d;
}

// Local-time YYYY-MM-DD (the MRP frontend keys weeks via date-fns `format(w, "yyyy-MM-dd")`,
// which is local — using toISOString() here would shift days in negative-offset zones).
function dateOnly(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function mondayOf(d: Date): Date {
  const monday = new Date(d);
  monday.setHours(0, 0, 0, 0);
  const dow = monday.getDay();
  monday.setDate(monday.getDate() + (dow === 0 ? -6 : 1 - dow));
  return monday;
}

function addDays(d: Date, n: number): Date {
  const out = new Date(d);
  out.setDate(out.getDate() + n);
  return out;
}

// Same branch-scoping pattern the consolidated service uses elsewhere:
// filter `branch_id = X OR branch_id IS NULL` (NULL rows are tenant-global).
// The vendored MRP routes are tenant-only; this endpoint adds the branch layer.
function workCenterBranchCond(req: Request): ReturnType<typeof or> {
  const branchId = req.headers["x-branch-id"] as string | undefined;
  return branchId ? or(eq(mrpWorkCentersTable.branchId, branchId), isNull(mrpWorkCentersTable.branchId)) : undefined;
}

function workOrderBranchCond(req: Request): ReturnType<typeof or> {
  const branchId = req.headers["x-branch-id"] as string | undefined;
  return branchId ? or(eq(mrpWorkOrdersTable.branchId, branchId), isNull(mrpWorkOrdersTable.branchId)) : undefined;
}

/**
 * GET /capacity-planning — SAP PP-style capacity leveling board.
 *
 * Returns one row per work center per Monday-aligned week in [from, to], with
 * scheduled (demand) hours vs available hours and a utilization percentage.
 * Demand = routing-operation setup + cycle (+ queue + move) minutes converted to
 * hours, aggregated from in-progress/scheduled work-order operations. Available
 * hours come from the work center's capacity calendar (work days × shift span),
 * falling back to a 5-day × 8h week when no calendar is configured.
 *
 * The response is a flat per-week array — the exact shape the MRP CapacityPlanning
 * page consumes (it keys rows by `weekStart`).
 */
router.get("/capacity-planning", async (req: Request, res: Response) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const fromRaw = (req.query["from"] as string | undefined) ?? dateOnly(today);
    const toRaw = (req.query["to"] as string | undefined) ?? dateOnly(addDays(today, 7));
    const from = parseIsoDate(fromRaw);
    const to = parseIsoDate(toRaw);
    if (!from || !to) {
      return errorResponse(res, 400, "VALIDATION_ERROR", "from and to must be ISO dates (YYYY-MM-DD)");
    }
    if (to.getTime() < from.getTime()) {
      return errorResponse(res, 400, "VALIDATION_ERROR", "to must be on or after from");
    }
    const fromStr = dateOnly(from);
    const toStr = dateOnly(to);
    const workCenterId = req.query["workCenterId"] as string | undefined;

    // Work centers — tenant + branch scoped, optional workCenterId filter.
    const wcConditions: Array<ReturnType<typeof eq> | ReturnType<typeof or>> = [eq(mrpWorkCentersTable.tenantId, tenantId)];
    if (workCenterId) wcConditions.push(eq(mrpWorkCentersTable.id, workCenterId));
    const wcBranch = workCenterBranchCond(req);
    if (wcBranch) wcConditions.push(wcBranch);
    const workCenters = await db
      .select()
      .from(mrpWorkCentersTable)
      .where(and(...wcConditions))
      .orderBy(asc(mrpWorkCentersTable.name));

    if (workCenters.length === 0) return res.json([]);

    // Calendars + exceptions drive working-day availability.
    const [calendars, exceptions] = await Promise.all([
      db.select().from(mrpCapacityCalendarsTable).where(eq(mrpCapacityCalendarsTable.tenantId, tenantId)),
      db.select().from(mrpCapacityExceptionsTable).where(eq(mrpCapacityExceptionsTable.tenantId, tenantId)),
    ]);
    const calendarById = new Map(calendars.map(c => [c.id, c]));
    const defaultCalendar = calendars.find(c => c.isDefault) ?? calendars[0];
    const exceptionDatesByCalendar = new Map<string, Set<string>>();
    for (const ex of exceptions) {
      const set = exceptionDatesByCalendar.get(ex.calendarId) ?? new Set<string>();
      set.add(ex.exceptionDate);
      exceptionDatesByCalendar.set(ex.calendarId, set);
    }

    // Work orders carrying load + their operations (branch-scoped via the work order).
    const woConditions: Array<ReturnType<typeof eq> | ReturnType<typeof inArray> | ReturnType<typeof or>> = [
      eq(mrpWorkOrdersTable.tenantId, tenantId),
      inArray(mrpWorkOrdersTable.status, [...ACTIVE_WORK_ORDER_STATUSES]),
    ];
    const woBranch = workOrderBranchCond(req);
    if (woBranch) woConditions.push(woBranch);
    const workOrders = await db
      .select()
      .from(mrpWorkOrdersTable)
      .where(and(...woConditions));
    const woById = new Map(workOrders.map(wo => [wo.id, wo]));
    const woIds = [...woById.keys()];

    const operations = woIds.length > 0
      ? await db
          .select()
          .from(mrpWorkOrderOperationsTable)
          .where(and(
            eq(mrpWorkOrderOperationsTable.tenantId, tenantId),
            inArray(mrpWorkOrderOperationsTable.workOrderId, woIds),
          ))
      : [];

    // Routing operations supply queue + move buffer times beyond setup + cycle.
    const routingOpIds = [...new Set(
      operations
        .map(op => op.routingOperationId)
        .filter((id): id is string => id != null),
    )];
    const routingOps = routingOpIds.length > 0
      ? await db
          .select()
          .from(mrpRoutingOperationsTable)
          .where(inArray(mrpRoutingOperationsTable.id, routingOpIds))
      : [];
    const routingOpById = new Map(routingOps.map(ro => [ro.id, ro]));

    // Monday-aligned week buckets covering [from, to].
    const weekKeys: string[] = [];
    for (let m = mondayOf(from); m.getTime() <= to.getTime(); m = addDays(m, 7)) {
      weekKeys.push(dateOnly(m));
    }

    const weekAggs = new Map<string, { scheduled: number; available: number }>();
    for (const wk of weekKeys) weekAggs.set(wk, { scheduled: 0, available: 0 });

    const rows: Array<{
      workCenterId: string;
      workCenterName: string;
      weekStart: string;
      scheduledHours: number;
      availableHours: number;
      utilizationPct: number;
    }> = [];

    for (const wc of workCenters) {
      // Reset per work center so weekly buckets never leak between centers.
      for (const agg of weekAggs.values()) { agg.scheduled = 0; agg.available = 0; }

      const calendar = wc.calendarId ? (calendarById.get(wc.calendarId) ?? defaultCalendar) : defaultCalendar;
      const exceptionsForWc = wc.calendarId
        ? (exceptionDatesByCalendar.get(wc.calendarId) ?? new Set<string>())
        : new Set<string>();

      function availableHoursOn(date: Date): number {
        const key = dateOnly(date);
        if (exceptionsForWc.has(key)) return 0;
        const dayName = DAY_NAMES[date.getDay()];
        if (!calendar) {
          if (dayName === "sat" || dayName === "sun") return 0;
          return 8;
        }
        if (!calendar.workDays.includes(dayName)) return 0;
        const [sh = 0, sm = 0] = calendar.standardStartTime.split(":").map(Number);
        const [eh = 0, em = 0] = calendar.standardEndTime.split(":").map(Number);
        return (eh * 60 + em - (sh * 60 + sm)) / 60;
      }

      // Demand: (setup + cycle + queue + move) minutes → hours, bucketed by the
      // operation's scheduled date (falling back to the work order's start).
      for (const op of operations) {
        if (op.workCenterId !== wc.id) continue;
        const wo = woById.get(op.workOrderId);
        const bucket = op.scheduledStart ?? wo?.scheduledStart ?? null;
        if (!bucket) continue;
        const bucketKey = dateOnly(bucket);
        if (bucketKey < fromStr || bucketKey > toStr) continue;
        const ro = op.routingOperationId ? routingOpById.get(op.routingOperationId) : undefined;
        const demandHours = (
          op.setupTimeMinutes +
          op.cycleTimeMinutes +
          (ro?.queueTimeMinutes ?? 0) +
          (ro?.moveTimeMinutes ?? 0)
        ) / 60;
        const agg = weekAggs.get(dateOnly(mondayOf(bucket)));
        if (agg) agg.scheduled += demandHours;
      }

      // Availability: working-day hours per day, clipped to the window.
      for (let day = new Date(from); day.getTime() <= to.getTime(); day.setDate(day.getDate() + 1)) {
        const agg = weekAggs.get(dateOnly(mondayOf(day)));
        if (agg) agg.available += availableHoursOn(day);
      }

      for (const wk of weekKeys) {
        const agg = weekAggs.get(wk);
        if (!agg) continue;
        const scheduledHours = Math.round(agg.scheduled * 100) / 100;
        const availableHours = Math.round(agg.available * 100) / 100;
        const utilizationPct = availableHours > 0 ? Math.round((scheduledHours / availableHours) * 1000) / 10 : 0;
        rows.push({
          workCenterId: wc.id,
          workCenterName: wc.name,
          weekStart: wk,
          scheduledHours,
          availableHours,
          utilizationPct,
        });
      }
    }

    return res.json(rows);
  } catch (err) {
    console.error("[mrp] GET /capacity-planning error:", err);
    return errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

router.use('/work-centers', workCentersRouter);
router.use('/work-orders', workOrdersRouter);
router.use('/quality-inspections', qualityInspectionsRouter);
router.use('/mrp-runs', mrpRunsRouter);
router.use('/dlq', mrpDlqRouter);
router.use('/capacity-calendars', capacityCalendarsRouter);
router.use('/capacity', capacityRouter);
router.use('/materials', capacityRouter);
router.use('/boms', bomsRouter);
router.use('/routings', routingsRouter);
router.use('/defects', defectsRouter);
router.use('/ncrs', ncrRouter);
router.use('/capa', capaRouter);
router.use('/inspection-plans', inspectionPlansRouter);
router.use('/costing', costingRouter);
router.use('/analytics', costingRouter);

export default router;