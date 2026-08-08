import { Router } from "express";
import { z } from "zod";
import { eq, and, lte, sql } from "drizzle-orm";
import { db } from "../db.js";
import {
  financeBudgetsTable,
  financeBudgetLinesTable,
  financeJournalLinesTable,
  financeJournalEntriesTable,
  financeBudgetRevisionsTable,
} from "../schema/index.js";
import { requirePermission } from "@Opseron/shared/middleware/requirePermission.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";
import { emitAuditEvent } from "@Opseron/shared/createService.js";

export const budgetControlRouter = Router();

function getTenantId(req: import("express").Request): string | null {
  const h = req.headers["x-tenant-id"];
  return !h || Array.isArray(h) ? null : h;
}
function getUserId(req: import("express").Request): string {
  const h = req.headers["x-user-id"];
  return !h || Array.isArray(h) ? "system" : h;
}

// Overrides recorded as finance_budget_revisions rows with reason='override'
// are honored for 30 days, after which the budget limit is enforced again.
const OVERRIDE_VALIDITY_DAYS = 30;

export function isOverrideActive(createdAt: Date, now: Date, validityDays = OVERRIDE_VALIDITY_DAYS): boolean {
  const cutoff = new Date(now.getTime() - validityDays * 24 * 60 * 60 * 1000);
  return createdAt >= cutoff;
}

async function hasActiveOverride(tenantId: string, budgetId: string): Promise<boolean> {
  const now = new Date();
  const revisions = await db
    .select()
    .from(financeBudgetRevisionsTable)
    .where(
      and(
        eq(financeBudgetRevisionsTable.tenantId, tenantId),
        eq(financeBudgetRevisionsTable.budgetId, budgetId),
        eq(financeBudgetRevisionsTable.reason, "override")
      )
    );
  return revisions.some((r) => isOverrideActive(r.createdAt, now));
}

export interface ComputeBudgetSpendParams {
  budgetId: string;
  accountId: string;
  periodMonth: number;
  fiscalYear: number;
  rolling?: boolean;
}

export interface BudgetSpendResult {
  spent: number;
  planned: number;
  remaining: number;
  pctUsed: number;
}

/**
 * Sum posted journal-line amounts (debit − credit, expense-normal) for an
 * account against a budget line's planned amount.
 */
export async function computeBudgetSpend(
  tenantId: string,
  params: ComputeBudgetSpendParams
): Promise<BudgetSpendResult> {
  const { budgetId, accountId, periodMonth, fiscalYear, rolling = false } = params;

  const actuals = await db
    .select({
      totalDebit: sql<string>`COALESCE(SUM(${financeJournalLinesTable.debit}), 0)`,
      totalCredit: sql<string>`COALESCE(SUM(${financeJournalLinesTable.credit}), 0)`,
    })
    .from(financeJournalLinesTable)
    .innerJoin(
      financeJournalEntriesTable,
      eq(financeJournalLinesTable.journalEntryId, financeJournalEntriesTable.id)
    )
    .where(
      and(
        eq(financeJournalLinesTable.tenantId, tenantId),
        eq(financeJournalLinesTable.accountId, accountId),
        eq(financeJournalEntriesTable.status, "posted"),
        eq(financeJournalEntriesTable.periodYear, fiscalYear),
        rolling
          ? lte(financeJournalEntriesTable.periodMonth, periodMonth)
          : eq(financeJournalEntriesTable.periodMonth, periodMonth)
      )
    );

  const spent =
    parseFloat(actuals[0]?.totalDebit ?? "0") - parseFloat(actuals[0]?.totalCredit ?? "0");

  const lines = await db
    .select()
    .from(financeBudgetLinesTable)
    .where(
      and(
        eq(financeBudgetLinesTable.tenantId, tenantId),
        eq(financeBudgetLinesTable.budgetId, budgetId),
        eq(financeBudgetLinesTable.accountId, accountId),
        rolling
          ? lte(financeBudgetLinesTable.periodMonth, periodMonth)
          : eq(financeBudgetLinesTable.periodMonth, periodMonth)
      )
    );

  const planned = lines.reduce((s, l) => s + parseFloat(l.plannedAmount), 0);
  const remaining = planned - spent;
  const pctUsed = planned > 0 ? (spent / planned) * 100 : 0;

  return { spent, planned, remaining, pctUsed };
}

function budgetError(code: string, message: string): Error & { code: string } {
  const err = new Error(message) as Error & { code: string };
  err.code = code;
  return err;
}

export interface EnforceBudgetLimitOptions {
  accountId: string;
  amount: number;
  fiscalYear: number;
  periodMonth: number;
  branchId?: string | null;
}

export interface EnforceBudgetLimitResult {
  ok: boolean;
  spent: number;
  planned: number;
  remaining: number;
  /** Prospective spend exceeds the budget line — not a hard failure. */
  overBudget?: boolean;
  /** Budget requires approval (requiresApproval=true) — caller may allow-with-approval. */
  approvalRequired?: boolean;
  /** A recent (≤30d) override revision bypassed the hard throw. */
  overridden?: boolean;
}

