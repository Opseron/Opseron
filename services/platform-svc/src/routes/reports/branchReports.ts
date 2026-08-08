/**
 * Cross-branch reporting endpoints (R27 — Multi-Branch Filtering)
 *
 * GET /reports/branch-summary        — key metrics per branch for the tenant
 * GET /reports/cross-branch          — consolidated metrics with optional branch drill-down
 */
import { Router, Request, Response } from "express";

const router = Router();

// ── Helpers ────────────────────────────────────────────────────────────────

function getTenantId(req: Request): string | null {
  const h = req.headers["x-tenant-id"];
  if (!h || Array.isArray(h)) return null;
  return h;
}

function getAuthHeaders(req: Request): Record<string, string> {
  const headers: Record<string, string> = {};
  const tenantId = req.headers["x-tenant-id"];
  const userId   = req.headers["x-user-id"];
  const role     = req.headers["x-user-role"];
  const authz    = req.headers["authorization"];
  if (tenantId && !Array.isArray(tenantId)) headers["x-tenant-id"] = tenantId;
  if (userId   && !Array.isArray(userId))   headers["x-user-id"]   = userId;
  if (role     && !Array.isArray(role))     headers["x-user-role"] = role;
  if (authz    && !Array.isArray(authz))    headers["authorization"] = authz;
  return headers;
}

const SERVICES = {
  auth:        process.env["AUTH_SERVICE_URL"]        ?? "http://localhost:3001",
  finance:     process.env["FINANCE_SERVICE_URL"]     ?? "http://localhost:3015",
  commerce:    process.env["COMMERCE_SERVICE_URL"]    ?? "http://localhost:3003",
  procurement: process.env["PROCUREMENT_SERVICE_URL"] ?? "http://localhost:3015",
  projects:    process.env["PROJECT_SERVICE_URL"]     ?? "http://localhost:3007",
  tickets:     process.env["TICKET_SERVICE_URL"]      ?? "http://localhost:3007",
  crm:         process.env["CRM_SERVICE_URL"]         ?? "http://localhost:3003",
};

const FETCH_TIMEOUT_MS = 5_000;

async function safeFetch(url: string, headers: Record<string, string>): Promise<unknown[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, { headers, signal: controller.signal });
    if (!res.ok) return [];
    const data = await res.json() as unknown;
    return Array.isArray(data) ? data : (data as { data?: unknown[] }).data ?? [];
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

// ── GET /reports/branch-summary ────────────────────────────────────────────
/**
 * Returns a summary of key metrics grouped by branch for the tenant.
 * Fetches branches from auth-service, then queries each domain service
 * with X-Branch-Id set to aggregate per-branch counts.
 */
router.get("/branch-summary", async (req: Request, res: Response) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    res.status(400).json({ error: "Missing x-tenant-id header" });
    return;
  }

  const baseHeaders = getAuthHeaders(req);

  // 1. Fetch all branches for this tenant
  let branches: Array<{ id: string; name: string; branchCode?: string | null }> = [];
  try {
    const branchRes = await fetch(`${SERVICES.auth}/branches`, {
      headers: baseHeaders,
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (branchRes.ok) {
      const body = await branchRes.json() as { branches?: typeof branches } | typeof branches;
      branches = Array.isArray(body) ? body : (body as { branches?: typeof branches }).branches ?? [];
    }
  } catch {
    // fall through — return empty summary
  }

  if (branches.length === 0) {
    res.json({ branches: [], summary: [] });
    return;
  }

  // 2. For each branch, fetch counts from domain services in parallel
  const summary = await Promise.all(
    branches.map(async (branch) => {
      const branchHeaders = { ...baseHeaders, "x-branch-id": branch.id };

      const [orders, pos, projects, tickets, accounts] = await Promise.all([
        safeFetch(`${SERVICES.commerce}/orders`,                    branchHeaders),
        safeFetch(`${SERVICES.procurement}/purchase-orders`,        branchHeaders),
        safeFetch(`${SERVICES.projects}/projects`,                  branchHeaders),
        safeFetch(`${SERVICES.tickets}/tickets`,                    branchHeaders),
        safeFetch(`${SERVICES.crm}/accounts`,                       branchHeaders),
      ]);

      // Revenue: sum commerce order totals
      const revenue = (orders as Array<{ total?: string | number }>)
        .reduce((sum, o) => sum + parseFloat(String(o.total ?? "0")), 0);

      return {
        branchId:   branch.id,
        branchName: branch.name,
        branchCode: branch.branchCode ?? null,
        metrics: {
          revenue:      Math.round(revenue * 100) / 100,
          orderCount:   orders.length,
          poCount:      pos.length,
          projectCount: projects.length,
          ticketCount:  tickets.length,
          accountCount: accounts.length,
        },
      };
    })
  );

  res.json({ branches, summary });
});

