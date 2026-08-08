import { Router, Request, Response } from "express";
import { pool } from "../../db.js";
import { requirePermission } from "@Opseron/shared/middleware/requirePermission.js";
import { writeBiAudit, requestContext } from "./biAudit.js";

// ════════════════════════════════════════════════════════════════════════════
// Phase 3.5.6 — Data Warehouse & Data Sources (materialized BI layer)
//
// Architectural rule: BI MUST NOT query production tables for dashboards.
// This module materializes aggregated snapshots (bi_warehouse_snapshots) from
// production tables into append-only, immutable period snapshots. Dashboards,
// analytics and the exec command center read ONLY from /reports/warehouse/query.
//
// Schema truth:
//   - bi_datasets              lib/db/src/schema/bi.ts:166 + init.sql:4982
//   - bi_warehouse_snapshots   lib/db/src/schema/bi.ts:182 + init.sql:4998
//   - bi_refresh_jobs          lib/db/src/schema/bi.ts:196 + init.sql:5013
//
// Security invariants:
//   - Parameterized SQL only. Identifiers are resolved exclusively through the
//     allowlist below (never user-supplied identifiers).
//   - Tenant isolation on every statement (tenant_id = $1 …).
//   - Every mutating route audits via writeBiAudit (non-blocking).
//   - append-only snapshots: a refresh ALWAYS inserts a new row — historical
//     snapshots for a (dataset_code, period, branch) are never overwritten.
// ════════════════════════════════════════════════════════════════════════════

type ColumnType = "text" | "numeric" | "date" | "boolean" | "uuid";

interface AllowlistTable {
  /** column name → data type (numeric columns are valid SUM/AVG measures). */
  columns: Record<string, ColumnType>;
  /** physical branch column, when the table has one. */
  branchColumn?: string;
}

