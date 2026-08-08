import { pgTable, uuid, text, timestamp, pgEnum, integer, boolean, jsonb, numeric, date } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

export type CrmAccountAddress = {
  label?: string;
  street?: string;
  city?: string;
  state?: string;
  postalCode?: string;
  country?: string;
};

export type CrmContactSocialProfile = {
  type?: string;
  url?: string;
};

export const crmAccountSizeTierEnum = pgEnum("crm_account_size_tier", ["small", "medium", "large", "enterprise"]);
export const crmRelationshipTypeEnum = pgEnum("crm_relationship_type", ["primary", "secondary", "billing", "technical", "executive"]);

export const crmSegmentsTable = pgTable("crm_segments", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  name: text("name").notNull(),
  description: text("description"),
  color: text("color"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const crmTerritoriesTable = pgTable("crm_territories", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  name: text("name").notNull(),
  assignedUserId: uuid("assigned_user_id").notNull(),
  rules: jsonb("rules").$type<{ field: string; operator: string; value: unknown }[]>().notNull().default([]),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const crmAccountsTable = pgTable("crm_accounts", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  companyName: text("company_name").notNull(),
  industry: text("industry"),
  sizeTier: crmAccountSizeTierEnum("size_tier"),
  website: text("website"),
  billingAddress: text("billing_address"),
  ownerId: uuid("owner_id"),
  segments: text("segments").array().notNull().default(sql`'{}'::text[]`),
  convertedFromLeadId: uuid("converted_from_lead_id"),
  territoryId: uuid("territory_id").references(() => crmTerritoriesTable.id),
  parentAccountId: uuid("parent_account_id"),
  branchId: uuid("branch_id"),
  taxId: text("tax_id"),
  creditLimit: numeric("credit_limit", { precision: 15, scale: 2 }),
  preferredCurrency: text("preferred_currency"),
  paymentTerms: text("payment_terms"),
  phone: text("phone"),
  email: text("email"),
  addresses: jsonb("addresses").$type<CrmAccountAddress[]>(),
  isDeleted: boolean("is_deleted").notNull().default(false),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
  mergedInto: uuid("merged_into"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const crmContactsTable = pgTable("crm_contacts", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  firstName: text("first_name").notNull(),
  lastName: text("last_name").notNull(),
  email: text("email"),
  phone: text("phone"),
  jobTitle: text("job_title"),
  relationshipType: crmRelationshipTypeEnum("relationship_type"),
  additionalEmails: text("additional_emails").array(),
  additionalPhones: text("additional_phones").array(),
  address: text("address"),
  department: text("department"),
  language: text("language"),
  birthday: date("birthday"),
  socialProfiles: jsonb("social_profiles").$type<CrmContactSocialProfile[]>(),
  preferredCommunicationMethod: text("preferred_communication_method"),
  isDecisionMaker: boolean("is_decision_maker").notNull().default(false),
  isInfluencer: boolean("is_influencer").notNull().default(false),
  isPurchasingContact: boolean("is_purchasing_contact").notNull().default(false),
  ownerId: uuid("owner_id"),
  isDeleted: boolean("is_deleted").notNull().default(false),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
  mergedInto: uuid("merged_into"),
  engagementScore: integer("engagement_score").default(0),
  lastContactedAt: timestamp("last_contacted_at", { withTimezone: true }),
  optedOut: boolean("opted_out").default(false),
  gdprConsentDate: timestamp("gdpr_consent_date", { withTimezone: true }),
  gdprConsentSource: text("gdpr_consent_source"),
  gdprScope: text("gdpr_scope"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const crmContactAccountsTable = pgTable("crm_contact_accounts", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  contactId: uuid("contact_id").notNull().references(() => crmContactsTable.id),
  accountId: uuid("account_id").notNull().references(() => crmAccountsTable.id),
  relationshipType: crmRelationshipTypeEnum("relationship_type"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const crmActivitiesTable = pgTable("crm_activities", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  entityType: text("entity_type").notNull(),
  entityId: uuid("entity_id").notNull(),
  activityType: text("activity_type").notNull(),
  subject: text("subject").notNull(),
  description: text("description"),
  dueDate: timestamp("due_date", { withTimezone: true }),
  completedAt: timestamp("completed_at", { withTimezone: true }),
  assignedToUserId: uuid("assigned_to_user_id").notNull(),
  outcome: text("outcome"),
  outcomeNotes: text("outcome_notes"),
  status: text("status").notNull().default("planned"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const crmPlaybooksTable = pgTable("crm_playbooks", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  name: text("name").notNull(),
  description: text("description"),
  linkedStage: text("linked_stage").notNull(),
  isActive: boolean("is_active").notNull().default(true),
  steps: jsonb("steps").$type<{ sequence: number; activityType: string; subject: string; description?: string; dueDaysFromTrigger: number; assignToRole?: string }[]>().notNull().default([]),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const crmAccountHealthScoresTable = pgTable("crm_account_health_scores", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  accountId: uuid("account_id").notNull().references(() => crmAccountsTable.id),
  healthScore: integer("health_score").notNull().default(100),
  churnRisk: text("churn_risk").notNull().default("low"),
  components: jsonb("components").$type<{ supportTicketScore: number; contractRenewalScore: number; engagementScore: number; paymentScore: number }>(),
  computedAt: timestamp("computed_at", { withTimezone: true }).notNull().defaultNow(),
});

export const crmAiRecommendationsTable = pgTable("crm_ai_recommendations", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  opportunityId: uuid("opportunity_id").notNull(),
  skillType: text("skill_type").notNull(),
  recommendation: text("recommendation").notNull(),
  reasoning: text("reasoning"),
  confidence: text("confidence").notNull().default("medium"),
  actions: jsonb("actions").$type<{ label: string; actionType: string; payload?: Record<string, unknown> }[]>().notNull().default([]),
  generatedAt: timestamp("generated_at", { withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp("expires_at", { withTimezone: true }),
  isRead: boolean("is_read").notNull().default(false),
});

export const crmNpsSurveysTable = pgTable("crm_nps_surveys", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  accountId: uuid("account_id").notNull(),
  contactId: uuid("contact_id"),
  score: integer("score"),
  comment: text("comment"),
  category: text("category"),
  sentAt: timestamp("sent_at", { withTimezone: true }).notNull().defaultNow(),
  respondedAt: timestamp("responded_at", { withTimezone: true }),
  triggerEvent: text("trigger_event"),
  surveyToken: text("survey_token").notNull().unique(),
});

export const accountTeamTable = pgTable("account_team", {
  accountId: uuid("account_id").notNull().references(() => crmAccountsTable.id),
  userId: uuid("user_id").notNull(),
  role: text("role"),
}, (t) => ({ pk: { columns: [t.accountId, t.userId], name: "account_team_pkey" } }));

export const accountHealthHistoryTable = pgTable("account_health_history", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: text("tenant_id").notNull(),
  accountId: uuid("account_id").notNull().references(() => crmAccountsTable.id),
  score: integer("score"),
  computedAt: timestamp("computed_at", { withTimezone: true }),
  components: jsonb("components").$type<{ tickets?: number; payments?: number; activity?: number; nps?: number; contract?: number }>(),
});

export const crmAccountOwnerHistoryTable = pgTable("crm_account_owner_history", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  accountId: uuid("account_id").notNull().references(() => crmAccountsTable.id),
  previousOwnerId: uuid("previous_owner_id"),
  newOwnerId: uuid("new_owner_id"),
  changedBy: uuid("changed_by"),
  changedAt: timestamp("changed_at", { withTimezone: true }).notNull().defaultNow(),
  reason: text("reason"),
});

export const crmContactOwnerHistoryTable = pgTable("crm_contact_owner_history", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  contactId: uuid("contact_id").notNull().references(() => crmContactsTable.id),
  previousOwnerId: uuid("previous_owner_id"),
  newOwnerId: uuid("new_owner_id"),
  changedBy: uuid("changed_by"),
  changedAt: timestamp("changed_at", { withTimezone: true }).notNull().defaultNow(),
  reason: text("reason"),
});

export type CrmMeetingAttendee = {
  userId?: string | null;
  name?: string | null;
  email: string;
  status: "pending" | "accepted" | "declined" | "tentative";
};

export const crmMeetingsTable = pgTable("crm_meetings", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  branchId: uuid("branch_id"),
  entityType: text("entity_type"),
  entityId: uuid("entity_id"),
  title: text("title").notNull(),
  description: text("description"),
  startAt: timestamp("start_at", { withTimezone: true }).notNull(),
  endAt: timestamp("end_at", { withTimezone: true }).notNull(),
  location: text("location"),
  meetingType: text("meeting_type").notNull().default("in_person"),
  videoProvider: text("video_provider"),
  status: text("status").notNull().default("scheduled"),
  attendees: jsonb("attendees").$type<CrmMeetingAttendee[]>().notNull().default([]),
  organizerId: uuid("organizer_id"),
  externalEventId: text("external_event_id"),
  syncProvider: text("sync_provider"),
  autoFollowUp: boolean("auto_follow_up").notNull().default(false),
  createdBy: uuid("created_by").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  { name: "crm_meetings_tenant_idx", columns: [t.tenantId] },
  { name: "crm_meetings_entity_idx", columns: [t.tenantId, t.entityType, t.entityId] },
  { name: "crm_meetings_start_idx", columns: [t.tenantId, t.startAt] },
]);

export type CrmSegment = typeof crmSegmentsTable.$inferSelect;
export type CrmTerritory = typeof crmTerritoriesTable.$inferSelect;
export type CrmAccount = typeof crmAccountsTable.$inferSelect;
export type CrmContact = typeof crmContactsTable.$inferSelect;
export type CrmContactAccount = typeof crmContactAccountsTable.$inferSelect;
export type CrmActivity = typeof crmActivitiesTable.$inferSelect;
export type CrmPlaybook = typeof crmPlaybooksTable.$inferSelect;
export type CrmAccountHealthScore = typeof crmAccountHealthScoresTable.$inferSelect;
export type CrmAiRecommendation = typeof crmAiRecommendationsTable.$inferSelect;
export type CrmNpsSurvey = typeof crmNpsSurveysTable.$inferSelect;
export type AccountTeamMember = typeof accountTeamTable.$inferSelect;
export type AccountHealthHistory = typeof accountHealthHistoryTable.$inferSelect;
export type CrmContactOwnerHistory = typeof crmContactOwnerHistoryTable.$inferSelect;
export type CrmMeeting = typeof crmMeetingsTable.$inferSelect;

export const crmSavedViewsTable = pgTable("crm_saved_views", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  userId: uuid("user_id"),
  entityType: text("entity_type").notNull(),
  name: text("name").notNull(),
  filters: jsonb("filters").notNull().default({}),
  sort: jsonb("sort").notNull().default([]),
  columns: jsonb("columns").notNull().default([]),
  isDefault: boolean("is_default").notNull().default(false),
  isShared: boolean("is_shared").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  { name: "crm_saved_views_entity_idx", columns: [t.tenantId, t.entityType] },
]);

export const crmActivityLogTable = pgTable("crm_activity_log", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  actorId: uuid("actor_id"),
  entityType: text("entity_type").notNull(),
  entityId: uuid("entity_id").notNull(),
  verb: text("verb").notNull(),
  diff: jsonb("diff"),
  context: jsonb("context"),
  occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  { name: "crm_activity_log_entity_idx", columns: [t.tenantId, t.entityType, t.entityId, t.occurredAt] },
]);

export type CrmSavedView = typeof crmSavedViewsTable.$inferSelect;
export type CrmActivityLogEntry = typeof crmActivityLogTable.$inferSelect;
