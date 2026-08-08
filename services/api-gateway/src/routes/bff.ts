import { Router, Request, Response } from "express";
import { cacheMiddleware } from "../middleware/cache.js";
import { getOrCreateBreaker, CircuitBreakerOpenError } from "@Opseron/shared/circuitBreaker.js";
import { internalAuthHeaders } from "@Opseron/shared/middleware/requireInternalToken.js";

const router = Router();

/** Circuit breaker config for outbound BFF fetch calls (3 failures → open 30s) */
const BFF_BREAKER_CONFIG = { failureThreshold: 3, successThreshold: 2, timeoutMs: 30_000 };

// Service URLs — consolidated services (same port map as the design doc)
const FINANCE_URL = process.env["FINANCE_SERVICE_URL"] ?? "http://localhost:3015";
const CRM_URL = process.env["CRM_SERVICE_URL"] ?? "http://localhost:3003";
const TICKET_URL = process.env["TICKET_SERVICE_URL"] ?? "http://localhost:3007";
const PROJECT_URL = process.env["PROJECT_SERVICE_URL"] ?? "http://localhost:3007";
const PROCUREMENT_URL = process.env["PROCUREMENT_SERVICE_URL"] ?? "http://localhost:3015";
const COPILOT_URL = process.env["COPILOT_SERVICE_URL"] ?? "http://localhost:3009";
const PRESALES_URL = process.env["PRESALES_SERVICE_URL"] ?? "http://localhost:3003";

/** Build common forwarding headers from the incoming request. */
function forwardHeaders(req: Request): Record<string, string> {
  const headers: Record<string, string> = { ...internalAuthHeaders() };
  const tenantId = req.headers["x-tenant-id"];
  const userId = req.headers["x-user-id"];
  const auth = req.headers["authorization"];
  const branchId = req.headers["x-branch-id"];
  const departmentIds = req.headers["x-department-ids"];
  if (tenantId) headers["x-tenant-id"] = String(tenantId);
  if (userId) headers["x-user-id"] = String(userId);
  if (auth) headers["authorization"] = String(auth);
  if (branchId) headers["x-branch-id"] = String(branchId);
  if (departmentIds) headers["x-department-ids"] = String(departmentIds);
  return headers;
}

/** Fetch a JSON endpoint through a circuit breaker, returning null on any error (partial failure tolerance). */
async function safeFetch<T>(
  url: string,
  headers: Record<string, string>,
  timeoutMs = 5000,
  breakerKey?: string,
): Promise<{ data: T | null; error: string | null }> {
  const breaker = breakerKey ? getOrCreateBreaker(breakerKey, BFF_BREAKER_CONFIG) : null;
  try {
    const data = breaker
      ? await breaker.execute(() => doFetch<T>(url, headers, timeoutMs))
      : await doFetch<T>(url, headers, timeoutMs);
    return { data, error: null };
  } catch (err) {
    if (err instanceof CircuitBreakerOpenError) {
      return { data: null, error: "circuit_open" };
    }
    return { data: null, error: err instanceof Error ? err.message : String(err) };
  }
}

async function doFetch<T>(
  url: string,
  headers: Record<string, string>,
  timeoutMs: number,
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { headers, signal: controller.signal });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

// ── GET /bff/dashboard ────────────────────────────────────────────────────────
// TTL: 60s
router.get("/dashboard", cacheMiddleware(60), async (req: Request, res: Response) => {
  const headers = forwardHeaders(req);

  const [financeRevenue, financeArAp, crmOpportunities, ticketStats, projectStats, presalesStats, presalesWinRate] =
    await Promise.all([
      safeFetch(`${FINANCE_URL}/api/finance/stats/revenue`, headers, 5000, "bff:finance"),
      safeFetch(`${FINANCE_URL}/api/finance/stats/current-ratio`, headers, 5000, "bff:finance"),
      safeFetch(`${CRM_URL}/api/crm/internal/summary/opportunities`, headers, 5000, "bff:crm"),
      safeFetch(`${TICKET_URL}/api/tickets/stats`, headers, 5000, "bff:tickets"),
      safeFetch(`${PROJECT_URL}/api/projects/stats`, headers, 5000, "bff:projects"),
      safeFetch(`${PRESALES_URL}/api/presales/stats`, headers, 5000, "bff:presales"),
      safeFetch(`${PRESALES_URL}/api/presales/metrics/win-rate`, headers, 5000, "bff:presales"),
    ]);

  res.json({
    finance: {
      revenue: financeRevenue.data,
      arAp: financeArAp.data,
      _errors: [financeRevenue.error, financeArAp.error].filter(Boolean),
    },
    crm: {
      opportunities: crmOpportunities.data,
      _errors: [crmOpportunities.error].filter(Boolean),
    },
    tickets: {
      summary: ticketStats.data,
      _errors: [ticketStats.error].filter(Boolean),
    },
    projects: {
      summary: projectStats.data,
      _errors: [projectStats.error].filter(Boolean),
    },
    presales: {
      stats: presalesStats.data,
      winRate: presalesWinRate.data,
      _errors: [presalesStats.error, presalesWinRate.error].filter(Boolean),
    },
    _generatedAt: new Date().toISOString(),
  });
});