// ── Verified against lib/db/src/schema/*.ts (single source of truth) ────────
// Every table below exists in lib/db and has a tenant_id column.
const MODULE_TABLES: Record<string, Record<string, AllowlistTable>> = {
  crm: {
    crm_accounts: {
      branchColumn: "branch_id",
      columns: {
        id: "uuid", tenant_id: "uuid", company_name: "text", industry: "text",
        size_tier: "text", website: "text", billing_address: "text",
        owner_id: "uuid", territory_id: "uuid", parent_account_id: "uuid",
        branch_id: "uuid", tax_id: "text", credit_limit: "numeric",
        preferred_currency: "text", payment_terms: "text", phone: "text",
        email: "text", is_deleted: "boolean", deleted_at: "date",
        merged_into: "uuid", created_at: "date", updated_at: "date",
      },
    },
    crm_contacts: {
      columns: {
        id: "uuid", tenant_id: "uuid", first_name: "text", last_name: "text",
        email: "text", phone: "text", job_title: "text",
        relationship_type: "text", address: "text", department: "text",
        language: "text", birthday: "date", is_decision_maker: "boolean",
        is_influencer: "boolean", is_purchasing_contact: "boolean",
        owner_id: "uuid", is_deleted: "boolean", deleted_at: "date",
        merged_into: "uuid", engagement_score: "numeric",
        last_contacted_at: "date", opted_out: "boolean", created_at: "date",
        updated_at: "date",
      },
    },
    crm_activities: {
      columns: {
        id: "uuid", tenant_id: "uuid", entity_type: "text", entity_id: "uuid",
        activity_type: "text", subject: "text", description: "text",
        due_date: "date", completed_at: "date", assigned_to_user_id: "uuid",
        outcome: "text", outcome_notes: "text", status: "text",
        created_at: "date", updated_at: "date",
      },
    },
    opportunities: {
      branchColumn: "branch_id",
      columns: {
        id: "uuid", tenant_id: "uuid", owner_id: "uuid", lead_id: "uuid",
        name: "text", company_name: "text", stage: "text",
        forecast_category: "text", close_probability: "numeric",
        estimated_value: "numeric", currency: "text", probability: "numeric",
        close_date: "date", description: "text", lost_reason: "text",
        converted_project_id: "uuid", account_id: "uuid", branch_id: "uuid",
        created_at: "date", updated_at: "date",
      },
    },
    leads: {
      branchColumn: "branch_id",
      columns: {
        id: "uuid", tenant_id: "uuid", owner_id: "uuid", company_name: "text",
        contact_name: "text", contact_email: "text", contact_phone: "text",
        job_title: "text", website: "text", industry: "text", status: "text",
        source: "text", estimated_value: "numeric", currency: "text",
        description: "text", notes: "text", lead_score: "numeric",
        stage_changed_at: "date", converted_at: "date",
        converted_opportunity_id: "uuid", merged_into: "uuid",
        branch_id: "uuid", created_at: "date", updated_at: "date",
      },
    },
  },

  finance: {
    finance_customer_invoices: {
      branchColumn: "branch_id",
      columns: {
        id: "uuid", tenant_id: "uuid", customer_id: "uuid",
        commerce_invoice_id: "uuid", invoice_number: "text",
        invoice_date: "date", due_date: "date", currency: "text",
        total: "numeric", outstanding: "numeric", status: "text",
        document_type: "text", journal_entry_id: "uuid", branch_id: "uuid",
        created_at: "date", updated_at: "date",
      },
    },
    finance_journal_entries: {
      branchColumn: "branch_id",
      columns: {
        id: "uuid", tenant_id: "uuid", entry_number: "text", status: "text",
        description: "text", reference_type: "text", reference_id: "uuid",
        posted_by_id: "uuid", posted_at: "date", period_year: "numeric",
        period_month: "numeric", branch_id: "uuid", source_branch_id: "uuid",
        intercompany_ref: "uuid", company_id: "uuid",
        approval_level: "numeric", required_approval_level: "numeric",
        approved_by_id: "uuid", approved_at: "date", created_at: "date",
      },
    },
    finance_expense_reports: {
      columns: {
        id: "uuid", tenant_id: "uuid", submitted_by_id: "uuid",
        title: "text", description: "text", total_amount: "numeric",
        currency: "text", status: "text", approved_by_id: "uuid",
        approved_at: "date", rejected_by_id: "uuid", rejected_at: "date",
        rejection_reason: "text", workflow_run_id: "uuid",
        created_at: "date", updated_at: "date",
      },
    },
  },

  hr: {
    hr_employees: {
      branchColumn: "branch_id",
      columns: {
        id: "uuid", tenant_id: "uuid", user_id: "uuid",
        employee_number: "text", first_name: "text", last_name: "text",
        email: "text", phone: "text", date_of_birth: "date", gender: "text",
        marital_status: "text", national_id: "text", salary_grade: "text",
        hire_date: "date", employment_type: "text", department: "text",
        department_id: "uuid", job_title: "text", manager_id: "uuid",
        status: "text", terminated_at: "date", termination_reason: "text",
        branch_id: "uuid", deleted_at: "date", created_at: "date",
        updated_at: "date",
      },
    },
    hr_payroll_runs: {
      columns: {
        id: "uuid", tenant_id: "uuid", run_date: "date",
        period_start: "date", period_end: "date", status: "text",
        currency: "text", approved_by_id: "uuid", approved_at: "date",
        locked: "boolean", version: "numeric", previous_run_id: "uuid",
        adjustment_run: "boolean", notes: "text", created_at: "date",
        updated_at: "date",
      },
    },
    // total_net lives on hr_payslips (not hr_payroll_runs) — verified schema.
    hr_payslips: {
      columns: {
        id: "uuid", tenant_id: "uuid", payroll_run_id: "uuid",
        employee_id: "uuid", gross_pay: "numeric", deductions: "numeric",
        tax_amount: "numeric", social_security_amount: "numeric",
        benefits_amount: "numeric", net_pay: "numeric", currency: "text",
        payment_status: "text", created_at: "date",
      },
    },
  },

  mrp: {
    mrp_inventory: {
      branchColumn: "branch_id",
      columns: {
        id: "uuid", tenant_id: "uuid", branch_id: "uuid", sku_id: "uuid",
        warehouse_location: "text", quantity_on_hand: "numeric",
        reserved_quantity: "numeric", reorder_point: "numeric",
        safety_stock: "numeric", created_at: "date", updated_at: "date",
      },
    },
    mrp_work_orders: {
      branchColumn: "branch_id",
      columns: {
        id: "uuid", tenant_id: "uuid", branch_id: "uuid",
        product_sku_id: "uuid", bom_id: "uuid", bom_version: "text",
        planned_quantity: "numeric", actual_quantity: "numeric",
        scheduled_start: "date", scheduled_end: "date", actual_start: "date",
        actual_end: "date", work_center: "text", available_hours: "numeric",
        scheduled_hours: "numeric", batch_number: "text", priority: "numeric",
        status: "text", paused_at: "date", block_reason: "text",
        released_at: "date", completed_at: "date", created_by_id: "uuid",
        created_at: "date", updated_at: "date",
      },
    },
    mrp_boms: {
      branchColumn: "branch_id",
      columns: {
        id: "uuid", tenant_id: "uuid", branch_id: "uuid",
        parent_sku_id: "uuid", version: "text", type: "text", status: "text",
        description: "text", effective_from: "date", effective_to: "date",
        is_locked: "boolean", is_template: "boolean", template_name: "text",
        base_bom_id: "uuid", approved_by_id: "uuid", approved_at: "date",
        created_by_id: "uuid", created_at: "date", updated_at: "date",
      },
    },
  },

  inventory: {
    procurement_inventory: {
      columns: {
        id: "uuid", tenant_id: "uuid", sku_id: "uuid",
        warehouse_location: "text", bin_id: "uuid",
        on_hand_quantity: "numeric", reserved_quantity: "numeric",
        available_quantity: "numeric", reorder_point: "numeric",
        updated_at: "date",
      },
    },
  },

  procurement: {
    procurement_purchase_orders: {
      branchColumn: "branch_id",
      columns: {
        id: "uuid", tenant_id: "uuid", purchase_request_id: "uuid",
        vendor_id: "uuid", po_number: "text", delivery_address: "text",
        payment_terms: "text", currency: "text", total: "numeric",
        status: "text", branch_id: "uuid", created_at: "date",
        updated_at: "date",
      },
    },
    procurement_po_line_items: {
      columns: {
        id: "uuid", tenant_id: "uuid", purchase_order_id: "uuid",
        sku_id: "uuid", description: "text", quantity: "numeric",
        received_quantity: "numeric", unit_cost: "numeric",
        line_total: "numeric",
      },
    },
    procurement_rfqs: {
      branchColumn: "branch_id",
      columns: {
        id: "uuid", tenant_id: "uuid", rfq_number: "text", title: "text",
        description: "text", response_deadline: "date", status: "text",
        created_by_id: "uuid", awarded_vendor_id: "uuid", branch_id: "uuid",
        created_at: "date", updated_at: "date",
      },
    },
  },

  projects: {
    projects: {
      branchColumn: "branch_id",
      columns: {
        id: "uuid", tenant_id: "uuid", manager_id: "uuid",
        opportunity_id: "uuid", order_id: "uuid", quotation_id: "uuid",
        name: "text", description: "text", status: "text", priority: "text",
        start_date: "date", target_end_date: "date", actual_end_date: "date",
        customer_name: "text", account_id: "uuid", notes: "text",
        branch_id: "uuid", created_at: "date", updated_at: "date",
        health_score: "numeric", budget_util: "numeric",
      },
    },
    project_tasks: {
      columns: {
        id: "uuid", tenant_id: "uuid", project_id: "uuid",
        milestone_id: "uuid", assignee_id: "uuid", created_by_id: "uuid",
        title: "text", description: "text", status: "text", priority: "text",
        start_date: "date", due_date: "date", completed_at: "date",
        estimated_hours: "numeric", logged_hours: "numeric",
        actual_hours: "numeric", depends_on_task_id: "uuid",
        created_at: "date", updated_at: "date",
      },
    },
  },

  tickets: {
    tickets: {
      branchColumn: "branch_id",
      columns: {
        id: "uuid", tenant_id: "uuid", reported_by_id: "uuid",
        assigned_to_id: "uuid", project_id: "uuid", account_id: "uuid",
        ticket_number: "text", title: "text", description: "text",
        status: "text", priority: "text", type: "text", category: "text",
        resolution: "text", source: "text", customer_email: "text",
        sla_deadline: "date", sla_breached: "boolean", escalated_at: "date",
        escalated_to_id: "uuid", resolved_at: "date", closed_at: "date",
        branch_id: "uuid", created_at: "date", updated_at: "date",
      },
    },
    ticket_csat_ratings: {
      columns: {
        id: "uuid", tenant_id: "uuid", ticket_id: "uuid",
        rating: "numeric", comment: "text", created_by: "uuid",
        created_at: "date",
      },
    },
  },

  workflows: {
    workflow_runs: {
      columns: {
        id: "uuid", tenant_id: "uuid", workflow_id: "uuid", status: "text",
        input_json: "text", output_json: "text", error_message: "text",
        is_test: "boolean", started_at: "date", finished_at: "date",
      },
    },
  },

  audit: {
    bi_audit_log: {
      branchColumn: "branch_id",
      columns: {
        id: "uuid", tenant_id: "uuid", user_id: "uuid", action: "text",
        entity_type: "text", entity_id: "uuid", entity_name: "text",
        branch_id: "uuid", metadata: "text", occurred_at: "date",
      },
    },
    auth_audit_logs: {
      columns: {
        id: "uuid", user_id: "uuid", tenant_id: "uuid", action: "text",
        resource: "text", resource_id: "text", ip_address: "text",
        user_agent: "text", metadata: "text", outcome: "text",
        service_name: "text", content_hash: "text", created_at: "date",
      },
    },
  },
};