/**
 * Enforce budget limits for an upcoming spend. Importable from other routes.
 * Throws an Error with `.code` set to "BUDGET_EXCEEDED" or "BUDGET_WARNING"
 * when the most specific matching active budget line (budget with
 * spendLimitEnabled=true) would be exceeded / alert-triggered.
 *
 * Over-budget behavior is coherent with `requiresApproval`:
 *  - a recent (≤30d) `reason='override'` revision bypasses the hard throw;
 *  - requiresApproval=true returns `{ overBudget: true, approvalRequired: true }`
 *    so callers can allow-with-approval instead of failing;
 *  - otherwise (requiresApproval=false) a hard BUDGET_EXCEEDED is thrown.
 */
export async function enforceBudgetLimit(
  tenantId: string,
  opts: EnforceBudgetLimitOptions
): Promise<EnforceBudgetLimitResult> {
  const { accountId, amount, fiscalYear, periodMonth } = opts;

  const matches = await db
    .select({
      line: financeBudgetLinesTable,
      budget: financeBudgetsTable,
    })
    .from(financeBudgetLinesTable)
    .innerJoin(financeBudgetsTable, eq(financeBudgetLinesTable.budgetId, financeBudgetsTable.id))
    .where(
      and(
        eq(financeBudgetLinesTable.tenantId, tenantId),
        eq(financeBudgetLinesTable.accountId, accountId),
        eq(financeBudgetsTable.spendLimitEnabled, true)
      )
    );

  const active = matches.filter(
    (m) => m.budget.status !== "draft" && m.budget.status !== "closed"
  );
  if (active.length === 0) {
    return { ok: true, spent: 0, planned: 0, remaining: 0 };
  }

  // Most specific match: same fiscal year, then exact period month, then earliest period.
  const yearMatch = active.filter((m) => m.budget.fiscalYear === fiscalYear);
  const pool = yearMatch.length > 0 ? yearMatch : active;
  const monthMatch = pool.filter((m) => m.line.periodMonth === periodMonth);
  const chosen = (monthMatch.length > 0 ? monthMatch : pool).sort(
    (a, b) => a.line.periodMonth - b.line.periodMonth
  )[0]!;

  const { spent } = await computeBudgetSpend(tenantId, {
    budgetId: chosen.budget.id,
    accountId,
    periodMonth: chosen.line.periodMonth,
    fiscalYear: chosen.budget.fiscalYear,
    rolling: false,
  });

  const planned = parseFloat(chosen.line.plannedAmount);
  const remaining = planned - spent;
  const prospective = spent + amount;

  if (prospective > planned) {
    if (await hasActiveOverride(tenantId, chosen.budget.id)) {
      return { ok: true, spent, planned, remaining, overBudget: true, overridden: true };
    }
    if (chosen.budget.requiresApproval) {
      return { ok: true, spent, planned, remaining, overBudget: true, approvalRequired: true };
    }
    throw budgetError("BUDGET_EXCEEDED", `Budget limit exceeded for account ${accountId}`);
  }

  const prospectivePct = planned > 0 ? (prospective / planned) * 100 : 0;
  const threshold = parseFloat(chosen.budget.alertThresholdPercent);
  if (prospectivePct >= threshold) {
    throw budgetError("BUDGET_WARNING", `Budget alert threshold reached for account ${accountId}`);
  }

  return { ok: true, spent, planned, remaining };
}

// GET /budgets/:id/check-spend
budgetControlRouter.get("/:id/check-spend", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }

  const [budget] = await db
    .select()
    .from(financeBudgetsTable)
    .where(
      and(eq(financeBudgetsTable.id, req.params.id as string), eq(financeBudgetsTable.tenantId, tenantId))
    )
    .limit(1);
  if (!budget) { errorResponse(res, 404, "NOT_FOUND", "Budget not found"); return; }

  const lines = await db
    .select()
    .from(financeBudgetLinesTable)
    .where(
      and(
        eq(financeBudgetLinesTable.budgetId, budget.id),
        eq(financeBudgetLinesTable.tenantId, tenantId)
      )
    );

  if (lines.length === 0) {
    return res.json({
      budgetId: budget.id,
      spent: 0,
      planned: 0,
      remaining: 0,
      pctUsed: 0,
      wouldExceed: false,
      alertTriggered: false,
      status: "ok",
      spendLimitEnabled: budget.spendLimitEnabled,
      requiresApproval: budget.requiresApproval,
    });
  }

  const accountId = (req.query.accountId as string | undefined) ?? lines[0]!.accountId;
  const now = new Date();
  const parsedMonth = parseInt(req.query.periodMonth as string, 10);
  const parsedYear = parseInt(req.query.fiscalYear as string, 10);
  const periodMonth = Number.isFinite(parsedMonth) ? parsedMonth : now.getMonth() + 1;
  const fiscalYear = Number.isFinite(parsedYear) ? parsedYear : now.getFullYear();
  const amount = parseFloat(req.query.amount as string) || 0;
  const rolling = req.query.rolling === "true" || req.query.rolling === "1";

  const { spent, planned, remaining } = await computeBudgetSpend(tenantId, {
    budgetId: budget.id,
    accountId,
    periodMonth,
    fiscalYear,
    rolling,
  });

  const prospective = spent + amount;
  const prospectivePct = planned > 0 ? (prospective / planned) * 100 : 0;
  const wouldExceed = prospective > planned;
  const threshold = parseFloat(budget.alertThresholdPercent);
  const alertTriggered = prospectivePct >= threshold;
  const status = wouldExceed ? "over" : alertTriggered ? "warning" : "ok";

  return res.json({
    budgetId: budget.id,
    accountId,
    spent,
    planned,
    remaining,
    pctUsed: parseFloat(prospectivePct.toFixed(2)),
    wouldExceed,
    alertTriggered,
    status,
    spendLimitEnabled: budget.spendLimitEnabled,
    requiresApproval: budget.requiresApproval,
  });
});

