import { sql } from "drizzle-orm";
import type * as schema from "../../schema/index.js";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import type { CampaignRevenueRow } from "./attributionLogic.js";

/**
 * Re-exports the pure (dependency-free) campaign ROI / attribution logic so
 * existing importers keep working from "./attributionQueries.js" while the
 * pure functions remain unit-testable from any vitest workspace.
 */
export * from "./attributionLogic.js";

/**
 * Fetch opportunity revenue/pipeline linked to campaigns (tenant+branch
 * scoped). Single query over marketing_campaign_members → leads → converted
 * opportunities, UNIONed with direct opportunity memberships.
 *
 * By default only `closed_won` rows are returned (revenue attribution). Pass
 * `includePipeline: true` to also fetch open opportunities (stage IN
 * prospect/qualification/proposal/negotiation) for pipeline reporting.
 */
export async function fetchCampaignRevenueRows(
  db: NodePgDatabase<typeof schema>,
  tenantId: string,
  options: { campaignIds?: string[]; branchId?: string | null; includePipeline?: boolean } = {},
): Promise<CampaignRevenueRow[]> {
  const { campaignIds, branchId, includePipeline } = options;
  const campaignFilter = campaignIds && campaignIds.length > 0 ? sql`AND cm.campaign_id = ANY(${campaignIds})` : sql``;
  const branchFilter = branchId
    ? sql`AND (c.branch_id = ${branchId} OR c.branch_id IS NULL)`
    : sql``;
  const stageFilter = includePipeline
    ? sql`AND o.stage IN ('closed_won', 'prospect', 'qualification', 'proposal', 'negotiation')`
    : sql`AND o.stage = 'closed_won'`;

  const result = await db.execute(sql`
    WITH touches AS (
      SELECT cm.campaign_id            AS campaign_id,
             o.id                      AS opportunity_id,
             COALESCE(o.estimated_value, 0)::numeric AS value,
             o.currency                AS currency,
             c.start_date              AS start_date,
             o.stage                   AS stage,
             o.name                    AS opportunity_name
      FROM marketing_campaign_members cm
      JOIN marketing_campaigns c ON c.id = cm.campaign_id
      JOIN leads l ON l.id = cm.member_id AND l.tenant_id = cm.tenant_id
      JOIN opportunities o ON o.id = l.converted_opportunity_id AND o.tenant_id = cm.tenant_id
      WHERE cm.tenant_id = ${tenantId}
        AND cm.member_type = 'lead'
        ${stageFilter}
        ${campaignFilter}
        ${branchFilter}
      UNION ALL
      -- Same lead member, linked via the reverse FK opportunities.lead_id
      -- (covers conversions recorded only on the opportunity side, 3.1.7).
      -- The JS aggregation silently de-dupes the (campaign, opportunity,
      -- currency) key so double-linkage never inflates revenue.
      SELECT cm.campaign_id            AS campaign_id,
             o.id                      AS opportunity_id,
             COALESCE(o.estimated_value, 0)::numeric AS value,
             o.currency                AS currency,
             c.start_date              AS start_date,
             o.stage                   AS stage,
             o.name                    AS opportunity_name
      FROM marketing_campaign_members cm
      JOIN marketing_campaigns c ON c.id = cm.campaign_id
      JOIN opportunities o ON o.lead_id = cm.member_id AND o.tenant_id = cm.tenant_id
      WHERE cm.tenant_id = ${tenantId}
        AND cm.member_type = 'lead'
        ${stageFilter}
        ${campaignFilter}
        ${branchFilter}
      UNION ALL
      SELECT cm.campaign_id            AS campaign_id,
             o.id                      AS opportunity_id,
             COALESCE(o.estimated_value, 0)::numeric AS value,
             o.currency                AS currency,
             c.start_date              AS start_date,
             o.stage                   AS stage,
             o.name                    AS opportunity_name
      FROM marketing_campaign_members cm
      JOIN marketing_campaigns c ON c.id = cm.campaign_id
      JOIN opportunities o ON o.id = cm.member_id AND o.tenant_id = cm.tenant_id
      WHERE cm.tenant_id = ${tenantId}
        AND cm.member_type = 'opportunity'
        ${stageFilter}
        ${campaignFilter}
        ${branchFilter}
    )
    SELECT campaign_id, opportunity_id, value, currency, start_date, stage, opportunity_name
    FROM touches
  `);

  const rows = result.rows as Array<{
    campaign_id: string;
    opportunity_id: string;
    value: string;
    currency: string | null;
    start_date: Date | null;
    stage: string;
    opportunity_name: string | null;
  }>;

  return rows.map((r) => ({
    campaignId: r.campaign_id,
    opportunityId: r.opportunity_id,
    value: r.value,
    currency: r.currency,
    startDate: r.start_date,
    stage: r.stage,
    opportunityName: r.opportunity_name,
  }));
}

export interface CampaignAudienceStats {
  /** All members enrolled in the campaign (contact/lead/opportunity). */
  memberCount: number;
  /** Member rows of type 'lead'. */
  leadCount: number;
  /** Lead members whose converted opportunity is closed_won (CLOSED WON, not DONE). */
  wonLeadCount: number;
}

/**
 * Audience sizing for a campaign (3.1.7 / campaign performance widget).
 * `leadCount` is every lead member; `wonLeadCount` is the number of leads that
 * converted to a CLOSED-WON opportunity — the "leads from closed-won" figure a
 * campaign ROI report needs. Tenant-scoped; branch applies to the campaign.
 */
export async function fetchCampaignAudienceStats(
  db: NodePgDatabase<typeof schema>,
  tenantId: string,
  options: { campaignIds?: string[]; branchId?: string | null } = {},
): Promise<Map<string, CampaignAudienceStats>> {
  const { campaignIds, branchId } = options;
  const campaignFilter = campaignIds && campaignIds.length > 0 ? sql`AND m.campaign_id = ANY(${campaignIds})` : sql``;
  const branchFilter = branchId
    ? sql`AND (c.branch_id = ${branchId} OR c.branch_id IS NULL)`
    : sql``;

  const result = await db.execute(sql`
    SELECT m.campaign_id                                   AS campaign_id,
           COUNT(*)::int                                   AS member_count,
           COUNT(*) FILTER (WHERE m.member_type = 'lead')::int AS lead_count,
           COUNT(*) FILTER (
             WHERE m.member_type = 'lead'
               AND o.id IS NOT NULL
               AND o.stage = 'closed_won'
           )::int                                          AS won_lead_count
    FROM marketing_campaign_members m
    JOIN marketing_campaigns c ON c.id = m.campaign_id
    LEFT JOIN leads l ON l.id = m.member_id AND l.tenant_id = m.tenant_id
    LEFT JOIN opportunities o
      ON (o.id = l.converted_opportunity_id OR o.lead_id = l.id)
     AND o.tenant_id = m.tenant_id
    WHERE m.tenant_id = ${tenantId}
      ${campaignFilter}
      ${branchFilter}
    GROUP BY m.campaign_id
  `);

  const map = new Map<string, CampaignAudienceStats>();
  for (const r of result.rows as Array<{
    campaign_id: string;
    member_count: string;
    lead_count: string;
    won_lead_count: string;
  }>) {
    map.set(r.campaign_id, {
      memberCount: Number(r.member_count),
      leadCount: Number(r.lead_count),
      wonLeadCount: Number(r.won_lead_count),
    });
  }
  return map;
}