const ALLOWED_MODULES = Object.keys(MODULE_TABLES);
const REFRESH_MODES = ["batch", "incremental", "streaming"];
const PERIODS = ["day", "week", "month", "quarter", "year"];
const AGG_FNS = new Set(["SUM", "AVG", "COUNT", "MIN", "MAX"]);

// ── Types ───────────────────────────────────────────────────────────────────

type FieldType = "dimension" | "measure" | "date";

interface SchemaField {
  name: string;
  type: FieldType;
  expression: string;
  format?: string;
}

type SnapshotRow = Record<string, unknown>;

/** Thrown when a field/expression references a table/column outside the allowlist. */
class FieldNotAllowedError extends Error {}

/** Thrown for malformed user input (invalid period, bad dates, etc.). */
class ValidationError extends Error {}

// ── Expression parsing ──────────────────────────────────────────────────────

const AGG_WRAPPER_RE = /^(SUM|AVG|COUNT|MIN|MAX)\s*\(\s*(.+?)\s*\)$/i;

function parseExpression(expr: string): {
  fn?: string;
  target: string;
  countStar: boolean;
} {
  const trimmed = expr.trim();
  const m = AGG_WRAPPER_RE.exec(trimmed);
  if (m) {
    const fn = m[1]!.toUpperCase();
    const target = m[2]!.trim();
    return { fn, target, countStar: target === "*" };
  }
  return { target: trimmed, countStar: trimmed === "*" };
}

function resolveTarget(target: string, sourceTable?: string): { table: string; column: string } {
  if (target.includes(".")) {
    const [table, column, ...rest] = target.split(".");
    if (!table || !column || rest.length > 0) {
      throw new FieldNotAllowedError(`Invalid expression target '${target}'`);
    }
    return { table, column };
  }
  if (!sourceTable) {
    throw new FieldNotAllowedError(`Expression '${target}' must be qualified (table.column) when no source_object is set`);
  }
  return { table: sourceTable, column: target };
}

// ── Schema_def normalization (create/update validation) ─────────────────────

function normalizeFieldDef(raw: unknown): SchemaField {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new ValidationError("Each schema_def entry must be an object");
  }
  const f = raw as Record<string, unknown>;
  if (typeof f["name"] !== "string" || !f["name"].trim()) {
    throw new ValidationError("schema_def entry missing 'name'");
  }
  const name = f["name"].trim();
  if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(name)) {
    throw new ValidationError(`Invalid field name '${name}' (alphanumeric + underscore only)`);
  }
  const type = f["type"];
  if (type !== "dimension" && type !== "measure" && type !== "date") {
    throw new ValidationError(`Field '${name}' type must be dimension|measure|date`);
  }
  if (typeof f["expression"] !== "string" || !f["expression"].trim()) {
    throw new ValidationError(`Field '${name}' missing 'expression'`);
  }
  const expression = f["expression"].trim();
  const format = typeof f["format"] === "string" && f["format"].trim() ? f["format"].trim() : undefined;
  return { name, type: type as FieldType, expression, format };
}

function normalizeSchemaDef(raw: unknown): SchemaField[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    throw new ValidationError("schema_def must be a non-empty array");
  }
  const normalized = raw.map(normalizeFieldDef);
  const seen = new Set<string>();
  for (const field of normalized) {
    if (seen.has(field.name)) throw new ValidationError(`Duplicate field name '${field.name}'`);
    seen.add(field.name);
  }
  return normalized;
}

// ── Period bucketing (batch refresh) ────────────────────────────────────────

/** Infer the period bucket from a 5-field cron expression (heuristic). */
function inferPeriodFromCron(cron?: string | null): string {
  if (!cron) return "day";
  const parts = cron.trim().split(/\s+/);
  if (parts.length !== 5) return "day";
  const [, , dom, month, dow] = parts;
  if (month !== "*" && !month.includes("/")) return "year";
  if (month === "*/3") return "quarter";
  if (dom === "1" && month === "*") return "month";
  if (dow !== "*" && dom === "*") return "week";
  return "day";
}

function bucketRange(period: string, now: Date): { start: Date; end: Date } {
  const y = now.getFullYear();
  const m = now.getMonth();
  switch (period) {
    case "week": {
      const day = now.getDay();
      const diff = now.getDate() - day + (day === 0 ? -6 : 1);
      return { start: new Date(y, m, diff), end: new Date(y, m, diff + 7) };
    }
    case "month":
      return { start: new Date(y, m, 1), end: new Date(y, m + 1, 1) };
    case "quarter": {
      const q = Math.floor(m / 3);
      return { start: new Date(y, q * 3, 1), end: new Date(y, q * 3 + 3, 1) };
    }
    case "year":
      return { start: new Date(y, 0, 1), end: new Date(y + 1, 0, 1) };
    case "day":
    default: {
      const start = new Date(y, m, now.getDate());
      return { start, end: new Date(y, m, now.getDate() + 1) };
    }
  }
}

function computePeriodRange(opts: {
  from?: string;
  to?: string;
  period?: string;
  cron?: string | null;
}): { start: Date; end: Date } {
  if (opts.from || opts.to) {
    const start = opts.from ? new Date(opts.from) : new Date(0);
    const end = opts.to ? new Date(opts.to) : new Date("9999-12-31T23:59:59.999Z");
    if (isNaN(start.getTime())) throw new ValidationError(`Invalid 'from' date '${opts.from}'`);
    if (isNaN(end.getTime())) throw new ValidationError(`Invalid 'to' date '${opts.to}'`);
    if (start.getTime() > end.getTime()) throw new ValidationError("'from' must be before 'to'");
    return { start, end };
  }
  const period = opts.period ?? inferPeriodFromCron(opts.cron);
  if (!PERIODS.includes(period)) {
    throw new ValidationError(`period must be one of ${PERIODS.join("|")}`);
  }
  return bucketRange(period, new Date());
}

// ── Refresh engine: build + run ONE parameterized SELECT ───────────────────

interface RefreshSql {
  sql: string;
  params: unknown[];
  period: { start: Date; end: Date };
}

type DatasetRow = {
  id: string;
  code: string;
  name: string;
  module: string;
  schema_def: SchemaField[];
  source_object: string | null;
  refresh_mode: string;
  refresh_cron: string | null;
  is_active: boolean;
};

