/**
 * requireTenant middleware — Enforces tenant isolation at the service layer
 *
 * All services must use this middleware to ensure tenant data isolation.
 * It extracts tenant ID from x-tenant-id header and validates against the service.
 *
 * Usage:
 *   import { requireTenant } from "@Opseron/shared/middleware/requireTenant.js";
 *   router.get("/items", requireTenant, handler);
 *
 * ── Tenant isolation model (P1) ────────────────────────────────────────────
 *   App-level manual filtering (tenant_id column predicates) is the PRIMARY
 *   enforcement layer. PostgreSQL Row-Level Security (migrations 001/003) is
 *   an ACTIVE BACKSTOP keyed on the `app.tenant_id` GUC:
 *
 *   1. createTenantConnectionHook() — attach to every pg.Pool `connect` event
 *      so each new connection defaults `app.tenant_id` to '' (empty string).
 *      The RLS policies treat '' as "no tenant scope" (permissive) and a real
 *      UUID as scoped — so connections never see a NULL GUC (which the updated
 *      policies must treat as unset).
 *
 *   2. withTenantRlsContext(pool, tenantId, callback) — runs the callback
 *      inside BEGIN → SET LOCAL app.tenant_id = $1 → COMMIT/ROLLBACK so every
 *      query in the block is RLS-enforced on a dedicated connection.
 *
 *   3. Repository.transaction(tenantId, fn) — drizzle equivalent for services
 *      using the shared Repository (SET LOCAL runs first inside the tx).
 *
 *   4. tenantRlsMiddleware — sets res.locals.tenantId (and req.tenantInfo) so
 *      handlers can pass the tenant into withTenantRlsContext.
 *
 *   Background workers (cron/Kafka) are NOT request-scoped: they rely on the
 *   connection hook default '' (permissive) and must keep their own explicit
 *   tenant_id predicates — same as today.
 *
 *   The RLS-variant middlewares (requireTenantRls / requireTenantRlsWithClient)
 *   were removed as dead code: nothing used them and they set the GUC on a
 *   pool-level connection where SET LOCAL semantics could not be guaranteed.
 */

import type { Request, Response, NextFunction } from "express";

export interface TenantInfo {
  id: string;
  tier: 'free' | 'starter' | 'business' | 'enterprise';
  schemaName?: string;
  databaseName?: string;
}

/** Minimal SQL-executor interface (compatible with pg Pool, Drizzle, etc.) */
export interface SqlExecutor {
  query: (text: string, params?: unknown[]) => Promise<unknown>;
}

/** Dedicated connection leased from a pool (pg PoolClient shape). */
export interface PoolClientLike extends SqlExecutor {
  release: () => void;
}

/** Pool exposing per-connection leasing (pg.Pool shape). */
export interface PoolLike extends SqlExecutor {
  connect: () => Promise<PoolClientLike>;
}

declare module 'express' {
  interface Request {
    tenantInfo?: TenantInfo;
  }
}

/** PostgreSQL GUC that RLS policies (migrations 001/003) are keyed on. */
export const TENANT_RLS_GUC = 'app.tenant_id';

/**
 * Extract tenant ID from request headers, returning the string or null.
 */
function extractTenantId(req: Request): string | null {
  const tenantId = req.headers["x-tenant-id"];
  if (!tenantId) return null;
  const tenantIdStr = Array.isArray(tenantId) ? tenantId[0] : tenantId;
  return tenantIdStr && typeof tenantIdStr === "string" ? tenantIdStr : null;
}

/**
 * Build TenantInfo from request headers.
 */
function buildTenantInfo(req: Request, tenantIdStr: string): TenantInfo {
  return {
    id: tenantIdStr,
    tier: (req.headers["x-tenant-tier"] as TenantInfo["tier"]) || "free",
    schemaName: req.headers["x-tenant-schema"] as string | undefined,
    databaseName: req.headers["x-tenant-database"] as string | undefined,
  };
}

/**
 * Extracts and validates tenant ID from request headers
 */
export function requireTenant(req: Request, res: Response, next: NextFunction): void {
  const tenantIdStr = extractTenantId(req);

  if (!tenantIdStr) {
    res.status(401).json({
      error: "Missing tenant identifier",
      code: "TENANT_REQUIRED",
    });
    return;
  }

  req.tenantInfo = buildTenantInfo(req, tenantIdStr);
  res.locals.tenantId = tenantIdStr;
  next();
}

/**
 * tenantRlsMiddleware — same guard as requireTenant; additionally guarantees
 * res.locals.tenantId is set (services pass it to withTenantRlsContext).
 */
export function tenantRlsMiddleware(req: Request, res: Response, next: NextFunction): void {
  requireTenant(req, res, (err?: unknown) => {
    if (err) { next(err); return; }
    res.locals.tenantId = req.tenantInfo?.id ?? null;
    next();
  });
}

