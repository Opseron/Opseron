import { Router, Request, Response } from "express";
import { eq, and, inArray, or, isNull } from "drizzle-orm";
import { db } from "../db.js";
import { projectTimeEntriesTable } from "../schema/timeEntries.js";
import { projectsTable } from "../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";

const router = Router({ mergeParams: true });
const tid = (req: Request): string => req.headers["x-tenant-id"] as string;
const p = (req: Request, key: string): string => req.params[key] as string;

function checkTenant(req: Request, res: Response): string | null {
  const tenantId = tid(req);
  if (!tenantId) {
    errorResponse(res, 400, "MISSING_TENANT", "x-tenant-id header is required");
    return null;
  }
  return tenantId;
}

// Branch scope: only entries whose project is in the caller's branch.
function entryBranchCond(req: Request) {
  const branchId = req.headers["x-branch-id"] as string | undefined;
  if (!branchId) return undefined;
  return inArray(
    projectTimeEntriesTable.projectId,
    db.select({ id: projectsTable.id }).from(projectsTable).where(
      or(eq(projectsTable.branchId, branchId), isNull(projectsTable.branchId)),
    ),
  );
}

// GET /projects/:id/time-entries
router.get("/", async (req: Request, res: Response) => {
  try {
    const tenantId = checkTenant(req, res);
    if (!tenantId) return;
    const projectId = p(req, "id");
    const conditions: Parameters<typeof and>[number][] = [
      eq(projectTimeEntriesTable.tenantId, tenantId),
      eq(projectTimeEntriesTable.projectId, projectId),
    ];
    const bc = entryBranchCond(req);
    if (bc) conditions.push(bc);
    const items = await db
      .select()
      .from(projectTimeEntriesTable)
      .where(and(...conditions));
    res.json({ items });
  } catch (_e) {
    const msg = _e instanceof Error ? _e.message : String(_e);
    console.error("[project-service] timeEntries GET /:", msg);
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

export default router;
