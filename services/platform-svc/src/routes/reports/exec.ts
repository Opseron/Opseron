import { Router, Request, Response } from "express";
import { pool } from "../../db.js";
import { requirePermission } from "@Opseron/shared/middleware/requirePermission.js";
import { writeBiAudit, requestContext } from "./biAudit.js";

// ════════════════════════════════════════════════════════════════════════════
// Phase 3.5.7 — Exec Command Center (C-suite dashboards + headline KPIs)
//
// Curated C-suite dashboards (CEO/CFO/COO/CTO/CISO/HR/Sales/Ops/Manufacturing)
// seeded as real bi_dashboards rows, plus a live /reports/exec/kpis endpoint
// computing headline exec KPIs.
//
// Architectural rule: exec KPIs read ONLY from bi_warehouse_snapshots and
// bi_kpi_history — never from production tables directly.
//
// Schema truth:
//   - bi_dashboards            lib/db/src/schema/bi.ts:15
//   - bi_dashboard_shares      lib/db/src/schema/bi.ts:51
//   - bi_kpi_definitions       lib/db/src/schema/bi.ts:81
//   - bi_kpi_history           lib/db/src/schema/bi.ts:108
//   - bi_warehouse_snapshots   lib/db/src/schema/bi.ts:182
//   - bi_ai_insights           lib/db/src/schema/bi.ts:211
//   - bi_audit_log             lib/db/src/schema/bi.ts:229
//
// Security invariants:
//   - Parameterized SQL only. Never interpolate user input into SQL.
//   - Tenant isolation on every statement (tenant_id = $1 …).
//   - GETs gate requirePermission("reports","read"); seed gates "write".
//   - Mutating routes audit via writeBiAudit (non-blocking).
//   - POST /reports/exec/seed is idempotent per (tenant_id, name).
// ════════════════════════════════════════════════════════════════════════════

const PERIODS = ["day", "week", "month", "quarter", "year"] as const;

const EXEC_ROLES = ["ceo", "cfo", "coo", "cto", "ciso", "hr", "sales", "ops", "manufacturing"] as const;
type ExecRole = (typeof EXEC_ROLES)[number];

type ExecStatus = "ok" | "warning" | "critical" | "no_data";

// ── Exec KPI catalog ────────────────────────────────────────────────────────
// dataset = dataset_code used by P3.5.6 warehouse snapshots. If a dataset is
// not yet registered/refreshed for the tenant, the KPI reports no_data rather
// than failing the request.

type WidgetType = "kpi" | "line-chart" | "bar-chart" | "donut" | "list" | "table" | "gauge" | "stat-card";

interface ExecWidget {
  widgetId: string;
  type: WidgetType;
  title: string;
  col: number;
  row: number;
  w: number;
  h: number;
  settings: { dataset: string; measure: string; kpi: string };
}

interface ExecKpiMeta {
  key: string;
  label: string;
  unit: string;
  dataset: string;
  measure: string;
  higherIsBetter: boolean;
}

interface ExecKpiResult {
  key: string;
  label: string;
  value: number | null;
  unit: string;
  trend: { deltaPct: number | null; direction: "up" | "down" | "flat" | "n/a" } | null;
  status: ExecStatus;
  dataset: string;
}

const EXEC_KPIS: ExecKpiMeta[] = [
  { key: "revenue",              label: "Revenue",                unit: "currency", dataset: "finance_revenue",     measure: "total",           higherIsBetter: true },
  { key: "net_profit",           label: "Net Profit",             unit: "currency", dataset: "finance_profit",     measure: "net_profit",      higherIsBetter: true },
  { key: "cashflow",             label: "Operating Cashflow",     unit: "currency", dataset: "finance_cashflow",   measure: "net_cashflow",    higherIsBetter: true },
  { key: "pipeline",             label: "Sales Pipeline",         unit: "currency", dataset: "sales_pipeline",     measure: "pipeline_value",  higherIsBetter: true },
  { key: "sales_conversion",     label: "Sales Conversion",       unit: "%",        dataset: "sales_conversion",   measure: "conversion_rate", higherIsBetter: true },
  { key: "customer_growth",      label: "Customer Growth",        unit: "count",    dataset: "crm_customers",      measure: "customers",       higherIsBetter: true },
  { key: "headcount",            label: "Headcount",              unit: "count",    dataset: "hr_headcount",       measure: "employees",       higherIsBetter: true },
  { key: "payroll_cost",         label: "Payroll Cost",           unit: "currency", dataset: "hr_payroll",         measure: "net_pay",         higherIsBetter: false },
  { key: "production_efficiency",label: "Production Efficiency",  unit: "%",        dataset: "mrp_production",     measure: "efficiency",      higherIsBetter: true },
  { key: "inventory_value",      label: "Inventory Value",        unit: "currency", dataset: "inventory_value",    measure: "value",           higherIsBetter: true },
  { key: "procurement_spend",    label: "Procurement Spend",      unit: "currency", dataset: "procurement_spend",  measure: "total",           higherIsBetter: false },
  { key: "project_health",       label: "Project Health",         unit: "%",        dataset: "projects_health",    measure: "health_score",    higherIsBetter: true },
  { key: "project_budget",       label: "Project Budget Util.",   unit: "%",        dataset: "projects_budget",    measure: "budget_util",     higherIsBetter: false },
  { key: "ticket_sla",           label: "Ticket SLA Compliance",  unit: "%",        dataset: "tickets_sla",        measure: "sla_compliance",  higherIsBetter: true },
  { key: "csat",                 label: "Customer Satisfaction",  unit: "%",        dataset: "tickets_csat",       measure: "csat",            higherIsBetter: true },
  { key: "security_incidents",   label: "Security Incidents",     unit: "count",    dataset: "audit_security",     measure: "incidents",       higherIsBetter: false },
  { key: "avg_resolution_time",  label: "Avg Resolution Time",    unit: "days",     dataset: "tickets_resolution", measure: "avg_days",        higherIsBetter: false },
];

