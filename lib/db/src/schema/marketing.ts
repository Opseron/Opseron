import { pgTable, uuid, text, timestamp, pgEnum, integer, numeric, boolean, jsonb, type PgColumn } from "drizzle-orm/pg-core";

export const campaignTypeEnum = pgEnum("marketing_campaign_type", ["email", "event", "social", "paid"]);
export const campaignStatusEnum = pgEnum("marketing_campaign_status", ["draft", "active", "paused", "completed", "cancelled"]);
export const memberTypeEnum = pgEnum("marketing_member_type", ["contact", "lead", "opportunity"]);
export const emailEventTypeEnum = pgEnum("marketing_email_event_type", ["delivered", "opened", "clicked", "bounced", "unsubscribed"]);
export const scoringSignalTypeEnum = pgEnum("marketing_scoring_signal_type", ["demographic", "engagement", "behavioral"]);

export const marketingCampaignsTable = pgTable("marketing_campaigns", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  name: text("name").notNull(),
  type: campaignTypeEnum("type").notNull(),
  startDate: timestamp("start_date", { withTimezone: true }),
  endDate: timestamp("end_date", { withTimezone: true }),
  budget: numeric("budget", { precision: 15, scale: 2 }),
  spent: numeric("spent", { precision: 15, scale: 2 }).default("0"),
  approvalStatus: text("approval_status"),
  approvedBy: uuid("approved_by"),
  approvedAt: timestamp("approved_at", { withTimezone: true }),
  rejectionReason: text("rejection_reason"),
  templateId: uuid("template_id"),
  parentCampaignId: uuid("parent_campaign_id").references((): PgColumn => marketingCampaignsTable.id),
  status: campaignStatusEnum("status").notNull().default("draft"),
  branchId: uuid("branch_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const marketingCampaignMembersTable = pgTable("marketing_campaign_members", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  campaignId: uuid("campaign_id").notNull().references(() => marketingCampaignsTable.id),
  memberId: uuid("member_id").notNull(),
  memberType: memberTypeEnum("member_type").notNull(),
  enrolledAt: timestamp("enrolled_at", { withTimezone: true }).notNull().defaultNow(),
  unsubscribedAt: timestamp("unsubscribed_at", { withTimezone: true }),
});

export const marketingEmailEventsTable = pgTable("marketing_email_events", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  campaignId: uuid("campaign_id").notNull().references(() => marketingCampaignsTable.id),
  recipientId: uuid("recipient_id").notNull(),
  eventType: emailEventTypeEnum("event_type").notNull(),
  occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
  metadata: jsonb("metadata"),
});

