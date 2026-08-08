import { pgTable, uuid, text, timestamp, pgEnum, boolean, integer, jsonb, uniqueIndex } from "drizzle-orm/pg-core";

export const ticketStatusEnum = pgEnum("ticket_status", [
  "open", "in_progress", "pending_customer", "pending_vendor", "resolved", "closed",
]);
export const ticketPriorityEnum = pgEnum("ticket_priority", ["low", "medium", "high", "critical"]);
export const ticketTypeEnum = pgEnum("ticket_type", ["incident", "problem", "request", "question", "task"]);

export const ticketsTable = pgTable("tickets", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  reportedById: uuid("reported_by_id").notNull(),
  assignedToId: uuid("assigned_to_id"),
  projectId: uuid("project_id"),
  accountId: uuid("account_id"),
  ticketNumber: text("ticket_number").notNull().unique(),
  title: text("title").notNull(),
  description: text("description").notNull(),
  status: ticketStatusEnum("status").notNull().default("open"),
  priority: ticketPriorityEnum("priority").notNull().default("medium"),
  type: ticketTypeEnum("type").notNull().default("incident"),
  category: text("category"),
  resolution: text("resolution"),
  source: text("source").notNull().default("agent"),
  portalToken: text("portal_token"),
  customerEmail: text("customer_email"),
  slaDeadline: timestamp("sla_deadline", { withTimezone: true }),
  slaBreached: boolean("sla_breached").notNull().default(false),
  escalatedAt: timestamp("escalated_at", { withTimezone: true }),
  escalatedToId: uuid("escalated_to_id"),
  resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  closedAt: timestamp("closed_at", { withTimezone: true }),
  branchId: uuid("branch_id"),
  suggestedArticles: jsonb("suggested_articles").notNull().default([]),
  resolvedByArticleId: uuid("resolved_by_article_id"),
  // Per-ticket opt-in for the post-resolution CSAT survey (null → tenant setting).
  enableSatisfactionSurvey: boolean("enable_satisfaction_survey"),
  // Marker set once a CSAT survey has been dispatched (idempotent — never re-send).
  surveySentAt: timestamp("survey_sent_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const ticketCommentsTable = pgTable("ticket_comments", {
  id: uuid("id").primaryKey().defaultRandom(),
  ticketId: uuid("ticket_id").notNull().references(() => ticketsTable.id, { onDelete: "cascade" }),
  tenantId: uuid("tenant_id").notNull(),
  authorId: uuid("author_id"),
  content: text("content").notNull(),
  isInternal: boolean("is_internal").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const ticketAttachmentsTable = pgTable("ticket_attachments", {
  id: uuid("id").primaryKey().defaultRandom(),
  ticketId: uuid("ticket_id").notNull().references(() => ticketsTable.id, { onDelete: "cascade" }),
  uploadedById: uuid("uploaded_by_id").notNull(),
  fileName: text("file_name").notNull(),
  fileSize: integer("file_size"),
  mimeType: text("mime_type"),
  storageKey: text("storage_key").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const ticketSlaPoliciesTable = pgTable("ticket_sla_policies", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  name: text("name").notNull(),
  isActive: boolean("is_active").notNull().default(true),
  lowResponseHours: integer("low_response_hours").notNull().default(72),
  mediumResponseHours: integer("medium_response_hours").notNull().default(24),
  highResponseHours: integer("high_response_hours").notNull().default(8),
  criticalResponseHours: integer("critical_response_hours").notNull().default(2),
  lowResolutionHours: integer("low_resolution_hours").notNull().default(168),
  mediumResolutionHours: integer("medium_resolution_hours").notNull().default(72),
  highResolutionHours: integer("high_resolution_hours").notNull().default(24),
  criticalResolutionHours: integer("critical_resolution_hours").notNull().default(4),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const ticketEscalationRulesTable = pgTable("ticket_escalation_rules", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  name: text("name").notNull(),
  isActive: boolean("is_active").notNull().default(true),
  conditions: jsonb("conditions").notNull().default([]),
  actions: jsonb("actions").notNull().default([]),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const ticketEmailThreadsTable = pgTable("ticket_email_threads", {
  id: uuid("id").primaryKey().defaultRandom(),
  ticketId: uuid("ticket_id").notNull().references(() => ticketsTable.id),
  tenantId: uuid("tenant_id").notNull(),
  fromAddress: text("from_address").notNull(),
  toAddresses: text("to_addresses").notNull(),
  ccAddresses: text("cc_addresses"),
  subject: text("subject").notNull(),
  bodyHtml: text("body_html"),
  bodyText: text("body_text").notNull(),
  direction: text("direction").notNull().default("inbound"),
  sourceEmailId: text("source_email_id"),
  attachments: jsonb("attachments").notNull().default([]),
  sentAt: timestamp("sent_at", { withTimezone: true }).notNull().defaultNow(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const ticketTemplatesTable = pgTable("ticket_templates", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  name: text("name").notNull(),
  title: text("title").notNull(),
  description: text("description").notNull(),
  priority: ticketPriorityEnum("priority").notNull().default("medium"),
  type: ticketTypeEnum("type").notNull().default("incident"),
  category: text("category"),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const ticketPortalConfigsTable = pgTable("ticket_portal_configs", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().unique(),
  title: text("title").notNull().default("Support Portal"),
  subtitle: text("subtitle").notNull().default("How can we help you today?"),
  logoUrl: text("logo_url"),
  primaryColor: text("primary_color").notNull().default("#3b82f6"),
  accentColor: text("accent_color").notNull().default("#1e40af"),
  customFields: jsonb("custom_fields").notNull().default([]),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const ticketCannedResponsesTable = pgTable("ticket_canned_responses", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  name: text("name").notNull(),
  shortcut: text("shortcut").notNull(),
  content: text("content").notNull(),
  category: text("category"),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** CSAT survey ratings (1-5) submitted after ticket resolution (P3.6.6). */
export const ticketCsatRatingsTable = pgTable("ticket_csat_ratings", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  ticketId: uuid("ticket_id").notNull().references(() => ticketsTable.id, { onDelete: "cascade" }),
  rating: integer("rating").notNull(),
  comment: text("comment"),
  createdBy: uuid("created_by"),
  // Coalesced dedup key: the submitting user's UUID when authenticated, else a
  // `mail:<email>` key derived from the ticket's customer email. A non-partial
  // unique index on (ticket_id, respondent_key) rejects duplicate anonymous
  // submissions (created_by NULL rows are invisible to the old partial index).
  respondentKey: text("respondent_key"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex("ticket_csat_ratings_respondent_key_uniq").on(t.ticketId, t.respondentKey),
]);

/** Append-only immutable revision history for status/priority/assignee changes (P3.6.6). */
export const ticketRevisionsTable = pgTable("ticket_revisions", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  ticketId: uuid("ticket_id").notNull().references(() => ticketsTable.id, { onDelete: "cascade" }),
  status: ticketStatusEnum("status"),
  priority: ticketPriorityEnum("priority"),
  assigneeId: uuid("assignee_id"),
  changedBy: uuid("changed_by"),
  reason: text("reason"),
  changedAt: timestamp("changed_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Durable record of auto-escalation rule application — once per (rule, ticket) (P3.6.6). */
export const ticketEscalationsTable = pgTable("ticket_escalations", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  ruleId: uuid("rule_id").notNull().references(() => ticketEscalationRulesTable.id, { onDelete: "cascade" }),
  ticketId: uuid("ticket_id").notNull().references(() => ticketsTable.id, { onDelete: "cascade" }),
  escalatedToId: uuid("escalated_to_id"),
  priority: ticketPriorityEnum("priority"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex("ticket_escalations_rule_ticket_uniq").on(t.ruleId, t.ticketId),
]);

export type Ticket = typeof ticketsTable.$inferSelect;
export type TicketComment = typeof ticketCommentsTable.$inferSelect;
export type TicketAttachment = typeof ticketAttachmentsTable.$inferSelect;
export type SlaPolicy = typeof ticketSlaPoliciesTable.$inferSelect;
export type EscalationRule = typeof ticketEscalationRulesTable.$inferSelect;
export type EmailThread = typeof ticketEmailThreadsTable.$inferSelect;
export type TicketTemplate = typeof ticketTemplatesTable.$inferSelect;
export type TicketPortalConfig = typeof ticketPortalConfigsTable.$inferSelect;
export type CannedResponse = typeof ticketCannedResponsesTable.$inferSelect;
export type TicketCsatRating = typeof ticketCsatRatingsTable.$inferSelect;
export type TicketRevision = typeof ticketRevisionsTable.$inferSelect;
export type TicketEscalation = typeof ticketEscalationsTable.$inferSelect;
