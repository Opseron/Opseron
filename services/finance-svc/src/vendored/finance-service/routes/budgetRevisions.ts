import { Router } from "express";
import { z } from "zod";
import { eq, and, desc } from "drizzle-orm";
import { db } from "../db.js";
import {
  financeBudgetRevisionsTable,
  financeBudgetsTable,
  financeBudgetLinesTable,
} from "../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";

export const budgetRevisionsRouter = Router({ mergeParams: true });

function getTenantId(req: import("express").Request): string | null {
  const h = req.headers["x-tenant-id"];
  return !h || Array.isArray(h) ? null : h;
}
function getUserId(req: import("express").Request): string {
  const h = req.headers["x-user-id"];
  return !h || Array.isArray(h) ? "system" : h;
}

const revisionSchema = z.object({
  reason: z.string().min(1),
  lineChanges: z.array(z.object({
    lineId: z.string().uuid(),
    revisedAmount: z.string().regex(/^\d+(\.\d+)?$/),
  })).min(1),
});

// GET /budgets/:budgetId/revisions
budgetRevisionsRouter.get("/", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }
  const { budgetId } = req.params as { budgetId: string };
  const revisions = await db.select().from(financeBudgetRevisionsTable)
    .where(and(eq(financeBudgetRevisionsTable.budgetId, budgetId), eq(financeBudgetRevisionsTable.tenantId, tenantId)))
    .orderBy(desc(financeBudgetRevisionsTable.revisionNumber));
  res.json(revisions);
});

// POST /budgets/:budgetId/revisions — create a revision and apply line changes
budgetRevisionsRouter.post("/", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }
  const { budgetId } = req.params as { budgetId: string };

  const [budget] = await db.select().from(financeBudgetsTable)
    .where(and(eq(financeBudgetsTable.id, budgetId), eq(financeBudgetsTable.tenantId, tenantId))).limit(1);
  if (!budget) { errorResponse(res, 404, "NOT_FOUND", "Budget not found"); return; }
  if (budget.status === "closed") { errorResponse(res, 409, "CONFLICT", "Cannot revise a closed budget"); return; }

  const parsed = revisionSchema.safeParse(req.body);
  if (!parsed.success) { errorResponse(res, 422, "ERROR_422", "Validation failed"); return; }

  // Get current lines to snapshot
  const currentLines = await db.select().from(financeBudgetLinesTable)
    .where(eq(financeBudgetLinesTable.budgetId, budgetId));

  // Get next revision number
  const existingRevisions = await db.select().from(financeBudgetRevisionsTable)
    .where(eq(financeBudgetRevisionsTable.budgetId, budgetId));
  const nextRevNum = (existingRevisions.length > 0
    ? Math.max(...existingRevisions.map(r => r.revisionNumber))
    : 0) + 1;

  const result = await db.transaction(async (tx) => {
    // Build snapshot with before/after
    const snapshotLines = parsed.data.lineChanges.map(change => {
      const original = currentLines.find(l => l.id === change.lineId);
      return {
        accountId: original?.accountId ?? change.lineId,
        periodMonth: original?.periodMonth ?? 0,
        originalAmount: original?.plannedAmount ?? "0",
        revisedAmount: change.revisedAmount,
      };
    });

    const [revision] = await tx.insert(financeBudgetRevisionsTable).values({
      tenantId,
      budgetId,
      revisionNumber: nextRevNum,
      reason: parsed.data.reason,
      revisedById: getUserId(req),
      snapshotLines,
    }).returning();

    // Apply the line changes
    for (const change of parsed.data.lineChanges) {
      await tx.update(financeBudgetLinesTable)
        .set({ plannedAmount: change.revisedAmount })
        .where(and(eq(financeBudgetLinesTable.id, change.lineId), eq(financeBudgetLinesTable.tenantId, tenantId)));
    }

    return revision;
  });

  res.status(201).json(result);
});