// POST /budgets/:id/approve — draft → confirmed
// Canonical budget status set is draft | confirmed | closed. 'approved' was a
// pre-freeze alias; approval now writes 'confirmed' (see defect 7).
budgetControlRouter.post("/:id/approve", requirePermission("finance_manager", "write"), async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }

  const [budget] = await db
    .select()
    .from(financeBudgetsTable)
    .where(
      and(eq(financeBudgetsTable.id, req.params.id as string), eq(financeBudgetsTable.tenantId, tenantId))
    )
    .limit(1);
  if (!budget) { errorResponse(res, 404, "NOT_FOUND", "Budget not found"); return; }
  if (budget.status !== "draft") { errorResponse(res, 409, "CONFLICT", "Only draft budgets can be approved"); return; }

  const [updated] = await db
    .update(financeBudgetsTable)
    .set({ status: "confirmed", updatedAt: new Date() })
    .where(and(eq(financeBudgetsTable.id, budget.id), eq(financeBudgetsTable.tenantId, tenantId)))
    .returning();

  void emitAuditEvent(tenantId, getUserId(req), "APPROVED", "budget", budget.id, "finance-service", "success", { name: budget.name, status: "confirmed" });
  res.json(updated);
});

// POST /budgets/:id/override — grant a spend limit override for this budget.
// Persisted as a finance_budget_revisions row with reason='override' + a line
// snapshot; enforceBudgetLimit honors it for 30 days.
const overrideBodySchema = z.object({
  reason: z.string().optional(),
});

budgetControlRouter.post("/:id/override", requirePermission("finance_manager", "write"), async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }
  const userId = getUserId(req);

  const [budget] = await db
    .select()
    .from(financeBudgetsTable)
    .where(
      and(eq(financeBudgetsTable.id, req.params.id as string), eq(financeBudgetsTable.tenantId, tenantId))
    )
    .limit(1);
  if (!budget) { errorResponse(res, 404, "NOT_FOUND", "Budget not found"); return; }
  if (budget.status === "closed") { errorResponse(res, 409, "CONFLICT", "Cannot override a closed budget"); return; }

  const parsed = overrideBodySchema.safeParse(req.body ?? {});
  if (!parsed.success) { errorResponse(res, 422, "ERROR_422", "Validation failed"); return; }

  const currentLines = await db
    .select()
    .from(financeBudgetLinesTable)
    .where(and(eq(financeBudgetLinesTable.budgetId, budget.id), eq(financeBudgetLinesTable.tenantId, tenantId)));

  const existingRevisions = await db
    .select()
    .from(financeBudgetRevisionsTable)
    .where(eq(financeBudgetRevisionsTable.budgetId, budget.id));
  const nextRevNum = (existingRevisions.length > 0
    ? Math.max(...existingRevisions.map((r) => r.revisionNumber))
    : 0) + 1;

  const snapshotLines = currentLines.map((l) => ({
    accountId: l.accountId,
    periodMonth: l.periodMonth,
    originalAmount: l.plannedAmount,
    revisedAmount: l.plannedAmount,
  }));

  const [revision] = await db
    .insert(financeBudgetRevisionsTable)
    .values({
      tenantId,
      budgetId: budget.id,
      revisionNumber: nextRevNum,
      reason: "override",
      revisedById: userId,
      snapshotLines,
    })
    .returning();

  void emitAuditEvent(tenantId, userId, "OVERRIDE", "budget", budget.id, "finance-service", "success", {
    name: budget.name,
    note: parsed.data.reason ?? null,
    revisionId: revision.id,
    snapshotLineCount: snapshotLines.length,
    validForDays: OVERRIDE_VALIDITY_DAYS,
  });

  res.status(201).json({ budgetId: budget.id, override: revision });
});
