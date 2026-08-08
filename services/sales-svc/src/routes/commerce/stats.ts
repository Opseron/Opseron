import { Router, Request, Response } from "express";
import { eq, and, sql, desc } from "drizzle-orm";
import { db } from "../../db.js";
import { commerceOrdersTable, commerceOrderLineItemsTable, commerceReturnOrdersTable } from "../../schema/index.js";

export const statsRouter = Router();

const tid = (req: Request) => req.headers["x-tenant-id"] as string;

statsRouter.get("/gmv", async (_req: Request, res: Response) => {
  const tenantId = tid(_req);
  if (!tenantId) return res.json({ gmv: 0 });
  try {
    const [row] = await db
      .select({ total: sql<number>`coalesce(sum(${commerceOrdersTable.total}::numeric), 0)::float` })
      .from(commerceOrdersTable)
      .where(and(eq(commerceOrdersTable.tenantId, tenantId), eq(commerceOrdersTable.status, "confirmed")));
    return res.json({ gmv: Number(row?.total ?? 0), total: Number(row?.total ?? 0) });
  } catch { return res.json({ gmv: 0, total: 0 }); }
});

statsRouter.get("/aov", async (_req: Request, res: Response) => {
  const tenantId = tid(_req);
  if (!tenantId) return res.json({ aov: 0 });
  try {
    const [row] = await db
      .select({
        total: sql<number>`coalesce(sum(${commerceOrdersTable.total}::numeric), 0)::float`,
        count: sql<number>`count(*)::float`,
      })
      .from(commerceOrdersTable)
      .where(and(eq(commerceOrdersTable.tenantId, tenantId), eq(commerceOrdersTable.status, "confirmed")));
    const total = Number(row?.total ?? 0);
    const count = Number(row?.count ?? 0);
    const aov = count > 0 ? total / count : 0;
    return res.json({ aov: Math.round(aov * 100) / 100, value: Math.round(aov * 100) / 100 });
  } catch { return res.json({ aov: 0, value: 0 }); }
});

statsRouter.get("/trend", async (_req: Request, res: Response) => {
  const tenantId = tid(_req);
  if (!tenantId) return res.json([]);
  try {
    const rows = await db
      .select({
        date: sql<string>`to_char(${commerceOrdersTable.createdAt}, 'YYYY-MM')`,
        orders: sql<number>`count(*)::float`,
        value: sql<number>`coalesce(sum(${commerceOrdersTable.total}::numeric), 0)::float`,
      })
      .from(commerceOrdersTable)
      .where(and(eq(commerceOrdersTable.tenantId, tenantId), eq(commerceOrdersTable.status, "confirmed")))
      .groupBy(sql`to_char(${commerceOrdersTable.createdAt}, 'YYYY-MM')`)
      .orderBy(sql`to_char(${commerceOrdersTable.createdAt}, 'YYYY-MM')`);
    return res.json(rows);
  } catch { return res.json([]); }
});

statsRouter.get("/top-products", async (_req: Request, res: Response) => {
  const tenantId = tid(_req);
  if (!tenantId) return res.json([]);
  try {
    const rows = await db
      .select({
        id: commerceOrderLineItemsTable.skuId,
        name: commerceOrderLineItemsTable.description,
        revenue: sql<number>`coalesce(sum(${commerceOrderLineItemsTable.lineTotal}::numeric), 0)::float`,
        units: sql<number>`coalesce(sum(${commerceOrderLineItemsTable.quantity}), 0)::float`,
      })
      .from(commerceOrderLineItemsTable)
      .innerJoin(commerceOrdersTable, eq(commerceOrderLineItemsTable.orderId, commerceOrdersTable.id))
      .where(and(eq(commerceOrdersTable.tenantId, tenantId), eq(commerceOrdersTable.status, "confirmed")))
      .groupBy(commerceOrderLineItemsTable.skuId, commerceOrderLineItemsTable.description)
      .orderBy(desc(sql`coalesce(sum(${commerceOrderLineItemsTable.lineTotal}::numeric), 0)`))
      .limit(10);
    return res.json(rows.map(r => ({ id: r.id, name: r.name, revenue: Number(r.revenue), units: Number(r.units), productName: r.name, totalRevenue: Number(r.revenue), quantity: Number(r.units) })));
  } catch { return res.json([]); }
});

statsRouter.get("/cart-abandonment", async (_req: Request, res: Response) => {
  const tenantId = tid(_req);
  if (!tenantId) return res.json({ rate: 0 });
  try {
    const [row] = await db
      .select({
        total: sql<number>`count(*)::float`,
        abandoned: sql<number>`count(*) filter (where ${commerceOrdersTable.status} = 'draft')::float`,
      })
      .from(commerceOrdersTable)
      .where(eq(commerceOrdersTable.tenantId, tenantId));
    const total = Number(row?.total ?? 0);
    const abandoned = Number(row?.abandoned ?? 0);
    const rate = total > 0 ? (abandoned / total) * 100 : 0;
    return res.json({ rate: Math.round(rate * 10) / 10 });
  } catch { return res.json({ rate: 0 }); }
});

statsRouter.get("/return-rate", async (_req: Request, res: Response) => {
  const tenantId = tid(_req);
  if (!tenantId) return res.json({ rate: 0 });
  try {
    const [orderRow] = await db
      .select({ value: sql<number>`count(*)::float` })
      .from(commerceOrdersTable)
      .where(and(eq(commerceOrdersTable.tenantId, tenantId), eq(commerceOrdersTable.status, "confirmed")));
    const [returnRow] = await db
      .select({ value: sql<number>`count(*)::float` })
      .from(commerceReturnOrdersTable)
      .where(eq(commerceReturnOrdersTable.tenantId, tenantId));
    const orders = Number(orderRow?.value ?? 0);
    const returns = Number(returnRow?.value ?? 0);
    const rate = orders > 0 ? (returns / orders) * 100 : 0;
    return res.json({ rate: Math.round(rate * 10) / 10 });
  } catch { return res.json({ rate: 0 }); }
});
