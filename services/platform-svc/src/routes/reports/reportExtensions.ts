import { Router, Request, Response } from "express";
import { pool } from "../../db.js";
import { requirePermission } from "@Opseron/shared/middleware/requirePermission.js";
import { writeBiAudit, requestContext } from "./biAudit.js";

// ════════════════════════════════════════════════════════════════════════════
// Phase 3.5.3 — Reporting Extensions (versioning, archive, parameterized
// execution, drill-through, export) for platform-svc.
//
// These routes COMPLEMENT the existing reports engine (reports.ts). They never
// replace it:
//   - versioning            -> bi_report_versions  (lib/db/src/schema/bi.ts:140)
//   - archive               -> bi_report_archive   (lib/db/src/schema/bi.ts:151)
//   - parameterized execute -> POST /reports/:id/execute
//   - row-level drill-thru  -> GET /reports/:id/drill-to (the aggregation
//                             sibling GET /reports/:id/drilldown lives in reports.ts)
//
// Schema truth:
//   - reports_definitions  docker/postgres/init.sql:1802 + lib/db schema/reports.ts:16
//   - bi_report_versions   docker/postgres/init.sql:4957
//   - bi_report_archive    docker/postgres/init.sql:4969
//
// NOTE — reports_definitions has NO `definition` jsonb column and
// bi_report_versions has NO `note` column. A report "definition" is the set of
// definition-relevant columns (source_object, fields, aggregates, group_by,
// order_by, limit_rows, filters, metrics, dimensions, name, description). On
// snapshot it is serialized into bi_report_versions.definition. An optional
// `note` is carried as a reserved top-level `note` key inside that jsonb and is
// stripped on restore/list so it never leaks back into a restored report.
//
// Security invariants:
//   - Parameterized SQL only. Identifiers resolve exclusively through the
//     SOURCE_OBJECT_MAP / ALLOWED_FIELDS allowlists re-declared below (those
//     maps are NOT exported by reports.ts/customReports.ts/kpiEngine.ts, so they
//     are mirrored locally — verified identical to customReports.ts).
//   - Tenant isolation on every statement (tenant_id = $N …).
//   - Every mutating route audits via writeBiAudit (non-blocking).
//   - Permission gating: read = GET, write = POST/DELETE, admin = archive delete.
//
// MOUNT ORDER WARNING (for whoever mounts this router): reportsRouter in
// index.ts has a GET /reports/:id catch-all. Mount THIS router BEFORE
// reportsRouter so GET /reports/archive and GET /reports/extensions/status are
// not shadowed by /reports/:id.
// ════════════════════════════════════════════════════════════════════════════

// ── Source object → table name mapping (mirror of customReports.ts) ─────────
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

// ── Allowed fields per source object (whitelist to prevent SQL injection) ──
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

// ── Aggregate functions & filter operators (mirror of customReports.ts) ─────
const VALID_AGGREGATES = new Set(["count", "sum", "avg", "min", "max"]);
const ARCHIVE_FORMATS = ["csv", "pdf", "xlsx", "json"];
const EXECUTE_FORMATS = ["json", "csv", "xlsx"];
const REPORT_FORMATS = ["json", "csv", "xlsx"];

type FilterOperator =
  | "eq" | "neq" | "gt" | "lt" | "gte" | "lte"
  | "contains" | "in" | "between" | "is_null" | "is_not_null";

interface ReportFilter {
  field: string;
  operator: FilterOperator;
  value?: unknown;
}

interface AggregateField {
  field: string;
  aggregate: string;
  alias?: string;
}

interface OrderByClause {
  field: string;
  direction?: string;
}

interface ParamDef {
  key: string;
  type: "string" | "number" | "boolean" | "date" | "list";
  required?: boolean;
  defaultValue?: unknown;
}

interface ReportRow {
  id: string;
  tenant_id: string;
  name: string;
  description: string | null;
  metrics: string[] | null;
  dimensions: string[] | null;
  source_object: string | null;
  fields: unknown;
  aggregates: unknown;
  group_by: unknown;
  order_by: unknown;
  limit_rows: number | null;
  filters: unknown;
  created_by_id: string;
  created_at: Date;
  updated_at: Date;
  [key: string]: unknown;
}

interface VersionRow {
  id: string;
  tenant_id: string;
  report_id: string;
  version: number;
  definition: unknown;
  snapshot_by: string | null;
  created_at: Date;
}

// ── Errors ──────────────────────────────────────────────────────────────────