// ── Project dataset seeds (Fix 6b) ──────────────────────────────────────────
// The exec KPIs project_health/project_budget reference bi_datasets codes
// projects_health / projects_budget (warehouse.ts MODULE_TABLES.projects).
// These are seeded idempotently per (tenant_id, code) so refresh-all can
// materialize snapshots instead of the exec KPIs reporting no_data.

interface ProjectDatasetSeed {
  code: string;
  name: string;
  sourceObject: string;
  schemaDef: { name: string; type: "dimension" | "measure"; expression: string }[];
}

const PROJECT_DATASET_SEEDS: ProjectDatasetSeed[] = [
  {
    code: "projects_health",
    name: "Project Health",
    sourceObject: "projects",
    schemaDef: [
      { name: "status", type: "dimension", expression: "projects.status" },
      { name: "health_score", type: "measure", expression: "AVG(projects.health_score)" },
    ],
  },
  {
    code: "projects_budget",
    name: "Project Budget Utilization",
    sourceObject: "projects",
    schemaDef: [
      { name: "status", type: "dimension", expression: "projects.status" },
      { name: "budget_util", type: "measure", expression: "AVG(projects.budget_util)" },
    ],
  },
];

// ── Numeric helpers ─────────────────────────────────────────────────────────

function toNumber(v: unknown): number | null {
  if (v === null || v === undefined) return null;
  const n = Number(v);
  return Number.isNaN(n) ? null : n;
}

function deltaPct(prev: number | null, cur: number | null): number | null {
  if (prev === null || cur === null || prev === 0) return null;
  return ((cur - prev) / Math.abs(prev)) * 100;
}

function directionOf(prev: number | null, cur: number | null): "up" | "down" | "flat" | "n/a" {
  if (prev === null || cur === null) return "n/a";
  if (cur > prev) return "up";
  if (cur < prev) return "down";
  return "flat";
}

// ── Threshold evaluation ────────────────────────────────────────────────────

interface ThresholdBand {
  level: "warning" | "critical";
  operator: string;
  value: number;
}

function normalizeThresholds(raw: unknown): ThresholdBand[] {
  if (!Array.isArray(raw)) return [];
  const bands: ThresholdBand[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const band = item as Record<string, unknown>;
    const level = band["level"];
    const operator = band["operator"];
    const value = toNumber(band["value"]);
    if (
      (level !== "warning" && level !== "critical") ||
      typeof operator !== "string" ||
      !/^(lt|gt|lte|gte|eq|neq)$/.test(operator) ||
      value === null
    ) {
      continue;
    }
    bands.push({ level, operator, value });
  }
  return bands;
}

function matchesOperator(value: number, operator: string, threshold: number): boolean {
  switch (operator) {
    case "lt": return value < threshold;
    case "lte": return value <= threshold;
    case "gt": return value > threshold;
    case "gte": return value >= threshold;
    case "eq": return value === threshold;
    case "neq": return value !== threshold;
    default: return false;
  }
}

/** Return the matching threshold level, or null when no bands are configured. */
function evaluateThresholds(value: number, raw: unknown): "warning" | "critical" | "ok" | null {
  const bands = normalizeThresholds(raw);
  if (bands.length === 0) return null;
  for (const band of bands) {
    if (band.level === "critical" && matchesOperator(value, band.operator, band.value)) return "critical";
  }
  for (const band of bands) {
    if (band.level === "warning" && matchesOperator(value, band.operator, band.value)) return "warning";
  }
  return "ok";
}

/** Heuristic fallback when the KPI has no configured threshold bands. */
function heuristicStatus(deltaPctValue: number | null, higherIsBetter: boolean): "ok" | "warning" | "critical" {
  if (deltaPctValue === null) return "ok";
  const d = higherIsBetter ? deltaPctValue : -deltaPctValue;
  if (d < -20) return "critical";
  if (d < -10) return "warning";
  return "ok";
}

// ── Snapshot / history readers ──────────────────────────────────────────────

interface SnapshotLite {
  data: unknown;
  row_count: number;
}

