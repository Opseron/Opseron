/**
 * AI Insights & Forecasting engine (P3.5.5).
 *
 * Generates, stores and manages bi_ai_insights rows:
 *   - Linear-regression forecasts (insight_type 'prediction')
 *   - Z-score + IQR anomaly detection (insight_type 'anomaly')
 *   - Deterministic rule-based recommendations (insight_type 'recommendation')
 *
 * Schema truth:
 *   - bi_ai_insights            lib/db/src/schema/bi.ts:211 + init.sql
 *   - bi_kpi_history            lib/db/src/schema/bi.ts:108
 *   - bi_warehouse_snapshots    lib/db/src/schema/bi.ts:182
 *
 * Security invariants:
 *   - Parameterized SQL only — user input is never interpolated into SQL.
 *   - Tenant isolation on every statement (tenant_id = $1 …).
 *   - Reads gate on requirePermission("reports", "read"); mutations on
 *     requirePermission("reports", "write").
 *   - Every write to bi_ai_insights / bi_audit_log is parameterized; audit
 *     writes are non-blocking via `void writeBiAudit(...)`.
 *   - Enums + numeric params are strictly validated and bounded.
 *
 * Mounted by the CTO — this file does NOT register itself in the app.
 */

import { Router, Request, Response } from "express";
import { pool } from "../../db.js";
import { requirePermission } from "@Opseron/shared/middleware/requirePermission.js";
import { writeBiAudit, requestContext } from "./biAudit.js";

const router = Router();

// ── Enums / validation constants ─────────────────────────────────────────────

const VALID_INSIGHT_TYPES = ["prediction", "anomaly", "recommendation"];
const VALID_STATUSES = ["open", "approved", "dismissed"];
const VALID_HORIZONS = ["month", "quarter", "week"];

const FORECAST_SUBJECTS = [
  "revenue", "sales", "opportunities", "churn", "demand", "inventory",
  "cashflow", "workforce", "manufacturing",
];

/** subject → bi_warehouse_snapshots dataset_code used when no kpiCode is given. */
const SUBJECT_DATASET_CODES: Record<string, string> = {
  revenue: "revenue",
  sales: "sales",
  opportunities: "opportunities",
  churn: "churn",
  demand: "demand",
  inventory: "inventory",
  cashflow: "cashflow",
  workforce: "hr",
  manufacturing: "manufacturing",
};

/** subject → human readable unit surfaced in forecast/recommendation payloads. */
const SUBJECT_UNITS: Record<string, string> = {
  revenue: "currency",
  sales: "currency",
  opportunities: "count",
  churn: "count",
  demand: "units",
  inventory: "units",
  cashflow: "currency",
  workforce: "headcount",
  manufacturing: "units",
};

// ── Numeric helpers ──────────────────────────────────────────────────────────

function roundTo(value: number, dp = 6): number {
  const f = 10 ** dp;
  const result = Math.round(value * f) / f;
  return Object.is(result, -0) ? 0 : result;
}

function parseNumeric(v: unknown): number {
  if (typeof v === "number") return v;
  if (typeof v === "string") {
    const n = parseFloat(v);
    return Number.isFinite(n) ? n : 0;
  }
  return 0;
}

function average(values: number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

function parseLimit(value: unknown, fallback: number, max: number): number {
  const n = parseInt(String(value ?? ""), 10);
  if (Number.isNaN(n) || n <= 0) return fallback;
  return Math.min(n, max);
}

function parseBoundedInt(value: unknown, fallback: number, min: number, max: number): number | null {
  const raw = value;
  if (raw === undefined || raw === null || raw === "") return fallback;
  const n = typeof raw === "number" ? raw : parseInt(String(raw), 10);
  if (!Number.isInteger(n) || n < min || n > max) return null;
  return n;
}

function parseBoundedNumber(value: unknown, fallback: number, min: number, max: number): number | null {
  const raw = value;
  if (raw === undefined || raw === null || raw === "") return fallback;
  const n = typeof raw === "number" ? raw : parseFloat(String(raw));
  if (!Number.isFinite(n) || n < min || n > max) return null;
  return n;
}

// ── Statistics (deterministic least-squares — no ML libs) ───────────────────

interface RegressionResult {
  slope: number;
  intercept: number;
  rSquared: number;
  forecastNext: (k: number) => number;
}

function linearRegression(values: number[]): RegressionResult | null {
  const n = values.length;
  if (n < 2) return null;
  const xs = values.map((_, i) => i);
  const meanX = average(xs);
  const meanY = average(values);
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
    const pred = intercept + slope * xs[i]!;
    ssRes += (values[i]! - pred) ** 2;
    ssTot += (values[i]! - meanY) ** 2;
  }
  const rSquared = ssTot === 0 ? 0 : Math.max(0, 1 - ssRes / ssTot);
  return {
    slope,
    intercept,
    rSquared,
    forecastNext: (k: number): number => intercept + slope * k,
  };
}

/** Clamp R² into a sane confidence band for the payload. */
function clampConfidence(rSquared: number): number {
  return Math.max(0.3, Math.min(0.95, rSquared));
}

