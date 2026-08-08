import { Router, Request, Response } from "express";
import { eq, and, sql, desc, or, isNull } from "drizzle-orm";
import { db } from "../../db.js";
import { marketingCampaignsTable, marketingEmailEventsTable, marketingLeadScoresTable, leadsTable } from "../../schema/index.js";
import { aggregateCampaignRevenue, fetchCampaignRevenueRows } from "./attributionQueries.js";
import { hasModuleAccess } from "@Opseron/shared/middleware/requirePermission.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";

export const statsRouter = Router();

const tid = (req: Request) => req.headers["x-tenant-id"] as string;
const branchIdOf = (req: Request): string | null => {
  const branchId = req.headers["x-branch-id"];
  return !branchId || Array.isArray(branchId) ? null : branchId;
};
const branchFilter = (branchId: string | null): ReturnType<typeof sql> | null =>
  branchId ? sql`(${marketingCampaignsTable.branchId} = ${branchId} OR ${marketingCampaignsTable.branchId} IS NULL)` : null;

/**
 * Permission gate (3.1.5 / 8.4): every marketing stats endpoint is module-scoped.
 * admin/super_admin bypass; everyone else needs "marketing" in x-module-roles
 * (fail-closed — the requirePermission.ts contract). 403 when denied.
 */
function requireMarketingModule(req: Request, res: Response): boolean {
  const role = req.headers["x-user-role"] as string | undefined;
  if (hasModuleAccess(req.headers["x-module-roles"] as string | undefined, "marketing", role)) return true;
  errorResponse(res, 403, "FORBIDDEN", "marketing module access required");
  return false;
}

statsRouter.get("/roas", async (req: Request, res: Response) => {
  const tenantId = tid(req);
  if (!tenantId) return res.json({ roas: 0 });
  if (!requireMarketingModule(req, res)) return;
  try {
    const branchId = branchIdOf(req);
    const bf = branchFilter(branchId);
    const [row] = await db
      .select({
        totalSpend: sql<number>`coalesce(sum(${marketingCampaignsTable.spent}::numeric), 0)::float`,
      })
      .from(marketingCampaignsTable)
      .where(bf ? and(eq(marketingCampaignsTable.tenantId, tenantId), bf) : eq(marketingCampaignsTable.tenantId, tenantId));
    let revenue = 0;
    for (const summary of aggregateCampaignRevenue(
      await fetchCampaignRevenueRows(db, tenantId, { branchId }),
    ).values()) revenue += summary.attributedRevenue;
    const totalSpend = Number(row?.totalSpend ?? 0);
    const roas = totalSpend > 0 ? revenue / totalSpend : 0;
    return res.json({ roas: Math.round(roas * 100) / 100 });
  } catch { return res.json({ roas: 0 }); }
});

statsRouter.get("/cpa", async (req: Request, res: Response) => {
  const tenantId = tid(req);
  if (!tenantId) return res.json({ cpa: 0 });
  if (!requireMarketingModule(req, res)) return;
  try {
    const branchId = branchIdOf(req);
    const campaignCond = [eq(marketingCampaignsTable.tenantId, tenantId)] as Parameters<typeof and>;
    const leadCond = [eq(leadsTable.tenantId, tenantId)] as Parameters<typeof and>;
    if (branchId) {
      campaignCond.push(or(eq(marketingCampaignsTable.branchId, branchId), isNull(marketingCampaignsTable.branchId)));
      leadCond.push(or(eq(leadsTable.branchId, branchId), isNull(leadsTable.branchId)));
    }
    const [spend] = await db
      .select({ value: sql<number>`coalesce(sum(${marketingCampaignsTable.spent}::numeric), 0)::float` })
      .from(marketingCampaignsTable)
      .where(and(...campaignCond));
    const [leadCount] = await db
      .select({ value: sql<number>`count(*)::float` })
      .from(leadsTable)
      .where(and(...leadCond));
    const totalSpend = Number(spend?.value ?? 0);
    const totalLeads = Number(leadCount?.value ?? 0);
    const cpa = totalLeads > 0 ? totalSpend / totalLeads : 0;
    return res.json({ cpa: Math.round(cpa * 100) / 100 });
  } catch { return res.json({ cpa: 0 }); }
});

