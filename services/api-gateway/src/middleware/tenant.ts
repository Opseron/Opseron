import { Request, Response, NextFunction } from 'express';
import { isPublicAuthPath } from './auth.js';
import { internalServiceToken } from '@Opseron/shared/middleware/requireInternalToken.js';

export interface TenantContext {
  id: string;
  slug: string;
  tier: 'free' | 'starter' | 'business' | 'enterprise';
  status: 'active' | 'suspended' | 'terminated';
  schemaName?: string;
  databaseName?: string;
  databaseHost?: string;
}

declare module 'express' {
  interface Request {
    tenantContext?: TenantContext;
    /** Client-provided x-tenant-id header, preserved by authMiddleware before the JWT tenant claim overwrites it. */
    clientTenantId?: string;
  }
}

const TENANT_CACHE_TTL_MS = 60 * 1000;

const tenantCache = new Map<string, { tenant: TenantContext; expiresAt: number }>();

async function fetchTenantFromService(tenantId: string): Promise<TenantContext | null> {
  const tenantServiceUrl = process.env['TENANT_SERVICE_URL'] ?? 'http://localhost:3031';

  try {
    const res = await fetch(`${tenantServiceUrl}/api/tenants/${tenantId}`, {
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(2000),
    });

    if (res.ok) {
      const data = await res.json() as {
        id: string;
        slug: string;
        tier: 'free' | 'starter' | 'business' | 'enterprise';
        status: 'active' | 'suspended' | 'terminated';
        schemaName?: string;
        databaseName?: string;
        databaseHost?: string;
      };

      return {
        id: data.id,
        slug: data.slug,
        tier: data.tier,
        status: data.status,
        schemaName: data.schemaName,
        databaseName: data.databaseName,
        databaseHost: data.databaseHost,
      };
    }

    console.error(`[api-gateway] Tenant service returned HTTP ${res.status} for tenant ${tenantId}`);
  } catch (err) {
    console.error(`[api-gateway] Tenant service lookup failed for tenant ${tenantId}:`, err);
  }

  // Fallback: auth-service auth_tenants — the SSOT for tenant existence. Every
  // org created through the new-org flow lands here, so a freshly created
  // tenant resolves even before it is provisioned in the platform
  // tenant_registry. Guarded by x-internal-token on /internal/*.
  const authServiceUrl = process.env['AUTH_SERVICE_URL'] ?? 'http://auth-service:3001';
  const internalToken = internalServiceToken();

  try {
    const res = await fetch(`${authServiceUrl}/internal/tenants/${tenantId}`, {
      headers: {
        'Content-Type': 'application/json',
        ...(internalToken ? { 'x-internal-token': internalToken } : {}),
      },
      signal: AbortSignal.timeout(2000),
    });

    if (!res.ok) {
      console.error(`[api-gateway] Auth tenant lookup returned HTTP ${res.status} for tenant ${tenantId}`);
      return null;
    }

    const data = await res.json() as {
      id: string;
      slug: string;
      tier?: string;
      status?: string;
    };

    return {
      id: data.id,
      slug: data.slug,
      tier: (['free', 'starter', 'business', 'enterprise'] as const).includes(data.tier as 'free')
        ? (data.tier as TenantContext['tier'])
        : 'free',
      status: data.status === 'suspended'
        ? 'suspended'
        : data.status === 'terminated'
          ? 'terminated'
          : 'active',
    };
  } catch (err) {
    console.error(`[api-gateway] Auth tenant lookup failed for tenant ${tenantId}:`, err);
  }

  return null;
}

function getCachedTenant(tenantId: string): TenantContext | null {
  const entry = tenantCache.get(tenantId);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    tenantCache.delete(tenantId);
    return null;
  }
  return entry.tenant;
}

function setCachedTenant(tenantId: string, tenant: TenantContext): void {
  tenantCache.set(tenantId, {
    tenant,
    expiresAt: Date.now() + TENANT_CACHE_TTL_MS,
  });
}

export type TenantBindingResult =
  | { ok: true; effectiveTenantId: string }
  | { ok: false; error: 'TENANT_MISMATCH' | 'TENANT_REQUIRED' };

/**
 * Enforce tenant binding between the JWT tenant claim and the client-provided
 * `x-tenant-id` header:
 *
 *  - No tenant at all (neither header nor claim) → fail-closed 401 (TENANT_REQUIRED).
 *  - Header ≠ JWT claim → 403 TENANT_MISMATCH — EXCEPT `super_admin` who may
 *    explicitly target another tenant (cross-tenant admin); the header then
 *    becomes the effective tenant.
 *  - Header absent but JWT claim present → effective tenant = JWT claim.
 */
