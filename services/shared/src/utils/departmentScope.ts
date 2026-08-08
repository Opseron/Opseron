/**
 * Department scope helpers — restrict HR queries to the caller's effective
 * departments.
 *
 * The gateway forwards the user's department memberships (including inherited
 * sub-departments) as `x-department-ids` (comma-separated UUIDs). Rows with a
 * NULL department_id are tenant-global and remain visible in every department
 * view, mirroring the branch-scope convention.
 *
 * Usage:
 *   import { getEffectiveDepartments, departmentFilterExpr } from "@Opseron/shared/utils/departmentScope.js";
 *   const deptIds = getEffectiveDepartments(req.headers);
 *   if (deptIds) conditions.push(departmentFilterExpr(hrEmployeesTable.departmentId, deptIds));
 */

import { sql, type SQL, type SQLWrapper } from "drizzle-orm";

const DEPT_HEADER = "x-department-ids";

/**
 * Parse `x-department-ids` from the request headers. Returns the list of
 * department UUIDs, or null when the header is absent/empty — meaning the
 * caller is NOT department-scoped and no filter must be applied.
 */
export function getEffectiveDepartments(
  headers: Record<string, string | string[] | undefined>,
): string[] | null {
  const raw = headers[DEPT_HEADER];
  if (!raw || Array.isArray(raw)) return null;
  const ids = raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return ids.length > 0 ? ids : null;
}

/**
 * Build a drizzle SQL predicate for the department scope:
 * `column IN (deptIds) OR column IS NULL` (NULL = tenant-global).
 * Pass a column object (e.g. `hrEmployeesTable.departmentId`).
 */
export function departmentFilterExpr(column: SQLWrapper, deptIds: string[]): SQL {
  return sql`${column} = ANY(${deptIds}::uuid[]) OR ${column} IS NULL`;
}
