import { Router } from "express";
import { z } from "zod";
import { eq, and, count, sql, or, isNull } from "drizzle-orm";
import { db } from "../../db.js";
import {
  marketingCampaignsTable,
  marketingEmailSendsTable,
  marketingEmailEventsTable,
  marketingAutomationSequencesTable,
  marketingAutomationRunsTable,
} from "../../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";
import { aggregateCampaignRevenue, fetchCampaignRevenueRows } from "./attributionQueries.js";

export const marketingRouter = Router();

// ── Email Template (GET/POST /campaigns/:id/email-template) ─────────────────

marketingRouter.get("/campaigns/:id/email-template", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const [campaign] = await db
    .select()
    .from(marketingCampaignsTable)
    .where(and(eq(marketingCampaignsTable.id, req.params.id as string), eq(marketingCampaignsTable.tenantId, tenantId)));
  if (!campaign) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

  const sends = await db
    .select()
    .from(marketingEmailSendsTable)
    .where(and(eq(marketingEmailSendsTable.campaignId, req.params.id as string), eq(marketingEmailSendsTable.tenantId, tenantId)));

  // Return the latest draft template or empty template
  const draft = sends.find(s => s.status === "draft") ?? sends[0];
  return res.json(draft ?? { subject: "", htmlBody: "", textBody: "" });
});

const emailTemplateSchema = z.object({
  subject: z.string().min(1),
  htmlBody: z.string().min(1),
  textBody: z.string().optional(),
});

marketingRouter.post("/campaigns/:id/email-template", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const [campaign] = await db
    .select()
    .from(marketingCampaignsTable)
    .where(and(eq(marketingCampaignsTable.id, req.params.id as string), eq(marketingCampaignsTable.tenantId, tenantId)));
  if (!campaign) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

  const parsed = emailTemplateSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const [send] = await db
    .insert(marketingEmailSendsTable)
    .values({
      tenantId,
      campaignId: req.params.id as string,
      subject: parsed.data.subject,
      htmlBody: parsed.data.htmlBody,
      textBody: parsed.data.textBody ?? null,
      status: "draft",
    })
    .returning();

  return res.status(201).json(send);
});

// ── Schedule (POST /campaigns/:id/schedule) ──────────────────────────────────

const scheduleSchema = z.object({
  sendId: z.string().uuid(),
  scheduledAt: z.string().datetime(),
  recipientListIds: z.array(z.string()).optional(),
});

marketingRouter.post("/campaigns/:id/schedule", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = scheduleSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const [send] = await db
    .select()
    .from(marketingEmailSendsTable)
    .where(
      and(
        eq(marketingEmailSendsTable.id, parsed.data.sendId),
        eq(marketingEmailSendsTable.campaignId, req.params.id as string),
        eq(marketingEmailSendsTable.tenantId, tenantId),
      ),
    );
  if (!send) return errorResponse(res, 404, "NOT_FOUND", "Email send not found");

  const [updated] = await db
    .update(marketingEmailSendsTable)
    .set({
      scheduledAt: new Date(parsed.data.scheduledAt),
      status: "scheduled",
      recipientListIds: parsed.data.recipientListIds ?? send.recipientListIds,
      updatedAt: new Date(),
    })
    .where(eq(marketingEmailSendsTable.id, parsed.data.sendId))
    .returning();

  // In production: enqueue BullMQ job here
  // await emailQueue.add("send-campaign", { sendId: updated.id, tenantId }, { delay: ... });

  return res.json({ ...updated, queued: true });
});

// ── Automation Sequences (GET/POST /automation) ───────────────────────────────

marketingRouter.get("/automation", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  try {
    const sequences = await db
      .select()
      .from(marketingAutomationSequencesTable)
      .where(eq(marketingAutomationSequencesTable.tenantId, tenantId));

    return res.json(sequences);
  } catch (e) {
    console.error("[marketing-service] GET /automation error:", e);
    return errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

marketingRouter.get("/automation/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const [sequence] = await db
    .select()
    .from(marketingAutomationSequencesTable)
    .where(
      and(
        eq(marketingAutomationSequencesTable.id, req.params.id as string),
        eq(marketingAutomationSequencesTable.tenantId, tenantId),
      ),
    );

  if (!sequence) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  return res.json(sequence);
});

marketingRouter.delete("/automation/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const [deleted] = await db
    .delete(marketingAutomationSequencesTable)
    .where(
      and(
        eq(marketingAutomationSequencesTable.id, req.params.id as string),
        eq(marketingAutomationSequencesTable.tenantId, tenantId),
      ),
    )
    .returning();

  if (!deleted) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  return res.json({ success: true });
});

const automationSequenceSchema = z.object({
  name: z.string().min(1),
  triggerType: z.enum([
    "lead_created", "form_submitted", "tag_added", "score_threshold", "manual",
    "lead_score_threshold", "campaign_engaged", "deal_stage_changed", "quote_viewed",
    "contact_field_change", "date_based",
  ]),
  triggerConfig: z.record(z.unknown()).optional(),
  steps: z.array(z.object({
    type: z.enum([
      "send_email", "wait", "add_tag", "update_field", "notify_owner",
      "add_to_campaign", "add_to_segment", "remove_from_segment", "update_lead_score",
      "assign_to_owner", "create_task", "send_notification", "condition", "branch",
    ]),
    config: z.record(z.unknown()),
    delayMinutes: z.number().int().min(0).optional(),
    name: z.string().optional(),
  })).optional(),
  // React Flow graph definition
  nodes: z.array(z.record(z.unknown())).optional(),
  edges: z.array(z.record(z.unknown())).optional(),
  isActive: z.boolean().optional(),
});