/** Thrown for malformed user input / definitions that violate the allowlists. */
class ValidationError extends Error {}

// ── Helpers ─────────────────────────────────────────────────────────────────

function sanitizeIdentifier(name: string): string {
  if (!/^[a-z_][a-z0-9_]*$/i.test(name)) {
    throw new ValidationError(`Invalid identifier: ${name}`);
  }
  return `"${name}"`;
}

function parseLimit(value: unknown, fallback: number, max: number): number {
  const n = parseInt(String(value ?? ""), 10);
  if (Number.isNaN(n) || n <= 0) return fallback;
  return Math.min(n, max);
}

function asArray(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value);
      if (Array.isArray(parsed)) return parsed;
    } catch {
      // not JSON — fall through
    }
  }
  return [];
}

// Definition columns of reports_definitions that make up a report "definition".
const DEFINITION_KEYS = [
  "name", "description", "metrics", "dimensions", "source_object",
  "fields", "aggregates", "group_by", "order_by", "limit_rows", "filters",
] as const;

/** Serialize the definition-relevant columns of a report row (for bi_report_versions). */
function serializeReportDefinition(
  report: ReportRow,
  extra?: { note?: string },
): Record<string, unknown> {
  const def: Record<string, unknown> = {};
  for (const key of DEFINITION_KEYS) {
    def[key] = report[key];
  }
  if (extra?.note) def["note"] = extra.note;
  return def;
}

function asDefinitionObject(value: unknown): Record<string, unknown> {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      // not JSON — fall through
    }
  }
  return {};
}

/** Extract the optional note carried as a reserved key inside a version definition. */
function extractNote(definition: Record<string, unknown>): string | null {
  const note = definition["note"];
  return typeof note === "string" && note.trim() ? note : null;
}

// ── Parameter validation (parameterized execution) ──────────────────────────

function coerceParam(type: ParamDef["type"], value: unknown): unknown {
  switch (type) {
    case "string":
      return String(value);
    case "number": {
      const n = typeof value === "number" ? value : Number(String(value));
      return Number.isFinite(n) ? n : undefined;
    }
    case "boolean": {
      if (typeof value === "boolean") return value;
      if (value === "true") return true;
      if (value === "false") return false;
      return undefined;
    }
    case "date": {
      const d = value instanceof Date ? value : new Date(String(value));
      return isNaN(d.getTime()) ? undefined : d;
    }
    case "list":
      return Array.isArray(value) ? value : undefined;
    default:
      return undefined;
  }
}

function resolveParameters(
  schema: ParamDef[],
  provided: Record<string, unknown>,
):
  | { ok: true; values: Record<string, unknown> }
  | { ok: false; error: string; key: string } {
  const values: Record<string, unknown> = { ...provided };
  for (const p of schema) {
    const has = values[p.key] !== undefined && values[p.key] !== null;
    if (!has) {
      if (p.defaultValue !== undefined) {
        const coerced = coerceParam(p.type, p.defaultValue);
        if (coerced === undefined) return { ok: false, error: "INVALID_PARAM", key: p.key };
        values[p.key] = coerced;
        continue;
      }
      if (p.required) return { ok: false, error: "MISSING_PARAM", key: p.key };
      continue;
    }
    const coerced = coerceParam(p.type, values[p.key]);
    if (coerced === undefined) return { ok: false, error: "INVALID_PARAM", key: p.key };
    values[p.key] = coerced;
  }
  return { ok: true, values };
}

/** Read the `parameters` schema from a report row (defensive: column may exist in some envs) or its serialized definition. */
function parametersSchema(report: ReportRow): ParamDef[] {
  const candidates: unknown[] = [];
  if (report["parameters"] !== undefined) candidates.push(report["parameters"]);
  candidates.push(serializeReportDefinition(report)["parameters"]);
  for (const candidate of candidates) {
    if (Array.isArray(candidate)) {
      const schema: ParamDef[] = [];
      let valid = true;
      for (const raw of candidate) {
        if (!raw || typeof raw !== "object" || Array.isArray(raw)) { valid = false; break; }
        const entry = raw as Record<string, unknown>;
        if (typeof entry["key"] !== "string" || !entry["key"]) { valid = false; break; }
        const type = entry["type"];
        if (type !== "string" && type !== "number" && type !== "boolean" && type !== "date" && type !== "list") {
          valid = false;
          break;
        }
        const def: ParamDef = {
          key: entry["key"] as string,
          type: type as ParamDef["type"],
          required: entry["required"] === true,
        };
        if (entry["defaultValue"] !== undefined) def.defaultValue = entry["defaultValue"];
        schema.push(def);
      }
      if (valid) return schema;
    }
  }
  return [];
}

