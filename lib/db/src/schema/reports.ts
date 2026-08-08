import { pgTable, uuid, text, timestamp, boolean, jsonb, integer, numeric, unique } from "drizzle-orm/pg-core";

export const reportsDashboardsTable = pgTable("reports_dashboards", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  name: text("name").notNull(),
  layout: jsonb("layout").notNull().default("[]"),
  ownerId: uuid("owner_id").notNull(),
  isShared: boolean("is_shared").default(false),
  sharePermission: text("share_permission").default("view"),
  packId: text("pack_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const reportsDefinitionsTable = pgTable("reports_definitions", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  name: text("name").notNull(),
  description: text("description"),
  metrics: text("metrics").array().notNull().default([]),
  dimensions: text("dimensions").array().notNull().default([]),
  sourceObject: text("source_object"),
  fields: jsonb("fields").$type<string[]>(),
  aggregates: jsonb("aggregates").$type<{ field: string; aggregate: string; alias?: string }[]>(),
  groupBy: jsonb("group_by").$type<string[]>(),
  orderBy: jsonb("order_by").$type<{ field: string; direction?: string }[]>(),
  limitRows: integer("limit_rows").default(1000),
  filters: jsonb("filters").notNull().default("[]"),
  createdById: uuid("created_by_id").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const reportsSchedulesTable = pgTable("reports_schedules", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  reportDefinitionId: uuid("report_definition_id").notNull(),
  cronExpression: text("cron_expression").notNull(),
  recipients: text("recipients").array().notNull(),
  isEnabled: boolean("is_enabled").notNull().default(true),
  lastRunAt: timestamp("last_run_at", { withTimezone: true }),
  lastRunStatus: text("last_run_status"),
  nextRunAt: timestamp("next_run_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const kpiCacheTable = pgTable("kpi_cache", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  metric: text("metric").notNull(),
  value: numeric("value").notNull(),
  currency: text("currency"),
  computedAt: timestamp("computed_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [unique("kpi_cache_tenant_metric_unique").on(t.tenantId, t.metric)]);

export type ReportsDashboard = typeof reportsDashboardsTable.$inferSelect;
export type ReportsDefinition = typeof reportsDefinitionsTable.$inferSelect;
export type ReportsSchedule = typeof reportsSchedulesTable.$inferSelect;
export type KpiCache = typeof kpiCacheTable.$inferSelect;
