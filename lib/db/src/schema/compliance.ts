import { pgTable, pgEnum, uuid, text, boolean, integer, timestamp, jsonb } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

export const dsarStatusEnum = pgEnum("compliance_dsar_status", ["pending", "in_progress", "completed", "failed"]);
export const erasureStatusEnum = pgEnum("compliance_erasure_status", ["pending", "in_progress", "completed", "failed"]);
export const riskStatusEnum = pgEnum("compliance_risk_status", ["open", "mitigated", "accepted", "closed"]);
export const riskCategoryEnum = pgEnum("compliance_risk_category", ["operational", "financial", "legal", "reputational", "technical"]);

export const complianceDsarRequestsTable = pgTable("compliance_dsar_requests", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  subjectUserId: uuid("subject_user_id").notNull(),
  requestedById: uuid("requested_by_id").notNull(),
  status: dsarStatusEnum("status").notNull().default("pending"),
  exportUrl: text("export_url"),
  initiatedAt: timestamp("initiated_at", { withTimezone: true }).notNull().defaultNow(),
  completedAt: timestamp("completed_at", { withTimezone: true }),
  dueAt: timestamp("due_at", { withTimezone: true }),
  notes: text("notes"),
  requestType: text("request_type"),
  downloadedAt: timestamp("downloaded_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const complianceErasureRequestsTable = pgTable("compliance_erasure_requests", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  subjectUserId: uuid("subject_user_id").notNull(),
  requestedById: uuid("requested_by_id").notNull(),
  status: erasureStatusEnum("status").notNull().default("pending"),
  servicesProcessed: jsonb("services_processed").$type<string[]>().default([]),
  completedAt: timestamp("completed_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const complianceConsentRecordsTable = pgTable("compliance_consent_records", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  userId: uuid("user_id").notNull(),
  purpose: text("purpose").notNull(),
  consented: boolean("consented").notNull().default(false),
  consentedAt: timestamp("consented_at", { withTimezone: true }),
  withdrawnAt: timestamp("withdrawn_at", { withTimezone: true }),
  ipAddress: text("ip_address"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const complianceRiskAssessmentsTable = pgTable("compliance_risk_assessments", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  title: text("title").notNull(),
  category: riskCategoryEnum("category").notNull(),
  riskLevel: text("risk_level"),
  description: text("description"),
  likelihood: integer("likelihood").notNull(),
  impact: integer("impact").notNull(),
  riskScore: integer("risk_score").notNull(),
  mitigationPlan: text("mitigation_plan"),
  ownerId: uuid("owner_id"),
  status: riskStatusEnum("status").notNull().default("open"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const complianceChecklistsTable = pgTable("compliance_checklists", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  title: text("title").notNull(),
  description: text("description"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const complianceChecklistItemsTable = pgTable("compliance_checklist_items", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  checklistId: uuid("checklist_id").notNull().references(() => complianceChecklistsTable.id),
  title: text("title").notNull(),
  dueDate: timestamp("due_date", { withTimezone: true }),
  assignedOwnerId: uuid("assigned_owner_id"),
  isCompleted: boolean("is_completed").notNull().default(false),
  completedAt: timestamp("completed_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const complianceAuditLogTable = pgTable("compliance_audit_log", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  actionType: text("action_type").notNull(),
  actorId: uuid("actor_id").notNull(),
  targetResourceId: uuid("target_resource_id").notNull(),
  targetResourceType: text("target_resource_type").notNull(),
  outcome: text("outcome").notNull(),
  metadata: jsonb("metadata"),
  occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
});

export const complianceServiceRegistryTable = pgTable("compliance_service_registry", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  serviceName: text("service_name").notNull(),
  dsarEndpoint: text("dsar_endpoint").notNull(),
  erasureEndpoint: text("erasure_endpoint").notNull(),
  timeoutSeconds: integer("timeout_seconds").notNull().default(30),
  isActive: boolean("is_active").notNull().default(true),
});

export const complianceDsarServiceResponsesTable = pgTable("compliance_dsar_service_responses", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  dsarRequestId: uuid("dsar_request_id").notNull(),
  serviceName: text("service_name").notNull(),
  status: text("status").notNull().default("pending"),
  responseData: jsonb("response_data"),
  respondedAt: timestamp("responded_at", { withTimezone: true }),
});

export const complianceErasureServiceResponsesTable = pgTable("compliance_erasure_service_responses", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  erasureRequestId: uuid("erasure_request_id").notNull(),
  serviceName: text("service_name").notNull(),
  status: text("status").notNull().default("pending"),
  attemptCount: integer("attempt_count").notNull().default(0),
  lastError: text("last_error"),
  confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
});

export type ComplianceDsarRequest = typeof complianceDsarRequestsTable.$inferSelect;
export type ComplianceErasureRequest = typeof complianceErasureRequestsTable.$inferSelect;
export type ComplianceConsentRecord = typeof complianceConsentRecordsTable.$inferSelect;
export type ComplianceRiskAssessment = typeof complianceRiskAssessmentsTable.$inferSelect;
export type ComplianceChecklist = typeof complianceChecklistsTable.$inferSelect;
export type ComplianceChecklistItem = typeof complianceChecklistItemsTable.$inferSelect;
export type ComplianceAuditLogEntry = typeof complianceAuditLogTable.$inferSelect;
export type ComplianceServiceRegistryEntry = typeof complianceServiceRegistryTable.$inferSelect;
export type ComplianceDsarServiceResponse = typeof complianceDsarServiceResponsesTable.$inferSelect;
export type ComplianceErasureServiceResponse = typeof complianceErasureServiceResponsesTable.$inferSelect;

// Append-only trigger SQL for compliance_audit_log
// Applied via db:push using Drizzle's sql template tag
export const complianceAuditLogTriggerSQL = sql`
  CREATE OR REPLACE FUNCTION compliance_audit_log_immutable()
  RETURNS trigger LANGUAGE plpgsql AS $$
  BEGIN
    RAISE EXCEPTION 'compliance_audit_log is append-only: % operations are not permitted', TG_OP;
  END;
  $$;

  DROP TRIGGER IF EXISTS trg_compliance_audit_log_immutable ON compliance_audit_log;

  CREATE TRIGGER trg_compliance_audit_log_immutable
    BEFORE UPDATE OR DELETE ON compliance_audit_log
    FOR EACH ROW EXECUTE FUNCTION compliance_audit_log_immutable();
`;