// ── SQL building (parameterized only; identifiers via allowlists) ──────────

/** Resolve `{{paramKey}}` placeholders in filter values against effective params. */
function resolveFilterValue(value: unknown, effectiveParams: Record<string, unknown>): unknown {
  if (typeof value === "string") {
    const m = /^\{\{\s*([a-zA-Z0-9_]+)\s*\}\}$/.exec(value);
    if (m && m[1] && effectiveParams[m[1]] !== undefined) return effectiveParams[m[1]];
  }
  return value;
}

function buildWhereClause(
  filters: ReportFilter[],
  allowedFields: string[],
  params: unknown[],
  tenantId: string,
  effectiveParams: Record<string, unknown>,
): string {
  const conditions: string[] = [`tenant_id = $${params.push(tenantId)}`];

  for (const filter of filters) {
    if (!allowedFields.includes(filter.field)) {
      throw new ValidationError(`Field not allowed: ${filter.field}`);
    }
    const col = sanitizeIdentifier(filter.field);

    switch (filter.operator) {
      case "eq":
        conditions.push(`${col} = $${params.push(resolveFilterValue(filter.value, effectiveParams))}`);
        break;
      case "neq":
        conditions.push(`${col} != $${params.push(resolveFilterValue(filter.value, effectiveParams))}`);
        break;
      case "gt":
        conditions.push(`${col} > $${params.push(resolveFilterValue(filter.value, effectiveParams))}`);
        break;
      case "lt":
        conditions.push(`${col} < $${params.push(resolveFilterValue(filter.value, effectiveParams))}`);
        break;
      case "gte":
        conditions.push(`${col} >= $${params.push(resolveFilterValue(filter.value, effectiveParams))}`);
        break;
      case "lte":
        conditions.push(`${col} <= $${params.push(resolveFilterValue(filter.value, effectiveParams))}`);
        break;
      case "contains":
        conditions.push(`${col}::text ILIKE $${params.push(`%${resolveFilterValue(filter.value, effectiveParams)}%`)}`);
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
        throw new ValidationError(`Unknown operator: ${(filter as ReportFilter).operator}`);
    }
  }

  return conditions.join(" AND ");
}

function buildReportSelect(opts: {
  sourceObject: string;
  fields: string[];
  aggregates: AggregateField[];
  groupBy: string[];
  orderBy: OrderByClause[];
  filters: ReportFilter[];
  limit: number;
  tenantId: string;
  effectiveParams: Record<string, unknown>;
}): { sql: string; params: unknown[] } {
  const tableName = SOURCE_OBJECT_MAP[opts.sourceObject];
  if (!tableName) {
    throw new ValidationError(`Invalid source object: ${opts.sourceObject}`);
  }
  const allowedFields = ALLOWED_FIELDS[opts.sourceObject]!;

  if (opts.fields.length === 0 && opts.aggregates.length === 0) {
    throw new ValidationError("Report must define fields or aggregates");
  }
  for (const f of opts.fields) {
    if (!allowedFields.includes(f)) throw new ValidationError(`Field not allowed: ${f}`);
  }
  for (const agg of opts.aggregates) {
    if (agg.field !== "*" && !allowedFields.includes(agg.field)) {
      throw new ValidationError(`Aggregate field not allowed: ${agg.field}`);
    }
    if (!VALID_AGGREGATES.has(agg.aggregate.toLowerCase())) {
      throw new ValidationError(`Invalid aggregate: ${agg.aggregate}`);
    }
  }
  for (const g of opts.groupBy) {
    if (!allowedFields.includes(g)) throw new ValidationError(`Group by field not allowed: ${g}`);
  }
  for (const o of opts.orderBy) {
    const isAlias = opts.aggregates.some((a) => (a.alias ?? `${a.aggregate}_${a.field}`) === o.field);
    if (!allowedFields.includes(o.field) && !isAlias) {
      throw new ValidationError(`Order by field not allowed: ${o.field}`);
    }
  }

  const selectParts: string[] = [];
  for (const f of opts.fields) {
    selectParts.push(sanitizeIdentifier(f));
  }
  for (const agg of opts.aggregates) {
    const fn = agg.aggregate.toUpperCase();
    const col = agg.field === "*" ? "*" : sanitizeIdentifier(agg.field);
    const alias = agg.alias ?? `${agg.aggregate}_${agg.field}`;
    selectParts.push(`${fn}(${col}) AS ${sanitizeIdentifier(alias)}`);
  }

  const params: unknown[] = [];
  const whereClause = buildWhereClause(opts.filters, allowedFields, params, opts.tenantId, opts.effectiveParams);

  let groupByClause = "";
  if (opts.aggregates.length > 0 && opts.fields.length > 0) {
    const groupBySet = new Set([...opts.fields, ...opts.groupBy]);
    groupByClause = `GROUP BY ${[...groupBySet].map(sanitizeIdentifier).join(", ")}`;
  } else if (opts.groupBy.length > 0) {
    groupByClause = `GROUP BY ${opts.groupBy.map(sanitizeIdentifier).join(", ")}`;
  }

  let orderByClause = "";
  if (opts.orderBy.length > 0) {
    orderByClause = `ORDER BY ${opts.orderBy.map((o) =>
      `${sanitizeIdentifier(o.field)} ${o.direction?.toUpperCase() === "DESC" ? "DESC" : "ASC"}`,
    ).join(", ")}`;
  }

  const sql =
    `SELECT ${selectParts.join(", ")} FROM ${sanitizeIdentifier(tableName)} WHERE ${whereClause}` +
    (groupByClause ? ` ${groupByClause}` : "") +
    (orderByClause ? ` ${orderByClause}` : "") +
    ` LIMIT ${opts.limit}`;

  return { sql, params };
}

