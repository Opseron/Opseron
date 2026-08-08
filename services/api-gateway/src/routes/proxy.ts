import { Router, type Request, type Response, type NextFunction } from "express";
import { CREATE_ACTIONS, filterNavRegistryResponse } from "@Opseron/shared/nav/registry.js";
import { hasModuleAccess } from "@Opseron/shared/middleware/requirePermission.js";
import { getOrCreateBreaker, CircuitBreakerOpenError } from "@Opseron/shared/circuitBreaker.js";
import { internalServiceToken } from "@Opseron/shared/middleware/requireInternalToken.js";
import { createProxyMiddleware } from "http-proxy-middleware";
import { authRateLimit, loginRateLimitForAuth } from "../middleware/rateLimit.js";
import { validateAuthBody } from "../middleware/validate.js";
import { verifyGatewayJwtSync, isRs256Mode } from "../jwt.js";
import { logger } from "../logger.js";
import type { IncomingMessage } from "node:http";

const router = Router();

/** Circuit breaker config for outbound search fan-out calls (3 failures → open 30s) */
const SEARCH_BREAKER_CONFIG = { failureThreshold: 3, successThreshold: 2, timeoutMs: 30_000 };

const services: Record<string, string> = {
  auth: process.env["AUTH_SERVICE_URL"] ?? "http://localhost:3001",
  users: process.env["USER_SERVICE_URL"] ?? "http://localhost:3010",
  leads: process.env["LEAD_SERVICE_URL"] ?? "http://localhost:3003",
  presales: process.env["PRESALES_SERVICE_URL"] ?? "http://localhost:3003",
  vendors: process.env["VENDOR_SERVICE_URL"] ?? "http://localhost:3003",
  quotations: process.env["QUOTATION_SERVICE_URL"] ?? "http://localhost:3003",
  projects: process.env["PROJECT_SERVICE_URL"] ?? "http://localhost:3007",
  tickets: process.env["TICKET_SERVICE_URL"] ?? "http://localhost:3007",
  knowledge: process.env["KNOWLEDGE_SERVICE_URL"] ?? "http://localhost:3009",
  platform: process.env["PLATFORM_SERVICE_URL"] ?? "http://localhost:3009",
  collaboration: process.env["COLLAB_SERVICE_URL"] ?? "http://localhost:3010",
  notifications: process.env["NOTIFICATION_SERVICE_URL"] ?? "http://localhost:3010",
  workflows: process.env["WORKFLOW_SERVICE_URL"] ?? "http://localhost:3007",
  files: process.env["FILE_SERVICE_URL"] ?? "http://localhost:3009",
  reports: process.env["REPORTS_SERVICE_URL"] ?? "http://localhost:3009",
  finance: process.env["FINANCE_SERVICE_URL"] ?? "http://localhost:3015",
  hr: process.env["HR_SERVICE_URL"] ?? "http://localhost:3010",
  procurement: process.env["PROCUREMENT_SERVICE_URL"] ?? "http://localhost:3015",
  mrp: process.env["MRP_SERVICE_URL"] ?? "http://localhost:3007",
  crm: process.env["CRM_SERVICE_URL"] ?? "http://localhost:3003",
  marketing: process.env["MARKETING_SERVICE_URL"] ?? "http://localhost:3003",
  commerce: process.env["COMMERCE_SERVICE_URL"] ?? "http://localhost:3003",
  catalog: process.env["CATALOG_SERVICE_URL"] ?? "http://localhost:3003",
  developer: process.env["DEVELOPER_SERVICE_URL"] ?? "http://localhost:3009",
  integrations: process.env["INTEGRATION_SERVICE_URL"] ?? "http://localhost:3009",
  compliance: process.env["COMPLIANCE_SERVICE_URL"] ?? "http://localhost:3009",
  config: process.env["CONFIG_SERVICE_URL"] ?? "http://localhost:3009",
  launcher: process.env["LAUNCHER_SERVICE_URL"] ?? "http://localhost:3027",
  service: process.env["SERVICE_SERVICE_URL"] ?? "http://localhost:3028",
  copilot: process.env["COPILOT_SERVICE_URL"] ?? "http://localhost:3009",
  job: process.env["JOB_SERVICE_URL"] ?? "http://localhost:3009",
};

// ── Upstream response sanitization ─────────────────────────────────────────
// 1. Strip implementation-leaking headers (x-powered-by, server, ...).
// 2. Never forward upstream Set-Cookie EXCEPT the auth-service session
//    cookies (rc_rt / rc_td) on auth-service paths — all other upstream
//    cookies are dropped.
const STRIPPED_RESPONSE_HEADERS = [
  "x-powered-by",
  "server",
  "x-aspnet-version",
  "x-aspnetmvc-version",
  "x-backend-server",
];

const AUTH_COOKIE_WHITELIST = new Set(["rc_rt", "rc_td"]);

function isAuthServiceUpstream(req: Request): boolean {
  const url = req.originalUrl ?? req.url ?? "";
  return url.startsWith("/api/auth") || url.startsWith("/api/invites");
}