// ── GET /reports/cross-branch ──────────────────────────────────────────────
/**
 * Consolidated cross-branch report with optional drill-down.
 *
 * Query params:
 *   metric    — "revenue" | "orders" | "tickets" | "projects" | "procurement" (default: all)
 *   branchIds — comma-separated UUIDs to filter (default: all branches)
 */
router.get("/cross-branch", async (req: Request, res: Response) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    res.status(400).json({ error: "Missing x-tenant-id header" });
    return;
  }

  const baseHeaders = getAuthHeaders(req);
  const metricParam  = String(req.query["metric"]    ?? "all");
  const branchFilter = String(req.query["branchIds"] ?? "")
    .split(",")
    .map(s => s.trim())
    .filter(Boolean);

  // 1. Fetch branches
  let branches: Array<{ id: string; name: string; branchCode?: string | null }> = [];
  try {
    const branchRes = await fetch(`${SERVICES.auth}/branches`, {
      headers: baseHeaders,
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (branchRes.ok) {
      const body = await branchRes.json() as { branches?: typeof branches } | typeof branches;
      branches = Array.isArray(body) ? body : (body as { branches?: typeof branches }).branches ?? [];
    }
  } catch {
    // fall through
  }

  // Apply branch filter if provided
  const targetBranches = branchFilter.length > 0
    ? branches.filter(b => branchFilter.includes(b.id))
    : branches;

  const wantAll        = metricParam === "all";
  const wantRevenue    = wantAll || metricParam === "revenue";
  const wantOrders     = wantAll || metricParam === "orders";
  const wantTickets    = wantAll || metricParam === "tickets";
  const wantProjects   = wantAll || metricParam === "projects";
  const wantProcure    = wantAll || metricParam === "procurement";

  // 2. Aggregate per branch
  const rows = await Promise.all(
    targetBranches.map(async (branch) => {
      const bh = { ...baseHeaders, "x-branch-id": branch.id };

      const [orders, pos, projects, tickets] = await Promise.all([
        (wantRevenue || wantOrders) ? safeFetch(`${SERVICES.commerce}/orders`,             bh) : Promise.resolve([]),
        wantProcure                 ? safeFetch(`${SERVICES.procurement}/purchase-orders`, bh) : Promise.resolve([]),
        wantProjects                ? safeFetch(`${SERVICES.projects}/projects`,           bh) : Promise.resolve([]),
        wantTickets                 ? safeFetch(`${SERVICES.tickets}/tickets`,             bh) : Promise.resolve([]),
      ]);

      const revenue = (orders as Array<{ total?: string | number }>)
        .reduce((sum, o) => sum + parseFloat(String(o.total ?? "0")), 0);

      const result: Record<string, unknown> = {
        branchId:   branch.id,
        branchName: branch.name,
        branchCode: branch.branchCode ?? null,
      };

      if (wantRevenue || wantOrders) {
        result["revenue"]    = Math.round(revenue * 100) / 100;
        result["orderCount"] = orders.length;
      }
      if (wantProcure)  result["poCount"]      = pos.length;
      if (wantProjects) result["projectCount"] = projects.length;
      if (wantTickets)  result["ticketCount"]  = tickets.length;

      return result;
    })
  );

  // 3. Compute totals across all branches
  const totals: Record<string, number> = {};
  for (const row of rows) {
    for (const [key, val] of Object.entries(row)) {
      if (typeof val === "number") {
        totals[key] = (totals[key] ?? 0) + val;
      }
    }
  }
  delete totals["branchId"]; // not a metric

  res.json({
    metric:   metricParam,
    filtered: branchFilter.length > 0,
    totals,
    rows,
  });
});

export default router;
