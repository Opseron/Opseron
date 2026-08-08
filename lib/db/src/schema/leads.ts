import { pgTable, uuid, text, timestamp, pgEnum, integer, numeric, boolean, jsonb, primaryKey } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

// Values appended in order — existing statuses are unchanged (backward compatible).
export const leadStatusEnum = pgEnum("lead_status", ["new", "contacted", "qualified", "unqualified", "converted", "draft", "nurturing", "archived"]);
export const leadSourceEnum = pgEnum("lead_source", ["website", "referral", "partner", "event", "cold_call", "email", "social", "other"]);
export const opportunityStageEnum = pgEnum("opportunity_stage", ["prospect", "qualification", "proposal", "negotiation", "closed_won", "closed_lost"]);
export const forecastCategoryEnum = pgEnum("forecast_category", ["pipeline", "best_case", "commit", "closed_won", "closed_lost"]);

export const leadsTable = pgTable("leads", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  ownerId: uuid("owner_id").notNull(),
  companyName: text("company_name").notNull(),
  contactName: text("contact_name").notNull(),
  contactEmail: text("contact_email"),
  contactPhone: text("contact_phone"),
  jobTitle: text("job_title"),
  website: text("website"),
  industry: text("industry"),
  status: leadStatusEnum("status").notNull().default("new"),
  source: leadSourceEnum("source").default("other"),
  estimatedValue: numeric("estimated_value", { precision: 15, scale: 2 }),
  currency: text("currency").notNull().default("USD"),
  description: text("description"),
  notes: text("notes"),
  tags: text("tags").array().notNull().default(sql`'{}'::text[]`),
  leadScore: integer("lead_score").notNull().default(0),
  stageChangedAt: timestamp("stage_changed_at", { withTimezone: true }),
  convertedAt: timestamp("converted_at", { withTimezone: true }),
  convertedOpportunityId: uuid("converted_opportunity_id"),
  mergedInto: uuid("merged_into"),
  branchId: uuid("branch_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const leadStageHistoryTable = pgTable("lead_stage_history", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  leadId: uuid("lead_id").notNull().references(() => leadsTable.id, { onDelete: "cascade" }),
  fromStage: text("from_stage"),
  toStage: text("to_stage").notNull(),
  changedById: uuid("changed_by_id").notNull(),
  changedAt: timestamp("changed_at", { withTimezone: true }).notNull().defaultNow(),
});

export const opportunityStageHistoryTable = pgTable("opportunity_stage_history", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  opportunityId: uuid("opportunity_id").notNull().references(() => opportunitiesTable.id, { onDelete: "cascade" }),
  fromStage: text("from_stage"),
  toStage: text("to_stage").notNull(),
  changedBy: uuid("changed_by"),
  changedAt: timestamp("changed_at", { withTimezone: true }).notNull().defaultNow(),
});

