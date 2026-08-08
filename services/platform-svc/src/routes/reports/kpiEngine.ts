/**
 * KPI Engine — declarative KPI definitions, evaluation and threshold alerts.
 *
 * Owns the bi_kpi_definitions / bi_kpi_history / bi_kpi_alerts lifecycle:
 *   - KPI definition CRUD (tenant-scoped, soft-delete, versioned)
 *   - A real calculation engine (aggregates, ratio/percentage, growth, rolling/
 *     moving, trend, yoy/mom/qoq, cross_module, safe custom expressions)
 *   - Threshold alert evaluation that writes to bi_audit_log (entityType 'kpi',
 *     action 'alert') with workflow_trigger surfaced in the audit metadata.
 *
 * Security invariants:
 *   - NEVER interpolate user input into SQL. Identifiers are validated against
 *     an allowlist + `sanitizeIdentifier` (mirrors customReports.ts).
 *   - Every route is tenant-scoped; reads gate on requirePermission("reports",
 *     "read"), mutations on requirePermission("reports", "write").
 *   - Every mutating route writes a bi_audit_log entry via writeBiAudit.
 *
 * Mounted by the CTO — this file does NOT register itself in the app.
 */

import { Router, Request, Response } from "express";
import { pool } from "../../db.js";
import { requirePermission } from "@Opseron/shared/middleware/requirePermission.js";
import { writeBiAudit, requestContext, type BiAction } from "./biAudit.js";
import { computeKpiValue } from "../../kpi/kpiComputation.js";
import { ALL_KPI_METRICS } from "../../kpi/kpiVisibility.js";
import type { BiKpiDefinition } from "@workspace/db/schema";

const router = Router();

// ════════════════════════════════════════════════════════════════════════════
// Constants — metric catalog + calculation types (drive the definition form)
// ════════════════════════════════════════════════════════════════════════════

const METRIC_LABELS: Record<string, { label: string; category: string; description: string }> = {
  revenue:             { label: "Revenue",             category: "finance",     description: "Recognized revenue over the period" },
  cashflow:            { label: "Cashflow",            category: "finance",     description: "Net cash movement over the period" },
  accounts_receivable: { label: "Accounts Receivable", category: "finance",     description: "Outstanding customer receivables" },
  accounts_payable:    { label: "Accounts Payable",    category: "finance",     description: "Outstanding supplier payables" },
  gross_margin:        { label: "Gross Margin",        category: "finance",     description: "Revenue minus COGS over revenue" },
  net_profit:          { label: "Net Profit",          category: "finance",     description: "Net income after all expenses" },
  pipeline:            { label: "Pipeline Value",      category: "sales",       description: "Total estimated value of open opportunities" },
  pipeline_value:      { label: "Pipeline Value (weighted)", category: "sales", description: "Total estimated value of open opportunities" },
  quote_win_rate:      { label: "Quote Win Rate",      category: "sales",       description: "Accepted quotes over decided quotes" },
  lead_conversion:     { label: "Lead Conversion",     category: "sales",       description: "Leads converted to opportunities and won deals" },
  inventory_turnover:  { label: "Inventory Turnover",  category: "operations",  description: "COGS divided by average on-hand value" },
  order_fulfillment:   { label: "Order Fulfillment",   category: "operations",  description: "Orders fulfilled on time" },
  ticket_sla:          { label: "Ticket SLA",          category: "operations",  description: "Resolved tickets meeting their SLA" },
  project_delivery:    { label: "Project Delivery",    category: "operations",  description: "Projects completed on or before target" },
};

// Metrics computeKpiValue can resolve (kpiComputation.ts dispatcher).
const NAMED_METRIC_SUPPORTED = new Set<string>([
  "revenue", "pipeline", "pipeline_value", "cashflow",
  "accounts_receivable", "accounts_payable", "quote_win_rate",
  "lead_conversion", "inventory_turnover", "ticket_sla",
]);

const CALCULATION_TYPES: Array<{ key: string; label: string; description: string }> = [
  { key: "sum",         label: "Sum",         description: "Sum of a field across matching rows" },
  { key: "average",     label: "Average",     description: "Average of a field across matching rows" },
  { key: "count",       label: "Count",       description: "Count of matching rows (or non-null field)" },
  { key: "min",         label: "Minimum",     description: "Minimum of a field across matching rows" },
  { key: "max",         label: "Maximum",     description: "Maximum of a field across matching rows" },
  { key: "ratio",       label: "Ratio",       description: "Numerator expression divided by denominator expression" },
  { key: "percentage",  label: "Percentage",  description: "Ratio multiplied by 100" },
  { key: "growth",      label: "Growth",      description: "(current − previousPeriod) / previousPeriod" },
  { key: "rolling",     label: "Rolling",     description: "Average of the last N history values" },
  { key: "moving",      label: "Moving",      description: "Alias of rolling — average of the last N history values" },
  { key: "trend",       label: "Trend",       description: "Linear regression slope over a history window" },
  { key: "yoy",         label: "Year over Year", description: "Compare value to the same period 12 months ago" },
  { key: "mom",         label: "Month over Month", description: "Compare value to the previous month" },
  { key: "qoq",         label: "Quarter over Quarter", description: "Compare value to the previous quarter" },
  { key: "custom",      label: "Custom expression", description: "Safe arithmetic expression over named metrics" },
  { key: "cross_module", label: "Cross-module combine", description: "Combine named metrics from different modules (add/subtract/multiply/divide)" },
];

const CALCULATION_TYPE_KEYS = new Set(CALCULATION_TYPES.map((c) => c.key));

const THRESHOLD_LEVELS = new Set(["warning", "critical"]);
const THRESHOLD_OPERATORS = new Set(["lt", "gt", "lte", "gte", "eq", "neq"]);
const CROSS_MODULE_OPS = new Set(["add", "subtract", "multiply", "divide"]);

// ── Source object → table mapping (mirrors customReports.ts) ──────────────
const SOURCE_OBJECT_MAP: Record<string, string> = {
  leads: "leads",
  opportunities: "opportunities",
  accounts: "crm_accounts",
  contacts: "crm_contacts",
  tickets: "tickets",
  orders: "commerce_orders",
  invoices: "commerce_invoices",
  employees: "hr_employees",
  payroll_runs: "hr_payroll_runs",
};

// ── Allowed fields per source object (SQL-injection allowlist) ─────────────
const ALLOWED_FIELDS: Record<string, string[]> = {
  leads: [
    "id", "tenant_id", "first_name", "last_name", "email", "phone",
    "company", "status", "source", "industry", "company_size",
    "assigned_to_id", "created_at", "updated_at",
  ],
  opportunities: [
    "id", "tenant_id", "title", "stage", "estimated_value", "currency",
    "probability", "close_date", "account_id", "assigned_to_id",
    "forecast_category", "close_probability", "created_at", "updated_at",
  ],
  accounts: [
    "id", "tenant_id", "company_name", "industry", "website", "phone",
    "email", "country", "city", "owner_id", "territory_id",
    "annual_revenue", "employee_count", "status", "created_at", "updated_at",
  ],
  contacts: [
    "id", "tenant_id", "first_name", "last_name", "email", "phone",
    "job_title", "department", "account_id", "owner_id",
    "created_at", "updated_at",
  ],
  tickets: [
    "id", "tenant_id", "title", "status", "priority", "category",
    "account_id", "assigned_to_id", "sla_breached", "resolved_at",
    "created_at", "updated_at",
  ],
  orders: [
    "id", "tenant_id", "order_number", "status", "customer_id",
    "total_amount", "currency", "order_date", "delivery_date",
    "created_at", "updated_at",
  ],
  invoices: [
    "id", "tenant_id", "invoice_number", "status", "customer_id",
    "total_amount", "currency", "due_date", "paid_at",
    "created_at", "updated_at",
  ],
  employees: [
    "id", "tenant_id", "first_name", "last_name", "email", "job_title",
    "department_id", "employment_type", "status", "hire_date",
    "created_at", "updated_at",
  ],
  payroll_runs: [
    "id", "tenant_id", "period_start", "period_end", "status",
    "total_gross", "total_net", "currency", "processed_at",
    "created_at", "updated_at",
  ],
};