function buildDrillToSelect(opts: {
  sourceObject: string;
  fields: string[];
  row: Record<string, unknown> | null;
  limit: number;
  tenantId: string;
}): { sql: string; params: unknown[] } {
  const tableName = SOURCE_OBJECT_MAP[opts.sourceObject];
  if (!tableName) {
    throw new ValidationError(`Invalid source object: ${opts.sourceObject}`);
  }
  const allowedFields = ALLOWED_FIELDS[opts.sourceObject]!;
  const fields = opts.fields.length > 0 ? opts.fields : [...allowedFields];
  for (const f of fields) {
    if (!allowedFields.includes(f)) throw new ValidationError(`Field not allowed: ${f}`);
  }
  const select = fields.map(sanitizeIdentifier).join(", ");

  const params: unknown[] = [opts.tenantId];
  let where = `tenant_id = $1`;
  if (opts.row) {
    for (const [key, value] of Object.entries(opts.row)) {
      if (!allowedFields.includes(key)) throw new ValidationError(`Row field not allowed: ${key}`);
      params.push(value);
      where += ` AND ${sanitizeIdentifier(key)} = $${params.length}`;
    }
  }

  const sql =
    `SELECT ${select} FROM ${sanitizeIdentifier(tableName)} WHERE ${where} LIMIT ${opts.limit}`;
  return { sql, params };
}

// ── Router ──────────────────────────────────────────────────────────────────

const router = Router();

