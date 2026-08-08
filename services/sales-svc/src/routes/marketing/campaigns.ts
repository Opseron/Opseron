import { Router } from "express";
import { z } from "zod";
import { eq, and, isNull, inArray, count, or, sql } from "drizzle-orm";
import { db, pool } from "../../db.js";
import { marketingCampaignsTable, marketingCampaignMembersTable, marketingEmailEventsTable, marketingCampaignAbTestsTable, marketingCampaignSendQueueTable } from "../../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";
import { emitAuditEvent, computeAuditChanges } from "@Opseron/shared/createService.js";
import { RecycleBinService } from "@Opseron/shared/lifecycle/RecycleBinService.js";
import { hasModuleAccess } from "@Opseron/shared/middleware/requirePermission.js";
import { txClient } from "../../utils/txClient.js";
import { fetchCampaignRevenueRows, aggregateCampaignRevenue, computeRoiMetrics, fetchCampaignAudienceStats } from "./attributionQueries.js";
import { publishCampaignStatusChanged, publishCampaignLaunched } from "../../kafka/producer.js";
import { randomUUID } from "node:crypto";

const recycleBin = new RecycleBinService(pool);

/**
 * Campaign hierarchy (3.1.7 "Campaign hierarchy"): a campaign's parent can't be
 * itself or one of its descendants. Walking the parent chain (`parent_id` edges)
 * from the requested parent up to a bounded depth detects any cycle that would
 * make the target campaign its own ancestor. Depth is capped defensively.
 */
const MAX_CAMPAIGN_HIERARCHY_DEPTH = 10;

/** Budget accepts a numeric string or a number; must be non-negative. */
const budgetInput = z
  .union([z.string().regex(/^\d+(\.\d{1,2})?$/), z.number().nonnegative()])
  .transform((v) => String(v));

/**
 * Walk the parent chain of `parentId`; when `selfId` surfaces we would be
 * creating a cycle. Returns an error message, or null when the chain is valid.
 */
async function assertNoCampaignCycle(selfId: string, parentId: string, tenantId: string): Promise<string | null> {
  let nodeId: string | null = parentId;
  let depth = 0;
  while (nodeId && depth < MAX_CAMPAIGN_HIERARCHY_DEPTH) {
    if (nodeId === selfId) {
      return "parentCampaignId would create a campaign cycle";
    }
    const [parent] = await db
      .select({ id: marketingCampaignsTable.id, parentCampaignId: marketingCampaignsTable.parentCampaignId })
      .from(marketingCampaignsTable)
      .where(and(eq(marketingCampaignsTable.id, nodeId), eq(marketingCampaignsTable.tenantId, tenantId)));
    if (!parent) return `Parent campaign not found: ${nodeId}`;
    nodeId = parent.parentCampaignId;
    depth += 1;
  }
  return null;
}

const updateCampaignSchema = z.object({
  name: z.string().min(1).optional(),
  type: z.enum(["email", "event", "social", "paid"]).optional(),
  startDate: z.string().datetime().optional().nullable(),
  endDate: z.string().datetime().optional().nullable(),
  budget: budgetInput.optional().nullable(),
  status: z.enum(["draft", "active", "paused", "completed", "cancelled"]).optional(),
  parentCampaignId: z.string().uuid().optional().nullable(),
});

export const campaignsRouter = Router();
const APPROVALS_SERVICE_URL = process.env["APPROVALS_SERVICE_URL"] ?? "http://localhost:3035";

const createCampaignSchema = z.object({
  name: z.string().min(1),
  type: z.enum(["email", "event", "social", "paid"]),
  startDate: z.string().datetime().optional(),
  endDate: z.string().datetime().optional(),
  budget: budgetInput.optional(),
  status: z.enum(["draft", "active", "paused", "completed", "cancelled"]).optional(),
  parentCampaignId: z.string().uuid().optional(),
});

const addMemberSchema = z.object({
  memberId: z.string().uuid(),
  memberType: z.enum(["contact", "lead", "opportunity"]),
});

