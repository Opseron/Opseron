import { Router, Request, Response } from "express";
import { z } from "zod";
import { pool } from "../../db.js";
import { approvalsRouter, approvalWorkflowsRouter, customFieldsRouter, customFieldValuesRouter, customObjectsRouter, formsRouter, fieldGroupsRouter, internalCustomFieldsSeedRouter, featureFlagsRouter, settingsRouter } from "../../vendored/config-service/routes/index.js";
import { evaluateFormula } from "../../engine/formulaEvaluator.js";

const router = Router();

router.use("/", approvalsRouter);
router.use("/approvals", approvalsRouter);
router.use("/approval-workflows", approvalWorkflowsRouter);
router.use("/approval-instances", approvalWorkflowsRouter);
router.use("/custom-fields", customFieldsRouter);
router.use("/custom-field-values", customFieldValuesRouter);
router.use("/custom-objects", customObjectsRouter);
router.use("/forms", formsRouter);
router.use("/forms/:formId/field-groups", fieldGroupsRouter);
router.use("/internal", internalCustomFieldsSeedRouter);
router.use("/feature-flags", featureFlagsRouter);
router.use("/settings", settingsRouter);

// ── Formula evaluation ─────────────────────────────────────────────────────────
// POST /api/config/custom-fields/evaluate — compute a formula against a record
const evaluateFormulaSchema = z.object({
  formula: z.string().min(1),
  record: z.record(z.unknown()),
});

router.post("/custom-fields/evaluate", (req: Request, res: Response) => {
  const parsed = evaluateFormulaSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid request body", details: parsed.error.flatten() });
    return;
  }

  const { formula, record } = parsed.data;
  try {
    const result = evaluateFormula(formula, record);
    res.json({ result });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    res.status(500).json({ error: "Formula evaluation failed", details: message });
  }
});

// ── Tier endpoint ─────────────────────────────────────────────────────────────
router.get("/tier", (req: Request, res: Response) => {
  void (async () => {
    const tenantId = String(req.headers["x-tenant-id"] || "");
    if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id" });
    const rs = await pool.query(
      `SELECT tier, is_sandbox, max_users, max_storage_bytes, max_automations, storage_used_bytes, onboarding_data FROM auth_tenants WHERE id = $1`,
      [tenantId],
    );
    const row = rs.rows[0];
    if (!row) return res.status(404).json({ error: "Tenant not found" });
    const effectiveTier = row.is_sandbox ? "paid" : row.tier;
    const blocked = new Set(["mrp", "procurement", "compliance", "developer", "commerce", "catalog", "copilot"]);
    const paidModules = ["home", "leads", "presales", "quotations", "crm", "marketing", "commerce", "catalog", "vendors", "projects", "tickets", "knowledge", "service", "finance", "hr", "procurement", "mrp", "reports", "config", "developer", "compliance", "copilot"];
    const selectedModules = (row.onboarding_data?.selectedModules || []) as string[];
    const allowedModules = effectiveTier === "paid" ? Array.from(new Set([...paidModules, ...selectedModules])) : selectedModules.filter((m: string) => !blocked.has(m));
    return res.json({ tier: effectiveTier, allowedModules, maxUsers: effectiveTier === "paid" ? null : row.max_users, maxStorageBytes: effectiveTier === "paid" ? null : row.max_storage_bytes, maxAutomations: effectiveTier === "paid" ? null : row.max_automations, storageUsedBytes: Number(row.storage_used_bytes || 0), features: { aiEnabled: effectiveTier === "paid", multiTenantEnabled: effectiveTier === "paid", customDomainEnabled: effectiveTier === "paid", customBrandingEnabled: effectiveTier === "paid", fullReportsEnabled: effectiveTier === "paid", fullApiAccessEnabled: effectiveTier === "paid" } });
  })().catch(() => res.status(500).json({ error: "Internal server error" }));
});

