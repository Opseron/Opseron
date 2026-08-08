import type { SqlClient } from "@Opseron/shared/lifecycle/RecycleBinService.js";

/**
 * Extracts the raw pg client bound to a drizzle transaction so that raw-SQL
 * helpers (e.g. RecycleBinService) run on the SAME connection and therefore
 * inside the SAME transaction. Drizzle's NodePgSession stores the underlying
 * pg client on `tx._.session.client` (node-postgres driver with a Pool).
 * If that internal layout ever changes, this returns undefined and callers
 * fall back to the service's own pool (best-effort, no longer transactional).
 */
export function txClient(tx: unknown): SqlClient | undefined {
  const session = (tx as { _?: { session?: { client?: SqlClient } } })?._?.session;
  return session?.client;
}
