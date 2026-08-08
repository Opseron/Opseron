/**
 * HR → IAM identity bridging (P3.6.5 — active-account provisioning bridge).
 *
 * auth-service-go exposes three internal endpoints (all behind RequireInternalToken,
 * x-tenant-id header, fail-closed 503 when INTERNAL_SERVICE_TOKEN is unset):
 *   - POST   /internal/admin/users/:userId            → create ACTIVE account
 *   - DELETE /internal/admin/users/:userId            → real removal
 *   - POST   /internal/admin/users/:userId/revoke-sessions
 * Plus the existing tenant-scoped endpoints (x-tenant-id header):
 *   - PATCH  /users/:userId/role                      → role change
 *   - POST   /tenants/branches/:id/users              → branch assignment
 *   - DELETE /tenants/branches/:id/users/:userId      → branch removal
 *
 * Hire flow: provisionUser() creates an ACTIVE auth_users account (no invite
 * round-trip) so the new hire is immediately usable, then assignUserToBranch()
 * links them to their home branch. Termination/role change downgrades the role
 * and revokes all sessions. DELETE /users/:id performs a REAL removal.
 *
 * All calls are best-effort: they must never fail the HR write that triggered
 * them. Errors are logged and swallowed.
 */
import { sql } from "drizzle-orm";
import { db } from "./db.js";
import pino from "pino";
import { internalAuthHeaders } from "@Opseron/shared/middleware/requireInternalToken.js";

const logger = pino({ base: { service: "people-svc" } });

export function authServiceUrl(): string {
  return process.env["AUTH_SERVICE_URL"] ?? "http://localhost:3001";
}

export interface ProvisionUserOptions {
  tenantId: string;
  email: string;
  firstName: string;
  lastName: string;
  /** Optional per-user role override passed through to the account create. */
  role?: string;
  /** Acting user for audit attribution inside the call. */
  actorUserId?: string | null;
}

export interface ProvisionResult {
  /** Resolved auth_users.id when the account exists (created or pre-existing). */
  userId: string | null;
  /** "existing" | "created" | "unavailable" — available means auth-service unreachable/errored. */
  status: "existing" | "created" | "unavailable";
  inviteId?: string;
}

/**
 * Best-effort IAM provisioning on hire. Never throws.
 * Prefer active-account creation via POST /internal/admin/users; falls back to
 * resolving an existing auth_users row by email (same DB) when the call 409s.
 */
export async function provisionUser(opts: ProvisionUserOptions): Promise<ProvisionResult> {
  try {
    const res = await fetch(`${authServiceUrl()}/internal/admin/users`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-tenant-id": opts.tenantId,
        "x-user-id": opts.actorUserId ?? "system",
        ...internalAuthHeaders(),
      },
      body: JSON.stringify({
        email: opts.email,
        role: opts.role ?? "viewer",
        firstName: opts.firstName,
        lastName: opts.lastName,
      }),
    });
    if (res.ok) {
      const body = (await res.json().catch(() => ({}))) as { userId?: string };
      return { userId: body.userId ?? null, status: "created" };
    }
    if (res.status === 409) {
      const existing = await resolveExistingUserId(opts.tenantId, opts.email);
      return existing
        ? { userId: existing, status: "existing" }
        : { userId: null, status: "unavailable" };
    }
    logger.warn(
      { status: res.status, email: opts.email },
      "[people-svc] IAM provisioning: create account failed",
    );
    return { userId: null, status: "unavailable" };
  } catch (err) {
    logger.warn({ err, email: opts.email }, "[people-svc] IAM provisioning: auth-service unreachable");
    return { userId: null, status: "unavailable" };
  }
}

async function resolveExistingUserId(tenantId: string, email: string): Promise<string | null> {
  try {
    const existing = await db.execute(sql`
      SELECT id FROM auth_users
      WHERE LOWER(email) = LOWER(${email}) AND tenant_id = ${tenantId}
      LIMIT 1
    `);
    const row = existing.rows[0] as { id?: string } | undefined;
    return row?.id ?? null;
  } catch (err) {
    logger.warn({ err, email }, "[people-svc] IAM provisioning: failed to resolve existing user");
    return null;
  }
}