function sanitizeUpstreamResponse(req: Request, proxyRes: IncomingMessage): void {
  const headers = proxyRes.headers;
  for (const header of STRIPPED_RESPONSE_HEADERS) {
    delete headers[header];
  }

  const setCookie = headers["set-cookie"];
  if (!setCookie) return;

  const isAuthUpstream = isAuthServiceUpstream(req);
  const cookies = Array.isArray(setCookie) ? setCookie : [setCookie];
  const allowed = cookies.filter((cookie) => {
    const name = cookie.split("=")[0]!.trim();
    return isAuthUpstream && AUTH_COOKIE_WHITELIST.has(name);
  });

  if (allowed.length === 0) {
    delete headers["set-cookie"];
  } else {
    headers["set-cookie"] = allowed;
  }
}

/** Generic upstream failure body — no internal error detail is ever exposed. */
function upstreamErrorBody(status: number): { error: string; status: number } {
  return { error: "UPSTREAM_ERROR", status };
}

function logProxyError(target: string, reqUrl: string | undefined, err: unknown): void {
  const code = err && typeof err === "object" && "code" in err
    ? String((err as NodeJS.ErrnoException).code)
    : undefined;
  logger.error(
    { err, target, path: reqUrl ?? "", code },
    `[api-gateway] Proxy error to ${target}${reqUrl ?? ""}`,
  );
}

function proxyErrorStatus(err: unknown): number {
  const code = err && typeof err === "object" && "code" in err
    ? String((err as NodeJS.ErrnoException).code)
    : undefined;
  return code === "ECONNREFUSED" || code === "ECONNRESET" ? 503 : 502;
}

/**
 * Express strips the mount segment before forwarding; many upstream services still
 * expect that prefix (e.g. marketing mounts `/attribution/*` but the proxy only
 * receives `/report`). This rewrites to `upstreamMount + remainder`.
 */
function makeProxyPreserveMount(target: string, upstreamMount: string) {
  const base = upstreamMount.replace(/\/$/, "");
  return createProxyMiddleware({
    target,
    changeOrigin: true,
    pathRewrite: (path: string) => {
      const p = path.startsWith("/") ? path : `/${path}`;
      if (p === base || p.startsWith(`${base}/`)) return p;
      if (p === "" || p === "/") return base || "/";
      return `${base}${p}`;
    },
    on: {
      proxyReq: (proxyReq, req) => {
        const tenantId = req.headers["x-tenant-id"];
        const userId = req.headers["x-user-id"];
        const userRole = req.headers["x-user-role"];
        const authz = req.headers["authorization"];
        if (tenantId) proxyReq.setHeader("x-tenant-id", tenantId as string);
        if (userId) proxyReq.setHeader("x-user-id", userId as string);
        if (userRole) proxyReq.setHeader("x-user-role", userRole as string);
        if (authz) proxyReq.setHeader("authorization", authz as string);
        const branchId = req.headers["x-branch-id"];
        if (branchId) proxyReq.setHeader("x-branch-id", branchId as string);
        const moduleRoles = req.headers["x-module-roles"];
        if (moduleRoles) proxyReq.setHeader("x-module-roles", moduleRoles as string);
        if (internalServiceToken()) proxyReq.setHeader("x-internal-token", internalServiceToken() as string);
        const method = req.method?.toUpperCase();
        if (!method || !["POST", "PUT", "PATCH", "DELETE"].includes(method)) return;
        const body = (req as unknown as { body?: unknown }).body;
        if (!body || typeof body !== "object") {
          proxyReq.setHeader("Content-Length", "0");
          return;
        }
        const bodyData = JSON.stringify(body);
        if (!bodyData || bodyData === "{}") {
          proxyReq.setHeader("Content-Length", "0");
          return;
        }
        proxyReq.setHeader("Content-Type", "application/json");
        proxyReq.setHeader("Content-Length", Buffer.byteLength(bodyData));
        proxyReq.write(bodyData);
      },
      proxyRes: (proxyRes, req) => {
        sanitizeUpstreamResponse(req as Request, proxyRes);
      },
      error: (err, req, res) => {
        logProxyError(target, req.url, err);
        const status = proxyErrorStatus(err);
        (res as Response).status(status).json(upstreamErrorBody(status));
      },
    },
  });
}

