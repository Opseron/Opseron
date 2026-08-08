import { Router, Request, Response } from "express";
import { eq, and, sql, desc, or, isNull } from "drizzle-orm";
import { db } from "../../db.js";
import { opportunitiesTable, leadsTable } from "../../schema/index.js";
import { hasModuleAccess } from "@Opseron/shared/middleware/requirePermission.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";

export const statsRouter = Router();

const tid = (req: Request) => req.headers["x-tenant-id"] as string;

/**
 * Permission gate (mirrors marketing/stats.ts): every CRM reports endpoint is
 * module-scoped. admin/super_admin bypass; everyone else needs "crm" in
 * x-module-roles (fail-closed). 403 when denied.
 */
function requireCrmModule(req: Request, res: Response): boolean {
  const role = req.headers["x-user-role"] as string | undefined;
  if (hasModuleAccess(req.headers["x-module-roles"] as string | undefined, "crm", role)) return true;
  errorResponse(res, 403, "FORBIDDEN", "crm module access required");
  return false;
}

const branchIdOf = (req: Request): string | null => {
  const branchId = req.headers["x-branch-id"];
  return !branchId || Array.isArray(branchId) ? null : branchId;
};

/** Branch isolation: `branch_id = X OR branch_id IS NULL` (NULL = tenant-global). */
const branchFilter = (branchId: string | null): ReturnType<typeof or> | null =>
  branchId ? or(eq(opportunitiesTable.branchId, branchId), isNull(opportunitiesTable.branchId)) : null;
const leadBranch = (branchId: string | null): ReturnType<typeof or> | null =>
  branchId ? or(eq(leadsTable.branchId, branchId), isNull(leadsTable.branchId)) : null;

statsRouter.get("/revenue", async (req: Request, res: Response) => {
  if (!requireCrmModule(req, res)) return;
  const tenantId = tid(req);
  if (!tenantId) return res.json({ total: 0, growthRate: 0 });
  const bf = branchFilter(branchIdOf(req));
  try {
    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const prevMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const conds = (start: Date, end?: Date) => {
      const c = [eq(opportunitiesTable.tenantId, tenantId), eq(opportunitiesTable.stage, "closed_won"), sql`${opportunitiesTable.createdAt} >= ${start}`] as Parameters<typeof and>;
      if (end) c.push(sql`${opportunitiesTable.createdAt} < ${end}`);
      if (bf) c.push(bf);
      return and(...c);
    };
    const [row] = await db
      .select({
        total: sql<number>`coalesce(sum(${opportunitiesTable.estimatedValue}::numeric), 0)::float`,
      })
      .from(opportunitiesTable)
      .where(conds(monthStart));
    const [prevRow] = await db
      .select({
        total: sql<number>`coalesce(sum(${opportunitiesTable.estimatedValue}::numeric), 0)::float`,
      })
      .from(opportunitiesTable)
      .where(conds(prevMonthStart, monthStart));
    const current = Number(row?.total ?? 0);
    const previous = Number(prevRow?.total ?? 0);
    const growthRate = previous > 0 ? ((current - previous) / previous) * 100 : 0;
    return res.json({ total: current, growthRate: Math.round(growthRate * 10) / 10 });
  } catch { return res.json({ total: 0, growthRate: 0 }); }
});

statsRouter.get("/closed-deals", async (req: Request, res: Response) => {
  if (!requireCrmModule(req, res)) return;
  const tenantId = tid(req);
  if (!tenantId) return res.json({ count: 0, total: 0 });
  const bf = branchFilter(branchIdOf(req));
  try {
    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const conds = [eq(opportunitiesTable.tenantId, tenantId), eq(opportunitiesTable.stage, "closed_won"), sql`${opportunitiesTable.createdAt} >= ${monthStart}`] as Parameters<typeof and>;
    if (bf) conds.push(bf);
    const [row] = await db
      .select({
        count: sql<number>`count(*)::float`,
        total: sql<number>`coalesce(sum(${opportunitiesTable.estimatedValue}::numeric), 0)::float`,
      })
      .from(opportunitiesTable)
      .where(and(...conds));
    return res.json({ count: Number(row?.count ?? 0), total: Number(row?.total ?? 0) });
  } catch { return res.json({ count: 0, total: 0 }); }
});

statsRouter.get("/pipeline", async (req: Request, res: Response) => {
  if (!requireCrmModule(req, res)) return;
  const tenantId = tid(req);
  if (!tenantId) return res.json({ totalValue: 0, pipelineValue: 0 });
  const bf = branchFilter(branchIdOf(req));
  try {
    const conds = [eq(opportunitiesTable.tenantId, tenantId), sql`${opportunitiesTable.stage} in ('prospect', 'qualification', 'proposal', 'negotiation')`] as Parameters<typeof and>;
    if (bf) conds.push(bf);
    const [row] = await db
      .select({
        value: sql<number>`coalesce(sum(${opportunitiesTable.estimatedValue}::numeric), 0)::float`,
      })
      .from(opportunitiesTable)
      .where(and(...conds));
    return res.json({ totalValue: Number(row?.value ?? 0), pipelineValue: Number(row?.value ?? 0) });
  } catch { return res.json({ totalValue: 0, pipelineValue: 0 }); }
});

