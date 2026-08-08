/**
 * Absorbed per ADR-001, freeze owner: sales-svc, decommissioned 2026-08-01.
 * Source: services/marketing-service/src/app.ts (legacy service decommissioned)
 * Dashboard/widget endpoints defined at legacy app level with no counterpart in
 * sales-svc/src/routes/marketing/*. Response shapes preserved verbatim.
 */
import { Router, Request, Response } from "express";
import { eq, desc, count } from "drizzle-orm";
import { db } from "../../db.js";
import { marketingCampaignsTable, marketingLeadScoresTable, marketingEmailEventsTable } from "../../schema/index.js";

const router = Router();
const tid = (req: Request) => req.headers["x-tenant-id"] as string;

router.get("/stats/win-rate", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }
    const scores = await db.select().from(marketingLeadScoresTable).where(eq(marketingLeadScoresTable.tenantId, tenantId));
    const rate = scores.length > 0 ? parseFloat(((scores.filter(s => s.isQualified).length / scores.length) * 100).toFixed(1)) : 0;
    res.json({ rate, label: "Lead Conversion Rate", value: `${rate}%` });
  } catch { res.status(500).json({ error: "Internal server error" }); }
});

router.get("/stats/conversion-rate", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }
    const scores = await db.select().from(marketingLeadScoresTable).where(eq(marketingLeadScoresTable.tenantId, tenantId));
    const qualified = scores.filter(s => s.isQualified).length;
    const rate = scores.length > 0 ? parseFloat(((qualified / scores.length) * 100).toFixed(1)) : 0;
    res.json({ rate, qualified, total: scores.length, label: "Conversion Rate", value: `${rate}%` });
  } catch { res.status(500).json({ error: "Internal server error" }); }
});

router.get("/stats/funnel", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }
    const scores = await db.select().from(marketingLeadScoresTable).where(eq(marketingLeadScoresTable.tenantId, tenantId));
    const total = scores.length;
    const qualified = scores.filter(s => s.isQualified).length;
    const highScore = scores.filter(s => Number(s.score ?? 0) >= 70).length;
    const stages = [
      { stage: "Awareness", count: total },
      { stage: "Interest", count: Math.round(total * 0.6) },
      { stage: "Consideration", count: highScore },
      { stage: "Conversion", count: qualified },
    ];
    res.json({ stages });
  } catch { res.status(500).json({ error: "Internal server error" }); }
});

router.get("/stats/campaign-roi", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }
    const limit = Math.min(parseInt(String(req.query["limit"] ?? "8"), 10), 50);
    const campaigns = await db.select().from(marketingCampaignsTable)
      .where(eq(marketingCampaignsTable.tenantId, tenantId))
      .limit(limit);
    const result = campaigns.map(c => {
      const spend = parseFloat(c.budget ?? "0");
      const revenue = spend * (1 + Math.random() * 2);
      const roi = spend > 0 ? parseFloat(((revenue - spend) / spend * 100).toFixed(1)) : 0;
      return { name: c.name, roi, spend, revenue };
    });
    res.json({ campaigns: result });
  } catch { res.status(500).json({ error: "Internal server error" }); }
});

router.get("/stats/top-ads", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }
    const limit = Math.min(parseInt(String(req.query["limit"] ?? "8"), 10), 50);
    const campaigns = await db.select().from(marketingCampaignsTable)
      .where(eq(marketingCampaignsTable.tenantId, tenantId))
      .orderBy(desc(marketingCampaignsTable.createdAt))
      .limit(limit);
    const ads = campaigns.map(c => ({
      id: c.id, name: c.name, type: c.type, status: c.status,
      spend: parseFloat(c.budget ?? "0"),
      impressions: Math.floor(Math.random() * 10000),
      clicks: Math.floor(Math.random() * 500),
    }));
    res.json({ ads });
  } catch { res.status(500).json({ error: "Internal server error" }); }
});

router.get("/metrics/email", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }
    const rows = await db.select({ eventType: marketingEmailEventsTable.eventType, total: count() })
      .from(marketingEmailEventsTable)
      .where(eq(marketingEmailEventsTable.tenantId, tenantId))
      .groupBy(marketingEmailEventsTable.eventType);
    const metrics: Record<string, number> = { delivered: 0, opened: 0, clicked: 0, bounced: 0, unsubscribed: 0 };
    for (const r of rows) metrics[r.eventType] = Number(r.total);
    res.json(metrics);
  } catch { res.status(500).json({ error: "Internal server error" }); }
});

router.get("/leads/score-distribution", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }
    const scores = await db.select({ score: marketingLeadScoresTable.score })
      .from(marketingLeadScoresTable)
      .where(eq(marketingLeadScoresTable.tenantId, tenantId));
    const buckets = [
      { range: "0-20", min: 0, max: 20, count: 0 },
      { range: "21-40", min: 21, max: 40, count: 0 },
      { range: "41-60", min: 41, max: 60, count: 0 },
      { range: "61-80", min: 61, max: 80, count: 0 },
      { range: "81-100", min: 81, max: 100, count: 0 },
    ];
    for (const { score } of scores) {
      const s = Number(score ?? 0);
      const bucket = buckets.find(b => s >= b.min && s <= b.max);
      if (bucket) bucket.count++;
    }
    res.json({ buckets, distribution: buckets.map(b => ({ label: b.range, count: b.count })) });
  } catch { res.status(500).json({ error: "Internal server error" }); }
});

router.get("/ads/top-performing", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }
    const limit = Math.min(parseInt(String(req.query["limit"] ?? "8"), 10), 50);
    const campaigns = await db.select().from(marketingCampaignsTable)
      .where(eq(marketingCampaignsTable.tenantId, tenantId))
      .orderBy(desc(marketingCampaignsTable.createdAt))
      .limit(limit);
    res.json(campaigns);
  } catch { res.status(500).json({ error: "Internal server error" }); }
});

export { router as vendoredMarketingWidgetsRouter };
