import { Router, Request, Response } from "express";
import { pool } from "../../db.js";
import { requirePermission } from "@Opseron/shared/middleware/requirePermission.js";

const router = Router();

// ── Source object → table name mapping ────────────────────────────────────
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

// ── Allowed fields per source object (whitelist to prevent SQL injection) ─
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

// ── Aggregate functions ────────────────────────────────────────────────────
const VALID_AGGREGATES = new Set(["count", "sum", "avg", "min", "max"]);

// ── Filter operators ───────────────────────────────────────────────────────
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
  direction?: "asc" | "desc";
}

interface CustomReportDefinition {
  sourceObject: string;
  fields?: string[];
  aggregates?: AggregateField[];
  filters?: ReportFilter[];
  groupBy?: string[];
  orderBy?: OrderByClause[];
  limit?: number;
}

// ── Identifier sanitizer (only allow alphanumeric + underscore) ────────────
function sanitizeIdentifier(name: string): string {
  if (!/^[a-z_][a-z0-9_]*$/i.test(name)) {
    throw new Error(`Invalid identifier: ${name}`);
  }
  return `"${name}"`;
}

// ── Build WHERE clause from filters ───────────────────────────────────────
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

// ── POST /reports/custom ──────────────────────────────────────────────────
router.post("/reports/custom", async (req: Request, res: Response) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    if (!tenantId) return res.status(400).json({ error: "x-tenant-id header required" });

    const body = req.body as CustomReportDefinition;

    // Validate source object
    if (!body.sourceObject || !SOURCE_OBJECT_MAP[body.sourceObject]) {
      return res.status(422).json({
        error: "INVALID_SOURCE_OBJECT",
        message: `sourceObject must be one of: ${Object.keys(SOURCE_OBJECT_MAP).join(", ")}`,
      });
    }

    const tableName = SOURCE_OBJECT_MAP[body.sourceObject]!;
    const allowedFields = ALLOWED_FIELDS[body.sourceObject]!;
    const fields = body.fields ?? [];
    const aggregates = body.aggregates ?? [];
    const filters = body.filters ?? [];
    const groupBy = body.groupBy ?? [];
    const orderBy = body.orderBy ?? [];
    const limit = Math.min(body.limit ?? 1000, 10000);

    // Validate fields
    for (const f of fields) {
      if (!allowedFields.includes(f)) {
        return res.status(422).json({ error: "INVALID_FIELD", field: f });
      }
    }

    // Validate aggregates
    for (const agg of aggregates) {
      if (!allowedFields.includes(agg.field)) {
        return res.status(422).json({ error: "INVALID_FIELD", field: agg.field });
      }
      if (!VALID_AGGREGATES.has(agg.aggregate.toLowerCase())) {
        return res.status(422).json({ error: "INVALID_AGGREGATE", aggregate: agg.aggregate });
      }
    }

    // Validate groupBy
    for (const g of groupBy) {
      if (!allowedFields.includes(g)) {
        return res.status(422).json({ error: "INVALID_FIELD", field: g });
      }
    }

    // Validate orderBy
    for (const o of orderBy) {
      if (!allowedFields.includes(o.field) && !aggregates.some((a) => (a.alias ?? `${a.aggregate}_${a.field}`) === o.field)) {
        return res.status(422).json({ error: "INVALID_ORDER_FIELD", field: o.field });
      }
    }

    // Must have at least fields or aggregates
    if (fields.length === 0 && aggregates.length === 0) {
      return res.status(422).json({ error: "FIELDS_OR_AGGREGATES_REQUIRED" });
    }

    // Build SELECT clause
    const selectParts: string[] = [];
    for (const f of fields) {
      selectParts.push(sanitizeIdentifier(f));
    }
    for (const agg of aggregates) {
      const fn = agg.aggregate.toUpperCase();
      const col = agg.field === "*" ? "*" : sanitizeIdentifier(agg.field);
      const alias = agg.alias ?? `${agg.aggregate}_${agg.field}`;
      selectParts.push(`${fn}(${col}) AS ${sanitizeIdentifier(alias)}`);
    }

    const params: unknown[] = [];

    // Build WHERE clause
    let whereClause = "";
    try {
      whereClause = buildWhereClause(filters, allowedFields, params, tenantId);
    } catch (err) {
      return res.status(422).json({ error: "INVALID_FILTER", message: (err as Error).message });
    }

    // Build GROUP BY clause
    // When aggregates are used, ALL non-aggregated SELECT fields must be in GROUP BY.
    let groupByClause = "";
    if (aggregates.length > 0 && fields.length > 0) {
      // Merge explicit groupBy with all selected fields to ensure every non-aggregate
      // column in SELECT is covered — prevents "must appear in GROUP BY" errors.
      const groupBySet = new Set([...fields, ...groupBy]);
      groupByClause = `GROUP BY ${[...groupBySet].map(sanitizeIdentifier).join(", ")}`;
    } else if (groupBy.length > 0) {
      groupByClause = `GROUP BY ${groupBy.map(sanitizeIdentifier).join(", ")}`;
    }

    // Build ORDER BY clause
    let orderByClause = "";
    if (orderBy.length > 0) {
      const parts = orderBy.map((o) => {
        const dir = o.direction?.toUpperCase() === "DESC" ? "DESC" : "ASC";
        // Check if it's an aggregate alias
        const isAlias = aggregates.some((a) => (a.alias ?? `${a.aggregate}_${a.field}`) === o.field);
        return isAlias ? `${sanitizeIdentifier(o.field)} ${dir}` : `${sanitizeIdentifier(o.field)} ${dir}`;
      });
      orderByClause = `ORDER BY ${parts.join(", ")}`;
    }

    const sql = `
      SELECT ${selectParts.join(", ")}
      FROM ${sanitizeIdentifier(tableName)}
      WHERE ${whereClause}
      ${groupByClause}
      ${orderByClause}
      LIMIT ${limit}
    `;

    const timeoutPromise = new Promise<never>((_, reject) =>
      setTimeout(() => reject({ timeout: true }), 15000),
    );

    let result: { rows: Record<string, unknown>[] };
    try {
      result = await Promise.race([
        pool.query(sql, params),
        timeoutPromise,
      ]) as { rows: Record<string, unknown>[] };
    } catch (e: unknown) {
      if (e && typeof e === "object" && "timeout" in e) {
        return res.status(504).json({
          error: "QUERY_TIMEOUT",
          message: "Query exceeded 15 seconds. Try narrowing your filters or reducing the field count.",
        });
      }
      throw e;
    }

    return res.json({
      sourceObject: body.sourceObject,
      fields,
      aggregates,
      filters,
      groupBy,
      orderBy,
      limit,
      rowCount: result.rows.length,
      rows: result.rows,
      executedAt: new Date().toISOString(),
    });
  } catch (err) {
    console.error("[reports/custom] error:", err);
    return res.status(500).json({
      error: "Internal server error",
      detail: err instanceof Error ? err.message : String(err),
    });
  }
});