function buildRefreshSelect(
  tenantId: string,
  dataset: DatasetRow,
  opts: { period?: string; branch?: string; from?: string; to?: string },
): RefreshSql {
  const moduleTables = MODULE_TABLES[dataset.module];
  if (!moduleTables) {
    throw new FieldNotAllowedError(`Module not supported: '${dataset.module}'`);
  }

  let sourceTable: string | undefined = dataset.source_object ?? undefined;
  const resolved: {
    field: SchemaField;
    table: string;
    column: string;
    fn?: string;
    countStar: boolean;
  }[] = [];
  const referencedTables = new Set<string>();

  for (const field of dataset.schema_def) {
    if (field.type !== "dimension" && field.type !== "measure" && field.type !== "date") {
      throw new FieldNotAllowedError(`Field '${field.name}' has invalid type '${field.type}'`);
    }
    const { fn, target, countStar } = parseExpression(field.expression);

    if (field.type !== "measure" && countStar) {
      throw new FieldNotAllowedError(`Field '${field.name}': '*' is only valid for measure fields`);
    }

    let table = sourceTable ?? "";
    let column = "*";
    if (!countStar) {
      const targetRef = resolveTarget(target, sourceTable);
      table = targetRef.table;
      column = targetRef.column;

      if (field.type === "measure" && target.includes(".")) {
        sourceTable = sourceTable ?? table;
      }
    }
    if (table) referencedTables.add(table);

    // ── Allowlist enforcement (never trust caller-supplied identifiers) ──
    if (!countStar) {
      const tableDef = moduleTables[table];
      if (!tableDef) {
        throw new FieldNotAllowedError(`Table not allowed for module '${dataset.module}': ${table}`);
      }
      const colType = tableDef.columns[column];
      if (!colType) {
        throw new FieldNotAllowedError(`Column not allowed: ${table}.${column}`);
      }
      const agg = fn ?? "SUM";
      if (field.type === "measure" && (agg === "SUM" || agg === "AVG") && colType !== "numeric") {
        throw new FieldNotAllowedError(
          `Field '${field.name}': ${agg} requires a numeric column, got ${table}.${column}`,
        );
      }
      if (field.type === "measure" && (agg === "MIN" || agg === "MAX") && colType !== "numeric" && colType !== "date") {
        throw new FieldNotAllowedError(
          `Field '${field.name}': ${agg} requires a numeric or date column, got ${table}.${column}`,
        );
      }
    }

    resolved.push({ field, table, column, fn, countStar });
  }

  // A single SELECT needs a single source table.
  if (referencedTables.size > 1) {
    throw new FieldNotAllowedError(
      `Dataset fields reference multiple tables (${[...referencedTables].join(", ")}); set a single source_object`,
    );
  }
  if (!sourceTable) {
    sourceTable = referencedTables.size === 1 ? [...referencedTables][0] : undefined;
  }
  if (!sourceTable) {
    throw new FieldNotAllowedError("Cannot resolve source table: set source_object or use table.column expressions");
  }

  const tableDef = moduleTables[sourceTable];
  if (!tableDef) {
    throw new FieldNotAllowedError(`source_object not allowed for module '${dataset.module}': ${sourceTable}`);
  }

  const selectParts: string[] = [];
  const groupByParts: string[] = [];
  const params: unknown[] = [tenantId];

  for (const r of resolved) {
    const columnRef = r.countStar ? "*" : `"${r.table}"."${r.column}"`;
    if (r.field.type === "measure") {
      const agg = r.fn ?? "SUM";
      if (!AGG_FNS.has(agg)) throw new FieldNotAllowedError(`Unknown aggregate '${agg}'`);
      const expr = r.countStar ? "*" : `"${r.table}"."${r.column}"`;
      selectParts.push(`${agg}(${expr}) AS "${r.field.name}"`);
    } else {
      selectParts.push(`${columnRef} AS "${r.field.name}"`);
      groupByParts.push(columnRef);
    }
  }

  let where = `"tenant_id" = $1`;
  if (opts.branch && tableDef.branchColumn) {
    params.push(opts.branch);
    where += ` AND ("${tableDef.branchColumn}" = $${params.length} OR "${tableDef.branchColumn}" IS NULL)`;
  }

  const sql =
    `SELECT ${selectParts.join(", ")} FROM "${sourceTable}" WHERE ${where}` +
    (groupByParts.length > 0 ? ` GROUP BY ${groupByParts.join(", ")}` : "");

  const period = computePeriodRange({
    period: opts.period,
    from: opts.from,
    to: opts.to,
    cron: dataset.refresh_cron,
  });

  return { sql, params, period };
}

async function finishJob(
  jobId: string,
  status: "success" | "failed",
  rowsLoaded: number,
  errorMessage?: string,
): Promise<void> {
  try {
    await pool.query(
      `UPDATE bi_refresh_jobs
         SET status = $1, rows_loaded = $2, error_message = $3, completed_at = NOW()
       WHERE id = $4`,
      [status, rowsLoaded, errorMessage ?? null, jobId],
    );
  } catch (err) {
    console.error("[warehouse] failed to finalize refresh job:", err);
  }
}

async function runRefresh(
  tenantId: string,
  dataset: DatasetRow,
  opts: { period?: string; branch?: string; from?: string; to?: string },
): Promise<
  | { ok: true; rowsLoaded: number; snapshot: SnapshotRow }
  | { ok: false; error: string; code: "FIELD_NOT_ALLOWED" | "VALIDATION_ERROR" | "REFRESH_FAILED" }
> {
  const jobRes = await pool.query(
    `INSERT INTO bi_refresh_jobs (tenant_id, dataset_id, dataset_code, status)
     VALUES ($1, $2, $3, 'running')
     RETURNING id`,
    [tenantId, dataset.id, dataset.code],
  );
  const jobId = jobRes.rows[0]!.id as string;

  try {
    const built = buildRefreshSelect(tenantId, dataset, opts);
    const result = await pool.query(built.sql, built.params);
    const rows = result.rows as SnapshotRow[];
    const branchId = opts.branch ?? null;

    // Append-only: always INSERT a NEW row. Historical snapshots never change.
    const snapRes = await pool.query(
      `INSERT INTO bi_warehouse_snapshots
         (tenant_id, dataset_id, dataset_code, period_start, period_end, branch_id, data, row_count, refreshed_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW())
       RETURNING id, dataset_id, dataset_code, period_start, period_end, branch_id, row_count, refreshed_at`,
      [tenantId, dataset.id, dataset.code, built.period.start, built.period.end, branchId, JSON.stringify(rows), rows.length],
    );
    const snapshot = snapRes.rows[0] as SnapshotRow;

    await finishJob(jobId, "success", rows.length);
    return { ok: true, rowsLoaded: rows.length, snapshot };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await finishJob(jobId, "failed", 0, message);
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Unknown refresh error",
      code:
        err instanceof FieldNotAllowedError
          ? "FIELD_NOT_ALLOWED"
          : err instanceof ValidationError
            ? "VALIDATION_ERROR"
            : "REFRESH_FAILED",
    };
  }
}

