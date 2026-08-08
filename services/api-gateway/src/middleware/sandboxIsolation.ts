/**
 * Sandbox Workspace Isolation Middleware — Requirement R9.9
 *
 * Rejects any request where the JWT tenant context (x-tenant-id) is a sandbox
 * tenant but the request targets a production tenant's resource (or vice-versa)
 * via an explicit `X-Target-Tenant-Id` header — or via an explicitly targeted
 * tenant header for super_admin cross-tenant requests.
 *
 * FAIL-CLOSED: if auth-service cannot confirm sandbox status (unreachable,
 * non-2xx, malformed payload) the request is rejected with 503 — cross-tenant
 * access is never allowed on unresolved state.
 *
 * Sandbox status is cached per tenant (TTL: 5 minutes).
 */
import { Request, Response, NextFunction } from "express";

interface TenantCacheEntry {
  isSandbox: boolean;
  productionTenantId: string | null;
  expiresAt: number;
}

class SandboxCheckUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SandboxCheckUnavailableError";
  }
}

const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes
const tenantCache = new Map<string, TenantCacheEntry>();

const AUTH_SERVICE_URL =
  process.env["AUTH_SERVICE_URL"] ?? "http://localhost:3001";

async function fetchTenantInfo(
  tenantId: string,
): Promise<{ isSandbox: boolean; productionTenantId: string | null }> {
  const cached = tenantCache.get(tenantId);
  if (cached && Date.now() < cached.expiresAt) {
    return { isSandbox: cached.isSandbox, productionTenantId: cached.productionTenantId };
  }

  let fetchResp: Awaited<ReturnType<typeof fetch>>;
  try {
    fetchResp = await fetch(`${AUTH_SERVICE_URL}/tenants/${tenantId}`, {
      headers: { "x-tenant-id": tenantId },
      signal: AbortSignal.timeout(3_000),
    });
  } catch (err) {
    // Fail CLOSED — sandbox status could not be verified
    throw new SandboxCheckUnavailableError(
      `auth-service unreachable: ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  if (!fetchResp.ok) {
    throw new SandboxCheckUnavailableError(
      `auth-service returned HTTP ${fetchResp.status} for tenant ${tenantId}`,
    );
  }

  const data = (await fetchResp.json()) as {
    isSandbox?: boolean;
    productionTenantId?: string | null;
  };

  if (data.isSandbox !== true && data.isSandbox !== false) {
    throw new SandboxCheckUnavailableError(
      `auth-service returned unexpected payload for tenant ${tenantId}`,
    );
  }

  const entry: TenantCacheEntry = {
    isSandbox: data.isSandbox,
    productionTenantId: data.productionTenantId ?? null,
    expiresAt: Date.now() + CACHE_TTL_MS,
  };
  tenantCache.set(tenantId, entry);
  return { isSandbox: entry.isSandbox, productionTenantId: entry.productionTenantId };
}

async function checkCrossWorkspaceAccess(
  callerTenantId: string,
  targetTenantId: string,
): Promise<boolean> {
  const [callerInfo, targetInfo] = await Promise.all([
    fetchTenantInfo(callerTenantId),
    fetchTenantInfo(targetTenantId),
  ]);

  // Case 1: Sandbox caller trying to access a different tenant's resources
  if (callerInfo.isSandbox) {
    // Allow access only to the sandbox's own production tenant
    const allowedTarget = callerInfo.productionTenantId;
    if (targetTenantId !== allowedTarget) {
      return false;
    }
  }

  // Case 2: Production caller trying to access a sandbox that belongs to a
  // different production tenant
  if (targetInfo.isSandbox) {
    const sandboxOwner = targetInfo.productionTenantId;
    if (sandboxOwner && sandboxOwner !== callerTenantId) {
      return false;
    }
  }

  return true;
}

/**
 * Middleware that enforces cross-workspace isolation between sandbox and
 * production tenants.
 *
 * The destination tenant is:
 *   1. the explicit `X-Target-Tenant-Id` header when present, or
 *   2. the explicitly targeted tenant (`req.clientTenantId` — set by a
 *      super_admin cross-tenant request), or
 *   3. the caller's own tenant (no cross-tenant access requested).
 *
 * In all cases the sandbox check is FAIL-CLOSED: an unverifiable state
 * rejects the request with 503.
 */
export async function sandboxIsolationMiddleware(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const callerTenantId = typeof req.headers["x-tenant-id"] === "string"
    ? req.headers["x-tenant-id"]
    : undefined;
  const targetHeader = typeof req.headers["x-target-tenant-id"] === "string"
    ? req.headers["x-target-tenant-id"]
    : undefined;
  const destinationTenantId = targetHeader ?? req.clientTenantId ?? callerTenantId;

  // No cross-tenant targeting — nothing to check
  if (!callerTenantId || !destinationTenantId || callerTenantId === destinationTenantId) {
    next();
    return;
  }

  try {
    const allowed = await checkCrossWorkspaceAccess(callerTenantId, destinationTenantId);
    if (!allowed) {
      res.status(403).json({
        error: "Forbidden",
        message:
          "Cross-workspace requests between sandbox and production tenants are not allowed.",
      });
      return;
    }
    next();
  } catch (err) {
    if (err instanceof SandboxCheckUnavailableError) {
      console.error(`[api-gateway] ${err.message}`);
    }
    res.status(503).json({
      error: "SANDBOX_CHECK_UNAVAILABLE",
      message: "Sandbox isolation could not be verified — request rejected",
    });
  }
}