function makeProxy(target: string) {
  return createProxyMiddleware({
    target,
    changeOrigin: true,
    on: {
      proxyReq: (proxyReq, req) => {
        const tenantId = req.headers["x-tenant-id"];
        const userId = req.headers["x-user-id"];
        const userRole = req.headers["x-user-role"];
        const authz = req.headers["authorization"];
        if (tenantId) proxyReq.setHeader("x-tenant-id", tenantId as string);
        if (userId) proxyReq.setHeader("x-user-id", userId as string);
        if (userRole) proxyReq.setHeader("x-user-role", userRole as string);
        if (authz) proxyReq.setHeader("authorization", authz as string);
        const branchId = req.headers["x-branch-id"];
        if (branchId) proxyReq.setHeader("x-branch-id", branchId as string);
        const moduleRoles = req.headers["x-module-roles"];
        if (moduleRoles) proxyReq.setHeader("x-module-roles", moduleRoles as string);
        if (internalServiceToken()) proxyReq.setHeader("x-internal-token", internalServiceToken() as string);
        const method = req.method?.toUpperCase();
        if (!method || !["POST", "PUT", "PATCH", "DELETE"].includes(method)) return;
        const body = (req as unknown as { body?: unknown }).body;
        if (!body || typeof body !== "object") {
          proxyReq.setHeader("Content-Length", "0");
          return;
        }
        const bodyData = JSON.stringify(body);
        if (!bodyData || bodyData === "{}") {
          proxyReq.setHeader("Content-Length", "0");
          return;
        }
        proxyReq.setHeader("Content-Type", "application/json");
        proxyReq.setHeader("Content-Length", Buffer.byteLength(bodyData));
        proxyReq.write(bodyData);
      },
      proxyRes: (proxyRes, req) => {
        sanitizeUpstreamResponse(req as Request, proxyRes);
      },
      error: (err, req, res) => {
        logProxyError(target, req.url, err);
        const status = proxyErrorStatus(err);
        (res as Response).status(status).json(upstreamErrorBody(status));
      },
    },
  });
}

/**
 * Module-role gate for proxied routes that are not covered by a service-level
 * permission check. Mirrors the search fan-out gate: admin wildcard user roles
 * bypass; an explicit map is enforced (module absent from the map → 403).
 *
 * P3.6.8: the `x-module-roles` / `x-selected-modules` headers are recomputed
 * from the verified JWT in authMiddleware — never client-supplied. A user can
 * only claim a role for a module they actually navigated to (the module must be
 * in x-selected-modules) AND that their JWT module-roles map grants.
 */
export function requireModuleRole(module: string) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const role = String(req.headers["x-user-role"] ?? "");
    if (role === "admin" || role === "*") { next(); return; }
    // The module must be one of the user's selected modules. An ABSENT header
    // means "all modules selected" (mirrors /nav/registry + requirePermission);
    // a present header that excludes the module denies the request.
    const modulesHdr = req.headers["x-selected-modules"];
    if (modulesHdr) {
      const selected = String(modulesHdr).split(",").map((m) => m.trim()).filter(Boolean);
      if (!selected.includes(module)) {
        res.status(403).json({ error: "Insufficient permissions", module });
        return;
      }
    }
    const moduleRoles = String(req.headers["x-module-roles"] ?? "");
    if (!hasModuleAccess(moduleRoles || undefined, module)) {
      res.status(403).json({ error: "Insufficient permissions", module });
      return;
    }
    next();
  };
}

