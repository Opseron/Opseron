import { Router, Request, Response } from "express";
import { eq, and, sql, desc } from "drizzle-orm";
import { db } from "../../db.js";
import { catalogProductsTable, catalogSkusTable } from "../../schema/index.js";

export const statsRouter = Router();

const tid = (req: Request) => req.headers["x-tenant-id"] as string;

statsRouter.get("/new-this-month", async (_req: Request, res: Response) => {
  const tenantId = tid(_req);
  if (!tenantId) return res.json({ count: 0 });
  try {
    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const [row] = await db
      .select({ value: sql<number>`count(*)::float` })
      .from(catalogProductsTable)
      .where(and(eq(catalogProductsTable.tenantId, tenantId), sql`${catalogProductsTable.createdAt} >= ${monthStart}`));
    return res.json({ count: Number(row?.value ?? 0) });
  } catch { return res.json({ count: 0 }); }
});

statsRouter.get("/total-products", async (_req: Request, res: Response) => {
  const tenantId = tid(_req);
  if (!tenantId) return res.json({ count: 0 });
  try {
    const [row] = await db
      .select({ value: sql<number>`count(*)::float` })
      .from(catalogProductsTable)
      .where(eq(catalogProductsTable.tenantId, tenantId));
    return res.json({ count: Number(row?.value ?? 0) });
  } catch { return res.json({ count: 0 }); }
});

statsRouter.get("/active-listings", async (_req: Request, res: Response) => {
  const tenantId = tid(_req);
  if (!tenantId) return res.json({ count: 0 });
  try {
    const [row] = await db
      .select({ value: sql<number>`count(*)::float` })
      .from(catalogProductsTable)
      .where(and(eq(catalogProductsTable.tenantId, tenantId), eq(catalogProductsTable.isActive, true)));
    return res.json({ count: Number(row?.value ?? 0) });
  } catch { return res.json({ count: 0 }); }
});

statsRouter.get("/out-of-stock", async (_req: Request, res: Response) => {
  const tenantId = tid(_req);
  if (!tenantId) return res.json({ count: 0 });
  try {
    const [row] = await db
      .select({ value: sql<number>`count(*)::float` })
      .from(catalogSkusTable)
      .where(and(eq(catalogSkusTable.tenantId, tenantId), eq(catalogSkusTable.stockStatus, "out_of_stock")));
    return res.json({ count: Number(row?.value ?? 0) });
  } catch { return res.json({ count: 0 }); }
});

statsRouter.get("/by-category", async (_req: Request, res: Response) => {
  const tenantId = tid(_req);
  if (!tenantId) return res.json({ categories: [] });
  try {
    const rows = await db
      .select({
        category: catalogProductsTable.category,
        count: sql<number>`count(*)::float`,
      })
      .from(catalogProductsTable)
      .where(eq(catalogProductsTable.tenantId, tenantId))
      .groupBy(catalogProductsTable.category)
      .orderBy(desc(sql`count(*)`));
    return res.json({ categories: rows.map(r => ({ category: r.category ?? "uncategorized", count: Number(r.count) })) });
  } catch { return res.json({ categories: [] }); }
});
