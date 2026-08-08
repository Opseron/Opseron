import { Router } from "express";
import { z } from "zod";
import { eq, and, sql, inArray } from "drizzle-orm";
import { db } from "../db.js";
import {
  financeBudgetsTable,
  financeBudgetLinesTable,
  financeJournalLinesTable,
  financeJournalEntriesTable,
  financeAccountsTable,
} from "../schema/index.js";
import { emitWorkflowEvent } from "@Opseron/shared/createService.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";

export const budgetsRouter = Router();

// 'approved' is accepted as a legacy alias for 'confirmed' (pre-freeze schemas
// wrote "approved"; the canonical status set is draft/confirmed/closed).
const ACTIVE_BUDGET_STATUSES = ["confirmed", "approved"];

function getTenantId(req: import("express").Request): string | null {
  const header = req.headers["x-tenant-id"];
  if (!header || Array.isArray(header)) return null;
  return header;
}

function getBranchId(req: import("express").Request): string | null {
  const header = req.headers["x-branch-id"];
  if (!header || Array.isArray(header)) return null;
  return header;
}

interface LineVariance {
  line: typeof financeBudgetLinesTable.$inferSelect;
  plannedAmount: number;
  actualAmount: number;
  variance: number;
  variancePct: number;
  isOverrun: boolean;
}

/**
 * Sum posted journal-line debits/credits for a budget line's account + period,
 * normalized by account type (expense/asset: net debit; revenue/liability: net
 * credit). Branch filtering applies when an x-branch-id header is present.
 */
async function computeLineVariance(
  tenantId: string,
  line: typeof financeBudgetLinesTable.$inferSelect,
  fiscalYear: number,
  branchId: string | null
): Promise<LineVariance> {
  const conditions = [
    eq(financeJournalLinesTable.accountId, line.accountId),
    eq(financeJournalLinesTable.tenantId, tenantId),
    eq(financeJournalEntriesTable.status, "posted"),
    eq(financeJournalEntriesTable.periodYear, fiscalYear),
    eq(financeJournalEntriesTable.periodMonth, line.periodMonth),
  ];
  if (branchId) {
    conditions.push(eq(financeJournalEntriesTable.branchId, branchId));
  }

  const actuals = await db
    .select({
      totalDebit: sql<string>`COALESCE(SUM(${financeJournalLinesTable.debit}), 0)`,
      totalCredit: sql<string>`COALESCE(SUM(${financeJournalLinesTable.credit}), 0)`,
      accountType: financeAccountsTable.type,
    })
    .from(financeJournalLinesTable)
    .innerJoin(
      financeJournalEntriesTable,
      eq(financeJournalLinesTable.journalEntryId, financeJournalEntriesTable.id)
    )
    .innerJoin(
      financeAccountsTable,
      eq(financeJournalLinesTable.accountId, financeAccountsTable.id)
    )
    .where(and(...conditions))
    .groupBy(financeAccountsTable.type);

  const row = actuals[0];
  const accountType = row?.accountType ?? "expense";
  const totalDebit = parseFloat(row?.totalDebit ?? "0");
  const totalCredit = parseFloat(row?.totalCredit ?? "0");

  // For expense accounts: actual = net debit; for revenue: actual = net credit
  const actualAmount =
    accountType === "revenue" || accountType === "liability"
      ? totalCredit - totalDebit
      : totalDebit - totalCredit;

  const plannedAmount = parseFloat(line.plannedAmount);
  const variance = actualAmount - plannedAmount;
  const variancePct = plannedAmount !== 0 ? (variance / plannedAmount) * 100 : 0;

  return {
    line,
    plannedAmount,
    actualAmount,
    variance,
    variancePct,
    isOverrun: variancePct > 10,
  };
}

// ─── Validation schemas ───────────────────────────────────────────────────────

const createBudgetSchema = z.object({
  name: z.string().min(1),
  fiscalYear: z.number().int().min(2000).max(2100),
  status: z.enum(["draft", "confirmed", "closed"]).optional().default("draft"),
  spendLimitEnabled: z.boolean().optional().default(false),
  alertThresholdPercent: z.coerce.number().min(0).max(100).optional().default(90),
  requiresApproval: z.boolean().optional().default(false),
});

const updateBudgetSchema = createBudgetSchema.partial();

