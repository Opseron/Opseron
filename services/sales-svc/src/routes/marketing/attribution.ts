import { Router } from "express";
import { z } from "zod";
import { eq, and, gte, lte, count, inArray, or, isNull } from "drizzle-orm";
import { db } from "../../db.js";
import {
  marketingCampaignsTable,
  marketingCampaignMembersTable,
  marketingEmailEventsTable,
} from "../../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";
import {
  ATTRIBUTION_MODELS,
  aggregateCampaignRevenue,
  campaignEffectiveWeight,
  campaignOpportunityBreakdown,
  computeAttributionWeight,
  distributeByModel,
  fetchCampaignRevenueRows,
  type AttributionModel,
} from "./attributionQueries.js";

export const attributionRouter = Router();

const reportQuerySchema = z.object({
  model: z.enum(ATTRIBUTION_MODELS).default("last_touch"),
  startDate: z.string().datetime().optional(),
  endDate: z.string().datetime().optional(),
});

// GET /attribution/report
attributionRouter.get("/report", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const q = { ...req.query } as Record<string, unknown>;
  if (typeof q["dateFrom"] === "string" && q["startDate"] === undefined) {
    q["startDate"] = new Date(String(q["dateFrom"])).toISOString();
  }
  if (typeof q["dateTo"] === "string" && q["endDate"] === undefined) {
    const end = new Date(String(q["dateTo"]));
    end.setHours(23, 59, 59, 999);
    q["endDate"] = end.toISOString();
  }

  const parsed = reportQuerySchema.safeParse(q);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const { model, startDate, endDate } = parsed.data;

  try {
    const branchId = req.headers["x-branch-id"];
    const branchIdStr = !branchId || Array.isArray(branchId) ? null : branchId;

    // Fetch campaigns for this tenant, optionally filtered by date range
    const conditions = [eq(marketingCampaignsTable.tenantId, tenantId)] as Parameters<typeof and>;
    if (startDate) conditions.push(gte(marketingCampaignsTable.startDate, new Date(startDate)));
    if (endDate) conditions.push(lte(marketingCampaignsTable.endDate, new Date(endDate)));
    if (branchIdStr) conditions.push(or(eq(marketingCampaignsTable.branchId, branchIdStr), isNull(marketingCampaignsTable.branchId)));

    const campaigns = await db
      .select()
      .from(marketingCampaignsTable)
      .where(and(...conditions));

    if (campaigns.length === 0) {
      return res.json({
        model,
        dateRange: { startDate: startDate ?? null, endDate: endDate ?? null },
        totalAttributedRevenue: 0,
        campaigns: [],
      });
    }

    // Real attributed revenue: closed-won opportunities linked via members.
    // Pipeline (open-opp value) is reported per campaign — distributeByModel
    // only spreads closed-won revenue, so includePipeline rows are safe here.
    const revenueRows = await fetchCampaignRevenueRows(db, tenantId, { branchId: branchIdStr, includePipeline: true });
    const { perCampaign, total: totalAttributedRevenue } = distributeByModel(revenueRows, model);
    const pipelineByCampaign = aggregateCampaignRevenue(revenueRows);

    // Email event counts per campaign (engagement metrics only)
    const campaignIds = campaigns.map((c) => c.id);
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
          inArray(marketingEmailEventsTable.campaignId, campaignIds),
        ),
      )
      .groupBy(
        marketingEmailEventsTable.campaignId,
        marketingEmailEventsTable.eventType,
      );

    const eventMap: Record<string, Record<string, number>> = {};
    for (const row of eventRows) {
      if (!eventMap[row.campaignId]) {
        eventMap[row.campaignId] = { delivered: 0, opened: 0, clicked: 0, bounced: 0, unsubscribed: 0 };
      }
      eventMap[row.campaignId]![row.eventType] = Number(row.total);
    }

    // Sort campaigns by startDate ascending (chronological touch order)
    const sorted = [...campaigns].sort((a, b) => {
      const aTime = a.startDate ? new Date(a.startDate).getTime() : 0;
      const bTime = b.startDate ? new Date(b.startDate).getTime() : 0;
      return aTime - bTime;
    });

    const total = sorted.length;
    const result = sorted.map((campaign, index) => {
      const budget = campaign.budget !== null ? parseFloat(campaign.budget) : 0;
      const spent = campaign.spent !== null ? parseFloat(campaign.spent) : 0;
      const events = eventMap[campaign.id] ?? { delivered: 0, opened: 0, clicked: 0 };

      const attributedRevenue = perCampaign.get(campaign.id) ?? 0;
      const attributedPipeline = pipelineByCampaign.get(campaign.id)?.attributedPipeline ?? 0;

      return {
        campaignId: campaign.id,
        campaignName: campaign.name,
        type: campaign.type,
        status: campaign.status,
        startDate: campaign.startDate,
        endDate: campaign.endDate,
        budget,
        spent,
        touchIndex: index,
        // Global-sequence weight (display) — the real credit share is the
        // value-weighted average of per-opportunity weights.
        weight: computeAttributionWeight(model, index, total),
        effectiveWeight: campaignEffectiveWeight(revenueRows, model, campaign.id),
        attributedRevenue,
        attributedPipeline,
        metrics: {
          delivered: events["delivered"] ?? 0,
          opened: events["opened"] ?? 0,
          clicked: events["clicked"] ?? 0,
          bounced: events["bounced"] ?? 0,
        },
      };
    });

    return res.json({
      model,
      dateRange: { startDate: startDate ?? null, endDate: endDate ?? null },
      totalAttributedRevenue,
      campaigns: result,
    });
  } catch (err) {
    console.error("[marketing-service] GET /attribution/report error:", err);
    return errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// GET /attribution/campaign/:id
attributionRouter.get("/campaign/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const modelParam = String(req.query["model"] ?? "last_touch");
  const parsedModel = z.enum(ATTRIBUTION_MODELS).safeParse(modelParam);
  const model = parsedModel.success ? parsedModel.data : "last_touch";

  try {
    const branchId = req.headers["x-branch-id"];
    const branchIdStr = !branchId || Array.isArray(branchId) ? null : branchId;
    const conditions = [eq(marketingCampaignsTable.id, req.params.id as string), eq(marketingCampaignsTable.tenantId, tenantId)] as Parameters<typeof and>;
    if (branchIdStr) conditions.push(or(eq(marketingCampaignsTable.branchId, branchIdStr), isNull(marketingCampaignsTable.branchId)));

    const [campaign] = await db
      .select()
      .from(marketingCampaignsTable)
      .where(and(...conditions));

    if (!campaign) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

    // Member count
    const memberRows = await db
      .select({ total: count() })
      .from(marketingCampaignMembersTable)
      .where(
        and(
          eq(marketingCampaignMembersTable.campaignId, campaign.id),
          eq(marketingCampaignMembersTable.tenantId, tenantId),
        ),
      );
    const memberCount = Number(memberRows[0]?.total ?? 0);

    // Email event breakdown
    const eventRows = await db
      .select({
        eventType: marketingEmailEventsTable.eventType,
        total: count(),
      })
      .from(marketingEmailEventsTable)
      .where(
        and(
          eq(marketingEmailEventsTable.campaignId, campaign.id),
          eq(marketingEmailEventsTable.tenantId, tenantId),
        ),
      )
      .groupBy(marketingEmailEventsTable.eventType);

    const events: Record<string, number> = { delivered: 0, opened: 0, clicked: 0, bounced: 0, unsubscribed: 0 };
    for (const row of eventRows) {
      events[row.eventType] = Number(row.total);
    }

    const budget = campaign.budget !== null ? parseFloat(campaign.budget) : 0;
    const spent = campaign.spent !== null ? parseFloat(campaign.spent) : 0;
    const delivered = events["delivered"] ?? 0;
    const clicked = events["clicked"] ?? 0;
    const opened = events["opened"] ?? 0;

    // Real attributed revenue: distribute each won opportunity's value across
    // the full touch set (all campaigns in this tenant+branch) using the
    // requested model over the opportunity's complete chronological sequence.
    const allRows = await fetchCampaignRevenueRows(db, tenantId, { branchId: branchIdStr, includePipeline: true });
    const attributedRevenue = distributeByModel(allRows, model).perCampaign.get(campaign.id) ?? 0;
    const summary = aggregateCampaignRevenue(allRows).get(campaign.id);
    const attributedPipeline = summary?.attributedPipeline ?? 0;
    const wonDeals = summary?.wonDeals ?? 0;
    const openDeals = summary?.openDeals ?? 0;
    const touchpoints = allRows.filter((r) => r.campaignId === campaign.id).length;
    const breakdown = campaignOpportunityBreakdown(allRows, model, campaign.id);

    const openRate = delivered > 0 ? parseFloat(((opened / delivered) * 100).toFixed(2)) : 0;
    const clickRate = delivered > 0 ? parseFloat(((clicked / delivered) * 100).toFixed(2)) : 0;
    const conversionRate = memberCount > 0 ? parseFloat(((clicked / memberCount) * 100).toFixed(2)) : 0;

    return res.json({
      model,
      campaignId: campaign.id,
      campaignName: campaign.name,
      type: campaign.type,
      status: campaign.status,
      startDate: campaign.startDate,
      endDate: campaign.endDate,
      budget,
      spent,
      memberCount,
      revenue: attributedRevenue,
      attributedRevenue,
      attributedPipeline,
      wonDeals,
      openDeals,
      touchpoints,
      conversions: wonDeals,
      breakdown,
      currency: summary?.currency ?? "USD",
      metrics: {
        delivered,
        opened,
        clicked,
        bounced: events["bounced"] ?? 0,
        unsubscribed: events["unsubscribed"] ?? 0,
        openRate,
        clickRate,
        conversionRate,
      },
    });
  } catch (err) {
    console.error("[marketing-service] GET /attribution/campaign/:id error:", err);
    return errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});