/** Latest N history values for a KPI definition (branch-optional). */
async function loadHistory(tenantId: string, kpiId: string, branch?: string | null): Promise<number[]> {
  const params: unknown[] = [kpiId, tenantId];
  let branchClause = "";
  if (branch) {
    params.push(branch);
    branchClause = ` AND (branch_id = $${params.length} OR branch_id IS NULL)`;
  }
  params.push(2);
  const res = await pool.query(
    `SELECT value::float AS value
       FROM bi_kpi_history
      WHERE kpi_id = $1 AND tenant_id = $2${branchClause}
      ORDER BY COALESCE(period_start, computed_at) DESC, computed_at DESC
      LIMIT $${params.length}`,
    params,
  );
  return res.rows.map((r) => toNumber(r["value"]) ?? 0);
}

/** Latest 2 warehouse snapshots for a dataset code (branch-optional). */
async function loadSnapshotWindow(
  tenantId: string,
  datasetCode: string,
  opts: { branch?: string | null; from?: string; to?: string },
): Promise<SnapshotLite[]> {
  const params: unknown[] = [tenantId, datasetCode];
  let where = "tenant_id = $1 AND dataset_code = $2";
  if (opts.branch) {
    params.push(opts.branch);
    where += ` AND (branch_id = $${params.length} OR branch_id IS NULL)`;
  }
  if (opts.from) {
    const d = new Date(opts.from);
    if (!Number.isNaN(d.getTime())) {
      params.push(d);
      where += ` AND period_end >= $${params.length}`;
    }
  }
  if (opts.to) {
    const d = new Date(opts.to);
    if (!Number.isNaN(d.getTime())) {
      params.push(d);
      where += ` AND period_start <= $${params.length}`;
    }
  }
  params.push(2);
  const res = await pool.query(
    `SELECT data, row_count
       FROM bi_warehouse_snapshots
      WHERE ${where}
      ORDER BY refreshed_at DESC
      LIMIT $${params.length}`,
    params,
  );
  return res.rows.map((r) => ({ data: r["data"], row_count: toNumber(r["row_count"]) ?? 0 }));
}

/** Sum the measure across snapshot rows; fall back to row_count when absent. */
function extractMeasure(data: unknown, measure: string, rowCount: number): number | null {
  if (!Array.isArray(data)) return rowCount > 0 ? rowCount : null;
  let sum = 0;
  let found = false;
  for (const item of data) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const v = toNumber((item as Record<string, unknown>)[measure]);
    if (v !== null) {
      sum += v;
      found = true;
    }
  }
  if (found) return sum;
  return rowCount > 0 ? rowCount : null;
}

// ── Shared KPI computation (used by /kpis and /overview) ────────────────────

async function computeExecKpis(
  tenantId: string,
  opts: { branch?: string | null; period?: string; from?: string; to?: string },
): Promise<{ period: string; generatedAt: string; kpis: ExecKpiResult[] }> {
  const period = opts.period ?? "month";
  const codes = EXEC_KPIS.map((k) => k.key);

  // Prefer bi_kpi_definitions joined to bi_kpi_history where a definition
  // exists for the code; otherwise fall back to bi_warehouse_snapshots.
  const defRes = await pool.query(
    `SELECT id, code, unit, thresholds
       FROM bi_kpi_definitions
      WHERE tenant_id = $1 AND is_active = true AND code = ANY($2::text[])`,
    [tenantId, codes],
  );
  const defByCode = new Map<string, { id: string; unit: string | null; thresholds: unknown }>();
  for (const row of defRes.rows) {
    defByCode.set(String(row["code"]), {
      id: String(row["id"]),
      unit: row["unit"] == null ? null : String(row["unit"]),
      thresholds: row["thresholds"],
    });
  }

  const kpis: ExecKpiResult[] = [];
  for (const meta of EXEC_KPIS) {
    let value: number | null = null;
    let prev: number | null = null;
    let unit = meta.unit;
    let thresholds: unknown = null;

    const def = defByCode.get(meta.key);
    if (def) {
      const history = await loadHistory(tenantId, def.id, opts.branch);
      if (history.length > 0) {
        value = history[0]!;
        prev = history.length > 1 ? history[1]! : null;
        if (def.unit) unit = def.unit;
        thresholds = def.thresholds;
      }
    }

    if (value === null) {
      const snapshots = await loadSnapshotWindow(tenantId, meta.dataset, opts);
      if (snapshots.length > 0) {
        value = extractMeasure(snapshots[0]!.data, meta.measure, snapshots[0]!.row_count);
        prev = snapshots.length > 1
          ? extractMeasure(snapshots[1]!.data, meta.measure, snapshots[1]!.row_count)
          : null;
      }
    }

    let status: ExecStatus = "no_data";
    if (value !== null) {
      const band = evaluateThresholds(value, thresholds);
      status = band ?? heuristicStatus(deltaPct(prev, value), meta.higherIsBetter);
    }

    kpis.push({
      key: meta.key,
      label: meta.label,
      value,
      unit,
      trend: { deltaPct: deltaPct(prev, value), direction: directionOf(prev, value) },
      status,
      dataset: meta.dataset,
    });
  }

  return { period, generatedAt: new Date().toISOString(), kpis };
}

// ── Dashboard row → DTO ─────────────────────────────────────────────────────

interface DashboardDto {
  id: string;
  name: string;
  role: string;
  description: string | null;
  widgetCount: number;
  updatedAt: string | null;
  isDefault: boolean;
}