// GET /campaigns
campaignsRouter.get("/", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  try {
    const branchId = req.headers["x-branch-id"];
    const branchIdStr = !branchId || Array.isArray(branchId) ? null : branchId;
    const conditions = [eq(marketingCampaignsTable.tenantId, tenantId)] as Parameters<typeof and>;
    if (branchIdStr) conditions.push(or(eq(marketingCampaignsTable.branchId, branchIdStr), isNull(marketingCampaignsTable.branchId)));

    const campaigns = await db
      .select()
      .from(marketingCampaignsTable)
      .where(and(...conditions));

    return res.json(campaigns);
  } catch (err) {
    console.error("[marketing-service] GET /campaigns error:", err);
    return errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// POST /campaigns
campaignsRouter.post("/", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = createCampaignSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  if (parsed.data.parentCampaignId) {
    const parentExists = await db
      .select({ id: marketingCampaignsTable.id })
      .from(marketingCampaignsTable)
      .where(and(eq(marketingCampaignsTable.id, parsed.data.parentCampaignId), eq(marketingCampaignsTable.tenantId, tenantId)))
      .limit(1);
    if (parentExists.length === 0) return errorResponse(res, 404, "NOT_FOUND", "Parent campaign not found");
    // The new campaign cannot exist yet, so a cycle is impossible, but running
    // the same chain guard keeps the hierarchy contract consistent (3.1.7).
    const cycleError = await assertNoCampaignCycle("00000000-0000-0000-0000-000000000000", parsed.data.parentCampaignId, tenantId);
    if (cycleError === "parentCampaignId would create a campaign cycle") {
      return errorResponse(res, 409, "CONFLICT", cycleError);
    }
    if (cycleError) return errorResponse(res, 404, "NOT_FOUND", cycleError);
  }

  const branchId = req.headers["x-branch-id"];
  const branchIdStr = !branchId || Array.isArray(branchId) ? null : branchId;

  const [campaign] = await db
    .insert(marketingCampaignsTable)
    .values({
      ...parsed.data,
      tenantId,
      branchId: branchIdStr,
      startDate: parsed.data.startDate ? new Date(parsed.data.startDate) : undefined,
      endDate: parsed.data.endDate ? new Date(parsed.data.endDate) : undefined,
    })
    .returning();

  return res.status(201).json(campaign);
});

// GET /campaigns/calendar
campaignsRouter.get("/calendar", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  try {
    const campaigns = await db
      .select({
        id: marketingCampaignsTable.id,
        name: marketingCampaignsTable.name,
        type: marketingCampaignsTable.type,
        status: marketingCampaignsTable.status,
        startDate: marketingCampaignsTable.startDate,
        endDate: marketingCampaignsTable.endDate,
        budget: marketingCampaignsTable.budget,
        spent: marketingCampaignsTable.spent,
      })
      .from(marketingCampaignsTable)
      .where(eq(marketingCampaignsTable.tenantId, tenantId));

    return res.json(campaigns);
  } catch (err) {
    console.error("[marketing-service] GET /campaigns/calendar error:", err);
    return errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// GET /campaigns/comparison?ids=a,b,c
campaignsRouter.get("/comparison", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const idsParam = req.query["ids"] as string | undefined;
  if (!idsParam) return errorResponse(res, 400, "VALIDATION_ERROR", "Missing required query param: ids");

  const ids = idsParam.split(",").map((id) => id.trim()).filter(Boolean);
  if (ids.length === 0) return errorResponse(res, 400, "BAD_REQUEST", "ids must contain at least one campaign id");

  try {
    const campaigns = await db
      .select()
      .from(marketingCampaignsTable)
      .where(
        and(
          eq(marketingCampaignsTable.tenantId, tenantId),
          inArray(marketingCampaignsTable.id, ids),
        ),
      );

    if (campaigns.length === 0) return res.json([]);

    // Aggregate email event counts per campaign
    const eventRows = await db
      .select({
        campaignId: marketingEmailEventsTable.campaignId,
        eventType: marketingEmailEventsTable.eventType,
        total: count(),
      })
      .from(marketingEmailEventsTable)
      .where(
        and(
          eq(marketingEmailEventsTable.tenantId, tenantId),
          inArray(marketingEmailEventsTable.campaignId, ids),
        ),
      )
      .groupBy(marketingEmailEventsTable.campaignId, marketingEmailEventsTable.eventType);

    // Build a metrics map keyed by campaignId
    const metricsMap: Record<string, Record<string, number>> = {};
    for (const row of eventRows) {
      if (!metricsMap[row.campaignId]) {
        metricsMap[row.campaignId] = { delivered: 0, opened: 0, clicked: 0, bounced: 0, unsubscribed: 0 };
      }
      metricsMap[row.campaignId]![row.eventType] = Number(row.total);
    }

    const result = campaigns.map((c) => {
      const metrics = metricsMap[c.id] ?? { delivered: 0, opened: 0, clicked: 0, bounced: 0, unsubscribed: 0 };
      const delivered = metrics["delivered"] ?? 0;
      const opened = metrics["opened"] ?? 0;
      const clicked = metrics["clicked"] ?? 0;
      const budget = c.budget !== null ? parseFloat(c.budget) : 0;
      const spent = c.spent !== null ? parseFloat(c.spent) : 0;
      return {
        id: c.id,
        name: c.name,
        type: c.type,
        status: c.status,
        startDate: c.startDate,
        endDate: c.endDate,
        budget,
        spent,
        metrics: {
          delivered,
          opened,
          clicked,
          bounced: metrics["bounced"] ?? 0,
          unsubscribed: metrics["unsubscribed"] ?? 0,
          openRate: delivered > 0 ? parseFloat(((opened / delivered) * 100).toFixed(2)) : 0,
          clickRate: delivered > 0 ? parseFloat(((clicked / delivered) * 100).toFixed(2)) : 0,
        },
      };
    });

    return res.json(result);
  } catch (err) {
    console.error("[marketing-service] GET /campaigns/comparison error:", err);
    return errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// GET /campaigns/roi — real ROI summary per campaign (must be before /:id)
// Attributed revenue = SUM(estimated_value) of closed-won opportunities linked
// to the campaign via members (lead → converted opportunity, or opportunity
// member). ROI = (attributedRevenue − spent)/spent; ROAS = attributedRevenue/spent.
campaignsRouter.get("/roi", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  try {
    const branchId = req.headers["x-branch-id"];
    const branchIdStr = !branchId || Array.isArray(branchId) ? null : branchId;
    const conditions = [eq(marketingCampaignsTable.tenantId, tenantId)] as Parameters<typeof and>;
    if (branchIdStr) conditions.push(or(eq(marketingCampaignsTable.branchId, branchIdStr), isNull(marketingCampaignsTable.branchId)));

    const campaigns = await db.select().from(marketingCampaignsTable).where(and(...conditions));
    const revenueMap = aggregateCampaignRevenue(
      await fetchCampaignRevenueRows(db, tenantId, { branchId: branchIdStr, includePipeline: true }),
    );
    const roi = campaigns.map(c => {
      const summary = revenueMap.get(c.id);
      const attributedRevenue = summary?.attributedRevenue ?? 0;
      const attributedPipeline = summary?.attributedPipeline ?? 0;
      const spent = Number(c.spent ?? 0);
      const { roi, roas } = computeRoiMetrics(attributedRevenue, spent);
      return {
        id: c.id, name: c.name, type: c.type, status: c.status,
        budget: Number(c.budget ?? 0), spent,
        attributedRevenue, attributedPipeline,
        roi, roas,
      };
    });
    return res.json(roi);
  } catch (err) {
    console.error("[marketing-service] GET /campaigns/roi error:", err);
    return errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// GET /campaigns/membership-summary — per-campaign membership rollup for the
// CRM ContactCampaignHistoryWidget (must be before /:id). One row per campaign
// with members; unsubscribed = true when EVERY member of the campaign has
// unsubscribed.
campaignsRouter.get("/membership-summary", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  if (req.headers["x-user-role"] !== "admin" && hasModuleAccess(req.headers["x-module-roles"] as string | undefined, "marketing") === false) {
    return res.json([]);
  }
  try {
    const branchId = req.headers["x-branch-id"];
    const branchIdStr = !branchId || Array.isArray(branchId) ? null : branchId;
    const branchFilter = branchIdStr
      ? sql`AND (c.branch_id = ${branchIdStr} OR c.branch_id IS NULL)`
      : sql``;

    const result = await db.execute(sql`
      SELECT c.id AS id,
             c.name AS name,
             c.status AS status,
             MIN(m.enrolled_at) AS enrolled_at,
             bool_and(m.unsubscribed_at IS NOT NULL) AS unsubscribed
      FROM marketing_campaign_members m
      JOIN marketing_campaigns c ON c.id = m.campaign_id
      WHERE m.tenant_id = ${tenantId}
        ${branchFilter}
      GROUP BY c.id, c.name, c.status
      ORDER BY MIN(m.enrolled_at) DESC
    `);

    const rows = result.rows as Array<{
      id: string;
      name: string;
      status: string;
      enrolled_at: Date | null;
      unsubscribed: boolean;
    }>;
    return res.json(rows.map(r => ({
      id: r.id,
      name: r.name,
      status: r.status,
      enrolledAt: r.enrolled_at ? r.enrolled_at.toISOString() : null,
      unsubscribed: r.unsubscribed,
    })));
  } catch (err) {
    console.error("[marketing-service] GET /campaigns/membership-summary error:", err);
    return errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// GET /campaigns/activity — recent campaign activity feed (must be before /:id)
campaignsRouter.get("/activity", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const limit = Math.min(parseInt(String(req.query["limit"] ?? "10"), 10), 50);
  try {
    const campaigns = await db.select().from(marketingCampaignsTable)
      .where(eq(marketingCampaignsTable.tenantId, tenantId));
    const events = await db.select().from(marketingEmailEventsTable)
      .where(eq(marketingEmailEventsTable.tenantId, tenantId))
      .limit(limit);
    const activity = events.map(e => ({
      id: e.id, campaignId: e.campaignId, eventType: e.eventType,
      occurredAt: e.occurredAt,
      campaignName: campaigns.find(c => c.id === e.campaignId)?.name ?? "Unknown",
    }));
    return res.json(activity);
  } catch (err) {
    console.error("[marketing-service] GET /campaigns/activity error:", err);
    return errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// GET /campaigns/:id — full campaign detail + leadership performance rollup
campaignsRouter.get("/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  try {
    const branchId = req.headers["x-branch-id"];
    const branchIdStr = !branchId || Array.isArray(branchId) ? null : branchId;
    const conditions = [
      eq(marketingCampaignsTable.id, req.params.id as string),
      eq(marketingCampaignsTable.tenantId, tenantId),
    ] as Parameters<typeof and>;
    if (branchIdStr) conditions.push(or(eq(marketingCampaignsTable.branchId, branchIdStr), isNull(marketingCampaignsTable.branchId)));

    const [campaign] = await db
      .select()
      .from(marketingCampaignsTable)
      .where(and(...conditions));

    if (!campaign) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

    // Performance: revenue from CLOSED-WON opportunities attributed to the
    // campaign (lead-conversion / direct membership), + ROI/ROAS vs. spend.
    const [audience, summary] = await Promise.all([
      fetchCampaignAudienceStats(db, tenantId, { campaignIds: [campaign.id], branchId: branchIdStr }),
      aggregateCampaignRevenue(
        await fetchCampaignRevenueRows(db, tenantId, { campaignIds: [campaign.id], branchId: branchIdStr, includePipeline: true }),
      ).get(campaign.id),
    ]);
    const stats = audience.get(campaign.id);
    const attributedRevenue = summary?.attributedRevenue ?? 0;
    const attributedPipeline = summary?.attributedPipeline ?? 0;
    const spent = Number(campaign.spent ?? 0);
    const { roi, roas } = computeRoiMetrics(attributedRevenue, spent);

    return res.json({
      ...campaign,
      memberCount: stats?.memberCount ?? 0,
      leadCount: stats?.leadCount ?? 0,
      performance: {
        budget: Number(campaign.budget ?? 0),
        spent,
        attributedRevenue,
        attributedPipeline,
        wonDeals: summary?.wonDeals ?? 0,
        openDeals: summary?.openDeals ?? 0,
        roi,
        roas,
      },
    });
  } catch (err) {
    console.error("[marketing-service] GET /campaigns/:id error:", err);
    return errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// PATCH /campaigns/:id
campaignsRouter.patch("/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = updateCampaignSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  try {
    const [before] = await db
      .select()
      .from(marketingCampaignsTable)
      .where(
        and(
          eq(marketingCampaignsTable.id, req.params.id as string),
          eq(marketingCampaignsTable.tenantId, tenantId),
        ),
      );

    const updates: Record<string, unknown> = { updatedAt: new Date() };
    if (parsed.data.name !== undefined) updates.name = parsed.data.name;
    if (parsed.data.type !== undefined) updates.type = parsed.data.type;
    if (parsed.data.status !== undefined) updates.status = parsed.data.status;
    if (parsed.data.budget !== undefined) updates.budget = parsed.data.budget;
    if (parsed.data.startDate !== undefined)
      updates.startDate = parsed.data.startDate ? new Date(parsed.data.startDate) : null;
    if (parsed.data.endDate !== undefined)
      updates.endDate = parsed.data.endDate ? new Date(parsed.data.endDate) : null;

    if (parsed.data.parentCampaignId !== undefined) {
      const campaignId = req.params.id as string;
      if (parsed.data.parentCampaignId === campaignId) {
        return errorResponse(res, 409, "CONFLICT", "A campaign cannot be its own parent");
      }
      if (parsed.data.parentCampaignId !== null) {
        // Walk up the parent chain — a cycle (new parent reaching this
        // campaign, or deeper) is rejected with 409. Depth-bounded guard.
        const cycleError = await assertNoCampaignCycle(campaignId, parsed.data.parentCampaignId, tenantId);
        if (cycleError) {
          if (cycleError.startsWith("Parent campaign not found")) {
            return errorResponse(res, 404, "NOT_FOUND", cycleError);
          }
          return errorResponse(res, 409, "CONFLICT", cycleError);
        }
      }
      updates.parentCampaignId = parsed.data.parentCampaignId;
    }

    const [updated] = await db
      .update(marketingCampaignsTable)
      .set(updates)
      .where(
        and(
          eq(marketingCampaignsTable.id, req.params.id as string),
          eq(marketingCampaignsTable.tenantId, tenantId),
        ),
      )
      .returning();

    if (!updated) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
    void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "UPDATE", "marketing_campaign", updated.id, "marketing-service", "success", { name: updated.name, status: updated.status }, before ? computeAuditChanges(before as unknown as Record<string, unknown>, updated as unknown as Record<string, unknown>) : undefined);
    // Lifecycle event on status transitions (campaign.status_changed)
    if (parsed.data.status !== undefined && before?.status !== updated.status) {
      void publishCampaignStatusChanged({
        eventId: randomUUID(),
        eventType: "campaign.status_changed",
        campaignId: updated.id,
        tenantId,
        campaignName: updated.name,
        fromStatus: before?.status ?? null,
        toStatus: updated.status,
        changedBy: req.headers["x-user-id"] as string ?? null,
        changedAt: new Date().toISOString(),
      });
    }
    return res.json(updated);
  } catch (err) {
    console.error("[marketing-service] PATCH /campaigns/:id error:", err);
    return errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// DELETE /campaigns/:id
campaignsRouter.delete("/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  try {
    const deleted = await db.transaction(async (tx) => {
      const [campaign] = await tx
        .select()
        .from(marketingCampaignsTable)
        .where(
          and(
            eq(marketingCampaignsTable.id, req.params.id as string),
            eq(marketingCampaignsTable.tenantId, tenantId),
          ),
        )
        .limit(1);

      if (!campaign) return [] as typeof marketingCampaignsTable.$inferSelect[];

      try {
        await recycleBin.softDelete({
          entityType: "marketing_campaign",
          entityId: campaign.id,
          originalTable: "marketing_campaigns",
          originalData: campaign as unknown as Record<string, unknown>,
          tenantId,
          userId: req.headers["x-user-id"] as string ?? "system",
        }, txClient(tx));
      } catch (err) {
        console.warn("[marketing-service] Failed to snapshot campaign for recycle bin:", err);
      }

      return tx
        .delete(marketingCampaignsTable)
        .where(
          and(
            eq(marketingCampaignsTable.id, req.params.id as string),
            eq(marketingCampaignsTable.tenantId, tenantId),
          ),
        )
        .returning();
    });

    if (!deleted[0]) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
    void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "DELETE", "marketing_campaign", deleted[0].id, "marketing-service", "success", { name: deleted[0].name });
    return res.status(204).send();
  } catch (err) {
    console.error("[marketing-service] DELETE /campaigns/:id error:", err);
    return errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// POST /campaigns/:id/launch — validates audience + template, builds send queue
campaignsRouter.post("/:id/launch", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  try {
    // 1. Validate campaign exists and belongs to tenant
    const [campaign] = await db
      .select()
      .from(marketingCampaignsTable)
      .where(
        and(
          eq(marketingCampaignsTable.id, req.params.id as string),
          eq(marketingCampaignsTable.tenantId, tenantId),
        ),
      );

    if (!campaign) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

    // Requirement 6 AC11: approval gate for campaign activation.
    const roleHeader = req.headers["x-user-role"];
    const userRole = Array.isArray(roleHeader) ? roleHeader[0] : roleHeader;
    const privilegedRole = userRole === "marketing_manager" || userRole === "admin";
    const approvalStatus = campaign.approvalStatus ?? "draft";
    if (!privilegedRole && approvalStatus !== "approved") {
      return errorResponse(res, 403, "FORBIDDEN", "marketing.approval.notApproved");
    }

    // 2. Only draft campaigns can be launched
    if (campaign.status !== "draft") {
      return errorResponse(res, 400, "INVALID_STATUS", `Campaign is already in '${campaign.status}' status. Only draft campaigns can be launched.`);
    }

    // 3. Validate campaign has an email template
    if (!campaign.templateId) {
      return errorResponse(res, 400, "MISSING_TEMPLATE", "Campaign must have an email template assigned before launching.");
    }

    // 4. Validate campaign has an audience (at least one active member)
    const members = await db
      .select()
      .from(marketingCampaignMembersTable)
      .where(
        and(
          eq(marketingCampaignMembersTable.campaignId, req.params.id as string),
          eq(marketingCampaignMembersTable.tenantId, tenantId),
          isNull(marketingCampaignMembersTable.unsubscribedAt),
        ),
      );

    if (members.length === 0) {
      return errorResponse(res, 400, "EMPTY_AUDIENCE", "Campaign must have at least one recipient before launching.");
    }

    // 5. Build send queue — one entry per recipient
    const scheduledAt = new Date();
    const queueEntries = members.map((member) => ({
      tenantId,
      campaignId: req.params.id as string,
      recipientId: member.memberId,
      recipientType: member.memberType,
      templateId: campaign.templateId!,
      status: "pending" as const,
      scheduledAt,
    }));

    await db.insert(marketingCampaignSendQueueTable).values(queueEntries);

    // 6. Update campaign status to 'scheduled'
    const [updated] = await db
      .update(marketingCampaignsTable)
      .set({ status: "active", updatedAt: new Date() })
      .where(
        and(
          eq(marketingCampaignsTable.id, req.params.id as string),
          eq(marketingCampaignsTable.tenantId, tenantId),
        ),
      )
      .returning();

    // Audit + lifecycle event for the launch (status → active)
    void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "LAUNCH", "marketing_campaign", updated!.id, "marketing-service", "success", { name: updated!.name, status: updated!.status, recipientsQueued: queueEntries.length });
    void publishCampaignLaunched({
      eventId: randomUUID(),
      eventType: "campaign.launched",
      campaignId: updated!.id,
      tenantId,
      campaignName: updated!.name,
      recipientsQueued: queueEntries.length,
      launchedBy: req.headers["x-user-id"] as string ?? null,
      launchedAt: new Date().toISOString(),
    });

    return res.status(200).json({
      campaignId: updated!.id,
      status: updated!.status,
      totalRecipientsQueued: queueEntries.length,
      scheduledAt,
    });
  } catch (err) {
    console.error("[marketing-service] POST /campaigns/:id/launch error:", err);
    return errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// POST /campaigns/:id/duplicate
campaignsRouter.post("/:id/duplicate", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  try {
    const [original] = await db
      .select()
      .from(marketingCampaignsTable)
      .where(
        and(
          eq(marketingCampaignsTable.id, req.params.id as string),
          eq(marketingCampaignsTable.tenantId, tenantId),
        ),
      );

    if (!original) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

    const [duplicate] = await db
      .insert(marketingCampaignsTable)
      .values({
        tenantId: original.tenantId,
        name: `Copy of ${original.name}`,
        type: original.type,
        startDate: original.startDate,
        endDate: original.endDate,
        budget: original.budget,
        status: "draft",
        branchId: original.branchId,
        parentCampaignId: original.parentCampaignId,
      })
      .returning();

    return res.status(201).json(duplicate);
  } catch (err) {
    console.error("[marketing-service] POST /campaigns/:id/duplicate error:", err);
    return errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// GET /campaigns/:id/budget
campaignsRouter.get("/:id/budget", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  try {
    const [campaign] = await db
      .select()
      .from(marketingCampaignsTable)
      .where(
        and(
          eq(marketingCampaignsTable.id, req.params.id as string),
          eq(marketingCampaignsTable.tenantId, tenantId),
        ),
      );

    if (!campaign) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

    const budget = campaign.budget !== null ? parseFloat(campaign.budget) : 0;
    const spent = campaign.spent !== null ? parseFloat(campaign.spent) : 0;
    const remaining = budget - spent;
    const pct = budget > 0 ? (spent / budget) * 100 : 0;

    return res.json({ budget, spent, remaining, pct });
  } catch (err) {
    console.error("[marketing-service] GET /campaigns/:id/budget error:", err);
    return errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

const updateBudgetSchema = z.object({
  budget: z.number().nonnegative(),
});

// PATCH /campaigns/:id/budget
campaignsRouter.patch("/:id/budget", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = updateBudgetSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  try {
    const [updated] = await db
      .update(marketingCampaignsTable)
      .set({ budget: String(parsed.data.budget), updatedAt: new Date() })
      .where(
        and(
          eq(marketingCampaignsTable.id, req.params.id as string),
          eq(marketingCampaignsTable.tenantId, tenantId),
        ),
      )
      .returning();

    if (!updated) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

    const budget = updated.budget !== null ? parseFloat(updated.budget) : 0;
    const spent = updated.spent !== null ? parseFloat(updated.spent) : 0;
    const remaining = budget - spent;
    const pct = budget > 0 ? (spent / budget) * 100 : 0;

    return res.json({ budget, spent, remaining, pct });
  } catch (err) {
    console.error("[marketing-service] PATCH /campaigns/:id/budget error:", err);
    return errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// GET /campaigns/:id/members
campaignsRouter.get("/:id/members", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const members = await db
    .select()
    .from(marketingCampaignMembersTable)
    .where(
      and(
        eq(marketingCampaignMembersTable.campaignId, req.params.id as string),
        eq(marketingCampaignMembersTable.tenantId, tenantId),
        isNull(marketingCampaignMembersTable.unsubscribedAt),
      ),
    );

  return res.json(members);
});

// POST /campaigns/:id/members
campaignsRouter.post("/:id/members", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = addMemberSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  // Verify campaign belongs to tenant
  const [campaign] = await db
    .select()
    .from(marketingCampaignsTable)
    .where(
      and(
        eq(marketingCampaignsTable.id, req.params.id as string),
        eq(marketingCampaignsTable.tenantId, tenantId),
      ),
    );
  if (!campaign) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

  const [member] = await db
    .insert(marketingCampaignMembersTable)
    .values({ ...parsed.data, campaignId: req.params.id as string, tenantId })
    .returning();

  return res.status(201).json(member);
});

// POST /campaigns/:id/submit-for-approval
campaignsRouter.post("/:id/submit-for-approval", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  try {
    const [campaign] = await db
      .select()
      .from(marketingCampaignsTable)
      .where(
        and(
          eq(marketingCampaignsTable.id, req.params.id as string),
          eq(marketingCampaignsTable.tenantId, tenantId),
        ),
      );

    if (!campaign) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

    const currentStatus = campaign.approvalStatus ?? "draft";
    if (currentStatus !== "draft") {
      return errorResponse(res, 400, "INVALID_STATUS_TRANSITION", `Cannot submit for approval: campaign is in '${currentStatus}' status, expected 'draft'`);
    }

    const [updated] = await db
      .update(marketingCampaignsTable)
      .set({ approvalStatus: "review", updatedAt: new Date() })
      .where(
        and(
          eq(marketingCampaignsTable.id, req.params.id as string),
          eq(marketingCampaignsTable.tenantId, tenantId),
        ),
      )
      .returning();

    // Requirement 6 AC11: create approvals inbox task.
    fetch(`${APPROVALS_SERVICE_URL}/api/approvals/tasks`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-tenant-id": tenantId,
      },
      body: JSON.stringify({
        resource: "marketing_campaign",
        resource_id: req.params.id as string,
        required_role: "marketing_manager",
      }),
    }).catch(() => {
      // Non-blocking to avoid breaking UX when approvals service is temporarily unavailable.
    });

    return res.json(updated);
  } catch (err) {
    console.error("[marketing-service] POST /campaigns/:id/submit-for-approval error:", err);
    return errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// POST /campaigns/:id/approve
campaignsRouter.post("/:id/approve", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  try {
    const [campaign] = await db
      .select()
      .from(marketingCampaignsTable)
      .where(
        and(
          eq(marketingCampaignsTable.id, req.params.id as string),
          eq(marketingCampaignsTable.tenantId, tenantId),
        ),
      );

    if (!campaign) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

    if (campaign.approvalStatus !== "review") {
      return errorResponse(res, 400, "INVALID_STATUS_TRANSITION", `Cannot approve: campaign is in '${campaign.approvalStatus ?? "draft"}' status, expected 'review'`);
    }

    // Extract approving user from auth headers (set by gateway/middleware)
    const approvedBy = req.headers["x-user-id"] as string | undefined;

    const [updated] = await db
      .update(marketingCampaignsTable)
      .set({
        approvalStatus: "approved",
        approvedBy: approvedBy ?? null,
        approvedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(marketingCampaignsTable.id, req.params.id as string),
          eq(marketingCampaignsTable.tenantId, tenantId),
        ),
      )
      .returning();

    return res.json(updated);
  } catch (err) {
    console.error("[marketing-service] POST /campaigns/:id/approve error:", err);
    return errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

const rejectCampaignSchema = z.object({
  reason: z.string().min(1),
});

// POST /campaigns/:id/reject
campaignsRouter.post("/:id/reject", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = rejectCampaignSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  try {
    const [campaign] = await db
      .select()
      .from(marketingCampaignsTable)
      .where(
        and(
          eq(marketingCampaignsTable.id, req.params.id as string),
          eq(marketingCampaignsTable.tenantId, tenantId),
        ),
      );

    if (!campaign) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

    if (campaign.approvalStatus !== "review") {
      return errorResponse(res, 400, "INVALID_STATUS_TRANSITION", `Cannot reject: campaign is in '${campaign.approvalStatus ?? "draft"}' status, expected 'review'`);
    }

    const [updated] = await db
      .update(marketingCampaignsTable)
      .set({
        approvalStatus: "rejected",
        rejectionReason: parsed.data.reason,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(marketingCampaignsTable.id, req.params.id as string),
          eq(marketingCampaignsTable.tenantId, tenantId),
        ),
      )
      .returning();

    return res.json(updated);
  } catch (err) {
    console.error("[marketing-service] POST /campaigns/:id/reject error:", err);
    return errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// POST /campaigns/:id/members/:memberId/unsubscribe
campaignsRouter.post("/:id/members/:memberId/unsubscribe", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const [updated] = await db
    .update(marketingCampaignMembersTable)
    .set({ unsubscribedAt: new Date() })
    .where(
      and(
        eq(marketingCampaignMembersTable.campaignId, req.params.id as string),
        eq(marketingCampaignMembersTable.memberId, req.params.memberId as string),
        eq(marketingCampaignMembersTable.tenantId, tenantId),
        isNull(marketingCampaignMembersTable.unsubscribedAt),
      ),
    )
    .returning();

  if (!updated) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  return res.json(updated);
});

// ── A/B Test endpoints ────────────────────────────────────────────────────────

const abTestVariantSchema = z.object({
  name: z.string().min(1),
  subjectLine: z.string().optional(),
  content: z.string().optional(),
});

const createAbTestSchema = z.object({
  variants: z.array(abTestVariantSchema).min(2),
  splitPct: z.number().int().min(1).max(100),
  winnerMetric: z.enum(["open_rate", "click_rate"]),
  winnerAfterHours: z.number().int().positive(),
});

const pickWinnerSchema = z.object({
  variantName: z.string().min(1).optional(),
  winnerVariant: z.string().min(1).optional(),
});

// POST /campaigns/:id/ab-test
campaignsRouter.post("/:id/ab-test", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = createAbTestSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  try {
    const [campaign] = await db
      .select()
      .from(marketingCampaignsTable)
      .where(
        and(
          eq(marketingCampaignsTable.id, req.params.id as string),
          eq(marketingCampaignsTable.tenantId, tenantId),
        ),
      );

    if (!campaign) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

    const variants = parsed.data.variants.map((v) => ({
      name: v.name,
      subjectLine: v.subjectLine,
      contentHtml: v.content,
      sentCount: 0,
      openRate: 0,
      clickRate: 0,
    }));

    const [abTest] = await db
      .insert(marketingCampaignAbTestsTable)
      .values({
        tenantId,
        campaignId: req.params.id as string,
        variants,
        splitPct: parsed.data.splitPct,
        winnerMetric: parsed.data.winnerMetric,
        winnerAfterH: parsed.data.winnerAfterHours,
        status: "running",
        startedAt: new Date(),
      })
      .returning();

    return res.status(201).json(abTest);
  } catch (err) {
    console.error("[marketing-service] POST /campaigns/:id/ab-test error:", err);
    return errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// GET /campaigns/:id/ab-test
campaignsRouter.get("/:id/ab-test", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  try {
    const [campaign] = await db
      .select()
      .from(marketingCampaignsTable)
      .where(
        and(
          eq(marketingCampaignsTable.id, req.params.id as string),
          eq(marketingCampaignsTable.tenantId, tenantId),
        ),
      );

    if (!campaign) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

    const [abTest] = await db
      .select()
      .from(marketingCampaignAbTestsTable)
      .where(
        and(
          eq(marketingCampaignAbTestsTable.campaignId, req.params.id as string),
          eq(marketingCampaignAbTestsTable.tenantId, tenantId),
        ),
      );

    if (!abTest) return errorResponse(res, 404, "NOT_FOUND", "NO_AB_TEST");

    return res.json(abTest);
  } catch (err) {
    console.error("[marketing-service] GET /campaigns/:id/ab-test error:", err);
    return errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// POST /campaigns/:id/ab-test/pick-winner
campaignsRouter.post("/:id/ab-test/pick-winner", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = pickWinnerSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  try {
    const [campaign] = await db
      .select()
      .from(marketingCampaignsTable)
      .where(
        and(
          eq(marketingCampaignsTable.id, req.params.id as string),
          eq(marketingCampaignsTable.tenantId, tenantId),
        ),
      );

    if (!campaign) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

    const [abTest] = await db
      .select()
      .from(marketingCampaignAbTestsTable)
      .where(
        and(
          eq(marketingCampaignAbTestsTable.campaignId, req.params.id as string),
          eq(marketingCampaignAbTestsTable.tenantId, tenantId),
        ),
      );

    if (!abTest) return errorResponse(res, 404, "NOT_FOUND", "NO_AB_TEST");
    if (abTest.status !== "running") {
      return errorResponse(res, 400, "INVALID_STATUS", `Cannot pick winner: A/B test is '${abTest.status}', expected 'running'`);
    }

    const winnerVariant = parsed.data.winnerVariant ?? parsed.data.variantName;
    if (!winnerVariant) return errorResponse(res, 400, "VALIDATION_ERROR", "winnerVariant is required");
    const variants = (abTest.variants ?? []) as { name: string }[];
    const variantExists = variants.some((v) => v.name === winnerVariant);
    if (!variantExists) {
      return errorResponse(res, 400, "INVALID_VARIANT", `Variant '${winnerVariant}' not found in this A/B test`);
    }

    const [updated] = await db
      .update(marketingCampaignAbTestsTable)
      .set({
        winnerVariant,
        status: "completed",
        completedAt: new Date(),
      })
      .where(
        and(
          eq(marketingCampaignAbTestsTable.campaignId, req.params.id as string),
          eq(marketingCampaignAbTestsTable.tenantId, tenantId),
        ),
      )
      .returning();

    // Requirement 6 AC13: enqueue winning variant to remaining audience members.
    const members = await db
      .select()
      .from(marketingCampaignMembersTable)
      .where(
        and(
          eq(marketingCampaignMembersTable.campaignId, req.params.id as string),
          eq(marketingCampaignMembersTable.tenantId, tenantId),
          isNull(marketingCampaignMembersTable.unsubscribedAt),
        ),
      );
    const existingQueueRows = await db
      .select({ recipientId: marketingCampaignSendQueueTable.recipientId })
      .from(marketingCampaignSendQueueTable)
      .where(
        and(
          eq(marketingCampaignSendQueueTable.campaignId, req.params.id as string),
          eq(marketingCampaignSendQueueTable.tenantId, tenantId),
        ),
      );
    const alreadyQueued = new Set(existingQueueRows.map((row) => row.recipientId));
    const recipientsToQueue = members.filter((member) => !alreadyQueued.has(member.memberId));
    if (recipientsToQueue.length > 0) {
      await db.insert(marketingCampaignSendQueueTable).values(
        recipientsToQueue.map((member) => ({
          tenantId: tenantId as never,
          campaignId: req.params.id as string,
          recipientId: member.memberId,
          recipientType: member.memberType,
          status: "pending",
          scheduledAt: new Date(),
        })),
      );
    }

    return res.json(updated);
  } catch (err) {
    console.error("[marketing-service] POST /campaigns/:id/ab-test/pick-winner error:", err);
    return errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// GET /campaigns/:id/recipients?event=:eventType&page=1&pageSize=50
campaignsRouter.get("/:id/recipients", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const campaignId = req.params.id as string;
  const eventType = String(req.query["event"] ?? "");
  const page = Math.max(1, Number(req.query["page"] ?? 1));
  const pageSize = Math.min(100, Math.max(1, Number(req.query["pageSize"] ?? 50)));
  const offset = (page - 1) * pageSize;

  const [campaign] = await db
    .select({ id: marketingCampaignsTable.id })
    .from(marketingCampaignsTable)
    .where(and(eq(marketingCampaignsTable.id, campaignId), eq(marketingCampaignsTable.tenantId, tenantId)));
  if (!campaign) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

  const eventRows = await db
    .select()
    .from(marketingEmailEventsTable)
    .where(and(
      eq(marketingEmailEventsTable.tenantId, tenantId),
      eq(marketingEmailEventsTable.campaignId, campaignId),
      // eventType comes from the query string and may not be a valid enum value —
      // the DB rejects invalid values, keeping the pre-existing behavior
      eq(marketingEmailEventsTable.eventType, eventType as unknown as (typeof marketingEmailEventsTable.$inferSelect)["eventType"]),
    ));

  const total = eventRows.length;
  const pageItems = eventRows.slice(offset, offset + pageSize);
  return res.json({
    page,
    pageSize,
    total,
    items: pageItems.map((row) => {
      const md = (row.metadata ?? {}) as Record<string, unknown>;
      return {
        recipientName: String(md["name"] ?? "Recipient"),
        email: String(md["email"] ?? ""),
        eventTimestamp: row.occurredAt,
        deviceType: String(md["device"] ?? md["deviceType"] ?? ""),
      };
    }),
  });
});

// GET /campaigns/:id/children — direct child campaigns (tenant+branch scoped)
campaignsRouter.get("/:id/children", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  try {
    const branchId = req.headers["x-branch-id"];
    const branchIdStr = !branchId || Array.isArray(branchId) ? null : branchId;
    const parentConditions = [eq(marketingCampaignsTable.id, req.params.id as string), eq(marketingCampaignsTable.tenantId, tenantId)] as Parameters<typeof and>;
    if (branchIdStr) parentConditions.push(or(eq(marketingCampaignsTable.branchId, branchIdStr), isNull(marketingCampaignsTable.branchId)));

    const [parent] = await db.select().from(marketingCampaignsTable).where(and(...parentConditions));
    if (!parent) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

    const conditions = [eq(marketingCampaignsTable.parentCampaignId, req.params.id as string), eq(marketingCampaignsTable.tenantId, tenantId)] as Parameters<typeof and>;
    if (branchIdStr) conditions.push(or(eq(marketingCampaignsTable.branchId, branchIdStr), isNull(marketingCampaignsTable.branchId)));

    const children = await db
      .select()
      .from(marketingCampaignsTable)
      .where(and(...conditions))
      .orderBy(marketingCampaignsTable.createdAt);

    return res.json(children);
  } catch (err) {
    console.error("[marketing-service] GET /campaigns/:id/children error:", err);
    return errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// GET /campaigns/:id/roi
campaignsRouter.get("/:id/roi", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const campaignId = req.params.id as string;
  try {
    const branchId = req.headers["x-branch-id"];
    const branchIdStr = !branchId || Array.isArray(branchId) ? null : branchId;
    const conditions = [eq(marketingCampaignsTable.id, campaignId), eq(marketingCampaignsTable.tenantId, tenantId)] as Parameters<typeof and>;
    if (branchIdStr) conditions.push(or(eq(marketingCampaignsTable.branchId, branchIdStr), isNull(marketingCampaignsTable.branchId)));

    const [campaign] = await db
      .select()
      .from(marketingCampaignsTable)
      .where(and(...conditions));
    if (!campaign) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

    const [audience, summary] = await Promise.all([
      fetchCampaignAudienceStats(db, tenantId, { campaignIds: [campaignId], branchId: branchIdStr }),
      aggregateCampaignRevenue(
        await fetchCampaignRevenueRows(db, tenantId, { campaignIds: [campaignId], branchId: branchIdStr, includePipeline: true }),
      ).get(campaignId),
    ]);

    const attributedRevenue = summary?.attributedRevenue ?? 0;
    const attributedPipeline = summary?.attributedPipeline ?? 0;
    const spent = Number(campaign.spent ?? 0);
    const { roi, roas } = computeRoiMetrics(attributedRevenue, spent);
    const audienceStats = audience.get(campaignId);
    return res.json({
      campaignId,
      attributedRevenue,
      attributedPipeline,
      wonDeals: summary?.wonDeals ?? 0,
      openDeals: summary?.openDeals ?? 0,
      memberCount: audienceStats?.memberCount ?? 0,
      leadCount: audienceStats?.leadCount ?? 0,
      wonLeads: audienceStats?.wonLeadCount ?? 0,
      spent,
      budget: Number(campaign.budget ?? 0),
      roi,
      roas,
      currency: summary?.currency ?? "USD",
      currencies: summary?.currencies ?? [],
    });
  } catch (err) {
    console.error("[marketing-service] GET /campaigns/:id/roi error:", err);
    return errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});
