import { Router, Request, Response } from "express";
import { eq, and, gt, asc, inArray, or, isNull } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db.js";
import { projectResourcesTable } from "../schema/resources.js";
import { projectsTable } from "../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";

const router = Router({ mergeParams: true });
const tid = (req: Request): string => req.headers["x-tenant-id"] as string;
const p = (req: Request, key: string): string => req.params[key] as string;

const createResourceSchema = z.object({
  userId: z.string().min(1),
  role: z.string().optional(),
  allocationPercent: z.preprocess((v) => (v == null ? undefined : Number(v)), z.number().int().optional()),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
});

function checkTenant(req: Request, res: Response): string | null {
  const tenantId = tid(req);
  if (!tenantId) {
    errorResponse(res, 400, "MISSING_TENANT", "x-tenant-id header is required");
    return null;
  }
  return tenantId;
}

// Branch scope: a resource row is only visible when its project is in the branch.
function resourceBranchCond(req: Request) {
  const branchId = req.headers["x-branch-id"] as string | undefined;
  if (!branchId) return undefined;
  return inArray(
    projectResourcesTable.projectId,
    db.select({ id: projectsTable.id }).from(projectsTable).where(
      or(eq(projectsTable.branchId, branchId), isNull(projectsTable.branchId)),
    ),
  );
}

// GET /projects/:id/resources
router.get("/", async (req: Request, res: Response) => {
  try {
    const tenantId = checkTenant(req, res);
    if (!tenantId) return;
    const projectId = p(req, "id");
    const { cursor, limit } = req.query as Record<string, string>;
    const limitNum = Math.min(200, Math.max(1, parseInt(limit ?? "50", 10) || 50));
    const conditions: Parameters<typeof and>[number][] = [
      eq(projectResourcesTable.tenantId, tenantId),
      eq(projectResourcesTable.projectId, projectId),
    ];
    const bc = resourceBranchCond(req);
    if (bc) conditions.push(bc);
    if (cursor) conditions.push(gt(projectResourcesTable.id, cursor));
    const items = await db
      .select()
      .from(projectResourcesTable)
      .where(and(...conditions))
      .orderBy(asc(projectResourcesTable.id))
      .limit(limitNum);
    const nextCursor = items.length === limitNum ? (items.at(-1)?.id ?? null) : null;
    res.json({ items, nextCursor });
  } catch (_e) {
    const msg = _e instanceof Error ? _e.message : String(_e);
    console.error("[project-service] resources GET /:", msg);
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// POST /projects/:id/resources
router.post("/", async (req: Request, res: Response) => {
  try {
    const tenantId = checkTenant(req, res);
    if (!tenantId) return;
    const projectId = p(req, "id");
    const parsed = createResourceSchema.safeParse(req.body);
    if (!parsed.success) { errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten()); return; }
    // Parent project must exist in the caller's branch before child insert.
    const parentConditions: Parameters<typeof and>[number][] = [
      eq(projectsTable.id, projectId),
      eq(projectsTable.tenantId, tenantId),
    ];
    const branchId = req.headers["x-branch-id"] as string | undefined;
    if (branchId) parentConditions.push(or(eq(projectsTable.branchId, branchId), isNull(projectsTable.branchId)));
    const project = await db
      .select({ id: projectsTable.id })
      .from(projectsTable)
      .where(and(...parentConditions))
      .limit(1)
      .then((rows) => rows[0] ?? null);
    if (!project) { errorResponse(res, 404, "NOT_FOUND", "Project not found in branch"); return; }
    const [item] = await db
      .insert(projectResourcesTable)
      .values({
        tenantId,
        projectId,
        userId: parsed.data.userId,
        role: parsed.data.role,
        allocationPercent: parsed.data.allocationPercent ?? 100,
        startDate: parsed.data.startDate,
        endDate: parsed.data.endDate,
      })
      .returning();
    res.status(201).json(item);
  } catch (_e) {
    const msg = _e instanceof Error ? _e.message : String(_e);
    console.error("[project-service] resources POST /:", msg);
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

export default router;
