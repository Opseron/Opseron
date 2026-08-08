import { createSchemaFactory } from "drizzle-zod";
import { z } from "zod";
import { z as z4 } from "zod/v4";

import {
  leadStatusEnum, leadSourceEnum, opportunityStageEnum, forecastCategoryEnum,
  leadsTable, leadStageHistoryTable, opportunitiesTable, leadActivitiesTable,
  leadFieldHistoryTable, leadScoreHistoryTable, leadOwnerHistoryTable, leadAssignmentRulesTable,
  opportunityStageHistoryTable,
  territoriesTable, opportunityContactsTable, dealTeamTable,
  crmAccountSizeTierEnum, crmRelationshipTypeEnum,
  crmSegmentsTable, crmTerritoriesTable, crmAccountsTable, crmContactsTable,
  crmContactAccountsTable, crmActivitiesTable, crmPlaybooksTable,
  crmAccountHealthScoresTable, crmAiRecommendationsTable, crmNpsSurveysTable,
  accountTeamTable, accountHealthHistoryTable, crmContactOwnerHistoryTable,
  crmMeetingsTable,
  campaignTypeEnum, campaignStatusEnum, memberTypeEnum, emailEventTypeEnum, scoringSignalTypeEnum,
  marketingCampaignsTable, marketingCampaignMembersTable, marketingEmailEventsTable,
  marketingLeadScoresTable, marketingEmailSendsTable, marketingAutomationSequencesTable,
  marketingAutomationRunsTable, marketingScoringRulesTable, marketingScoringModelsTable,
  marketingEmailTemplatesTable,   marketingCampaignAbTestsTable, marketingCampaignSendQueueTable,
  marketingSuppressionListTable, salesForecastsTable,
  productLifecycleEnum, stockStatusEnum, pricingTierNameEnum,
  catalogProductsTable, catalogSkusTable, catalogPricingTiersTable,
  catalogPricingHistoryTable, catalogVolumePricingTable, catalogProductBundlesTable,
  catalogBundleComponentsTable, catalogCategoriesTable, catalogBulkImportJobsTable,
  quoteStatusEnum, approvalStatusEnum, esigStatusEnum,
  quotationsTable, quoteLineItemsTable, quoteApprovalsTable, discountRulesTable,
  quotationVersionsTable, cpqRulesTable, quoteTemplatesTable, taxRatesTable,
  quoteCommentsTable, quoteViewEventsTable,
  commerceOrderStatusEnum, commerceContractStatusEnum, commerceBillingFrequencyEnum,
  commerceOrdersTable, commerceOrderLineItemsTable, commerceInvoicesTable,
  commerceContractsTable, commerceBillingSchedulesTable, commerceReturnOrdersTable,
  commerceSubscriptionsTable, commerceUsageEventsTable,
  commerceDeferredRevenueSchedulesTable, commerceRevenueRecognitionEntriesTable,
  commerceReturnOrderLinesTable,
  requestStatusEnum, priorityEnum, engagementStageEnum, engagementTypeEnum,
  presalesRequestsTable, architectureProposalsTable, bomItemsTable,
  presalesEngagementsTable, presalesAssessmentsTable, presalesEngagementBomItemsTable,
  presalesSolutionDesignsTable,
  vendorTierEnum, licensingModelEnum, vendorContractStatusEnum,
  vendorsTable, vendorContactsTable, vendorProductsTable, dealRegistrationsTable, vendorContractsTable,
  emailSignaturesTable, emailMessagesTable, emailTrackingEventsTable, emailTrackingEventTypeEnum,
  kafkaProcessedEventsTable, kafkaDlqTable,
} from "@workspace/db/schema";