export const marketingLeadScoresTable = pgTable("marketing_lead_scores", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  leadId: uuid("lead_id").notNull(),
  score: integer("score").notNull().default(0),
  qualificationThreshold: integer("qualification_threshold").notNull().default(100),
  isQualified: boolean("is_qualified").notNull().default(false),
  computedAt: timestamp("computed_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const marketingEmailSendsTable = pgTable("marketing_email_sends", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  campaignId: uuid("campaign_id").notNull().references(() => marketingCampaignsTable.id),
  subject: text("subject").notNull(),
  htmlBody: text("html_body").notNull(),
  textBody: text("text_body"),
  recipientListIds: jsonb("recipient_list_ids").notNull().default("[]"),
  scheduledAt: timestamp("scheduled_at", { withTimezone: true }),
  sentAt: timestamp("sent_at", { withTimezone: true }),
  status: text("status").notNull().default("draft"),
  totalRecipients: integer("total_recipients").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const marketingAutomationSequencesTable = pgTable("marketing_automation_sequences", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  name: text("name").notNull(),
  triggerType: text("trigger_type").notNull(),
  triggerConfig: jsonb("trigger_config").notNull().default("{}"),
  steps: jsonb("steps").notNull().default("[]"),
  nodes: jsonb("nodes").default("[]"),
  edges: jsonb("edges").default("[]"),
  isActive: boolean("is_active").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const marketingAutomationRunsTable = pgTable("marketing_automation_runs", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  sequenceId: uuid("sequence_id").notNull().references(() => marketingAutomationSequencesTable.id),
  contactId: uuid("contact_id").notNull(),
  currentStep: integer("current_step").notNull().default(0),
  status: text("status").notNull().default("running"),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
  completedAt: timestamp("completed_at", { withTimezone: true }),
  errorMessage: text("error_message"),
});

export const marketingScoringRulesTable = pgTable("marketing_scoring_rules", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  name: text("name").notNull(),
  signalType: scoringSignalTypeEnum("signal_type").notNull(),
  condition: jsonb("condition").notNull(),
  points: integer("points").notNull(),
  isActive: boolean("is_active").notNull().default(true),
  modelId: uuid("model_id"),
  ruleCategory: text("rule_category"),
  decayPct: numeric("decay_pct"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const marketingScoringModelsTable = pgTable("marketing_scoring_models", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: text("tenant_id").notNull(),
  name: text("name").notNull(),
  description: text("description"),
  isDefault: boolean("is_default").default(false),
  createdAt: timestamp("created_at", { withTimezone: true }),
});

export const marketingEmailTemplatesTable = pgTable("marketing_email_templates", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: text("tenant_id").notNull(),
  name: text("name").notNull(),
  category: text("category"),
  html: text("html"),
  textContent: text("text_content"),
  mergeFields: jsonb("merge_fields").$type<{ key: string; label: string; defaultValue?: string }[]>(),
  thumbnailUrl: text("thumbnail_url"),
  isSystem: boolean("is_system").default(false),
  createdBy: uuid("created_by"),
  createdAt: timestamp("created_at", { withTimezone: true }),
  updatedAt: timestamp("updated_at", { withTimezone: true }),
});

export const marketingCampaignAbTestsTable = pgTable("marketing_campaign_ab_tests", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: text("tenant_id").notNull(),
  campaignId: uuid("campaign_id").notNull().references(() => marketingCampaignsTable.id),
  variants: jsonb("variants").$type<{ name: string; subjectLine?: string; contentHtml?: string; sentCount?: number; openRate?: number; clickRate?: number }[]>(),
  splitPct: integer("split_pct"),
  winnerMetric: text("winner_metric"),
  winnerAfterH: integer("winner_after_h"),
  winnerVariant: text("winner_variant"),
  status: text("status"),
  startedAt: timestamp("started_at", { withTimezone: true }),
  completedAt: timestamp("completed_at", { withTimezone: true }),
});

export const marketingCampaignSendQueueTable = pgTable("marketing_campaign_send_queue", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  campaignId: uuid("campaign_id").notNull().references(() => marketingCampaignsTable.id),
  recipientId: uuid("recipient_id").notNull(),
  recipientType: text("recipient_type").notNull().default("contact"),
  recipientEmail: text("recipient_email"),
  templateId: uuid("template_id"),
  status: text("status").notNull().default("pending"),
  scheduledAt: timestamp("scheduled_at", { withTimezone: true }).notNull().defaultNow(),
  processedAt: timestamp("processed_at", { withTimezone: true }),
  errorMessage: text("error_message"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const marketingSuppressionListTable = pgTable("marketing_suppression_list", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: text("tenant_id").notNull(),
  email: text("email").notNull(),
  reason: text("reason"),
  addedAt: timestamp("added_at", { withTimezone: true }),
});

export const salesForecastsTable = pgTable("sales_forecasts", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  branchId: uuid("branch_id"),
  period: text("period").notNull(),
  frozenAt: timestamp("frozen_at", { withTimezone: true }).notNull().defaultNow(),
  frozenBy: uuid("frozen_by"),
  isFrozen: boolean("is_frozen").notNull().default(true),
  pipeline: numeric("pipeline", { precision: 15, scale: 2 }).notNull().default("0"),
  bestCase: numeric("best_case", { precision: 15, scale: 2 }).notNull().default("0"),
  commit: numeric("commit", { precision: 15, scale: 2 }).notNull().default("0"),
  closedWon: numeric("closed_won", { precision: 15, scale: 2 }).notNull().default("0"),
  quota: numeric("quota", { precision: 15, scale: 2 }).notNull().default("0"),
  approvalStatus: text("approval_status").notNull().default("draft"),
  approvedBy: uuid("approved_by"),
  approvedAt: timestamp("approved_at", { withTimezone: true }),
  rejectionReason: text("rejection_reason"),
  snapshot: jsonb("snapshot").notNull().default("{}"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export type MarketingCampaign = typeof marketingCampaignsTable.$inferSelect;
export type MarketingCampaignMember = typeof marketingCampaignMembersTable.$inferSelect;
export type MarketingEmailEvent = typeof marketingEmailEventsTable.$inferSelect;
export type MarketingLeadScore = typeof marketingLeadScoresTable.$inferSelect;
export type MarketingEmailSend = typeof marketingEmailSendsTable.$inferSelect;
export type MarketingAutomationSequence = typeof marketingAutomationSequencesTable.$inferSelect;
export type MarketingAutomationRun = typeof marketingAutomationRunsTable.$inferSelect;
export type MarketingScoringRule = typeof marketingScoringRulesTable.$inferSelect;
export type MarketingScoringModel = typeof marketingScoringModelsTable.$inferSelect;
export type MarketingEmailTemplate = typeof marketingEmailTemplatesTable.$inferSelect;
export type MarketingCampaignAbTest = typeof marketingCampaignAbTestsTable.$inferSelect;
export type MarketingCampaignSendQueue = typeof marketingCampaignSendQueueTable.$inferSelect;
export type MarketingSuppressionEntry = typeof marketingSuppressionListTable.$inferSelect;
export type SalesForecast = typeof salesForecastsTable.$inferSelect;