// ── Bounded concurrency helper ──────────────────────────────────────────────

async function runWithConcurrency<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await fn(items[index]!);
    }
  });
  await Promise.all(workers);
  return results;
}

function parseLimit(value: unknown, fallback: number, max: number): number {
  const n = parseInt(String(value ?? ""), 10);
  if (Number.isNaN(n) || n <= 0) return fallback;
  return Math.min(n, max);
}

// ── Router ──────────────────────────────────────────────────────────────────

const router = Router();

// ── Dataset registry ────────────────────────────────────────────────────────

// GET /reports/datasets?module=&active=
router.get("/reports/datasets", requirePermission("reports", "read"), async (req: Request, res: Response) => {
  try {
    const tenantId = requestContext(req).tenantId;
    if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id" });

    const module = req.query["module"] as string | undefined;
    const active = req.query["active"] as string | undefined;
    if (module && !ALLOWED_MODULES.includes(module)) {
      return res.status(400).json({ error: "INVALID_MODULE", module });
    }

    const params: unknown[] = [tenantId];
    let where = "tenant_id = $1";
    if (module) {
      params.push(module);
      where += ` AND module = $${params.length}`;
    }
    if (active === "true") where += " AND is_active = true";
    else if (active === "false") where += " AND is_active = false";

    const result = await pool.query(
      `SELECT id, tenant_id, code, name, module, schema_def, source_object, refresh_mode, refresh_cron, is_active, created_at
         FROM bi_datasets WHERE ${where} ORDER BY created_at DESC`,
      params,
    );
    return res.json({ rows: result.rows, total: result.rows.length });
  } catch (err) {
    console.error("[warehouse] GET /reports/datasets error:", err);
    return res.status(500).json({ error: "Internal server error" });
  }
});

// GET /reports/datasets/:id — dataset + latest snapshot meta
router.get("/reports/datasets/:id", requirePermission("reports", "read"), async (req: Request, res: Response) => {
  try {
    const tenantId = requestContext(req).tenantId;
    if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id" });
    const id = String(req.params.id);

    const dsRes = await pool.query(
      `SELECT id, tenant_id, code, name, module, schema_def, source_object, refresh_mode, refresh_cron, is_active, created_at
         FROM bi_datasets WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
      [id, tenantId],
    );
    if (dsRes.rows.length === 0) return res.status(404).json({ error: "NOT_FOUND" });
    const dataset = dsRes.rows[0] as DatasetRow;

    const snapRes = await pool.query(
      `SELECT id, dataset_id, dataset_code, period_start, period_end, branch_id, row_count, refreshed_at
         FROM bi_warehouse_snapshots
        WHERE tenant_id = $1 AND dataset_code = $2
        ORDER BY refreshed_at DESC LIMIT 1`,
      [tenantId, dataset.code],
    );
    return res.json({ ...dataset, latestSnapshot: snapRes.rows[0] ?? null });
  } catch (err) {
    console.error("[warehouse] GET /reports/datasets/:id error:", err);
    return res.status(500).json({ error: "Internal server error" });
  }
});

// POST /reports/datasets — create dataset
router.post("/reports/datasets", requirePermission("reports", "write"), async (req: Request, res: Response) => {
  try {
    const ctx = requestContext(req);
    const tenantId = ctx.tenantId;
    if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id" });

    const body = req.body as Record<string, unknown>;
    const code = typeof body["code"] === "string" ? body["code"].trim() : "";
    const name = typeof body["name"] === "string" ? body["name"].trim() : "";
    const module = typeof body["module"] === "string" ? body["module"].trim() : "";
    const sourceObject = typeof body["source_object"] === "string" && body["source_object"].trim()
      ? body["source_object"].trim()
      : null;
    const refreshMode = typeof body["refresh_mode"] === "string" ? body["refresh_mode"] : "batch";
    const refreshCron = typeof body["refresh_cron"] === "string" ? body["refresh_cron"] : null;

    if (!code) return res.status(422).json({ error: "VALIDATION_ERROR", fields: ["code"] });
    if (!name) return res.status(422).json({ error: "VALIDATION_ERROR", fields: ["name"] });
    if (!module) return res.status(422).json({ error: "VALIDATION_ERROR", fields: ["module"] });
    if (!ALLOWED_MODULES.includes(module)) {
      return res.status(422).json({ error: "INVALID_MODULE", module, allowed: ALLOWED_MODULES });
    }
    if (!REFRESH_MODES.includes(refreshMode)) {
      return res.status(422).json({ error: "INVALID_REFRESH_MODE", refresh_mode: refreshMode });
    }

    let schemaDef: SchemaField[];
    try {
      schemaDef = normalizeSchemaDef(body["schema_def"]);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return res.status(422).json({ error: "VALIDATION_ERROR", message });
    }

    if (sourceObject && !MODULE_TABLES[module]?.[sourceObject]) {
      return res.status(422).json({ error: "INVALID_SOURCE_OBJECT", source_object: sourceObject });
    }

    const insertRes = await pool.query(
      `INSERT INTO bi_datasets
         (tenant_id, code, name, module, schema_def, source_object, refresh_mode, refresh_cron, is_active)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, true)
       RETURNING id, tenant_id, code, name, module, schema_def, source_object, refresh_mode, refresh_cron, is_active, created_at`,
      [tenantId, code, name, module, JSON.stringify(schemaDef), sourceObject, refreshMode, refreshCron],
    );
    const created = insertRes.rows[0];

    void writeBiAudit({
      ...ctx,
      action: "create",
      entityType: "dataset",
      entityId: created.id,
      entityName: code,
      metadata: { module, sourceObject, refreshMode },
    });

    return res.status(201).json(created);
  } catch (err) {
    console.error("[warehouse] POST /reports/datasets error:", err);
    const message = err instanceof Error ? err.message : String(err);
    if (message.includes("bi_datasets_code_unique") || message.includes("duplicate key")) {
      return res.status(409).json({ error: "CODE_ALREADY_EXISTS" });
    }
    return res.status(500).json({ error: "Internal server error" });
  }
});

// PATCH /reports/datasets/:id — update dataset
router.patch("/reports/datasets/:id", requirePermission("reports", "write"), async (req: Request, res: Response) => {
  try {
    const ctx = requestContext(req);
    const tenantId = ctx.tenantId;
    if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id" });
    const id = String(req.params.id);

    const existingRes = await pool.query(
      `SELECT * FROM bi_datasets WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
      [id, tenantId],
    );
    if (existingRes.rows.length === 0) return res.status(404).json({ error: "NOT_FOUND" });
    const existing = existingRes.rows[0] as DatasetRow;

    const body = req.body as Record<string, unknown>;
    const sets: string[] = [];
    const params: unknown[] = [];
    const updatedFields: string[] = [];
    let effectiveModule = existing.module;

    if ("name" in body) {
      const name = typeof body["name"] === "string" ? body["name"].trim() : "";
      if (!name) return res.status(422).json({ error: "VALIDATION_ERROR", fields: ["name"] });
      sets.push(`name = $${params.length + 1}`);
      params.push(name);
      updatedFields.push("name");
    }
    if ("module" in body) {
      const module = typeof body["module"] === "string" ? body["module"] : "";
      if (!ALLOWED_MODULES.includes(module)) {
        return res.status(422).json({ error: "INVALID_MODULE", module });
      }
      sets.push(`module = $${params.length + 1}`);
      params.push(module);
      updatedFields.push("module");
      effectiveModule = module;
    }
    if ("schema_def" in body) {
      let schemaDef: SchemaField[];
      try {
        schemaDef = normalizeSchemaDef(body["schema_def"]);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        return res.status(422).json({ error: "VALIDATION_ERROR", message });
      }
      sets.push(`schema_def = $${params.length + 1}`);
      params.push(JSON.stringify(schemaDef));
      updatedFields.push("schema_def");
    }
    if ("source_object" in body) {
      const sourceObject = body["source_object"] == null ? null
        : (typeof body["source_object"] === "string" && body["source_object"].trim()
          ? body["source_object"].trim() : null);
      if (sourceObject && !MODULE_TABLES[effectiveModule]?.[sourceObject]) {
        return res.status(422).json({ error: "INVALID_SOURCE_OBJECT", source_object: sourceObject });
      }
      sets.push(`source_object = $${params.length + 1}`);
      params.push(sourceObject);
      updatedFields.push("source_object");
    }
    if ("refresh_mode" in body) {
      const refreshMode = String(body["refresh_mode"] ?? "");
      if (!REFRESH_MODES.includes(refreshMode)) {
        return res.status(422).json({ error: "INVALID_REFRESH_MODE", refresh_mode: refreshMode });
      }
      sets.push(`refresh_mode = $${params.length + 1}`);
      params.push(refreshMode);
      updatedFields.push("refresh_mode");
    }
    if ("refresh_cron" in body) {
      sets.push(`refresh_cron = $${params.length + 1}`);
      params.push(body["refresh_cron"] == null ? null : String(body["refresh_cron"]));
      updatedFields.push("refresh_cron");
    }
    if ("is_active" in body) {
      sets.push(`is_active = $${params.length + 1}`);
      params.push(Boolean(body["is_active"]));
      updatedFields.push("is_active");
    }

    if (sets.length === 0) {
      return res.status(422).json({ error: "NO_UPDATABLE_FIELDS" });
    }

    params.push(id, tenantId);
    const updateRes = await pool.query(
      `UPDATE bi_datasets SET ${sets.join(", ")} WHERE id = $${params.length - 1} AND tenant_id = $${params.length} RETURNING *`,
      params,
    );

    void writeBiAudit({
      ...ctx,
      action: "update",
      entityType: "dataset",
      entityId: id,
      entityName: existing.code,
      metadata: { updatedFields },
    });

    return res.json(updateRes.rows[0]);
  } catch (err) {
    console.error("[warehouse] PATCH /reports/datasets/:id error:", err);
    return res.status(500).json({ error: "Internal server error" });
  }
});