// ════════════════════════════════════════════════════════════════════════════
// Types
// ════════════════════════════════════════════════════════════════════════════

type FilterOperator =
  | "eq" | "neq" | "gt" | "lt" | "gte" | "lte"
  | "contains" | "in" | "between" | "is_null" | "is_not_null";

interface ReportFilter {
  field: string;
  operator: FilterOperator;
  value?: unknown;
}

interface AggregateFormula {
  sourceObject?: string;
  field?: string;
  filters?: ReportFilter[];
}

interface ComputeContext {
  tenantId: string;
  branchId: string | null;
  kpiId: string;
  periodStart: Date;
  periodEnd: Date;
}

// ════════════════════════════════════════════════════════════════════════════
// Utilities
// ════════════════════════════════════════════════════════════════════════════

function queryParam(req: Request, key: string): string | undefined {
  const v = req.query[key];
  if (typeof v === "string") return v;
  if (Array.isArray(v)) {
    const s = v[0];
    return typeof s === "string" ? s : undefined;
  }
  return undefined;
}

function routeParam(req: Request, key: string): string {
  const v = req.params[key];
  return Array.isArray(v) ? (v[0] ?? "") : (v ?? "");
}

function sanitizeIdentifier(name: string): string {
  if (!/^[a-z_][a-z0-9_]*$/i.test(name)) {
    throw new Error(`Invalid identifier: ${name}`);
  }
  return `"${name}"`;
}

/** Build a parameterized WHERE clause from filters (tenant always scoped). */
function buildWhereClause(
  filters: ReportFilter[],
  allowedFields: string[],
  params: unknown[],
  tenantId: string,
): string {
  const conditions: string[] = [`tenant_id = $${params.push(tenantId)}`];

  for (const filter of filters) {
    if (!allowedFields.includes(filter.field)) {
      throw new Error(`Field not allowed: ${filter.field}`);
    }
    const col = sanitizeIdentifier(filter.field);

    switch (filter.operator) {
      case "eq":
        conditions.push(`${col} = $${params.push(filter.value)}`);
        break;
      case "neq":
        conditions.push(`${col} != $${params.push(filter.value)}`);
        break;
      case "gt":
        conditions.push(`${col} > $${params.push(filter.value)}`);
        break;
      case "lt":
        conditions.push(`${col} < $${params.push(filter.value)}`);
        break;
      case "gte":
        conditions.push(`${col} >= $${params.push(filter.value)}`);
        break;
      case "lte":
        conditions.push(`${col} <= $${params.push(filter.value)}`);
        break;
      case "contains":
        conditions.push(`${col}::text ILIKE $${params.push(`%${filter.value}%`)}`);
        break;
      case "in": {
        if (!Array.isArray(filter.value) || filter.value.length === 0) break;
        const placeholders = filter.value.map((v) => `$${params.push(v)}`).join(", ");
        conditions.push(`${col} IN (${placeholders})`);
        break;
      }
      case "between": {
        if (!Array.isArray(filter.value) || filter.value.length !== 2) break;
        conditions.push(
          `${col} BETWEEN $${params.push(filter.value[0])} AND $${params.push(filter.value[1])}`,
        );
        break;
      }
      case "is_null":
        conditions.push(`${col} IS NULL`);
        break;
      case "is_not_null":
        conditions.push(`${col} IS NOT NULL`);
        break;
      default:
        throw new Error(`Unknown operator: ${(filter as ReportFilter).operator}`);
    }
  }

  return conditions.join(" AND ");
}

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

/** Resolve ?period=day|week|month|quarter|year into a [start, end] window. */
function resolvePeriod(period?: string, now = new Date()): { start: Date; end: Date } {
  const p = (period ?? "month").toLowerCase();
  const start = new Date(now);
  const end = new Date(now);
  switch (p) {
    case "day":
      start.setHours(0, 0, 0, 0);
      end.setHours(23, 59, 59, 999);
      break;
    case "week": {
      const day = start.getDay();
      start.setDate(start.getDate() - ((day + 6) % 7));
      start.setHours(0, 0, 0, 0);
      end.setDate(start.getDate() + 6);
      end.setHours(23, 59, 59, 999);
      break;
    }
    case "quarter": {
      const qStart = Math.floor(start.getMonth() / 3) * 3;
      start.setMonth(qStart, 1);
      start.setHours(0, 0, 0, 0);
      end.setMonth(qStart + 3, 0);
      end.setHours(23, 59, 59, 999);
      break;
    }
    case "year":
      start.setMonth(0, 1);
      start.setHours(0, 0, 0, 0);
      end.setMonth(11, 31);
      end.setHours(23, 59, 59, 999);
      break;
    default: {
      start.setDate(1);
      start.setHours(0, 0, 0, 0);
      end.setMonth(start.getMonth() + 1, 0);
      end.setHours(23, 59, 59, 999);
    }
  }
  return { start, end };
}

function shiftDate(date: Date, amount: number, unit: "month" | "quarter" | "year"): Date {
  const d = new Date(date);
  if (unit === "year") d.setFullYear(d.getFullYear() - amount);
  else if (unit === "quarter") d.setMonth(d.getMonth() - amount * 3);
  else d.setMonth(d.getMonth() - amount);
  return d;
}

function matchesThreshold(value: number, operator: string, threshold: number): boolean {
  switch (operator) {
    case "lt": return value < threshold;
    case "gt": return value > threshold;
    case "lte": return value <= threshold;
    case "gte": return value >= threshold;
    case "eq": return value === threshold;
    case "neq": return value !== threshold;
    default: return false;
  }
}

function linearSlope(values: number[]): number {
  const n = values.length;
  if (n < 2) return 0;
  const xs = values.map((_, i) => i);
  const meanX = xs.reduce((a, b) => a + b, 0) / n;
  const meanY = values.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i++) {
    num += (xs[i]! - meanX) * (values[i]! - meanY);
    den += (xs[i]! - meanX) ** 2;
  }
  return den === 0 ? 0 : num / den;
}

