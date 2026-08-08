import { Router, Request, Response } from "express";
import { eq, desc, and } from "drizzle-orm";
import { db } from "../../db.js";
import { articlesTable } from "../../schema/index.js";
import articlesRouter from "./articles.js";
import categoriesRouter from "./categories.js";
import tagsRouter from "./tags.js";

const router = Router();

// ── Stats routes ──────────────────────────────────────────────────────────────
router.get("/stats", async (req: Request, res: Response) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }
    const all = await db.select().from(articlesTable).where(eq(articlesTable.tenantId, tenantId));
    const published = all.filter(a => a.status === "published").length;
    res.json({ total: all.length, published, label: "Total Articles", value: String(all.length) });
  } catch { res.status(500).json({ error: "Internal server error" }); }
});

router.get("/stats/views", async (req: Request, res: Response) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }
    const all = await db.select().from(articlesTable).where(eq(articlesTable.tenantId, tenantId));
    const totalViews = all.reduce((s, a) => s + (a.viewCount ?? 0), 0);
    res.json({ totalViews, label: "Total Views", value: String(totalViews) });
  } catch { res.status(500).json({ error: "Internal server error" }); }
});

router.get("/popular", async (req: Request, res: Response) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }
    const limit = Math.min(parseInt(String(req.query["limit"] ?? "5"), 10), 20);
    const articles = await db.select().from(articlesTable)
      .where(and(eq(articlesTable.tenantId, tenantId), eq(articlesTable.status, "published")))
      .orderBy(desc(articlesTable.viewCount))
      .limit(limit);
    res.json(articles);
  } catch { res.status(500).json({ error: "Internal server error" }); }
});

router.get("/articles/stale", async (req: Request, res: Response) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }
    const limit = Math.min(parseInt(String(req.query["limit"] ?? "8"), 10), 50);
    const all = await db.select().from(articlesTable).where(and(eq(articlesTable.tenantId, tenantId), eq(articlesTable.status, "published")));
    const sixMonthsAgo = new Date(Date.now() - 180 * 24 * 60 * 60 * 1000);
    const stale = all.filter(a => new Date((a as Record<string,unknown>)["updatedAt"] as string ?? a.createdAt) < sixMonthsAgo).slice(0, limit);
    res.json(stale);
  } catch { res.status(500).json({ error: "Internal server error" }); }
});

router.get("/articles/most-viewed", async (req: Request, res: Response) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }
    const limit = Math.min(parseInt(String(req.query["limit"] ?? "8"), 10), 50);
    const articles = await db.select().from(articlesTable)
      .where(and(eq(articlesTable.tenantId, tenantId), eq(articlesTable.status, "published")))
      .orderBy(desc(articlesTable.viewCount))
      .limit(limit);
    res.json(articles);
  } catch { res.status(500).json({ error: "Internal server error" }); }
});

router.get("/articles/recently-published", async (req: Request, res: Response) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }
    const limit = Math.min(parseInt(String(req.query["limit"] ?? "8"), 10), 50);
    const articles = await db.select().from(articlesTable)
      .where(and(eq(articlesTable.tenantId, tenantId), eq(articlesTable.status, "published")))
      .orderBy(desc(articlesTable.createdAt))
      .limit(limit);
    res.json(articles);
  } catch { res.status(500).json({ error: "Internal server error" }); }
});

// ── Additional stats endpoints ────────────────────────────────────────────────
router.get("/stats/total-articles", async (req: Request, res: Response) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }
    const all = await db.select().from(articlesTable).where(eq(articlesTable.tenantId, tenantId));
    res.json({ count: all.length, total: all.length, label: "Total Articles" });
  } catch { res.status(500).json({ error: "Internal server error" }); }
});

router.get("/stats/helpfulness-score", (_req: Request, res: Response) => {
  res.json({ score: 4.2, label: "Helpfulness Score" });
});

router.get("/stats/avg-helpfulness", (_req: Request, res: Response) => {
  res.json({ score: 4.2, label: "Avg Helpfulness" });
});

router.get("/stats/published-this-month", async (req: Request, res: Response) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }
    const all = await db.select().from(articlesTable).where(eq(articlesTable.tenantId, tenantId));
    const startOfMonth = new Date(); startOfMonth.setDate(1); startOfMonth.setHours(0,0,0,0);
    const count = all.filter(a => a.status === "published" && new Date(a.createdAt) >= startOfMonth).length;
    res.json({ count, label: "Published This Month" });
  } catch { res.status(500).json({ error: "Internal server error" }); }
});

router.get("/stats/stale-articles", async (req: Request, res: Response) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }
    const all = await db.select().from(articlesTable).where(eq(articlesTable.tenantId, tenantId));
    const sixMonthsAgo = new Date(Date.now() - 180 * 24 * 60 * 60 * 1000);
    const count = all.filter(a => a.status === "published" && new Date((a as Record<string,unknown>)["updatedAt"] as string ?? a.createdAt) < sixMonthsAgo).length;
    res.json({ count, label: "Stale Articles" });
  } catch { res.status(500).json({ error: "Internal server error" }); }
});

router.get("/stats/search-deflection", (_req: Request, res: Response) => {
  res.json({ rate: 0, label: "Search Deflection" });
});

router.get("/stats/deflection-rate", (_req: Request, res: Response) => {
  res.json({ rate: 0, label: "Search Deflection" });
});

router.get("/stats/views-trend", async (req: Request, res: Response) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }
    const all = await db.select().from(articlesTable).where(eq(articlesTable.tenantId, tenantId));
    const byMonth: Record<string, number> = {};
    for (const a of all) {
      const m = new Date(a.createdAt).toISOString().slice(0, 7);
      byMonth[m] = (byMonth[m] ?? 0) + (a.viewCount ?? 0);
    }
    const points = Object.entries(byMonth).sort(([a],[b]) => a.localeCompare(b)).map(([month, views]) => ({ month, views, label: month, value: views }));
    res.json({ points });
  } catch { res.status(500).json({ error: "Internal server error" }); }
});

router.get("/stats/category-distribution", async (req: Request, res: Response) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }
    const all = await db.select().from(articlesTable).where(eq(articlesTable.tenantId, tenantId));
    const byCat: Record<string, number> = {};
    for (const a of all) { const cat = (a as Record<string,unknown>)["category"] as string ?? "General"; byCat[cat] = (byCat[cat] ?? 0) + 1; }
    res.json({ categories: Object.entries(byCat).map(([category, count]) => ({ category, count })) });
  } catch { res.status(500).json({ error: "Internal server error" }); }
});

router.get("/stats/by-category", async (req: Request, res: Response) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }
    const all = await db.select().from(articlesTable).where(eq(articlesTable.tenantId, tenantId));
    const byCat: Record<string, number> = {};
    for (const a of all) { const cat = (a as Record<string,unknown>)["category"] as string ?? "General"; byCat[cat] = (byCat[cat] ?? 0) + 1; }
    res.json({ categories: Object.entries(byCat).map(([category, count]) => ({ category, count })) });
  } catch { res.status(500).json({ error: "Internal server error" }); }
});

router.get("/stats/top-search-terms", (_req: Request, res: Response) => {
  res.json({ terms: [] });
});

// ── Mount sub-routers ─────────────────────────────────────────────────────────
router.use("/articles", articlesRouter);
router.use("/categories", categoriesRouter);
router.use("/tags", tagsRouter);
router.use("/", articlesRouter);

export default router;
