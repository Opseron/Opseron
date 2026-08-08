import { pgTable, pgEnum, uuid, text, boolean, timestamp, integer, jsonb } from "drizzle-orm/pg-core";

export const integrationConnectorTypeEnum = pgEnum("integration_connector_type", [
  "slack", "stripe", "xero", "custom_rest", "microsoft_365", "outlook",
  "teams", "salesforce", "discord", "telegram", "whatsapp", "gmail",
]);

export const integrationPipelineStatusEnum = pgEnum("integration_pipeline_status", [
  "running", "completed", "failed",
]);

export const integrationTriggerTypeEnum = pgEnum("integration_trigger_type", [
  "manual", "scheduled", "event",
]);

export const integrationConnectorsTable = pgTable("integration_connectors", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  connectorType: integrationConnectorTypeEnum("connector_type").notNull(),
  name: text("name").notNull(),
  config: jsonb("config"),
  credentials: text("credentials"),
  isActive: boolean("is_active").notNull().default(true),
  lastSyncedAt: timestamp("last_synced_at", { withTimezone: true }),
  createdById: uuid("created_by_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const integrationPipelineDefinitionsTable = pgTable("integration_pipelines", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  name: text("name").notNull(),
  description: text("description"),
  graph: jsonb("graph"),
  status: text("status").notNull().default("draft"),
  createdById: uuid("created_by_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const integrationPipelineRunsTable = pgTable("integration_pipeline_runs", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  pipelineId: uuid("pipeline_id"),
  status: integrationPipelineStatusEnum("status").notNull().default("running"),
  rowsProcessed: integer("rows_processed").notNull().default(0),
  rowsFailed: integer("rows_failed").notNull().default(0),
  errorMessage: text("error_message"),
  startedAt: timestamp("started_at", { withTimezone: true }),
  completedAt: timestamp("completed_at", { withTimezone: true }),
});

export const integrationPipelineErrorsTable = pgTable("integration_pipeline_errors", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  pipelineRunId: uuid("pipeline_run_id").notNull().references(() => integrationPipelineRunsTable.id),
  recordIdentifier: text("record_identifier").notNull(),
  errorMessage: text("error_message").notNull(),
  errorDetail: jsonb("error_detail"),
  occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
});

export const integrationDeliveryLogsTable = pgTable("integration_delivery_logs", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  subscriptionId: uuid("subscription_id").notNull(),
  eventType: text("event_type").notNull(),
  requestPayload: jsonb("request_payload"),
  responseStatus: integer("response_status"),
  responseBody: text("response_body"),
  attemptNumber: integer("attempt_number").notNull().default(1),
  deliveredAt: timestamp("delivered_at", { withTimezone: true }).notNull().defaultNow(),
  success: boolean("success").notNull(),
});

export type IntegrationConnector = typeof integrationConnectorsTable.$inferSelect;
export type IntegrationPipelineDefinition = typeof integrationPipelineDefinitionsTable.$inferSelect;
export type IntegrationPipelineRun = typeof integrationPipelineRunsTable.$inferSelect;
export type IntegrationPipelineError = typeof integrationPipelineErrorsTable.$inferSelect;
export type IntegrationDeliveryLog = typeof integrationDeliveryLogsTable.$inferSelect;