function average(values: number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

/**
 * Safe arithmetic evaluator — NO eval() of raw user strings.
 * Tokenizes and parses a restricted grammar (digits, identifiers,
 * + - * / parentheses and a decimal point), then resolves identifiers
 * through the supplied resolver.
 */
function safeEvalExpression(
  expression: string,
  resolve: (ident: string) => number,
): number | null {
  const cleaned = expression.replace(/\s+/g, "");
  if (!cleaned || cleaned.length > 1000) return null;
  if (!/^[A-Za-z0-9_+\-*/().]+$/.test(cleaned)) return null;

  const tokenRe = /(\d+\.?\d*|[a-zA-Z_][a-zA-Z0-9_]*|[+\-*/()])/g;
  const tokens: Array<{ type: "num" | "ident" | "op" | "lparen" | "rparen"; value: string }> = [];
  let m: RegExpExecArray | null;
  let lastEnd = 0;
  while ((m = tokenRe.exec(cleaned)) !== null) {
    if (m.index > lastEnd) return null; // stray char (e.g. a lone '.')
    const tok = m[0];
    if (/^\d/.test(tok)) tokens.push({ type: "num", value: tok });
    else if (/^[a-zA-Z_]/.test(tok)) tokens.push({ type: "ident", value: tok });
    else if (tok === "(") tokens.push({ type: "lparen", value: tok });
    else if (tok === ")") tokens.push({ type: "rparen", value: tok });
    else tokens.push({ type: "op", value: tok });
    lastEnd = m.index + tok.length;
  }
  if (lastEnd !== cleaned.length) return null;

  let pos = 0;
  const peek = (): { type: "num" | "ident" | "op" | "lparen" | "rparen"; value: string } | undefined => tokens[pos];
  const next = (): { type: "num" | "ident" | "op" | "lparen" | "rparen"; value: string } | undefined => tokens[pos++];

  const parsePrimary = (): number => {
    const t = next();
    if (!t) throw new Error("unexpected end of expression");
    if (t.type === "num") return parseFloat(t.value);
    if (t.type === "ident") return resolve(t.value);
    if (t.type === "lparen") {
      const v = parseExpr();
      const close = next();
      if (!close || close.type !== "rparen") throw new Error("missing ')'");
      return v;
    }
    if (t.type === "op" && (t.value === "-" || t.value === "+")) {
      const v = parsePrimary();
      return t.value === "-" ? -v : v;
    }
    throw new Error("unexpected token");
  };

  const parseMul = (): number => {
    let v = parsePrimary();
    for (;;) {
      const p = peek();
      if (!p || p.type !== "op" || (p.value !== "*" && p.value !== "/")) break;
      next();
      const rhs = parsePrimary();
      v = p.value === "*" ? v * rhs : rhs === 0 ? 0 : v / rhs;
    }
    return v;
  };

  const parseExpr = (): number => {
    let v = parseMul();
    for (;;) {
      const p = peek();
      if (!p || p.type !== "op" || (p.value !== "+" && p.value !== "-")) break;
      next();
      const rhs = parseMul();
      v = p.value === "+" ? v + rhs : v - rhs;
    }
    return v;
  };

  try {
    return parseExpr();
  } catch {
    return null;
  }
}

/** Extract identifiers referenced in a custom expression. */
function extractIdentifiers(expression: string): Set<string> {
  const set = new Set<string>();
  const re = /[A-Za-z_][A-Za-z0-9_]*/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(expression)) !== null) set.add(m[0]);
  return set;
}

/** Bounded-concurrency map — runs at most `limit` async workers at a time. */
async function mapLimit<T>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<void>,
): Promise<{ ok: number; fail: number }> {
  let idx = 0;
  let ok = 0;
  let fail = 0;
  const worker = async (): Promise<void> => {
    while (idx < items.length) {
      const item = items[idx++];
      try {
        await fn(item!);
        ok++;
      } catch {
        fail++;
      }
    }
  };
  const workers = Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, () => worker());
  await Promise.all(workers);
  return { ok, fail };
}

// ════════════════════════════════════════════════════════════════════════════
// Calculation engine
// ════════════════════════════════════════════════════════════════════════════

async function computeNamedMetric(metric: string, tenantId: string): Promise<number> {
  const kpi = await computeKpiValue(metric, tenantId);
  return kpi?.value ?? 0;
}

/**
 * Aggregate with an explicit SQL aggregate function. `aggName` is one of
 * SUM | AVG | COUNT | MIN | MAX — never derived from user input.
 */
async function computeAggregate(
  aggName: "SUM" | "AVG" | "COUNT" | "MIN" | "MAX",
  formula: AggregateFormula,
  tenantId: string,
): Promise<number> {
  const sourceObject = formula.sourceObject;
  const tableName = sourceObject ? SOURCE_OBJECT_MAP[sourceObject] : undefined;
  if (!sourceObject || !tableName) throw new Error("Formula requires a valid sourceObject");
  const allowedFields = ALLOWED_FIELDS[sourceObject] ?? [];

  let selectExpr: string;
  if (aggName === "COUNT" && (!formula.field || formula.field === "*")) {
    selectExpr = "COUNT(*)";
  } else {
    if (!formula.field || !allowedFields.includes(formula.field)) {
      throw new Error(`Invalid or missing field for aggregate`);
    }
    selectExpr = `${aggName}(${sanitizeIdentifier(formula.field)})`;
  }

  const params: unknown[] = [];
  let whereClause: string;
  try {
    whereClause = buildWhereClause(formula.filters ?? [], allowedFields, params, tenantId);
  } catch (err) {
    throw new Error(`Invalid filter: ${(err as Error).message}`, { cause: err });
  }

  const sql = `SELECT ${selectExpr}::float AS value FROM ${sanitizeIdentifier(tableName)} WHERE ${whereClause}`;
  const result = await pool.query(sql, params);
  const raw = result.rows[0]?.value;
  return raw === null || raw === undefined ? 0 : parseNumeric(raw);
}

/** Resolve a sub-expression: either a named metric or an aggregate formula. */
async function resolveSubFormula(sub: unknown, ctx: ComputeContext): Promise<number> {
  if (!sub || typeof sub !== "object") throw new Error("Invalid formula sub-expression");
  const s = sub as Record<string, unknown>;
  if (typeof s.metric === "string") return computeNamedMetric(s.metric, ctx.tenantId);
  return computeAggregate("SUM", sub as AggregateFormula, ctx.tenantId);
}

/** Aggregate helper used by the main dispatch (uses calculationType). */
async function aggregateForType(
  calculationType: string,
  formula: AggregateFormula,
  ctx: ComputeContext,
): Promise<number> {
  const fnMap: Record<string, "SUM" | "AVG" | "COUNT" | "MIN" | "MAX"> = {
    sum: "SUM",
    average: "AVG",
    count: "COUNT",
    min: "MIN",
    max: "MAX",
  };
  const fn = fnMap[calculationType];
  if (!fn) throw new Error(`Unsupported aggregate calculation type: ${calculationType}`);
  return computeAggregate(fn, formula, ctx.tenantId);
}

/** Last N history values (ascending by period). */
async function getHistoryWindow(def: BiKpiDefinition, ctx: ComputeContext, n: number): Promise<number[]> {
  const params: unknown[] = [def.id, ctx.tenantId];
  let branchClause = "";
  if (ctx.branchId) {
    params.push(ctx.branchId);
    branchClause = ` AND branch_id = $${params.length}`;
  }
  params.push(Math.max(1, n));
  const result = await pool.query(
    `SELECT value::float AS value
     FROM bi_kpi_history
     WHERE kpi_id = $1 AND tenant_id = $2${branchClause}
     ORDER BY COALESCE(period_start, computed_at) DESC
     LIMIT $${params.length}`,
    params,
  );
  return result.rows.map((r: { value: unknown }) => parseNumeric(r.value)).reverse();
}

/** Most recent history value strictly before the current period start. */
async function getPreviousPeriodValue(def: BiKpiDefinition, ctx: ComputeContext): Promise<number | null> {
  const result = await pool.query(
    `SELECT value::float AS value
     FROM bi_kpi_history
     WHERE kpi_id = $1 AND tenant_id = $2
       AND period_start IS NOT NULL AND period_start < $3
     ORDER BY period_start DESC LIMIT 1`,
    [def.id, ctx.tenantId, ctx.periodStart],
  );
  const row = result.rows[0];
  return row ? parseNumeric(row.value) : null;
}