// ── 1. POST /reports/:id/versions — snapshot current definition ─────────────
router.post(
  "/reports/:id/versions",
  requirePermission("reports", "write"),
  async (req: Request, res: Response) => {
    try {
      const ctx = requestContext(req);
      const tenantId = ctx.tenantId;
      if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id" });
      const id = String(req.params.id);

      const reportRes = await pool.query(
        `SELECT * FROM reports_definitions WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
        [id, tenantId],
      );
      if (reportRes.rows.length === 0) return res.status(404).json({ error: "NOT_FOUND" });
      const report = reportRes.rows[0] as ReportRow;

      const body = (req.body ?? {}) as Record<string, unknown>;
      const note = typeof body["note"] === "string" ? body["note"].trim() : undefined;

      const maxRes = await pool.query(
        `SELECT COALESCE(MAX(version), 0)::int AS max_version
           FROM bi_report_versions WHERE tenant_id = $1 AND report_id = $2`,
        [tenantId, id],
      );
      const version = (maxRes.rows[0]?.max_version ?? 0) + 1;

      let insertRes;
      try {
        insertRes = await pool.query(
          `INSERT INTO bi_report_versions (tenant_id, report_id, version, definition, snapshot_by)
           VALUES ($1, $2, $3, $4, $5)
           RETURNING id, version, created_at`,
          [tenantId, id, version, JSON.stringify(serializeReportDefinition(report, { note })), ctx.userId],
        );
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        if (message.includes("bi_report_versions_unique") || message.includes("duplicate key")) {
          return res.status(409).json({ error: "VERSION_CONFLICT", message: "A concurrent snapshot produced the same version; retry" });
        }
        throw err;
      }

      const created = insertRes.rows[0] as { version: number; created_at: Date };

      void writeBiAudit({
        ...ctx,
        action: "version",
        entityType: "report",
        entityId: id,
        entityName: report.name,
        metadata: { version: created.version, note: note ?? null },
      });

      return res.status(201).json({ version: created.version, snapshotAt: created.created_at });
    } catch (err) {
      console.error("[reportExtensions] POST /reports/:id/versions error:", err);
      return res.status(500).json({ error: "Internal server error" });
    }
  },
);

// ── 2. GET /reports/:id/versions — list version snapshots ───────────────────
router.get(
  "/reports/:id/versions",
  requirePermission("reports", "read"),
  async (req: Request, res: Response) => {
    try {
      const tenantId = requestContext(req).tenantId;
      if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id" });
      const id = String(req.params.id);
      const includeDefinition = req.query["includeDefinition"] === "1" || req.query["includeDefinition"] === "true";

      const result = await pool.query(
        `SELECT id, tenant_id, report_id, version, definition, snapshot_by, created_at
           FROM bi_report_versions
          WHERE tenant_id = $1 AND report_id = $2
          ORDER BY version DESC`,
        [tenantId, id],
      );

      const versions = result.rows.map((row) => {
        const v = row as VersionRow;
        const definition = asDefinitionObject(v.definition);
        const entry: Record<string, unknown> = {
          version: v.version,
          snapshotBy: v.snapshot_by,
          note: extractNote(definition),
          createdAt: v.created_at,
        };
        if (includeDefinition) entry["definition"] = definition;
        return entry;
      });

      return res.json({ reportId: id, versions });
    } catch (err) {
      console.error("[reportExtensions] GET /reports/:id/versions error:", err);
      return res.status(500).json({ error: "Internal server error" });
    }
  },
);

// ── 3. POST /reports/:id/versions/:version/restore — restore from snapshot ──
router.post(
  "/reports/:id/versions/:version/restore",
  requirePermission("reports", "write"),
  async (req: Request, res: Response) => {
    try {
      const ctx = requestContext(req);
      const tenantId = ctx.tenantId;
      if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id" });
      const id = String(req.params.id);
      const version = parseInt(String(req.params.version), 10);
      if (!Number.isInteger(version) || version <= 0) {
        return res.status(400).json({ error: "INVALID_VERSION", version: req.params.version });
      }

      const reportRes = await pool.query(
        `SELECT id, name FROM reports_definitions WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
        [id, tenantId],
      );
      if (reportRes.rows.length === 0) return res.status(404).json({ error: "NOT_FOUND" });
      const report = reportRes.rows[0] as { id: string; name: string };

      const versionRes = await pool.query(
        `SELECT id, version, definition FROM bi_report_versions
          WHERE tenant_id = $1 AND report_id = $2 AND version = $3 LIMIT 1`,
        [tenantId, id, version],
      );
      if (versionRes.rows.length === 0) return res.status(404).json({ error: "VERSION_NOT_FOUND" });
      const versionRow = versionRes.rows[0] as { id: string; version: number; definition: unknown };

      const definition = asDefinitionObject(versionRow.definition);

      const JSONB_KEYS = new Set(["fields", "aggregates", "group_by", "order_by", "filters"]);
      const ARRAY_KEYS = new Set(["metrics", "dimensions"]);
      const setParts: string[] = [];
      const setParams: unknown[] = [];
      for (const key of DEFINITION_KEYS) {
        const value = definition[key];
        if (value === undefined || value === null) continue;
        let param: unknown = value;
        if (JSONB_KEYS.has(key)) param = JSON.stringify(value);
        else if (ARRAY_KEYS.has(key) && !Array.isArray(value)) continue;
        setParts.push(`${key} = $${setParams.length + 1}`);
        setParams.push(param);
      }
      if (setParts.length === 0) {
        return res.status(422).json({ error: "NO_RESTORABLE_FIELDS" });
      }

      setParams.push(id, tenantId);
      await pool.query(
        `UPDATE reports_definitions SET ${setParts.join(", ")}
          WHERE id = $${setParams.length - 1} AND tenant_id = $${setParams.length}`,
        setParams,
      );

      void writeBiAudit({
        ...ctx,
        action: "update",
        entityType: "report",
        entityId: id,
        entityName: report.name,
        metadata: { restoredFromVersion: versionRow.version },
      });

      return res.json({ ok: true, id, restoredFromVersion: versionRow.version });
    } catch (err) {
      console.error("[reportExtensions] POST /reports/:id/versions/:version/restore error:", err);
      return res.status(500).json({ error: "Internal server error" });
    }
  },
);

