import { Router, Request, Response } from "express";
import { eq, count, and } from "drizzle-orm";
import { db } from "../../db.js";
import { complianceDsarRequestsTable, complianceRiskAssessmentsTable, complianceAuditLogTable, complianceChecklistItemsTable, complianceChecklistsTable } from "../../schema/index.js";
import { dsarRouter, erasureRouter, consentRouter, riskAssessmentsRouter, checklistsRouter, auditLogRouter, internalRouter } from "../../vendored/compliance-service/routes/index.js";

const router = Router();

router.use("/dsar", dsarRouter);
router.use("/dsar-requests", dsarRouter);
router.use("/erasure-requests", erasureRouter);
router.use("/consent-records", consentRouter);
router.use("/risk-assessments", riskAssessmentsRouter);
router.use("/checklists", checklistsRouter);
router.use("/audit-log", auditLogRouter);
router.use("/internal", internalRouter);

// ── Dashboard stats endpoint ──────────────────────────────────────────────────
router.get("/stats", async (req: Request, res: Response) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }
    const [dsarCount] = await db.select({ total: count() }).from(complianceDsarRequestsTable).where(eq(complianceDsarRequestsTable.tenantId, tenantId));
    const [riskCount] = await db.select({ total: count() }).from(complianceRiskAssessmentsTable).where(eq(complianceRiskAssessmentsTable.tenantId, tenantId));
    const [auditCount] = await db.select({ total: count() }).from(complianceAuditLogTable).where(eq(complianceAuditLogTable.tenantId, tenantId));
    res.json({ dsarRequests: Number(dsarCount?.total ?? 0), riskAssessments: Number(riskCount?.total ?? 0), auditLogEntries: Number(auditCount?.total ?? 0) });
  } catch { res.status(500).json({ error: "Internal server error" }); }
});

router.get("/stats/issues", async (req: Request, res: Response) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }
    const open = await db.select().from(complianceRiskAssessmentsTable).where(and(eq(complianceRiskAssessmentsTable.tenantId, tenantId), eq(complianceRiskAssessmentsTable.status, "open")));
    res.json({ open: open.length, critical: open.filter(r => (r.riskScore ?? 0) >= 12).length, label: "Open Issues", value: String(open.length) });
  } catch { res.status(500).json({ error: "Internal server error" }); }
});

router.get("/stats/audits", async (req: Request, res: Response) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }
    const [row] = await db.select({ total: count() }).from(complianceAuditLogTable).where(eq(complianceAuditLogTable.tenantId, tenantId));
    res.json({ total: Number(row?.total ?? 0), label: "Audit Events", value: String(row?.total ?? 0) });
  } catch { res.status(500).json({ error: "Internal server error" }); }
});

router.get("/stats/risk", async (req: Request, res: Response) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }
    const all = await db.select().from(complianceRiskAssessmentsTable).where(eq(complianceRiskAssessmentsTable.tenantId, tenantId));
    const open = all.filter(r => r.status === "open");
    const avgScore = open.length > 0 ? Math.round(open.reduce((s, r) => s + (r.riskScore ?? 0), 0) / open.length) : 0;
    res.json({ score: Math.min(avgScore, 100), open: open.length, label: "Risk Score", value: String(avgScore) });
  } catch { res.status(500).json({ error: "Internal server error" }); }
});

// ── Widget stats ──────────────────────────────────────────────────────────────
router.get("/stats/open-findings", async (req: Request, res: Response) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }
    const requests = await db.select().from(complianceDsarRequestsTable).where(eq(complianceDsarRequestsTable.tenantId, tenantId));
    const open = requests.filter(r => r.status !== "completed" && (r.status as string) !== "rejected").length;
    res.json({ count: open, total: open, label: "Open Findings", value: String(open) });
  } catch { res.status(500).json({ error: "Internal server error" }); }
});

router.get("/stats/overdue-controls", async (req: Request, res: Response) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }
    const items = await db.select().from(complianceChecklistItemsTable).where(eq(complianceChecklistItemsTable.tenantId, tenantId));
    const now = new Date();
    const overdue = items.filter(i => i.dueDate && new Date(i.dueDate) < now && !i.isCompleted).length;
    res.json({ count: overdue, total: overdue, label: "Overdue Controls", value: String(overdue) });
  } catch { res.status(500).json({ error: "Internal server error" }); }
});