marketingRouter.post("/automation", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = automationSequenceSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const [sequence] = await db
    .insert(marketingAutomationSequencesTable)
    .values({
      tenantId,
      name: parsed.data.name,
      triggerType: parsed.data.triggerType,
      triggerConfig: parsed.data.triggerConfig ?? {},
      steps: parsed.data.steps ?? [],
      nodes: parsed.data.nodes ?? [],
      edges: parsed.data.edges ?? [],
      isActive: parsed.data.isActive ?? false,
    })
    .returning();

  return res.status(201).json(sequence);
});

marketingRouter.patch("/automation/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const patchSchema = automationSequenceSchema.partial();
  const parsed = patchSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const updateData: Record<string, unknown> = { ...parsed.data, updatedAt: new Date() };
  // Ensure nodes/edges are always stored if provided
  if (parsed.data.nodes !== undefined) updateData.nodes = parsed.data.nodes;
  if (parsed.data.edges !== undefined) updateData.edges = parsed.data.edges;

  const [updated] = await db
    .update(marketingAutomationSequencesTable)
    .set(updateData)
    .where(
      and(
        eq(marketingAutomationSequencesTable.id, req.params.id as string),
        eq(marketingAutomationSequencesTable.tenantId, tenantId),
      ),
    )
    .returning();

  if (!updated) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  return res.json(updated);
});

// POST /automation/:id/trigger — manually trigger a sequence for a contact
const triggerRunSchema = z.object({ contactId: z.string().uuid() });

marketingRouter.post("/automation/:id/trigger", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = triggerRunSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const [sequence] = await db
    .select()
    .from(marketingAutomationSequencesTable)
    .where(
      and(
        eq(marketingAutomationSequencesTable.id, req.params.id as string),
        eq(marketingAutomationSequencesTable.tenantId, tenantId),
      ),
    );
  if (!sequence) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

  const [run] = await db
    .insert(marketingAutomationRunsTable)
    .values({
      tenantId,
      sequenceId: req.params.id as string,
      contactId: parsed.data.contactId,
      status: "running",
    })
    .returning();

  return res.status(201).json(run);
});

// ── Campaign Analytics (GET /campaigns/:id/analytics) ────────────────────────

marketingRouter.get("/campaigns/:id/analytics", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const campaignId = req.params.id as string;

  const branchId = req.headers["x-branch-id"];
  const branchIdStr = !branchId || Array.isArray(branchId) ? null : branchId;
  const conditions = [eq(marketingCampaignsTable.id, campaignId), eq(marketingCampaignsTable.tenantId, tenantId)] as Parameters<typeof and>;
  if (branchIdStr) conditions.push(or(eq(marketingCampaignsTable.branchId, branchIdStr), isNull(marketingCampaignsTable.branchId)));

  const [campaign] = await db
    .select()
    .from(marketingCampaignsTable)
    .where(and(...conditions));
  if (!campaign) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

  // Aggregate event counts by type
  const eventCounts = await db
    .select({
      eventType: marketingEmailEventsTable.eventType,
      total: count(),
    })
    .from(marketingEmailEventsTable)
    .where(
      and(
        eq(marketingEmailEventsTable.campaignId, campaignId),
        eq(marketingEmailEventsTable.tenantId, tenantId),
      ),
    )
    .groupBy(marketingEmailEventsTable.eventType);

  const metrics: Record<string, number> = {
    delivered: 0,
    opened: 0,
    clicked: 0,
    bounced: 0,
    unsubscribed: 0,
  };
  for (const row of eventCounts) {
    metrics[row.eventType] = Number(row.total);
  }

  // Total sends for this campaign
  const [sendStats] = await db
    .select({ totalRecipients: sql<number>`COALESCE(SUM(total_recipients), 0)` })
    .from(marketingEmailSendsTable)
    .where(
      and(
        eq(marketingEmailSendsTable.campaignId, campaignId),
        eq(marketingEmailSendsTable.tenantId, tenantId),
        eq(marketingEmailSendsTable.status, "sent"),
      ),
    );

  const totalSent = Number(sendStats?.totalRecipients ?? 0);
  const openRate = totalSent > 0 ? ((metrics.opened / totalSent) * 100).toFixed(1) : "0.0";
  const clickRate = totalSent > 0 ? ((metrics.clicked / totalSent) * 100).toFixed(1) : "0.0";
  const unsubRate = totalSent > 0 ? ((metrics.unsubscribed / totalSent) * 100).toFixed(1) : "0.0";

  // Real revenue attribution: closed-won opportunities linked via campaign members
  const summary = aggregateCampaignRevenue(
    await fetchCampaignRevenueRows(db, tenantId, { campaignIds: [campaignId], branchId: branchIdStr }),
  ).get(campaignId);

  return res.json({
    campaignId,
    campaignName: campaign.name,
    totalSent,
    delivered: metrics.delivered,
    opened: metrics.opened,
    clicked: metrics.clicked,
    bounced: metrics.bounced,
    unsubscribed: metrics.unsubscribed,
    openRate: `${openRate}%`,
    clickRate: `${clickRate}%`,
    unsubscribeRate: `${unsubRate}%`,
    attributedRevenue: summary?.attributedRevenue ?? 0,
  });
});
