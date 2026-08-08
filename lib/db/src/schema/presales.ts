import { pgTable, uuid, text, timestamp, pgEnum, integer, numeric, boolean } from "drizzle-orm/pg-core";

export const requestStatusEnum = pgEnum("presales_request_status", ["pending", "assigned", "in_progress", "under_review", "approved", "rejected", "completed"]);
export const priorityEnum = pgEnum("presales_priority", ["low", "medium", "high", "critical"]);
export const engagementStageEnum = pgEnum("presales_engagement_stage", ["discovery", "assessment", "proposal", "demo", "negotiation", "won", "lost"]);
export const engagementTypeEnum = pgEnum("presales_engagement_type", ["demo", "poc", "rfp", "workshop", "technical_review", "pilot"]);

export const presalesRequestsTable = pgTable("presales_requests", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  requestedById: uuid("requested_by_id").notNull(),
  assignedToId: uuid("assigned_to_id"),
  opportunityId: uuid("opportunity_id"),
  title: text("title").notNull(),
  description: text("description").notNull(),
  status: requestStatusEnum("status").notNull().default("pending"),
  priority: priorityEnum("priority").notNull().default("medium"),
  technicalRequirements: text("technical_requirements"),
  customerEnvironment: text("customer_environment"),
  competitorInfo: text("competitor_info"),
  targetDate: timestamp("target_date", { withTimezone: true }),
  completedAt: timestamp("completed_at", { withTimezone: true }),
  branchId: uuid("branch_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const architectureProposalsTable = pgTable("presales_architecture_proposals", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  requestId: uuid("request_id").notNull().references(() => presalesRequestsTable.id),
  createdById: uuid("created_by_id").notNull(),
  title: text("title").notNull(),
  description: text("description"),
  architectureNotes: text("architecture_notes"),
  vendorIds: text("vendor_ids").array(),
  isApproved: boolean("is_approved").notNull().default(false),
  approvedById: uuid("approved_by_id"),
  approvedAt: timestamp("approved_at", { withTimezone: true }),
  version: text("version").notNull().default("1.0"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const bomItemsTable = pgTable("presales_bom_items", {
  id: uuid("id").primaryKey().defaultRandom(),
  proposalId: uuid("proposal_id").notNull().references(() => architectureProposalsTable.id),
  tenantId: uuid("tenant_id").notNull(),
  partNumber: text("part_number"),
  description: text("description").notNull(),
  vendorId: uuid("vendor_id"),
  quantity: text("quantity").notNull().default("1"),
  unitCost: text("unit_cost"),
  currency: text("currency").default("USD"),
  notes: text("notes"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const presalesEngagementsTable = pgTable("presales_engagements", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  title: text("title").notNull(),
  customerName: text("customer_name"),
  type: text("type").notNull().default("demo"),
  stage: engagementStageEnum("stage").notNull().default("discovery"),
  ownerId: uuid("owner_id").notNull(),
  seId: uuid("se_id"),
  pmId: uuid("pm_id"),
  opportunityId: uuid("opportunity_id"),
  estimatedValue: numeric("estimated_value", { precision: 15, scale: 2 }),
  scheduledAt: timestamp("scheduled_at", { withTimezone: true }),
  rfpDeadline: timestamp("rfp_deadline", { withTimezone: true }),
  demoNotes: text("demo_notes"),
  outcome: text("outcome"),
  competitorInfo: text("competitor_info"),
  branchId: uuid("branch_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const presalesAssessmentsTable = pgTable("presales_assessments", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  engagementId: uuid("engagement_id").notNull().references(() => presalesEngagementsTable.id, { onDelete: "cascade" }),
  customerRequirements: text("customer_requirements"),
  technicalConstraints: text("technical_constraints"),
  recommendedSolution: text("recommended_solution"),
  notes: text("notes"),
  createdById: uuid("created_by_id").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const presalesEngagementBomItemsTable = pgTable("presales_engagement_bom_items", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  engagementId: uuid("engagement_id").notNull().references(() => presalesEngagementsTable.id, { onDelete: "cascade" }),
  skuId: uuid("sku_id").notNull(),
  skuCode: text("sku_code"),
  description: text("description"),
  quantity: integer("quantity").notNull().default(1),
  unitPrice: numeric("unit_price", { precision: 15, scale: 2 }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const presalesSolutionDesignsTable = pgTable("presales_solution_designs", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  engagementId: uuid("engagement_id").notNull().references(() => presalesEngagementsTable.id, { onDelete: "cascade" }),
  solutionOverview: text("solution_overview"),
  architectureNotes: text("architecture_notes"),
  implementationPlan: text("implementation_plan"),
  linkedArticles: text("linked_articles").notNull().default("[]"),
  diagramRefs: text("diagram_refs").notNull().default("[]"),
  createdById: uuid("created_by_id").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export type PresalesRequest = typeof presalesRequestsTable.$inferSelect;
export type ArchitectureProposal = typeof architectureProposalsTable.$inferSelect;
export type BomItem = typeof bomItemsTable.$inferSelect;
export type PresalesEngagement = typeof presalesEngagementsTable.$inferSelect;
export type PresalesAssessment = typeof presalesAssessmentsTable.$inferSelect;
export type PresalesEngagementBomItem = typeof presalesEngagementBomItemsTable.$inferSelect;
export type PresalesSolutionDesign = typeof presalesSolutionDesignsTable.$inferSelect;
