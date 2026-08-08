import { Router, Request, Response } from "express";
import { eq, and, sql, desc } from "drizzle-orm";
import { db } from "../../db.js";
import { quotationsTable } from "../../schema/index.js";

export const statsRouter = Router();

const tid = (req: Request) => req.headers["x-tenant-id"] as string;

statsRouter.get("/open", async (_req: Request, res: Response) => {
  const tenantId = tid(_req);
  if (!tenantId) return res.json({ count: 0 });
  try {
    const [row] = await db
      .select({ value: sql<number>`count(*)::float` })
      .from(quotationsTable)
      .where(and(eq(quotationsTable.tenantId, tenantId), sql`${quotationsTable.status} not in ('accepted', 'rejected', 'expired')`));
    return res.json({ count: Number(row?.value ?? 0) });
  } catch { return res.json({ count: 0 }); }
});

statsRouter.get("/sent-today", async (_req: Request, res: Response) => {
  const tenantId = tid(_req);
  if (!tenantId) return res.json({ count: 0 });
  try {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const [row] = await db
      .select({ value: sql<number>`count(*)::float` })
      .from(quotationsTable)
      .where(and(eq(quotationsTable.tenantId, tenantId), sql`${quotationsTable.sentAt} >= ${today}`));
    return res.json({ count: Number(row?.value ?? 0) });
  } catch { return res.json({ count: 0 }); }
});

statsRouter.get("/avg-value", async (_req: Request, res: Response) => {
  const tenantId = tid(_req);
  if (!tenantId) return res.json({ avgValue: 0 });
  try {
    const [row] = await db
      .select({
        total: sql<number>`coalesce(sum(${quotationsTable.total}::numeric), 0)::float`,
        count: sql<number>`count(*)::float`,
      })
      .from(quotationsTable)
      .where(eq(quotationsTable.tenantId, tenantId));
    const total = Number(row?.total ?? 0);
    const count = Number(row?.count ?? 0);
    const avgValue = count > 0 ? total / count : 0;
    return res.json({ avgValue: Math.round(avgValue * 100) / 100 });
  } catch { return res.json({ avgValue: 0 }); }
});

statsRouter.get("/by-stage", async (_req: Request, res: Response) => {
  const tenantId = tid(_req);
  if (!tenantId) return res.json({ stages: [] });
  try {
    const rows = await db
      .select({
        stage: quotationsTable.status,
        count: sql<number>`count(*)::float`,
      })
      .from(quotationsTable)
      .where(eq(quotationsTable.tenantId, tenantId))
      .groupBy(quotationsTable.status)
      .orderBy(desc(sql`count(*)`));
    return res.json({ stages: rows.map(r => ({ stage: r.stage, count: Number(r.count) })) });
  } catch { return res.json({ stages: [] }); }
});

statsRouter.get("/win-rate", async (_req: Request, res: Response) => {
  const tenantId = tid(_req);
  if (!tenantId) return res.json({ rate: 0, won: 0 });
  try {
    const [row] = await db
      .select({
        won: sql<number>`count(*) filter (where ${quotationsTable.status} = 'accepted')::float`,
        decided: sql<number>`count(*) filter (where ${quotationsTable.status} in ('accepted', 'rejected', 'expired'))::float`,
      })
      .from(quotationsTable)
      .where(eq(quotationsTable.tenantId, tenantId));
    const won = Number(row?.won ?? 0);
    const decided = Number(row?.decided ?? 0);
    const rate = decided > 0 ? (won / decided) * 100 : 0;
    return res.json({ rate: Math.round(rate * 10) / 10, won });
  } catch { return res.json({ rate: 0, won: 0 }); }
});

statsRouter.get("/value-trend", async (_req: Request, res: Response) => {
  const tenantId = tid(_req);
  if (!tenantId) return res.json([]);
  try {
    const rows = await db
      .select({
        month: sql<string>`to_char(${quotationsTable.createdAt}, 'YYYY-MM')`,
        total: sql<number>`coalesce(sum(${quotationsTable.total}::numeric), 0)::float`,
        value: sql<number>`coalesce(sum(${quotationsTable.total}::numeric), 0)::float`,
      })
      .from(quotationsTable)
      .where(eq(quotationsTable.tenantId, tenantId))
      .groupBy(sql`to_char(${quotationsTable.createdAt}, 'YYYY-MM')`)
      .orderBy(sql`to_char(${quotationsTable.createdAt}, 'YYYY-MM')`);
    return res.json(rows.map(r => ({ month: r.month, label: r.month, value: Number(r.value), total: Number(r.total) })));
  } catch { return res.json([]); }
});

statsRouter.get("/expiring-soon", async (_req: Request, res: Response) => {
  const tenantId = tid(_req);
  if (!tenantId) return res.json({ count: 0 });
  try {
    const sevenDays = new Date(Date.now() + 7 * 86400000);
    const [row] = await db
      .select({ value: sql<number>`count(*)::float` })
      .from(quotationsTable)
      .where(and(eq(quotationsTable.tenantId, tenantId), eq(quotationsTable.status, "sent"), sql`${quotationsTable.validUntil} is not null`, sql`${quotationsTable.validUntil} <= ${sevenDays}`));
    return res.json({ count: Number(row?.value ?? 0) });
  } catch { return res.json({ count: 0 }); }
});