router.get("/search", async (req, res) => {
  const q = String(req.query["q"] ?? "").trim();
  const limit = Math.min(parseInt(String(req.query["limit"] ?? "5"), 10), 20);
  if (!q) {
    res.json([]);
    return;
  }

  const tenantId = String(req.headers["x-tenant-id"] ?? "");
  const userId = String(req.headers["x-user-id"] ?? "");
  const role = String(req.headers["x-user-role"] ?? "");
  const auth = String(req.headers["authorization"] ?? "");
  const branchId = String(req.headers["x-branch-id"] ?? "");
  const moduleRoles = String(req.headers["x-module-roles"] ?? "");
  const userTeamId = String(req.headers["x-user-team-id"] ?? "");
  const userTerritoryId = String(req.headers["x-user-territory-id"] ?? "");
  const departmentIds = String(req.headers["x-department-ids"] ?? "");
  const commonHeaders: Record<string, string> = {
    "x-tenant-id": tenantId,
    "x-user-id": userId,
    "x-user-role": role,
  };
  if (auth) commonHeaders["authorization"] = auth;
  if (branchId) commonHeaders["x-branch-id"] = branchId;
  if (moduleRoles) commonHeaders["x-module-roles"] = moduleRoles;
  if (userTeamId) commonHeaders["x-user-team-id"] = userTeamId;
  if (userTerritoryId) commonHeaders["x-user-territory-id"] = userTerritoryId;
  if (departmentIds) commonHeaders["x-department-ids"] = departmentIds;

  const targets: Array<{ module: string; url: string }> = [
    { module: "leads",       url: `${services["leads"]}/api/leads/search?q=${encodeURIComponent(q)}&limit=${limit}` },
    { module: "knowledge",   url: `${services["knowledge"]}/api/knowledge?search=${encodeURIComponent(q)}&limit=${limit}` },
    { module: "presales",    url: `${services["presales"]}/api/presales/search?q=${encodeURIComponent(q)}&limit=${limit}` },
    { module: "hr",          url: `${services["users"]}/api/users/search?q=${encodeURIComponent(q)}&limit=${limit}` },
    { module: "vendors",     url: `${services["vendors"]}/api/vendors/search?q=${encodeURIComponent(q)}&limit=${limit}` },
    { module: "quotations",  url: `${services["quotations"]}/api/quotations/search?q=${encodeURIComponent(q)}&limit=${limit}` },
    { module: "projects",    url: `${services["projects"]}/api/projects/search?q=${encodeURIComponent(q)}&limit=${limit}` },
    { module: "tickets",     url: `${services["tickets"]}/api/tickets/search?q=${encodeURIComponent(q)}&limit=${limit}` },
    { module: "crm",         url: `${services["crm"]}/api/crm/search?q=${encodeURIComponent(q)}&limit=${limit}` },
    { module: "finance",     url: `${services["finance"]}/api/finance/search?q=${encodeURIComponent(q)}&limit=${limit}` },
    { module: "hr",          url: `${services["hr"]}/api/hr/search?q=${encodeURIComponent(q)}&limit=${limit}` },
    { module: "procurement", url: `${services["procurement"]}/api/procurement/search?q=${encodeURIComponent(q)}&limit=${limit}` },
    { module: "catalog",     url: `${services["catalog"]}/api/catalog/search?q=${encodeURIComponent(q)}&limit=${limit}` },
    { module: "marketing",   url: `${services["marketing"]}/api/marketing/search?q=${encodeURIComponent(q)}&limit=${limit}` },
    { module: "commerce",    url: `${services["commerce"]}/api/commerce/search?q=${encodeURIComponent(q)}&limit=${limit}` },
    { module: "mrp",         url: `${services["mrp"]}/api/mrp/search?q=${encodeURIComponent(q)}&limit=${limit}` },
    { module: "service",     url: `${services["service"]}/search?q=${encodeURIComponent(q)}&limit=${limit}` },
  ];

  // FAIL-CLOSED module gate: only admin/* (or a per-module role granting the
  // module) can search a provider. An absent or malformed x-module-roles map
  // denies the request — ambiguity never grants access.
  const isGlobalAdmin = role === "admin" || role === "*";
  if (!isGlobalAdmin && moduleRoles === "") {
    res.status(403).json({ error: "MODULE_ACCESS_DENIED", message: "Module access could not be determined" });
    return;
  }
  let moduleRolesParsed: unknown;
  if (!isGlobalAdmin && moduleRoles !== "") {
    try {
      moduleRolesParsed = JSON.parse(moduleRoles);
    } catch {
      res.status(403).json({ error: "MODULE_ACCESS_DENIED", message: "Module access could not be determined" });
      return;
    }
    if (moduleRolesParsed === null || typeof moduleRolesParsed !== "object" || Array.isArray(moduleRolesParsed)) {
      res.status(403).json({ error: "MODULE_ACCESS_DENIED", message: "Module access could not be determined" });
      return;
    }
  }

  const providerGranted = (target: { module: string }): boolean => {
    if (isGlobalAdmin) return true;
    return hasModuleAccess(moduleRoles || undefined, target.module) === true;
  };

  try {
    const raw = await Promise.all(
      targets.map(async (target) => {
        if (!providerGranted(target)) return [];
        const breaker = getOrCreateBreaker(`search:${target.module}`, SEARCH_BREAKER_CONFIG);
        try {
          return await breaker.execute(async () => {
            const controller = new AbortController();
            const timeout = setTimeout(() => controller.abort(), 5000);
            try {
              const response = await fetch(target.url, {
                headers: commonHeaders,
                signal: controller.signal,
              });
              if (!response.ok) return [];
              const data = (await response.json()) as unknown;
              if (Array.isArray(data)) return data as unknown[];
              if (data && typeof data === "object" && Array.isArray((data as { items?: unknown }).items)) {
                return (data as { items: unknown[] }).items;
              }
              return [];
            } finally {
              clearTimeout(timeout);
            }
          });
        } catch (err) {
          if (err instanceof CircuitBreakerOpenError) {
            logger.warn(`[api-gateway] Circuit open for search:${target.module} — skipping provider`);
            return [];
          }
          return [];
        }
      }),
    );

    const flattened = raw.flat() as Array<{ type?: string } & Record<string, unknown>>;
    const grouped = flattened.reduce<Record<string, unknown[]>>((acc, item) => {
      const key = item.type ?? "other";
      if (!acc[key]) acc[key] = [];
      if (acc[key]!.length < 20) acc[key]!.push(item);
      return acc;
    }, {});

    res.json({ results: grouped });
  } catch {
    res.status(500).json({ error: "Internal server error" });
  }
});