/** Latest history value at or before a target date (for yoy/mom/qoq). */
async function getHistoryValueAt(
  def: BiKpiDefinition,
  ctx: ComputeContext,
  target: Date,
): Promise<number | null> {
  const result = await pool.query(
    `SELECT value::float AS value
     FROM bi_kpi_history
     WHERE kpi_id = $1 AND tenant_id = $2
       AND period_start IS NOT NULL AND period_start <= $3
     ORDER BY period_start DESC LIMIT 1`,
    [def.id, ctx.tenantId, target],
  );
  const row = result.rows[0];
  return row ? parseNumeric(row.value) : null;
}

/**
 * Period-over-period comparison (growth/yoy/mom/qoq):
 * current is computed from the base formula; previous is the most recent
 * history snapshot at the comparison target. Returns the relative change.
 */
async function periodComparison(
  def: BiKpiDefinition,
  ctx: ComputeContext,
  amount: number,
  unit: "month" | "quarter" | "year",
): Promise<number> {
  const formula = (def.formula ?? {}) as Record<string, unknown>;
  const current =
    typeof formula.metric === "string"
      ? await computeNamedMetric(formula.metric, ctx.tenantId)
      : await aggregateForType("sum", formula as AggregateFormula, ctx);

  const target = shiftDate(ctx.periodStart, amount, unit);
  const previous = await getHistoryValueAt(def, ctx, target);

  if (previous === null || previous === 0) return 0;
  return (current - previous) / previous;
}

/**
 * Compute the current value for a KPI definition.
 * Returns the numeric value plus the currency the computation surfaced
 * (for named-metric delegation this is the owning service's currency).
 */
async function computeDefinitionValue(
  def: BiKpiDefinition,
  ctx: ComputeContext,
): Promise<{ value: number; currency?: string }> {
  const formula = (def.formula ?? {}) as Record<string, unknown>;
  const metric = typeof formula.metric === "string" ? formula.metric : undefined;

  // Named-metric delegation (kpiComputation.ts).
  if (metric && NAMED_METRIC_SUPPORTED.has(metric)) {
    const kpi = await computeKpiValue(metric, ctx.tenantId);
    if (!kpi) throw new Error(`Metric '${metric}' returned no value`);
    return { value: kpi.value, currency: kpi.currency };
  }

  switch (def.calculationType) {
    case "sum":
    case "average":
    case "count":
    case "min":
    case "max":
      return { value: await aggregateForType(def.calculationType, formula as AggregateFormula, ctx) };

    case "ratio": {
      const numerator = await resolveSubFormula(formula.numerator, ctx);
      const denominator = await resolveSubFormula(formula.denominator, ctx);
      return { value: denominator === 0 ? 0 : numerator / denominator };
    }

    case "percentage": {
      if (formula.numerator !== undefined && formula.denominator !== undefined) {
        const numerator = await resolveSubFormula(formula.numerator, ctx);
        const denominator = await resolveSubFormula(formula.denominator, ctx);
        return { value: denominator === 0 ? 0 : (numerator / denominator) * 100 };
      }
      if (metric) {
        const v = await computeNamedMetric(metric, ctx.tenantId);
        return { value: v * 100 };
      }
      return { value: 0 };
    }

    case "growth": {
      const current =
        metric ? await computeNamedMetric(metric, ctx.tenantId)
        : await aggregateForType("sum", formula as AggregateFormula, ctx);
      const previous = await getPreviousPeriodValue(def, ctx);
      if (previous === null || previous === 0) return { value: 0 };
      return { value: (current - previous) / previous };
    }

    case "rolling":
    case "moving": {
      const window = parseNumeric(formula.window) > 0 ? Math.floor(parseNumeric(formula.window)) : 3;
      const values = await getHistoryWindow(def, ctx, window);
      return { value: values.length === 0 ? 0 : average(values) };
    }

    case "trend": {
      const window = parseNumeric(formula.window) > 0 ? Math.floor(parseNumeric(formula.window)) : 12;
      const values = await getHistoryWindow(def, ctx, window);
      return { value: linearSlope(values) };
    }

    case "yoy":
      return { value: await periodComparison(def, ctx, 1, "year") };
    case "mom":
      return { value: await periodComparison(def, ctx, 1, "month") };
    case "qoq":
      return { value: await periodComparison(def, ctx, 1, "quarter") };

    case "cross_module": {
      const metrics = Array.isArray(formula.metrics)
        ? formula.metrics.filter((m): m is string => typeof m === "string")
        : [];
      const op = typeof formula.op === "string" && CROSS_MODULE_OPS.has(formula.op) ? formula.op : "add";
      let acc = 0;
      let first = true;
      for (const m of metrics) {
        const v = await computeNamedMetric(m, ctx.tenantId);
        if (first) { acc = v; first = false; }
        else if (op === "add") acc += v;
        else if (op === "subtract") acc -= v;
        else if (op === "multiply") acc *= v;
        else if (op === "divide") acc = v === 0 ? 0 : acc / v;
      }
      return { value: acc };
    }

    case "custom": {
      const expression = typeof formula.expression === "string" ? formula.expression : "";
      if (!expression) return { value: 0 };
      const identifiers = extractIdentifiers(expression);
      const resolved = new Map<string, number>();
      await Promise.all(
        [...identifiers].map(async (id) => {
          resolved.set(id, await computeNamedMetric(id, ctx.tenantId));
        }),
      );
      const value = safeEvalExpression(expression, (id) => resolved.get(id) ?? 0);
      return { value: value ?? 0 };
    }

    default:
      throw new Error(`Unsupported calculation type: ${def.calculationType}`);
  }
}

// ════════════════════════════════════════════════════════════════════════════
// Alert evaluation
// ════════════════════════════════════════════════════════════════════════════

interface FiredAlert {
  id: string;
  level: string;
  operator: string;
  threshold: number;
  workflowTrigger: string | null;
}

/**
 * Load enabled alerts for a KPI, fire those matching the threshold, and record
 * a bi_audit_log entry (entityType 'kpi', action 'alert'). The workflow_trigger
 * name is included in the audit metadata so the workflow engine can pick it up.
 */
export async function evaluateAlertsForKpi(
  tenantId: string,
  kpiId: string,
  value: number,
  meta: { kpiName?: string; currency?: string | null; branchId?: string | null; userId?: string | null } = {},
): Promise<FiredAlert[]> {
  const result = await pool.query(
    `SELECT id, level, operator, threshold::float AS threshold, workflow_trigger
     FROM bi_kpi_alerts
     WHERE tenant_id = $1 AND kpi_id = $2 AND is_enabled = true`,
    [tenantId, kpiId],
  );

  const fired: FiredAlert[] = [];
  for (const row of result.rows as Array<{
    id: string;
    level: string;
    operator: string;
    threshold: number;
    workflow_trigger: string | null;
  }>) {
    const threshold = parseNumeric(row.threshold);
    if (!matchesThreshold(value, row.operator, threshold)) continue;

    await pool.query(
      `UPDATE bi_kpi_alerts
       SET trigger_count = trigger_count + 1, last_triggered_at = NOW()
       WHERE id = $1 AND tenant_id = $2`,
      [row.id, tenantId],
    ).catch((err: unknown) => {
      console.error("[kpi-engine] alert trigger update failed:", err);
    });

    await writeBiAudit({
      tenantId,
      userId: meta.userId ?? null,
      action: "alert" as BiAction,
      entityType: "kpi",
      entityId: kpiId,
      entityName: meta.kpiName ?? null,
      branchId: meta.branchId ?? null,
      metadata: {
        alertId: row.id,
        level: row.level,
        operator: row.operator,
        threshold,
        value,
        currency: meta.currency ?? null,
        workflowTrigger: row.workflow_trigger ?? null,
      },
    });

    fired.push({
      id: row.id,
      level: row.level,
      operator: row.operator,
      threshold,
      workflowTrigger: row.workflow_trigger ?? null,
    });
  }

  return fired;
}