// DELETE /reports/datasets/:id — soft-delete (is_active=false)
router.delete("/reports/datasets/:id", requirePermission("reports", "write"), async (req: Request, res: Response) => {
  try {
    const ctx = requestContext(req);
    const tenantId = ctx.tenantId;
    if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id" });
    const id = String(req.params.id);

    const existingRes = await pool.query(
      `SELECT * FROM bi_datasets WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
      [id, tenantId],
    );
    if (existingRes.rows.length === 0) return res.status(404).json({ error: "NOT_FOUND" });
    const existing = existingRes.rows[0] as DatasetRow;

    await pool.query(
      `UPDATE bi_datasets SET is_active = false WHERE id = $1 AND tenant_id = $2`,
      [id, tenantId],
    );

    void writeBiAudit({
      ...ctx,
      action: "delete",
      entityType: "dataset",
      entityId: id,
      entityName: existing.code,
      metadata: { soft: true },
    });

    return res.json({ ok: true, id, deactivated: true });
  } catch (err) {
    console.error("[warehouse] DELETE /reports/datasets/:id error:", err);
    return res.status(500).json({ error: "Internal server error" });
  }
});

// ── Refresh engine ──────────────────────────────────────────────────────────

// POST /reports/datasets/:id/refresh — materialize NOW
router.post(
  "/reports/datasets/:id/refresh",
  requirePermission("reports", "write"),
  async (req: Request, res: Response) => {
    try {
      const ctx = requestContext(req);
      const tenantId = ctx.tenantId;
      if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id" });
      const id = String(req.params.id);

      const period = req.query["period"] as string | undefined;
      if (period && !PERIODS.includes(period)) {
        return res.status(400).json({ error: "INVALID_PERIOD", message: `period must be one of ${PERIODS.join("|")}` });
      }
      const branch = req.query["branch"] as string | undefined;
      const from = req.query["from"] as string | undefined;
      const to = req.query["to"] as string | undefined;

      const dsRes = await pool.query(
        `SELECT * FROM bi_datasets WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
        [id, tenantId],
      );
      if (dsRes.rows.length === 0) return res.status(404).json({ error: "NOT_FOUND" });
      const dataset = dsRes.rows[0] as DatasetRow;
      if (!dataset.is_active) return res.status(409).json({ error: "DATASET_INACTIVE" });

      const result = await runRefresh(tenantId, dataset, { period, branch, from, to });

      if (result.ok) {
        void writeBiAudit({
          ...ctx,
          action: "refresh",
          entityType: "dataset",
          entityId: dataset.id,
          entityName: dataset.code,
          metadata: {
            rowsLoaded: result.rowsLoaded,
            snapshotId: result.snapshot["id"],
            periodStart: result.snapshot["period_start"],
            periodEnd: result.snapshot["period_end"],
            branch: result.snapshot["branch_id"] ?? null,
          },
        });
        return res.json({
          ok: true,
          dataset: dataset.code,
          rowsLoaded: result.rowsLoaded,
          snapshot: result.snapshot,
        });
      }

      void writeBiAudit({
        ...ctx,
        action: "refresh",
        entityType: "dataset",
        entityId: dataset.id,
        entityName: dataset.code,
        metadata: { error: result.error },
      });
      if (result.code === "FIELD_NOT_ALLOWED" || result.code === "VALIDATION_ERROR") {
        return res.status(400).json({ error: result.code, message: result.error });
      }
      return res.status(502).json({ error: "REFRESH_FAILED", message: result.error });
    } catch (err) {
      console.error("[warehouse] POST /reports/datasets/:id/refresh error:", err);
      return res.status(500).json({ error: "Internal server error" });
    }
  },
);

