import { Router, Request, Response } from "express";
import { eq, and, desc, inArray, or, isNull } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db.js";
import { projectTaskCommentsTable, projectTasksTable, projectsTable } from "../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";

const router = Router({ mergeParams: true });
const tid = (req: Request): string => req.headers["x-tenant-id"] as string;
const uid = (req: Request): string => req.headers["x-user-id"] as string;
const p = (req: Request, key: string): string => req.params[key] as string;

const createCommentSchema = z.object({
  body: z.string().min(1),
  mentions: z.array(z.string().uuid()).optional(),
});

const updateCommentSchema = z.object({
  body: z.string().min(1).optional(),
});

function checkTenant(req: Request, res: Response): string | null {
  const tenantId = tid(req);
  if (!tenantId) {
    errorResponse(res, 400, "MISSING_TENANT", "x-tenant-id header is required");
    return null;
  }
  return tenantId;
}

// The comment's task must belong to a project the caller can see.
async function taskInScope(req: Request, res: Response): Promise<string | null> {
  const tenantId = tid(req);
  const taskId = p(req, "taskId");
  const conditions: Parameters<typeof and>[number][] = [
    eq(projectTasksTable.id, taskId),
    eq(projectTasksTable.tenantId, tenantId),
  ];
  const branchId = req.headers["x-branch-id"] as string | undefined;
  if (branchId) {
    conditions.push(
      inArray(
        projectTasksTable.projectId,
        db.select({ id: projectsTable.id }).from(projectsTable).where(
          or(eq(projectsTable.branchId, branchId), isNull(projectsTable.branchId)),
        ),
      ),
    );
  }
  const task = await db
    .select({ id: projectTasksTable.id })
    .from(projectTasksTable)
    .where(and(...conditions))
    .limit(1)
    .then((rows) => rows[0] ?? null);
  if (!task) { errorResponse(res, 404, "NOT_FOUND", "Task not found in branch"); return null; }
  return taskId;
}

// GET /tasks/:taskId/comments
router.get("/:taskId/comments", async (req: Request, res: Response) => {
  try {
    const tenantId = checkTenant(req, res);
    if (!tenantId) return;
    if (!(await taskInScope(req, res))) return;
    const items = await db
      .select()
      .from(projectTaskCommentsTable)
      .where(and(
        eq(projectTaskCommentsTable.taskId, p(req, "taskId")),
        eq(projectTaskCommentsTable.tenantId, tenantId),
      ))
      .orderBy(desc(projectTaskCommentsTable.createdAt));
    res.json({ items });
  } catch (_e) {
    const msg = _e instanceof Error ? _e.message : String(_e);
    console.error("[project-service] task-comments GET /:taskId/comments:", msg);
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// POST /tasks/:taskId/comments
router.post("/:taskId/comments", async (req: Request, res: Response) => {
  try {
    const tenantId = checkTenant(req, res);
    if (!tenantId) return;
    const taskId = await taskInScope(req, res);
    if (!taskId) return;
    const parsed = createCommentSchema.safeParse(req.body);
    if (!parsed.success) { errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten()); return; }
    const [item] = await db
      .insert(projectTaskCommentsTable)
      .values({
        tenantId,
        taskId,
        authorId: uid(req) ?? tenantId,
        body: parsed.data.body,
        mentions: parsed.data.mentions ?? [],
      })
      .returning();
    res.status(201).json(item);
  } catch (_e) {
    const msg = _e instanceof Error ? _e.message : String(_e);
    console.error("[project-service] task-comments POST /:taskId/comments:", msg);
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// PATCH /tasks/:taskId/comments/:commentId
router.patch("/:taskId/comments/:commentId", async (req: Request, res: Response) => {
  try {
    const tenantId = checkTenant(req, res);
    if (!tenantId) return;
    const taskId = await taskInScope(req, res);
    if (!taskId) return;
    const parsed = updateCommentSchema.safeParse(req.body);
    if (!parsed.success) { errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten()); return; }
    const [item] = await db
      .update(projectTaskCommentsTable)
      .set(parsed.data)
      .where(and(
        eq(projectTaskCommentsTable.id, p(req, "commentId")),
        eq(projectTaskCommentsTable.taskId, taskId),
        eq(projectTaskCommentsTable.tenantId, tenantId),
      ))
      .returning();
    if (!item) { errorResponse(res, 404, "NOT_FOUND", "Comment not found"); return; }
    res.json(item);
  } catch (_e) {
    const msg = _e instanceof Error ? _e.message : String(_e);
    console.error("[project-service] task-comments PATCH /:taskId/comments/:commentId:", msg);
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// DELETE /tasks/:taskId/comments/:commentId
router.delete("/:taskId/comments/:commentId", async (req: Request, res: Response) => {
  try {
    const tenantId = checkTenant(req, res);
    if (!tenantId) return;
    const taskId = await taskInScope(req, res);
    if (!taskId) return;
    const [item] = await db
      .delete(projectTaskCommentsTable)
      .where(and(
        eq(projectTaskCommentsTable.id, p(req, "commentId")),
        eq(projectTaskCommentsTable.taskId, taskId),
        eq(projectTaskCommentsTable.tenantId, tenantId),
      ))
      .returning();
    if (!item) { errorResponse(res, 404, "NOT_FOUND", "Comment not found"); return; }
    res.status(204).send();
  } catch (_e) {
    const msg = _e instanceof Error ? _e.message : String(_e);
    console.error("[project-service] task-comments DELETE /:taskId/comments/:commentId:", msg);
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

export default router;
