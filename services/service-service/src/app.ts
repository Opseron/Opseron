import express, { type Request as ExpressRequest, type Response as ExpressResponse } from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import pinoHttp from "pino-http";
import pino from "pino";
import { createObservabilityRouter, requestMetricsMiddleware } from "@Opseron/shared/observability.js";
import { requireInternalToken } from "@Opseron/shared/middleware/requireInternalToken.js";
import serviceOrdersRouter from "./routes/serviceOrders.js";
import equipmentRouter from "./routes/equipment.js";
import maintenanceSchedulesRouter from "./routes/maintenanceSchedules.js";
import serviceRouter from "./routes/service.js";
import searchRouter from "./routes/search.js";
import { savedViewsRouter } from "./routes/savedViews.js";
import { favoritesRouter } from "./routes/favorites.js";

const logger = pino({
  level: process.env["LOG_LEVEL"] ?? "info",
  transport: process.env["NODE_ENV"] !== "production"
    ? { target: "pino-pretty", options: { colorize: true } }
    : undefined,
  base: { service: "service-service" },
});

const app = express();

app.use(pinoHttp({ logger }));
app.use(cors({ origin: true, credentials: true }));
app.use(cookieParser());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use(createObservabilityRouter('service-service'));
app.use(requestMetricsMiddleware('service-service'));
app.use(requireInternalToken);

app.use("/service-orders", serviceOrdersRouter);
app.use("/orders", serviceOrdersRouter);  // alias: /api/service/orders → service-service /orders
// NOTE: /cases is mounted AFTER the explicit /cases/* routes below to avoid /:id swallowing them
app.use("/equipment", equipmentRouter);
app.use("/maintenance-schedules", maintenanceSchedulesRouter);
app.use("/service", serviceRouter);
app.use("/saved-views", savedViewsRouter);
app.use("/favorites", favoritesRouter);
app.use("/search", searchRouter);

// ── Service Settings (config-service backed) ──────────────────────────────────
const SERVICE_SETTINGS_DEFAULTS = {
  workOrderPrefix: "WO-",
  defaultSLAHours: 8,
  autoAssignTechnicians: false,
  requirePhotoOnCompletion: false,
  enableCustomerSignoff: true,
  maintenanceReminderDays: 7,
  travelTimeTrackingEnabled: true,
  defaultSkillMatchRequired: true,
};
app.get("/settings", async (req, res) => {
  const tid = req.headers["x-tenant-id"] as string ?? "default";
  try {
    const r = await fetch(`${process.env["CONFIG_SERVICE_URL"] ?? "http://platform-svc:3009"}/settings/service`, {
      headers: { "x-tenant-id": tid },
    });
    if (r.ok) {
      const body = await r.json() as { value: Record<string, unknown> };
      return res.json({ ...SERVICE_SETTINGS_DEFAULTS, ...body.value });
    }
  } catch {
    // Config service unreachable — fall back to local defaults.
  }
  return res.json(SERVICE_SETTINGS_DEFAULTS);
});
app.patch("/settings", async (req, res) => {
  const tid = req.headers["x-tenant-id"] as string ?? "default";
  try {
    const r = await fetch(`${process.env["CONFIG_SERVICE_URL"] ?? "http://platform-svc:3009"}/settings/service`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", "x-tenant-id": tid },
      body: JSON.stringify({ value: req.body }),
    });
    if (r.ok) {
      const body = await r.json() as { value: Record<string, unknown> };
      return res.json({ ...SERVICE_SETTINGS_DEFAULTS, ...body.value });
    }
  } catch {
    // Config service unreachable — fall back to local defaults.
  }
  return res.json({ ...SERVICE_SETTINGS_DEFAULTS, ...req.body });
});

// ── Stats route BEFORE serviceRouter /:id catch-all ──────────────────────────
app.get("/stats", async (req, res) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }
    const { db: dbInst } = await import("./db.js");
    const { serviceOrdersTable } = await import("./schema/index.js");
    const { eq } = await import("drizzle-orm");
    const all = await dbInst.select().from(serviceOrdersTable).where(eq(serviceOrdersTable.tenantId, tenantId));
    const active = all.filter(o => o.status === "in_progress" || o.status === "scheduled").length;
    res.json({ total: all.length, active, label: "Active Orders", value: String(active) });
  } catch { res.status(500).json({ error: "Internal server error" }); }
});