statsRouter.get("/", async (req: Request, res: Response) => {
  const tenantId = tid(req);
  if (!tenantId) return res.json({ active: 0 });
  if (!requireMarketingModule(req, res)) return;
  try {
    const branchId = branchIdOf(req);
    const cond = [eq(marketingCampaignsTable.tenantId, tenantId), eq(marketingCampaignsTable.status, "active")] as Parameters<typeof and>;
    if (branchId) cond.push(or(eq(marketingCampaignsTable.branchId, branchId), isNull(marketingCampaignsTable.branchId)));
    const [row] = await db
      .select({ value: sql<number>`count(*)::float` })
      .from(marketingCampaignsTable)
      .where(and(...cond));
    return res.json({ active: Number(row?.value ?? 0) });
  } catch { return res.json({ active: 0 }); }
});

statsRouter.get("/leads", async (req: Request, res: Response) => {
  const tenantId = tid(req);
  if (!tenantId) return res.json({ total: 0, qualified: 0 });
  if (!requireMarketingModule(req, res)) return;
  try {
    const branchId = branchIdOf(req);
    const totalCond = [eq(leadsTable.tenantId, tenantId)] as Parameters<typeof and>;
    const qualCond = [eq(leadsTable.tenantId, tenantId), eq(leadsTable.status, "qualified")] as Parameters<typeof and>;
    if (branchId) {
      totalCond.push(or(eq(leadsTable.branchId, branchId), isNull(leadsTable.branchId)));
      qualCond.push(or(eq(leadsTable.branchId, branchId), isNull(leadsTable.branchId)));
    }
    const [totalRow] = await db
      .select({ value: sql<number>`count(*)::float` })
      .from(leadsTable)
      .where(and(...totalCond));
    const [qualRow] = await db
      .select({ value: sql<number>`count(*)::float` })
      .from(leadsTable)
      .where(and(...qualCond));
    return res.json({ total: Number(totalRow?.value ?? 0), qualified: Number(qualRow?.value ?? 0) });
  } catch { return res.json({ total: 0, qualified: 0 }); }
});

statsRouter.get("/mql-sql-ratio", async (req: Request, res: Response) => {
  const tenantId = tid(req);
  if (!tenantId) return res.json({ ratio: 0 });
  if (!requireMarketingModule(req, res)) return;
  try {
    // marketing_lead_scores has no branch_id column — tenant-wide only (noted).
    const [row] = await db
      .select({
        total: sql<number>`count(*)::float`,
        qualified: sql<number>`count(*) filter (where ${marketingLeadScoresTable.isQualified} = true)::float`,
      })
      .from(marketingLeadScoresTable)
      .where(eq(marketingLeadScoresTable.tenantId, tenantId));
    const total = Number(row?.total ?? 0);
    const qualified = Number(row?.qualified ?? 0);
    const ratio = total > 0 ? qualified / total : 0;
    return res.json({ ratio: Math.round(ratio * 10000) / 10000 });
  } catch { return res.json({ ratio: 0 }); }
});

statsRouter.get("/email", async (req: Request, res: Response) => {
  const tenantId = tid(req);
  if (!tenantId) return res.json({ openRate: 0 });
  if (!requireMarketingModule(req, res)) return;
  try {
    // marketing_email_events has no branch_id column — tenant-scoped (noted).
    const [row] = await db
      .select({
        delivered: sql<number>`count(*) filter (where ${marketingEmailEventsTable.eventType} = 'delivered')::float`,
        opened: sql<number>`count(*) filter (where ${marketingEmailEventsTable.eventType} = 'opened')::float`,
      })
      .from(marketingEmailEventsTable)
      .where(eq(marketingEmailEventsTable.tenantId, tenantId));
    const delivered = Number(row?.delivered ?? 0);
    const opened = Number(row?.opened ?? 0);
    const openRate = delivered > 0 ? (opened / delivered) * 100 : 0;
    return res.json({ openRate: Math.round(openRate * 10) / 10 });
  } catch { return res.json({ openRate: 0 }); }
});

