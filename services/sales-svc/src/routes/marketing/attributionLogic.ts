/**
 * Pure campaign ROI / attribution logic (zero external dependencies so it can
 * be unit-tested from any vitest workspace without package-resolution tricks).
 *
 * Real revenue attribution for marketing campaigns:
 *
 * Attributed revenue = SUM(estimated_value) of opportunities that are
 * `closed_won` AND linked to the campaign via marketing_campaign_members:
 *   - member_type = 'lead'        → leads.converted_opportunity_id
 *   - member_type = 'opportunity' → direct opportunity membership
 *
 * Attributed pipeline = SUM(estimated_value) of OPEN opportunities
 * (stage in prospect/qualification/proposal/negotiation) linked the same way.
 *
 * ROI / ROAS formulas (documented contract):
 *   roi%  = (attributedRevenue − spend) / spend × 100   when spend > 0
 *   roas  = attributedRevenue / spend                   when spend > 0
 *   both  = 0                                           when spend ≤ 0
 *
 * Limitation (documented contract): only opportunity-based revenue is
 * attributed. Order/invoice-based revenue attribution is not implemented yet.
 */

export const ATTRIBUTION_MODELS = ["first_touch", "last_touch", "linear", "time_decay"] as const;
export type AttributionModel = (typeof ATTRIBUTION_MODELS)[number];

/**
 * Weight multiplier for a campaign's credit in an opportunity's touch
 * sequence (chronological by campaign start date, 0-based index).
 */
export function computeAttributionWeight(model: AttributionModel, index: number, total: number): number {
  if (total <= 0) return 0;
  switch (model) {
    case "first_touch":
      return index === 0 ? 1 : 0;
    case "last_touch":
      return index === total - 1 ? 1 : 0;
    case "linear":
      return 1 / total;
    case "time_decay": {
      // Exponential decay: later touches get more weight
      const raw = Math.pow(2, index);
      const sum = Math.pow(2, total) - 1;
      return raw / sum;
    }
  }
}

export function computeRoiMetrics(attributedRevenue: number, spent: number): { roi: number; roas: number } {
  // roi = (attributedRevenue − spend) / spend × 100 ; roas = attributedRevenue / spend
  // When spend <= 0 there is no denominator → both are 0 (never fabricated).
  if (spent <= 0) return { roi: 0, roas: 0 };
  const roi = parseFloat((((attributedRevenue - spent) / spent) * 100).toFixed(2));
  const roas = parseFloat((attributedRevenue / spent).toFixed(2));
  return { roi, roas };
}

export interface CampaignRevenueRow {
  campaignId: string;
  opportunityId: string;
  /** estimated_value::numeric — string as returned by node-postgres */
  value: string;
  currency: string | null;
  startDate: Date | null;
  /** 'closed_won' counts toward attributedRevenue; open stages toward attributedPipeline */
  stage: string;
  opportunityName: string | null;
}

export interface CampaignRevenueSummary {
  /** SUM(estimated_value) of closed-won opportunities linked to the campaign */
  attributedRevenue: number;
  /** SUM(estimated_value) of open (not yet closed) opportunities linked to the campaign */
  attributedPipeline: number;
  currency: string;
  wonDeals: number;
  openDeals: number;
  currencies: { currency: string; amount: number }[];
}

/**
 * Aggregate rows per campaign. Revenue and pipeline are summed once per
 * (campaign, won/open opportunity, currency) — the UNION already de-duplicates
 * identical touches, and the JS key guard covers duplicate member rows for the
 * same campaign/opportunity. `currency` is the dominant currency by attributed
 * amount (falls back to "USD" when no linked deals exist).
 */
export function aggregateCampaignRevenue(rows: CampaignRevenueRow[]): Map<string, CampaignRevenueSummary> {
  const byCampaign = new Map<string, Map<string, { value: number; currency: string; won: boolean }>>();

  for (const row of rows) {
    const won = row.stage === "closed_won";
    const value = parseFloat(row.value) || 0;
    const currency = row.currency ?? "USD";
    let oppMap = byCampaign.get(row.campaignId);
    if (!oppMap) {
      oppMap = new Map();
      byCampaign.set(row.campaignId, oppMap);
    }
    const key = `${row.opportunityId}|${currency}|${won ? "won" : "open"}`;
    // Dedupe: the same (campaign, opportunity) can surface from both the
    // lead-conversion and direct-membership UNION branches — an opportunity is
    // counted ONCE with its estimated_value, never summed across duplicate
    // member rows.
    if (!oppMap.has(key)) {
      oppMap.set(key, { value, currency, won });
    }
  }

  const result = new Map<string, CampaignRevenueSummary>();
  for (const [campaignId, oppMap] of byCampaign) {
    const currencyTotals = new Map<string, number>();
    let attributedRevenue = 0;
    let attributedPipeline = 0;
    let wonDeals = 0;
    let openDeals = 0;
    for (const { value, currency, won } of oppMap.values()) {
      if (won) {
        attributedRevenue += value;
        wonDeals += 1;
      } else {
        attributedPipeline += value;
        openDeals += 1;
      }
      currencyTotals.set(currency, (currencyTotals.get(currency) ?? 0) + value);
    }
    const currencies = [...currencyTotals.entries()]
      .map(([c, amount]) => ({ currency: c, amount: parseFloat(amount.toFixed(2)) }))
      .sort((a, b) => b.amount - a.amount);
    result.set(campaignId, {
      attributedRevenue: parseFloat(attributedRevenue.toFixed(2)),
      attributedPipeline: parseFloat(attributedPipeline.toFixed(2)),
      currency: currencies[0]?.currency ?? "USD",
      wonDeals,
      openDeals,
      currencies,
    });
  }
  return result;
}