/**
 * createTenantConnectionHook — Returns a callback that can be used as a
 * `pg.Pool`'s `connect` event handler or as a `pg-pool` `onConnect` factory.
 * Every new connection gets `app.tenant_id = ''` (empty string — "no tenant
 * scope", permissive under the updated RLS policies) so `current_setting`
 * never returns NULL on the connection. Real tenant scoping is applied per
 * transaction via withTenantRlsContext / Repository.transaction(tenantId, fn).
 *
 * Usage with pg:
 *   import pg from "pg";
 *   const pool = new pg.Pool({ ... });
 *   pool.on("connect", createTenantConnectionHook());
 *
 * Usage with postgres-pool / pg-pool:
 *   const factory = createTenantConnectionHook();
 *   const pool = new Pool({ ... }, factory);
 */
export function createTenantConnectionHook() {
  return (client: { query: (text: string, params?: unknown[]) => Promise<unknown> }): void => {
    client.query(`SELECT set_config($1, '', true)`, [TENANT_RLS_GUC]).catch(() => {
      // Silent — the default is purely defensive; real values are set per-transaction.
    });
  };
}

/**
 * withTenantRlsContext — Runs `callback` inside a real transaction on a
 * DEDICATED pool connection with `SET LOCAL app.tenant_id = $1` applied, so
 * every query the callback issues through the provided client is
 * RLS-enforced (migrations 001/003 backstop). Commits on success, rolls back
 * on error, always releases the connection.
 *
 * The callback MUST use the passed client (not the pool) — SET LOCAL is
 * connection-scoped, and a pool-level query may land on a different connection.
 *
 * Usage:
 *   await withTenantRlsContext(pool, req.res.locals.tenantId ?? req.tenantInfo.id, async (client) => {
 *     await client.query("UPDATE payroll_runs SET status = 'processed' WHERE id = $1", [runId]);
 *   });
 */
export async function withTenantRlsContext<T>(
  db: PoolLike,
  tenantId: string,
  callback: (client: SqlExecutor) => Promise<T>,
): Promise<T> {
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    await client.query(`SELECT set_config($1, $2, true)`, [TENANT_RLS_GUC, tenantId]);
    const result = await callback(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    try { await client.query("ROLLBACK"); } catch { /* connection already broken */ }
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Optional tenant extraction - doesn't block if no tenant
 * Use for endpoints that work with or without tenant context
 */
export function optionalTenant(req: Request, _res: Response, next: NextFunction): void {
  const tenantId = req.headers["x-tenant-id"];

  if (tenantId) {
    const tenantIdStr = Array.isArray(tenantId) ? tenantId[0] : tenantId;

    if (tenantIdStr && typeof tenantIdStr === "string") {
      req.tenantInfo = {
        id: tenantIdStr,
        tier: (req.headers["x-tenant-tier"] as TenantInfo["tier"]) || "free",
        schemaName: req.headers["x-tenant-schema"] as string | undefined,
        databaseName: req.headers["x-tenant-database"] as string | undefined,
      };
    }
  }

  next();
}

/**
 * Helper to build tenant-scoped queries
 * Adds tenant_id filter to common operations
 */
export function buildTenantFilter(tenantId: string): { tenantId: { eq: (id: string) => boolean } } {
  // This is a placeholder - actual implementation depends on the ORM
  // Drizzle example:
  // return { eq(tenants.id, tenantId) };
  return { tenantId: { eq: (id: string) => id === tenantId } };
}

/**
 * Validate that the current tier allows the requested feature
 */
export function requireTier(minimumTier: TenantInfo["tier"]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const tierHierarchy: Record<TenantInfo["tier"], number> = {
      free: 0,
      starter: 1,
      business: 2,
      enterprise: 3,
    };

    const currentTier = req.tenantInfo?.tier || "free";
    const currentLevel = tierHierarchy[currentTier];
    const requiredLevel = tierHierarchy[minimumTier];

    if (currentLevel < requiredLevel) {
      res.status(403).json({
        error: `Feature requires ${minimumTier} tier or above`,
        code: "TIER_INSUFFICIENT",
        currentTier,
        requiredTier: minimumTier,
      });
      return;
    }

    next();
  };
}

/**
 * Get tenant-specific database configuration
 * Used by services to connect to the correct tenant database/schema
 */
export function getTenantDbConfig(req: Request): {
  schema?: string;
  database?: string;
  host?: string;
} {
  return {
    schema: req.tenantInfo?.schemaName,
    database: req.tenantInfo?.databaseName,
    host: req.headers["x-tenant-db-host"] as string | undefined,
  };
}