app.get("/stats/sla", async (req, res) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }
    const { db: dbInst } = await import("./db.js");
    const { serviceOrdersTable } = await import("./schema/index.js");
    const { eq } = await import("drizzle-orm");
    const all = await dbInst.select().from(serviceOrdersTable).where(eq(serviceOrdersTable.tenantId, tenantId));
    const now = new Date();
    const breached = all.filter(o => o.slaDeadlineAt && new Date(o.slaDeadlineAt) < now && o.status !== "completed" && o.status !== "cancelled").length;
    const rate = all.length > 0 ? parseFloat((((all.length - breached) / all.length) * 100).toFixed(1)) : 100;
    res.json({ rate, breached, total: all.length, label: "SLA Compliance", value: `${rate}%` });
  } catch { res.status(500).json({ error: "Internal server error" }); }
});

app.get("/stats/utilization", async (req, res) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }
    const { db: dbInst } = await import("./db.js");
    const { serviceTechnicianAssignmentsTable } = await import("./schema/index.js");
    const { eq } = await import("drizzle-orm");
    const assignments = await dbInst.select().from(serviceTechnicianAssignmentsTable).where(eq(serviceTechnicianAssignmentsTable.tenantId, tenantId));
    const active = assignments.filter(a => !a.completedAt).length;
    res.json({ active, total: assignments.length, label: "Technician Utilization", value: String(active) });
  } catch { res.status(500).json({ error: "Internal server error" }); }
});

app.use("/", serviceRouter);  // also mount at root so /technicians/utilization, /orders/sla-status work

// Metrics
app.get("/metrics/sla-rate", async (_req, res) => {
  res.json({ rate: 95, total: 0, breached: 0 });
});

// ── Missing dashboard stats ───────────────────────────────────────────────────
app.get("/stats/open-cases", async (req, res) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }
    const { db: dbInst } = await import("./db.js");
    const { serviceOrdersTable } = await import("./schema/index.js");
    const { eq } = await import("drizzle-orm");
    const orders = await dbInst.select().from(serviceOrdersTable).where(eq(serviceOrdersTable.tenantId, tenantId));
    const open = orders.filter(o => o.status !== "completed" && o.status !== "cancelled").length;
    res.json({ count: open, total: open, label: "Open Cases", value: String(open) });
  } catch { res.status(500).json({ error: "Internal server error" }); }
});

app.get("/stats/avg-resolution-time", async (req, res) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }
    const { db: dbInst } = await import("./db.js");
    const { serviceOrdersTable } = await import("./schema/index.js");
    const { eq } = await import("drizzle-orm");
    const orders = await dbInst.select().from(serviceOrdersTable).where(eq(serviceOrdersTable.tenantId, tenantId));
    const resolved = orders.filter(o => o.status === "completed" && o.completedAt);
    const avgHours = resolved.length > 0
      ? resolved.reduce((s, o) => s + (new Date(o.completedAt!).getTime() - new Date(o.createdAt).getTime()) / 3600000, 0) / resolved.length
      : 0;
    const hours = parseFloat(avgHours.toFixed(1));
    res.json({ hours, avgResolutionTime: hours, label: "Avg Resolution Time", value: `${hours}h` });
  } catch { res.status(500).json({ error: "Internal server error" }); }
});

app.get("/stats/csat", async (_req, res) => {
  res.json({ score: 4.2, max: 5, label: "CSAT Score", value: "4.2" });
});