const createBudgetLineSchema = z.object({
  accountId: z.string().uuid(),
  analyticAccountId: z.string().uuid().optional(),
  periodMonth: z.number().int().min(1).max(12),
  plannedAmount: z.string().regex(/^\d+(\.\d+)?$/),
  currency: z.string().length(3).optional().default("USD"),
});

const updateBudgetLineSchema = createBudgetLineSchema.partial();

// ─── Budget CRUD ──────────────────────────────────────────────────────────────

// GET /budgets
budgetsRouter.get("/", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }

  const rows = await db
    .select()
    .from(financeBudgetsTable)
    .where(eq(financeBudgetsTable.tenantId, tenantId));

  res.json(rows);
});

// ─── Variance Summary (widget endpoint) ──────────────────────────────────────

// GET /budgets/variance — aggregate variance across all active budgets for the tenant
budgetsRouter.get("/variance", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }
  const branchId = getBranchId(req);

  try {
    const budgets = await db
      .select()
      .from(financeBudgetsTable)
      .where(and(
        eq(financeBudgetsTable.tenantId, tenantId),
        inArray(financeBudgetsTable.status, ACTIVE_BUDGET_STATUSES)
      ));

    const budgetIds = budgets.map((b) => b.id);

    if (budgetIds.length === 0) {
      return res.json({ budgets: [], lines: 0, summary: { totalPlanned: "0", totalActual: "0", totalVariance: "0", overrunCount: 0 } });
    }

    const lines = await db
      .select()
      .from(financeBudgetLinesTable)
      .where(and(
        eq(financeBudgetLinesTable.tenantId, tenantId),
        inArray(financeBudgetLinesTable.budgetId, budgetIds)
      ));

    const varianceLines = await Promise.all(
      lines.map((line) => {
        const budget = budgets.find((b) => b.id === line.budgetId)!;
        return computeLineVariance(tenantId, line, budget.fiscalYear, branchId);
      })
    );

    const totalPlanned = varianceLines.reduce((s, l) => s + l.plannedAmount, 0);
    const totalActual = varianceLines.reduce((s, l) => s + l.actualAmount, 0);

    return res.json({
      budgets: budgets.map(b => ({ id: b.id, name: b.name, fiscalYear: b.fiscalYear, status: b.status })),
      lines: lines.length,
      summary: {
        totalPlanned: totalPlanned.toFixed(2),
        totalActual: totalActual.toFixed(2),
        totalVariance: (totalActual - totalPlanned).toFixed(2),
        overrunCount: varianceLines.filter((l) => l.isOverrun).length,
      },
    });
  } catch (err) {
    console.error("[budgets/variance]", err);
    return errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// GET /budgets/vs-actuals — aggregate budget vs actuals across all confirmed budgets
// MUST be before /:id to prevent "vs-actuals" being treated as a budget ID
budgetsRouter.get("/vs-actuals", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }
  const branchId = getBranchId(req);

  try {
    const budgets = await db
      .select()
      .from(financeBudgetsTable)
      .where(and(
        eq(financeBudgetsTable.tenantId, tenantId),
        inArray(financeBudgetsTable.status, ACTIVE_BUDGET_STATUSES)
      ));

    const budgetIds = budgets.map((b) => b.id);

    if (budgetIds.length === 0) {
      return res.json({ items: [], summary: { totalPlanned: 0, totalActual: 0, totalVariance: 0 } });
    }

    const lines = await db
      .select()
      .from(financeBudgetLinesTable)
      .where(and(
        eq(financeBudgetLinesTable.tenantId, tenantId),
        inArray(financeBudgetLinesTable.budgetId, budgetIds)
      ));

    // Group by budget for the response
    const items = await Promise.all(budgets.map(async (b) => {
      const budgetLines = lines.filter((l) => l.budgetId === b.id);
      const varianceLines = await Promise.all(
        budgetLines.map((line) => computeLineVariance(tenantId, line, b.fiscalYear, branchId))
      );
      const planned = varianceLines.reduce((s, l) => s + l.plannedAmount, 0);
      const actual = varianceLines.reduce((s, l) => s + l.actualAmount, 0);
      return {
        budgetId: b.id,
        name: b.name,
        fiscalYear: b.fiscalYear,
        planned: parseFloat(planned.toFixed(2)),
        actual: parseFloat(actual.toFixed(2)),
        variance: parseFloat((actual - planned).toFixed(2)),
      };
    }));

    const totalPlanned = items.reduce((s, i) => s + i.planned, 0);
    const totalActual = items.reduce((s, i) => s + i.actual, 0);

    return res.json({
      items,
      summary: {
        totalPlanned: parseFloat(totalPlanned.toFixed(2)),
        totalActual: parseFloat(totalActual.toFixed(2)),
        totalVariance: parseFloat((totalActual - totalPlanned).toFixed(2)),
      },
    });
  } catch (err) {
    console.error("[budgets/vs-actuals]", err);
    return errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// GET /budgets/:id
budgetsRouter.get("/:id", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }

  const budget = await db.query.financeBudgetsTable.findFirst({
    where: and(
      eq(financeBudgetsTable.id, req.params.id as string),
      eq(financeBudgetsTable.tenantId, tenantId)
    ),
  });
  if (!budget) { errorResponse(res, 404, "NOT_FOUND", "Not found"); return; }

  const lines = await db
    .select()
    .from(financeBudgetLinesTable)
    .where(
      and(
        eq(financeBudgetLinesTable.budgetId, budget.id),
        eq(financeBudgetLinesTable.tenantId, tenantId)
      )
    );

  res.json({ ...budget, lines });
});