export function evaluateTenantBinding(
  clientTenantId: string | undefined,
  jwtTenantId: string | undefined,
  role: string | undefined,
): TenantBindingResult {
  if (!clientTenantId && !jwtTenantId) {
    return { ok: false, error: 'TENANT_REQUIRED' };
  }
  if (clientTenantId && jwtTenantId && clientTenantId !== jwtTenantId) {
    if (role === 'super_admin') {
      return { ok: true, effectiveTenantId: clientTenantId };
    }
    return { ok: false, error: 'TENANT_MISMATCH' };
  }
  return { ok: true, effectiveTenantId: jwtTenantId ?? clientTenantId! };
}

export async function tenantMiddleware(req: Request, res: Response, next: NextFunction): Promise<void> {
  const method = (req.method ?? 'GET').toUpperCase();
  if (isPublicAuthPath(req.path, method)) {
    next();
    return;
  }

  // authMiddleware has overwritten x-tenant-id with the JWT tenant claim;
  // req.clientTenantId holds the original client-provided header (if any).
  const jwtTenantId = typeof req.headers['x-tenant-id'] === 'string'
    ? req.headers['x-tenant-id']
    : undefined;
  const role = typeof req.headers['x-user-role'] === 'string'
    ? req.headers['x-user-role']
    : undefined;

  const binding = evaluateTenantBinding(req.clientTenantId, jwtTenantId, role);
  if (!binding.ok) {
    if (binding.error === 'TENANT_MISMATCH') {
      res.status(403).json({ error: 'TENANT_MISMATCH', message: 'Requested tenant does not match your session tenant' });
      return;
    }
    res.status(401).json({ error: 'TENANT_REQUIRED', message: 'Missing tenant context' });
    return;
  }

  const tenantId = binding.effectiveTenantId;

  // Propagate the effective tenant (relevant for super_admin cross-tenant
  // targeting, where the header differs from the JWT claim).
  if (req.headers['x-tenant-id'] !== tenantId) {
    req.headers['x-tenant-id'] = tenantId;
  }

  let tenant = getCachedTenant(tenantId);

  if (!tenant) {
    tenant = await fetchTenantFromService(tenantId);

    if (!tenant) {
      console.error(`[api-gateway] Tenant lookup failed (unknown tenant or service unreachable) for tenant ${tenantId}`);
      res.status(503).json({ error: "TENANT_SERVICE_UNAVAILABLE", message: "Tenant service unavailable or tenant not found" });
      return;
    }

    setCachedTenant(tenantId, tenant);
  }

  if (tenant.status === 'suspended') {
    res.status(403).json({ error: 'Tenant suspended' });
    return;
  }

  req.tenantContext = tenant;

  next();
}

export function extractTenantFromSubdomain(req: Request): string | null {
  const host = req.headers.host || '';
  const subdomain = host.split('.')[0];

  if (subdomain === 'www' || subdomain === 'api' || subdomain === 'auth') {
    return null;
  }

  return subdomain;
}

/**
 * Subdomain-based tenant resolution. FAIL-CLOSED: any resolution failure
 * (non-2xx upstream response, network error, malformed payload) rejects the
 * request with 503 — a request is never allowed to continue without a
 * resolved tenant.
 */
export async function resolveTenantBySubdomain(req: Request, res: Response, next: NextFunction): Promise<void> {
  const subdomain = extractTenantFromSubdomain(req);

  if (!subdomain) {
    next();
    return;
  }

  const tenantServiceUrl = process.env['TENANT_SERVICE_URL'] ?? 'http://localhost:3031';

  let fetchResp: Awaited<ReturnType<typeof fetch>>;
  try {
    fetchResp = await fetch(`${tenantServiceUrl}/api/tenants/slug/${subdomain}`, {
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(2000),
    });
  } catch (err) {
    console.error(`[api-gateway] Tenant resolution failed for subdomain ${subdomain}:`, err);
    res.status(503).json({ error: 'TENANT_RESOLUTION_UNAVAILABLE', message: 'Tenant could not be resolved' });
    return;
  }

  if (!fetchResp.ok) {
    console.error(`[api-gateway] Tenant resolution returned HTTP ${fetchResp.status} for subdomain ${subdomain}`);
    res.status(503).json({ error: 'TENANT_RESOLUTION_UNAVAILABLE', message: 'Tenant could not be resolved' });
    return;
  }

  const tenant = await fetchResp.json() as TenantContext;

  if (!tenant || typeof tenant.id !== 'string' || tenant.id === '') {
    res.status(503).json({ error: 'TENANT_RESOLUTION_UNAVAILABLE', message: 'Tenant could not be resolved' });
    return;
  }

  req.headers['x-tenant-id'] = tenant.id;
  next();
}
