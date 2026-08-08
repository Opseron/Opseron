import { Request, Response, NextFunction } from "express";
import { verifyGatewayJwt, GatewayJwtConfigError, GatewayJwtUnavailableError, type GatewayJwtPayload } from "../jwt.js";

// ---------------------------------------------------------------------------
// In-memory TTL cache for user team/territory context (tasks 33.4 & 33.5)
// Used as a fallback since ioredis is not in the project dependencies.
// ---------------------------------------------------------------------------
interface UserContext {
  teamId: string;
  territoryId: string;
  departmentIds: string[];
}

interface CacheEntry {
  value: UserContext;
  expiresAt: number;
}

const USER_CONTEXT_TTL_MS = 5 * 60 * 1000; // 5 minutes
const userContextCache = new Map<string, CacheEntry>();

function getCachedUserContext(key: string): UserContext | null {
  const entry = userContextCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    userContextCache.delete(key);
    return null;
  }
  return entry.value;
}

function setCachedUserContext(key: string, value: UserContext): void {
  userContextCache.set(key, { value, expiresAt: Date.now() + USER_CONTEXT_TTL_MS });
}

async function fetchUserContext(userId: string, tenantId: string): Promise<UserContext> {
  const authServiceUrl = process.env["AUTH_SERVICE_URL"] ?? "http://localhost:3001";
  try {
    const res = await fetch(`${authServiceUrl}/users/${userId}/context`, {
      headers: { "x-tenant-id": tenantId },
      signal: AbortSignal.timeout(2_000),
    });
    if (res.ok) {
      const data = (await res.json()) as {
        teamId?: string;
        territoryId?: string;
        departmentIds?: string[];
      };
      return {
        teamId: data.teamId ?? "",
        territoryId: data.territoryId ?? "",
        departmentIds: Array.isArray(data.departmentIds) ? data.departmentIds : [],
      };
    }
  } catch {
    // Auth_Service unreachable — fall through to safe defaults
  }
  return { teamId: "", territoryId: "", departmentIds: [] };
}

async function injectUserContextHeaders(
  userId: string,
  tenantId: string,
  req: Request,
): Promise<void> {
  const cacheKey = `user-context:${userId}:${tenantId}`;
  let context = getCachedUserContext(cacheKey);
  if (!context) {
    context = await fetchUserContext(userId, tenantId);
    setCachedUserContext(cacheKey, context);
  }
  req.headers["x-user-team-id"] = context.teamId;
  req.headers["x-user-territory-id"] = context.territoryId;
  req.headers["x-department-ids"] = context.departmentIds.join(",");
}

const PUBLIC_PATH_EXACT = new Set([
  "/auth/login",
  "/auth/register",
  "/auth/refresh",
  "/auth/validate",
  "/auth/forgot-password",
  "/auth/reset-password",
  "/auth/reset-password/validate",
  "/healthz",
]);

/**
 * Dev-only auth routes (`/auth/dev/*`) are reachable ONLY when running outside
 * production AND explicitly enabled via AUTH_DEV_ROUTES_ENABLED=true.
 * Default: off — the bypass can never be exploited in production.
 */
export function isDevAuthRouteEnabled(): boolean {
  return (
    process.env["NODE_ENV"] !== "production" &&
    process.env["AUTH_DEV_ROUTES_ENABLED"] === "true"
  );
}

function isPublicAuthPath(path: string, method: string): boolean {
  if (PUBLIC_PATH_EXACT.has(path)) return true;
  // Accept invitation is called from the logged-out shell route /accept-invite (proxied to auth POST /invites/accept).
  if (path === "/invites/accept" && method === "POST") return true;
  if (path === "/auth/tenants" && method === "POST") return true;
  if (path.startsWith("/auth/tenants/available")) return true;
  // Dev-only seed endpoint — double-gated (NODE_ENV + explicit env flag)
  if (path.startsWith("/auth/dev/")) return isDevAuthRouteEnabled();
  // Customer portal — unauthenticated by design (token-scoped access):
  //   * /api/tickets/portal/*            — submit ticket / check status by portalToken
  //   * POST /api/tickets/:id/portal-reply — customer replies to their portal ticket
  //   * /api/knowledge/articles/public   — public knowledge base articles
  if (path.startsWith("/api/tickets/portal/")) return true;
  if (method === "POST" && /^\/api\/tickets\/[^/]+\/portal-reply$/.test(path)) return true;
  if (path.startsWith("/api/knowledge/articles/public")) return true;
  return false;
}

