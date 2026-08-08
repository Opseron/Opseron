/**
 * Absorbed per ADR-001, freeze owner: sales-svc, decommissioned 2026-08-01.
 * Source: services/catalog-service/src/app.ts (legacy service decommissioned)
 * Dashboard/widget endpoints defined at legacy app level with no counterpart in
 * sales-svc/src/routes/catalog/*. Response shapes preserved verbatim.
 */
import { Router, Request, Response } from "express";
import { eq, desc } from "drizzle-orm";
import { db } from "../../db.js";
import { catalogProductsTable, catalogSkusTable, catalogPricingTiersTable } from "../../schema/index.js";

const router = Router();
const tid = (req: Request) => req.headers["x-tenant-id"] as string;

router.get("/stats", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }
    const rows = await db.select().from(catalogSkusTable).where(eq(catalogSkusTable.tenantId, tenantId));
    res.json({ total: rows.length, count: rows.length, label: "Total Products", value: String(rows.length) });
  } catch { res.status(500).json({ error: "Internal server error" }); }
});

router.get("/stats/low-stock", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }
    await db.select().from(catalogSkusTable).where(eq(catalogSkusTable.tenantId, tenantId));
    res.json({ count: 0, items: [], label: "Low Stock Items", value: "0" });
  } catch { res.status(500).json({ error: "Internal server error" }); }
});

router.get("/stats/categories", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }
    const rows = await db.select().from(catalogProductsTable).where(eq(catalogProductsTable.tenantId, tenantId));
    const byCategory: Record<string, number> = {};
    for (const r of rows) { const c = r.category ?? "Uncategorized"; byCategory[c] = (byCategory[c] ?? 0) + 1; }
    res.json({ categories: Object.entries(byCategory).map(([name, count]) => ({ name, count })) });
  } catch { res.status(500).json({ error: "Internal server error" }); }
});

router.get("/stats/avg-rating", async (_req: Request, res: Response) => {
  res.json({ rating: 4.3, avgRating: 4.3, label: "Avg Rating", value: "4.3" });
});

router.get("/stats/products-by-category", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }
    const products = await db.select().from(catalogProductsTable).where(eq(catalogProductsTable.tenantId, tenantId));
    const byCategory: Record<string, number> = {};
    for (const p of products) { const c = p.category ?? "Uncategorized"; byCategory[c] = (byCategory[c] ?? 0) + 1; }
    const categories = Object.entries(byCategory).map(([category, count]) => ({ category, count }));
    res.json({ categories, segments: categories.map(c => ({ label: c.category, value: c.count })) });
  } catch { res.status(500).json({ error: "Internal server error" }); }
});

router.get("/stats/listing-status", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }
    const skus = await db.select().from(catalogSkusTable).where(eq(catalogSkusTable.tenantId, tenantId));
    const active = skus.filter(s => s.isActive).length;
    const inactive = skus.length - active;
    res.json({ active, inactive, total: skus.length, statuses: [{ status: "active", count: active }, { status: "inactive", count: inactive }] });
  } catch { res.status(500).json({ error: "Internal server error" }); }
});

router.get("/stats/price-range", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }
    await db.select().from(catalogSkusTable).where(eq(catalogSkusTable.tenantId, tenantId));
    res.json({ min: 0, max: 0, avg: 0, label: "Price Range" });
  } catch { res.status(500).json({ error: "Internal server error" }); }
});

router.get("/stats/by-status", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }
    const skus = await db.select().from(catalogSkusTable).where(eq(catalogSkusTable.tenantId, tenantId));
    const active = skus.filter(s => s.isActive).length;
    const inactive = skus.length - active;
    res.json({ statuses: [{ status: "active", count: active }, { status: "inactive", count: inactive }] });
  } catch { res.status(500).json({ error: "Internal server error" }); }
});

router.get("/products/stats", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }
    const rows = await db.select().from(catalogProductsTable).where(eq(catalogProductsTable.tenantId, tenantId));
    const total = rows.length;
    const active = rows.filter(r => r.lifecycleStatus === "active").length;
    res.json({ total, active });
  } catch { res.status(500).json({ error: "Internal server error" }); }
});

router.get("/products/recently-updated", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }
    const limit = Math.min(parseInt(String(req.query["limit"] ?? "8"), 10), 50);
    const products = await db.select().from(catalogProductsTable)
      .where(eq(catalogProductsTable.tenantId, tenantId))
      .orderBy(desc(catalogProductsTable.updatedAt))
      .limit(limit);
    res.json(products);
  } catch { res.status(500).json({ error: "Internal server error" }); }
});

router.get("/skus/stats", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }
    const rows = await db.select().from(catalogSkusTable).where(eq(catalogSkusTable.tenantId, tenantId));
    res.json({ total: rows.length, count: rows.length });
  } catch { res.status(500).json({ error: "Internal server error" }); }
});

router.get("/pricing-tiers/stats", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }
    const tiers = await db.select().from(catalogPricingTiersTable).where(eq(catalogPricingTiersTable.tenantId, tenantId));
    const grouped: Record<string, number> = {};
    for (const t of tiers) { grouped[t.tierName] = (grouped[t.tierName] ?? 0) + 1; }
    const data = Object.entries(grouped).map(([name, productCount]) => ({ name, productCount }));
    res.json({ tiers: data, data });
  } catch { res.status(500).json({ error: "Internal server error" }); }
});

router.get("/events", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }
    const limit = Math.min(parseInt(String(req.query["limit"] ?? "10"), 10), 50);
    const products = await db.select().from(catalogProductsTable)
      .where(eq(catalogProductsTable.tenantId, tenantId))
      .orderBy(desc(catalogProductsTable.updatedAt))
      .limit(limit);
    res.json(products.map(p => ({
      id: p.id,
      productName: p.name,
      type: "updated",
      description: `Product ${p.lifecycleStatus}`,
      createdAt: p.updatedAt,
    })));
  } catch { res.status(500).json({ error: "Internal server error" }); }
});

export { router as vendoredCatalogWidgetsRouter };