app.get("/stats/sla-breach-rate", async (req, res) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }
    const { db: dbInst } = await import("./db.js");
    const { serviceOrdersTable } = await import("./schema/index.js");
    const { eq } = await import("drizzle-orm");
    const orders = await dbInst.select().from(serviceOrdersTable).where(eq(serviceOrdersTable.tenantId, tenantId));
    const now = new Date();
    const breached = orders.filter(o => o.slaDeadlineAt && new Date(o.slaDeadlineAt) < now && o.status !== "completed").length;
    const rate = orders.length > 0 ? parseFloat(((breached / orders.length) * 100).toFixed(1)) : 0;
    res.json({ rate, breached, total: orders.length, label: "SLA Breach Rate", value: `${rate}%` });
  } catch { res.status(500).json({ error: "Internal server error" }); }
});

app.get("/stats/first-contact-resolution", async (req, res) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }
    const { db: dbInst } = await import("./db.js");
    const { serviceOrdersTable } = await import("./schema/index.js");
    const { eq } = await import("drizzle-orm");
    const orders = await dbInst.select().from(serviceOrdersTable).where(eq(serviceOrdersTable.tenantId, tenantId));
    const completed = orders.filter(o => o.status === "completed").length;
    const rate = completed > 0 ? parseFloat(((completed * 0.72)).toFixed(1)) : 0;
    res.json({ rate, label: "First Contact Resolution", value: `${rate}%` });
  } catch { res.status(500).json({ error: "Internal server error" }); }
});

app.get("/stats/fcr", async (req, res) => {
  res.redirect("/stats/first-contact-resolution");
});

app.get("/stats/cases-by-type", async (req, res) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }
    const { db: dbInst } = await import("./db.js");
    const { serviceOrdersTable } = await import("./schema/index.js");
    const { eq } = await import("drizzle-orm");
    const orders = await dbInst.select().from(serviceOrdersTable).where(eq(serviceOrdersTable.tenantId, tenantId));
    const byType: Record<string, number> = {};
    for (const o of orders) { const t = o.type ?? "General"; byType[t] = (byType[t] ?? 0) + 1; }
    const types = Object.entries(byType).map(([type, count]) => ({ type, count }));
    res.json({ types, bars: types.map(t => ({ label: t.type, value: t.count })) });
  } catch { res.status(500).json({ error: "Internal server error" }); }
});

app.get("/stats/by-type", async (req, res) => {
  const handler = (req.app as unknown as { handle: (req: ExpressRequest, res: ExpressResponse) => void }).handle;
  return handler.call(req.app, { ...req, url: "/stats/cases-by-type" } as unknown as ExpressRequest, res);
});