function roleFromTags(tags: unknown): string {
  if (Array.isArray(tags)) {
    for (const tag of tags) {
      if ((EXEC_ROLES as readonly string[]).includes(String(tag))) return String(tag);
    }
  }
  return "exec";
}

function mapDashboardRow(row: Record<string, unknown>): DashboardDto {
  return {
    id: String(row["id"] ?? ""),
    name: String(row["name"] ?? ""),
    role: roleFromTags(row["tags"]),
    description: row["description"] == null ? null : String(row["description"]),
    widgetCount: Array.isArray(row["layout"]) ? (row["layout"] as unknown[]).length : 0,
    updatedAt: row["updated_at"] ? new Date(String(row["updated_at"])).toISOString() : null,
    isDefault: Boolean(row["is_default"]),
  };
}

// ── C-suite dashboard definitions ───────────────────────────────────────────

function widget(
  widgetId: string,
  type: WidgetType,
  title: string,
  col: number,
  row: number,
  w: number,
  h: number,
  settings: { dataset: string; measure: string; kpi: string },
): ExecWidget {
  return { widgetId, type, title, col, row, w, h, settings };
}

const EXEC_DASHBOARDS: Record<ExecRole, { name: string; description: string; widgets: ExecWidget[] }> = {
  ceo: {
    name: "CEO Command Center",
    description: "C-suite strategic overview across revenue, profitability, pipeline, customers, and operations.",
    widgets: [
      widget("ceo-revenue", "kpi", "Revenue", 0, 0, 3, 2, { dataset: "finance_revenue", measure: "total", kpi: "revenue" }),
      widget("ceo-net-profit", "kpi", "Net Profit", 3, 0, 3, 2, { dataset: "finance_profit", measure: "net_profit", kpi: "net_profit" }),
      widget("ceo-pipeline", "kpi", "Sales Pipeline", 6, 0, 3, 2, { dataset: "sales_pipeline", measure: "pipeline_value", kpi: "pipeline" }),
      widget("ceo-cashflow", "kpi", "Operating Cashflow", 9, 0, 3, 2, { dataset: "finance_cashflow", measure: "net_cashflow", kpi: "cashflow" }),
      widget("ceo-customer-growth", "line-chart", "Customer Growth", 0, 2, 6, 3, { dataset: "crm_customers", measure: "customers", kpi: "customer_growth" }),
      widget("ceo-headcount", "gauge", "Headcount", 6, 2, 3, 3, { dataset: "hr_headcount", measure: "employees", kpi: "headcount" }),
      widget("ceo-project-health", "stat-card", "Project Health", 9, 2, 3, 3, { dataset: "projects_health", measure: "health_score", kpi: "project_health" }),
      widget("ceo-ticket-sla", "list", "Ticket SLA Compliance", 0, 5, 6, 3, { dataset: "tickets_sla", measure: "sla_compliance", kpi: "ticket_sla" }),
    ],
  },
  cfo: {
    name: "CFO Command Center",
    description: "Financial command center: revenue, profitability, cashflow, working capital, and cost.",
    widgets: [
      widget("cfo-revenue", "line-chart", "Revenue Trend", 0, 0, 6, 3, { dataset: "finance_revenue", measure: "total", kpi: "revenue" }),
      widget("cfo-net-profit", "bar-chart", "Net Profit", 6, 0, 6, 3, { dataset: "finance_profit", measure: "net_profit", kpi: "net_profit" }),
      widget("cfo-cashflow", "line-chart", "Operating Cashflow", 0, 3, 6, 3, { dataset: "finance_cashflow", measure: "net_cashflow", kpi: "cashflow" }),
      widget("cfo-ar-ap", "donut", "AR / AP", 6, 3, 3, 3, { dataset: "finance_ar_ap", measure: "ar_ap", kpi: "ar_ap" }),
      widget("cfo-payroll", "kpi", "Payroll Cost", 9, 3, 3, 2, { dataset: "hr_payroll", measure: "net_pay", kpi: "payroll_cost" }),
      widget("cfo-inventory", "stat-card", "Inventory Value", 0, 6, 4, 2, { dataset: "inventory_value", measure: "value", kpi: "inventory_value" }),
      widget("cfo-procurement", "stat-card", "Procurement Spend", 4, 6, 4, 2, { dataset: "procurement_spend", measure: "total", kpi: "procurement_spend" }),
      widget("cfo-margin", "gauge", "Gross Margin", 8, 6, 4, 2, { dataset: "finance_margin", measure: "gross_margin", kpi: "gross_margin" }),
    ],
  },
  coo: {
    name: "COO Command Center",
    description: "Operational command center: production efficiency, fulfillment, inventory, and SLA.",
    widgets: [
      widget("coo-efficiency", "gauge", "Production Efficiency", 0, 0, 3, 2, { dataset: "mrp_production", measure: "efficiency", kpi: "production_efficiency" }),
      widget("coo-fulfillment", "kpi", "Order Fulfillment", 3, 0, 3, 2, { dataset: "sales_orders", measure: "fulfilled", kpi: "order_fulfillment" }),
      widget("coo-turnover", "stat-card", "Inventory Turnover", 6, 0, 3, 2, { dataset: "inventory_turnover", measure: "turnover", kpi: "inventory_turnover" }),
      widget("coo-ticket-sla", "kpi", "Ticket SLA", 9, 0, 3, 2, { dataset: "tickets_sla", measure: "sla_compliance", kpi: "ticket_sla" }),
      widget("coo-work-orders", "donut", "Work Order Status", 0, 2, 6, 3, { dataset: "mrp_workorders", measure: "status", kpi: "work_order_status" }),
      widget("coo-order-trend", "bar-chart", "Order Pipeline", 6, 2, 6, 3, { dataset: "sales_orders", measure: "order_value", kpi: "order_fulfillment" }),
      widget("coo-procurement", "list", "Procurement Spend", 0, 5, 6, 3, { dataset: "procurement_spend", measure: "total", kpi: "procurement_spend" }),
      widget("coo-inventory", "table", "Inventory Levels", 6, 5, 6, 3, { dataset: "inventory_value", measure: "value", kpi: "inventory_value" }),
    ],
  },
  cto: {
    name: "CTO Command Center",
    description: "Technology delivery: project health, releases, incidents, and resolution time.",
    widgets: [
      widget("cto-delivery", "kpi", "Project Delivery", 0, 0, 3, 2, { dataset: "projects_health", measure: "health_score", kpi: "project_health" }),
      widget("cto-deployments", "kpi", "Deployments", 3, 0, 3, 2, { dataset: "developer_deployments", measure: "deployments", kpi: "deployments" }),
      widget("cto-incidents", "kpi", "Security Incidents", 6, 0, 3, 2, { dataset: "audit_security", measure: "incidents", kpi: "security_incidents" }),
      widget("cto-resolution", "gauge", "Avg Resolution Time", 9, 0, 3, 2, { dataset: "tickets_resolution", measure: "avg_days", kpi: "avg_resolution_time" }),
      widget("cto-budget", "bar-chart", "Project Budget", 0, 2, 6, 3, { dataset: "projects_budget", measure: "budget_util", kpi: "project_budget" }),
      widget("cto-backlog", "list", "Ticket Backlog", 6, 2, 6, 3, { dataset: "tickets_backlog", measure: "open", kpi: "ticket_backlog" }),
      widget("cto-releases", "table", "Release Board", 0, 5, 6, 3, { dataset: "developer_releases", measure: "release", kpi: "releases" }),
    ],
  },
  ciso: {
    name: "CISO Command Center",
    description: "Security & compliance command center: incidents, risk, and compliance posture.",
    widgets: [
      widget("ciso-incidents", "kpi", "Security Incidents", 0, 0, 3, 2, { dataset: "audit_security", measure: "incidents", kpi: "security_incidents" }),
      widget("ciso-critical", "kpi", "Critical Alerts", 3, 0, 3, 2, { dataset: "audit_critical", measure: "alerts", kpi: "security_alerts" }),
      widget("ciso-compliance", "gauge", "Compliance Score", 6, 0, 3, 2, { dataset: "compliance_score", measure: "score", kpi: "compliance_score" }),
      widget("ciso-risk", "stat-card", "Risk Exposure", 9, 0, 3, 2, { dataset: "compliance_risk", measure: "exposure", kpi: "risk_exposure" }),
      widget("ciso-trend", "line-chart", "Incident Trend", 0, 2, 6, 3, { dataset: "audit_security", measure: "incidents", kpi: "security_incidents" }),
      widget("ciso-status", "table", "Compliance Status", 6, 2, 6, 3, { dataset: "compliance_status", measure: "status", kpi: "compliance_status" }),
    ],
  },
  hr: {
    name: "HR Command Center",
    description: "People command center: headcount, payroll cost, attrition, and hiring pipeline.",
    widgets: [
      widget("hr-headcount", "kpi", "Headcount", 0, 0, 3, 2, { dataset: "hr_headcount", measure: "employees", kpi: "headcount" }),
      widget("hr-payroll", "kpi", "Payroll Cost", 3, 0, 3, 2, { dataset: "hr_payroll", measure: "net_pay", kpi: "payroll_cost" }),
      widget("hr-attrition", "gauge", "Attrition Rate", 6, 0, 3, 2, { dataset: "hr_attrition", measure: "attrition", kpi: "attrition" }),
      widget("hr-open-roles", "list", "Open Roles", 9, 0, 3, 2, { dataset: "hr_openroles", measure: "open_roles", kpi: "open_roles" }),
      widget("hr-headcount-trend", "line-chart", "Headcount Trend", 0, 2, 6, 3, { dataset: "hr_headcount", measure: "employees", kpi: "headcount" }),
      widget("hr-payroll-breakdown", "donut", "Payroll Breakdown", 6, 2, 6, 3, { dataset: "hr_payroll", measure: "net_pay", kpi: "payroll_cost" }),
    ],
  },
  sales: {
    name: "Sales Command Center",
    description: "Revenue engine: pipeline, conversion, win rate, and customer growth.",
    widgets: [
      widget("sales-pipeline", "kpi", "Sales Pipeline", 0, 0, 3, 2, { dataset: "sales_pipeline", measure: "pipeline_value", kpi: "pipeline" }),
      widget("sales-conversion", "kpi", "Conversion Rate", 3, 0, 3, 2, { dataset: "sales_conversion", measure: "conversion_rate", kpi: "sales_conversion" }),
      widget("sales-win-rate", "gauge", "Quote Win Rate", 6, 0, 3, 2, { dataset: "sales_winrate", measure: "win_rate", kpi: "win_rate" }),
      widget("sales-customers", "kpi", "Customer Growth", 9, 0, 3, 2, { dataset: "crm_customers", measure: "customers", kpi: "customer_growth" }),
      widget("sales-pipeline-trend", "line-chart", "Pipeline Trend", 0, 2, 6, 3, { dataset: "sales_pipeline", measure: "pipeline_value", kpi: "pipeline" }),
      widget("sales-funnel", "donut", "Conversion Funnel", 6, 2, 6, 3, { dataset: "sales_conversion", measure: "stage", kpi: "sales_conversion" }),
      widget("sales-opps", "table", "Top Opportunities", 0, 5, 6, 3, { dataset: "sales_pipeline", measure: "pipeline_value", kpi: "pipeline" }),
    ],
  },
  ops: {
    name: "Ops Command Center",
    description: "Operations control room: fulfillment, inventory, and procurement execution.",
    widgets: [
      widget("ops-fulfillment", "kpi", "Order Fulfillment", 0, 0, 3, 2, { dataset: "sales_orders", measure: "fulfilled", kpi: "order_fulfillment" }),
      widget("ops-inventory", "kpi", "Inventory Value", 3, 0, 3, 2, { dataset: "inventory_value", measure: "value", kpi: "inventory_value" }),
      widget("ops-procurement", "kpi", "Procurement Spend", 6, 0, 3, 2, { dataset: "procurement_spend", measure: "total", kpi: "procurement_spend" }),
      widget("ops-ticket-sla", "stat-card", "Ticket SLA", 9, 0, 3, 2, { dataset: "tickets_sla", measure: "sla_compliance", kpi: "ticket_sla" }),
      widget("ops-fulfillment-trend", "line-chart", "Fulfillment Trend", 0, 2, 6, 3, { dataset: "sales_orders", measure: "fulfilled", kpi: "order_fulfillment" }),
      widget("ops-inventory-warehouse", "bar-chart", "Inventory by Warehouse", 6, 2, 6, 3, { dataset: "inventory_value", measure: "value", kpi: "inventory_value" }),
      widget("ops-open-orders", "list", "Open Orders", 0, 5, 6, 3, { dataset: "sales_orders", measure: "open_orders", kpi: "order_fulfillment" }),
    ],
  },
  manufacturing: {
    name: "Manufacturing Command Center",
    description: "Plant command center: production efficiency, inventory, work orders, and downtime.",
    widgets: [
      widget("mfg-efficiency", "kpi", "Production Efficiency", 0, 0, 3, 2, { dataset: "mrp_production", measure: "efficiency", kpi: "production_efficiency" }),
      widget("mfg-inventory", "kpi", "Inventory Value", 3, 0, 3, 2, { dataset: "inventory_value", measure: "value", kpi: "inventory_value" }),
      widget("mfg-work-orders", "donut", "Work Order Status", 6, 0, 3, 2, { dataset: "mrp_workorders", measure: "status", kpi: "work_order_status" }),
      widget("mfg-downtime", "stat-card", "Machine Downtime", 9, 0, 3, 2, { dataset: "mrp_downtime", measure: "downtime", kpi: "downtime" }),
      widget("mfg-efficiency-trend", "line-chart", "Efficiency Trend", 0, 2, 6, 3, { dataset: "mrp_production", measure: "efficiency", kpi: "production_efficiency" }),
      widget("mfg-turnover", "bar-chart", "Inventory Turnover", 6, 2, 6, 3, { dataset: "inventory_turnover", measure: "turnover", kpi: "inventory_turnover" }),
      widget("mfg-work-order-list", "table", "Work Order Board", 0, 5, 6, 3, { dataset: "mrp_workorders", measure: "status", kpi: "work_order_status" }),
    ],
  },
};