function meanStddev(values: number[]): { mean: number; stddev: number } {
  const n = values.length;
  if (n === 0) return { mean: 0, stddev: 0 };
  const mean = average(values);
  const variance = values.reduce((a, b) => a + (b - mean) ** 2, 0) / n;
  return { mean, stddev: Math.sqrt(variance) };
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = (sorted.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  const frac = idx - lo;
  if (lo === hi) return sorted[lo]!;
  return sorted[lo]! * (1 - frac) + sorted[hi]! * frac;
}

// ── Period labels / stepping ─────────────────────────────────────────────────

function isoWeek(d: Date): number {
  const date = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const dayNum = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  return Math.ceil((((date.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
}

function formatPeriodLabel(d: Date, horizon: string): string {
  const y = d.getFullYear();
  if (horizon === "quarter") return `${y}-Q${Math.floor(d.getMonth() / 3) + 1}`;
  if (horizon === "week") return `${y}-W${isoWeek(d)}`;
  return `${y}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function stepPeriod(d: Date, horizon: string, count = 1): Date {
  const next = new Date(d);
  if (horizon === "quarter") next.setMonth(next.getMonth() + 3 * count);
  else if (horizon === "week") next.setDate(next.getDate() + 7 * count);
  else next.setMonth(next.getMonth() + count);
  return next;
}

// ── Warehouse snapshot → scalar series value ────────────────────────────────

/**
 * Extract a deterministic scalar from a snapshot's `data` array. Each snapshot
 * row is { ...dimension, ...measure }; we take the first numeric-looking value
 * per row and sum across rows (e.g. revenue totals across branch rows).
 * Date/datetime/uuid strings are skipped so they can't masquerade as measures.
 */
function extractSnapshotValue(data: unknown): number | null {
  if (!Array.isArray(data)) return null;
  let total = 0;
  let found = false;
  for (const row of data) {
    if (!row || typeof row !== "object" || Array.isArray(row)) continue;
    const obj = row as Record<string, unknown>;
    let firstNumeric: number | null = null;
    for (const value of Object.values(obj)) {
      if (typeof value === "number" && Number.isFinite(value)) { firstNumeric = value; break; }
      if (typeof value === "string") {
        const s = value.trim();
        if (!s || /[-:]/.test(s)) continue; // date / datetime / uuid
        const n = parseFloat(s);
        if (Number.isFinite(n)) { firstNumeric = n; break; }
      }
    }
    if (firstNumeric !== null) { total += firstNumeric; found = true; }
  }
  return found ? total : null;
}

// ── Time-series loader (KPI history OR warehouse snapshots) ────────────────

interface SeriesPoint {
  period: string;
  value: number;
  date: Date;
}

async function loadSeries(opts: {
  tenantId: string;
  kpiCode?: string;
  dataset?: string;
  branch?: string;
  windowDays?: number;
  labelUnit?: string;
}): Promise<{ subject: string; unit: string; points: SeriesPoint[] } | null> {
  const { tenantId, kpiCode, dataset, branch, windowDays, labelUnit } = opts;
  const labelUnitHorizon = labelUnit ?? "month";

  if (kpiCode) {
    const params: unknown[] = [tenantId, kpiCode];
    let branchClause = "";
    if (branch) {
      params.push(branch);
      branchClause = ` AND (h.branch_id = $${params.length} OR h.branch_id IS NULL)`;
    }
    let windowClause = "";
    if (windowDays) {
      params.push(windowDays);
      windowClause = ` AND COALESCE(h.period_start, h.computed_at) >= NOW() - make_interval(days => $${params.length})`;
    }
    const history = await pool.query(
      `SELECT h.value::float AS value,
              COALESCE(h.period_start, h.computed_at) AS period_date,
              d.unit AS unit
         FROM bi_kpi_history h
         JOIN bi_kpi_definitions d ON d.id = h.kpi_id AND d.tenant_id = h.tenant_id
        WHERE h.tenant_id = $1 AND d.code = $2${branchClause}${windowClause}
        ORDER BY COALESCE(h.period_start, h.computed_at) ASC`,
      params,
    );
    if (history.rows.length === 0) return null;
    const unit = typeof history.rows[0].unit === "string" ? history.rows[0].unit : "count";
    const points: SeriesPoint[] = history.rows.map((r: { value: unknown; period_date: unknown }) => {
      const d = r.period_date instanceof Date ? r.period_date : new Date(r.period_date as string);
      return { period: formatPeriodLabel(d, labelUnitHorizon), value: parseNumeric(r.value), date: d };
    });
    return { subject: kpiCode, unit, points };
  }

  const datasetCode = dataset ?? "";
  if (!datasetCode) return null;
  const params: unknown[] = [tenantId, datasetCode];
  let branchClause = "";
  if (branch) {
    params.push(branch);
    branchClause = ` AND (branch_id = $${params.length} OR branch_id IS NULL)`;
  }
  let windowClause = "";
  if (windowDays) {
    params.push(windowDays);
    windowClause = ` AND COALESCE(period_start, refreshed_at) >= NOW() - make_interval(days => $${params.length})`;
  }
  const snapshots = await pool.query(
    `SELECT dataset_code, period_start, refreshed_at, data
       FROM bi_warehouse_snapshots
      WHERE tenant_id = $1 AND dataset_code = $2${branchClause}${windowClause}
      ORDER BY COALESCE(period_start, refreshed_at) ASC`,
    params,
  );
  if (snapshots.rows.length === 0) return null;

  // Snapshots are append-only — collapse to one point per period (keep latest).
  const byPeriod = new Map<string, SeriesPoint>();
  for (const row of snapshots.rows) {
    const d = row.period_start instanceof Date
      ? row.period_start
      : new Date(row.period_start ?? row.refreshed_at);
    const period = formatPeriodLabel(d, labelUnitHorizon);
    const value = extractSnapshotValue(row.data);
    if (value === null) continue;
    byPeriod.set(period, { period, value, date: d });
  }
  const points = Array.from(byPeriod.values()).sort((a, b) => a.date.getTime() - b.date.getTime());
  if (points.length === 0) return null;
  const unit = SUBJECT_UNITS[datasetCode] ?? "count";
  return { subject: datasetCode, unit, points };
}

// ── Anomaly upsert (dedup on tenant + subject + period) ─────────────────────

async function upsertAnomaly(opts: {
  tenantId: string;
  userId: string | null;
  branchId: string | null;
  subject: string;
  point: { period: string; value: number; zScore: number; iqrFlagged: boolean; direction: string };
  stats: { window: number; threshold: number; mean: number; stddev: number; q1: number; q3: number; iqr: number };
}): Promise<{ inserted: boolean; id: string }> {
  const title = `Anomaly detected: ${opts.subject} ${opts.point.direction}`;
  const summary =
    `Detected ${opts.point.direction} value ${roundTo(opts.point.value)} for ${opts.subject} ` +
    `on ${opts.point.period} — |z| ${roundTo(opts.point.zScore)} vs threshold ${opts.stats.threshold}` +
    (opts.point.iqrFlagged ? ", also flagged by IQR" : "") + ".";
  const payload = {
    period: opts.point.period,
    value: opts.point.value,
    zScore: opts.point.zScore,
    iqrFlagged: opts.point.iqrFlagged,
    direction: opts.point.direction,
    method: "z-score+IQR",
  };
  const explanation = {
    method: "z-score+IQR",
    window: opts.stats.window,
    threshold: opts.stats.threshold,
    mean: opts.stats.mean,
    stddev: opts.stats.stddev,
    q1: opts.stats.q1,
    q3: opts.stats.q3,
    iqr: opts.stats.iqr,
  };

  const existing = await pool.query(
    `SELECT id FROM bi_ai_insights
      WHERE tenant_id = $1 AND insight_type = 'anomaly' AND subject = $2 AND payload->>'period' = $3
      LIMIT 1`,
    [opts.tenantId, opts.subject, opts.point.period],
  );
  if (existing.rows.length > 0) {
    const id = existing.rows[0].id as string;
    await pool.query(
      `UPDATE bi_ai_insights
          SET title = $1, summary = $2, payload = $3, explanation = $4
        WHERE id = $5 AND tenant_id = $6`,
      [title, summary, JSON.stringify(payload), JSON.stringify(explanation), id, opts.tenantId],
    );
    return { inserted: false, id };
  }

  const ins = await pool.query(
    `INSERT INTO bi_ai_insights
       (tenant_id, insight_type, subject, title, summary, payload, explanation, status)
     VALUES ($1, 'anomaly', $2, $3, $4, $5, $6, 'open')
     RETURNING id`,
    [opts.tenantId, opts.subject, title, summary, JSON.stringify(payload), JSON.stringify(explanation)],
  );
  const id = ins.rows[0].id as string;
  void writeBiAudit({
    tenantId: opts.tenantId,
    userId: opts.userId,
    branchId: opts.branchId,
    action: "create",
    entityType: "insight",
    entityId: id,
    entityName: title,
    metadata: { subject: opts.subject, method: "z-score+IQR", period: opts.point.period },
  });
  return { inserted: true, id };
}

// ── Recommendation templates (deterministic rule-based) ─────────────────────

interface RecommendationRule {
  polarity: "positive" | "negative"; // is a higher value "good"?
  worsening: { title: string; summary: string; actions: string[] };
  improving: { title: string; summary: string; actions: string[] };
  stable: { title: string; summary: string; actions: string[] };
}

const RECOMMENDATION_RULES: Record<string, RecommendationRule> = {
  revenue: {
    polarity: "positive",
    worsening: {
      title: "Revenue trend softening",
      summary: "Recent revenue momentum is negative. Protect committed pipeline and close open opportunities.",
      actions: ["Increase pipeline velocity", "Review pricing and discounting policy", "Follow up on aging quotations"],
    },
    improving: {
      title: "Revenue momentum strengthening",
      summary: "Revenue is trending up. Reinforce the channels and segments driving growth.",
      actions: ["Accelerate investment in winning channels", "Expand sales capacity", "Raise targets for high-performing teams"],
    },
    stable: {
      title: "Revenue steady",
      summary: "Revenue has been stable over recent periods.",
      actions: ["Maintain current cadence", "Watch for seasonal swings", "Keep quoting velocity high"],
    },
  },
  sales: {
    polarity: "positive",
    worsening: {
      title: "Sales activity slowing",
      summary: "Recent sales figures are below the prior trend.",
      actions: ["Re-engage stalled deals", "Boost outbound outreach", "Shorten proposal turnaround"],
    },
    improving: {
      title: "Sales activity accelerating",
      summary: "Sales are trending up across recent periods.",
      actions: ["Double down on top leads", "Increase upsell focus", "Expand sales team headcount"],
    },
    stable: {
      title: "Sales holding steady",
      summary: "Sales have been stable.",
      actions: ["Maintain pipeline hygiene", "Continue weekly forecasting"],
    },
  },
  opportunities: {
    polarity: "positive",
    worsening: {
      title: "Opportunity pipeline shrinking",
      summary: "Open opportunity value is declining.",
      actions: ["Prioritize high-value deals", "Re-engage stalled opportunities", "Add new qualified leads"],
    },
    improving: {
      title: "Opportunity pipeline growing",
      summary: "Open opportunity value is rising.",
      actions: ["Focus on conversion", "Allocate capacity to qualified deals", "Raise deal targets"],
    },
    stable: {
      title: "Opportunity pipeline stable",
      summary: "Pipeline value has been steady.",
      actions: ["Keep pipeline reviews scheduled", "Monitor conversion rate"],
    },
  },
  churn: {
    polarity: "negative",
    worsening: {
      title: "Churn risk increasing",
      summary: "Customer churn is trending upward — retention requires attention.",
      actions: ["Launch win-back campaigns", "Reach out to at-risk accounts", "Review onboarding and satisfaction"],
    },
    improving: {
      title: "Churn on the decline",
      summary: "Customer churn is improving.",
      actions: ["Keep retention programs running", "Expand proactive success outreach"],
    },
    stable: {
      title: "Churn steady",
      summary: "Churn has been stable.",
      actions: ["Continue monitoring cohort retention", "Protect key accounts"],
    },
  },
  demand: {
    polarity: "positive",
    worsening: {
      title: "Demand softening",
      summary: "Demand indicators are declining.",
      actions: ["Review demand forecasts", "Adjust production plans", "Run targeted marketing"],
    },
    improving: {
      title: "Demand strengthening",
      summary: "Demand is on the rise.",
      actions: ["Ensure stock covers rising demand", "Pre-build ahead of peak", "Replenish supply"],
    },
    stable: {
      title: "Demand steady",
      summary: "Demand has been stable.",
      actions: ["Maintain current stocking", "Monitor lead times"],
    },
  },
  inventory: {
    polarity: "negative",
    worsening: {
      title: "Inventory building above trend",
      summary: "Stock levels are climbing — watch for overstock.",
      actions: ["Reduce purchase orders for top SKUs", "Review reorder points", "Run an inventory aging report"],
    },
    improving: {
      title: "Inventory drawing down",
      summary: "Stock levels are normalizing.",
      actions: ["Replenish fast-moving SKUs", "Check safety stock coverage", "Monitor backorders"],
    },
    stable: {
      title: "Inventory levels stable",
      summary: "Stock levels have been stable.",
      actions: ["Continue cycle counting", "Review safety stock"],
    },
  },
  cashflow: {
    polarity: "positive",
    worsening: {
      title: "Cashflow tightening",
      summary: "Cashflow trend is negative — monitor runway and collections.",
      actions: ["Accelerate receivables collection", "Delay non-critical spend", "Review payment terms"],
    },
    improving: {
      title: "Cashflow improving",
      summary: "Cashflow is trending up.",
      actions: ["Consider early-pay discounts", "Fund growth initiatives", "Review investment opportunities"],
    },
    stable: {
      title: "Cashflow steady",
      summary: "Cashflow has been stable.",
      actions: ["Keep receivables follow-up", "Maintain a cash buffer"],
    },
  },
  workforce: {
    polarity: "positive",
    worsening: {
      title: "Workforce headcount declining",
      summary: "Headcount is trending down — watch capacity.",
      actions: ["Review the hiring plan", "Check capacity vs workload", "Backfill critical roles"],
    },
    improving: {
      title: "Workforce growing",
      summary: "Headcount is trending up.",
      actions: ["Align hiring with demand", "Review utilization", "Plan onboarding"],
    },
    stable: {
      title: "Workforce steady",
      summary: "Headcount has been stable.",
      actions: ["Review attrition", "Plan skill development"],
    },
  },
  manufacturing: {
    polarity: "positive",
    worsening: {
      title: "Production output declining",
      summary: "Manufacturing output is trending down.",
      actions: ["Review work order schedule", "Check machine utilization", "Investigate bottlenecks"],
    },
    improving: {
      title: "Production output increasing",
      summary: "Output is trending up.",
      actions: ["Secure raw material supply", "Plan capacity ahead", "Maintain quality checks"],
    },
    stable: {
      title: "Production steady",
      summary: "Production has been stable.",
      actions: ["Keep preventive maintenance", "Monitor yields"],
    },
  },
};

function recommendationRule(subject: string): RecommendationRule {
  const rule = RECOMMENDATION_RULES[subject];
  if (rule) return rule;
  const label = subject.replace(/_/g, " ");
  return {
    polarity: "positive",
    worsening: {
      title: "Trend requires attention",
      summary: `${label} shows a declining trend over recent periods.`,
      actions: ["Review the underlying drivers", "Set a remediation plan", "Monitor weekly"],
    },
    improving: {
      title: "Positive trend detected",
      summary: `${label} is trending upward.`,
      actions: ["Sustain the drivers", "Share the result", "Keep monitoring"],
    },
    stable: {
      title: "Trend is stable",
      summary: `${label} has been stable.`,
      actions: ["Continue the current plan", "Review periodically"],
    },
  };
}

// ── Router ──────────────────────────────────────────────────────────────────

// GET /reports/insights?type=&status=&subject=&limit=
router.get("/reports/insights", requirePermission("reports", "read"), async (req: Request, res: Response) => {
  try {
    const tenantId = requestContext(req).tenantId;
    if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id" });

    const type = req.query["type"] as string | undefined;
    if (type && !VALID_INSIGHT_TYPES.includes(type)) {
      return res.status(400).json({ error: "INVALID_TYPE", message: `type must be one of ${VALID_INSIGHT_TYPES.join("|")}` });
    }
    const status = req.query["status"] as string | undefined;
    if (status && !VALID_STATUSES.includes(status)) {
      return res.status(400).json({ error: "INVALID_STATUS", message: `status must be one of ${VALID_STATUSES.join("|")}` });
    }
    const subject = req.query["subject"] as string | undefined;
    const limit = parseLimit(req.query["limit"], 50, 200);

    const params: unknown[] = [tenantId];
    let where = "tenant_id = $1";
    if (type) {
      params.push(type);
      where += ` AND insight_type = $${params.length}`;
    }
    if (status) {
      params.push(status);
      where += ` AND status = $${params.length}`;
    }
    if (subject) {
      params.push(subject);
      where += ` AND subject = $${params.length}`;
    }
    params.push(limit);

    const result = await pool.query(
      `SELECT id, tenant_id, insight_type, subject, title, summary, payload, explanation, status,
              approved_by_id, approved_at, generated_at
         FROM bi_ai_insights WHERE ${where} ORDER BY generated_at DESC LIMIT $${params.length}`,
      params,
    );
    return res.json({ rows: result.rows, total: result.rows.length });
  } catch (err) {
    console.error("[ai-insights] GET /reports/insights error:", err);
    return res.status(500).json({ error: "Internal server error" });
  }
});

// GET /reports/insights/summary — aggregate stats for the AI insights panel.
// Registered BEFORE /reports/insights/:id so 'summary' is not captured as :id.
router.get(
  "/reports/insights/summary",
  requirePermission("reports", "read"),
  async (req: Request, res: Response) => {
    try {
      const tenantId = requestContext(req).tenantId;
      if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id" });

      const [countsRes, statusRes, recentRes] = await Promise.all([
        pool.query(
          `SELECT insight_type, COUNT(*)::int AS count
             FROM bi_ai_insights WHERE tenant_id = $1 GROUP BY insight_type`,
          [tenantId],
        ),
        pool.query(
          `SELECT status, COUNT(*)::int AS count
             FROM bi_ai_insights WHERE tenant_id = $1 GROUP BY status`,
          [tenantId],
        ),
        pool.query(
          `SELECT id, tenant_id, insight_type, subject, title, summary, payload, explanation, status,
                  approved_by_id, approved_at, generated_at
             FROM bi_ai_insights WHERE tenant_id = $1 ORDER BY generated_at DESC LIMIT 5`,
          [tenantId],
        ),
      ]);

      const counts = countsRes.rows as Array<{ insight_type: string; count: number }>;
      const byStatus = statusRes.rows as Array<{ status: string; count: number }>;

      return res.json({
        counts: {
          prediction: counts.find((r) => r.insight_type === "prediction")?.count ?? 0,
          anomaly: counts.find((r) => r.insight_type === "anomaly")?.count ?? 0,
          recommendation: counts.find((r) => r.insight_type === "recommendation")?.count ?? 0,
        },
        byStatus: {
          open: byStatus.find((r) => r.status === "open")?.count ?? 0,
          approved: byStatus.find((r) => r.status === "approved")?.count ?? 0,
          dismissed: byStatus.find((r) => r.status === "dismissed")?.count ?? 0,
        },
        recent: recentRes.rows,
      });
    } catch (err) {
      console.error("[ai-insights] GET /reports/insights/summary error:", err);
      return res.status(500).json({ error: "Internal server error" });
    }
  },
);

// GET /reports/insights/:id — single tenant-scoped insight
router.get("/reports/insights/:id", requirePermission("reports", "read"), async (req: Request, res: Response) => {
  try {
    const tenantId = requestContext(req).tenantId;
    if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id" });
    const id = String(req.params.id);

    const result = await pool.query(
      `SELECT id, tenant_id, insight_type, subject, title, summary, payload, explanation, status,
              approved_by_id, approved_at, generated_at
         FROM bi_ai_insights WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
      [id, tenantId],
    );
    if (result.rows.length === 0) return res.status(404).json({ error: "NOT_FOUND" });
    return res.json(result.rows[0]);
  } catch (err) {
    console.error("[ai-insights] GET /reports/insights/:id error:", err);
    return res.status(500).json({ error: "Internal server error" });
  }
});

// PATCH /reports/insights/:id/status — approve or dismiss an insight
router.patch(
  "/reports/insights/:id/status",
  requirePermission("reports", "write"),
  async (req: Request, res: Response) => {
    try {
      const ctx = requestContext(req);
      const tenantId = ctx.tenantId;
      if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id" });
      const id = String(req.params.id);

      const body = req.body as Record<string, unknown>;
      const status = typeof body["status"] === "string" ? body["status"] : "";
      if (status !== "approved" && status !== "dismissed") {
        return res.status(400).json({
          error: "INVALID_STATUS",
          message: "status must be 'approved' or 'dismissed' (open is only set at creation)",
        });
      }

      const existingRes = await pool.query(
        `SELECT id, subject, title, status FROM bi_ai_insights WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
        [id, tenantId],
      );
      if (existingRes.rows.length === 0) return res.status(404).json({ error: "NOT_FOUND" });
      const existing = existingRes.rows[0];

      const update = status === "approved"
        ? await pool.query(
            `UPDATE bi_ai_insights
                SET status = $1, approved_by_id = $2, approved_at = NOW()
              WHERE id = $3 AND tenant_id = $4
              RETURNING *`,
            [status, ctx.userId, id, tenantId],
          )
        : await pool.query(
            `UPDATE bi_ai_insights
                SET status = $1, approved_by_id = NULL, approved_at = NULL
              WHERE id = $2 AND tenant_id = $3
              RETURNING *`,
            [status, id, tenantId],
          );
      const updated = update.rows[0];

      void writeBiAudit({
        ...ctx,
        action: "update",
        entityType: "insight",
        entityId: id,
        entityName: existing.title,
        metadata: { status, previousStatus: existing.status, subject: existing.subject },
      });

      return res.json(updated);
    } catch (err) {
      console.error("[ai-insights] PATCH /reports/insights/:id/status error:", err);
      return res.status(500).json({ error: "Internal server error" });
    }
  },
);

// DELETE /reports/insights/:id — delete an insight
router.delete("/reports/insights/:id", requirePermission("reports", "write"), async (req: Request, res: Response) => {
  try {
    const ctx = requestContext(req);
    const tenantId = ctx.tenantId;
    if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id" });
    const id = String(req.params.id);

    const existingRes = await pool.query(
      `SELECT id, subject, title FROM bi_ai_insights WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
      [id, tenantId],
    );
    if (existingRes.rows.length === 0) return res.status(404).json({ error: "NOT_FOUND" });
    const existing = existingRes.rows[0];

    await pool.query(
      `DELETE FROM bi_ai_insights WHERE id = $1 AND tenant_id = $2`,
      [id, tenantId],
    );

    void writeBiAudit({
      ...ctx,
      action: "delete",
      entityType: "insight",
      entityId: id,
      entityName: existing.title,
      metadata: { subject: existing.subject },
    });

    return res.json({ ok: true, id, deleted: true });
  } catch (err) {
    console.error("[ai-insights] DELETE /reports/insights/:id error:", err);
    return res.status(500).json({ error: "Internal server error" });
  }
});

// POST /reports/insights/forecast — generate + store a linear-regression forecast
router.post(
  "/reports/insights/forecast",
  requirePermission("reports", "write"),
  async (req: Request, res: Response) => {
    try {
      const ctx = requestContext(req);
      const tenantId = ctx.tenantId;
      if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id" });

      const body = req.body as Record<string, unknown>;
      const subject = typeof body["subject"] === "string" ? body["subject"].trim() : "";
      if (!subject || !FORECAST_SUBJECTS.includes(subject)) {
        return res.status(400).json({
          error: "INVALID_SUBJECT",
          message: `subject must be one of ${FORECAST_SUBJECTS.join("|")}`,
        });
      }
      const periods = parseBoundedInt(body["periods"], 6, 1, 12);
      if (periods === null) {
        return res.status(400).json({ error: "INVALID_PERIODS", message: "periods must be an integer between 1 and 12" });
      }
      const horizon = typeof body["horizon"] === "string" ? body["horizon"] : "month";
      if (!VALID_HORIZONS.includes(horizon)) {
        return res.status(400).json({ error: "INVALID_HORIZON", message: `horizon must be one of ${VALID_HORIZONS.join("|")}` });
      }
      const kpiCode = typeof body["kpiCode"] === "string" ? body["kpiCode"].trim() : undefined;
      const branch = typeof body["branch"] === "string" ? body["branch"].trim() : undefined;

      let series: { subject: string; unit: string; points: SeriesPoint[] } | null;
      if (kpiCode) {
        series = await loadSeries({ tenantId, kpiCode, branch, labelUnit: horizon });
      } else {
        series = await loadSeries({ tenantId, dataset: SUBJECT_DATASET_CODES[subject], branch, labelUnit: horizon });
      }
      if (!series || series.points.length === 0) {
        return res.status(409).json({
          error: "NO_SNAPSHOT",
          message: `No warehouse snapshots for dataset '${SUBJECT_DATASET_CODES[subject]}' — run a refresh first`,
          refreshEndpoint: "POST /api/reports/datasets/:id/refresh",
        });
      }
      if (series.points.length < 2) {
        return res.status(409).json({
          error: "INSUFFICIENT_HISTORY",
          message: "Need at least 2 historical periods for a regression forecast",
        });
      }

      const values = series.points.map((p) => p.value);
      const regression = linearRegression(values)!;
      const unit = series.unit;
      const lastDate = series.points[series.points.length - 1]!.date;

      const seriesOut: Array<Record<string, unknown>> = series.points.map((p) => ({
        period: p.period,
        actual: roundTo(p.value),
      }));
      let finalForecast = 0;
      for (let i = 1; i <= periods; i++) {
        const d = stepPeriod(lastDate, horizon, i);
        const idx = series.points.length - 1 + i;
        const fv = regression.forecastNext(idx);
        finalForecast = fv;
        seriesOut.push({ period: formatPeriodLabel(d, horizon), forecast: roundTo(fv) });
      }

      const confidence = clampConfidence(regression.rSquared);
      const payload = {
        value: roundTo(finalForecast),
        unit,
        periods,
        method: "linear-regression",
        horizon,
        series: seriesOut,
        confidence: roundTo(confidence),
      };
      const first = series.points[0]!;
      const last = series.points[series.points.length - 1]!;
      const explanation = {
        drivers: [
          `Linear regression over ${series.points.length} historical ${horizon} periods`,
          `Slope: ${roundTo(regression.slope)} ${unit} per ${horizon}`,
          `Model fit: R² ${roundTo(regression.rSquared)}`,
        ],
        historical: {
          n: series.points.length,
          firstPeriod: first.period,
          lastPeriod: last.period,
          avg: roundTo(average(values)),
          trend: roundTo(regression.slope),
        },
        model: "linear-regression",
      };
      const title = `Forecast: ${subject} next ${periods} ${horizon}${periods > 1 ? "s" : ""}`;
      const summary =
        `Linear-regression forecast for ${subject}: expected ${roundTo(finalForecast)} ${unit} ` +
        `${periods > 1 ? "periods" : "period"} out (confidence ${roundTo(confidence)}).`;

      const ins = await pool.query(
        `INSERT INTO bi_ai_insights
           (tenant_id, insight_type, subject, title, summary, payload, explanation, status)
         VALUES ($1, 'prediction', $2, $3, $4, $5, $6, 'open')
         RETURNING *`,
        [tenantId, subject, title, summary, JSON.stringify(payload), JSON.stringify(explanation)],
      );
      const created = ins.rows[0];

      void writeBiAudit({
        ...ctx,
        action: "create",
        entityType: "insight",
        entityId: created.id,
        entityName: title,
        metadata: { subject, periods, horizon, method: "linear-regression", confidence },
      });

      return res.status(201).json(created);
    } catch (err) {
      console.error("[ai-insights] POST /reports/insights/forecast error:", err);
      return res.status(500).json({ error: "Internal server error" });
    }
  },
);

// POST /reports/insights/anomaly — z-score + IQR anomaly detection
router.post(
  "/reports/insights/anomaly",
  requirePermission("reports", "write"),
  async (req: Request, res: Response) => {
    try {
      const ctx = requestContext(req);
      const tenantId = ctx.tenantId;
      if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id" });

      const body = req.body as Record<string, unknown>;
      const kpiCode = typeof body["kpiCode"] === "string" ? body["kpiCode"].trim() : undefined;
      const dataset = typeof body["dataset"] === "string" ? body["dataset"].trim() : undefined;
      const branch = typeof body["branch"] === "string" ? body["branch"].trim() : ctx.branchId ?? undefined;

      const window = parseBoundedInt(body["window"], 90, 1, 365);
      if (window === null) {
        return res.status(400).json({ error: "INVALID_WINDOW", message: "window must be an integer between 1 and 365" });
      }
      const zScoreThreshold = parseBoundedNumber(body["zScoreThreshold"], 3, 1, 6);
      if (zScoreThreshold === null) {
        return res.status(400).json({ error: "INVALID_ZSCORE_THRESHOLD", message: "zScoreThreshold must be a number between 1 and 6" });
      }
      if (!kpiCode && !dataset) {
        return res.status(400).json({ error: "VALIDATION_ERROR", message: "Provide kpiCode or dataset" });
      }

      const series = await loadSeries({ tenantId, kpiCode, dataset, branch, windowDays: window, labelUnit: "month" });
      if (!series || series.points.length === 0) {
        return res.status(409).json({
          error: "NO_SNAPSHOT",
          message: "No KPI history or warehouse snapshots found for this window — run a refresh or KPI evaluation first",
        });
      }

      const values = series.points.map((p) => p.value);
      const { mean, stddev } = meanStddev(values);
      const sorted = [...values].sort((a, b) => a - b);
      const q1 = percentile(sorted, 0.25);
      const q3 = percentile(sorted, 0.75);
      const iqr = q3 - q1;
      const lower = q1 - 1.5 * iqr;
      const upper = q3 + 1.5 * iqr;

      const points: Array<{ period: string; value: number; zScore: number; iqrFlagged: boolean; direction: string }> = [];
      let created = 0;
      let updated = 0;
      for (const point of series.points) {
        const z = stddev === 0 ? 0 : (point.value - mean) / stddev;
        const zFlagged = Math.abs(z) > zScoreThreshold;
        const iqrFlagged = point.value < lower || point.value > upper;
        if (!zFlagged && !iqrFlagged) continue;
        const direction = point.value >= mean ? "high" : "low";
        const result = await upsertAnomaly({
          tenantId,
          userId: ctx.userId,
          branchId: ctx.branchId,
          subject: series.subject,
          point: { period: point.period, value: point.value, zScore: z, iqrFlagged, direction },
          stats: { window, threshold: zScoreThreshold, mean, stddev, q1, q3, iqr },
        });
        if (result.inserted) created++;
        else updated++;
        points.push({ period: point.period, value: roundTo(point.value), zScore: roundTo(z), iqrFlagged, direction });
      }

      return res.json({
        method: "z-score+IQR",
        window,
        threshold: zScoreThreshold,
        points,
        anomaliesFound: points.length,
        created,
        updated,
      });
    } catch (err) {
      console.error("[ai-insights] POST /reports/insights/anomaly error:", err);
      return res.status(500).json({ error: "Internal server error" });
    }
  },
);

// POST /reports/insights/recommendations — deterministic heuristic recommendations
router.post(
  "/reports/insights/recommendations",
  requirePermission("reports", "write"),
  async (req: Request, res: Response) => {
    try {
      const ctx = requestContext(req);
      const tenantId = ctx.tenantId;
      if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id" });

      const body = req.body as Record<string, unknown>;
      const kpiCode = typeof body["kpiCode"] === "string" ? body["kpiCode"].trim() : undefined;
      const dataset = typeof body["dataset"] === "string" ? body["dataset"].trim() : undefined;
      const subject = typeof body["subject"] === "string" ? body["subject"].trim() : undefined;

      const targets: Array<{ key: string; kpi?: string; dataset?: string }> = [];
      if (kpiCode) {
        targets.push({ key: kpiCode, kpi: kpiCode });
      } else if (dataset) {
        targets.push({ key: dataset, dataset });
      } else if (subject) {
        const code = SUBJECT_DATASET_CODES[subject];
        if (!code) {
          return res.status(400).json({
            error: "INVALID_SUBJECT",
            message: `subject must be one of ${Object.keys(SUBJECT_DATASET_CODES).join("|")}`,
          });
        }
        targets.push({ key: subject, dataset: code });
      } else {
        for (const s of Object.keys(SUBJECT_DATASET_CODES)) {
          targets.push({ key: s, dataset: SUBJECT_DATASET_CODES[s] });
        }
      }

      const recommendations: Array<{
        subject: string;
        title: string;
        summary: string;
        payload: Record<string, unknown>;
        confidence: number;
      }> = [];
      let created = 0;

      for (const target of targets) {
        const series = await loadSeries({
          tenantId,
          kpiCode: target.kpi,
          dataset: target.dataset,
          branch: ctx.branchId ?? undefined,
          labelUnit: "month",
        });
        if (!series || series.points.length < 2) continue;

        const latest = series.points[series.points.length - 1]!.value;
        const previous = series.points[series.points.length - 2]!.value;
        const n = series.points.length;
        const trend = previous === 0 ? 0 : (latest - previous) / Math.abs(previous);
        const rule = recommendationRule(target.key);
        const isWorse = rule.polarity === "positive" ? trend < -0.02 : trend > 0.02;
        const isBetter = rule.polarity === "positive" ? trend > 0.02 : trend < -0.02;
        const tpl = isWorse ? rule.worsening : isBetter ? rule.improving : rule.stable;
        const confidence = Math.max(0.3, Math.min(0.9, 0.3 + (Math.min(n, 12) / 12) * 0.6));
        const lastPoint = series.points[series.points.length - 1]!;

        const payload = {
          value: roundTo(latest),
          trend: roundTo(trend),
          unit: series.unit,
          period: lastPoint.period,
          suggestedActions: tpl.actions,
        };
        const explanation = {
          method: "rule-based-heuristic",
          baseline: {
            latest: roundTo(latest),
            previous: roundTo(previous),
            n,
            direction: isWorse ? "worsening" : isBetter ? "improving" : "stable",
          },
        };

        const ins = await pool.query(
          `INSERT INTO bi_ai_insights
             (tenant_id, insight_type, subject, title, summary, payload, explanation, status)
           VALUES ($1, 'recommendation', $2, $3, $4, $5, $6, 'open')
           RETURNING id`,
          [tenantId, target.key, tpl.title, tpl.summary, JSON.stringify(payload), JSON.stringify(explanation)],
        );
        const id = ins.rows[0].id as string;

        void writeBiAudit({
          ...ctx,
          action: "create",
          entityType: "insight",
          entityId: id,
          entityName: tpl.title,
          metadata: { subject: target.key, trend },
        });

        created++;
        recommendations.push({
          subject: target.key,
          title: tpl.title,
          summary: tpl.summary,
          payload,
          confidence: roundTo(confidence),
        });
      }

      if (created === 0) {
        return res.status(409).json({
          error: "NO_SNAPSHOT",
          message: "No KPI history or warehouse snapshots available to generate recommendations — run a refresh or KPI evaluation first",
        });
      }
      return res.json({ recommendations, created });
    } catch (err) {
      console.error("[ai-insights] POST /reports/insights/recommendations error:", err);
      return res.status(500).json({ error: "Internal server error" });
    }
  },
);

export default router;
