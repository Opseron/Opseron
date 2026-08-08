import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

import {
  ticketsTable, ticketCommentsTable, ticketAttachmentsTable,
  ticketSlaPoliciesTable, ticketEscalationRulesTable,
  ticketEmailThreadsTable, ticketTemplatesTable,
  ticketPortalConfigsTable, ticketCannedResponsesTable,
  ticketCsatRatingsTable, ticketRevisionsTable, ticketEscalationsTable,
  ticketStatusEnum, ticketPriorityEnum, ticketTypeEnum,
} from "@workspace/db/schema";

export {
  ticketsTable, ticketCommentsTable, ticketAttachmentsTable,
  ticketSlaPoliciesTable, ticketEscalationRulesTable,
  ticketEmailThreadsTable, ticketTemplatesTable,
  ticketPortalConfigsTable, ticketCannedResponsesTable,
  ticketCsatRatingsTable, ticketRevisionsTable, ticketEscalationsTable,
  ticketStatusEnum, ticketPriorityEnum, ticketTypeEnum,
};

export const insertTicketSchema = createInsertSchema(ticketsTable).omit({ id: true, createdAt: true, updatedAt: true, resolvedAt: true, closedAt: true, escalatedAt: true, slaBreached: true, tenantId: true, reportedById: true });
export const insertCommentSchema = createInsertSchema(ticketCommentsTable).omit({ id: true, createdAt: true, updatedAt: true, tenantId: true });

export const updateTicketSchema = z.object({
  status: z.enum(["open", "in_progress", "pending_customer", "pending_vendor", "resolved", "closed"]).optional(),
  priority: z.enum(["low", "medium", "high", "critical"]).optional(),
  type: z.enum(["incident", "problem", "request", "question", "task"]).optional(),
  assignedToId: z.string().uuid().nullable().optional(),
  resolution: z.string().optional(),
  category: z.string().optional(),
  resolvedByArticleId: z.string().uuid().nullable().optional(),
  tags: z.array(z.string()).optional(),
  reason: z.string().max(1000).optional(),
});

export type { Ticket, TicketComment } from "@workspace/db/schema";

export const insertSlaPolicySchema = createInsertSchema(ticketSlaPoliciesTable).omit({ id: true, createdAt: true, updatedAt: true, tenantId: true });
export type { SlaPolicy } from "@workspace/db/schema";

export const insertEscalationRuleSchema = createInsertSchema(ticketEscalationRulesTable).omit({ id: true, createdAt: true, updatedAt: true, tenantId: true });
export type { EscalationRule } from "@workspace/db/schema";

export const insertEmailThreadSchema = createInsertSchema(ticketEmailThreadsTable).omit({ id: true, createdAt: true });
export type { EmailThread } from "@workspace/db/schema";

export const insertTicketTemplateSchema = createInsertSchema(ticketTemplatesTable).omit({ id: true, createdAt: true, updatedAt: true, tenantId: true });
export type { TicketTemplate } from "@workspace/db/schema";

export const insertPortalConfigSchema = createInsertSchema(ticketPortalConfigsTable).omit({ id: true, createdAt: true, updatedAt: true });
export const updatePortalConfigSchema = z.object({
  title: z.string().min(1).optional(),
  subtitle: z.string().optional(),
  logoUrl: z.string().url().nullable().optional(),
  primaryColor: z.string().regex(/^#[0-9a-fA-F]{3,8}$/).optional(),
  accentColor: z.string().regex(/^#[0-9a-fA-F]{3,8}$/).optional(),
  customFields: z.array(z.object({
    id: z.string(),
    label: z.string(),
    type: z.enum(["text", "select", "checkbox", "textarea"]),
    required: z.boolean(),
    options: z.array(z.string()).optional(),
  })).optional(),
});
export type { TicketPortalConfig } from "@workspace/db/schema";

export const insertCannedResponseSchema = createInsertSchema(ticketCannedResponsesTable).omit({ id: true, createdAt: true, updatedAt: true, tenantId: true });
export type { CannedResponse } from "@workspace/db/schema";
export type { TicketCsatRating, TicketRevision, TicketEscalation } from "@workspace/db/schema";