// ── Router ──────────────────────────────────────────────────────────────────

const router = Router();

// GET /reports/exec/kpis — headline exec KPI board
router.get("/reports/exec/kpis", requirePermission("reports", "read"), async (req: Request, res: Response) => {
  try {
    const tenantId = requestContext(req).tenantId;
    if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id" });

    const period = (req.query["period"] as string | undefined) ?? "month";
    if (!(PERIODS as readonly string[]).includes(period)) {
      return res.status(400).json({ error: "INVALID_PERIOD", message: `period must be one of ${PERIODS.join("|")}` });
    }
    const from = req.query["from"] as string | undefined;
    const to = req.query["to"] as string | undefined;
    if (from && Number.isNaN(new Date(from).getTime())) {
      return res.status(400).json({ error: "Invalid 'from' date" });
    }
    if (to && Number.isNaN(new Date(to).getTime())) {
      return res.status(400).json({ error: "Invalid 'to' date" });
    }
    const branch = req.query["branch"] as string | undefined;

    const result = await computeExecKpis(tenantId, { branch: branch ?? null, period, from, to });
    return res.json(result);
  } catch (err) {
    console.error("[exec] GET /reports/exec/kpis error:", err);
    return res.status(500).json({ error: "Internal server error" });
  }
});

// GET /reports/exec/dashboards — list seeded C-suite dashboards
router.get(
  "/reports/exec/dashboards",
  requirePermission("reports", "read"),
  async (req: Request, res: Response) => {
    try {
      const ctx = requestContext(req);
      const tenantId = ctx.tenantId;
      if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id" });

      const params: unknown[] = [tenantId, ctx.userId ?? "", JSON.stringify(["exec"])];
      let branchClause = "";
      const branch = req.query["branch"] as string | undefined;
      if (branch) {
        params.push(branch);
        branchClause = ` AND (branch_id = $${params.length} OR branch_id IS NULL)`;
      }

      const result = await pool.query(
        `SELECT id, name, description, visibility, owner_id, branch_id, layout, version, tags, is_default, updated_at
           FROM bi_dashboards
          WHERE tenant_id = $1
            AND (visibility IN ('team','tenant') OR owner_id = $2)
            AND tags @> $3::jsonb${branchClause}
          ORDER BY name ASC`,
        params,
      );

      const dashboards = result.rows.map((row: Record<string, unknown>) => mapDashboardRow(row));
      return res.json({ dashboards });
    } catch (err) {
      console.error("[exec] GET /reports/exec/dashboards error:", err);
      return res.status(500).json({ error: "Internal server error" });
    }
  },
);