export const opportunitiesTable = pgTable("opportunities", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  ownerId: uuid("owner_id").notNull(),
  leadId: uuid("lead_id").references(() => leadsTable.id),
  name: text("name").notNull(),
  companyName: text("company_name").notNull(),
  stage: opportunityStageEnum("stage").notNull().default("prospect"),
  forecastCategory: forecastCategoryEnum("forecast_category").notNull().default("pipeline"),
  closeProbability: integer("close_probability").notNull().default(10),
  estimatedValue: numeric("estimated_value", { precision: 15, scale: 2 }),
  currency: text("currency").notNull().default("USD"),
  probability: integer("probability").default(0),
  closeDate: timestamp("close_date", { withTimezone: true }),
  description: text("description"),
  lostReason: text("lost_reason"),
  convertedToProjectAt: timestamp("converted_to_project_at", { withTimezone: true }),
  convertedProjectId: uuid("converted_project_id"),
  forecastOverride: text("forecast_override"),
  forecastOverrideNote: text("forecast_override_note"),
  forecastOverrideBy: uuid("forecast_override_by"),
  forecastOverrideAt: timestamp("forecast_override_at", { withTimezone: true }),
  branchId: uuid("branch_id"),
  accountId: uuid("account_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const leadActivitiesTable = pgTable("lead_activities", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  leadId: uuid("lead_id").references(() => leadsTable.id),
  opportunityId: uuid("opportunity_id").references(() => opportunitiesTable.id),
  userId: uuid("user_id").notNull(),
  assigneeId: uuid("assignee_id"),
  dueDate: timestamp("due_date", { withTimezone: true }),
  type: text("type").notNull(),
  description: text("description").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const leadFieldHistoryTable = pgTable("lead_field_history", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: text("tenant_id").notNull(),
  leadId: uuid("lead_id").notNull().references(() => leadsTable.id, { onDelete: "cascade" }),
  field: text("field").notNull(),
  oldValue: text("old_value"),
  newValue: text("new_value"),
  changedBy: uuid("changed_by"),
  changedAt: timestamp("changed_at", { withTimezone: true }).notNull().defaultNow(),
});

export const leadScoreHistoryTable = pgTable("lead_score_history", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: text("tenant_id").notNull(),
  leadId: uuid("lead_id").notNull().references(() => leadsTable.id, { onDelete: "cascade" }),
  score: integer("score").notNull(),
  computedAt: timestamp("computed_at", { withTimezone: true }).notNull().defaultNow(),
  breakdown: jsonb("breakdown"),
});

export const leadOwnerHistoryTable = pgTable("lead_owner_history", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  leadId: uuid("lead_id").notNull().references(() => leadsTable.id, { onDelete: "cascade" }),
  previousOwnerId: uuid("previous_owner_id"),
  newOwnerId: uuid("new_owner_id").notNull(),
  changedBy: uuid("changed_by"),
  reason: text("reason"),
  changedAt: timestamp("changed_at", { withTimezone: true }).notNull().defaultNow(),
});

export const leadAssignmentRulesTable = pgTable("lead_assignment_rules", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: text("tenant_id").notNull(),
  name: text("name").notNull(),
  conditions: jsonb("conditions"),
  assignTo: uuid("assign_to"),
  method: text("method"),
  priority: integer("priority"),
  isActive: boolean("is_active").notNull().default(true),
  lastAssignee: uuid("last_assignee"),
  lastAssignedAt: timestamp("last_assigned_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const territoriesTable = pgTable("lead_territories", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  name: text("name").notNull(),
  description: text("description"),
  region: text("region"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const opportunityContactsTable = pgTable("opportunity_contacts", {
  opportunityId: uuid("opportunity_id").notNull().references(() => opportunitiesTable.id, { onDelete: "cascade" }),
  contactId: uuid("contact_id").notNull(),
  role: text("role"),
}, (t) => [primaryKey({ columns: [t.opportunityId, t.contactId] })]);

export const dealTeamTable = pgTable("deal_team", {
  opportunityId: uuid("opportunity_id").notNull().references(() => opportunitiesTable.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull(),
  role: text("role"),
}, (t) => [primaryKey({ columns: [t.opportunityId, t.userId] })]);

export type Lead = typeof leadsTable.$inferSelect;
export type LeadStageHistory = typeof leadStageHistoryTable.$inferSelect;
export type OpportunityStageHistory = typeof opportunityStageHistoryTable.$inferSelect;
export type Opportunity = typeof opportunitiesTable.$inferSelect;
export type LeadActivity = typeof leadActivitiesTable.$inferSelect;
export type LeadFieldHistory = typeof leadFieldHistoryTable.$inferSelect;
export type LeadScoreHistory = typeof leadScoreHistoryTable.$inferSelect;
export type LeadOwnerHistory = typeof leadOwnerHistoryTable.$inferSelect;
export type LeadAssignmentRule = typeof leadAssignmentRulesTable.$inferSelect;
export type Territory = typeof territoriesTable.$inferSelect;
export type OpportunityContact = typeof opportunityContactsTable.$inferSelect;
export type DealTeamMember = typeof dealTeamTable.$inferSelect;
