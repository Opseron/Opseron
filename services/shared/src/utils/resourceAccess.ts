/**
 * Resource access checks — defense-in-depth branch authorization for direct
 * service access (the gateway already enforces branch access on routed
 * traffic; this closes the direct-access path).
 *
 * `checkResourceAccess` verifies the caller has an effective access level on
 * the branch that OWNS the resource by asking auth-service
 * (`POST /grants/cross-branch/check`). Tenant-global resources (branch_id
 * NULL) are accessible in every branch view, and admin/super_admin roles
 * bypass the check.
 *
 * Usage:
 *   import { checkResourceAccess } from "@Opseron/shared/utils/resourceAccess.js";
 *   const ok = await checkResourceAccess({
 *     tenantId: tid(req), branchId: ticket.branchId,
 *     resourceType: "ticket", resourceId: ticket.id,
 *     headers: req.headers, accessLevel: "read",
 *   });
 *   if (!ok) return res.status(403).json({ error: "Forbidden" });
 */

import { AUDIT_INGEST_PATH } from "../audit/constants.js";

export { AUDIT_INGEST_PATH };

const ADMIN_ROLES = ["admin", "super_admin"];

export interface CheckResourceAccessOptions {
  tenantId: string;
  /** Branch that owns the resource (null = tenant-global row). */
  branchId: string | null | undefined;
  resourceType: string;
  resourceId: string;
  /** Override for the auth-service base URL (defaults to AUTH_SERVICE_URL). */
  authServiceUrl?: string;
  /** Request headers — x-user-id, x-user-role are read from here. */
  headers?: Record<string, string | string[] | undefined>;
  /** Required access level on the owning branch. */
  accessLevel?: "read" | "write";
}

/**
 * True when the caller may access `resourceId` in the branch that owns it.
 * Fails CLOSED on any network error, missing identity, or non-2xx response.
 */
export async function checkResourceAccess(
  opts: CheckResourceAccessOptions,
): Promise<boolean> {
  const { tenantId, branchId, accessLevel } = opts;
  if (!branchId) return true; // tenant-global rows visible in every branch view

  const header = (name: string): string | undefined => {
    const v = opts.headers?.[name];
    return typeof v === "string" ? v : undefined;
  };
  const role = header("x-user-role");
  if (role && ADMIN_ROLES.includes(role)) return true;

  const userId = header("x-user-id");
  if (!userId) return false; // no identity — fail closed

  const baseUrl = opts.authServiceUrl ?? process.env["AUTH_SERVICE_URL"] ?? "http://localhost:3001";
  try {
    const res = await fetch(`${baseUrl}/grants/cross-branch/check`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-tenant-id": tenantId },
      body: JSON.stringify({
        userId,
        branchId,
        accessLevel: accessLevel ?? "read",
      }),
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) return false;
    const body = (await res.json()) as { active?: boolean };
    return body.active === true;
  } catch {
    return false;
  }
}