// ── GET /reports/custom/schema — return available source objects and fields ─
router.get("/reports/custom/schema", (_req: Request, res: Response) => {
  return res.json({
    sourceObjects: Object.entries(ALLOWED_FIELDS).map(([key, fields]) => ({
      key,
      label: key.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()),
      fields: fields.map((f) => ({
        key: f,
        label: f.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()),
        type: inferFieldType(f),
      })),
    })),
    operators: [
      { key: "eq", label: "equals", valueRequired: true },
      { key: "neq", label: "not equals", valueRequired: true },
      { key: "gt", label: "greater than", valueRequired: true },
      { key: "lt", label: "less than", valueRequired: true },
      { key: "gte", label: "greater than or equal", valueRequired: true },
      { key: "lte", label: "less than or equal", valueRequired: true },
      { key: "contains", label: "contains", valueRequired: true },
      { key: "in", label: "in list", valueRequired: true },
      { key: "between", label: "between", valueRequired: true },
      { key: "is_null", label: "is empty", valueRequired: false },
      { key: "is_not_null", label: "is not empty", valueRequired: false },
    ],
    aggregates: ["count", "sum", "avg", "min", "max"],
  });
});

function inferFieldType(field: string): "string" | "number" | "date" | "boolean" | "uuid" {
  if (field === "id" || field.endsWith("_id")) return "uuid";
  if (field.endsWith("_at") || field.endsWith("_date") || field === "due_date" || field === "paid_at") return "date";
  if (["total_amount", "estimated_value", "annual_revenue", "total_gross", "total_net", "probability", "close_probability"].includes(field)) return "number";
  if (["sla_breached"].includes(field)) return "boolean";
  return "string";
}

export default router;