// POST /reports/warehouse/refresh-all — bounded concurrency (4)
router.post(
  "/reports/warehouse/refresh-all",
  requirePermission("reports", "write"),
  async (req: Request, res: Response) => {
    try {
      const tenantId = requestContext(req).tenantId;
      if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id" });

      const datasetsRes = await pool.query(
        `SELECT * FROM bi_datasets WHERE tenant_id = $1 AND is_active = true`,
        [tenantId],
      );
      const datasets = datasetsRes.rows as DatasetRow[];

      const results = await runWithConcurrency(datasets, 4, async (dataset) => {
        const r = await runRefresh(tenantId, dataset, {});
        return {
          code: dataset.code,
          ok: r.ok,
          rowsLoaded: r.ok ? r.rowsLoaded : 0,
          error: r.ok ? undefined : r.error,
        };
      });

      const refreshed = results.filter((r) => r.ok);
      const failed = results.filter((r) => !r.ok);

      return res.json({
        total: results.length,
        refreshed: refreshed.map((r) => ({ code: r.code, rowsLoaded: r.rowsLoaded })),
        failed: failed.map((r) => ({ code: r.code, error: r.error })),
      });
    } catch (err) {
      console.error("[warehouse] POST /reports/warehouse/refresh-all error:", err);
      return res.status(500).json({ error: "Internal server error" });
    }
  },
);

// GET /reports/warehouse/jobs?status=
router.get("/reports/warehouse/jobs", requirePermission("reports", "read"), async (req: Request, res: Response) => {
  try {
    const tenantId = requestContext(req).tenantId;
    if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id" });

    const status = req.query["status"] as string | undefined;
    if (status && !["running", "success", "failed"].includes(status)) {
      return res.status(400).json({ error: "INVALID_STATUS", status });
    }
    const limit = parseLimit(req.query["limit"], 50, 200);

    const params: unknown[] = [tenantId];
    let where = "tenant_id = $1";
    if (status) {
      params.push(status);
      where += ` AND status = $${params.length}`;
    }
    params.push(limit);
    const result = await pool.query(
      `SELECT id, tenant_id, dataset_id, dataset_code, status, rows_loaded, error_message, started_at, completed_at
         FROM bi_refresh_jobs WHERE ${where} ORDER BY started_at DESC LIMIT $${params.length}`,
      params,
    );
    return res.json({ rows: result.rows, total: result.rows.length });
  } catch (err) {
    console.error("[warehouse] GET /reports/warehouse/jobs error:", err);
    return res.status(500).json({ error: "Internal server error" });
  }
});

// GET /reports/warehouse/snapshots?dataset=&from=&to=&branch=
router.get(
  "/reports/warehouse/snapshots",
  requirePermission("reports", "read"),
  async (req: Request, res: Response) => {
    try {
      const tenantId = requestContext(req).tenantId;
      if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id" });

      const dataset = req.query["dataset"] as string | undefined;
      const branch = req.query["branch"] as string | undefined;
      const from = req.query["from"] as string | undefined;
      const to = req.query["to"] as string | undefined;
      const limit = parseLimit(req.query["limit"], 200, 1000);

      const params: unknown[] = [tenantId];
      let where = "tenant_id = $1";
      if (dataset) {
        params.push(dataset);
        where += ` AND dataset_code = $${params.length}`;
      }
      if (branch) {
        params.push(branch);
        where += ` AND (branch_id = $${params.length} OR branch_id IS NULL)`;
      }
      if (from) {
        params.push(new Date(from));
        if (isNaN((params[params.length - 1] as Date).getTime())) {
          return res.status(400).json({ error: "Invalid 'from' date" });
        }
        where += ` AND period_end >= $${params.length}`;
      }
      if (to) {
        params.push(new Date(to));
        if (isNaN((params[params.length - 1] as Date).getTime())) {
          return res.status(400).json({ error: "Invalid 'to' date" });
        }
        where += ` AND period_start <= $${params.length}`;
      }
      params.push(limit);

      const result = await pool.query(
        `SELECT id, dataset_id, dataset_code, period_start, period_end, branch_id, row_count, refreshed_at
           FROM bi_warehouse_snapshots WHERE ${where} ORDER BY refreshed_at DESC LIMIT $${params.length}`,
        params,
      );
      return res.json({ rows: result.rows, total: result.rows.length });
    } catch (err) {
      console.error("[warehouse] GET /reports/warehouse/snapshots error:", err);
      return res.status(500).json({ error: "Internal server error" });
    }
  },
);

// GET /reports/warehouse/snapshots/:id — full snapshot payload
router.get(
  "/reports/warehouse/snapshots/:id",
  requirePermission("reports", "read"),
  async (req: Request, res: Response) => {
    try {
      const tenantId = requestContext(req).tenantId;
      if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id" });
      const id = String(req.params.id);

      const result = await pool.query(
        `SELECT * FROM bi_warehouse_snapshots WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
        [id, tenantId],
      );
      if (result.rows.length === 0) return res.status(404).json({ error: "NOT_FOUND" });
      return res.json(result.rows[0]);
    } catch (err) {
      console.error("[warehouse] GET /reports/warehouse/snapshots/:id error:", err);
      return res.status(500).json({ error: "Internal server error" });
    }
  },
);

// DELETE /reports/warehouse/snapshots/:id — data retention (admin only)
router.delete(
  "/reports/warehouse/snapshots/:id",
  requirePermission("reports", "admin"),
  async (req: Request, res: Response) => {
    try {
      const ctx = requestContext(req);
      const tenantId = ctx.tenantId;
      if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id" });
      const id = String(req.params.id);

      const existingRes = await pool.query(
        `SELECT * FROM bi_warehouse_snapshots WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
        [id, tenantId],
      );
      if (existingRes.rows.length === 0) return res.status(404).json({ error: "NOT_FOUND" });
      const snapshot = existingRes.rows[0] as SnapshotRow;

      await pool.query(
        `DELETE FROM bi_warehouse_snapshots WHERE id = $1 AND tenant_id = $2`,
        [id, tenantId],
      );

      void writeBiAudit({
        ...ctx,
        action: "delete",
        entityType: "dataset",
        entityId: typeof snapshot["dataset_id"] === "string" ? snapshot["dataset_id"] : null,
        entityName: String(snapshot["dataset_code"] ?? "snapshot"),
        metadata: { snapshotId: id, periodStart: snapshot["period_start"], periodEnd: snapshot["period_end"] },
      });

      return res.json({ ok: true, id, deleted: true });
    } catch (err) {
      console.error("[warehouse] DELETE /reports/warehouse/snapshots/:id error:", err);
      return res.status(500).json({ error: "Internal server error" });
    }
  },
);

