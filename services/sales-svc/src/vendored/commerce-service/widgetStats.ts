/**
 * Absorbed per ADR-001, freeze owner: sales-svc, decommissioned 2026-08-01.
 * Source: services/commerce-service/src/app.ts (legacy service decommissioned)
 * Dashboard/widget endpoints defined at legacy app level with no counterpart in
 * sales-svc/src/routes/commerce/*. Response shapes preserved verbatim.
 */
import { Router, Request, Response } from "express";
import { eq } from "drizzle-orm";
import { db } from "../../db.js";
import { commerceOrdersTable, commerceInvoicesTable } from "../../schema/index.js";

const router = Router();
const tid = (req: Request) => req.headers["x-tenant-id"] as string;

router.get("/stats", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const all = await db.select().from(commerceOrdersTable).where(eq(commerceOrdersTable.tenantId, tenantId));
    const todayOrders = all.filter(o => o.createdAt && new Date(o.createdAt) >= today).length;
    res.json({ total: all.length, todayOrders, label: "Orders Today", value: String(todayOrders) });
  } catch { res.status(500).json({ error: "Internal server error" }); }
});

router.get("/stats/revenue", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }
    const invoices = await db.select().from(commerceInvoicesTable).where(eq(commerceInvoicesTable.tenantId, tenantId));
    const total = invoices.filter(i => i.status === "paid").reduce((s, i) => s + parseFloat(i.total ?? "0"), 0);
    res.json({ total, label: "Total Revenue", value: String(total), currency: "USD" });
  } catch { res.status(500).json({ error: "Internal server error" }); }
});

router.get("/stats/orders-today", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const all = await db.select().from(commerceOrdersTable).where(eq(commerceOrdersTable.tenantId, tenantId));
    const count = all.filter(o => o.createdAt && new Date(o.createdAt) >= today).length;
    res.json({ count, total: count, label: "Orders Today" });
  } catch { res.status(500).json({ error: "Internal server error" }); }
});

router.get("/stats/avg-order-value", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }
    const orders = await db.select().from(commerceOrdersTable).where(eq(commerceOrdersTable.tenantId, tenantId));
    const confirmed = orders.filter(o => o.status !== "cancelled");
    const aov = confirmed.length > 0 ? confirmed.reduce((s, o) => s + parseFloat(o.total ?? "0"), 0) / confirmed.length : 0;
    res.json({ value: parseFloat(aov.toFixed(2)), aov: parseFloat(aov.toFixed(2)), label: "Avg Order Value" });
  } catch { res.status(500).json({ error: "Internal server error" }); }
});

router.get("/stats/revenue-by-channel", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }
    const orders = await db.select().from(commerceOrdersTable).where(eq(commerceOrdersTable.tenantId, tenantId));
    const byChannel: Record<string, number> = {};
    for (const o of orders.filter(o => o.status !== "cancelled")) {
      const ch = (o as Record<string, unknown>)["channel"] as string ?? "direct";
      byChannel[ch] = (byChannel[ch] ?? 0) + parseFloat(o.total ?? "0");
    }
    const channels = Object.entries(byChannel).map(([channel, revenue]) => ({ channel, revenue: parseFloat(revenue.toFixed(2)) }));
    if (channels.length === 0) channels.push({ channel: "direct", revenue: 0 });
    res.json({ channels });
  } catch { res.status(500).json({ error: "Internal server error" }); }
});

router.get("/stats/order-volume-trend", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }
    const orders = await db.select().from(commerceOrdersTable).where(eq(commerceOrdersTable.tenantId, tenantId));
    const byDate: Record<string, number> = {};
    for (const o of orders) { const d = new Date(o.createdAt).toISOString().slice(0, 10); byDate[d] = (byDate[d] ?? 0) + 1; }
    const points = Object.entries(byDate).sort(([a], [b]) => a.localeCompare(b)).map(([date, count]) => ({ date, count }));
    res.json({ points });
  } catch { res.status(500).json({ error: "Internal server error" }); }
});

router.get("/stats/product-category-mix", async (_req: Request, res: Response) => {
  res.json({ categories: [] });
});

router.get("/stats/abandoned-carts", async (_req: Request, res: Response) => {
  res.json({ carts: [] });
});

export { router as vendoredCommerceWidgetsRouter };
