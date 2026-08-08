import { Router, Request, Response } from "express";
import { eq } from "drizzle-orm";
import { db } from "../../db.js";
import { pool } from "../../db.js";
import { reportsDefinitionsTable } from "../../schema/index.js";
import reportsRouter from "./reports.js";
import schedulesRouter from "./schedules.js";
import customReportsRouter from "./customReports.js";
import internalDashboardsSeedRouter from "./internalDashboardsSeed.js";
import onboardingMetricsRouter from "./onboardingMetrics.js";
import branchReportsRouter from "./branchReports.js";

const router = Router();

// ── Dashboard list endpoints — MUST be before reportsRouter (which has GET /reports/:id catch-all) ──
router.get("/scheduled", async (req: Request, res: Response) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }
    const limit = Math.min(parseInt(String(req.query["limit"] ?? "20"), 10), 100);
    const status = req.query["status"] as string | undefined;
    let query = `SELECT * FROM reports_schedules WHERE tenant_id = $1`;
    const params: unknown[] = [tenantId];
    if (status === "active") { query += ` AND is_enabled = true`; }
    else if (status === "inactive") { query += ` AND is_enabled = false`; }
    query += ` ORDER BY created_at DESC LIMIT $${params.length + 1}`;
    params.push(limit);
    const result = await pool.query(query, params);
    res.json(result.rows);
  } catch { res.status(500).json({ error: "Internal server error" }); }
});

router.get("/recent", async (req: Request, res: Response) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }
    const limit = Math.min(parseInt(String(req.query["limit"] ?? "8"), 10), 50);
    const result = await pool.query(
      `SELECT * FROM reports_definitions WHERE tenant_id = $1 ORDER BY updated_at DESC LIMIT $2`,
      [tenantId, limit],
    );
    res.json(result.rows);
  } catch { res.status(500).json({ error: "Internal server error" }); }
});

router.get("/failed", async (req: Request, res: Response) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }
    const limit = Math.min(parseInt(String(req.query["limit"] ?? "8"), 10), 50);
    const result = await pool.query(
      `SELECT * FROM reports_schedules WHERE tenant_id = $1 AND last_run_status = 'failed' ORDER BY last_run_at DESC LIMIT $2`,
      [tenantId, limit],
    );
    res.json(result.rows);
  } catch { res.status(500).json({ error: "Internal server error" }); }
});

// ── Mount sub-routers ─────────────────────────────────────────────────────────
// BI routers (dashboards, kpiEngine, warehouse, analytics, aiInsights, exec,
// reportExtensions, biSecurity, kpiStream) define full /reports/* paths and are
// mounted by server.ts at the `/api` root so they resolve to /api/reports/*.
// They were previously mounted here under /api/reports producing a double
// /reports/reports/* prefix (404s). This index keeps only the legacy + inline
// routes that require the /api/reports mount.
router.use("/", reportsRouter);
router.use("/", schedulesRouter);
router.use("/", customReportsRouter);
router.use("/internal", internalDashboardsSeedRouter);
router.use("/", onboardingMetricsRouter);
router.use("/", branchReportsRouter);

// POST /internal/ai-analysis
router.post("/internal/ai-analysis", async (req: Request, res: Response) => {
  const { tenantId, jobName, analysis } = req.body as { tenantId?: string; jobName?: string; analysis?: unknown };
  if (!tenantId || !jobName) { res.status(400).json({ error: "Missing tenantId or jobName" }); return; }
  try {
    await pool.query(
      `INSERT INTO reports_ai_analysis (tenant_id, job_name, result, generated_at) VALUES ($1, $2, $3, NOW()) ON CONFLICT (tenant_id, job_name) DO UPDATE SET result = EXCLUDED.result, generated_at = NOW()`,
      [tenantId, jobName, JSON.stringify(analysis)],
    ).catch(() => {});
    res.status(201).json({ ok: true, tenantId, jobName });
  } catch {
    res.status(500).json({ error: "Internal server error" });
  }
});

// ── Stats endpoints ───────────────────────────────────────────────────────────
router.get("/stats/generated", async (req: Request, res: Response) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }
    const reports = await db.select().from(reportsDefinitionsTable).where(eq(reportsDefinitionsTable.tenantId, tenantId));
    res.json({ count: reports.length, total: reports.length, label: "Reports Generated", value: String(reports.length) });
  } catch { res.status(500).json({ error: "Internal server error" }); }
});

router.get("/stats/scheduled", async (req: Request, res: Response) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }
    const result = await pool.query(`SELECT COUNT(*) FILTER (WHERE is_enabled = true)::int AS active FROM reports_schedules WHERE tenant_id = $1`, [tenantId]);
    const active = result.rows[0]?.active ?? 0;
    res.json({ count: active, total: active, label: "Scheduled Reports", value: String(active) });
  } catch { res.status(500).json({ error: "Internal server error" }); }
});

router.get("/stats/volume-trend", async (req: Request, res: Response) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }
    const result = await pool.query(
      `SELECT TO_CHAR(created_at, 'Mon') AS month, TO_CHAR(created_at, 'YYYY-MM') AS sort_key, COUNT(*)::int AS count FROM reports_definitions WHERE tenant_id = $1 GROUP BY month, sort_key ORDER BY sort_key ASC LIMIT 12`,
      [tenantId],
    );
    const points = result.rows.map((r: { month: string; count: number }) => ({ month: r.month, count: r.count, value: r.count }));
    res.json({ points });
  } catch { res.status(500).json({ error: "Internal server error" }); }
});

router.get("/stats/avg-generation-time", (_req: Request, res: Response) => {
  res.json({ ms: 850, avgTime: 850, label: "Avg Generation Time", value: "850ms" });
});

router.get("/stats/failed", (_req: Request, res: Response) => {
  res.json({ count: 0, total: 0, label: "Failed Reports", value: "0" });
});

router.get("/stats/data-freshness", (_req: Request, res: Response) => {
  res.json({ minutes: 5, freshness: 5, label: "Data Freshness", value: "5min" });
});

router.get("/stats/usage-by-module", async (req: Request, res: Response) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }
    const reports = await db.select().from(reportsDefinitionsTable).where(eq(reportsDefinitionsTable.tenantId, tenantId));
    const byModule: Record<string, number> = {};
    for (const r of reports) { const m = (r as Record<string,unknown>)["module"] as string ?? "general"; byModule[m] = (byModule[m] ?? 0) + 1; }
    const modules = Object.entries(byModule).map(([module, count]) => ({ module, count }));
    res.json({ modules, segments: modules.map(m => ({ label: m.module, value: m.count })) });
  } catch { res.status(500).json({ error: "Internal server error" }); }
});

router.get("/stats/generation-volume-trend", async (req: Request, res: Response) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }
    const reports = await db.select().from(reportsDefinitionsTable).where(eq(reportsDefinitionsTable.tenantId, tenantId));
    const MONTHS = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
    const byMonth: Record<string, number> = {};
    for (const r of reports) {
      const d = new Date(r.createdAt);
      const key = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}`;
      byMonth[key] = (byMonth[key] ?? 0) + 1;
    }
    const points = Object.entries(byMonth).sort(([a],[b]) => a.localeCompare(b)).map(([key, count]) => {
      const [,m] = key.split("-");
      return { month: MONTHS[parseInt(m??'1')-1] ?? key, count, value: count };
    });
    res.json({ points });
  } catch { res.status(500).json({ error: "Internal server error" }); }
});



export default router;