export { isPublicAuthPath };

export async function authMiddleware(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const path = req.path;
  const method = (req.method ?? "GET").toUpperCase();

  if (isPublicAuthPath(path, method)) {
    return next();
  }

  const authHeader = req.headers["authorization"];
  // SSE endpoints use ?token= query param since EventSource can't set headers
  const queryToken = typeof req.query["token"] === "string" ? req.query["token"] : undefined;
  // X-Access-Token is injected by nginx after a successful /api/auth/validate call
  const gatewayToken = req.headers["x-access-token"] as string | undefined;
  const token = authHeader?.startsWith("Bearer ")
    ? authHeader.slice(7)
    : gatewayToken ?? queryToken ?? req.cookies?.["access_token"];

  if (!token) {
    res.status(401).json({ error: "Unauthorized", message: "No token provided" });
    return;
  }

  // Preserve the client-provided x-tenant-id BEFORE it is overwritten by the
  // JWT tenant claim — the tenant middleware uses it to enforce binding
  // (a JWT for tenant A must not be used against tenant B).
  const clientTenantId = typeof req.headers["x-tenant-id"] === "string"
    ? req.headers["x-tenant-id"]
    : undefined;
  req.clientTenantId = clientTenantId;

  // P3.6.8 — inbound identity headers are NEVER trusted. Delete every
  // client-supplied x-user-* / x-module-roles / x-selected-modules value and
  // re-derive from the verified JWT below, so a forged header cannot survive
  // when the JWT lacks the claim (e.g. a JWT without moduleRoles must NOT
  // inherit a client-sent x-module-roles: {"hr":"admin"}).
  delete req.headers["x-user-id"];
  delete req.headers["x-user-role"];
  delete req.headers["x-user-email"];
  delete req.headers["x-selected-modules"];
  delete req.headers["x-module-roles"];

  let decoded: GatewayJwtPayload;
  try {
    decoded = await verifyGatewayJwt(token);
  } catch (err) {
    if (err instanceof GatewayJwtConfigError) {
      res.status(500).json({ error: "Internal Server Error", message: "JWT secret not configured" });
      return;
    }
    if (err instanceof GatewayJwtUnavailableError) {
      res.status(503).json({ error: "AUTH_VERIFICATION_UNAVAILABLE", message: "Token verification is temporarily unavailable" });
      return;
    }
    res.status(401).json({ error: "Unauthorized", message: "Invalid or expired token" });
    return;
  }

  req.headers["x-user-id"] = decoded.sub;
  req.headers["x-tenant-id"] = decoded.tenantId;
  req.headers["x-user-role"] = decoded.role;
  req.headers["x-user-email"] = decoded.email;
  req.headers["x-selected-modules"] = (decoded.selectedModules ?? []).join(",");
  // Forward per-user module roles as a JSON-encoded header
  if (decoded.moduleRoles && Object.keys(decoded.moduleRoles).length > 0) {
    req.headers["x-module-roles"] = JSON.stringify(decoded.moduleRoles);
  }
  // Propagate X-Branch-Id header if present in the incoming request
  const branchId = req.headers["x-branch-id"];
  if (branchId) req.headers["x-branch-id"] = Array.isArray(branchId) ? branchId[0] : branchId;
  // Inject team/territory headers (task 33.4); cached for 5 min (task 33.5)
  try {
    await injectUserContextHeaders(decoded.sub, decoded.tenantId, req);
  } catch {
    req.headers["x-user-team-id"] = "";
    req.headers["x-user-territory-id"] = "";
  }
  next();
}