// ── System health ─────────────────────────────────────────────────────────────
router.get("/system/health", async (_req: Request, res: Response) => {
  const targets = [
    { name: "auth-service", env: "AUTH_SERVICE_URL", fallback: "http://localhost:3001" },
    { name: "user-service", env: "USER_SERVICE_URL", fallback: "http://localhost:3002" },
    { name: "workflow-service", env: "WORKFLOW_SERVICE_URL", fallback: "http://localhost:3012" },
    { name: "notification-service", env: "NOTIFICATION_SERVICE_URL", fallback: "http://localhost:3011" },
    { name: "job-service", env: "JOB_SERVICE_URL", fallback: "http://localhost:3030" },
  ];
  async function probeDependencyHealth(name: string, baseUrl: string): Promise<{ name: string; status: "healthy" | "degraded" | "down"; latencyMs: number }> {
    const started = Date.now();
    const url = `${baseUrl.replace(/\/$/, "")}/health`;
    try {
      const ac = new AbortController();
      const timer = setTimeout(() => ac.abort(), 1_200);
      const r = await fetch(url, { signal: ac.signal });
      clearTimeout(timer);
      const latencyMs = Date.now() - started;
      if (!r.ok) return { name, status: "degraded", latencyMs };
      return { name, status: "healthy", latencyMs };
    } catch { return { name, status: "down", latencyMs: Date.now() - started }; }
  }
  const rows = await Promise.all(targets.map((t) => probeDependencyHealth(t.name, process.env[t.env] ?? t.fallback)));
  res.json([{ name: "config-service", status: "healthy" as const, latencyMs: 0 }, ...rows]);
});

// ── Dashboard stats ───────────────────────────────────────────────────────────
router.get("/modules", async (req: Request, res: Response) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }
    const rs = await pool.query(`SELECT tier, is_sandbox, onboarding_data FROM auth_tenants WHERE id = $1`, [tenantId]);
    const row = rs.rows[0];
    if (!row) { res.json({ modules: [], total: 0 }); return; }
    const blocked = new Set(["mrp", "procurement", "compliance", "developer", "commerce", "catalog", "copilot"]);
    const paidModules = ["home", "leads", "presales", "quotations", "crm", "marketing", "commerce", "catalog", "vendors", "projects", "tickets", "knowledge", "service", "finance", "hr", "procurement", "mrp", "reports", "config", "developer", "compliance", "copilot"];
    const selectedModules = (row.onboarding_data?.selectedModules || []) as string[];
    const effectiveTier = row.is_sandbox ? "paid" : row.tier;
    const allowedModules = effectiveTier === "paid" ? Array.from(new Set([...paidModules, ...selectedModules])) : selectedModules.filter((m: string) => !blocked.has(m));
    res.json({ modules: allowedModules.map((m: string) => ({ key: m, enabled: true })), total: allowedModules.length });
  } catch { res.status(500).json({ error: "Internal server error" }); }
});

router.get("/modules/adoption", async (req: Request, res: Response) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }
    const rs = await pool.query(`SELECT onboarding_data FROM auth_tenants WHERE id = $1`, [tenantId]);
    const selectedModules = (rs.rows[0]?.onboarding_data?.selectedModules || []) as string[];
    res.json({ modules: selectedModules, bars: selectedModules.map((m: string) => ({ module: m, value: 1 })) });
  } catch { res.json({ modules: [], bars: [] }); }
});

router.get("/users", async (req: Request, res: Response) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }
    const rs = await pool.query(`SELECT max_users FROM auth_tenants WHERE id = $1`, [tenantId]);
    const maxUsers = rs.rows[0]?.max_users ?? null;
    try {
      const userUrl = `${process.env["USER_SERVICE_URL"] ?? "http://people-svc:3010"}/stats/count`;
      const ur = await fetch(userUrl, { headers: { "x-tenant-id": tenantId } });
      if (ur.ok) {
        const body = await ur.json() as { count?: number };
        res.json({ total: maxUsers ?? body.count ?? 0, count: body.count ?? 0 }); return;
      }
    } catch {
      // Downstream service unavailable — fall through to cached/default counts.
    }
    res.json({ total: maxUsers ?? 0, count: 0 });
  } catch { res.json({ total: 0, count: 0 }); }
});