/** Best-effort branch membership assignment (POST /tenants/branches/:id/users). */
export async function assignUserToBranch(
  tenantId: string,
  branchId: string | null | undefined,
  userId: string | null | undefined,
): Promise<boolean> {
  if (!branchId || !userId) return false;
  try {
    const res = await fetch(`${authServiceUrl()}/tenants/branches/${branchId}/users`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-tenant-id": tenantId,
        "x-user-id": "system",
        ...internalAuthHeaders(),
      },
      body: JSON.stringify({ userId, accessLevel: "member", canSeeChildren: true }),
    });
    if (!res.ok) {
      logger.warn({ status: res.status, branchId, userId }, "[people-svc] IAM branch assign failed");
      return false;
    }
    return true;
  } catch (err) {
    logger.warn({ err, branchId, userId }, "[people-svc] IAM branch assign: auth-service unreachable");
    return false;
  }
}

/** Best-effort branch membership removal (DELETE /tenants/branches/:id/users/:userId). */
export async function removeUserFromBranch(
  tenantId: string,
  branchId: string | null | undefined,
  userId: string | null | undefined,
): Promise<boolean> {
  if (!branchId || !userId) return false;
  try {
    const res = await fetch(`${authServiceUrl()}/tenants/branches/${branchId}/users/${userId}`, {
      method: "DELETE",
      headers: {
        "Content-Type": "application/json",
        "x-tenant-id": tenantId,
        "x-user-id": "system",
        ...internalAuthHeaders(),
      },
    });
    return res.ok;
  } catch (err) {
    logger.warn({ err, branchId, userId }, "[people-svc] IAM branch remove: auth-service unreachable");
    return false;
  }
}

/** Best-effort role change (PATCH /users/:userId/role). */
export async function updateUserRole(
  tenantId: string,
  userId: string | null | undefined,
  role: string,
): Promise<boolean> {
  if (!userId) return false;
  try {
    const res = await fetch(`${authServiceUrl()}/users/${userId}/role`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        "x-tenant-id": tenantId,
        "x-user-id": "system",
        ...internalAuthHeaders(),
      },
      body: JSON.stringify({ role }),
    });
    return res.ok;
  } catch (err) {
    logger.warn({ err, userId, role }, "[people-svc] IAM role change: auth-service unreachable");
    return false;
  }
}

/** Best-effort session revocation (POST /internal/admin/users/:userId/revoke-sessions). */
export async function revokeUserSessions(tenantId: string, userId: string | null | undefined): Promise<boolean> {
  if (!userId) return false;
  try {
    const res = await fetch(`${authServiceUrl()}/internal/admin/users/${userId}/revoke-sessions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-tenant-id": tenantId,
        "x-user-id": "system",
        ...internalAuthHeaders(),
      },
    });
    return res.ok;
  } catch (err) {
    logger.warn({ err, userId }, "[people-svc] IAM session revoke: auth-service unreachable");
    return false;
  }
}

/** Best-effort REAL account removal (DELETE /internal/admin/users/:userId). */
export async function deleteUser(tenantId: string, userId: string | null | undefined): Promise<boolean> {
  if (!userId) return false;
  try {
    const res = await fetch(`${authServiceUrl()}/internal/admin/users/${userId}`, {
      method: "DELETE",
      headers: {
        "Content-Type": "application/json",
        "x-tenant-id": tenantId,
        "x-user-id": "system",
        ...internalAuthHeaders(),
      },
    });
    return res.ok;
  } catch (err) {
    logger.warn({ err, userId }, "[people-svc] IAM delete: auth-service unreachable");
    return false;
  }
}

/**
 * Best-effort IAM deactivation on termination. Never throws.
 * Downgrades the auth role to "viewer" and revokes all sessions, then mirrors
 * the soft-deactivation people-svc already performs locally (auth_users /
 * user_profiles is_active = false).
 */
export async function deactivateUser(tenantId: string, userId: string | null | undefined): Promise<boolean> {
  if (!userId) return false;
  await updateUserRole(tenantId, userId, "viewer");
  await revokeUserSessions(tenantId, userId);
  try {
    await db.execute(sql`
      UPDATE auth_users SET is_active = false, updated_at = NOW()
      WHERE id = ${userId} AND tenant_id = ${tenantId}
    `);
    await db.execute(sql`
      UPDATE user_profiles SET is_active = false, updated_at = NOW()
      WHERE user_id = ${userId}
    `);
    return true;
  } catch (err) {
    logger.warn({ err, userId }, "[people-svc] IAM deactivation failed");
    return false;
  }
}
