/**
 * HR Security & Governance (3.3.12) — E5-owned pure helpers.
 *
 *  - isEligibleToSeeSalary: salary-visibility role gate.
 *  - sanitizeEmployeeRow: strips salary/PII fields from employee read payloads.
 *  - resolveSelfEmployeeId: resolves the caller (x-user-id) to their own
 *    hr_employees.id via user_profiles.user_id → hr_employees.user_id.
 *
 * These are pure functions/helpers (no route registration) so Wave 2 QA can
 * import and unit-test them directly.
 */
import type { Request } from "express";
import { and, eq } from "drizzle-orm";
import { db } from "../../db.js";
import { profilesTable } from "../../schema/users/index.js";
import { hrEmployeesTable } from "../../schema/hr/index.js";
import { isActionAllowed } from "@Opseron/shared/middleware/requirePermission.js";

/** Fields stripped from employee read payloads for non-salary-eligible callers. */
export const SALARY_SENSITIVE_FIELDS = [
  "salary",
  "compensation",
  "hrCompensation",
  "bankAccounts",
  "nationalId",
  "passportNumber",
  "taxIdentifier",
] as const;

/** Roles that may always see salary/sensitive fields. */
const SALARY_PRIVILEGED_ROLES = ["admin", "super_admin", "hr_manager"];

export function parseModuleRoles(header: string | undefined): Record<string, string> {
  if (!header) return {};
  try {
    const parsed: unknown = JSON.parse(header);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, string>;
    }
  } catch {
    // Malformed x-module-roles — fail closed to an empty map.
  }
  return {};
}

/**
 * Whether a caller may see salary/sensitive fields on employee reads.
 * Allowed: admin / super_admin / hr_manager, a per-module `hr` role of
 * admin, *, all, or hr_manager, or any role that passes the `hr:process_payroll`
 * action check (manager has all-module write, so it qualifies). Everything else
 * (e.g. a plain "viewer") → false.
 */
export function isEligibleToSeeSalary(
  role: string | undefined,
  moduleRolesHeader: string | undefined,
  userRole?: string,
): boolean {
  if (!role) return false;
  if (SALARY_PRIVILEGED_ROLES.includes(role)) return true;
  const moduleRoles = parseModuleRoles(moduleRolesHeader);
  const hrModuleRole = moduleRoles["hr"];
  if (hrModuleRole && ["admin", "super_admin", "*", "all", "hr_manager"].includes(hrModuleRole)) return true;
  return isActionAllowed("hr:process_payroll", role, moduleRoles, userRole ?? role);
}

/**
 * Sanitizes an employee read payload: returns the row untouched when the caller
 * is salary-eligible, otherwise strips SALARY_SENSITIVE_FIELDS and adds
 * `salaryVisible: false` as a replacement marker.
 */
export function sanitizeEmployeeRow(
  row: Record<string, unknown>,
  role: string | undefined,
  moduleRolesHeader: string | undefined,
  userRole?: string,
): Record<string, unknown> {
  if (isEligibleToSeeSalary(role, moduleRolesHeader, userRole)) return row;
  const out: Record<string, unknown> = { ...row };
  for (const key of SALARY_SENSITIVE_FIELDS) {
    if (key in out) delete out[key];
  }
  out["salaryVisible"] = false;
  return out;
}

/**
 * Resolves the caller's own hr_employees.id from the request identity headers.
 *
 * Two-step lookup per 3.3.11 spec:
 *   1. x-user-id must resolve to a row in user_profiles (tenant-scoped) — proves
 *      the caller is a real tenant user.
 *   2. That user_id must match an hr_employees.user_id (the HR employee link).
 *
 * Returns the employee id, or null when the identity cannot be resolved (403
 * upstream). Never throws — a DB hiccup degrades to null (fail closed).
 */
export async function resolveSelfEmployeeId(req: Request): Promise<string | null> {
  const tenantId = req.headers["x-tenant-id"] as string | undefined;
  const userId = req.headers["x-user-id"] as string | undefined;
  if (!tenantId || !userId) return null;
  try {
    const [profile] = await db
      .select({ userId: profilesTable.userId })
      .from(profilesTable)
      .where(and(eq(profilesTable.tenantId, tenantId), eq(profilesTable.userId, userId)))
      .limit(1);
    if (!profile) return null;
    const [employee] = await db
      .select({ id: hrEmployeesTable.id })
      .from(hrEmployeesTable)
      .where(and(eq(hrEmployeesTable.tenantId, tenantId), eq(hrEmployeesTable.userId, userId)))
      .limit(1);
    return employee?.id ?? null;
  } catch {
    return null;
  }
}