export {
  leadStatusEnum, leadSourceEnum, opportunityStageEnum, forecastCategoryEnum,
  leadsTable, leadStageHistoryTable, opportunitiesTable, leadActivitiesTable,
  leadFieldHistoryTable, leadScoreHistoryTable, leadOwnerHistoryTable, leadAssignmentRulesTable,
  opportunityStageHistoryTable,
  territoriesTable, opportunityContactsTable, dealTeamTable,
  crmAccountSizeTierEnum, crmRelationshipTypeEnum,
  crmSegmentsTable, crmTerritoriesTable, crmAccountsTable, crmContactsTable,
  crmContactAccountsTable, crmActivitiesTable, crmPlaybooksTable,
  crmAccountHealthScoresTable, crmAiRecommendationsTable, crmNpsSurveysTable,
  accountTeamTable, accountHealthHistoryTable, crmContactOwnerHistoryTable,
  crmMeetingsTable,
  campaignTypeEnum, campaignStatusEnum, memberTypeEnum, emailEventTypeEnum, scoringSignalTypeEnum,
  marketingCampaignsTable, marketingCampaignMembersTable, marketingEmailEventsTable,
  marketingLeadScoresTable, marketingEmailSendsTable, marketingAutomationSequencesTable,
  marketingAutomationRunsTable, marketingScoringRulesTable, marketingScoringModelsTable,
  marketingEmailTemplatesTable,   marketingCampaignAbTestsTable, marketingCampaignSendQueueTable,
  marketingSuppressionListTable, salesForecastsTable,
  productLifecycleEnum, stockStatusEnum, pricingTierNameEnum,
  catalogProductsTable, catalogSkusTable, catalogPricingTiersTable,
  catalogPricingHistoryTable, catalogVolumePricingTable, catalogProductBundlesTable,
  catalogBundleComponentsTable, catalogCategoriesTable, catalogBulkImportJobsTable,
  quoteStatusEnum, approvalStatusEnum, esigStatusEnum,
  quotationsTable, quoteLineItemsTable, quoteApprovalsTable, discountRulesTable,
  quotationVersionsTable, cpqRulesTable, quoteTemplatesTable, taxRatesTable,
  quoteCommentsTable, quoteViewEventsTable,
  commerceOrderStatusEnum, commerceContractStatusEnum, commerceBillingFrequencyEnum,
  commerceOrdersTable, commerceOrderLineItemsTable, commerceInvoicesTable,
  commerceContractsTable, commerceBillingSchedulesTable, commerceReturnOrdersTable,
  commerceSubscriptionsTable, commerceUsageEventsTable,
  commerceDeferredRevenueSchedulesTable, commerceRevenueRecognitionEntriesTable,
  commerceReturnOrderLinesTable,
  requestStatusEnum, priorityEnum, engagementStageEnum, engagementTypeEnum,
  presalesRequestsTable, architectureProposalsTable, bomItemsTable,
  presalesEngagementsTable, presalesAssessmentsTable, presalesEngagementBomItemsTable,
  presalesSolutionDesignsTable,
  vendorTierEnum, licensingModelEnum, vendorContractStatusEnum,
  vendorsTable, vendorContactsTable, vendorProductsTable, dealRegistrationsTable, vendorContractsTable,
  emailSignaturesTable, emailMessagesTable, emailTrackingEventsTable, emailTrackingEventTypeEnum,
  kafkaProcessedEventsTable, kafkaDlqTable,
};

const { createInsertSchema } = createSchemaFactory({ coerce: { date: true } });

// Postgres `uuid` accepts any 32-hex form (incl. the zero-UUID used by the
// demo tenant), while zod's strict .uuid() rejects RFC4122 version-0 values.
// tenantId/ownerId are injected from trusted gateway headers (tid/uid), so a
// format-only check is the correct validation for them.
const uuidFormat = z4.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, "Invalid UUID");

export const insertLeadSchema = createInsertSchema(leadsTable, { tenantId: uuidFormat, ownerId: uuidFormat }).omit({ id: true, createdAt: true, updatedAt: true, convertedAt: true });
export const insertOpportunitySchema = createInsertSchema(opportunitiesTable, { tenantId: uuidFormat, ownerId: uuidFormat }).omit({ id: true, createdAt: true, updatedAt: true, convertedToProjectAt: true });
export const updateLeadSchema = z.object({
  status: z.enum(["new", "contacted", "qualified", "unqualified", "converted", "draft", "nurturing", "archived"]).optional(),
  estimatedValue: z.string().optional(),
  notes: z.string().optional(),
  description: z.string().optional(),
  ownerId: z.string().min(1).optional(),
  tags: z.array(z.string().min(1)).optional(),
  companyName: z.string().min(1).optional(),
  contactName: z.string().min(1).optional(),
  contactEmail: z.string().email().optional().nullable(),
  contactPhone: z.string().optional().nullable(),
  jobTitle: z.string().optional().nullable(),
  website: z.string().optional().nullable(),
  industry: z.string().optional().nullable(),
  source: z.enum(["website", "referral", "partner", "event", "cold_call", "email", "social", "other"]).optional(),
});
export const updateOpportunitySchema = z.object({
  stage: z.enum(["prospect", "qualification", "proposal", "negotiation", "closed_won", "closed_lost"]).optional(),
  forecastCategory: z.enum(["pipeline", "best_case", "commit", "closed_won", "closed_lost"]).optional(),
  closeProbability: z.number().min(0).max(100).optional(),
  estimatedValue: z.string().optional(),
  probability: z.number().min(0).max(100).optional(),
  closeDate: z.coerce.date().optional(),
  lostReason: z.string().optional(),
  description: z.string().optional(),
  accountId: z.string().uuid().nullable().optional(),
});