// POST /budgets
budgetsRouter.post("/", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }

  const parsed = createBudgetSchema.safeParse(req.body);
  if (!parsed.success) {
    errorResponse(res, 422, "ERROR_422", "Validation failed");
    return;
  }

  const { alertThresholdPercent, ...rest } = parsed.data;

  const [created] = await db
    .insert(financeBudgetsTable)
    .values({
      tenantId,
      ...rest,
      alertThresholdPercent:
        alertThresholdPercent !== undefined ? String(alertThresholdPercent) : "90",
    })
    .returning();

  res.status(201).json(created);
});

// PATCH /budgets/:id
budgetsRouter.patch("/:id", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }

  const parsed = updateBudgetSchema.safeParse(req.body);
  if (!parsed.success) {
    errorResponse(res, 422, "ERROR_422", "Validation failed");
    return;
  }

  const patchData: Record<string, unknown> = { ...parsed.data };
  if (patchData["alertThresholdPercent"] !== undefined) {
    patchData["alertThresholdPercent"] = String(patchData["alertThresholdPercent"]);
  }

  const [updated] = await db
    .update(financeBudgetsTable)
    .set({ ...patchData, updatedAt: new Date() } as Partial<typeof financeBudgetsTable.$inferInsert>)
    .where(
      and(
        eq(financeBudgetsTable.id, req.params.id as string),
        eq(financeBudgetsTable.tenantId, tenantId)
      )
    )
    .returning();

  if (!updated) { errorResponse(res, 404, "NOT_FOUND", "Not found"); return; }
  res.json(updated);
});

// DELETE /budgets/:id
budgetsRouter.delete("/:id", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }

  // Delete lines first (FK constraint)
  await db
    .delete(financeBudgetLinesTable)
    .where(
      and(
        eq(financeBudgetLinesTable.budgetId, req.params.id as string),
        eq(financeBudgetLinesTable.tenantId, tenantId)
      )
    );

  const [deleted] = await db
    .delete(financeBudgetsTable)
    .where(
      and(
        eq(financeBudgetsTable.id, req.params.id as string),
        eq(financeBudgetsTable.tenantId, tenantId)
      )
    )
    .returning();

  if (!deleted) { errorResponse(res, 404, "NOT_FOUND", "Not found"); return; }
  res.status(204).send();
});

// ─── Budget Lines CRUD ────────────────────────────────────────────────────────

// POST /budgets/:id/lines
budgetsRouter.post("/:id/lines", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }

  const budget = await db.query.financeBudgetsTable.findFirst({
    where: and(
      eq(financeBudgetsTable.id, req.params.id as string),
      eq(financeBudgetsTable.tenantId, tenantId)
    ),
  });
  if (!budget) { errorResponse(res, 404, "NOT_FOUND", "Budget not found"); return; }

  const parsed = createBudgetLineSchema.safeParse(req.body);
  if (!parsed.success) {
    errorResponse(res, 422, "ERROR_422", "Validation failed");
    return;
  }

  const [created] = await db
    .insert(financeBudgetLinesTable)
    .values({ tenantId, budgetId: budget.id, ...parsed.data })
    .returning();

  res.status(201).json(created);
});