router.get("/stats/compliance-score", async (req: Request, res: Response) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }
    const items = await db.select().from(complianceChecklistItemsTable).where(eq(complianceChecklistItemsTable.tenantId, tenantId));
    const completed = items.filter(i => i.isCompleted).length;
    const score = items.length > 0 ? parseFloat(((completed / items.length) * 100).toFixed(1)) : 0;
    res.json({ score, complianceScore: score, label: "Compliance Score", value: `${score}%` });
  } catch { res.status(500).json({ error: "Internal server error" }); }
});

router.get("/stats/audits-this-quarter", async (req: Request, res: Response) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }
    const checklists = await db.select().from(complianceChecklistsTable).where(eq(complianceChecklistsTable.tenantId, tenantId));
    const now = new Date();
    const qStart = new Date(now.getFullYear(), Math.floor(now.getMonth() / 3) * 3, 1);
    const thisQ = checklists.filter(c => new Date(c.createdAt) >= qStart).length;
    res.json({ count: thisQ, total: thisQ, label: "Audits This Quarter", value: String(thisQ) });
  } catch { res.status(500).json({ error: "Internal server error" }); }
});

router.get("/stats/risk-exposure", async (req: Request, res: Response) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }
    const risks = await db.select().from(complianceRiskAssessmentsTable).where(eq(complianceRiskAssessmentsTable.tenantId, tenantId));
    const high = risks.filter(r => r.riskLevel === "high" || r.riskLevel === "critical").length;
    const medium = risks.filter(r => r.riskLevel === "medium").length;
    const low = risks.filter(r => r.riskLevel === "low").length;
    res.json({ high, medium, low, total: risks.length, label: "Risk Exposure" });
  } catch { res.status(500).json({ error: "Internal server error" }); }
});

router.get("/stats/findings-by-severity", async (req: Request, res: Response) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }
    const risks = await db.select().from(complianceRiskAssessmentsTable).where(eq(complianceRiskAssessmentsTable.tenantId, tenantId));
    const bySeverity: Record<string, number> = {};
    for (const r of risks) { const s = r.riskLevel ?? "low"; bySeverity[s] = (bySeverity[s] ?? 0) + 1; }
    const severities = Object.entries(bySeverity).map(([severity, count]) => ({ severity, count }));
    res.json({ severities, bars: severities.map(s => ({ label: s.severity, value: s.count })) });
  } catch { res.status(500).json({ error: "Internal server error" }); }
});

router.get("/stats/control-status", async (req: Request, res: Response) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }
    const items = await db.select().from(complianceChecklistItemsTable).where(eq(complianceChecklistItemsTable.tenantId, tenantId));
    const byStatus: Record<string, number> = {};
    for (const i of items) { const s = i.isCompleted ? "completed" : "pending"; byStatus[s] = (byStatus[s] ?? 0) + 1; }
    const statuses = Object.entries(byStatus).map(([status, count]) => ({ status, count }));
    res.json({ statuses });
  } catch { res.status(500).json({ error: "Internal server error" }); }
});

