import { Router, Request, Response } from "express";
import { eq, and, desc } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db.js";
import { projectChangeRequestsTable, projectsTable } from "../schema/index.js";
import { projectBranchCond, childBranchCond } from "./projectScope.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";

const router = Router({ mergeParams: true });
const tid = (req: Request): string => req.headers["x-tenant-id"] as string;
const uid = (req: Request): string => req.headers["x-user-id"] as string;
const p = (req: Request, key: string): string => req.params[key] as string;

const createChangeRequestSchema = z.object({
  title: z.string().min(1),
  description: z.string().optional(),
  impactSummary: z.string().optional(),
  costDelta: z.preprocess((v) => (v == null ? undefined : String(v)), z.string().optional()),
  scheduleDeltaDays: z.preprocess((v) => (v == null ? undefined : Number(v)), z.number().int().optional()),
  status: z.enum(["pending", "approved", "rejected"]).optional(),
});

const updateChangeRequestSchema = createChangeRequestSchema.partial().extend({
  decisionNote: z.string().optional(),
});

function checkTenant(req: Request, res: Response): string | null {
  const tenantId = tid(req);
  if (!tenantId) {
    errorResponse(res, 400, "MISSING_TENANT", "x-tenant-id header is required");
    return null;
  }
  return tenantId;
}

// GET /projects/:id/change-requests
router.get("/", async (req: Request, res: Response) => {
  try {
    const tenantId = checkTenant(req, res);
    if (!tenantId) return;
    const conditions: Parameters<typeof and>[number][] = [
      eq(projectChangeRequestsTable.projectId, p(req, "id")),
      eq(projectChangeRequestsTable.tenantId, tenantId),
    ];
    const bc = childBranchCond(projectChangeRequestsTable, req);
    if (bc) conditions.push(bc);
    const items = await db
      .select()
      .from(projectChangeRequestsTable)
      .where(and(...conditions))
      .orderBy(desc(projectChangeRequestsTable.createdAt));
    res.json({ items });
  } catch (_e) {
    const msg = _e instanceof Error ? _e.message : String(_e);
    console.error("[project-service] change-requests GET /:", msg);
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// POST /projects/:id/change-requests
router.post("/", async (req: Request, res: Response) => {
  try {
    const tenantId = checkTenant(req, res);
    if (!tenantId) return;
    const projectId = p(req, "id");
    const parsed = createChangeRequestSchema.safeParse(req.body);
    if (!parsed.success) { errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten()); return; }
    const parentConditions: Parameters<typeof and>[number][] = [
      eq(projectsTable.id, projectId),
      eq(projectsTable.tenantId, tenantId),
    ];
    const pbc = projectBranchCond(req);
    if (pbc) parentConditions.push(pbc);
    const project = await db
      .select({ id: projectsTable.id })
      .from(projectsTable)
      .where(and(...parentConditions))
      .limit(1)
      .then((rows) => rows[0] ?? null);
    if (!project) { errorResponse(res, 404, "NOT_FOUND", "Project not found in branch"); return; }
    const [item] = await db
      .insert(projectChangeRequestsTable)
      .values({
        tenantId,
        projectId,
        title: parsed.data.title,
        description: parsed.data.description,
        impactSummary: parsed.data.impactSummary,
        costDelta: parsed.data.costDelta,
        scheduleDeltaDays: parsed.data.scheduleDeltaDays,
        status: parsed.data.status ?? "pending",
        requestedById: uid(req) ?? tenantId,
      })
      .returning();
    res.status(201).json(item);
  } catch (_e) {
    const msg = _e instanceof Error ? _e.message : String(_e);
    console.error("[project-service] change-requests POST /:", msg);
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// PATCH /projects/:id/change-requests/:crId — approve/reject sets decidedBy/decidedAt
router.patch("/:crId", async (req: Request, res: Response) => {
  try {
    const tenantId = checkTenant(req, res);
    if (!tenantId) return;
    const parsed = updateChangeRequestSchema.safeParse(req.body);
    if (!parsed.success) { errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten()); return; }
    const updates: Record<string, unknown> = { ...parsed.data };
    if (parsed.data.status && parsed.data.status !== "pending") {
      updates["decidedById"] = uid(req) ?? null;
      updates["decidedAt"] = new Date();
    }
    delete updates["decisionNote"];
    const conditions: Parameters<typeof and>[number][] = [
      eq(projectChangeRequestsTable.id, p(req, "crId")),
      eq(projectChangeRequestsTable.projectId, p(req, "id")),
      eq(projectChangeRequestsTable.tenantId, tenantId),
    ];
    const bc = childBranchCond(projectChangeRequestsTable, req);
    if (bc) conditions.push(bc);
    const [item] = await db
      .update(projectChangeRequestsTable)
      .set(updates)
      .where(and(...conditions))
      .returning();
    if (!item) { errorResponse(res, 404, "NOT_FOUND", "Change request not found"); return; }
    res.json(item);
  } catch (_e) {
    const msg = _e instanceof Error ? _e.message : String(_e);
    console.error("[project-service] change-requests PATCH /:crId:", msg);
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// DELETE /projects/:id/change-requests/:crId
router.delete("/:crId", async (req: Request, res: Response) => {
  try {
    const tenantId = checkTenant(req, res);
    if (!tenantId) return;
    const conditions: Parameters<typeof and>[number][] = [
      eq(projectChangeRequestsTable.id, p(req, "crId")),
      eq(projectChangeRequestsTable.projectId, p(req, "id")),
      eq(projectChangeRequestsTable.tenantId, tenantId),
    ];
    const bc = childBranchCond(projectChangeRequestsTable, req);
    if (bc) conditions.push(bc);
    const [item] = await db
      .delete(projectChangeRequestsTable)
      .where(and(...conditions))
      .returning();
    if (!item) { errorResponse(res, 404, "NOT_FOUND", "Change request not found"); return; }
    res.status(204).send();
  } catch (_e) {
    const msg = _e instanceof Error ? _e.message : String(_e);
    console.error("[project-service] change-requests DELETE /:crId:", msg);
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

export default router;
