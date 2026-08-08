import { Router, Request, Response } from "express";
import { eq, and, inArray, or } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db.js";
import { projectTaskDependenciesTable, projectTasksTable, projectsTable } from "../schema/index.js";
import { projectBranchCond } from "./projectScope.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";

const router = Router({ mergeParams: true });
const tid = (req: Request): string => req.headers["x-tenant-id"] as string;
const p = (req: Request, key: string): string => req.params[key] as string;

const createDependencySchema = z.object({
  predecessorId: z.string().uuid(),
  successorId: z.string().uuid(),
  dependencyType: z.enum(["finish_to_start", "start_to_start", "finish_to_finish", "start_to_finish"]).optional(),
  lagDays: z.preprocess((v) => (v == null ? undefined : Number(v)), z.number().int().optional()),
});

function checkTenant(req: Request, res: Response): string | null {
  const tenantId = tid(req);
  if (!tenantId) {
    errorResponse(res, 400, "MISSING_TENANT", "x-tenant-id header is required");
    return null;
  }
  return tenantId;
}

// Verify the parent project is in the caller's branch; 404 otherwise.
async function projectInScope(req: Request, res: Response): Promise<boolean> {
  const conditions: Parameters<typeof and>[number][] = [
    eq(projectsTable.id, p(req, "id")),
    eq(projectsTable.tenantId, tid(req)),
  ];
  const pbc = projectBranchCond(req);
  if (pbc) conditions.push(pbc);
  const project = await db
    .select({ id: projectsTable.id })
    .from(projectsTable)
    .where(and(...conditions))
    .limit(1)
    .then((rows) => rows[0] ?? null);
  if (!project) { errorResponse(res, 404, "NOT_FOUND", "Project not found in branch"); return false; }
  return true;
}

function projectTaskIdSubquery(projectId: string, tenantId: string) {
  return db
    .select({ id: projectTasksTable.id })
    .from(projectTasksTable)
    .where(and(eq(projectTasksTable.projectId, projectId), eq(projectTasksTable.tenantId, tenantId)));
}

// GET /projects/:id/dependencies
router.get("/", async (req: Request, res: Response) => {
  try {
    const tenantId = checkTenant(req, res);
    if (!tenantId) return;
    if (!(await projectInScope(req, res))) return;
    const projectId = p(req, "id");
    const taskIds = projectTaskIdSubquery(projectId, tenantId);
    const items = await db
      .select()
      .from(projectTaskDependenciesTable)
      .where(and(
        eq(projectTaskDependenciesTable.tenantId, tenantId),
        or(
          inArray(projectTaskDependenciesTable.predecessorId, taskIds),
          inArray(projectTaskDependenciesTable.successorId, taskIds),
        ),
      ));
    res.json({ items });
  } catch (_e) {
    const msg = _e instanceof Error ? _e.message : String(_e);
    console.error("[project-service] dependencies GET /:", msg);
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// POST /projects/:id/dependencies
router.post("/", async (req: Request, res: Response) => {
  try {
    const tenantId = checkTenant(req, res);
    if (!tenantId) return;
    if (!(await projectInScope(req, res))) return;
    const projectId = p(req, "id");
    const parsed = createDependencySchema.safeParse(req.body);
    if (!parsed.success) { errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten()); return; }
    if (parsed.data.predecessorId === parsed.data.successorId) {
      errorResponse(res, 400, "VALIDATION_ERROR", "A task cannot depend on itself");
      return;
    }
    const taskIds = projectTaskIdSubquery(projectId, tenantId);
    const matched = await db
      .select({ id: projectTasksTable.id })
      .from(projectTasksTable)
      .where(and(
        eq(projectTasksTable.tenantId, tenantId),
        inArray(projectTasksTable.id, [
          parsed.data.predecessorId,
          parsed.data.successorId,
        ]),
      ));
    if (matched.length !== 2) {
      errorResponse(res, 422, "VALIDATION_ERROR", "Both predecessor and successor must belong to this project");
      return;
    }
    const [item] = await db
      .insert(projectTaskDependenciesTable)
      .values({
        tenantId,
        predecessorId: parsed.data.predecessorId,
        successorId: parsed.data.successorId,
        dependencyType: parsed.data.dependencyType ?? "finish_to_start",
        lagDays: parsed.data.lagDays ?? 0,
      })
      .onConflictDoNothing()
      .returning();
    if (!item) { errorResponse(res, 409, "DUPLICATE_DEPENDENCY", "Dependency already exists"); return; }
    res.status(201).json(item);
  } catch (_e) {
    const msg = _e instanceof Error ? _e.message : String(_e);
    console.error("[project-service] dependencies POST /:", msg);
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// DELETE /projects/:id/dependencies/:dependencyId
router.delete("/:dependencyId", async (req: Request, res: Response) => {
  try {
    const tenantId = checkTenant(req, res);
    if (!tenantId) return;
    if (!(await projectInScope(req, res))) return;
    const projectId = p(req, "id");
    const taskIds = projectTaskIdSubquery(projectId, tenantId);
    const [item] = await db
      .delete(projectTaskDependenciesTable)
      .where(and(
        eq(projectTaskDependenciesTable.id, p(req, "dependencyId")),
        eq(projectTaskDependenciesTable.tenantId, tenantId),
        or(
          inArray(projectTaskDependenciesTable.predecessorId, taskIds),
          inArray(projectTaskDependenciesTable.successorId, taskIds),
        ),
      ))
      .returning();
    if (!item) { errorResponse(res, 404, "NOT_FOUND", "Dependency not found"); return; }
    res.status(204).send();
  } catch (_e) {
    const msg = _e instanceof Error ? _e.message : String(_e);
    console.error("[project-service] dependencies DELETE /:dependencyId:", msg);
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

export default router;