/**
 * Distribute each won opportunity's value across the campaigns it touched
 * using the model weights over that opportunity's own chronological touch
 * sequence. Returns per-campaign attributed revenue + total.
 *
 * Only `closed_won` rows are attributed (open/pipeline rows are excluded even
 * if a caller passed them in — pipeline is reported per-campaign, not spread).
 */
export function distributeByModel(
  rows: CampaignRevenueRow[],
  model: AttributionModel,
): { perCampaign: Map<string, number>; total: number } {
  const byOpportunity = new Map<string, CampaignRevenueRow[]>();
  for (const row of rows) {
    if (row.stage !== "closed_won") continue;
    const list = byOpportunity.get(row.opportunityId);
    if (list) list.push(row);
    else byOpportunity.set(row.opportunityId, [row]);
  }

  const perCampaign = new Map<string, number>();
  let total = 0;
  for (const touches of byOpportunity.values()) {
    const sorted = [...touches].sort((a, b) => {
      const aTime = a.startDate ? new Date(a.startDate).getTime() : 0;
      const bTime = b.startDate ? new Date(b.startDate).getTime() : 0;
      return aTime - bTime;
    });
    const value = parseFloat(sorted[0]!.value) || 0;
    sorted.forEach((touch, index) => {
      const weight = computeAttributionWeight(model, index, sorted.length);
      const share = value * weight;
      perCampaign.set(touch.campaignId, (perCampaign.get(touch.campaignId) ?? 0) + share);
      total += share;
    });
  }
  const rounded = new Map<string, number>();
  for (const [campaignId, amount] of perCampaign) rounded.set(campaignId, parseFloat(amount.toFixed(2)));
  return { perCampaign: rounded, total: parseFloat(total.toFixed(2)) };
}

/**
 * Effective credit share of one campaign across won opportunities — the
 * value-weighted average of its per-opportunity weights (display only).
 * Groups the FULL per-opportunity touch sequence (all campaigns) so the model
 * weight reflects the opportunity's real chronological position.
 */
export function campaignEffectiveWeight(rows: CampaignRevenueRow[], model: AttributionModel, campaignId: string): number {
  const byOpportunity = new Map<string, CampaignRevenueRow[]>();
  for (const row of rows) {
    if (row.stage !== "closed_won") continue;
    const list = byOpportunity.get(row.opportunityId);
    if (list) list.push(row);
    else byOpportunity.set(row.opportunityId, [row]);
  }
  let weighted = 0;
  let totalValue = 0;
  for (const touches of byOpportunity.values()) {
    const sorted = [...touches].sort((a, b) => {
      const aTime = a.startDate ? new Date(a.startDate).getTime() : 0;
      const bTime = b.startDate ? new Date(b.startDate).getTime() : 0;
      return aTime - bTime;
    });
    const value = parseFloat(sorted[0]!.value) || 0;
    const index = sorted.findIndex((t) => t.campaignId === campaignId);
    if (index === -1) continue;
    weighted += value * computeAttributionWeight(model, index, sorted.length);
    totalValue += value;
  }
  if (totalValue === 0) return 0;
  return parseFloat((weighted / totalValue).toFixed(4));
}

export interface CampaignAttributionBreakdownItem {
  label: string;
  value: number;
  pct: number;
}

/**
 * Per-opportunity model shares for one campaign across its closed-won
 * opportunities (full chronological touch sequence per opportunity). Renders
 * the revenue breakdown on the single-campaign attribution view.
 */
export function campaignOpportunityBreakdown(
  rows: CampaignRevenueRow[],
  model: AttributionModel,
  campaignId: string,
): CampaignAttributionBreakdownItem[] {
  const byOpportunity = new Map<string, CampaignRevenueRow[]>();
  for (const row of rows) {
    if (row.stage !== "closed_won") continue;
    const list = byOpportunity.get(row.opportunityId);
    if (list) list.push(row);
    else byOpportunity.set(row.opportunityId, [row]);
  }

  const items: CampaignAttributionBreakdownItem[] = [];
  let totalShare = 0;
  for (const touches of byOpportunity.values()) {
    const sorted = [...touches].sort((a, b) => {
      const aTime = a.startDate ? new Date(a.startDate).getTime() : 0;
      const bTime = b.startDate ? new Date(b.startDate).getTime() : 0;
      return aTime - bTime;
    });
    const value = parseFloat(sorted[0]!.value) || 0;
    const index = sorted.findIndex((t) => t.campaignId === campaignId);
    if (index === -1) continue;
    const share = value * computeAttributionWeight(model, index, sorted.length);
    items.push({
      label: sorted[index]!.opportunityName ?? "Opportunity",
      value: parseFloat(share.toFixed(2)),
      pct: 0,
    });
    totalShare += share;
  }
  for (const item of items) {
    item.pct = totalShare > 0 ? parseFloat(((item.value / totalShare) * 100).toFixed(2)) : 0;
  }
  return items.sort((a, b) => b.value - a.value);
}