// ════════════════════════════════════════════════════════════════════════════
// Validation helpers
// ════════════════════════════════════════════════════════════════════════════

/** Validate thresholds shape: [{level, operator, value}]. Returns error or null. */
function validateThresholds(thresholds: unknown): string | null {
  if (thresholds === undefined || thresholds === null) return null;
  if (!Array.isArray(thresholds)) return "thresholds must be an array";
  for (const t of thresholds as unknown[]) {
    if (!t || typeof t !== "object") return "each threshold must be an object";
    const th = t as Record<string, unknown>;
    if (typeof th.level !== "string" || !THRESHOLD_LEVELS.has(th.level)) {
      return `invalid threshold level: ${String(th.level)}`;
    }
    if (typeof th.operator !== "string" || !THRESHOLD_OPERATORS.has(th.operator)) {
      return `invalid threshold operator: ${String(th.operator)}`;
    }
    if (typeof th.value !== "number" || !Number.isFinite(th.value)) {
      return "threshold value must be a finite number";
    }
  }
  return null;
}

/** Validate an alert rule body. Returns error string or null. */
function validateAlertBody(body: Record<string, unknown>): string | null {
  if (body.level !== undefined && (typeof body.level !== "string" || !THRESHOLD_LEVELS.has(body.level))) {
    return "level must be 'warning' or 'critical'";
  }
  if (body.operator !== undefined && (typeof body.operator !== "string" || !THRESHOLD_OPERATORS.has(body.operator))) {
    return "operator must be one of lt, gt, lte, gte, eq, neq";
  }
  if (body.threshold === undefined || typeof body.threshold !== "number" || !Number.isFinite(body.threshold)) {
    return "threshold must be a finite number";
  }
  if (body.notify_emails !== undefined) {
    if (!Array.isArray(body.notify_emails)) return "notify_emails must be an array of emails";
    for (const e of body.notify_emails) {
      if (typeof e !== "string") return "notify_emails must contain only strings";
    }
  }
  if (body.workflow_trigger !== undefined && body.workflow_trigger !== null && typeof body.workflow_trigger !== "string") {
    return "workflow_trigger must be a string or null";
  }
  if (body.is_enabled !== undefined && typeof body.is_enabled !== "boolean") {
    return "is_enabled must be a boolean";
  }
  return null;
}