// ── 4. DELETE /reports/versions/:versionId — delete one version snapshot ────
router.delete(
  "/reports/versions/:versionId",
  requirePermission("reports", "write"),
  async (req: Request, res: Response) => {
    try {
      const ctx = requestContext(req);
      const tenantId = ctx.tenantId;
      if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id" });
      const versionId = String(req.params.versionId);

      const existingRes = await pool.query(
        `SELECT id, report_id, version FROM bi_report_versions
          WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
        [versionId, tenantId],
      );
      if (existingRes.rows.length === 0) return res.status(404).json({ error: "NOT_FOUND" });
      const existing = existingRes.rows[0] as { id: string; report_id: string; version: number };

      await pool.query(
        `DELETE FROM bi_report_versions WHERE id = $1 AND tenant_id = $2`,
        [versionId, tenantId],
      );

      void writeBiAudit({
        ...ctx,
        action: "delete",
        entityType: "report",
        entityId: existing.report_id,
        metadata: { versionId, version: existing.version },
      });

      return res.json({ ok: true, id: versionId, deleted: true });
    } catch (err) {
      console.error("[reportExtensions] DELETE /reports/versions/:versionId error:", err);
      return res.status(500).json({ error: "Internal server error" });
    }
  },
);

// ── 5. GET /reports/archive — list archived outputs ─────────────────────────
router.get(
  "/reports/archive",
  requirePermission("reports", "read"),
  async (req: Request, res: Response) => {
    try {
      const tenantId = requestContext(req).tenantId;
      if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id" });

      const reportId = req.query["reportId"] as string | undefined;
      const format = req.query["format"] as string | undefined;
      const from = req.query["from"] as string | undefined;
      const to = req.query["to"] as string | undefined;
      const limit = parseLimit(req.query["limit"], 50, 200);

      if (format && !ARCHIVE_FORMATS.includes(format)) {
        return res.status(400).json({ error: "INVALID_FORMAT", format });
      }
      if (from && isNaN(new Date(from).getTime())) {
        return res.status(400).json({ error: "Invalid 'from' date" });
      }
      if (to && isNaN(new Date(to).getTime())) {
        return res.status(400).json({ error: "Invalid 'to' date" });
      }

      const params: unknown[] = [tenantId];
      let where = "tenant_id = $1";
      if (reportId) {
        params.push(reportId);
        where += ` AND report_id = $${params.length}`;
      }
      if (format) {
        params.push(format);
        where += ` AND format = $${params.length}`;
      }
      if (from) {
        params.push(new Date(from));
        where += ` AND generated_at >= $${params.length}`;
      }
      if (to) {
        params.push(new Date(to));
        where += ` AND generated_at <= $${params.length}`;
      }

      const countRes = await pool.query(
        `SELECT COUNT(*)::int AS c FROM bi_report_archive WHERE ${where}`,
        params,
      );

      params.push(limit);
      const result = await pool.query(
        `SELECT id, tenant_id, report_id, report_name, format, output_url, recipients, generated_by_id, generated_at
           FROM bi_report_archive WHERE ${where} ORDER BY generated_at DESC LIMIT $${params.length}`,
        params,
      );

      return res.json({ rows: result.rows, total: countRes.rows[0]?.c ?? result.rows.length });
    } catch (err) {
      console.error("[reportExtensions] GET /reports/archive error:", err);
      return res.status(500).json({ error: "Internal server error" });
    }
  },
);

// ── 6. POST /reports/:id/archive — archive a generated output ───────────────
router.post(
  "/reports/:id/archive",
  requirePermission("reports", "write"),
  async (req: Request, res: Response) => {
    try {
      const ctx = requestContext(req);
      const tenantId = ctx.tenantId;
      if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id" });
      const id = String(req.params.id);

      const body = (req.body ?? {}) as Record<string, unknown>;
      const format = typeof body["format"] === "string" ? body["format"] : "";
      if (!ARCHIVE_FORMATS.includes(format)) {
        return res.status(400).json({ error: "INVALID_FORMAT", format });
      }
      const outputUrl = typeof body["outputUrl"] === "string" ? body["outputUrl"] : null;

      let recipients: string[] | null = null;
      if (body["recipients"] !== undefined) {
        if (!Array.isArray(body["recipients"])) {
          return res.status(422).json({ error: "VALIDATION_ERROR", fields: ["recipients"] });
        }
        recipients = (body["recipients"] as unknown[]).filter((r): r is string => typeof r === "string");
      }

      const reportRes = await pool.query(
        `SELECT id, name FROM reports_definitions WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
        [id, tenantId],
      );
      if (reportRes.rows.length === 0) return res.status(404).json({ error: "NOT_FOUND" });
      const report = reportRes.rows[0] as { id: string; name: string };

      const insertRes = await pool.query(
        `INSERT INTO bi_report_archive
           (tenant_id, report_id, report_name, format, output_url, recipients, generated_by_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING id, tenant_id, report_id, report_name, format, output_url, recipients, generated_by_id, generated_at`,
        [tenantId, id, report.name, format, outputUrl, recipients ? JSON.stringify(recipients) : null, ctx.userId],
      );

      void writeBiAudit({
        ...ctx,
        action: "create",
        entityType: "report",
        entityId: id,
        entityName: report.name,
        metadata: { archive: true, format },
      });

      return res.status(201).json(insertRes.rows[0]);
    } catch (err) {
      console.error("[reportExtensions] POST /reports/:id/archive error:", err);
      return res.status(500).json({ error: "Internal server error" });
    }
  },
);

