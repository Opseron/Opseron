import { Router, Request, Response } from "express";
import { eq, and, inArray, or, isNull } from "drizzle-orm";
import { db } from "../db.js";
import { projectTasksTable, projectsTable } from "../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";
import { taskPercentComplete } from "./metrics.js";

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

// Branch scope: only tasks whose project is in the caller's branch.
function taskBranchCond(req: Request) {
  const branchId = req.headers["x-branch-id"] as string | undefined;
  if (!branchId) return undefined;
  return inArray(
    projectTasksTable.projectId,
    db.select({ id: projectsTable.id }).from(projectsTable).where(
      or(eq(projectsTable.branchId, branchId), isNull(projectsTable.branchId)),
    ),
  );
}

// GET /projects/:id/gantt
router.get("/", async (req: Request, res: Response) => {
  try {
    const tenantId = checkTenant(req, res);
    if (!tenantId) return;
    const projectId = p(req, "id");
    const conditions: Parameters<typeof and>[number][] = [
      eq(projectTasksTable.tenantId, tenantId),
      eq(projectTasksTable.projectId, projectId),
    ];
    const bc = taskBranchCond(req);
    if (bc) conditions.push(bc);
    const tasks = await db
      .select()
      .from(projectTasksTable)
      .where(and(...conditions));
    const ganttTasks = tasks.map((t) => ({
      id: t.id,
      title: t.title,
      startDate: t.startDate ? (t.startDate instanceof Date ? t.startDate.toISOString().slice(0, 10) : String(t.startDate)) : null,
      endDate: t.dueDate ? (t.dueDate instanceof Date ? t.dueDate.toISOString().slice(0, 10) : String(t.dueDate)) : null,
      dependencies: t.dependsOnTaskId ? [t.dependsOnTaskId] : [],
      percentComplete: taskPercentComplete(t),
      assigneeId: t.assigneeId ?? null,
      status: t.status,
    }));
    res.json(ganttTasks);
  } catch (_e) {
    const msg = _e instanceof Error ? _e.message : String(_e);
    console.error("[project-service] gantt GET /:", msg);
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

export default router;
