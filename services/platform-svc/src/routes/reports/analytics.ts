import { Router, Request, Response } from "express";
import { pool } from "../../db.js";
import { requirePermission } from "@Opseron/shared/middleware/requirePermission.js";
import { writeBiAudit, requestContext } from "./biAudit.js";

// ════════════════════════════════════════════════════════════════════════════
// Phase 3.5.4 — Analytics Engine (deterministic statistical analytics layer)
//
// Reads ONLY from bi_warehouse_snapshots (append-only aggregated snapshots
// materialized by the P3.5.6 Data Warehouse). Each snapshot's `data` jsonb
// column is an array of rows: [{ dimension, measure, ... }]. All aggregation
// happens in-process over the snapshot payloads; analytics NEVER touches
// production tables.
//
// Schema truth:
//   - bi_datasets              lib/db/src/schema/bi.ts:166 + init.sql:4982
//   - bi_warehouse_snapshots   lib/db/src/schema/bi.ts:182 + init.sql:4998
//
// Security invariants:
//   - Parameterized SQL only (pool.query(sql, params)). No user identifier is
//     ever interpolated — column names are used only as jsonb object keys.
//   - Every route is tenant-scoped (tenant_id = $1).
//   - Every GET gates on requirePermission("reports", "read"); the only writes
//     are bi_audit_log entries fired via writeBiAudit (non-blocking).
//   - dataset is resolved against bi_datasets first → 404 DATASET_NOT_FOUND.
//   - All numeric params are parseInt/parseFloat validated with bounds → 400.
//
// Mounted by the CTO — this file does NOT register itself in the app.
// ════════════════════════════════════════════════════════════════════════════

const GRANULARITIES = ["day", "week", "month", "quarter", "year"];
const MONTH_GRANULARITY = "month";
const EPSILON = 1e-9;
const FORECAST_MIN = 1;
const FORECAST_MAX = 24;

// ── Types ───────────────────────────────────────────────────────────────────

type SnapshotRow = Record<string, unknown>;

interface SchemaField {
  name: string;
  type: string;
}

interface DatasetRow {
  id: string;
  code: string;
  name: string;
  module: string;
  schema_def: unknown;
  source_object: string | null;
  is_active: boolean;
}

interface SnapshotMeta {
  periodStart: Date;
  rows: SnapshotRow[];
}

interface LinearFit {
  slope: number;
  intercept: number;
  rSquared: number;
}

// ── Query param helpers ─────────────────────────────────────────────────────

function strParam(req: Request, key: string): string | undefined {
  const v = req.query[key];
  if (typeof v === "string") return v;
  if (Array.isArray(v)) {
    const s = v[0];
    return typeof s === "string" ? s : undefined;
  }
  return undefined;
}