// ── POST /reports/custom/save — persist a custom report definition ─────────
router.post("/reports/custom/save", async (req: Request, res: Response) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    if (!tenantId) return res.status(400).json({ error: "x-tenant-id header required" });

    const body = req.body as {
      name?: string;
      description?: string;
      sourceObject?: string;
      fields?: string[];
      aggregates?: { field: string; aggregate: string; alias?: string }[];
      filters?: ReportFilter[];
      groupBy?: string[];
      orderBy?: { field: string; direction?: string }[];
      limit?: number;
    };

    if (!body.name?.trim()) {
      return res.status(422).json({ error: "VALIDATION_ERROR", fields: ["name"] });
    }
    if (!body.sourceObject || !SOURCE_OBJECT_MAP[body.sourceObject]) {
      return res.status(422).json({
        error: "INVALID_SOURCE_OBJECT",
        message: `sourceObject must be one of: ${Object.keys(SOURCE_OBJECT_MAP).join(", ")}`,
      });
    }

    const createdById = (req.headers["x-user-id"] as string) || "system";

    const result = await pool.query(
      `INSERT INTO reports_definitions
         (tenant_id, name, description, source_object, fields, aggregates, group_by, order_by, limit_rows, filters, created_by_id, metrics, dimensions)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
       RETURNING *`,
      [
        tenantId,
        body.name.trim(),
        body.description ?? null,
        body.sourceObject,
        JSON.stringify(body.fields ?? []),
        JSON.stringify(body.aggregates ?? []),
        JSON.stringify(body.groupBy ?? []),
        JSON.stringify(body.orderBy ?? []),
        Math.min(body.limit ?? 1000, 10000),
        JSON.stringify(body.filters ?? []),
        createdById,
        [],  // legacy metrics
        [],  // legacy dimensions
      ],
    );

    return res.status(201).json(result.rows[0]);
  } catch (err) {
    console.error("[reports/custom/save] error:", err);
    return res.status(500).json({ error: "Internal server error" });
  }
});

