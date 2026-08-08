import { Router, Request, Response } from "express";
import { eq, and, asc } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db.js";
import { projectRisksTable, projectsTable } from "../schema/index.js";
import { projectBranchCond, childBranchCond } from "./projectScope.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";

const router = Router({ mergeParams: true });
const tid = (req: Request): string => req.headers["x-tenant-id"] as string;
const p = (req: Request, key: string): string => req.params[key] as string;

const createRiskSchema = z.object({
  title: z.string().min(1),
  description: z.string().optional(),
  probability: z.enum(["low", "medium", "high"]).optional(),
  impact: z.enum(["low", "medium", "high"]).optional(),
  status: z.enum(["open", "mitigating", "closed"]).optional(),
  mitigationPlan: z.string().optional(),
  ownerId: z.string().uuid().optional(),
});

const updateRiskSchema = createRiskSchema.partial();

function checkTenant(req: Request, res: Response): string | null {
  const tenantId = tid(req);
  if (!tenantId) {
    errorResponse(res, 400, "MISSING_TENANT", "x-tenant-id header is required");
    return null;
  }
  return tenantId;
}

// GET /projects/:id/risks
router.get("/", async (req: Request, res: Response) => {
  try {
    const tenantId = checkTenant(req, res);
    if (!tenantId) return;
    const conditions: Parameters<typeof and>[number][] = [
      eq(projectRisksTable.projectId, p(req, "id")),
      eq(projectRisksTable.tenantId, tenantId),
    ];
    const bc = childBranchCond(projectRisksTable, req);
    if (bc) conditions.push(bc);
    const items = await db
      .select()
      .from(projectRisksTable)
      .where(and(...conditions))
      .orderBy(asc(projectRisksTable.identifiedAt));
    res.json({ items });
  } catch (_e) {
    const msg = _e instanceof Error ? _e.message : String(_e);
    console.error("[project-service] risks GET /:", msg);
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// POST /projects/:id/risks
router.post("/", async (req: Request, res: Response) => {
  try {
    const tenantId = checkTenant(req, res);
    if (!tenantId) return;
    const projectId = p(req, "id");
    const parsed = createRiskSchema.safeParse(req.body);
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
      .insert(projectRisksTable)
      .values({
        tenantId,
        projectId,
        title: parsed.data.title,
        description: parsed.data.description,
        probability: parsed.data.probability ?? "medium",
        impact: parsed.data.impact ?? "medium",
        status: parsed.data.status ?? "open",
        mitigationPlan: parsed.data.mitigationPlan,
        ownerId: parsed.data.ownerId,
      })
      .returning();
    res.status(201).json(item);
  } catch (_e) {
    const msg = _e instanceof Error ? _e.message : String(_e);
    console.error("[project-service] risks POST /:", msg);
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// PATCH /projects/:id/risks/:riskId
router.patch("/:riskId", async (req: Request, res: Response) => {
  try {
    const tenantId = checkTenant(req, res);
    if (!tenantId) return;
    const parsed = updateRiskSchema.safeParse(req.body);
    if (!parsed.success) { errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten()); return; }
    const updates: Record<string, unknown> = { ...parsed.data };
    if (parsed.data.status === "closed" && !updates["closedAt"]) updates["closedAt"] = new Date();
    const conditions: Parameters<typeof and>[number][] = [
      eq(projectRisksTable.id, p(req, "riskId")),
      eq(projectRisksTable.projectId, p(req, "id")),
      eq(projectRisksTable.tenantId, tenantId),
    ];
    const bc = childBranchCond(projectRisksTable, req);
    if (bc) conditions.push(bc);
    const [item] = await db
      .update(projectRisksTable)
      .set(updates)
      .where(and(...conditions))
      .returning();
    if (!item) { errorResponse(res, 404, "NOT_FOUND", "Risk not found"); return; }
    res.json(item);
  } catch (_e) {
    const msg = _e instanceof Error ? _e.message : String(_e);
    console.error("[project-service] risks PATCH /:riskId:", msg);
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// DELETE /projects/:id/risks/:riskId
router.delete("/:riskId", async (req: Request, res: Response) => {
  try {
    const tenantId = checkTenant(req, res);
    if (!tenantId) return;
    const conditions: Parameters<typeof and>[number][] = [
      eq(projectRisksTable.id, p(req, "riskId")),
      eq(projectRisksTable.projectId, p(req, "id")),
      eq(projectRisksTable.tenantId, tenantId),
    ];
    const bc = childBranchCond(projectRisksTable, req);
    if (bc) conditions.push(bc);
    const [item] = await db
      .delete(projectRisksTable)
      .where(and(...conditions))
      .returning();
    if (!item) { errorResponse(res, 404, "NOT_FOUND", "Risk not found"); return; }
    res.status(204).send();
  } catch (_e) {
    const msg = _e instanceof Error ? _e.message : String(_e);
    console.error("[project-service] risks DELETE /:riskId:", msg);
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

export default router;
