import { Request, Response, NextFunction } from "express";

// ---------------------------------------------------------------------------
// Branch Access Middleware — tenant branch isolation (Gate 6 closure)
//
// Gateway-level enforcement of the branch model:
//   * Hierarchy roles (BRANCH_OVERRIDE_ROLES env, defaults below) may target
//     any branch of the tenant or omit the header entirely ("all branches"
//     mode — services return merged data).
//   * Regular users may only target branches they are assigned to (direct
//     membership or an active cross-branch grant). Read-only grants reject
//     mutating methods. When no branch is requested, the user's home branch
//     is injected so branch-scoped services always filter by it — the
//     "single-branch mode" default.
//   * Users with no branch memberships (tenant-level staff) are left
//     unscoped: they see merged data, mirroring admin-like tenants.
//   * Resolution is cached in memory (60s per user, 5min per tenant).
//     Failures fail CLOSED (503) — consistent with the tenant middleware.
// ---------------------------------------------------------------------------

const AUTH_SERVICE_URL = process.env["AUTH_SERVICE_URL"] ?? "http://localhost:3001";

const DEFAULT_OVERRIDE_ROLES = [
  "admin", "tenant_owner", "super_admin", "branch-manager", "manager",
];
const OVERRIDE_ROLES = new Set(
  (process.env["BRANCH_OVERRIDE_ROLES"] ?? DEFAULT_OVERRIDE_ROLES.join(","))
    .split(",")
    .map((r) => r.trim().toLowerCase())
    .filter(Boolean),
);

const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

interface EffectiveBranch {
  id: string;
  effectiveLevel: string;
  source: string;
}

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const USER_BRANCH_TTL_MS = 60_000;
const TENANT_BRANCH_TTL_MS = 5 * 60_000;
const userBranchCache = new Map<string, CacheEntry<EffectiveBranch[]>>();
const tenantBranchCache = new Map<string, CacheEntry<string[]>>();

function cacheGet<T>(cache: Map<string, CacheEntry<T>>, key: string): T | null {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    cache.delete(key);
    return null;
  }
  return entry.value;
}

function cacheSet<T>(cache: Map<string, CacheEntry<T>>, key: string, value: T, ttlMs: number): void {
  cache.set(key, { value, expiresAt: Date.now() + ttlMs });
}

async function fetchEffectiveBranches(tenantId: string, userId: string): Promise<EffectiveBranch[] | null> {
  try {
    const res = await fetch(`${AUTH_SERVICE_URL}/grants/cross-branch/effective`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-tenant-id": tenantId },
      body: JSON.stringify({ userId }),
      signal: AbortSignal.timeout(2_000),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as Array<{ id: string; effectiveLevel: string; source: string }>;
    return data.map((b) => ({ id: b.id, effectiveLevel: b.effectiveLevel, source: b.source }));
  } catch {
    return null;
  }
}

async function resolveUserBranches(tenantId: string, userId: string): Promise<EffectiveBranch[] | null> {
  const key = `${tenantId}:${userId}`;
  const cached = cacheGet(userBranchCache, key);
  if (cached) return cached;
  const branches = await fetchEffectiveBranches(tenantId, userId);
  if (!branches) return null;
  cacheSet(userBranchCache, key, branches, USER_BRANCH_TTL_MS);
  return branches;
}

async function fetchTenantBranchIds(tenantId: string): Promise<string[] | null> {
  try {
    const res = await fetch(`${AUTH_SERVICE_URL}/tenants/branches`, {
      headers: { "x-tenant-id": tenantId },
      signal: AbortSignal.timeout(2_000),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as Array<{ id: string }>;
    return data.map((b) => b.id);
  } catch {
    return null;
  }
}

async function resolveTenantBranchIds(tenantId: string): Promise<string[] | null> {
  const cached = cacheGet(tenantBranchCache, tenantId);
  if (cached) return cached;
  const ids = await fetchTenantBranchIds(tenantId);
  if (!ids) return null;
  cacheSet(tenantBranchCache, tenantId, ids, TENANT_BRANCH_TTL_MS);
  return ids;
}

function pickHomeBranch(branches: EffectiveBranch[]): EffectiveBranch | null {
  if (branches.length === 0) return null;
  return (
    branches.find((b) => b.source === "direct" && b.effectiveLevel !== "read") ??
    branches.find((b) => b.effectiveLevel !== "read") ??
    branches[0] ??
    null
  );
}

function deny(res: Response, message: string): void {
  res.status(403).json({ error: "branch_access_denied", message });
}

function failClosed(res: Response): void {
  res.status(503).json({
    error: "branch_scope_unavailable",
    message: "Branch access could not be resolved — request rejected",
  });
}

export function branchAccessMiddleware(req: Request, res: Response, next: NextFunction): void {
  const userId = String(req.headers["x-user-id"] ?? "");
  const tenantId = String(req.headers["x-tenant-id"] ?? "");
  if (!userId || !tenantId) {
    next();
    return;
  }

  const role = String(req.headers["x-user-role"] ?? "").toLowerCase();
  const isOverride = OVERRIDE_ROLES.has(role);
  const requested = typeof req.headers["x-branch-id"] === "string"
    ? (req.headers["x-branch-id"] as string)
    : undefined;
  const mutating = MUTATING_METHODS.has((req.method ?? "GET").toUpperCase());

  const apply = async (): Promise<void> => {
    if (!requested) {
      // All-branches mode
      if (isOverride) {
        next();
        return;
      }
      const branches = await resolveUserBranches(tenantId, userId);
      if (!branches) {
        failClosed(res);
        return;
      }
      const home = pickHomeBranch(branches);
      if (home) {
        if (mutating && home.effectiveLevel === "read") {
          deny(res, "Your access to this branch is read-only");
          return;
        }
        req.headers["x-branch-id"] = home.id;
      }
      next();
      return;
    }

    // Explicit branch target
    if (isOverride) {
      const ids = await resolveTenantBranchIds(tenantId);
      if (!ids) {
        failClosed(res);
        return;
      }
      if (!ids.includes(requested)) {
        deny(res, "Branch does not belong to this tenant");
        return;
      }
      next();
      return;
    }

    const branches = await resolveUserBranches(tenantId, userId);
    if (!branches) {
      failClosed(res);
      return;
    }
    const branch = branches.find((b) => b.id === requested);
    if (!branch) {
      deny(res, "You do not have access to the requested branch");
      return;
    }
    if (mutating && branch.effectiveLevel === "read") {
      deny(res, "Your access to this branch is read-only");
      return;
    }
    next();
  };

  apply().catch(() => failClosed(res));
}