// POST /reports/exec/seed — idempotent C-suite dashboard seed (bi_dashboards)
router.post("/reports/exec/seed", requirePermission("reports", "write"), async (req: Request, res: Response) => {
  try {
    const ctx = requestContext(req);
    const tenantId = ctx.tenantId;
    if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id" });

    const body = req.body as Record<string, unknown>;
    const rawRole = typeof body["role"] === "string" ? body["role"].trim() : "";
    let roles: ExecRole[];
    if (!rawRole || rawRole === "all") {
      roles = [...EXEC_ROLES];
    } else if ((EXEC_ROLES as readonly string[]).includes(rawRole)) {
      roles = [rawRole as ExecRole];
    } else {
      return res.status(400).json({ error: "INVALID_ROLE", role: rawRole, allowed: EXEC_ROLES });
    }

    const seeded: { role: string; dashboardId: string; name: string; created: boolean }[] = [];
    for (const role of roles) {      const def = EXEC_DASHBOARDS[role];
      const layoutJson = JSON.stringify(def.widgets);
      const tagsJson = JSON.stringify(["exec", role]);

      const existingRes = await pool.query(
        `SELECT id FROM bi_dashboards WHERE tenant_id = $1 AND name = $2 LIMIT 1`,
        [tenantId, def.name],
      );

      if (existingRes.rows.length > 0) {
        const id = String(existingRes.rows[0]!.id);
        await pool.query(
          `UPDATE bi_dashboards
              SET layout = $1::jsonb, description = $2, tags = $3::jsonb, updated_at = NOW()
            WHERE id = $4 AND tenant_id = $5`,
          [layoutJson, def.description, tagsJson, id, tenantId],
        );
        void writeBiAudit({
          ...ctx,
          action: "update",
          entityType: "dashboard",
          entityId: id,
          entityName: def.name,
          metadata: { role },
        });
        seeded.push({ role, dashboardId: id, name: def.name, created: false });
      } else {
        const insertRes = await pool.query(
          `INSERT INTO bi_dashboards
             (tenant_id, name, description, visibility, owner_id, branch_id, layout, tags, is_favorite, is_default, version)
           VALUES ($1, $2, $3, 'tenant', $4, $5, $6::jsonb, $7::jsonb, false, $8, 1)
           RETURNING id`,
          [
            tenantId,
            def.name,
            def.description,
            ctx.userId ?? tenantId,
            ctx.branchId,
            layoutJson,
            tagsJson,
            role === "ceo",
          ],
        );
        const id = String(insertRes.rows[0]!.id);
        void writeBiAudit({
          ...ctx,
          action: "create",
          entityType: "dashboard",
          entityId: id,
          entityName: def.name,
          metadata: { role },
        });
        seeded.push({ role, dashboardId: id, name: def.name, created: true });
      }
    }

    // Seed the project datasets referenced by exec KPI widgets (idempotent per
    // (tenant_id, code)). Uses the same module allowlist/schema_def shape that
    // warehouse.ts refresh-all expects so snapshots can be materialized.
    const seededDatasets: { code: string; created: boolean }[] = [];
    for (const ds of PROJECT_DATASET_SEEDS) {
      const existingRes = await pool.query(
        `SELECT id, schema_def FROM bi_datasets WHERE tenant_id = $1 AND code = $2 LIMIT 1`,
        [tenantId, ds.code],
      );
      if (existingRes.rows.length > 0) {
        // Re-align the schema_def when the seed definition changes (e.g. the
        // P3.6.4 wave-2 COUNT(*) → AVG(health_score) fix) so existing tenants
        // do not keep materializing row counts for the health/budget measures.
        const existingDef = existingRes.rows[0]?.["schema_def"];
        const nextDef = JSON.stringify(ds.schemaDef);
        if (JSON.stringify(existingDef) !== nextDef) {
          await pool.query(
            `UPDATE bi_datasets
               SET name = $3, schema_def = $4::jsonb, source_object = $5
             WHERE tenant_id = $1 AND code = $2`,
            [tenantId, ds.code, ds.name, nextDef, ds.sourceObject],
          );
        }
        seededDatasets.push({ code: ds.code, created: false });
        continue;
      }
      await pool.query(
        `INSERT INTO bi_datasets
           (tenant_id, code, name, module, schema_def, source_object, refresh_mode, refresh_cron, is_active)
         VALUES ($1, $2, $3, 'projects', $4::jsonb, $5, 'batch', NULL, true)`,
        [tenantId, ds.code, ds.name, JSON.stringify(ds.schemaDef), ds.sourceObject],
      );
      seededDatasets.push({ code: ds.code, created: true });
    }

    return res.json({ seeded, datasets: seededDatasets });
  } catch (err) {
    console.error("[exec] POST /reports/exec/seed error:", err);
    return res.status(500).json({ error: "Internal server error" });
  }
});