// ── 7. DELETE /reports/archive/:archiveId — delete an archive entry (admin) ─
router.delete(
  "/reports/archive/:archiveId",
  requirePermission("reports", "admin"),
  async (req: Request, res: Response) => {
    try {
      const ctx = requestContext(req);
      const tenantId = ctx.tenantId;
      if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id" });
      const archiveId = String(req.params.archiveId);

      const existingRes = await pool.query(
        `SELECT id, report_id, report_name, format FROM bi_report_archive
          WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
        [archiveId, tenantId],
      );
      if (existingRes.rows.length === 0) return res.status(404).json({ error: "NOT_FOUND" });
      const existing = existingRes.rows[0] as { id: string; report_id: string | null; report_name: string; format: string };

      await pool.query(
        `DELETE FROM bi_report_archive WHERE id = $1 AND tenant_id = $2`,
        [archiveId, tenantId],
      );

      void writeBiAudit({
        ...ctx,
        action: "delete",
        entityType: "report",
        entityId: existing.report_id ?? null,
        entityName: existing.report_name,
        metadata: { archiveId, format: existing.format },
      });

      return res.json({ ok: true, id: archiveId, deleted: true });
    } catch (err) {
      console.error("[reportExtensions] DELETE /reports/archive/:archiveId error:", err);
      return res.status(500).json({ error: "Internal server error" });
    }
  },
);

// ── 8. POST /reports/:id/execute — parameterized execution ──────────────────
router.post(
  "/reports/:id/execute",
  requirePermission("reports", "read"),
  async (req: Request, res: Response) => {
    try {
      const ctx = requestContext(req);
      const tenantId = ctx.tenantId;
      if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id" });
      const id = String(req.params.id);

      const body = (req.body ?? {}) as Record<string, unknown>;
      const format = typeof body["format"] === "string" ? body["format"] : "json";
      if (!EXECUTE_FORMATS.includes(format)) {
        return res.status(400).json({ error: "INVALID_FORMAT", format });
      }
      const providedParams = (body["params"] && typeof body["params"] === "object" && !Array.isArray(body["params"]))
        ? (body["params"] as Record<string, unknown>)
        : {};

      const reportRes = await pool.query(
        `SELECT * FROM reports_definitions WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
        [id, tenantId],
      );
      if (reportRes.rows.length === 0) return res.status(404).json({ error: "NOT_FOUND" });
      const report = reportRes.rows[0] as ReportRow;

      const schema = parametersSchema(report);
      const resolved = resolveParameters(schema, providedParams);
      if (!resolved.ok) {
        return res.status(400).json({ error: resolved.error, key: resolved.key });
      }

      const sourceObject = report.source_object;
      if (!sourceObject || !SOURCE_OBJECT_MAP[sourceObject]) {
        return res.status(422).json({ error: "INVALID_SOURCE_OBJECT", message: "Report has no valid source_object" });
      }

      const fields = asArray(report.fields).map((f) => String(f));
      const aggregates = asArray(report.aggregates) as AggregateField[];
      const groupBy = asArray(report.group_by).map((g) => String(g));
      const orderBy = asArray(report.order_by) as OrderByClause[];
      const filters = asArray(report.filters) as ReportFilter[];
      const limit = Math.min(report.limit_rows ?? 1000, 10000);

      let built: { sql: string; params: unknown[] };
      try {
        built = buildReportSelect({
          sourceObject,
          fields,
          aggregates,
          groupBy,
          orderBy,
          filters,
          limit,
          tenantId,
          effectiveParams: resolved.values,
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        return res.status(422).json({ error: "VALIDATION_ERROR", message });
      }

      const result = await pool.query(built.sql, built.params);
      const rows = result.rows as Record<string, unknown>[];
      const executedAt = new Date().toISOString();

      void writeBiAudit({
        ...ctx,
        action: format === "json" ? "view" : "export",
        entityType: "report",
        entityId: id,
        entityName: report.name,
        metadata: { format, rowCount: rows.length, params: Object.keys(resolved.values) },
      });

      if (format === "csv" || format === "xlsx") {
        return res.json({
          rows,
          rowCount: rows.length,
          params: resolved.values,
          executedAt,
          format,
          downloadUrl: null,
        });
      }

      return res.json({ rows, rowCount: rows.length, params: resolved.values, executedAt });
    } catch (err) {
      console.error("[reportExtensions] POST /reports/:id/execute error:", err);
      return res.status(500).json({ error: "Internal server error" });
    }
  },
);

// ── 9. GET /reports/:id/drill-to — row-level drill-through (no aggregation) ─
router.get(
  "/reports/:id/drill-to",
  requirePermission("reports", "read"),
  async (req: Request, res: Response) => {
    try {
      const tenantId = requestContext(req).tenantId;
      if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id" });
      const id = String(req.params.id);

      const reportRes = await pool.query(
        `SELECT * FROM reports_definitions WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
        [id, tenantId],
      );
      if (reportRes.rows.length === 0) return res.status(404).json({ error: "NOT_FOUND" });
      const report = reportRes.rows[0] as ReportRow;

      const sourceObject = report.source_object;
      if (!sourceObject || !SOURCE_OBJECT_MAP[sourceObject]) {
        return res.status(422).json({ error: "INVALID_SOURCE_OBJECT", message: "Report has no valid source_object" });
      }

      const limit = parseLimit(req.query["limit"], 100, 500);

      let row: Record<string, unknown> | null = null;
      const rawRow = req.query["row"] as string | undefined;
      if (rawRow) {
        try {
          const parsed = JSON.parse(rawRow);
          if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
            row = parsed as Record<string, unknown>;
          } else {
            return res.status(400).json({ error: "INVALID_ROW", message: "'row' must be a JSON object" });
          }
        } catch {
          return res.status(400).json({ error: "INVALID_ROW", message: "'row' must be valid JSON" });
        }
      }

      const fields = asArray(report.fields).map((f) => String(f));

      let built: { sql: string; params: unknown[] };
      try {
        built = buildDrillToSelect({ sourceObject, fields, row, limit, tenantId });
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        return res.status(422).json({ error: "VALIDATION_ERROR", message });
      }

      const result = await pool.query(built.sql, built.params);
      const rows = result.rows as Record<string, unknown>[];

      return res.json({
        rows,
        rowCount: rows.length,
        sourceObject,
        executedAt: new Date().toISOString(),
      });
    } catch (err) {
      console.error("[reportExtensions] GET /reports/:id/drill-to error:", err);
      return res.status(500).json({ error: "Internal server error" });
    }
  },
);

// ── 10. GET /reports/extensions/status — capabilities manifest ──────────────
router.get(
  "/reports/extensions/status",
  requirePermission("reports", "read"),
  async (req: Request, res: Response) => {
    try {
      const tenantId = requestContext(req).tenantId;
      if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id" });

      const [archRes, verRes] = await Promise.all([
        pool.query(`SELECT COUNT(*)::int AS c FROM bi_report_archive WHERE tenant_id = $1`, [tenantId]),
        pool.query(`SELECT COUNT(*)::int AS c FROM bi_report_versions WHERE tenant_id = $1`, [tenantId]),
      ]);

      return res.json({
        versioning: true,
        archive: true,
        parameterized: true,
        drillThrough: true,
        exportFormats: REPORT_FORMATS,
        archivedCount: archRes.rows[0]?.c ?? 0,
        versionCount: verRes.rows[0]?.c ?? 0,
      });
    } catch (err) {
      console.error("[reportExtensions] GET /reports/extensions/status error:", err);
      return res.status(500).json({ error: "Internal server error" });
    }
  },
);

export default router;