router.get("/users/by-role", (_req: Request, res: Response) => {
  res.json({ roles: [], segments: [] });
});

router.get("/onboarding/pending", async (req: Request, res: Response) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }
    const rs = await pool.query(`SELECT onboarding_completed, onboarding_data FROM auth_tenants WHERE id = $1`, [tenantId]);
    const row = rs.rows[0];
    const pending = row && !row.onboarding_completed;
    res.json({ count: pending ? 1 : 0, total: 1, items: pending ? [{ tenantId, step: (row.onboarding_data?.currentStep ?? "modules") }] : [] });
  } catch { res.json({ count: 0, total: 0, items: [] }); }
});

router.get("/api-keys", async (req: Request, res: Response) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }
    try {
      const devUrl = `${process.env["DEVELOPER_SERVICE_URL"] ?? "http://platform-svc:3009"}/api-keys`;
      const dr = await fetch(devUrl, { headers: { "x-tenant-id": tenantId } });
      if (dr.ok) {
        const body = await dr.json() as { keys?: unknown[]; total?: number };
        res.json({ count: body.keys?.length ?? 0, total: body.total ?? 0, keys: body.keys ?? [] }); return;
      }
    } catch {
      // Downstream service unavailable — fall through to empty response.
    }
    res.json({ count: 0, total: 0, keys: [] });
  } catch { res.json({ count: 0, total: 0, keys: [] }); }
});

router.get("/storage", async (req: Request, res: Response) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }
    const rs = await pool.query(`SELECT max_storage_bytes, storage_used_bytes FROM auth_tenants WHERE id = $1`, [tenantId]);
    const row = rs.rows[0];
    const total = Number(row?.max_storage_bytes ?? 10737418240);
    const used = Number(row?.storage_used_bytes ?? 0);
    res.json({ used, total, usedPercent: total > 0 ? Math.round((used / total) * 100) : 0, label: "Storage" });
  } catch { res.json({ used: 0, total: 10737418240, usedPercent: 0, label: "Storage" }); }
});

router.get("/integrations", async (req: Request, res: Response) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }
    try {
      const devUrl = `${process.env["DEVELOPER_SERVICE_URL"] ?? "http://platform-svc:3009"}/integrations`;
      const ir = await fetch(devUrl, { headers: { "x-tenant-id": tenantId } });
      if (ir.ok) {
        const body = await ir.json() as { integrations?: unknown[]; total?: number };
        res.json({ count: body.integrations?.length ?? 0, total: body.total ?? 0, integrations: body.integrations ?? [] }); return;
      }
    } catch {
      // Downstream service unavailable — fall through to empty response.
    }
    res.json({ count: 0, total: 0, integrations: [] });
  } catch { res.json({ count: 0, total: 0, integrations: [] }); }
});

router.get("/audit-log", async (req: Request, res: Response) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }
    try {
      // Audit entries live in auth-service (auth_audit_logs, merkle-anchored).
      // The legacy audit-service (port 3035) is decommissioned — proxy here.
      const authUrl = process.env["AUTH_SERVICE_URL"] ?? "http://auth-service:3001";
      const ar = await fetch(`${authUrl}/audit`, { headers: { "x-tenant-id": tenantId } });
      if (ar.ok) {
        const body = await ar.json() as { entries?: unknown[]; total?: number };
        res.json({ entries: body.entries ?? [], total: body.total ?? 0 }); return;
      }
    } catch {
      // Downstream service unavailable — fall through to empty response.
    }
    res.json({ entries: [], total: 0 });
  } catch { res.json({ entries: [], total: 0 }); }
});

export default router;