// ── Read path (dashboards / analytics / exec) — snapshots ONLY ──────────────

// GET /reports/warehouse/query?dataset=&from=&to=&branch=&dimensions=&measures=&limit=
router.get(
  "/reports/warehouse/query",
  requirePermission("reports", "read"),
  async (req: Request, res: Response) => {
    try {
      const tenantId = requestContext(req).tenantId;
      if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id" });

      const datasetCode = req.query["dataset"] as string | undefined;
      if (!datasetCode) {
        return res.status(400).json({ error: "Missing required param 'dataset'" });
      }

      const dsRes = await pool.query(
        `SELECT * FROM bi_datasets WHERE tenant_id = $1 AND code = $2 LIMIT 1`,
        [tenantId, datasetCode],
      );
      if (dsRes.rows.length === 0) return res.status(404).json({ error: "DATASET_NOT_FOUND" });
      const dataset = dsRes.rows[0] as DatasetRow;

      const params: unknown[] = [tenantId, datasetCode];
      let where = "tenant_id = $1 AND dataset_code = $2";

      const branch = req.query["branch"] as string | undefined;
      if (branch) {
        params.push(branch);
        where += ` AND (branch_id = $${params.length} OR branch_id IS NULL)`;
      }
      const from = req.query["from"] as string | undefined;
      if (from) {
        const d = new Date(from);
        if (isNaN(d.getTime())) return res.status(400).json({ error: "Invalid 'from' date" });
        params.push(d);
        where += ` AND period_end >= $${params.length}`;
      }
      const to = req.query["to"] as string | undefined;
      if (to) {
        const d = new Date(to);
        if (isNaN(d.getTime())) return res.status(400).json({ error: "Invalid 'to' date" });
        params.push(d);
        where += ` AND period_start <= $${params.length}`;
      }

      const snapRes = await pool.query(
        `SELECT * FROM bi_warehouse_snapshots WHERE ${where} ORDER BY refreshed_at DESC`,
        params,
      );
      if (snapRes.rows.length === 0) {
        return res.status(409).json({
          error: "NO_SNAPSHOT",
          message: "Run a refresh first",
          refreshEndpoint: "POST /api/reports/datasets/:id/refresh",
        });
      }

      const schemaDef = Array.isArray(dataset.schema_def) ? dataset.schema_def : [];
      const allRows: SnapshotRow[] = [];
      for (const snapshot of snapRes.rows) {
        if (Array.isArray(snapshot.data)) {
          allRows.push(...(snapshot.data as SnapshotRow[]));
        }
      }

      // Determine dimensions/measures: explicit params win, else dataset schema.
      const dimsParam = req.query["dimensions"] as string | undefined;
      const measuresParam = req.query["measures"] as string | undefined;
      const dimensions: string[] = dimsParam
        ? dimsParam.split(",").map((s) => s.trim()).filter(Boolean)
        : schemaDef.filter((f) => f.type === "dimension" || f.type === "date").map((f) => f.name);
      const measures: string[] = measuresParam
        ? measuresParam.split(",").map((s) => s.trim()).filter(Boolean)
        : schemaDef.filter((f) => f.type === "measure").map((f) => f.name);

      // Client-side aggregation across matching snapshots: sum measures, keep dimensions.
      const groups = new Map<string, SnapshotRow>();
      for (const row of allRows) {
        const key = dimensions.map((d) => String(row[d] ?? "")).join("\u0000");
        let group = groups.get(key);
        if (!group) {
          group = {};
          for (const d of dimensions) group[d] = row[d] ?? null;
          for (const m of measures) group[m] = 0;
          groups.set(key, group);
        }
        for (const m of measures) {
          const value = Number(row[m]);
          if (!Number.isNaN(value)) group[m] = (group[m] as number) + value;
        }
      }

      const limit = parseLimit(req.query["limit"], 1000, 10000);
      const rows = Array.from(groups.values()).slice(0, limit);

      return res.json({
        dataset: datasetCode,
        snapshotsUsed: snapRes.rows.length,
        dimensions,
        measures,
        rowCount: rows.length,
        rows,
        generatedAt: new Date().toISOString(),
      });
    } catch (err) {
      console.error("[warehouse] GET /reports/warehouse/query error:", err);
      return res.status(500).json({ error: "Internal server error" });
    }
  },
);

export default router;

// ── Internal: refresh all active datasets for a tenant (scheduler path) ────
// Used by the warehouse-refresh BullMQ job in scheduler.ts. Separate router so
// the internal endpoint stays mounted even if the reports router guards change.
import { Router as InternalRouter } from "express";

const internalRouter = InternalRouter();

// POST /api/reports/internal/warehouse/refresh-all
internalRouter.post("/warehouse/refresh-all", async (req: Request, res: Response) => {
  try {
    const tenantId = (req.body as Record<string, unknown>)["tenantId"] as string | undefined;
    if (!tenantId) {
      return res.status(400).json({ error: "VALIDATION_ERROR", message: "tenantId is required" });
    }
    const datasetsRes = await pool.query(
      `SELECT * FROM bi_datasets WHERE tenant_id = $1 AND is_active = true`,
      [tenantId],
    );
    const datasets = datasetsRes.rows as DatasetRow[];

    const results = await runWithConcurrency(datasets, 4, async (dataset) => {
      const r = await runRefresh(tenantId, dataset, {});
      return {
        code: dataset.code,
        ok: r.ok,
        rowsLoaded: r.ok ? r.rowsLoaded : 0,
        error: r.ok ? undefined : r.error,
      };
    });

    const refreshed = results.filter((r) => r.ok);
    const failed = results.filter((r) => !r.ok);

    return res.json({
      total: results.length,
      refreshed: refreshed.map((r) => ({ code: r.code, rowsLoaded: r.rowsLoaded })),
      failed: failed.map((r) => ({ code: r.code, error: r.error })),
    });
  } catch (err) {
    console.error("[warehouse] internal refresh-all error:", err);
    return res.status(500).json({ error: "Internal server error" });
  }
});

export { internalRouter as warehouseInternalRouter };