// PATCH /budgets/:id/lines/:lineId
budgetsRouter.patch("/:id/lines/:lineId", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }

  const parsed = updateBudgetLineSchema.safeParse(req.body);
  if (!parsed.success) {
    errorResponse(res, 422, "ERROR_422", "Validation failed");
    return;
  }

  const [updated] = await db
    .update(financeBudgetLinesTable)
    .set(parsed.data)
    .where(
      and(
        eq(financeBudgetLinesTable.id, req.params.lineId!),
        eq(financeBudgetLinesTable.budgetId, req.params.id as string),
        eq(financeBudgetLinesTable.tenantId, tenantId)
      )
    )
    .returning();

  if (!updated) { errorResponse(res, 404, "NOT_FOUND", "Not found"); return; }
  res.json(updated);
});

// DELETE /budgets/:id/lines/:lineId
budgetsRouter.delete("/:id/lines/:lineId", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }

  const [deleted] = await db
    .delete(financeBudgetLinesTable)
    .where(
      and(
        eq(financeBudgetLinesTable.id, req.params.lineId!),
        eq(financeBudgetLinesTable.budgetId, req.params.id as string),
        eq(financeBudgetLinesTable.tenantId, tenantId)
      )
    )
    .returning();

  if (!deleted) { errorResponse(res, 404, "NOT_FOUND", "Not found"); return; }
  res.status(204).send();
});

// ─── Variance Report ──────────────────────────────────────────────────────────

// GET /budgets/:id/variance
// Computes planned vs actual per budget line and emits budget_overrun events
budgetsRouter.get("/:id/variance", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }
  const branchId = getBranchId(req);

  const budget = await db.query.financeBudgetsTable.findFirst({
    where: and(
      eq(financeBudgetsTable.id, req.params.id as string),
      eq(financeBudgetsTable.tenantId, tenantId)
    ),
  });
  if (!budget) { errorResponse(res, 404, "NOT_FOUND", "Not found"); return; }

  const lines = await db
    .select()
    .from(financeBudgetLinesTable)
    .where(
      and(
        eq(financeBudgetLinesTable.budgetId, budget.id),
        eq(financeBudgetLinesTable.tenantId, tenantId)
      )
    );

  // For each line, sum actual journal amounts for the same account + period
  const varianceLines = await Promise.all(
    lines.map(async (line) => {
      const v = await computeLineVariance(tenantId, line, budget.fiscalYear, branchId);

      // Emit budget_overrun event when actual exceeds planned by > 10%
      if (v.variancePct > 10) {
        emitWorkflowEvent(tenantId, "budget_overrun", {
          budgetId: budget.id,
          budgetName: budget.name,
          budgetLineId: line.id,
          accountId: line.accountId,
          periodMonth: line.periodMonth,
          fiscalYear: budget.fiscalYear,
          plannedAmount: v.plannedAmount,
          actualAmount: v.actualAmount,
          variancePct: parseFloat(v.variancePct.toFixed(2)),
        });
      }

      return v;
    })
  );

  const totalPlanned = varianceLines.reduce((s, l) => s + l.plannedAmount, 0);
  const totalActual = varianceLines.reduce((s, l) => s + l.actualAmount, 0);

  res.json({
    budget,
    lines: varianceLines.map((v) => ({
      lineId: v.line.id,
      accountId: v.line.accountId,
      analyticAccountId: v.line.analyticAccountId,
      periodMonth: v.line.periodMonth,
      currency: v.line.currency,
      plannedAmount: v.plannedAmount.toFixed(4),
      actualAmount: v.actualAmount.toFixed(4),
      variance: v.variance.toFixed(4),
      variancePct: v.variancePct.toFixed(2),
      isOverrun: v.isOverrun,
    })),
    summary: {
      totalPlanned: totalPlanned.toFixed(4),
      totalActual: totalActual.toFixed(4),
      totalVariance: (totalActual - totalPlanned).toFixed(4),
      overrunCount: varianceLines.filter((l) => l.isOverrun).length,
    },
  });
});
