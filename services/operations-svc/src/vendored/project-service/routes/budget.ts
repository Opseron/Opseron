import { Router, Request, Response } from "express";
import { eq, and, inArray, or, isNull } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db.js";
import { projectBudgetsTable } from "../schema/budget.js";
import { projectsTable, insertProjectBudgetSchema } from "../schema/index.js";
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

// Branch scope: the budget is only visible when its project is in the branch.
function budgetBranchCond(req: Request) {
  const branchId = req.headers["x-branch-id"] as string | undefined;
  if (!branchId) return undefined;
  return inArray(
    projectBudgetsTable.projectId,
    db.select({ id: projectsTable.id }).from(projectsTable).where(
      or(eq(projectsTable.branchId, branchId), isNull(projectsTable.branchId)),
    ),
  );
}

const patchBudgetSchema = insertProjectBudgetSchema.partial().omit({ projectId: true, tenantId: true });

function remainingOf(budget: typeof projectBudgetsTable.$inferSelect): string {
  const remaining = Number(budget.totalBudget ?? 0) - Number(budget.spentAmount ?? 0);
  return (Number.isFinite(remaining) ? remaining : 0).toFixed(2);
}

// GET /projects/:id/budget — canonical project_budgets (single source of truth)
router.get("/", async (req: Request, res: Response) => {
  try {
    const tenantId = checkTenant(req, res);
    if (!tenantId) return;
    const projectId = p(req, "id");
    const conditions: Parameters<typeof and>[number][] = [
      eq(projectBudgetsTable.tenantId, tenantId),
      eq(projectBudgetsTable.projectId, projectId),
    ];
    const bc = budgetBranchCond(req);
    if (bc) conditions.push(bc);
    const [budget] = await db
      .select()
      .from(projectBudgetsTable)
      .where(and(...conditions))
      .limit(1);
    if (!budget) { res.json(null); return; }
    res.json({ ...budget, remainingAmount: remainingOf(budget) });
  } catch (_e) {
    const msg = _e instanceof Error ? _e.message : String(_e);
    console.error("[project-service] budget GET /:", msg);
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// PUT /projects/:id/budget — upsert onto the canonical table
router.put("/", async (req: Request, res: Response) => {
  try {
    const tenantId = checkTenant(req, res);
    if (!tenantId) return;
    const projectId = p(req, "id");
    const parsed = insertProjectBudgetSchema.safeParse({ ...req.body, projectId, tenantId });
    if (!parsed.success) { errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten()); return; }
    const conditions: Parameters<typeof and>[number][] = [
      eq(projectBudgetsTable.tenantId, tenantId),
      eq(projectBudgetsTable.projectId, projectId),
    ];
    const bc = budgetBranchCond(req);
    if (bc) conditions.push(bc);
    const existing = await db
      .select()
      .from(projectBudgetsTable)
      .where(and(...conditions))
      .limit(1)
      .then((rows) => rows[0] ?? null);
    const updates = { ...parsed.data, updatedAt: new Date() };
    if (existing) {
      const [updated] = await db
        .update(projectBudgetsTable)
        .set(updates)
        .where(eq(projectBudgetsTable.id, existing.id))
        .returning();
      res.json({ ...updated!, remainingAmount: remainingOf(updated!) });
    } else {
      const [created] = await db
        .insert(projectBudgetsTable)
        .values({ ...parsed.data, spentAmount: parsed.data.spentAmount ?? "0" })
        .returning();
      res.status(201).json({ ...created!, remainingAmount: remainingOf(created!) });
    }
  } catch (_e) {
    const msg = _e instanceof Error ? _e.message : String(_e);
    console.error("[project-service] budget PUT /:", msg);
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// PATCH /projects/:id/budget — partial update on the canonical table
router.patch("/", async (req: Request, res: Response) => {
  try {
    const tenantId = checkTenant(req, res);
    if (!tenantId) return;
    const projectId = p(req, "id");
    const parsed = patchBudgetSchema.safeParse(req.body);
    if (!parsed.success) { errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten()); return; }
    const conditions: Parameters<typeof and>[number][] = [
      eq(projectBudgetsTable.tenantId, tenantId),
      eq(projectBudgetsTable.projectId, projectId),
    ];
    const bc = budgetBranchCond(req);
    if (bc) conditions.push(bc);
    const existing = await db
      .select()
      .from(projectBudgetsTable)
      .where(and(...conditions))
      .limit(1)
      .then((rows) => rows[0] ?? null);
    const updates = { ...parsed.data, updatedAt: new Date() };
    if (existing) {
      const [updated] = await db
        .update(projectBudgetsTable)
        .set(updates)
        .where(eq(projectBudgetsTable.id, existing.id))
        .returning();
      res.json({ ...updated!, remainingAmount: remainingOf(updated!) });
    } else {
      const [created] = await db
        .insert(projectBudgetsTable)
        .values({
          tenantId,
          projectId,
          totalBudget: parsed.data.totalBudget ?? "0",
          currency: parsed.data.currency ?? "USD",
          laborBudget: parsed.data.laborBudget ?? "0",
          materialBudget: parsed.data.materialBudget ?? "0",
          expenseBudget: parsed.data.expenseBudget ?? "0",
          spentAmount: parsed.data.spentAmount ?? "0",
          ...(parsed.data.notes ? { notes: parsed.data.notes } : {}),
        })
        .returning();
      res.status(201).json({ ...created!, remainingAmount: remainingOf(created!) });
    }
  } catch (_e) {
    const msg = _e instanceof Error ? _e.message : String(_e);
    console.error("[project-service] budget PATCH /:", msg);
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

export default router;
