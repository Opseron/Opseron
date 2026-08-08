import { Request } from "express";
import { eq, or, isNull, inArray } from "drizzle-orm";
import { db } from "../db.js";
import { projectsTable } from "../schema/index.js";

/**
 * Branch scope helper shared by project-child routers (risks, change requests,
 * burn snapshots, resources, budget, time entries, ...). Children do not carry a
 * branch_id column; isolation is enforced through their parent project, which
 * does. Returns a Drizzle condition restricting the child rows to projects the
 * caller may see (branch_id = X OR branch_id IS NULL), or undefined when no
 * x-branch-id header is present (tenant-global view).
 */
export function childBranchCond(
  table: { projectId: unknown },
  req: Request,
) {
  const branchId = req.headers["x-branch-id"] as string | undefined;
  if (!branchId) return undefined;
  const parent = inArray(
    table.projectId as never,
    db.select({ id: projectsTable.id }).from(projectsTable).where(
      or(eq(projectsTable.branchId, branchId), isNull(projectsTable.branchId)),
    ),
  );
  return parent;
}

/** Project-level branch condition used to verify a parent project exists in scope. */
export function projectBranchCond(req: Request) {
  const branchId = req.headers["x-branch-id"] as string | undefined;
  if (!branchId) return undefined;
  return or(eq(projectsTable.branchId, branchId), isNull(projectsTable.branchId));
}
