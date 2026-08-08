import { Router, Request, Response } from "express";
import { eq, and, gt, asc } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db.js";
import { projectTasksTable, insertTaskSchema, updateTaskSchema } from "../schema/index.js";
import { projectTimeEntriesTable } from "../schema/timeEntries.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";

const router = Router();
const tid = (req: Request): string => req.headers["x-tenant-id"] as string;
const uid = (req: Request): string => req.headers["x-user-id"] as string;
const p = (req: Request, key: string): string => req.params[key] as string;

const createTimeEntrySchema = z.object({
  hours: z.preprocess((v) => (v == null ? undefined : Number(v)), z.number().positive()),
  description: z.string().optional(),
  loggedDate: z.string().min(1),
});

function checkTenant(req: Request, res: Response): string | null {
  const tenantId = tid(req);
  if (!tenantId) {
    errorResponse(res, 400, "MISSING_TENANT", "x-tenant-id header is required");
    return null;
  }
  return tenantId;
}

// GET /tasks
router.get("/", async (req: Request, res: Response) => {
  try {
    const tenantId = checkTenant(req, res);
    if (!tenantId) return;
    const { projectId, cursor, limit } = req.query as Record<string, string>;
    const limitNum = Math.min(200, Math.max(1, parseInt(limit ?? "50", 10) || 50));
    const conditions = [eq(projectTasksTable.tenantId, tenantId)];
    if (projectId) conditions.push(eq(projectTasksTable.projectId, projectId));
    if (cursor) conditions.push(gt(projectTasksTable.id, cursor));
    const items = await db
      .select()
      .from(projectTasksTable)
      .where(and(...conditions))
      .orderBy(asc(projectTasksTable.id))
      .limit(limitNum);
    const nextCursor = items.length === limitNum ? (items.at(-1)?.id ?? null) : null;
    res.json({ items, nextCursor });
  } catch (_e) {
    const msg = _e instanceof Error ? _e.message : String(_e);
    console.error("[project-service] tasks GET /:", msg);
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// POST /tasks
router.post("/", async (req: Request, res: Response) => {
  try {
    const tenantId = checkTenant(req, res);
    if (!tenantId) return;
    const parsed = insertTaskSchema.safeParse({ ...req.body, tenantId, createdById: uid(req) ?? tenantId });
    if (!parsed.success) { errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten()); return; }
    const [item] = await db
      .insert(projectTasksTable)
      .values({
        tenantId,
        projectId: parsed.data.projectId,
        milestoneId: parsed.data.milestoneId,
        title: parsed.data.title,
        description: parsed.data.description,
        assigneeId: parsed.data.assigneeId,
        status: parsed.data.status ?? "todo",
        priority: parsed.data.priority ?? "medium",
        estimatedHours: parsed.data.estimatedHours,
        createdById: uid(req) ?? tenantId,
      })
      .returning();
    res.status(201).json(item);
  } catch (_e) {
    const msg = _e instanceof Error ? _e.message : String(_e);
    console.error("[project-service] tasks POST /:", msg);
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// GET /tasks/overdue (must be before /:id)
router.get("/overdue", async (req: Request, res: Response) => {
  try {
    const tenantId = checkTenant(req, res);
    if (!tenantId) return;
    const now = new Date();
    const tasks = await db.select().from(projectTasksTable).where(eq(projectTasksTable.tenantId, tenantId));
    const overdue = tasks.filter(t => t.dueDate && new Date(t.dueDate) < now && t.status !== "done");
    res.json(overdue);
  } catch (_e) { const _msg = _e instanceof Error ? _e.message : String(_e); console.error("[project-service] tasks GET /overdue:", _msg); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

// GET /tasks/:id
router.get("/:id", async (req: Request, res: Response) => {
  try {
    const tenantId = checkTenant(req, res);
    if (!tenantId) return;
    const item = await db.query.projectTasksTable.findFirst({
      where: and(eq(projectTasksTable.id, p(req, "id")), eq(projectTasksTable.tenantId, tenantId)),
    });
    if (!item) { errorResponse(res, 404, "NOT_FOUND", "Task not found"); return; }
    res.json(item);
  } catch (_e) {
    const msg = _e instanceof Error ? _e.message : String(_e);
    console.error("[project-service] tasks GET /:id:", msg);
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// PATCH /tasks/:id
router.patch("/:id", async (req: Request, res: Response) => {
  try {
    const tenantId = checkTenant(req, res);
    if (!tenantId) return;
    const parsed = updateTaskSchema.safeParse(req.body);
    if (!parsed.success) { errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten()); return; }
    const updates: Record<string, unknown> = { ...parsed.data, updatedAt: new Date() };
    const [item] = await db
      .update(projectTasksTable)
      .set(updates)
      .where(and(eq(projectTasksTable.id, p(req, "id")), eq(projectTasksTable.tenantId, tenantId)))
      .returning();
    if (!item) { errorResponse(res, 404, "NOT_FOUND", "Task not found"); return; }
    res.json(item);
  } catch (_e) {
    const msg = _e instanceof Error ? _e.message : String(_e);
    console.error("[project-service] tasks PATCH /:id:", msg);
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// DELETE /tasks/:id
router.delete("/:id", async (req: Request, res: Response) => {
  try {
    const tenantId = checkTenant(req, res);
    if (!tenantId) return;
    await db
      .delete(projectTasksTable)
      .where(and(eq(projectTasksTable.id, p(req, "id")), eq(projectTasksTable.tenantId, tenantId)));
    res.status(204).send();
  } catch (_e) {
    const msg = _e instanceof Error ? _e.message : String(_e);
    console.error("[project-service] tasks DELETE /:id:", msg);
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// POST /tasks/:id/time-entries
router.post("/:id/time-entries", async (req: Request, res: Response) => {
  try {
    const tenantId = checkTenant(req, res);
    if (!tenantId) return;
    const task = await db.query.projectTasksTable.findFirst({
      where: and(eq(projectTasksTable.id, p(req, "id")), eq(projectTasksTable.tenantId, tenantId)),
    });
    if (!task) { errorResponse(res, 404, "NOT_FOUND", "Task not found"); return; }
    const parsed = createTimeEntrySchema.safeParse(req.body);
    if (!parsed.success) { errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten()); return; }
    const [entry] = await db
      .insert(projectTimeEntriesTable)
      .values({
        tenantId,
        projectId: task.projectId,
        taskId: task.id,
        userId: uid(req) ?? tenantId,
        hours: String(parsed.data.hours),
        description: parsed.data.description,
        loggedDate: parsed.data.loggedDate,
      })
      .returning();
    res.status(201).json(entry);
  } catch (_e) {
    const msg = _e instanceof Error ? _e.message : String(_e);
    console.error("[project-service] tasks POST /:id/time-entries:", msg);
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

export default router;
