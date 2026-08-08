import pg from "pg";
import { createTenantConnectionHook } from "../middleware/requireTenant.js";

const { Pool } = pg;

export function getSSLMode(): string {
  const mode = process.env["DB_SSL_MODE"];
  if (mode) return mode;
  return process.env["NODE_ENV"] === "production" ? "verify-full" : "disable";
}

export function resolveConnectionURL(url: string): string {
  if (url.includes("sslmode=")) return url;
  const sep = url.includes("?") ? "&" : "?";
  return `${url}${sep}sslmode=${getSSLMode()}`;
}

export function createPool(connectionString: string, max = 10): pg.Pool {
  const pool = new Pool({ connectionString: resolveConnectionURL(connectionString), max });

  // P3.6.8 (Fix 4): RLS is an OPT-IN backstop (enterprise-architecture-freeze.md
  // §5.1 vs ADR-011) — the connection hook stays OFF unless explicitly enabled.
  // When enabled, every new connection defaults `app.tenant_id` to '' (empty
  // string = permissive "no tenant scope") so `current_setting` never returns
  // NULL for the RLS policies; real scoping happens per-transaction via
  // withTenantRlsContext / Repository.transaction(tenantId, fn).
  if (process.env["ENABLE_RLS"] === "1") {
    pool.on("connect", createTenantConnectionHook());
  }

  return pool;
}
