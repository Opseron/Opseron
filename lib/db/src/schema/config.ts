import { pgTable, pgEnum, uuid, text, boolean, integer, timestamp, jsonb } from "drizzle-orm/pg-core";

export const fieldDataTypeEnum = pgEnum("config_field_data_type", [
  "text", "number", "date", "boolean", "select", "multi_select", "url", "email", "relation", "formula",
]);

export const configCustomFieldsTable = pgTable("config_custom_fields", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  entityType: text("entity_type").notNull(),
  fieldName: text("field_name").notNull(),
  label: text("label").notNull(),
  dataType: fieldDataTypeEnum("data_type").notNull(),
  isRequired: boolean("is_required").notNull().default(false),
  selectOptions: jsonb("select_options").$type<string[]>().default([]),
  formula: text("formula"),
  relationEntityType: text("relation_entity_type"),
  isActive: boolean("is_active").notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const configCustomFieldValuesTable = pgTable("config_custom_field_values", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  customFieldId: uuid("custom_field_id").notNull().references(() => configCustomFieldsTable.id),
  entityType: text("entity_type").notNull(),
  entityId: uuid("entity_id").notNull(),
  value: jsonb("value"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const configCustomObjectSchemasTable = pgTable("config_custom_object_schemas", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  objectName: text("object_name").notNull(),
  pluralLabel: text("plural_label").notNull(),
  description: text("description"),
  parentObjectName: text("parent_object_name"),
  version: integer("version").notNull().default(1),
  fieldsSchema: jsonb("fields_schema").notNull().default({}),
  relationships: jsonb("relationships").default([]),
  isActive: boolean("is_active").notNull().default(true),
  createdById: uuid("created_by_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const configCustomObjectInstancesTable = pgTable("config_custom_object_instances", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  schemaId: uuid("schema_id").notNull().references(() => configCustomObjectSchemasTable.id),
  objectName: text("object_name").notNull(),
  data: jsonb("data").notNull().default({}),
  createdById: uuid("created_by_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const configFormsTable = pgTable("config_forms", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  name: text("name").notNull(),
  description: text("description"),
  entityType: text("entity_type"),
  fieldGroups: jsonb("field_groups").notNull().default([]),
  isActive: boolean("is_active").notNull().default(true),
  status: text("status").notNull().default("draft"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const configFieldGroupsTable = pgTable("config_field_groups", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  formId: uuid("form_id").notNull(),
  name: text("name").notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const configFieldGroupMembersTable = pgTable("config_field_group_members", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  fieldGroupId: uuid("field_group_id").notNull().references(() => configFieldGroupsTable.id),
  customFieldId: uuid("custom_field_id").notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
});

export const configApprovalChainsTable = pgTable("config_approval_chains", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  name: text("name").notNull(),
  entityType: text("entity_type").notNull(),
  steps: jsonb("steps").notNull().default([]),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const configApprovalWorkflowsTable = pgTable("config_approval_workflows", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  name: text("name").notNull(),
  description: text("description"),
  entityType: text("entity_type").notNull(),
  triggerConditions: jsonb("trigger_conditions").default([]),
  steps: jsonb("steps").notNull().default([]),
  isActive: boolean("is_active").notNull().default(true),
  escalationTimeoutHours: integer("escalation_timeout_hours").notNull().default(24),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const configApprovalInstancesTable = pgTable("config_approval_instances", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  workflowId: uuid("workflow_id").notNull().references(() => configApprovalWorkflowsTable.id),
  entityType: text("entity_type").notNull(),
  entityId: uuid("entity_id").notNull(),
  requestedByUserId: uuid("requested_by_user_id").notNull(),
  currentStepOrder: integer("current_step_order").notNull().default(1),
  status: text("status").notNull().default("pending"),
  currentStepDeadline: timestamp("current_step_deadline", { withTimezone: true }),
  completedAt: timestamp("completed_at", { withTimezone: true }),
  metadata: jsonb("metadata").default({}),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const configApprovalStepActionsTable = pgTable("config_approval_step_actions", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  instanceId: uuid("instance_id").notNull().references(() => configApprovalInstancesTable.id),
  stepOrder: integer("step_order").notNull(),
  actorUserId: uuid("actor_user_id").notNull(),
  action: text("action").notNull(),
  comment: text("comment"),
  actedAt: timestamp("acted_at", { withTimezone: true }).notNull().defaultNow(),
});

export const configFeatureFlagsTable = pgTable("config_feature_flags", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  flagKey: text("flag_key").notNull(),
  enabled: boolean("enabled").notNull().default(false),
  description: text("description"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const configSettingsTable = pgTable("config_settings", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  key: text("key").notNull(),
  value: jsonb("value").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const configFieldPermissionsTable = pgTable("config_field_permissions", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  customFieldId: uuid("custom_field_id").notNull().references(() => configCustomFieldsTable.id, { onDelete: "cascade" }),
  role: text("role").notNull(),
  canRead: boolean("can_read").notNull().default(true),
  canWrite: boolean("can_write").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// Import Jobs — durable record of every platform import run (for audit, progress, resume)
export const platformImportJobsTable = pgTable("platform_import_jobs", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  userId: uuid("user_id"),
  entityType: text("entity_type").notNull(),
  fileName: text("file_name"),
  fileFormat: text("file_format", { enum: ["csv", "xlsx"] }).notNull().default("csv"),
  status: text("status", { enum: ["pending", "processing", "completed", "failed", "scheduled", "cancelled"] }).notNull().default("pending"),
  progress: integer("progress").notNull().default(0),
  totalRows: integer("total_rows").notNull().default(0),
  imported: integer("imported").notNull().default(0),
  skipped: integer("skipped").notNull().default(0),
  errorCount: integer("error_count").notNull().default(0),
  errors: jsonb("errors").$type<Array<{ row: number; field: string; message: string; value?: unknown }>>().default([]),
  duplicateCount: integer("duplicate_count").notNull().default(0),
  fieldMappings: jsonb("field_mappings").default([]),
  scheduledCron: text("scheduled_cron"),
  startedAt: timestamp("started_at", { withTimezone: true }),
  completedAt: timestamp("completed_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export type ConfigCustomField = typeof configCustomFieldsTable.$inferSelect;
export type ConfigCustomFieldValue = typeof configCustomFieldValuesTable.$inferSelect;
export type ConfigCustomObjectSchema = typeof configCustomObjectSchemasTable.$inferSelect;
export type ConfigCustomObjectInstance = typeof configCustomObjectInstancesTable.$inferSelect;
export type ConfigForm = typeof configFormsTable.$inferSelect;
export type ConfigFieldGroup = typeof configFieldGroupsTable.$inferSelect;
export type ConfigFieldGroupMember = typeof configFieldGroupMembersTable.$inferSelect;
export type ConfigApprovalChain = typeof configApprovalChainsTable.$inferSelect;
export type ConfigApprovalWorkflow = typeof configApprovalWorkflowsTable.$inferSelect;
export type ConfigApprovalInstance = typeof configApprovalInstancesTable.$inferSelect;
export type ConfigApprovalStepAction = typeof configApprovalStepActionsTable.$inferSelect;
export type ConfigFeatureFlag = typeof configFeatureFlagsTable.$inferSelect;
export type ConfigSetting = typeof configSettingsTable.$inferSelect;
export type ConfigFieldPermission = typeof configFieldPermissionsTable.$inferSelect;
export type PlatformImportJob = typeof platformImportJobsTable.$inferSelect;