statsRouter.get("/revenue-forecast", async (req: Request, res: Response) => {
  if (!requireCrmModule(req, res)) return;
  const tenantId = tid(req);
  if (!tenantId) return res.json({ months: [] });
  const bf = branchFilter(branchIdOf(req));
  try {
    const conds = [eq(opportunitiesTable.tenantId, tenantId)] as Parameters<typeof and>;
    if (bf) conds.push(bf);
    const rows = await db
      .select({
        month: sql<string>`to_char(${opportunitiesTable.createdAt}, 'YYYY-MM')`,
        forecast: sql<number>`coalesce(sum(${opportunitiesTable.estimatedValue}::numeric), 0)::float`,
        actual: sql<number>`coalesce(sum(case when ${opportunitiesTable.stage} = 'closed_won' then ${opportunitiesTable.estimatedValue}::numeric else 0 end), 0)::float`,
      })
      .from(opportunitiesTable)
      .where(and(...conds))
      .groupBy(sql`to_char(${opportunitiesTable.createdAt}, 'YYYY-MM')`)
      .orderBy(sql`to_char(${opportunitiesTable.createdAt}, 'YYYY-MM')`);
    return res.json({ months: rows.map(r => ({ month: r.month, forecast: Number(r.forecast), actual: Number(r.actual) })) });
  } catch { return res.json({ months: [] }); }
});

statsRouter.get("/win-rate", async (req: Request, res: Response) => {
  if (!requireCrmModule(req, res)) return;
  const tenantId = tid(req);
  if (!tenantId) return res.json({ rate: 0 });
  const bf = branchFilter(branchIdOf(req));
  try {
    const conds = [eq(opportunitiesTable.tenantId, tenantId)] as Parameters<typeof and>;
    if (bf) conds.push(bf);
    const [row] = await db
      .select({
        won: sql<number>`count(*) filter (where ${opportunitiesTable.stage} = 'closed_won')::float`,
        lost: sql<number>`count(*) filter (where ${opportunitiesTable.stage} = 'closed_lost')::float`,
      })
      .from(opportunitiesTable)
      .where(and(...conds));
    const won = Number(row?.won ?? 0);
    const lost = Number(row?.lost ?? 0);
    const total = won + lost;
    const rate = total > 0 ? (won / total) * 100 : 0;
    return res.json({ rate: Math.round(rate * 10) / 10, won });
  } catch { return res.json({ rate: 0, won: 0 }); }
});

statsRouter.get("/deal-stages", async (req: Request, res: Response) => {
  if (!requireCrmModule(req, res)) return;
  const tenantId = tid(req);
  if (!tenantId) return res.json({ stages: [] });
  const bf = branchFilter(branchIdOf(req));
  try {
    const conds = [eq(opportunitiesTable.tenantId, tenantId)] as Parameters<typeof and>;
    if (bf) conds.push(bf);
    const rows = await db
      .select({
        stage: opportunitiesTable.stage,
        count: sql<number>`count(*)::float`,
      })
      .from(opportunitiesTable)
      .where(and(...conds))
      .groupBy(opportunitiesTable.stage)
      .orderBy(desc(sql`count(*)`));
    return res.json({ stages: rows.map(r => ({ stage: r.stage, count: Number(r.count) })) });
  } catch { return res.json({ stages: [] }); }
});

statsRouter.get("/lead-sources", async (req: Request, res: Response) => {
  if (!requireCrmModule(req, res)) return;
  const tenantId = tid(req);
  if (!tenantId) return res.json({ sources: [] });
  const bf = leadBranch(branchIdOf(req));
  try {
    const conds = [eq(leadsTable.tenantId, tenantId)] as Parameters<typeof and>;
    if (bf) conds.push(bf);
    const rows = await db
      .select({
        source: leadsTable.source,
        count: sql<number>`count(*)::float`,
      })
      .from(leadsTable)
      .where(and(...conds))
      .groupBy(leadsTable.source)
      .orderBy(desc(sql`count(*)`));
    return res.json({ sources: rows.map(r => ({ source: r.source ?? "other", count: Number(r.count) })) });
  } catch { return res.json({ sources: [] }); }
});

statsRouter.get("/revenue-trend", async (req: Request, res: Response) => {
  if (!requireCrmModule(req, res)) return;
  const tenantId = tid(req);
  if (!tenantId) return res.json([]);
  const bf = branchFilter(branchIdOf(req));
  try {
    const conds = [eq(opportunitiesTable.tenantId, tenantId), eq(opportunitiesTable.stage, "closed_won")] as Parameters<typeof and>;
    if (bf) conds.push(bf);
    const rows = await db
      .select({
        month: sql<string>`to_char(${opportunitiesTable.createdAt}, 'YYYY-MM')`,
        revenue: sql<number>`coalesce(sum(${opportunitiesTable.estimatedValue}::numeric), 0)::float`,
        value: sql<number>`coalesce(sum(${opportunitiesTable.estimatedValue}::numeric), 0)::float`,
      })
      .from(opportunitiesTable)
      .where(and(...conds))
      .groupBy(sql`to_char(${opportunitiesTable.createdAt}, 'YYYY-MM')`)
      .orderBy(sql`to_char(${opportunitiesTable.createdAt}, 'YYYY-MM')`);
    return res.json(rows.map(r => ({ month: r.month, label: r.month, value: Number(r.value), revenue: Number(r.revenue) })));
  } catch { return res.json([]); }
});