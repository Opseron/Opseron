import { pgTable, uuid, text, timestamp, jsonb, pgEnum, integer, boolean } from "drizzle-orm/pg-core";

export const workflowTriggerEventTypeEnum = pgEnum("workflow_trigger_event_type", [
  "invoice_overdue", "purchase_order_received", "low_stock", "sla_breached",
  "contract_renewal_due", "lead_score_qualified", "payroll_paid",
]);

export const workflowActionNodeTypeEnum = pgEnum("workflow_action_node_type", [
  "create_purchase_order", "send_invoice", "update_contract_status",
  "assign_ticket", "send_notification",
]);

export const workflowsTable = pgTable("workflow_definitions", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  name: text("name").notNull(),
  status: text("status").notNull().default("draft"),
  graph: jsonb("graph").notNull().$type<{ nodes: unknown[]; edges: unknown[]; viewport?: unknown }>(),
  createdByUserId: uuid("created_by_user_id"),
  activeVersionNumber: integer("active_version_number"),
  triggerConfig: jsonb("trigger_config").$type<{ type: string; resourceType?: string; filters?: { field: string; operator: string; value: unknown }[] }>(),
  conditions: jsonb("conditions").$type<{ field: string; operator: string; value: unknown; logicalOp?: string }[]>(),
  actions: jsonb("actions").$type<{ type: string; name: string; config: unknown; executionMode?: string }[]>(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const workflowRunsTable = pgTable("workflow_runs", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  workflowId: uuid("workflow_id").notNull(),
  status: text("status").notNull(),
  inputJson: jsonb("input_json"),
  outputJson: jsonb("output_json"),
  errorMessage: text("error_message"),
  isTest: boolean("is_test").notNull().default(false),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
});

export const workflowRunLogsTable = pgTable("workflow_run_logs", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  runId: uuid("run_id").notNull().references(() => workflowRunsTable.id),
  triggerEventType: text("trigger_event_type"),
  triggerPayload: jsonb("trigger_payload"),
  actionNodeType: text("action_node_type"),
  actionOutcome: text("action_outcome"),
  errorMessage: text("error_message"),
  executedAt: timestamp("executed_at", { withTimezone: true }).notNull().defaultNow(),
});

export const workflowVersionsTable = pgTable("workflow_versions", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  workflowId: uuid("workflow_id").notNull(),
  versionNumber: integer("version_number").notNull(),
  definitionSnapshot: jsonb("definition_snapshot").notNull(),
  graph: jsonb("graph").$type<{ nodes: unknown[]; edges: unknown[]; viewport?: unknown }>(),
  savedById: uuid("saved_by_id"),
  isActive: boolean("is_active").notNull().default(false),
  savedAt: timestamp("saved_at", { withTimezone: true }).notNull().defaultNow(),
});

export const workflowExecutionsTable = pgTable("workflow_executions", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  workflowId: uuid("workflow_id").notNull(),
  versionNumber: integer("version_number").notNull(),
  status: text("status").notNull(),
  triggeredAt: timestamp("triggered_at", { withTimezone: true }).notNull().defaultNow(),
  completedAt: timestamp("completed_at", { withTimezone: true }),
  durationMs: integer("duration_ms"),
  triggerPayload: jsonb("trigger_payload"),
});

export const workflowExecutionStepsTable = pgTable("workflow_execution_steps", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  executionId: uuid("execution_id").notNull().references(() => workflowExecutionsTable.id),
  actionType: text("action_type").notNull(),
  actionName: text("action_name").notNull(),
  status: text("status").notNull(),
  inputPayload: jsonb("input_payload"),
  outputPayload: jsonb("output_payload"),
  errorMessage: text("error_message"),
  attemptCount: integer("attempt_count").notNull().default(1),
  executedAt: timestamp("executed_at", { withTimezone: true }).notNull().defaultNow(),
});

export type WorkflowDefinition = typeof workflowsTable.$inferSelect;
export type WorkflowRun = typeof workflowRunsTable.$inferSelect;
export type WorkflowRunLog = typeof workflowRunLogsTable.$inferSelect;
export type WorkflowVersion = typeof workflowVersionsTable.$inferSelect;
export type WorkflowExecution = typeof workflowExecutionsTable.$inferSelect;
export type WorkflowExecutionStep = typeof workflowExecutionStepsTable.$inferSelect;