statsRouter.get("/spend-vs-revenue", async (req: Request, res: Response) => {
  const tenantId = tid(req);
  if (!tenantId) return res.json({ months: [] });
  if (!requireMarketingModule(req, res)) return;
  try {
    const branchId = branchIdOf(req);
    const bf = branchFilter(branchId);
    const where = bf ? and(eq(marketingCampaignsTable.tenantId, tenantId), bf) : eq(marketingCampaignsTable.tenantId, tenantId);

    const [rows, revenueRows] = await Promise.all([
      db
        .select({
          id: marketingCampaignsTable.id,
          createdAt: marketingCampaignsTable.createdAt,
          spend: sql<number>`coalesce(${marketingCampaignsTable.spent}::numeric, 0)::float`,
        })
        .from(marketingCampaignsTable)
        .where(where),
      fetchCampaignRevenueRows(db, tenantId, { branchId }),
    ]);

    const revenueByCampaign = aggregateCampaignRevenue(revenueRows);
    const byMonth = new Map<string, { spend: number; revenue: number }>();
    for (const campaign of rows) {
      const month = campaign.createdAt
        ? `${campaign.createdAt.getUTCFullYear()}-${String(campaign.createdAt.getUTCMonth() + 1).padStart(2, "0")}`
        : "unknown";
      const bucket = byMonth.get(month) ?? { spend: 0, revenue: 0 };
      bucket.spend += Number(campaign.spend ?? 0);
      bucket.revenue += revenueByCampaign.get(campaign.id)?.attributedRevenue ?? 0;
      byMonth.set(month, bucket);
    }
    const months = [...byMonth.entries()]
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([month, { spend, revenue }]) => ({
        month,
        spend: Math.round(spend * 100) / 100,
        revenue: Math.round(revenue * 100) / 100,
      }));
    return res.json({ months });
  } catch { return res.json({ months: [] }); }
});

statsRouter.get("/channels", async (req: Request, res: Response) => {
  const tenantId = tid(req);
  if (!tenantId) return res.json({ channels: [] });
  if (!requireMarketingModule(req, res)) return;
  try {
    const branchId = branchIdOf(req);
    const cond = [eq(marketingCampaignsTable.tenantId, tenantId)] as Parameters<typeof and>;
    if (branchId) cond.push(or(eq(marketingCampaignsTable.branchId, branchId), isNull(marketingCampaignsTable.branchId)));
    const rows = await db
      .select({
        channel: marketingCampaignsTable.type,
        count: sql<number>`count(*)::float`,
      })
      .from(marketingCampaignsTable)
      .where(and(...cond))
      .groupBy(marketingCampaignsTable.type)
      .orderBy(desc(sql`count(*)`));
    return res.json({ channels: rows.map(r => ({ channel: r.channel, count: Number(r.count) })) });
  } catch { return res.json({ channels: [] }); }
});

statsRouter.get("/lead-sources", async (req: Request, res: Response) => {
  const tenantId = tid(req);
  if (!tenantId) return res.json({ sources: [] });
  if (!requireMarketingModule(req, res)) return;
  try {
    const branchId = branchIdOf(req);
    const cond = [eq(leadsTable.tenantId, tenantId)] as Parameters<typeof and>;
    if (branchId) cond.push(or(eq(leadsTable.branchId, branchId), isNull(leadsTable.branchId)));
    const rows = await db
      .select({
        source: leadsTable.source,
        count: sql<number>`count(*)::float`,
      })
      .from(leadsTable)
      .where(and(...cond))
      .groupBy(leadsTable.source)
      .orderBy(desc(sql`count(*)`));
    return res.json({ sources: rows.map(r => ({ source: r.source ?? "other", count: Number(r.count) })) });
  } catch { return res.json({ sources: [] }); }
});