// GET /reports/exec/insights — exec AI brief (latest insights + type counts)
router.get("/reports/exec/insights", requirePermission("reports", "read"), async (req: Request, res: Response) => {
  try {
    const tenantId = requestContext(req).tenantId;
    if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id" });

    const [insightsRes, countsRes] = await Promise.all([
      pool.query(
        `SELECT id, insight_type, subject, title, summary, payload, explanation, status, generated_at
           FROM bi_ai_insights
          WHERE tenant_id = $1
          ORDER BY generated_at DESC
          LIMIT 10`,
        [tenantId],
      ),
      pool.query(
        `SELECT insight_type, COUNT(*)::int AS count
           FROM bi_ai_insights
          WHERE tenant_id = $1
          GROUP BY insight_type`,
        [tenantId],
      ),
    ]);

    const counts = { prediction: 0, anomaly: 0, recommendation: 0 };
    for (const row of countsRes.rows) {
      const type = String(row["insight_type"] ?? "");
      if (type === "prediction") counts.prediction = toNumber(row["count"]) ?? 0;
      else if (type === "anomaly") counts.anomaly = toNumber(row["count"]) ?? 0;
      else if (type === "recommendation") counts.recommendation = toNumber(row["count"]) ?? 0;
    }

    return res.json({ insights: insightsRes.rows, counts });
  } catch (err) {
    console.error("[exec] GET /reports/exec/insights error:", err);
    return res.status(500).json({ error: "Internal server error" });
  }
});