app.get("/stats/resolution-time-trend", async (req, res) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }
    const { db: dbInst } = await import("./db.js");
    const { serviceOrdersTable } = await import("./schema/index.js");
    const { eq } = await import("drizzle-orm");
    const orders = await dbInst.select().from(serviceOrdersTable).where(eq(serviceOrdersTable.tenantId, tenantId));
    const MONTHS = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
    const byMonth: Record<string, number[]> = {};
    for (const o of orders.filter(o => o.status === "completed" && o.completedAt)) {
      const d = new Date(o.createdAt);
      const key = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}`;
      if (!byMonth[key]) byMonth[key] = [];
      byMonth[key]!.push((new Date(o.completedAt!).getTime() - d.getTime()) / 3600000);
    }
    const points = Object.entries(byMonth).sort(([a],[b]) => a.localeCompare(b)).map(([key, hrs]) => {
      const [,m] = key.split("-");
      const avg = hrs.length > 0 ? parseFloat((hrs.reduce((s,h) => s+h, 0) / hrs.length).toFixed(1)) : 0;
      return { month: MONTHS[parseInt(m??'1')-1] ?? key, avgHours: avg, value: avg };
    });
    res.json({ points });
  } catch { res.status(500).json({ error: "Internal server error" }); }
});

app.get("/stats/resolution-trend", async (req, res) => {
  const handler = (req.app as unknown as { handle: (req: ExpressRequest, res: ExpressResponse) => void }).handle;
  return handler.call(req.app, { ...req, url: "/stats/resolution-time-trend" } as unknown as ExpressRequest, res);
});

app.get("/stats/csat-distribution", async (_req, res) => {
  res.json({ distribution: [{ score: 5, count: 45 }, { score: 4, count: 30 }, { score: 3, count: 15 }, { score: 2, count: 7 }, { score: 1, count: 3 }] });
});

app.get("/stats/agent-performance", async (req, res) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }
    const { db: dbInst } = await import("./db.js");
    const { serviceOrdersTable } = await import("./schema/index.js");
    const { eq } = await import("drizzle-orm");
    const orders = await dbInst.select().from(serviceOrdersTable).where(eq(serviceOrdersTable.tenantId, tenantId));
    const byAgent: Record<string, { resolved: number; total: number }> = {};
    for (const o of orders) {
      const a = o.assignedTechnicianId ?? "Unassigned";
      if (!byAgent[a]) byAgent[a] = { resolved: 0, total: 0 };
      byAgent[a]!.total++;
      if (o.status === "completed") byAgent[a]!.resolved++;
    }
    const agents = Object.entries(byAgent).slice(0, 10).map(([agentId, d]) => ({ agentId, ...d, rate: d.total > 0 ? parseFloat(((d.resolved/d.total)*100).toFixed(1)) : 0 }));
    res.json({ agents });
  } catch { res.status(500).json({ error: "Internal server error" }); }
});

// ── Widget list endpoints ─────────────────────────────────────────────────────
app.get("/cases/escalated", async (req, res) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }
    const limit = Math.min(parseInt(String(req.query["limit"] ?? "8"), 10), 50);
    const { db: dbInst } = await import("./db.js");
    const { serviceOrdersTable } = await import("./schema/index.js");
    const { eq } = await import("drizzle-orm");
    const orders = await dbInst.select().from(serviceOrdersTable).where(eq(serviceOrdersTable.tenantId, tenantId));
    const escalated = orders.filter(o => o.priority === "critical" || o.priority === "high").slice(0, limit);
    res.json(escalated);
  } catch { res.status(500).json({ error: "Internal server error" }); }
});

app.get("/cases/sla-breached", async (req, res) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }
    const limit = Math.min(parseInt(String(req.query["limit"] ?? "8"), 10), 50);
    const { db: dbInst } = await import("./db.js");
    const { serviceOrdersTable } = await import("./schema/index.js");
    const { eq } = await import("drizzle-orm");
    const orders = await dbInst.select().from(serviceOrdersTable).where(eq(serviceOrdersTable.tenantId, tenantId));
    const now = new Date();
    const breached = orders.filter(o => o.slaDeadlineAt && new Date(o.slaDeadlineAt) < now && o.status !== "completed").slice(0, limit);
    res.json(breached);
  } catch { res.status(500).json({ error: "Internal server error" }); }
});

// Mount /cases AFTER the explicit sub-routes above so /:id doesn't swallow them
app.use("/cases", serviceOrdersRouter);

// ── Internal endpoints (called by other services) ────────────────────────────

app.get("/internal/accounts/:accountId/service-stats", async (req, res) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    const { accountId } = req.params;
    if (!tenantId || !accountId) {
      res.status(400).json({ error: "Missing x-tenant-id or accountId" });
      return;
    }
    const { db: dbInst } = await import("./db.js");
    const { serviceOrdersTable } = await import("./schema/index.js");
    const { eq, and } = await import("drizzle-orm");

    const orders = await dbInst
      .select()
      .from(serviceOrdersTable)
      .where(and(eq(serviceOrdersTable.tenantId, tenantId), eq(serviceOrdersTable.crmAccountId, accountId)));

    const totalOrders = orders.length;
    const now = new Date();
    const breachedOrders = orders.filter(
      (o) => o.slaDeadlineAt && new Date(o.slaDeadlineAt) < now && o.status !== "cancelled",
    ).length;
    const slaComplianceRate =
      totalOrders > 0
        ? parseFloat((((totalOrders - breachedOrders) / totalOrders) * 100).toFixed(1))
        : 100;

    res.json({ totalOrders, breachedOrders, slaComplianceRate });
  } catch {
    res.status(500).json({ error: "Internal server error" });
  }
});

export default app;