// ── GET /bff/crm-pipeline ─────────────────────────────────────────────────────
// TTL: 30s
router.get("/crm-pipeline", cacheMiddleware(30), async (req: Request, res: Response) => {
  const headers = forwardHeaders(req);

  const [pipeline, dealStats, aiInsights] = await Promise.all([
    safeFetch(`${CRM_URL}/api/crm/internal/summary/opportunities`, headers, 5000, "bff:crm"),
    safeFetch(`${CRM_URL}/api/crm/opportunities/top?limit=5`, headers, 5000, "bff:crm"),
    safeFetch(`${COPILOT_URL}/api/copilot/insights?entityType=crm`, headers, 5000, "bff:copilot"),
  ]);

  res.json({
    pipeline: {
      stages: pipeline.data,
      _errors: [pipeline.error].filter(Boolean),
    },
    dealStats: {
      data: dealStats.data,
      _errors: [dealStats.error].filter(Boolean),
    },
    aiInsights: {
      data: aiInsights.data,
      _errors: [aiInsights.error].filter(Boolean),
    },
    _generatedAt: new Date().toISOString(),
  });
});

// ── GET /bff/finance-overview ─────────────────────────────────────────────────
// TTL: 120s
router.get("/finance-overview", cacheMiddleware(120), async (req: Request, res: Response) => {
  const headers = forwardHeaders(req);

  const [arOutstanding, apOutstanding, cashFlow, agingBuckets] = await Promise.all([
    safeFetch(`${FINANCE_URL}/api/finance/stats/outstanding-ar`, headers, 5000, "bff:finance"),
    safeFetch(`${FINANCE_URL}/api/finance/stats/current-ratio`, headers, 5000, "bff:finance"),
    safeFetch(`${FINANCE_URL}/api/finance/stats/cashflow`, headers, 5000, "bff:finance"),
    safeFetch(`${FINANCE_URL}/api/finance/stats/ar-aging`, headers, 5000, "bff:finance"),
  ]);

  res.json({
    arOutstanding: {
      data: arOutstanding.data,
      _errors: [arOutstanding.error].filter(Boolean),
    },
    apOutstanding: {
      data: apOutstanding.data,
      _errors: [apOutstanding.error].filter(Boolean),
    },
    cashFlow: {
      data: cashFlow.data,
      _errors: [cashFlow.error].filter(Boolean),
    },
    agingBuckets: {
      data: agingBuckets.data,
      _errors: [agingBuckets.error].filter(Boolean),
    },
    _generatedAt: new Date().toISOString(),
  });
});

// ── GET /bff/procurement-dashboard ───────────────────────────────────────────
// TTL: 60s
router.get("/procurement-dashboard", cacheMiddleware(60), async (req: Request, res: Response) => {
  const headers = forwardHeaders(req);

  const [inventoryLevels, openPOs, demandForecasts] = await Promise.all([
    safeFetch(`${PROCUREMENT_URL}/api/procurement/inventory/valuation`, headers, 5000, "bff:procurement"),
    safeFetch(`${PROCUREMENT_URL}/api/procurement/stats`, headers, 5000, "bff:procurement"),
    safeFetch(`${PROCUREMENT_URL}/api/procurement/demand-forecasts`, headers, 5000, "bff:procurement"),
  ]);

  res.json({
    inventory: {
      data: inventoryLevels.data,
      _errors: [inventoryLevels.error].filter(Boolean),
    },
    openPurchaseOrders: {
      data: openPOs.data,
      _errors: [openPOs.error].filter(Boolean),
    },
    demandForecasts: {
      data: demandForecasts.data,
      _errors: [demandForecasts.error].filter(Boolean),
    },
    _generatedAt: new Date().toISOString(),
  });
});

// ── GET /bff/project-board ────────────────────────────────────────────────────
// TTL: 60s
router.get("/project-board", cacheMiddleware(60), async (req: Request, res: Response) => {
  const headers = forwardHeaders(req);

  const [healthDistribution, taskCounts, resourceUtilization] = await Promise.all([
    safeFetch(`${PROJECT_URL}/api/projects/health-distribution`, headers, 5000, "bff:projects"),
    safeFetch(`${PROJECT_URL}/api/projects/stats/task-trend`, headers, 5000, "bff:projects"),
    safeFetch(`${PROJECT_URL}/api/projects/stats/resource-utilization`, headers, 5000, "bff:projects"),
  ]);

  res.json({
    healthDistribution: {
      data: healthDistribution.data,
      _errors: [healthDistribution.error].filter(Boolean),
    },
    taskCounts: {
      data: taskCounts.data,
      _errors: [taskCounts.error].filter(Boolean),
    },
    resourceUtilization: {
      data: resourceUtilization.data,
      _errors: [resourceUtilization.error].filter(Boolean),
    },
    _generatedAt: new Date().toISOString(),
  });
});

export default router;