/** Load a tenant-scoped KPI definition or null. */
async function fetchDefinition(id: string, tenantId: string): Promise<BiKpiDefinition | null> {
  const result = await pool.query(
    `SELECT * FROM bi_kpi_definitions WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
    [id, tenantId],
  );
  return (result.rows[0] as BiKpiDefinition | undefined) ?? null;
}

// ════════════════════════════════════════════════════════════════════════════
// KPI definition management
// ════════════════════════════════════════════════════════════════════════════

// GET /reports/kpis/catalog — built-in metric catalog + calculation types
router.get(
  "/reports/kpis/catalog",
  requirePermission("reports", "read"),
  (_req: Request, res: Response) => {
    const metrics = ALL_KPI_METRICS.map((m) => {
      const meta = METRIC_LABELS[m] ?? { label: m.replace(/_/g, " "), category: "custom", description: "" };
      return {
        key: m,
        label: meta.label,
        category: meta.category,
        description: meta.description,
        computable: NAMED_METRIC_SUPPORTED.has(m),
      };
    });
    return res.json({
      metrics,
      calculationTypes: CALCULATION_TYPES,
      sourceObjects: Object.entries(ALLOWED_FIELDS).map(([key, fields]) => ({
        key,
        fields,
      })),
      filterOperators: ["eq", "neq", "gt", "lt", "gte", "lte", "contains", "in", "between", "is_null", "is_not_null"],
      thresholdLevels: ["warning", "critical"],
      thresholdOperators: ["lt", "gt", "lte", "gte", "eq", "neq"],
    });
  },
);

// GET /reports/kpis — list KPI definitions + current value from latest history
router.get(
  "/reports/kpis",
  requirePermission("reports", "read"),
  async (req: Request, res: Response) => {
    try {
      const tenantId = (req.headers["x-tenant-id"] as string) ?? "";
      if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }

      const params: unknown[] = [tenantId];
      let whereClause = "d.tenant_id = $1";
      const category = queryParam(req, "category");
      if (category) {
        params.push(category);
        whereClause += ` AND d.category = $${params.length}`;
      }
      const active = queryParam(req, "active");
      if (active === "true") {
        params.push(true);
        whereClause += ` AND d.is_active = $${params.length}`;
      } else if (active === "false") {
        params.push(false);
        whereClause += ` AND d.is_active = $${params.length}`;
      }

      const result = await pool.query(
        `SELECT d.*,
                h.value::float AS current_value,
                h.currency AS history_currency,
                h.computed_at AS last_computed_at
         FROM bi_kpi_definitions d
         LEFT JOIN LATERAL (
           SELECT value, currency, computed_at
           FROM bi_kpi_history
           WHERE kpi_id = d.id AND tenant_id = d.tenant_id
           ORDER BY computed_at DESC LIMIT 1
         ) h ON TRUE
         WHERE ${whereClause}
         ORDER BY d.created_at DESC`,
        params,
      );
      return res.json(result.rows);
    } catch (err) {
      console.error("[kpi-engine] GET /reports/kpis failed:", err);
      return res.status(500).json({ error: "Internal server error" });
    }
  },
);

// POST /reports/kpis — create a KPI definition
router.post(
  "/reports/kpis",
  requirePermission("reports", "write"),
  async (req: Request, res: Response) => {
    const { tenantId, userId, branchId } = requestContext(req);
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }

    try {
      const body = req.body as Record<string, unknown>;

      const code = typeof body.code === "string" ? body.code.trim() : "";
      if (!code) return res.status(422).json({ error: "VALIDATION_ERROR", fields: ["code"] });
      if (!/^[A-Za-z0-9_-]{1,100}$/.test(code)) {
        return res.status(422).json({ error: "INVALID_CODE", message: "code must be 1-100 chars of [A-Za-z0-9_-]" });
      }
      const name = typeof body.name === "string" ? body.name.trim() : "";
      if (!name) return res.status(422).json({ error: "VALIDATION_ERROR", fields: ["name"] });

      const calculationType = typeof body.calculation_type === "string" ? body.calculation_type : "sum";
      if (!CALCULATION_TYPE_KEYS.has(calculationType)) {
        return res.status(422).json({ error: "INVALID_CALCULATION_TYPE", message: `must be one of: ${[...CALCULATION_TYPE_KEYS].join(", ")}` });
      }

      const thresholdsError = validateThresholds(body.thresholds);
      if (thresholdsError) return res.status(422).json({ error: "INVALID_THRESHOLDS", message: thresholdsError });

      if (body.target !== undefined && (typeof body.target !== "number" || !Number.isFinite(body.target))) {
        return res.status(422).json({ error: "VALIDATION_ERROR", fields: ["target"] });
      }

      const result = await pool.query(
        `INSERT INTO bi_kpi_definitions
           (tenant_id, code, name, category, description, calculation_type, formula,
            source_module, unit, currency, target, targets, thresholds, owner_id, is_active)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
         RETURNING *`,
        [
          tenantId,
          code,
          name,
          body.category ?? null,
          body.description ?? null,
          calculationType,
          JSON.stringify(body.formula ?? {}),
          body.source_module ?? null,
          body.unit ?? null,
          body.currency ?? null,
          body.target ?? null,
          JSON.stringify(body.targets ?? {}),
          JSON.stringify(body.thresholds ?? []),
          body.owner_id ?? null,
          body.is_active === undefined ? true : Boolean(body.is_active),
        ],
      ).catch((err: unknown) => {
        const pgErr = err as { code?: string };
        if (pgErr.code === "23505") return null;
        throw err;
      });

      if (result === null) {
        return res.status(422).json({ error: "CODE_EXISTS", message: `A KPI with code '${code}' already exists for this tenant` });
      }

      const definition = result.rows[0] as BiKpiDefinition;
      await writeBiAudit({
        tenantId,
        userId,
        branchId,
        action: "create",
        entityType: "kpi",
        entityId: definition.id,
        entityName: definition.name,
        metadata: { code, calculationType },
      });

      return res.status(201).json(definition);
    } catch (err) {
      console.error("[kpi-engine] POST /reports/kpis failed:", err);
      return res.status(500).json({ error: "Internal server error" });
    }
  },
);

// GET /reports/kpis/:id — fetch one definition + history summary
router.get(
  "/reports/kpis/:id",
  requirePermission("reports", "read"),
  async (req: Request, res: Response) => {
    try {
      const tenantId = (req.headers["x-tenant-id"] as string) ?? "";
      if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }
      const id = routeParam(req, "id");

      const definition = await fetchDefinition(id, tenantId);
      if (!definition) return res.status(404).json({ error: "NOT_FOUND" });

      const [summaryRes, latestRes] = await Promise.all([
        pool.query(
          `SELECT COUNT(*)::int AS count,
                  MIN(value)::float AS min_value,
                  MAX(value)::float AS max_value,
                  AVG(value)::float AS avg_value
           FROM bi_kpi_history WHERE kpi_id = $1 AND tenant_id = $2`,
          [id, tenantId],
        ),
        pool.query(
          `SELECT id, value::float AS value, currency, branch_id, department_id,
                  period_start, period_end, computed_at
           FROM bi_kpi_history
           WHERE kpi_id = $1 AND tenant_id = $2
           ORDER BY computed_at DESC LIMIT 1`,
          [id, tenantId],
        ),
      ]);

      const summary = summaryRes.rows[0];
      return res.json({
        definition,
        historySummary: {
          count: summary?.count ?? 0,
          minValue: summary?.min_value ?? null,
          maxValue: summary?.max_value ?? null,
          avgValue: summary?.avg_value ?? null,
        },
        latestValue: latestRes.rows[0] ?? null,
      });
    } catch (err) {
      console.error("[kpi-engine] GET /reports/kpis/:id failed:", err);
      return res.status(500).json({ error: "Internal server error" });
    }
  },
);

// PATCH /reports/kpis/:id — update definition, bump version, audit
router.patch(
  "/reports/kpis/:id",
  requirePermission("reports", "write"),
  async (req: Request, res: Response) => {
    const { tenantId, userId, branchId } = requestContext(req);
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }

    try {
      const id = routeParam(req, "id");
      const existing = await fetchDefinition(id, tenantId);
      if (!existing) return res.status(404).json({ error: "NOT_FOUND" });

      const body = req.body as Record<string, unknown>;

      if (body.calculation_type !== undefined) {
        if (typeof body.calculation_type !== "string" || !CALCULATION_TYPE_KEYS.has(body.calculation_type)) {
          return res.status(422).json({ error: "INVALID_CALCULATION_TYPE" });
        }
      }
      const thresholdsError = validateThresholds(body.thresholds);
      if (thresholdsError) return res.status(422).json({ error: "INVALID_THRESHOLDS", message: thresholdsError });
      if (body.target !== undefined && (typeof body.target !== "number" || !Number.isFinite(body.target))) {
        return res.status(422).json({ error: "VALIDATION_ERROR", fields: ["target"] });
      }
      if (body.name !== undefined && (typeof body.name !== "string" || !body.name.trim())) {
        return res.status(422).json({ error: "VALIDATION_ERROR", fields: ["name"] });
      }

      // Column allowlist — nothing else can be mutated through this route.
      const updateable: Array<{ key: string; col: string; json?: boolean; numeric?: boolean }> = [
        { key: "name", col: "name" },
        { key: "description", col: "description" },
        { key: "category", col: "category" },
        { key: "calculation_type", col: "calculation_type" },
        { key: "formula", col: "formula", json: true },
        { key: "source_module", col: "source_module" },
        { key: "unit", col: "unit" },
        { key: "currency", col: "currency" },
        { key: "target", col: "target", numeric: true },
        { key: "targets", col: "targets", json: true },
        { key: "thresholds", col: "thresholds", json: true },
        { key: "owner_id", col: "owner_id" },
        { key: "is_active", col: "is_active" },
      ];

      const params: unknown[] = [id, tenantId];
      const setClauses: string[] = [];
      for (const field of updateable) {
        if (body[field.key] === undefined) continue;
        if (field.json) {
          params.push(JSON.stringify(body[field.key]));
        } else if (field.numeric) {
          params.push(body[field.key]);
        } else {
          params.push(body[field.key]);
        }
        setClauses.push(`${field.col} = $${params.length}`);
      }
      if (setClauses.length === 0) {
        return res.status(422).json({ error: "NO_UPDATE_FIELDS", message: "No updateable fields provided" });
      }

      setClauses.push(`version = version + 1`);
      setClauses.push(`updated_at = NOW()`);

      const result = await pool.query(
        `UPDATE bi_kpi_definitions
         SET ${setClauses.join(", ")}
         WHERE id = $1 AND tenant_id = $2
         RETURNING *`,
        params,
      );

      const updated = result.rows[0] as BiKpiDefinition;
      await writeBiAudit({
        tenantId,
        userId,
        branchId,
        action: "update",
        entityType: "kpi",
        entityId: updated.id,
        entityName: updated.name,
        metadata: { version: updated.version, updatedFields: setClauses.length - 2 },
      });

      return res.json(updated);
    } catch (err) {
      console.error("[kpi-engine] PATCH /reports/kpis/:id failed:", err);
      return res.status(500).json({ error: "Internal server error" });
    }
  },
);

// DELETE /reports/kpis/:id — soft delete (is_active=false); history is append-only
router.delete(
  "/reports/kpis/:id",
  requirePermission("reports", "write"),
  async (req: Request, res: Response) => {
    const { tenantId, userId, branchId } = requestContext(req);
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }

    try {
      const id = routeParam(req, "id");
      const existing = await fetchDefinition(id, tenantId);
      if (!existing) return res.status(404).json({ error: "NOT_FOUND" });

      const result = await pool.query(
        `UPDATE bi_kpi_definitions
         SET is_active = false, updated_at = NOW()
         WHERE id = $1 AND tenant_id = $2
         RETURNING *`,
        [id, tenantId],
      );
      const definition = result.rows[0] as BiKpiDefinition;

      await writeBiAudit({
        tenantId,
        userId,
        branchId,
        action: "delete",
        entityType: "kpi",
        entityId: definition.id,
        entityName: definition.name,
        metadata: { softDelete: true, code: definition.code },
      });

      return res.json({ id: definition.id, is_active: false, softDelete: true });
    } catch (err) {
      console.error("[kpi-engine] DELETE /reports/kpis/:id failed:", err);
      return res.status(500).json({ error: "Internal server error" });
    }
  },
);

// ════════════════════════════════════════════════════════════════════════════
// Evaluation engine
// ════════════════════════════════════════════════════════════════════════════

/** Evaluate a single KPI: compute → write history → fire alerts → audit. */
async function evaluateKpi(
  definition: BiKpiDefinition,
  tenantId: string,
  userId: string | null,
  branchId: string | null,
  period: string,
): Promise<{
  value: number;
  currency: string | null;
  historyId: string;
  periodStart: Date;
  periodEnd: Date;
  alertsFired: FiredAlert[];
}> {
  const { start, end } = resolvePeriod(period);
  const ctx: ComputeContext = {
    tenantId,
    branchId,
    kpiId: definition.id,
    periodStart: start,
    periodEnd: end,
  };

  const computed = await computeDefinitionValue(definition, ctx);
  const value = roundTo(computed.value);
  const currency = definition.currency ?? computed.currency ?? null;

  const insertRes = await pool.query(
    `INSERT INTO bi_kpi_history
       (tenant_id, kpi_id, value, currency, branch_id, period_start, period_end)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING id`,
    [tenantId, definition.id, String(value), currency, branchId, start, end],
  );
  const historyId = insertRes.rows[0].id as string;

  const alertsFired = await evaluateAlertsForKpi(tenantId, definition.id, value, {
    kpiName: definition.name,
    currency,
    branchId,
    userId,
  });

  await writeBiAudit({
    tenantId,
    userId,
    branchId,
    action: "evaluate" as BiAction,
    entityType: "kpi",
    entityId: definition.id,
    entityName: definition.name,
    metadata: {
      value,
      currency,
      period,
      periodStart: start.toISOString(),
      periodEnd: end.toISOString(),
      historyId,
      alertsFired: alertsFired.length,
    },
  });

  return { value, currency, historyId, periodStart: start, periodEnd: end, alertsFired };
}

// POST /reports/kpis/:id/evaluate — compute now, write history, evaluate alerts
router.post(
  "/reports/kpis/:id/evaluate",
  requirePermission("reports", "write"),
  async (req: Request, res: Response) => {
    const { tenantId, userId, branchId } = requestContext(req);
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }

    try {
      const id = routeParam(req, "id");
      const period = (queryParam(req, "period") ?? "month").toLowerCase();
      if (!["day", "week", "month", "quarter", "year"].includes(period)) {
        return res.status(400).json({ error: "INVALID_PERIOD", message: "period must be day, week, month, quarter or year" });
      }

      const definition = await fetchDefinition(id, tenantId);
      if (!definition) return res.status(404).json({ error: "NOT_FOUND" });

      const { value, currency, historyId, periodStart, periodEnd, alertsFired } = await evaluateKpi(
        definition, tenantId, userId, branchId, period,
      );

      return res.json({
        definition,
        value,
        currency,
        historyId,
        periodStart,
        periodEnd,
        alertsFired,
      });
    } catch (err) {
      console.error("[kpi-engine] POST /reports/kpis/:id/evaluate failed:", err);
      return res.status(500).json({ error: "Internal server error", detail: (err as Error).message });
    }
  },
);

// GET /reports/kpis/:id/history — append-only history series, ascending
router.get(
  "/reports/kpis/:id/history",
  requirePermission("reports", "read"),
  async (req: Request, res: Response) => {
    try {
      const tenantId = (req.headers["x-tenant-id"] as string) ?? "";
      if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }
      const id = routeParam(req, "id");

      const definition = await fetchDefinition(id, tenantId);
      if (!definition) return res.status(404).json({ error: "NOT_FOUND" });

      const params: unknown[] = [id, tenantId];
      let whereClause = "kpi_id = $1 AND tenant_id = $2";

      const period = (queryParam(req, "period") ?? "").toLowerCase();
      if (period) {
        if (!["day", "week", "month", "quarter", "year"].includes(period)) {
          return res.status(400).json({ error: "INVALID_PERIOD" });
        }
        const { start } = resolvePeriod(period);
        params.push(start);
        whereClause += ` AND computed_at >= $${params.length}`;
      }

      const fromRaw = queryParam(req, "from");
      if (fromRaw) {
        const from = new Date(fromRaw);
        if (isNaN(from.getTime())) return res.status(400).json({ error: "INVALID_FROM" });
        params.push(from);
        whereClause += ` AND period_start >= $${params.length}`;
      }
      const toRaw = queryParam(req, "to");
      if (toRaw) {
        const to = new Date(toRaw);
        if (isNaN(to.getTime())) return res.status(400).json({ error: "INVALID_TO" });
        params.push(to);
        whereClause += ` AND period_start <= $${params.length}`;
      }
      const branch = queryParam(req, "branch");
      if (branch) {
        params.push(branch);
        whereClause += ` AND branch_id = $${params.length}`;
      }

      const result = await pool.query(
        `SELECT id, value::float AS value, currency, branch_id, department_id,
                period_start, period_end, computed_at
         FROM bi_kpi_history
         WHERE ${whereClause}
         ORDER BY COALESCE(period_start, computed_at) ASC
         LIMIT 2000`,
        params,
      );
      return res.json({ kpi: definition, rows: result.rows });
    } catch (err) {
      console.error("[kpi-engine] GET /reports/kpis/:id/history failed:", err);
      return res.status(500).json({ error: "Internal server error" });
    }
  },
);

// POST /reports/kpis/evaluate-all — evaluate all active KPIs in parallel (limit 4)
router.post(
  "/reports/kpis/evaluate-all",
  requirePermission("reports", "write"),
  async (req: Request, res: Response) => {
    const { tenantId, userId, branchId } = requestContext(req);
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }

    try {
      const period = (queryParam(req, "period") ?? "month").toLowerCase();
      if (!["day", "week", "month", "quarter", "year"].includes(period)) {
        return res.status(400).json({ error: "INVALID_PERIOD", message: "period must be day, week, month, quarter or year" });
      }

      const defsRes = await pool.query(
        `SELECT * FROM bi_kpi_definitions WHERE tenant_id = $1 AND is_active = true ORDER BY created_at ASC`,
        [tenantId],
      );
      const definitions = defsRes.rows as BiKpiDefinition[];

      const { ok: evaluated, fail: failed } = await mapLimit(definitions, 4, async (definition) => {
        await evaluateKpi(definition, tenantId, userId, branchId, period);
      });

      await writeBiAudit({
        tenantId,
        userId,
        branchId,
        action: "refresh" as BiAction,
        entityType: "kpi",
        entityName: "evaluate-all",
        metadata: { total: definitions.length, evaluated, failed, period },
      });

      return res.json({ evaluated, failed, total: definitions.length, period });
    } catch (err) {
      console.error("[kpi-engine] POST /reports/kpis/evaluate-all failed:", err);
      return res.status(500).json({ error: "Internal server error" });
    }
  },
);

// ════════════════════════════════════════════════════════════════════════════
// Alert rules CRUD + recent fired alerts
// ════════════════════════════════════════════════════════════════════════════

// GET /reports/kpis/alerts/recent — last 50 fired alerts with KPI name
router.get(
  "/reports/kpis/alerts/recent",
  requirePermission("reports", "read"),
  async (req: Request, res: Response) => {
    try {
      const tenantId = (req.headers["x-tenant-id"] as string) ?? "";
      if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }

      const result = await pool.query(
        `SELECT a.id, a.kpi_id, a.level, a.operator, a.threshold::float AS threshold,
                a.notify_emails, a.workflow_trigger, a.last_triggered_at, a.trigger_count,
                d.name AS kpi_name, d.code AS kpi_code, d.unit, d.currency
         FROM bi_kpi_alerts a
         JOIN bi_kpi_definitions d ON d.id = a.kpi_id AND d.tenant_id = a.tenant_id
         WHERE a.tenant_id = $1 AND a.last_triggered_at IS NOT NULL
         ORDER BY a.last_triggered_at DESC
         LIMIT 50`,
        [tenantId],
      );
      return res.json(result.rows);
    } catch (err) {
      console.error("[kpi-engine] GET /reports/kpis/alerts/recent failed:", err);
      return res.status(500).json({ error: "Internal server error" });
    }
  },
);

// GET /reports/kpis/:kpiId/alerts — list alert rules for a KPI
router.get(
  "/reports/kpis/:kpiId/alerts",
  requirePermission("reports", "read"),
  async (req: Request, res: Response) => {
    try {
      const tenantId = (req.headers["x-tenant-id"] as string) ?? "";
      if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }
      const kpiId = routeParam(req, "kpiId");

      const definition = await fetchDefinition(kpiId, tenantId);
      if (!definition) return res.status(404).json({ error: "NOT_FOUND" });

      const result = await pool.query(
        `SELECT id, kpi_id, level, operator, threshold::float AS threshold,
                notify_emails, workflow_trigger, is_enabled,
                last_triggered_at, trigger_count, created_at
         FROM bi_kpi_alerts
         WHERE kpi_id = $1 AND tenant_id = $2
         ORDER BY created_at DESC`,
        [kpiId, tenantId],
      );
      return res.json(result.rows);
    } catch (err) {
      console.error("[kpi-engine] GET /reports/kpis/:kpiId/alerts failed:", err);
      return res.status(500).json({ error: "Internal server error" });
    }
  },
);

// POST /reports/kpis/:kpiId/alerts — create an alert rule
router.post(
  "/reports/kpis/:kpiId/alerts",
  requirePermission("reports", "write"),
  async (req: Request, res: Response) => {
    const { tenantId, userId, branchId } = requestContext(req);
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }

    try {
      const kpiId = routeParam(req, "kpiId");
      const definition = await fetchDefinition(kpiId, tenantId);
      if (!definition) return res.status(404).json({ error: "NOT_FOUND" });

      const body = req.body as Record<string, unknown>;
      const validationError = validateAlertBody(body);
      if (validationError) return res.status(422).json({ error: "INVALID_ALERT", message: validationError });

      const result = await pool.query(
        `INSERT INTO bi_kpi_alerts
           (tenant_id, kpi_id, level, operator, threshold, notify_emails, workflow_trigger, is_enabled)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING *`,
        [
          tenantId,
          kpiId,
          body.level ?? "warning",
          body.operator ?? "lt",
          body.threshold,
          JSON.stringify(body.notify_emails ?? []),
          body.workflow_trigger ?? null,
          body.is_enabled === undefined ? true : Boolean(body.is_enabled),
        ],
      );

      const alert = result.rows[0] as { id: string; level: string; operator: string; threshold: number };
      await writeBiAudit({
        tenantId,
        userId,
        branchId,
        action: "create",
        entityType: "kpi",
        entityId: kpiId,
        entityName: definition.name,
        metadata: {
          alertId: alert.id,
          level: alert.level,
          operator: alert.operator,
          threshold: alert.threshold,
        },
      });

      return res.status(201).json(result.rows[0]);
    } catch (err) {
      console.error("[kpi-engine] POST /reports/kpis/:kpiId/alerts failed:", err);
      return res.status(500).json({ error: "Internal server error" });
    }
  },
);

// PATCH /reports/kpi-alerts/:id — update an alert rule
router.patch(
  "/reports/kpi-alerts/:id",
  requirePermission("reports", "write"),
  async (req: Request, res: Response) => {
    const { tenantId, userId, branchId } = requestContext(req);
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }

    try {
      const id = routeParam(req, "id");
      const body = req.body as Record<string, unknown>;

      const validationError = validateAlertBody(body);
      if (validationError) return res.status(422).json({ error: "INVALID_ALERT", message: validationError });

      const params: unknown[] = [id, tenantId];
      const setClauses: string[] = [];
      const updateable: Array<{ key: string; col: string; json?: boolean }> = [
        { key: "level", col: "level" },
        { key: "operator", col: "operator" },
        { key: "threshold", col: "threshold" },
        { key: "notify_emails", col: "notify_emails", json: true },
        { key: "workflow_trigger", col: "workflow_trigger" },
        { key: "is_enabled", col: "is_enabled" },
      ];
      for (const field of updateable) {
        if (body[field.key] === undefined) continue;
        params.push(field.json ? JSON.stringify(body[field.key]) : body[field.key]);
        setClauses.push(`${field.col} = $${params.length}`);
      }
      if (setClauses.length === 0) {
        return res.status(422).json({ error: "NO_UPDATE_FIELDS" });
      }

      const result = await pool.query(
        `UPDATE bi_kpi_alerts
         SET ${setClauses.join(", ")}
         WHERE id = $1 AND tenant_id = $2
         RETURNING *`,
        params,
      );
      if (result.rows.length === 0) return res.status(404).json({ error: "NOT_FOUND" });

      const alert = result.rows[0] as { kpi_id: string; id: string };
      await writeBiAudit({
        tenantId,
        userId,
        branchId,
        action: "update",
        entityType: "kpi",
        entityId: alert.kpi_id,
        entityName: null,
        metadata: { alertId: alert.id, updatedFields: setClauses.length },
      });

      return res.json(result.rows[0]);
    } catch (err) {
      console.error("[kpi-engine] PATCH /reports/kpi-alerts/:id failed:", err);
      return res.status(500).json({ error: "Internal server error" });
    }
  },
);

// DELETE /reports/kpi-alerts/:id — remove an alert rule
router.delete(
  "/reports/kpi-alerts/:id",
  requirePermission("reports", "write"),
  async (req: Request, res: Response) => {
    const { tenantId, userId, branchId } = requestContext(req);
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }

    try {
      const id = routeParam(req, "id");
      const existing = await pool.query(
        `SELECT id, kpi_id, level, operator, threshold::float AS threshold
         FROM bi_kpi_alerts WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
        [id, tenantId],
      );
      if (existing.rows.length === 0) return res.status(404).json({ error: "NOT_FOUND" });

      const alert = existing.rows[0] as { id: string; kpi_id: string; level: string; operator: string; threshold: number };
      await pool.query(`DELETE FROM bi_kpi_alerts WHERE id = $1 AND tenant_id = $2`, [id, tenantId]);

      await writeBiAudit({
        tenantId,
        userId,
        branchId,
        action: "delete",
        entityType: "kpi",
        entityId: alert.kpi_id,
        entityName: null,
        metadata: { alertId: alert.id, level: alert.level, operator: alert.operator, threshold: alert.threshold },
      });

      return res.json({ id, deleted: true });
    } catch (err) {
      console.error("[kpi-engine] DELETE /reports/kpi-alerts/:id failed:", err);
      return res.status(500).json({ error: "Internal server error" });
    }
  },
);

export default router;