// SSE pass-through routes — must be registered BEFORE the catch-all proxy routes.
// These bypass makeProxy (which buffers the body) to avoid blocking the event stream.
// NOTE: Uses function-based pathRewrite because Express strips the matched prefix
// from req.url for router.get/use handlers, leaving an empty string that the
// object-based pathRewrite can't match.
router.use(
  "/collaboration/stream",
  createProxyMiddleware({
    target: services["collaboration"]!,
    changeOrigin: true,
    selfHandleResponse: false,
    pathRewrite: () => "/api/collaboration/stream",
    on: {
      proxyReq: (proxyReq, req) => {
        const tenantId = req.headers["x-tenant-id"];
        const userId = req.headers["x-user-id"];
        if (tenantId) proxyReq.setHeader("x-tenant-id", tenantId);
        if (userId) proxyReq.setHeader("x-user-id", userId);
      },
      proxyRes: (proxyRes, req) => {
        sanitizeUpstreamResponse(req as Request, proxyRes);
      },
      error: (_err, _req, res) => {
        (res as Response)
          .status(502)
          .json({ error: "UPSTREAM_ERROR", status: 502 });
      },
    },
  }),
);

router.use(
  "/notifications/stream",
  createProxyMiddleware({
    target: services["notifications"]!,
    changeOrigin: true,
    selfHandleResponse: false,
    pathRewrite: () => "/api/notifications/stream",
    on: {
      proxyReq: (proxyReq, req) => {
        // Ensure SSE upstream always receives tenant/user context.
        // EventSource can't set headers, so the frontend passes `?token=...`
        // — authMiddleware has already verified it and populated the headers.
        // This synchronous decode is a last-resort fallback (HMAC mode only;
        // RS256 requires an async JWKS lookup, which authMiddleware handled).
        const tenantIdHeader = req.headers["x-tenant-id"];
        const userIdHeader = req.headers["x-user-id"];

        let tenantId = typeof tenantIdHeader === "string" ? tenantIdHeader : undefined;
        let userId = typeof userIdHeader === "string" ? userIdHeader : undefined;

        if ((!tenantId || !userId) && !isRs256Mode()) {
          const token = typeof (req as unknown as { query?: Record<string, unknown> }).query?.["token"] === "string"
            ? String((req as unknown as { query: Record<string, unknown> }).query["token"])
            : undefined;
          if (token) {
            try {
              const decoded = verifyGatewayJwtSync(token);
              tenantId = tenantId ?? decoded.tenantId;
              userId = userId ?? decoded.sub;
            } catch {
              // ignore; auth middleware will handle invalid tokens elsewhere
            }
          }
        }

        if (tenantId) proxyReq.setHeader("x-tenant-id", tenantId);
        if (userId) proxyReq.setHeader("x-user-id", userId);
      },
      proxyRes: (proxyRes, req) => {
        sanitizeUpstreamResponse(req as Request, proxyRes);
      },
      error: (_err, _req, res) => {
        (res as Response)
          .status(502)
          .json({ error: "UPSTREAM_ERROR", status: 502 });
      },
    },
  }),
);

// ── /nav/* — shell navigation registry (@Opseron/shared/nav/registry.js) ───────

router.get("/nav/registry", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string | undefined;
  const subdomain = (req.headers["x-subdomain"] as string | undefined) ?? "app";

  // Use tier-filtered modules from JWT (x-selected-modules header) as primary source
  const hdrModules = req.headers["x-selected-modules"] as string | undefined;
  let selectedModules: string[] | null = null;

  if (hdrModules) {
    selectedModules = hdrModules.split(",").filter(Boolean);
  } else if (tenantId) {
    // Fallback: fetch raw onboarding data from auth service (not tier-filtered)
    try {
      const authUrl = services["auth"]!;
      const r = await fetch(`${authUrl}/tenants/onboarding`, {
        headers: { "x-tenant-id": tenantId },
      });
      if (r.ok) {
        const data = await r.json() as { onboardingData?: { selectedModules?: string[] } };
        if (Array.isArray(data.onboardingData?.selectedModules) && data.onboardingData!.selectedModules!.length > 0) {
          selectedModules = data.onboardingData!.selectedModules!;
        }
      }
    } catch {
      // fall through — show full registry on error
    }
  }

  res.json(filterNavRegistryResponse(subdomain, selectedModules));
});

router.get("/nav/create-actions", (_req: Request, res: Response) => {
  res.json({ actions: CREATE_ACTIONS });
});

// Favorites are persisted in Auth_Service — proxy to /auth/favorites
router.get("/nav/favorites", async (req: Request, res: Response) => {
  const authUrl = services["auth"]!;
  try {
    const response = await fetch(`${authUrl}/favorites`, {
      headers: {
        "x-user-id": String(req.headers["x-user-id"] ?? ""),
        "x-tenant-id": String(req.headers["x-tenant-id"] ?? ""),
      },
    });
    const data = await response.json();
    res.status(response.status).json(data);
  } catch {
    res.status(502).json({ error: "Bad Gateway", message: "Auth service unavailable" });
  }
});

router.post("/nav/favorites", async (req: Request, res: Response) => {
  const authUrl = services["auth"]!;
  const { itemId } = req.body as { itemId?: string };
  if (!itemId) { res.status(400).json({ error: "itemId required" }); return; }
  try {
    const response = await fetch(`${authUrl}/favorites`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-user-id": String(req.headers["x-user-id"] ?? ""),
        "x-tenant-id": String(req.headers["x-tenant-id"] ?? ""),
      },
      body: JSON.stringify({ itemId }),
    });
    const data = await response.json();
    res.status(response.status).json(data);
  } catch {
    res.status(502).json({ error: "Bad Gateway", message: "Auth service unavailable" });
  }
});