export const insertRequestSchema = createInsertSchema(presalesRequestsTable).omit({ id: true, createdAt: true, updatedAt: true, completedAt: true });
export const insertProposalSchema = createInsertSchema(architectureProposalsTable).omit({ id: true, createdAt: true, updatedAt: true, approvedAt: true });
export const insertBomItemSchema = createInsertSchema(bomItemsTable).omit({ id: true, createdAt: true });
export const insertEngagementSchema = createInsertSchema(presalesEngagementsTable).omit({ id: true, createdAt: true, updatedAt: true });
export const insertPresalesBomItemSchema = createInsertSchema(presalesEngagementBomItemsTable).omit({ id: true, createdAt: true });
export const insertAssessmentSchema = createInsertSchema(presalesAssessmentsTable).omit({ id: true, createdAt: true, updatedAt: true });
export const insertSolutionDesignSchema = createInsertSchema(presalesSolutionDesignsTable).omit({ id: true, createdAt: true, updatedAt: true });
export const updateEngagementSchema = z.object({
  title: z.string().min(1).optional(),
  customerName: z.string().optional(),
  type: z.enum(["demo", "poc", "rfp", "workshop", "technical_review", "pilot"]).optional(),
  stage: z.enum(["discovery", "assessment", "proposal", "demo", "negotiation", "won", "lost"]).optional(),
  seId: z.string().uuid().optional().nullable(),
  pmId: z.string().uuid().optional().nullable(),
  opportunityId: z.string().uuid().optional().nullable(),
  estimatedValue: z.string().optional(),
  scheduledAt: z.coerce.date().optional().nullable(),
  rfpDeadline: z.coerce.date().optional().nullable(),
  demoNotes: z.string().optional(),
  outcome: z.string().optional(),
  competitorInfo: z.string().optional(),
});
export const updateRequestSchema = z.object({
  status: z.enum(["pending", "assigned", "in_progress", "under_review", "approved", "rejected", "completed"]).optional(),
  assignedToId: z.string().uuid().optional(),
  priority: z.enum(["low", "medium", "high", "critical"]).optional(),
  technicalRequirements: z.string().optional(),
  customerEnvironment: z.string().optional(),
});

export const insertVendorSchema = createInsertSchema(vendorsTable).omit({ id: true, createdAt: true, updatedAt: true });
export const insertVendorContactSchema = createInsertSchema(vendorContactsTable).omit({ id: true, createdAt: true });
export const insertVendorProductSchema = createInsertSchema(vendorProductsTable).omit({ id: true, createdAt: true, updatedAt: true });
export const insertDealRegistrationSchema = createInsertSchema(dealRegistrationsTable).omit({ id: true, createdAt: true, updatedAt: true, approvedAt: true });
export const insertVendorContractSchema = createInsertSchema(vendorContractsTable).omit({ id: true, createdAt: true, updatedAt: true });
export const updateVendorSchema = z.object({ name: z.string().min(1).optional(), website: z.string().url().optional(), description: z.string().optional(), tier: z.enum(["platinum", "gold", "silver", "bronze", "registered"]).optional(), partnerNumber: z.string().optional(), notes: z.string().optional(), isActive: z.boolean().optional() });
export const updateVendorContractSchema = z.object({ title: z.string().min(1).optional(), status: z.enum(["draft", "active", "expired", "terminated"]).optional(), startDate: z.coerce.date().optional(), endDate: z.coerce.date().optional(), value: z.string().optional(), currency: z.string().optional(), notes: z.string().optional() });

export const insertQuotationSchema = createInsertSchema(quotationsTable).omit({ id: true, createdAt: true, updatedAt: true, sentAt: true, acceptedAt: true, esigSignedAt: true });
export const insertLineItemSchema = createInsertSchema(quoteLineItemsTable).omit({ id: true });
export const insertApprovalSchema = createInsertSchema(quoteApprovalsTable).omit({ id: true, createdAt: true, decidedAt: true, approvedById: true });
export const insertDiscountRuleSchema = createInsertSchema(discountRulesTable).omit({ id: true, createdAt: true });
export const updateQuoteStatusSchema = z.object({ status: z.enum(["draft", "pending_approval", "approved", "rejected", "sent", "accepted", "expired"]), notes: z.string().optional() });

export type Lead = typeof leadsTable.$inferSelect;
export type Opportunity = typeof opportunitiesTable.$inferSelect;
export type LeadStageHistory = typeof leadStageHistoryTable.$inferSelect;
export type Territory = typeof territoriesTable.$inferSelect;
export type LeadAssignmentRule = typeof leadAssignmentRulesTable.$inferSelect;
export type LeadFieldHistory = typeof leadFieldHistoryTable.$inferSelect;
export type OpportunityContact = typeof opportunityContactsTable.$inferSelect;
export type DealTeamMember = typeof dealTeamTable.$inferSelect;
export type LeadScoreHistory = typeof leadScoreHistoryTable.$inferSelect;
export type PresalesRequest = typeof presalesRequestsTable.$inferSelect;
export type ArchitectureProposal = typeof architectureProposalsTable.$inferSelect;
export type PresalesEngagement = typeof presalesEngagementsTable.$inferSelect;
export type PresalesAssessment = typeof presalesAssessmentsTable.$inferSelect;
export type PresalesEngagementBomItem = typeof presalesEngagementBomItemsTable.$inferSelect;
export type PresalesSolutionDesign = typeof presalesSolutionDesignsTable.$inferSelect;
export type Vendor = typeof vendorsTable.$inferSelect;
export type VendorProduct = typeof vendorProductsTable.$inferSelect;
export type VendorContract = typeof vendorContractsTable.$inferSelect;
export type Quotation = typeof quotationsTable.$inferSelect;
export type QuoteLineItem = typeof quoteLineItemsTable.$inferSelect;
export type KafkaDlqEntry = typeof kafkaDlqTable.$inferSelect;