router.get("/stats/score-trend", async (req: Request, res: Response) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }
    const items = await db.select().from(complianceChecklistItemsTable).where(eq(complianceChecklistItemsTable.tenantId, tenantId));
    const MONTHS = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
    const byMonth: Record<string, { done: number; total: number }> = {};
    for (const i of items) {
      const d = new Date(i.createdAt);
      const key = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}`;
      if (!byMonth[key]) byMonth[key] = { done: 0, total: 0 };
      byMonth[key]!.total++;
      if (i.isCompleted) byMonth[key]!.done++;
    }
    const points = Object.entries(byMonth).sort(([a],[b]) => a.localeCompare(b)).map(([key, d]) => {
      const [,m] = key.split("-");
      const score = d.total > 0 ? parseFloat(((d.done/d.total)*100).toFixed(1)) : 0;
      return { month: MONTHS[parseInt(m??'1')-1] ?? key, score, value: score };
    });
    res.json({ points });
  } catch { res.status(500).json({ error: "Internal server error" }); }
});

// ── Widget list/resource endpoints ───────────────────────────────────────────
router.get("/findings", async (req: Request, res: Response) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }
    const limit = Math.min(parseInt(String(req.query["limit"] ?? "50"), 10), 100);
    const status = req.query["status"] as string | undefined;
    const requests = await db.select().from(complianceDsarRequestsTable).where(eq(complianceDsarRequestsTable.tenantId, tenantId));
    const filtered = status ? requests.filter(r => r.status === status) : requests;
    res.json({ findings: filtered.slice(0, limit), total: filtered.length });
  } catch { res.status(500).json({ error: "Internal server error" }); }
});

router.get("/controls/overdue", async (req: Request, res: Response) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }
    const items = await db.select().from(complianceChecklistItemsTable).where(eq(complianceChecklistItemsTable.tenantId, tenantId));
    const now = new Date();
    const overdue = items.filter(i => i.dueDate && new Date(i.dueDate) < now && !i.isCompleted);
    res.json({ count: overdue.length, items: overdue.slice(0, 20) });
  } catch { res.status(500).json({ error: "Internal server error" }); }
});

router.get("/stats/score", async (req: Request, res: Response) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }
    const items = await db.select().from(complianceChecklistItemsTable).where(eq(complianceChecklistItemsTable.tenantId, tenantId));
    const completed = items.filter(i => i.isCompleted).length;
    const score = items.length > 0 ? parseFloat(((completed / items.length) * 100).toFixed(1)) : 0;
    res.json({ score, complianceScore: score, label: "Compliance Score", value: `${score}%` });
  } catch { res.status(500).json({ error: "Internal server error" }); }
});

router.get("/audits/this-quarter", async (req: Request, res: Response) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }
    const checklists = await db.select().from(complianceChecklistsTable).where(eq(complianceChecklistsTable.tenantId, tenantId));
    const now = new Date();
    const qStart = new Date(now.getFullYear(), Math.floor(now.getMonth() / 3) * 3, 1);
    const thisQ = checklists.filter(c => new Date(c.createdAt) >= qStart);
    res.json({ count: thisQ.length, audits: thisQ });
  } catch { res.status(500).json({ error: "Internal server error" }); }
});

router.get("/findings/by-severity", async (req: Request, res: Response) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }
    const risks = await db.select().from(complianceRiskAssessmentsTable).where(eq(complianceRiskAssessmentsTable.tenantId, tenantId));
    const bySeverity: Record<string, number> = {};
    for (const r of risks) { const s = r.riskLevel ?? "low"; bySeverity[s] = (bySeverity[s] ?? 0) + 1; }
    const severities = Object.entries(bySeverity).map(([severity, count]) => ({ severity, count }));
    res.json({ severities });
  } catch { res.status(500).json({ error: "Internal server error" }); }
});

router.get("/controls/by-status", async (req: Request, res: Response) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }
    const items = await db.select().from(complianceChecklistItemsTable).where(eq(complianceChecklistItemsTable.tenantId, tenantId));
    const byStatus: Record<string, number> = {};
    for (const i of items) { const s = i.isCompleted ? "completed" : "pending"; byStatus[s] = (byStatus[s] ?? 0) + 1; }
    const statuses = Object.entries(byStatus).map(([status, count]) => ({ status, count }));
    res.json({ statuses });
  } catch { res.status(500).json({ error: "Internal server error" }); }
});

router.get("/audits/upcoming", async (req: Request, res: Response) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }
    const limit = Math.min(parseInt(String(req.query["limit"] ?? "8"), 10), 50);
    const checklists = await db.select().from(complianceChecklistsTable).where(eq(complianceChecklistsTable.tenantId, tenantId));
    const upcoming = checklists.filter(c => (c as Record<string,unknown>)["status"] !== "completed").slice(0, limit);
    res.json({ audits: upcoming });
  } catch { res.status(500).json({ error: "Internal server error" }); }
});

router.get("/controls/owners", async (req: Request, res: Response) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }
    const limit = Math.min(parseInt(String(req.query["limit"] ?? "8"), 10), 50);
    const items = await db.select().from(complianceChecklistItemsTable).where(eq(complianceChecklistItemsTable.tenantId, tenantId));
    const byOwner: Record<string, number> = {};
    for (const i of items) { const o = (i as Record<string,unknown>)["assignedTo"] as string ?? "Unassigned"; byOwner[o] = (byOwner[o] ?? 0) + 1; }
    const owners = Object.entries(byOwner).slice(0, limit).map(([owner, count]) => ({ owner, count }));
    res.json({ owners });
  } catch { res.status(500).json({ error: "Internal server error" }); }
});

export default router;