router.delete("/nav/favorites/:itemId", async (req: Request, res: Response) => {
  const authUrl = services["auth"]!;
  const itemId = String(req.params["itemId"] ?? "");
  try {
    const response = await fetch(`${authUrl}/favorites/${encodeURIComponent(itemId)}`, {
      method: "DELETE",
      headers: {
        "x-user-id": String(req.headers["x-user-id"] ?? ""),
        "x-tenant-id": String(req.headers["x-tenant-id"] ?? ""),
      },
    });
    const data = await response.json();
    res.status(response.status).json(data);
  } catch {
    res.status(502).json({ error: "Bad Gateway", message: "Auth service unavailable" });
  }
});

// ── Admin routes ─────────────────────────────────────────────────────────────
const JOB_SERVICE_URL = process.env["JOB_SERVICE_URL"] ?? "http://localhost:3009";

router.get("/admin/jobs", async (req: Request, res: Response) => {
  const role = String(req.headers["x-user-role"] ?? "");
  if (role !== "admin") {
    res.status(403).json({ error: "Forbidden", message: "Admin access required" });
    return;
  }
  try {
    const response = await fetch(`${JOB_SERVICE_URL}/api/jobs`);
    const data = await response.json();
    res.status(response.status).json(data);
  } catch {
    res.status(502).json({ error: "Bad Gateway", message: "Job service unavailable" });
  }
});

// Copilot SSE streaming — must bypass makeProxy to avoid body buffering
router.post(
  "/copilot/chat",
  createProxyMiddleware({
    target: services["copilot"]!,
    changeOrigin: true,
    selfHandleResponse: false,
    pathRewrite: { "^/copilot/chat": "/api/copilot/chat" },
    on: {
      proxyReq: (proxyReq, req) => {
        const tenantId = req.headers["x-tenant-id"];
        const userId = req.headers["x-user-id"];
        if (tenantId) proxyReq.setHeader("x-tenant-id", tenantId);
        if (userId) proxyReq.setHeader("x-user-id", userId);
        const body = (req as unknown as { body?: unknown }).body;
        if (body && typeof body === "object") {
          const bodyData = JSON.stringify(body);
          proxyReq.setHeader("Content-Type", "application/json");
          proxyReq.setHeader("Content-Length", Buffer.byteLength(bodyData));
          proxyReq.write(bodyData);
        }
      },
      proxyRes: (proxyRes, req) => {
        sanitizeUpstreamResponse(req as Request, proxyRes);
      },
      error: (_err, _req, res) => {
        (res as Response)
          .status(502)
          .json({ error: "UPSTREAM_ERROR", status: 502 });
      },
    },
  }),
);

