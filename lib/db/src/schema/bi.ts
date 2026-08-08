import {
  pgTable, uuid, text, timestamp, boolean, jsonb, integer, numeric, varchar, unique,
} from "drizzle-orm/pg-core";

// ════════════════════════════════════════════════════════════════════════════
// Phase 3.5 — Business Intelligence schema
// Mirrors docker/postgres/init.sql `---- P3.5:` sections + migration 028.
// Owner: platform-svc (BI routes) — single source of truth = lib/db.
// ════════════════════════════════════════════════════════════════════════════

// ── Dashboard Engine ─────────────────────────────────────────────────────────

/** A user-editable dashboard. `layout` is a JSON array of widget placements:
 *  [{ widgetId, col, row, w, h, hidden?, settings?, pages? }] */
export const biDashboardsTable = pgTable("bi_dashboards", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  name: text("name").notNull(),
  description: text("description"),
  // private | team | branch | tenant | public
  visibility: varchar("visibility", { length: 20 }).notNull().default("private"),
  ownerId: uuid("owner_id").notNull(),
  branchId: uuid("branch_id"),
  layout: jsonb("layout").notNull().default("[]"),
  pages: jsonb("pages").$type<string[]>(),
  theme: text("theme").default("light"),
  isFavorite: boolean("is_favorite").notNull().default(false),
  isDefault: boolean("is_default").notNull().default(false),
  templateId: uuid("template_id"),
  sourceDashboardId: uuid("source_dashboard_id"),
  version: integer("version").notNull().default(1),
  tags: jsonb("tags").$type<string[]>(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Immutable version snapshots for rollback/audit. */
export const biDashboardVersionsTable = pgTable("bi_dashboard_versions", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  dashboardId: uuid("dashboard_id").notNull(),
  version: integer("version").notNull(),
  name: text("name").notNull(),
  layout: jsonb("layout").notNull(),
  snapshotBy: uuid("snapshot_by"),
  snapshotNote: text("snapshot_note"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [unique("bi_dashboard_versions_unique").on(t.dashboardId, t.version)]);

/** Explicit share grants for a dashboard (user/team/branch scoped). */
export const biDashboardSharesTable = pgTable("bi_dashboard_shares", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  dashboardId: uuid("dashboard_id").notNull(),
  shareWithType: varchar("share_with_type", { length: 20 }).notNull(), // user | team | branch | role
  shareWithId: uuid("share_with_id"),
  shareWithRole: text("share_with_role"),
  permission: varchar("permission", { length: 10 }).notNull().default("view"), // view | edit | admin
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Reusable widget catalog — widgets can be referenced by many dashboards. */
export const biWidgetCatalogTable = pgTable("bi_widget_catalog", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  name: text("name").notNull(),
  // kpi | area-chart | bar-chart | line-chart | donut | pie | gauge | list | table |
  // pivot | heatmap | funnel | sankey | treemap | scatter | timeline | calendar |
  // progress | stat-card | progress-list | map | org-chart | composite | insight | custom
  widgetType: varchar("widget_type", { length: 30 }).notNull(),
  config: jsonb("config").notNull().default("{}"),
  source: jsonb("source").notNull().default("{}"), // { object, metric, filters }
  createdById: uuid("created_by_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// ── KPI Engine ───────────────────────────────────────────────────────────────

/** Declarative KPI definition. `formula` is an expression AST or named metric. */
export const biKpiDefinitionsTable = pgTable("bi_kpi_definitions", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  code: text("code").notNull(),
  name: text("name").notNull(),
  category: text("category"), // finance | sales | operations | hr | customers | exec
  description: text("description"),
  // sum | average | count | ratio | percentage | growth | rolling | moving |
  // trend | yoy | mom | qoq | custom | cross_module
  calculationType: varchar("calculation_type", { length: 20 }).notNull().default("sum"),
  formula: jsonb("formula").notNull().default("{}"),
  sourceModule: text("source_module"),
  unit: text("unit"), // currency | % | count | days | ratio
  currency: text("currency"),
  target: numeric("target"),
  // per-branch and per-department target overrides
  targets: jsonb("targets").notNull().default("{}"),
  // threshold bands [{ level: 'warning'|'critical', operator, value }]
  thresholds: jsonb("thresholds").notNull().default("[]"),
  ownerId: uuid("owner_id"),
  isActive: boolean("is_active").notNull().default(true),
  version: integer("version").notNull().default(1),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [unique("bi_kpi_definitions_code_unique").on(t.tenantId, t.code)]);

/** Append-only KPI history — powers trends, YoY/MoM/QoQ and audits. */
export const biKpiHistoryTable = pgTable("bi_kpi_history", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  kpiId: uuid("kpi_id").notNull(),
  value: numeric("value").notNull(),
  currency: text("currency"),
  branchId: uuid("branch_id"),
  departmentId: uuid("department_id"),
  periodStart: timestamp("period_start", { withTimezone: true }),
  periodEnd: timestamp("period_end", { withTimezone: true }),
  computedAt: timestamp("computed_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Threshold alert rules — email + workflow trigger. */
export const biKpiAlertsTable = pgTable("bi_kpi_alerts", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  kpiId: uuid("kpi_id").notNull(),
  level: varchar("level", { length: 10 }).notNull().default("warning"), // warning | critical
  operator: varchar("operator", { length: 5 }).notNull().default("lt"), // lt | gt | lte | gte | eq | neq
  threshold: numeric("threshold").notNull(),
  notifyEmails: jsonb("notify_emails").$type<string[]>().notNull().default([]),
  workflowTrigger: text("workflow_trigger"),
  isEnabled: boolean("is_enabled").notNull().default(true),
  lastTriggeredAt: timestamp("last_triggered_at", { withTimezone: true }),
  triggerCount: integer("trigger_count").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// ── Reporting Engine (version history + archive) ─────────────────────────────

/** Immutable version snapshots of report definitions. */
export const biReportVersionsTable = pgTable("bi_report_versions", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  reportId: uuid("report_id").notNull(),
  version: integer("version").notNull(),
  definition: jsonb("definition").notNull(),
  snapshotBy: uuid("snapshot_by"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [unique("bi_report_versions_unique").on(t.reportId, t.version)]);

/** Archive of generated report outputs (distribution history). */
export const biReportArchiveTable = pgTable("bi_report_archive", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  reportId: uuid("report_id"),
  reportName: text("report_name").notNull(),
  format: varchar("format", { length: 10 }).notNull().default("csv"),
  outputUrl: text("output_url"),
  recipients: jsonb("recipients").$type<string[]>(),
  generatedById: uuid("generated_by_id"),
  generatedAt: timestamp("generated_at", { withTimezone: true }).notNull().defaultNow(),
});

// ── Data Warehouse ───────────────────────────────────────────────────────────

/** Registered analytical datasets (dimensions + measures). */
export const biDatasetsTable = pgTable("bi_datasets", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  code: text("code").notNull(),
  name: text("name").notNull(),
  module: text("module").notNull(), // crm | finance | hr | mrp | inventory | procurement | projects | tickets | workflows | audit
  // [{ name, type: 'dimension'|'measure'|'date', expression, format }]
  schemaDef: jsonb("schema_def").notNull().default("[]"),
  sourceObject: text("source_object"),
  refreshMode: varchar("refresh_mode", { length: 12 }).notNull().default("batch"), // batch | incremental | streaming
  refreshCron: text("refresh_cron"),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [unique("bi_datasets_code_unique").on(t.tenantId, t.code)]);

/** Immutable aggregated snapshots (one row per dataset + period + branch). */
export const biWarehouseSnapshotsTable = pgTable("bi_warehouse_snapshots", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  datasetId: uuid("dataset_id"),
  datasetCode: text("dataset_code").notNull(),
  periodStart: timestamp("period_start", { withTimezone: true }),
  periodEnd: timestamp("period_end", { withTimezone: true }),
  branchId: uuid("branch_id"),
  data: jsonb("data").notNull().default("[]"), // [{ ...dimension, ...measure }]
  rowCount: integer("row_count").notNull().default(0),
  refreshedAt: timestamp("refreshed_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Warehouse refresh job run ledger. */
export const biRefreshJobsTable = pgTable("bi_refresh_jobs", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  datasetId: uuid("dataset_id"),
  datasetCode: text("dataset_code").notNull(),
  status: varchar("status", { length: 12 }).notNull().default("running"), // running | success | failed
  rowsLoaded: integer("rows_loaded").notNull().default(0),
  errorMessage: text("error_message"),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
  completedAt: timestamp("completed_at", { withTimezone: true }),
});

// ── AI Insights ──────────────────────────────────────────────────────────────

/** Stored AI prediction / recommendation with explanation + confidence. */
export const biAiInsightsTable = pgTable("bi_ai_insights", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  insightType: varchar("insight_type", { length: 20 }).notNull(), // prediction | anomaly | recommendation
  subject: text("subject").notNull(), // e.g. "revenue", "churn", "inventory"
  title: text("title").notNull(),
  summary: text("summary"),
  payload: jsonb("payload").notNull().default("{}"), // { value, confidence, comparison, suggestedActions }
  explanation: jsonb("explanation").notNull().default("{}"), // { drivers, historical, trend }
  status: varchar("status", { length: 12 }).notNull().default("open"), // open | approved | dismissed
  approvedById: uuid("approved_by_id"),
  approvedAt: timestamp("approved_at", { withTimezone: true }),
  generatedAt: timestamp("generated_at", { withTimezone: true }).notNull().defaultNow(),
});

// ── Governance ───────────────────────────────────────────────────────────────

/** BI audit log — every dashboard/report/kpi/export action. */
export const biAuditLogTable = pgTable("bi_audit_log", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  userId: uuid("user_id"),
  action: varchar("action", { length: 30 }).notNull(), // create | update | delete | view | export | share | version
  entityType: varchar("entity_type", { length: 20 }).notNull(), // dashboard | report | kpi | widget | dataset | insight
  entityId: uuid("entity_id"),
  entityName: text("entity_name"),
  branchId: uuid("branch_id"),
  metadata: jsonb("metadata").notNull().default("{}"),
  occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
});

// ── Types ────────────────────────────────────────────────────────────────────

export type BiDashboard = typeof biDashboardsTable.$inferSelect;
export type BiDashboardVersion = typeof biDashboardVersionsTable.$inferSelect;
export type BiDashboardShare = typeof biDashboardSharesTable.$inferSelect;
export type BiWidgetCatalog = typeof biWidgetCatalogTable.$inferSelect;
export type BiKpiDefinition = typeof biKpiDefinitionsTable.$inferSelect;
export type BiKpiHistory = typeof biKpiHistoryTable.$inferSelect;
export type BiKpiAlert = typeof biKpiAlertsTable.$inferSelect;
export type BiReportVersion = typeof biReportVersionsTable.$inferSelect;
export type BiReportArchive = typeof biReportArchiveTable.$inferSelect;
export type BiDataset = typeof biDatasetsTable.$inferSelect;
export type BiWarehouseSnapshot = typeof biWarehouseSnapshotsTable.$inferSelect;
export type BiRefreshJob = typeof biRefreshJobsTable.$inferSelect;
export type BiAiInsight = typeof biAiInsightsTable.$inferSelect;
export type BiAuditLog = typeof biAuditLogTable.$inferSelect;
