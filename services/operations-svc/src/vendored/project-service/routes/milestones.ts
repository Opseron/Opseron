import { Router, Request, Response } from "express";
import { eq, and, gt, asc } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db.js";
import { projectMilestonesTable } from "../schema/milestones.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";

const router = Router();
const tid = (req: Request): string => req.headers["x-tenant-id"] as string;
const p = (req: Request, key: string): string => req.params[key] as string;

const createMilestoneSchema = z.object({
  projectId: z.string().uuid(),
  name: z.string().min(1),
  description: z.string().optional(),
  dueDate: z.string().optional(),
  status: z.string().optional(),
});

const updateMilestoneSchema = z.object({
  name: z.string().min(1).optional(),
  description: z.string().optional(),
  dueDate: z.string().optional(),
  status: z.string().optional(),
});

function checkTenant(req: Request, res: Response): string | null {
  const tenantId = tid(req);
  if (!tenantId) {
    errorResponse(res, 400, "MISSING_TENANT", "x-tenant-id header is required");
    return null;
  }
  return tenantId;
}

// GET /milestones
router.get("/", async (req: Request, res: Response) => {
  try {
    const tenantId = checkTenant(req, res);
    if (!tenantId) return;
    const { projectId, cursor, limit } = req.query as Record<string, string>;
    const limitNum = Math.min(200, Math.max(1, parseInt(limit ?? "50", 10) || 50));
    const conditions = [eq(projectMilestonesTable.tenantId, tenantId)];
    if (projectId) conditions.push(eq(projectMilestonesTable.projectId, projectId));
    if (cursor) conditions.push(gt(projectMilestonesTable.id, cursor));
    const items = await db
      .select()
      .from(projectMilestonesTable)
      .where(and(...conditions))
      .orderBy(asc(projectMilestonesTable.id))
      .limit(limitNum);
    const nextCursor = items.length === limitNum ? (items.at(-1)?.id ?? null) : null;
    res.json({ items, nextCursor });
  } catch (_e) {
    const msg = _e instanceof Error ? _e.message : String(_e);
    console.error("[project-service] milestones GET /:", msg);
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// POST /milestones
router.post("/", async (req: Request, res: Response) => {
  try {
    const tenantId = checkTenant(req, res);
    if (!tenantId) return;
    const parsed = createMilestoneSchema.safeParse(req.body);
    if (!parsed.success) { errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten()); return; }
    const [item] = await db
      .insert(projectMilestonesTable)
      .values({
        tenantId,
        projectId: parsed.data.projectId,
        name: parsed.data.name,
        description: parsed.data.description,
        dueDate: parsed.data.dueDate ? new Date(parsed.data.dueDate) : undefined,
        status: parsed.data.status ?? "pending",
      })
      .returning();
    res.status(201).json(item);
  } catch (_e) {
    const msg = _e instanceof Error ? _e.message : String(_e);
    console.error("[project-service] milestones POST /:", msg);
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// GET /milestones/upcoming (must be before /:id)
router.get("/upcoming", async (req: Request, res: Response) => {
  try {
    const tenantId = checkTenant(req, res);
    if (!tenantId) return;
    const limit = Math.min(parseInt(String(req.query["limit"] ?? "8"), 10), 50);
    const items = await db.select().from(projectMilestonesTable)
      .where(eq(projectMilestonesTable.tenantId, tenantId))
      .orderBy(asc(projectMilestonesTable.dueDate))
      .limit(limit);
    res.json(items);
  } catch (_e) { const _msg = _e instanceof Error ? _e.message : String(_e); console.error("[project-service] milestones GET /upcoming:", _msg); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

// GET /milestones/:id
router.get("/:id", async (req: Request, res: Response) => {
  try {
    const tenantId = checkTenant(req, res);
    if (!tenantId) return;
    const [item] = await db
      .select()
      .from(projectMilestonesTable)
      .where(and(eq(projectMilestonesTable.id, p(req, "id")), eq(projectMilestonesTable.tenantId, tenantId)))
      .limit(1);
    if (!item) { errorResponse(res, 404, "NOT_FOUND", "Milestone not found"); return; }
    res.json(item);
  } catch (_e) {
    const msg = _e instanceof Error ? _e.message : String(_e);
    console.error("[project-service] milestones GET /:id:", msg);
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// PATCH /milestones/:id
router.patch("/:id", async (req: Request, res: Response) => {
  try {
    const tenantId = checkTenant(req, res);
    if (!tenantId) return;
    const parsed = updateMilestoneSchema.safeParse(req.body);
    if (!parsed.success) { errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten()); return; }
    const updates: Record<string, unknown> = { ...parsed.data, updatedAt: new Date() };
    const [item] = await db
      .update(projectMilestonesTable)
      .set(updates)
      .where(and(eq(projectMilestonesTable.id, p(req, "id")), eq(projectMilestonesTable.tenantId, tenantId)))
      .returning();
    if (!item) { errorResponse(res, 404, "NOT_FOUND", "Milestone not found"); return; }
    res.json(item);
  } catch (_e) {
    const msg = _e instanceof Error ? _e.message : String(_e);
    console.error("[project-service] milestones PATCH /:id:", msg);
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// DELETE /milestones/:id
router.delete("/:id", async (req: Request, res: Response) => {
  try {
    const tenantId = checkTenant(req, res);
    if (!tenantId) return;
    await db
      .delete(projectMilestonesTable)
      .where(and(eq(projectMilestonesTable.id, p(req, "id")), eq(projectMilestonesTable.tenantId, tenantId)));
    res.status(204).send();
  } catch (_e) {
    const msg = _e instanceof Error ? _e.message : String(_e);
    console.error("[project-service] milestones DELETE /:id:", msg);
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

export default router;