// ── POST /reports/custom/:id/schedule — schedule a saved custom report ─────
router.post("/reports/custom/:id/schedule", async (req: Request, res: Response) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    if (!tenantId) return res.status(400).json({ error: "x-tenant-id header required" });

    const { id } = req.params;

    // Verify the report definition exists
    const defResult = await pool.query(
      `SELECT id FROM reports_definitions WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
      [id, tenantId],
    );
    if (defResult.rows.length === 0) {
      return res.status(404).json({ error: "NOT_FOUND" });
    }

    const body = req.body as {
      cronExpression?: string;
      recipients?: string[];
    };

    const CRON_REGEX = /^(\*|[0-9,\-/]+)\s+(\*|[0-9,\-/]+)\s+(\*|[0-9,\-/]+)\s+(\*|[0-9,\-/]+)\s+(\*|[0-9,\-/]+)$/;

    if (!body.recipients || body.recipients.length === 0) {
      return res.status(422).json({ error: "VALIDATION_ERROR", fields: ["recipients"] });
    }
    if (!body.cronExpression || !CRON_REGEX.test(body.cronExpression.trim())) {
      return res.status(422).json({ error: "INVALID_CRON", expression: body.cronExpression });
    }

    const nextRunAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

    const result = await pool.query(
      `INSERT INTO reports_schedules (tenant_id, report_definition_id, cron_expression, recipients, is_enabled, next_run_at)
       VALUES ($1, $2, $3, $4, true, $5)
       RETURNING *`,
      [tenantId, id, body.cronExpression.trim(), body.recipients, nextRunAt],
    );

    return res.status(201).json(result.rows[0]);
  } catch (err) {
    console.error("[reports/custom/:id/schedule] error:", err);
    return res.status(500).json({ error: "Internal server error" });
  }
});

// ── POST /reports/custom/export — export custom report results ────────────
// Accepts the same body as POST /reports/custom plus a `format` query param
// Supported formats: csv, xlsx, pdf
router.post("/reports/custom/export", requirePermission("reports", "read"), async (req: Request, res: Response) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    if (!tenantId) return res.status(400).json({ error: "x-tenant-id header required" });

    const format = ((req.query["format"] as string | undefined) ?? "csv").toLowerCase();
    if (!["csv", "xlsx", "pdf"].includes(format)) {
      return res.status(422).json({ error: "INVALID_FORMAT", message: "format must be csv, xlsx, or pdf" });
    }

    const body = req.body as CustomReportDefinition;

    if (!body.sourceObject || !SOURCE_OBJECT_MAP[body.sourceObject]) {
      return res.status(422).json({ error: "INVALID_SOURCE_OBJECT" });
    }

    const tableName = SOURCE_OBJECT_MAP[body.sourceObject]!;
    const allowedFields = ALLOWED_FIELDS[body.sourceObject]!;
    const fields = body.fields ?? [];
    const aggregates = body.aggregates ?? [];
    const filters = body.filters ?? [];
    const groupBy = body.groupBy ?? [];
    const orderBy = body.orderBy ?? [];
    const limit = Math.min(body.limit ?? 10000, 50000);

    if (fields.length === 0 && aggregates.length === 0) {
      return res.status(422).json({ error: "FIELDS_OR_AGGREGATES_REQUIRED" });
    }

    const selectParts: string[] = [];
    for (const f of fields) {
      if (!allowedFields.includes(f)) return res.status(422).json({ error: "INVALID_FIELD", field: f });
      selectParts.push(sanitizeIdentifier(f));
    }
    for (const agg of aggregates) {
      if (!allowedFields.includes(agg.field)) return res.status(422).json({ error: "INVALID_FIELD", field: agg.field });
      if (!VALID_AGGREGATES.has(agg.aggregate.toLowerCase())) return res.status(422).json({ error: "INVALID_AGGREGATE" });
      const fn = agg.aggregate.toUpperCase();
      const col = agg.field === "*" ? "*" : sanitizeIdentifier(agg.field);
      const alias = agg.alias ?? `${agg.aggregate}_${agg.field}`;
      selectParts.push(`${fn}(${col}) AS ${sanitizeIdentifier(alias)}`);
    }

    const params: unknown[] = [];
    let whereClause = "";
    try {
      whereClause = buildWhereClause(filters, allowedFields, params, tenantId);
    } catch (err) {
      return res.status(422).json({ error: "INVALID_FILTER", message: (err as Error).message });
    }

    const groupByClause = groupBy.length > 0 ? `GROUP BY ${groupBy.map(sanitizeIdentifier).join(", ")}` : "";
    const orderByClause = orderBy.length > 0
      ? `ORDER BY ${orderBy.map((o) => `${sanitizeIdentifier(o.field)} ${o.direction?.toUpperCase() === "DESC" ? "DESC" : "ASC"}`).join(", ")}`
      : "";

    const sql = `SELECT ${selectParts.join(", ")} FROM ${sanitizeIdentifier(tableName)} WHERE ${whereClause} ${groupByClause} ${orderByClause} LIMIT ${limit}`;
    const result = await pool.query(sql, params);
    const rows = result.rows as Record<string, unknown>[];

    const filename = `report-${body.sourceObject}-${Date.now()}`;

    if (format === "csv") {
      const csv = toCSVExport(rows);
      res.setHeader("Content-Type", "text/csv");
      res.setHeader("Content-Disposition", `attachment; filename="${filename}.csv"`);
      return res.send(csv);
    }

    if (format === "xlsx") {
      const XLSX = await import("xlsx");
      const ws = XLSX.utils.json_to_sheet(rows);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, body.sourceObject);
      const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });
      res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
      res.setHeader("Content-Disposition", `attachment; filename="${filename}.xlsx"`);
      return res.send(buf);
    }

    if (format === "pdf") {
      const PDFDocument = (await import("pdfkit")).default;
      const doc = new PDFDocument({ margin: 40, size: "A4", layout: "landscape" });
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader("Content-Disposition", `attachment; filename="${filename}.pdf"`);
      doc.pipe(res);

      // Title
      doc.fontSize(14).font("Helvetica-Bold").text(`Report: ${body.sourceObject}`, { align: "left" });
      doc.fontSize(9).font("Helvetica").text(`Generated: ${new Date().toISOString()}`, { align: "left" });
      doc.moveDown(0.5);

      if (rows.length === 0) {
        doc.text("No data found.");
        doc.end();
        return;
      }

      const columns = Object.keys(rows[0]!);
      const colWidth = Math.min(120, Math.floor(750 / columns.length));

      // Header row
      doc.font("Helvetica-Bold").fontSize(8);
      let x = doc.page.margins.left;
      const headerY = doc.y;
      for (const col of columns) {
        doc.text(col, x, headerY, { width: colWidth, ellipsis: true });
        x += colWidth;
      }
      doc.moveDown(0.3);
      doc.moveTo(doc.page.margins.left, doc.y).lineTo(doc.page.width - doc.page.margins.right, doc.y).stroke();
      doc.moveDown(0.2);

      // Data rows
      doc.font("Helvetica").fontSize(7);
      for (const row of rows.slice(0, 500)) {
        if (doc.y > doc.page.height - 60) {
          doc.addPage();
        }
        x = doc.page.margins.left;
        const rowY = doc.y;
        for (const col of columns) {
          const val = row[col] === null || row[col] === undefined ? "" : String(row[col]);
          doc.text(val, x, rowY, { width: colWidth, ellipsis: true });
          x += colWidth;
        }
        doc.moveDown(0.15);
      }

      if (rows.length > 500) {
        doc.moveDown(0.5).font("Helvetica-Oblique").fontSize(8)
          .text(`Showing first 500 of ${rows.length} rows.`);
      }

      doc.end();
      return;
    }
    return res.status(500).json({ error: "Export failed" });
  } catch (err) {
    console.error("[reports/custom/export] error:", err);
    return res.status(500).json({ error: "Internal server error" });
  }
});

function toCSVExport(rows: Record<string, unknown>[]): string {
  if (rows.length === 0) return "";
  const headers = Object.keys(rows[0]!);
  const lines = [
    headers.join(","),
    ...rows.map((r) =>
      headers.map((h) => {
        const v = r[h];
        const s = v === null || v === undefined ? "" : String(v);
        return s.includes(",") || s.includes('"') || s.includes("\n")
          ? `"${s.replace(/"/g, '""')}"` : s;
      }).join(","),
    ),
  ];
  return lines.join("\n");
}