// ── Proxy routes ──────────────────────────────────────────────────────────────
// Invite routes — auth-service registers POST/GET/DELETE /invites and POST /invites/accept at root; preserve prefix after gateway strip.
router.use("/invites", makeProxyPreserveMount(services["auth"]!, "/invites"));
// Auth proxy — strict login rate limiting on credential endpoints + body validation.
router.use("/auth", authRateLimit, loginRateLimitForAuth, validateAuthBody, makeProxy(services["auth"]!));
router.use("/users", makeProxyPreserveMount(services["users"]!, "/api/users"));
router.use("/leads", makeProxyPreserveMount(services["leads"]!, "/api/leads"));
// Opportunity routes on lead-service live under /api/leads/opportunities/*; the
// legacy /api/opportunities mount alias serves the LEAD router (not the
// opportunity router), so forward external /opportunities/* to the canonical path.
router.use("/opportunities", makeProxyPreserveMount(services["leads"]!, "/api/leads/opportunities"));
router.use("/presales", makeProxyPreserveMount(services["presales"]!, "/api/presales"));
router.use("/vendors", makeProxyPreserveMount(services["vendors"]!, "/api/vendors"));
router.use("/quotations", makeProxyPreserveMount(services["quotations"]!, "/api/quotations"));
// Alias: /quotes/analytics/* → quotation-service /api/quotations/analytics/*
router.use("/quotes/analytics", createProxyMiddleware({
  target: services["quotations"]!,
  changeOrigin: true,
  pathRewrite: (path) => {
    if (path.startsWith("/quotes/analytics")) {
      return path.replace(/^\/quotes\/analytics/, "/api/quotations/analytics");
    }
    return `/api/quotations/analytics${path.startsWith("/") ? path : `/${path}`}`;
  },
  on: {
    proxyReq: (proxyReq, req) => {
      const tenantId = req.headers["x-tenant-id"];
      const userId = req.headers["x-user-id"];
      const userRole = req.headers["x-user-role"];
      const authz = req.headers["authorization"];
      if (tenantId) proxyReq.setHeader("x-tenant-id", tenantId as string);
      if (userId) proxyReq.setHeader("x-user-id", userId as string);
      if (userRole) proxyReq.setHeader("x-user-role", userRole as string);
      if (authz) proxyReq.setHeader("authorization", authz as string);
      const method = req.method?.toUpperCase();
      if (!method || !["POST", "PUT", "PATCH", "DELETE"].includes(method)) return;
      const body = (req as unknown as { body?: unknown }).body;
      if (!body || typeof body !== "object") return;
      const bodyData = JSON.stringify(body);
      if (!bodyData || bodyData === "{}") return;
      proxyReq.setHeader("Content-Type", "application/json");
      proxyReq.setHeader("Content-Length", Buffer.byteLength(bodyData));
      proxyReq.write(bodyData);
    },
    proxyRes: (proxyRes, req) => {
      sanitizeUpstreamResponse(req as Request, proxyRes);
    },
    error: (err, req, res) => {
      logProxyError(services["quotations"]!, req.url, err);
      const status = proxyErrorStatus(err);
      (res as Response).status(status).json(upstreamErrorBody(status));
    },
  },
}));
// Multi-currency endpoints (Task 44)
router.use("/currencies", makeProxyPreserveMount(services["quotations"]!, "/api/quotations/currencies"));
// Tax rate endpoints (Task 45)
router.use("/tax-rates", makeProxyPreserveMount(services["quotations"]!, "/api/quotations/tax-rates"));
// Quote templates and CPQ rule endpoints → quotation-service (Task 46)
router.use("/quote-templates", makeProxyPreserveMount(services["quotations"]!, "/api/quotations/quote-templates"));
router.use("/cpq-rules", createProxyMiddleware({
  target: services["quotations"]!,
  changeOrigin: true,
  pathRewrite: (path) => {
    const p = path.startsWith("/") ? path : `/${path}`;
    return `/api/quotations/cpq-rules${p}`;
  },
  on: {
    proxyReq: (proxyReq, req) => {
      const tenantId = req.headers["x-tenant-id"];
      const userId = req.headers["x-user-id"];
      const userRole = req.headers["x-user-role"];
      const authz = req.headers["authorization"];
      if (tenantId) proxyReq.setHeader("x-tenant-id", tenantId as string);
      if (userId) proxyReq.setHeader("x-user-id", userId as string);
      if (userRole) proxyReq.setHeader("x-user-role", userRole as string);
      if (authz) proxyReq.setHeader("authorization", authz as string);
      const branchId = req.headers["x-branch-id"];
      if (branchId) proxyReq.setHeader("x-branch-id", branchId as string);
      const moduleRoles = req.headers["x-module-roles"];
      if (moduleRoles) proxyReq.setHeader("x-module-roles", moduleRoles as string);
      const method = req.method?.toUpperCase();
      if (!method || !["POST", "PUT", "PATCH", "DELETE"].includes(method)) return;
      const body = (req as unknown as { body?: unknown }).body;
      if (!body || typeof body !== "object") {
        proxyReq.setHeader("Content-Length", "0");
        return;
      }
      const bodyData = JSON.stringify(body);
      if (!bodyData || bodyData === "{}") {
        proxyReq.setHeader("Content-Length", "0");
        return;
      }
      proxyReq.setHeader("Content-Type", "application/json");
      proxyReq.setHeader("Content-Length", Buffer.byteLength(bodyData));
      proxyReq.write(bodyData);
    },
    proxyRes: (proxyRes, req) => {
      sanitizeUpstreamResponse(req as Request, proxyRes);
    },
    error: (err, req, res) => {
      logProxyError(services["quotations"]!, req.url, err);
      const status = proxyErrorStatus(err);
      (res as Response).status(status).json(upstreamErrorBody(status));
    },
  },
}));
router.use("/quotes", makeProxyPreserveMount(services["quotations"]!, "/api/quotes"));
router.use("/projects", makeProxyPreserveMount(services["projects"]!, "/api/projects"));
router.use("/tickets", makeProxyPreserveMount(services["tickets"]!, "/api/tickets"));
router.use("/knowledge", makeProxyPreserveMount(services["knowledge"]!, "/api/knowledge"));
router.use("/collaboration", makeProxyPreserveMount(services["collaboration"]!, "/api/collaboration"));
// Short alias — collab-service exposes /activity, /threads, /presence at root (same as /collaboration/* upstream).
router.use("/collab", makeProxyPreserveMount(services["collaboration"]!, "/api/collab"));
router.use("/notifications", makeProxyPreserveMount(services["notifications"]!, "/api/notifications"));
router.use("/notification-preferences", createProxyMiddleware({
  target: services["notifications"]!,
  changeOrigin: true,
  pathRewrite: { "^/": "/api/notifications/notification-preferences/" },
  on: {
    proxyReq: (proxyReq, req) => {
      const method = req.method?.toUpperCase();
      if (!method || !["POST", "PUT", "PATCH", "DELETE"].includes(method)) return;
      const body = (req as unknown as { body?: unknown }).body;
      if (!body || typeof body !== "object") return;
      const bodyData = JSON.stringify(body);
      if (!bodyData || bodyData === "{}") return;
      proxyReq.setHeader("Content-Type", "application/json");
      proxyReq.setHeader("Content-Length", Buffer.byteLength(bodyData));
      proxyReq.write(bodyData);
    },
    proxyRes: (proxyRes, req) => {
      sanitizeUpstreamResponse(req as Request, proxyRes);
    },
    error: (err, req, res) => {
      logProxyError(services["notifications"]!, req.url, err);
      const status = proxyErrorStatus(err);
      (res as Response).status(status).json(upstreamErrorBody(status));
    },
  },
}));
router.use("/workflows", makeProxyPreserveMount(services["workflows"]!, "/api/workflows"));
router.use("/jobs", makeProxyPreserveMount(services["job"]!, "/api/jobs"));
// Platform-svc hosted engines — relationship engine, dynamic objects, import, lifecycle.
// NOTE: these must be registered BEFORE the /files catch-all below is NOT a concern here,
// but they must come before any broad `/` proxy (none exists for platform).
router.use("/relationships", makeProxyPreserveMount(services["platform"]!, "/api/relationships"));
router.use("/dynamic-objects", makeProxyPreserveMount(services["platform"]!, "/api/dynamic-objects"));
router.use("/import", requireModuleRole("config"), makeProxyPreserveMount(services["platform"]!, "/api/import"));
router.use("/lifecycle", makeProxyPreserveMount(services["platform"]!, "/api/lifecycle"));
router.use("/files", makeProxyPreserveMount(services["files"]!, "/api/files"));
router.use("/reports", makeProxyPreserveMount(services["reports"]!, "/api/reports"));
router.use("/finance", makeProxyPreserveMount(services["finance"]!, "/api/finance"));
// HR module gate — mirrors `/import` (requireModuleRole("config")); admin/*
// bypass, otherwise the caller's x-module-roles map must grant the `hr` module.
router.use("/hr", requireModuleRole("hr"), makeProxyPreserveMount(services["hr"]!, "/api/hr"));
router.use("/procurement", makeProxyPreserveMount(services["procurement"]!, "/api/procurement"));
router.use("/mrp", makeProxyPreserveMount(services["mrp"]!, "/api/mrp"));
router.use("/crm", makeProxyPreserveMount(services["crm"]!, "/api/crm"));
// Account/Contact/Activity sub-resource endpoints → crm-service (Task 46)
// CRM mounts these under /api/crm/accounts, /api/crm/contacts, /api/crm/activities so preserve prefix.
router.use("/accounts", makeProxyPreserveMount(services["crm"]!, "/api/crm/accounts"));
router.use("/contacts", makeProxyPreserveMount(services["crm"]!, "/api/crm/contacts"));
router.use("/activities", makeProxyPreserveMount(services["crm"]!, "/api/crm/activities"));
router.use("/marketing", makeProxyPreserveMount(services["marketing"]!, "/api/marketing"));
router.use("/automation", makeProxyPreserveMount(services["marketing"]!, "/api/automation"));
router.use("/attribution", makeProxyPreserveMount(services["marketing"]!, "/api/attribution"));
router.use("/email-templates", makeProxyPreserveMount(services["marketing"]!, "/api/marketing/email-templates"));
router.use("/lead-scores", makeProxyPreserveMount(services["marketing"]!, "/api/marketing/scoring"));
// Additional marketing top-level endpoints (Task 46)
router.use("/scoring-models", makeProxyPreserveMount(services["marketing"]!, "/api/marketing/scoring-models"));
router.use("/deliverability", makeProxyPreserveMount(services["marketing"]!, "/api/marketing/deliverability"));
router.use("/commerce", makeProxyPreserveMount(services["commerce"]!, "/api/commerce"));
router.use("/catalog", makeProxyPreserveMount(services["catalog"]!, "/api/catalog"));
router.use("/developer", makeProxyPreserveMount(services["developer"]!, "/api/developer"));
router.use("/integrations", makeProxyPreserveMount(services["integrations"]!, "/api/integrations"));
router.use("/compliance", makeProxyPreserveMount(services["compliance"]!, "/api/compliance"));
router.use("/config", makeProxyPreserveMount(services["config"]!, "/api/config"));
router.use("/approvals", makeProxyPreserveMount(services["config"]!, "/api/config/approvals"));
router.use("/launcher", makeProxy(services["launcher"]!));
router.use("/service", makeProxy(services["service"]!));
router.use("/ai", makeProxyPreserveMount(services["copilot"]!, "/api/copilot"));
router.use("/copilot/crm", makeProxyPreserveMount(services["copilot"]!, "/api/copilot/crm"));
router.use("/copilot/erp", makeProxyPreserveMount(services["copilot"]!, "/api/copilot/erp"));
router.use("/copilot", makeProxyPreserveMount(services["copilot"]!, "/api/copilot"));

export default router;