// GET /reports/exec/overview — combined single-page exec snapshot
router.get(
  "/reports/exec/overview",
  requirePermission("reports", "read"),
  async (req: Request, res: Response) => {
    try {
      const tenantId = requestContext(req).tenantId;
      if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id" });

      const branch = req.query["branch"] as string | undefined;
      const kpis = await computeExecKpis(tenantId, { branch: branch ?? null, period: "month" });

      const params: unknown[] = [tenantId, JSON.stringify(["exec"])];
      let branchClause = "";
      if (branch) {
        params.push(branch);
        branchClause = ` AND (branch_id = $${params.length} OR branch_id IS NULL)`;
      }
      const dashRes = await pool.query(
        `SELECT id, name, description, visibility, owner_id, branch_id, layout, version, tags, is_default, updated_at
           FROM bi_dashboards
          WHERE tenant_id = $1
            AND visibility IN ('team','tenant')
            AND tags @> $2::jsonb${branchClause}
          ORDER BY name ASC
          LIMIT 5`,
        params,
      );

      const [insightsRes, freshRes] = await Promise.all([
        pool.query(
          `SELECT id, insight_type, subject, title, summary, status, generated_at
             FROM bi_ai_insights
            WHERE tenant_id = $1
            ORDER BY generated_at DESC
            LIMIT 3`,
          [tenantId],
        ),
        pool.query(
          `SELECT MIN(refreshed_at) AS oldest, MAX(refreshed_at) AS latest
             FROM bi_warehouse_snapshots
            WHERE tenant_id = $1`,
          [tenantId],
        ),
      ]);

      const freshness = (freshRes.rows[0] ?? {}) as Record<string, unknown>;
      return res.json({
        ...kpis,
        dashboards: dashRes.rows.map((row: Record<string, unknown>) => mapDashboardRow(row)),
        insights: insightsRes.rows,
        dataFreshness: {
          oldestSnapshot: freshness["oldest"] ? new Date(String(freshness["oldest"])).toISOString() : null,
          latestSnapshot: freshness["latest"] ? new Date(String(freshness["latest"])).toISOString() : null,
        },
      });
    } catch (err) {
      console.error("[exec] GET /reports/exec/overview error:", err);
      return res.status(500).json({ error: "Internal server error" });
    }
  },
);

export default router;