function pad(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

function roundTo(value: number, dp = 6): number {
  const f = 10 ** dp;
  const result = Math.round(value * f) / f;
  return Object.is(result, -0) ? 0 : result;
}

function num(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function parseDate(value: unknown, fallback: Date): Date {
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value;
  if (typeof value === "string" || typeof value === "number") {
    const d = new Date(value);
    if (!Number.isNaN(d.getTime())) return d;
  }
  return fallback;
}

function bucketKey(date: Date, granularity: string): string {
  const y = date.getFullYear();
  const m = date.getMonth();
  switch (granularity) {
    case "day":
      return `${y}-${pad(m + 1)}-${pad(date.getDate())}`;
    case "week": {
      const day = date.getDay();
      const diff = date.getDate() - day + (day === 0 ? -6 : 1);
      const monday = new Date(y, m, diff);
      return `${monday.getFullYear()}-${pad(monday.getMonth() + 1)}-${pad(monday.getDate())}`;
    }
    case "quarter": {
      const q = Math.floor(m / 3) + 1;
      return `${y}-Q${q}`;
    }
    case "year":
      return String(y);
    case "month":
    default:
      return `${y}-${pad(m + 1)}`;
  }
}

function monthLabelAfter(label: string, delta: number): string {
  const [ly, lm] = label.split("-").map((s) => parseInt(s, 10));
  if (Number.isNaN(ly) || Number.isNaN(lm)) return label;
  const total = ly * 12 + (lm - 1) + delta;
  return `${Math.floor(total / 12)}-${pad((total % 12) + 1)}`;
}

function monthsBetween(a: Date, b: Date): number {
  return (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth());
}

function sumMeasure(rows: SnapshotRow[], measure: string): number {
  let total = 0;
  for (const row of rows) total += num(row[measure]);
  return total;
}

function flattenRows(snapshots: SnapshotMeta[]): SnapshotRow[] {
  const out: SnapshotRow[] = [];
  for (const s of snapshots) out.push(...s.rows);
  return out;
}

/** Least-squares linear regression over x = 0..n-1. */
function linearRegression(values: number[]): LinearFit {
  const n = values.length;
  if (n === 0) return { slope: 0, intercept: 0, rSquared: 0 };
  const xs = values.map((_, i) => i);
  const meanX = xs.reduce((a, b) => a + b, 0) / n;
  const meanY = values.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i++) {
    num += (xs[i]! - meanX) * (values[i]! - meanY);
    den += (xs[i]! - meanX) ** 2;
  }
  const slope = den === 0 ? 0 : num / den;
  const intercept = meanY - slope * meanX;
  let ssRes = 0;
  let ssTot = 0;
  for (let i = 0; i < n; i++) {
    const predicted = intercept + slope * xs[i]!;
    ssRes += (values[i]! - predicted) ** 2;
    ssTot += (values[i]! - meanY) ** 2;
  }
  const rSquared = ssTot === 0 ? 0 : 1 - ssRes / ssTot;
  return { slope, intercept, rSquared };
}

function schemaFields(schemaDef: unknown): SchemaField[] {
  if (!Array.isArray(schemaDef)) return [];
  return schemaDef.filter((f): f is SchemaField => !!f && typeof f === "object" && typeof (f as SchemaField).name === "string");
}

// ── Data access (snapshots only) ────────────────────────────────────────────

async function fetchDataset(tenantId: string, code: string): Promise<DatasetRow | null> {
  const res = await pool.query(
    `SELECT id, tenant_id, code, name, module, schema_def, source_object, is_active
       FROM bi_datasets WHERE tenant_id = $1 AND code = $2 LIMIT 1`,
    [tenantId, code],
  );
  return (res.rows[0] as DatasetRow | undefined) ?? null;
}

/** Load matching snapshots for a dataset (tenant-scoped, optional branch + date window). */
async function loadSnapshots(
  tenantId: string,
  datasetCode: string,
  opts: { from?: string; to?: string; branch?: string },
): Promise<SnapshotMeta[]> {
  const params: unknown[] = [tenantId, datasetCode];
  let where = "tenant_id = $1 AND dataset_code = $2";
  if (opts.branch) {
    params.push(opts.branch);
    where += ` AND (branch_id = $${params.length} OR branch_id IS NULL)`;
  }
  if (opts.from) {
    params.push(new Date(opts.from));
    where += ` AND period_end >= $${params.length}`;
  }
  if (opts.to) {
    params.push(new Date(opts.to));
    where += ` AND period_start <= $${params.length}`;
  }
  const result = await pool.query(
    `SELECT period_start, period_end, data
       FROM bi_warehouse_snapshots WHERE ${where} ORDER BY period_start ASC`,
    params,
  );
  return result.rows.map((snap: Record<string, unknown>) => {
    const periodEnd = parseDate(snap["period_end"], new Date());
    const periodStart = parseDate(snap["period_start"], periodEnd);
    const data = Array.isArray(snap["data"]) ? (snap["data"] as SnapshotRow[]) : [];
    return { periodStart, rows: data };
  });
}

/** 409 body used whenever no snapshots exist for the requested scope. */
function noSnapshotBody(): Record<string, string> {
  return {
    error: "NO_SNAPSHOT",
    message: "Run a refresh first",
    refreshEndpoint: "POST /api/reports/datasets/:id/refresh",
  };
}

function auditView(
  req: Request,
  datasetCode: string,
  route: string,
  metadata: Record<string, unknown>,
): void {
  void writeBiAudit({
    ...requestContext(req),
    action: "view",
    entityType: "dataset",
    entityName: datasetCode,
    metadata: { route, ...metadata },
  });
}

// ── Router ──────────────────────────────────────────────────────────────────

const router = Router();

// ════════════════════════════════════════════════════════════════════════════
// 1. Trend — bucketed time series with optional dimension breakdown
// ════════════════════════════════════════════════════════════════════════════

router.get(
  "/reports/analytics/trend",
  requirePermission("reports", "read"),
  async (req: Request, res: Response) => {
    try {
      const tenantId = requestContext(req).tenantId;
      if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id" });

      const datasetCode = strParam(req, "dataset");
      const measure = strParam(req, "measure");
      if (!datasetCode) return res.status(400).json({ error: "Missing required param 'dataset'" });
      if (!measure) return res.status(400).json({ error: "Missing required param 'measure'" });

      const granularity = (strParam(req, "granularity") ?? MONTH_GRANULARITY).toLowerCase();
      if (!GRANULARITIES.includes(granularity)) {
        return res.status(400).json({
          error: "INVALID_GRANULARITY",
          message: `granularity must be one of ${GRANULARITIES.join("|")}`,
        });
      }

      const dataset = await fetchDataset(tenantId, datasetCode);
      if (!dataset) return res.status(404).json({ error: "DATASET_NOT_FOUND" });

      const dimension = strParam(req, "dimension");
      const from = strParam(req, "from");
      const to = strParam(req, "to");
      const branch = strParam(req, "branch");
      if (from && Number.isNaN(new Date(from).getTime())) {
        return res.status(400).json({ error: `Invalid 'from' date '${from}'` });
      }
      if (to && Number.isNaN(new Date(to).getTime())) {
        return res.status(400).json({ error: `Invalid 'to' date '${to}'` });
      }
      if (from && to && new Date(from).getTime() > new Date(to).getTime()) {
        return res.status(400).json({ error: "'from' must be before 'to'" });
      }

      const snapshots = await loadSnapshots(tenantId, datasetCode, { from, to, branch });
      if (snapshots.length === 0) return res.status(409).json(noSnapshotBody());

      const groups = new Map<string, { period: string; dimValue?: string; value: number }>();
      for (const snap of snapshots) {
        const period = bucketKey(snap.periodStart, granularity);
        for (const row of snap.rows) {
          const dimValue = dimension ? String(row[dimension] ?? "N/A") : undefined;
          const key = dimension ? `${period}\u0000${dimValue}` : period;
          let entry = groups.get(key);
          if (!entry) {
            entry = { period, ...(dimension ? { dimValue } : {}), value: 0 };
            groups.set(key, entry);
          }
          entry.value += num(row[measure]);
        }
      }

      const points: Array<Record<string, unknown>> = Array.from(groups.values())
        .sort((a, b) => {
          if (a.period !== b.period) return a.period < b.period ? -1 : 1;
          const av = a.dimValue ?? "";
          const bv = b.dimValue ?? "";
          return av < bv ? -1 : av > bv ? 1 : 0;
        })
        .map((p) => {
          const pt: Record<string, unknown> = { period: p.period, value: roundTo(p.value) };
          if (dimension && p.dimValue !== undefined) pt[dimension] = p.dimValue;
          return pt;
        });
      const total = roundTo(points.reduce((acc, p) => acc + (num(p["value"]) || 0), 0));

      auditView(req, datasetCode, "trend", { measure, granularity, dimension, from, to, branch });

      return res.json({ dataset: datasetCode, measure, granularity, points, total });
    } catch (err) {
      console.error("[analytics] GET /reports/analytics/trend error:", err);
      return res.status(500).json({ error: "Internal server error" });
    }
  },
);

// ════════════════════════════════════════════════════════════════════════════
// 2. Comparison — current vs previous period (auto or explicit previous window)
// ════════════════════════════════════════════════════════════════════════════

router.get(
  "/reports/analytics/comparison",
  requirePermission("reports", "read"),
  async (req: Request, res: Response) => {
    try {
      const tenantId = requestContext(req).tenantId;
      if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id" });

      const datasetCode = strParam(req, "dataset");
      const measure = strParam(req, "measure");
      const from = strParam(req, "from");
      const to = strParam(req, "to");
      if (!datasetCode) return res.status(400).json({ error: "Missing required param 'dataset'" });
      if (!measure) return res.status(400).json({ error: "Missing required param 'measure'" });
      if (!from) return res.status(400).json({ error: "Missing required param 'from'" });
      if (!to) return res.status(400).json({ error: "Missing required param 'to'" });
      if (Number.isNaN(new Date(from).getTime())) {
        return res.status(400).json({ error: `Invalid 'from' date '${from}'` });
      }
      if (Number.isNaN(new Date(to).getTime())) {
        return res.status(400).json({ error: `Invalid 'to' date '${to}'` });
      }
      if (new Date(from).getTime() > new Date(to).getTime()) {
        return res.status(400).json({ error: "'from' must be before 'to'" });
      }

      const dataset = await fetchDataset(tenantId, datasetCode);
      if (!dataset) return res.status(404).json({ error: "DATASET_NOT_FOUND" });

      const dimension = strParam(req, "dimension");
      const branch = strParam(req, "branch");

      let previousFrom = strParam(req, "previousFrom");
      let previousTo = strParam(req, "previousTo");
      if (!previousFrom || !previousTo) {
        const toDate = new Date(to);
        const fromDate = new Date(from);
        const durationMs = Math.max(toDate.getTime() - fromDate.getTime(), 0);
        const prevToDate = new Date(toDate.getTime() - 86400000);
        const prevFromDate = new Date(prevToDate.getTime() - durationMs);
        previousFrom = prevFromDate.toISOString();
        previousTo = prevToDate.toISOString();
      }
      if (Number.isNaN(new Date(previousFrom).getTime())) {
        return res.status(400).json({ error: `Invalid 'previousFrom' date '${previousFrom}'` });
      }
      if (Number.isNaN(new Date(previousTo).getTime())) {
        return res.status(400).json({ error: `Invalid 'previousTo' date '${previousTo}'` });
      }

      const [currentSnaps, prevSnaps] = await Promise.all([
        loadSnapshots(tenantId, datasetCode, { from, to, branch }),
        loadSnapshots(tenantId, datasetCode, { from: previousFrom, to: previousTo, branch }),
      ]);
      if (currentSnaps.length === 0 && prevSnaps.length === 0) {
        return res.status(409).json(noSnapshotBody());
      }

      const currentRows = flattenRows(currentSnaps);
      const prevRows = flattenRows(prevSnaps);
      const currentTotal = sumMeasure(currentRows, measure);
      const prevTotal = sumMeasure(prevRows, measure);
      const delta = currentTotal - prevTotal;
      const deltaPct = prevTotal === 0 ? null : roundTo((delta / prevTotal) * 100);

      const byDimension: Array<Record<string, unknown>> = [];
      if (dimension) {
        const dims = new Map<string, { current: number; previous: number }>();
        for (const row of currentRows) {
          const key = String(row[dimension] ?? "N/A");
          const agg = dims.get(key) ?? { current: 0, previous: 0 };
          agg.current += num(row[measure]);
          dims.set(key, agg);
        }
        for (const row of prevRows) {
          const key = String(row[dimension] ?? "N/A");
          const agg = dims.get(key) ?? { current: 0, previous: 0 };
          agg.previous += num(row[measure]);
          dims.set(key, agg);
        }
        for (const [key, agg] of Array.from(dims.entries()).sort((a, b) => b[1].current - a[1].current)) {
          const d = agg.current - agg.previous;
          byDimension.push({
            dimension: key,
            current: roundTo(agg.current),
            previous: roundTo(agg.previous),
            delta: roundTo(d),
            deltaPct: agg.previous === 0 ? null : roundTo((d / agg.previous) * 100),
          });
        }
      }

      auditView(req, datasetCode, "comparison", {
        measure,
        dimension,
        from,
        to,
        previousFrom,
        previousTo,
        branch,
      });

      return res.json({
        dataset: datasetCode,
        measure,
        current: { from, to, total: roundTo(currentTotal) },
        previous: { from: previousFrom, to: previousTo, total: roundTo(prevTotal) },
        delta: roundTo(delta),
        deltaPct,
        byDimension,
      });
    } catch (err) {
      console.error("[analytics] GET /reports/analytics/comparison error:", err);
      return res.status(500).json({ error: "Internal server error" });
    }
  },
);

// ════════════════════════════════════════════════════════════════════════════
// 3. Forecast — deterministic linear regression (no ML libs)
// ════════════════════════════════════════════════════════════════════════════

router.get(
  "/reports/analytics/forecast",
  requirePermission("reports", "read"),
  async (req: Request, res: Response) => {
    try {
      const tenantId = requestContext(req).tenantId;
      if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id" });

      const datasetCode = strParam(req, "dataset");
      const measure = strParam(req, "measure");
      if (!datasetCode) return res.status(400).json({ error: "Missing required param 'dataset'" });
      if (!measure) return res.status(400).json({ error: "Missing required param 'measure'" });

      let periods = 6;
      const periodsRaw = strParam(req, "periods");
      if (periodsRaw !== undefined) {
        const n = parseInt(periodsRaw, 10);
        if (Number.isNaN(n)) {
          return res.status(400).json({ error: "Invalid 'periods' — must be an integer" });
        }
        if (n < FORECAST_MIN || n > FORECAST_MAX) {
          return res.status(400).json({ error: `'periods' must be between ${FORECAST_MIN} and ${FORECAST_MAX}` });
        }
        periods = n;
      }

      const from = strParam(req, "from");
      const to = strParam(req, "to");
      const branch = strParam(req, "branch");
      if (from && Number.isNaN(new Date(from).getTime())) {
        return res.status(400).json({ error: `Invalid 'from' date '${from}'` });
      }
      if (to && Number.isNaN(new Date(to).getTime())) {
        return res.status(400).json({ error: `Invalid 'to' date '${to}'` });
      }

      const dataset = await fetchDataset(tenantId, datasetCode);
      if (!dataset) return res.status(404).json({ error: "DATASET_NOT_FOUND" });

      const snapshots = await loadSnapshots(tenantId, datasetCode, { from, to, branch });
      if (snapshots.length === 0) return res.status(409).json(noSnapshotBody());

      const histMap = new Map<string, number>();
      for (const snap of snapshots) {
        const period = bucketKey(snap.periodStart, MONTH_GRANULARITY);
        const acc = histMap.get(period) ?? 0;
        histMap.set(period, acc + sumMeasure(snap.rows, measure));
      }
      const sorted = Array.from(histMap.entries()).sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
      const historical = sorted.map(([period, value]) => ({ period, value: roundTo(value) }));
      const values = sorted.map(([, value]) => value);

      const { slope, intercept, rSquared } = linearRegression(values);

      const forecast: Array<{ period: string; value: number }> = [];
      const last = historical.length > 0 ? historical[historical.length - 1] : null;
      if (last) {
        for (let i = 1; i <= periods; i++) {
          const x = values.length - 1 + i;
          forecast.push({
            period: monthLabelAfter(last.period, i),
            value: roundTo(intercept + slope * x),
          });
        }
      }

      auditView(req, datasetCode, "forecast", { measure, periods, from, to, branch });

      return res.json({
        dataset: datasetCode,
        measure,
        method: "linear-regression",
        historical,
        forecast,
        slope: roundTo(slope),
        intercept: roundTo(intercept),
        rSquared: roundTo(rSquared),
      });
    } catch (err) {
      console.error("[analytics] GET /reports/analytics/forecast error:", err);
      return res.status(500).json({ error: "Internal server error" });
    }
  },
);

// ════════════════════════════════════════════════════════════════════════════
// 4. Variance — actual vs target (overall + per dimension)
// ════════════════════════════════════════════════════════════════════════════

router.get(
  "/reports/analytics/variance",
  requirePermission("reports", "read"),
  async (req: Request, res: Response) => {
    try {
      const tenantId = requestContext(req).tenantId;
      if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id" });

      const datasetCode = strParam(req, "dataset");
      const measure = strParam(req, "measure");
      if (!datasetCode) return res.status(400).json({ error: "Missing required param 'dataset'" });
      if (!measure) return res.status(400).json({ error: "Missing required param 'measure'" });

      const targetRaw = strParam(req, "target");
      if (targetRaw === undefined) {
        return res.status(400).json({ error: "Missing required param 'target'" });
      }
      const target = Number(targetRaw);
      if (!Number.isFinite(target)) {
        return res.status(400).json({ error: "Invalid 'target' — must be a finite number" });
      }

      const from = strParam(req, "from");
      const to = strParam(req, "to");
      const dimension = strParam(req, "dimension");
      const branch = strParam(req, "branch");
      if (from && Number.isNaN(new Date(from).getTime())) {
        return res.status(400).json({ error: `Invalid 'from' date '${from}'` });
      }
      if (to && Number.isNaN(new Date(to).getTime())) {
        return res.status(400).json({ error: `Invalid 'to' date '${to}'` });
      }

      const dataset = await fetchDataset(tenantId, datasetCode);
      if (!dataset) return res.status(404).json({ error: "DATASET_NOT_FOUND" });

      const snapshots = await loadSnapshots(tenantId, datasetCode, { from, to, branch });
      if (snapshots.length === 0) return res.status(409).json(noSnapshotBody());

      const rows = flattenRows(snapshots);
      const actual = sumMeasure(rows, measure);
      const variance = actual - target;
      const variancePct = target === 0 ? null : roundTo((variance / target) * 100);
      const status = variance > EPSILON ? "above" : variance < -EPSILON ? "below" : "at";

      const byDimension: Array<Record<string, unknown>> = [];
      if (dimension) {
        const dims = new Map<string, number>();
        for (const row of rows) {
          const key = String(row[dimension] ?? "N/A");
          dims.set(key, (dims.get(key) ?? 0) + num(row[measure]));
        }
        for (const [key, value] of Array.from(dims.entries()).sort((a, b) => b[1] - a[1])) {
          const d = value - target;
          byDimension.push({
            dimension: key,
            actual: roundTo(value),
            target: roundTo(target),
            variance: roundTo(d),
            variancePct: target === 0 ? null : roundTo((d / target) * 100),
            status: d > EPSILON ? "above" : d < -EPSILON ? "below" : "at",
          });
        }
      }

      auditView(req, datasetCode, "variance", { measure, target, dimension, from, to, branch });

      return res.json({
        dataset: datasetCode,
        measure,
        target: roundTo(target),
        actual: roundTo(actual),
        variance: roundTo(variance),
        variancePct,
        status,
        byDimension,
      });
    } catch (err) {
      console.error("[analytics] GET /reports/analytics/variance error:", err);
      return res.status(500).json({ error: "Internal server error" });
    }
  },
);

// ════════════════════════════════════════════════════════════════════════════
// 5. Cohort — retention table (cohort x period offset)
// ════════════════════════════════════════════════════════════════════════════

router.get(
  "/reports/analytics/cohort",
  requirePermission("reports", "read"),
  async (req: Request, res: Response) => {
    try {
      const tenantId = requestContext(req).tenantId;
      if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id" });

      const datasetCode = strParam(req, "dataset");
      const cohortField = strParam(req, "cohortField");
      if (!datasetCode) return res.status(400).json({ error: "Missing required param 'dataset'" });
      if (!cohortField) return res.status(400).json({ error: "Missing required param 'cohortField'" });

      const from = strParam(req, "from");
      const to = strParam(req, "to");
      const periodField = strParam(req, "periodField");
      const branch = strParam(req, "branch");
      if (from && Number.isNaN(new Date(from).getTime())) {
        return res.status(400).json({ error: `Invalid 'from' date '${from}'` });
      }
      if (to && Number.isNaN(new Date(to).getTime())) {
        return res.status(400).json({ error: `Invalid 'to' date '${to}'` });
      }

      const dataset = await fetchDataset(tenantId, datasetCode);
      if (!dataset) return res.status(404).json({ error: "DATASET_NOT_FOUND" });

      const snapshots = await loadSnapshots(tenantId, datasetCode, { from, to, branch });
      if (snapshots.length === 0) return res.status(409).json(noSnapshotBody());

      const cohorts = new Map<
        string,
        { cohort: string; total: number; periods: Map<string, { period: string; offset: number; count: number }> }
      >();

      for (const snap of snapshots) {
        for (const row of snap.rows) {
          const hasCohortField = row[cohortField] !== undefined && row[cohortField] !== null && row[cohortField] !== "";
          const cohortKey = hasCohortField
            ? String(row[cohortField])
            : bucketKey(snap.periodStart, MONTH_GRANULARITY);
          const cohortDate = hasCohortField ? parseDate(row[cohortField], snap.periodStart) : snap.periodStart;
          const periodDate = periodField ? parseDate(row[periodField], snap.periodStart) : snap.periodStart;
          const periodKey = bucketKey(periodDate, MONTH_GRANULARITY);
          const offset = Math.max(0, monthsBetween(cohortDate, periodDate));

          let cohort = cohorts.get(cohortKey);
          if (!cohort) {
            cohort = { cohort: cohortKey, total: 0, periods: new Map() };
            cohorts.set(cohortKey, cohort);
          }
          cohort.total += 1;
          const period = cohort.periods.get(periodKey) ?? { period: periodKey, offset, count: 0 };
          period.count += 1;
          period.offset = offset;
          cohort.periods.set(periodKey, period);
        }
      }

      const cohortsOut = Array.from(cohorts.values())
        .sort((a, b) => (a.cohort < b.cohort ? -1 : a.cohort > b.cohort ? 1 : 0))
        .map((c) => ({
          cohort: c.cohort,
          total: c.total,
          periods: Array.from(c.periods.values())
            .sort((a, b) => (a.offset !== b.offset ? a.offset - b.offset : a.period < b.period ? -1 : 1))
            .map((p) => ({
              period: p.period,
              offset: p.offset,
              count: p.count,
              retentionPct: c.total === 0 ? 0 : roundTo((p.count / c.total) * 100),
            })),
        }));

      auditView(req, datasetCode, "cohort", { cohortField, periodField, from, to, branch });

      return res.json({ dataset: datasetCode, cohortField, cohorts: cohortsOut });
    } catch (err) {
      console.error("[analytics] GET /reports/analytics/cohort error:", err);
      return res.status(500).json({ error: "Internal server error" });
    }
  },
);

// ════════════════════════════════════════════════════════════════════════════
// 6. Funnel — step-by-step conversion + dropoff
// ════════════════════════════════════════════════════════════════════════════

router.get(
  "/reports/analytics/funnel",
  requirePermission("reports", "read"),
  async (req: Request, res: Response) => {
    try {
      const tenantId = requestContext(req).tenantId;
      if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id" });

      const datasetCode = strParam(req, "dataset");
      if (!datasetCode) return res.status(400).json({ error: "Missing required param 'dataset'" });

      const stepsRaw = strParam(req, "steps");
      if (!stepsRaw) return res.status(400).json({ error: "Missing required param 'steps'" });
      const steps = stepsRaw.split(",").map((s) => s.trim()).filter(Boolean);
      if (steps.length < 2) {
        return res.status(400).json({ error: "INVALID_STEPS", message: "At least 2 comma-separated steps are required" });
      }

      const from = strParam(req, "from");
      const to = strParam(req, "to");
      const branch = strParam(req, "branch");
      const countField = strParam(req, "countField");
      if (from && Number.isNaN(new Date(from).getTime())) {
        return res.status(400).json({ error: `Invalid 'from' date '${from}'` });
      }
      if (to && Number.isNaN(new Date(to).getTime())) {
        return res.status(400).json({ error: `Invalid 'to' date '${to}'` });
      }

      const dataset = await fetchDataset(tenantId, datasetCode);
      if (!dataset) return res.status(404).json({ error: "DATASET_NOT_FOUND" });

      const snapshots = await loadSnapshots(tenantId, datasetCode, { from, to, branch });
      if (snapshots.length === 0) return res.status(409).json(noSnapshotBody());

      const rows = flattenRows(snapshots);

      // Resolve the stage dimension: explicit ?stepField > dataset's first
      // dimension > first column whose values match a step value.
      let stepField = strParam(req, "stepField");
      if (!stepField) {
        const dimFromSchema = schemaFields(dataset.schema_def).find((f) => f.type === "dimension");
        if (dimFromSchema) stepField = dimFromSchema.name;
      }
      if (!stepField) {
        const keys = new Set<string>();
        for (const r of rows) for (const k of Object.keys(r)) keys.add(k);
        for (const k of keys) {
          if (rows.some((r) => steps.some((s) => String(r[k]) === s))) {
            stepField = k;
            break;
          }
        }
      }
      if (!stepField) {
        return res.status(400).json({
          error: "COULD_NOT_RESOLVE_STEP_FIELD",
          message: "Provide ?stepField or ensure the dataset has a dimension column containing the step values",
        });
      }

      const counts = steps.map((step) => {
        const matching = rows.filter((r) => String(r[stepField]) === step);
        return countField ? sumMeasure(matching, countField) : matching.length;
      });

      const first = counts[0] ?? 0;
      const stepOut = counts.map((count, i) => {
        const prev = i === 0 ? first : counts[i - 1] ?? 0;
        const conversionPct = first === 0 ? 0 : roundTo((count / first) * 100);
        const dropoffPct = i === 0 ? 0 : prev === 0 ? null : roundTo((1 - count / prev) * 100);
        return { step: steps[i], count, conversionPct, dropoffPct };
      });

      auditView(req, datasetCode, "funnel", { steps, countField, stepField, from, to, branch });

      return res.json({ dataset: datasetCode, steps: stepOut });
    } catch (err) {
      console.error("[analytics] GET /reports/analytics/funnel error:", err);
      return res.status(500).json({ error: "Internal server error" });
    }
  },
);

// ════════════════════════════════════════════════════════════════════════════
// 7. Segmentation — dimension breakdown by measure with share of total
// ════════════════════════════════════════════════════════════════════════════

router.get(
  "/reports/analytics/segmentation",
  requirePermission("reports", "read"),
  async (req: Request, res: Response) => {
    try {
      const tenantId = requestContext(req).tenantId;
      if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id" });

      const datasetCode = strParam(req, "dataset");
      const segmentField = strParam(req, "segmentField");
      const measure = strParam(req, "measure");
      if (!datasetCode) return res.status(400).json({ error: "Missing required param 'dataset'" });
      if (!segmentField) return res.status(400).json({ error: "Missing required param 'segmentField'" });
      if (!measure) return res.status(400).json({ error: "Missing required param 'measure'" });

      let topN = 10;
      const topNRaw = strParam(req, "topN");
      if (topNRaw !== undefined) {
        const n = parseInt(topNRaw, 10);
        if (Number.isNaN(n)) {
          return res.status(400).json({ error: "Invalid 'topN' — must be an integer" });
        }
        topN = Math.min(Math.max(n, 1), 50);
      }

      const from = strParam(req, "from");
      const to = strParam(req, "to");
      const branch = strParam(req, "branch");
      if (from && Number.isNaN(new Date(from).getTime())) {
        return res.status(400).json({ error: `Invalid 'from' date '${from}'` });
      }
      if (to && Number.isNaN(new Date(to).getTime())) {
        return res.status(400).json({ error: `Invalid 'to' date '${to}'` });
      }

      const dataset = await fetchDataset(tenantId, datasetCode);
      if (!dataset) return res.status(404).json({ error: "DATASET_NOT_FOUND" });

      const snapshots = await loadSnapshots(tenantId, datasetCode, { from, to, branch });
      if (snapshots.length === 0) return res.status(409).json(noSnapshotBody());

      const segMap = new Map<string, number>();
      for (const row of flattenRows(snapshots)) {
        const key = String(row[segmentField] ?? "N/A");
        segMap.set(key, (segMap.get(key) ?? 0) + num(row[measure]));
      }

      const total = Array.from(segMap.values()).reduce((a, b) => a + b, 0);
      const segments = Array.from(segMap.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, topN)
        .map(([segment, value]) => ({
          segment,
          value: roundTo(value),
          sharePct: total === 0 ? 0 : roundTo((value / total) * 100),
        }));

      auditView(req, datasetCode, "segmentation", { segmentField, measure, topN, from, to, branch });

      return res.json({ dataset: datasetCode, segmentField, measure, segments, total: roundTo(total) });
    } catch (err) {
      console.error("[analytics] GET /reports/analytics/segmentation error:", err);
      return res.status(500).json({ error: "Internal server error" });
    }
  },
);

// ════════════════════════════════════════════════════════════════════════════
// 8. Cross-module — side-by-side series from two datasets (CRM+Finance, etc.)
// ════════════════════════════════════════════════════════════════════════════

router.get(
  "/reports/analytics/cross-module",
  requirePermission("reports", "read"),
  async (req: Request, res: Response) => {
    try {
      const tenantId = requestContext(req).tenantId;
      if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id" });

      const aDataset = strParam(req, "a_dataset");
      const aMeasure = strParam(req, "a_measure");
      const bDataset = strParam(req, "b_dataset");
      const bMeasure = strParam(req, "b_measure");
      if (!aDataset) return res.status(400).json({ error: "Missing required param 'a_dataset'" });
      if (!aMeasure) return res.status(400).json({ error: "Missing required param 'a_measure'" });
      if (!bDataset) return res.status(400).json({ error: "Missing required param 'b_dataset'" });
      if (!bMeasure) return res.status(400).json({ error: "Missing required param 'b_measure'" });

      const from = strParam(req, "from");
      const to = strParam(req, "to");
      const branch = strParam(req, "branch");
      if (from && Number.isNaN(new Date(from).getTime())) {
        return res.status(400).json({ error: `Invalid 'from' date '${from}'` });
      }
      if (to && Number.isNaN(new Date(to).getTime())) {
        return res.status(400).json({ error: `Invalid 'to' date '${to}'` });
      }

      const [dsA, dsB] = await Promise.all([
        fetchDataset(tenantId, aDataset),
        fetchDataset(tenantId, bDataset),
      ]);
      if (!dsA || !dsB) return res.status(404).json({ error: "DATASET_NOT_FOUND" });

      const [snapsA, snapsB] = await Promise.all([
        loadSnapshots(tenantId, aDataset, { from, to, branch }),
        loadSnapshots(tenantId, bDataset, { from, to, branch }),
      ]);
      if (snapsA.length === 0 && snapsB.length === 0) {
        return res.status(409).json(noSnapshotBody());
      }

      const mapA = new Map<string, number>();
      const mapB = new Map<string, number>();
      for (const snap of snapsA) {
        const period = bucketKey(snap.periodStart, MONTH_GRANULARITY);
        mapA.set(period, (mapA.get(period) ?? 0) + sumMeasure(snap.rows, aMeasure));
      }
      for (const snap of snapsB) {
        const period = bucketKey(snap.periodStart, MONTH_GRANULARITY);
        mapB.set(period, (mapB.get(period) ?? 0) + sumMeasure(snap.rows, bMeasure));
      }

      const periods = new Set<string>([...mapA.keys(), ...mapB.keys()]);
      const series = Array.from(periods)
        .sort((x, y) => (x < y ? -1 : x > y ? 1 : 0))
        .map((period) => {
          const a = mapA.get(period) ?? 0;
          const b = mapB.get(period) ?? 0;
          return {
            period,
            a: roundTo(a),
            b: roundTo(b),
            ratio: b === 0 ? null : roundTo(a / b),
          };
        });

      const totalA = Array.from(mapA.values()).reduce((x, y) => x + y, 0);
      const totalB = Array.from(mapB.values()).reduce((x, y) => x + y, 0);

      auditView(req, `${aDataset},${bDataset}`, "cross-module", { aMeasure, bMeasure, from, to, branch });

      return res.json({
        datasets: [aDataset, bDataset],
        measures: [aMeasure, bMeasure],
        series,
        totals: { a: roundTo(totalA), b: roundTo(totalB) },
      });
    } catch (err) {
      console.error("[analytics] GET /reports/analytics/cross-module error:", err);
      return res.status(500).json({ error: "Internal server error" });
    }
  },
);

export default router;
