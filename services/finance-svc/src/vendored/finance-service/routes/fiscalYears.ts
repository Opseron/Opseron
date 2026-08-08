import { Router, type NextFunction, type Request, type Response } from "express";
import { z } from "zod";
import { eq, and, inArray, sql, lte } from "drizzle-orm";
import { db } from "../db.js";
import { emitAuditEvent } from "@Opseron/shared/createService.js";
import {
  financeFiscalYearsTable,
  financeFiscalPeriodsTable,
  financeAccountsTable,
  financeJournalEntriesTable,
  financeJournalLinesTable,
  financeCompanyConfigsTable,
} from "../schema/index.js";
import type { FinanceFiscalYear, FinanceJournalEntry } from "../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";

export const fiscalYearsRouter = Router();

const createFiscalYearSchema = z.object({
  year: z.number().int().min(1900).max(2200),
  startDate: z.string().datetime(),
  endDate: z.string().datetime(),
});

const updateFiscalYearSchema = z.object({
  startDate: z.string().datetime().optional(),
  endDate: z.string().datetime().optional(),
});

function getTenantId(req: import("express").Request): string | null {
  const header = req.headers["x-tenant-id"];
  if (!header || Array.isArray(header)) return null;
  return header;
}

function getUserId(req: import("express").Request): string {
  const header = req.headers["x-user-id"];
  if (!header || Array.isArray(header)) return "system";
  return header;
}

/**
 * Require the finance_manager role (or an admin wildcard) for year-end closing
 * and reopening. Mirrors the requireFinanceManager guard in paymentBatches.ts.
 * NOTE: requirePermission("finance_manager") (single arg) is NOT a valid guard —
 * the shared middleware requires an action and would reject every request with
 * 400 "Missing permission action" — so a role check is used instead.
 */
function requireFinanceManager(req: Request, res: Response, next: NextFunction): void {
  const role = req.headers["x-user-role"];
  let effectiveRole = !role || Array.isArray(role) ? undefined : role;
  const moduleRolesHdr = req.headers["x-module-roles"];
  if (moduleRolesHdr && !Array.isArray(moduleRolesHdr)) {
    try {
      const parsed = JSON.parse(moduleRolesHdr) as Record<string, unknown>;
      if (parsed && typeof parsed === "object" && typeof parsed["finance"] === "string") {
        effectiveRole = parsed["finance"] as string;
      }
    } catch {
      /* ignore malformed header */
    }
  }
  const allowed = effectiveRole === "finance_manager" || effectiveRole === "admin" || effectiveRole === "super_admin";
  if (!allowed) {
    errorResponse(res, 403, "INSUFFICIENT_PERMISSIONS", "Requires finance_manager role");
    return;
  }
  next();
}

class FiscalYearCloseError extends Error {
  constructor(
    public readonly code: string,
    public readonly details?: Record<string, unknown>
  ) {
    super(code);
  }
}

// GET /fiscal-years — list by year desc
fiscalYearsRouter.get("/", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }

  const rows = await db
    .select()
    .from(financeFiscalYearsTable)
    .where(eq(financeFiscalYearsTable.tenantId, tenantId))
    .orderBy(sql`${financeFiscalYearsTable.year} desc`);

  res.json(rows);
});

// GET /fiscal-years/:id — include openingBalanceEntry when set
fiscalYearsRouter.get("/:id", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }

  const [fiscalYear] = await db
    .select()
    .from(financeFiscalYearsTable)
    .where(and(
      eq(financeFiscalYearsTable.id, req.params.id as string),
      eq(financeFiscalYearsTable.tenantId, tenantId)
    ))
    .limit(1);

  if (!fiscalYear) { errorResponse(res, 404, "NOT_FOUND", "Fiscal year not found"); return; }

  const openingBalanceEntry = fiscalYear.openingBalanceEntryId
    ? await db.query.financeJournalEntriesTable.findFirst({
        where: and(
          eq(financeJournalEntriesTable.id, fiscalYear.openingBalanceEntryId),
          eq(financeJournalEntriesTable.tenantId, tenantId)
        ),
      })
    : null;

  res.json({ ...fiscalYear, openingBalanceEntry });
});

// POST /fiscal-years — create an open fiscal year (unique per tenant+year)
fiscalYearsRouter.post("/", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }

  const parsed = createFiscalYearSchema.safeParse(req.body);
  if (!parsed.success) { errorResponse(res, 422, "ERROR_422", "Validation failed"); return; }

  const { year, startDate, endDate } = parsed.data;

  const existing = await db
    .select({ id: financeFiscalYearsTable.id })
    .from(financeFiscalYearsTable)
    .where(and(
      eq(financeFiscalYearsTable.tenantId, tenantId),
      eq(financeFiscalYearsTable.year, year)
    ))
    .limit(1);

  if (existing.length > 0) {
    errorResponse(res, 409, "CONFLICT", "Fiscal year already exists");
    return;
  }

  const [created] = await db
    .insert(financeFiscalYearsTable)
    .values({
      tenantId,
      year,
      startDate: new Date(startDate),
      endDate: new Date(endDate),
      status: "open",
    })
    .returning();

  const userId = getUserId(req);
  void emitAuditEvent(tenantId, userId, "CREATE", "fiscal_year", created.id, "finance-service", "success", {
    year,
    startDate: created.startDate,
    endDate: created.endDate,
  });

  res.status(201).json(created);
});

// PATCH /fiscal-years/:id — only startDate/endDate, and only while open
fiscalYearsRouter.patch("/:id", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }

  const [fiscalYear] = await db
    .select()
    .from(financeFiscalYearsTable)
    .where(and(
      eq(financeFiscalYearsTable.id, req.params.id as string),
      eq(financeFiscalYearsTable.tenantId, tenantId)
    ))
    .limit(1);

  if (!fiscalYear) { errorResponse(res, 404, "NOT_FOUND", "Fiscal year not found"); return; }
  if (fiscalYear.status !== "open") {
    errorResponse(res, 409, "CONFLICT", "Fiscal year is not open");
    return;
  }

  const parsed = updateFiscalYearSchema.safeParse(req.body);
  if (!parsed.success) { errorResponse(res, 422, "ERROR_422", "Validation failed"); return; }

  const updates: Record<string, unknown> = {};
  if (parsed.data.startDate) updates.startDate = new Date(parsed.data.startDate);
  if (parsed.data.endDate) updates.endDate = new Date(parsed.data.endDate);

  const [updated] = await db
    .update(financeFiscalYearsTable)
    .set(updates)
    .where(and(
      eq(financeFiscalYearsTable.id, fiscalYear.id),
      eq(financeFiscalYearsTable.tenantId, tenantId)
    ))
    .returning();

  const userId = getUserId(req);
  void emitAuditEvent(tenantId, userId, "UPDATE", "fiscal_year", fiscalYear.id, "finance-service", "success", {
    year: fiscalYear.year,
    ...updates,
  });

  res.json(updated);
});

// POST /fiscal-years/:id/close — year-end closing
// 1. Verifies all fiscal periods for the year are closed.
// 2. Computes opening balances for asset/liability/equity accounts.
// 3. Creates ONE opening-balance entry (OPEN-<year+1>) for the next fiscal year.
fiscalYearsRouter.post("/:id/close", requireFinanceManager, async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }
  const userId = getUserId(req);

  const [fiscalYear] = await db
    .select()
    .from(financeFiscalYearsTable)
    .where(and(
      eq(financeFiscalYearsTable.id, req.params.id as string),
      eq(financeFiscalYearsTable.tenantId, tenantId)
    ))
    .limit(1);

  if (!fiscalYear) { errorResponse(res, 404, "NOT_FOUND", "Fiscal year not found"); return; }
  if (fiscalYear.status === "closed") { errorResponse(res, 409, "CONFLICT", "ALREADY_CLOSED"); return; }

  const now = new Date();
  const fiscalYearId = fiscalYear.id;
  const closeYear = fiscalYear.year;
  const endDate = fiscalYear.endDate;

  let result: {
    fiscalYear: FinanceFiscalYear;
    openingBalanceEntry: FinanceJournalEntry | null;
    closingEntry: FinanceJournalEntry | null;
  };
  try {
    result = await db.transaction(async (tx) => {
      // Transition to "closing" for the duration of the operation
      await tx
        .update(financeFiscalYearsTable)
        .set({ status: "closing" })
        .where(eq(financeFiscalYearsTable.id, fiscalYearId));

      // Verify ALL fiscal periods for this year are closed
      const periods = await tx
        .select()
        .from(financeFiscalPeriodsTable)
        .where(and(
          eq(financeFiscalPeriodsTable.tenantId, tenantId),
          eq(financeFiscalPeriodsTable.fiscalYear, closeYear)
        ));
      const openMonths = periods
        .filter((p) => !p.isClosed)
        .map((p) => p.periodMonth)
        .sort((a, b) => a - b);
      if (openMonths.length > 0) {
        throw new FiscalYearCloseError("PERIODS_NOT_CLOSED", { openPeriodMonths: openMonths });
      }

      // Opening balances for balance-sheet accounts
      const accounts = await tx
        .select()
        .from(financeAccountsTable)
        .where(and(
          eq(financeAccountsTable.tenantId, tenantId),
          inArray(financeAccountsTable.type, ["asset", "liability", "equity"])
        ));

      const accountIds = accounts.map((a) => a.id);
      const rows = accountIds.length > 0
        ? await tx
            .select({
              accountId: financeJournalLinesTable.accountId,
              totalDebit: sql<string>`COALESCE(SUM(${financeJournalLinesTable.debit}), 0)`,
              totalCredit: sql<string>`COALESCE(SUM(${financeJournalLinesTable.credit}), 0)`,
            })
            .from(financeJournalLinesTable)
            .innerJoin(
              financeJournalEntriesTable,
              eq(financeJournalLinesTable.journalEntryId, financeJournalEntriesTable.id)
            )
            .where(and(
              eq(financeJournalLinesTable.tenantId, tenantId),
              inArray(financeJournalLinesTable.accountId, accountIds),
              eq(financeJournalEntriesTable.status, "posted"),
              lte(financeJournalEntriesTable.postedAt, endDate)
            ))
            .groupBy(financeJournalLinesTable.accountId)
        : [];

      const accountMap = new Map(accounts.map((a) => [a.id, a]));
      const balances: { accountId: string; type: string; amount: number }[] = [];
      for (const row of rows) {
        const acc = accountMap.get(row.accountId);
        if (!acc) continue;
        const debit = parseFloat(row.totalDebit);
        const credit = parseFloat(row.totalCredit);
        // Normal-balance sign: asset → debit-credit; liability/equity → credit-debit
        const amount = acc.type === "asset" ? debit - credit : credit - debit;
        if (Math.abs(amount) < 0.0001) continue;
        balances.push({ accountId: acc.id, type: acc.type, amount });
      }

      const lineValues: {
        journalEntryId: string;
        tenantId: string;
        accountId: string;
        debit: string;
        credit: string;
      }[] = [];
      let totalDebits = 0;
      let totalCredits = 0;
      for (const b of balances) {
        if (b.type === "asset") {
          lineValues.push({ journalEntryId: "", tenantId, accountId: b.accountId, debit: b.amount.toFixed(4), credit: "0" });
          totalDebits += b.amount;
        } else {
          lineValues.push({ journalEntryId: "", tenantId, accountId: b.accountId, debit: "0", credit: b.amount.toFixed(4) });
          totalCredits += b.amount;
        }
      }

      // Create the opening-balance entry only if there is something to open
      let openingBalanceEntry: FinanceJournalEntry | null = null;
      if (lineValues.length > 0) {
        const diff = totalDebits - totalCredits;
        if (Math.abs(diff) > 0.0001) {
          // Force balance via the equity account with the largest code
          const equityAccount = accounts
            .filter((a) => a.type === "equity")
            .sort((a, b) => b.code.localeCompare(a.code))[0];
          if (!equityAccount) {
            throw new FiscalYearCloseError("NO_EQUITY_ACCOUNT", {
              message: "Cannot balance opening entry without an equity account",
              imbalance: diff,
            });
          }
          if (diff > 0) {
            lineValues.push({ journalEntryId: "", tenantId, accountId: equityAccount.id, debit: "0", credit: diff.toFixed(4) });
          } else {
            lineValues.push({ journalEntryId: "", tenantId, accountId: equityAccount.id, debit: (-diff).toFixed(4), credit: "0" });
          }
        }

        const nextYear = closeYear + 1;
        const [openingEntry] = await tx
          .insert(financeJournalEntriesTable)
          .values({
            tenantId,
            entryNumber: `OPEN-${nextYear}-${Date.now()}`,
            status: "posted",
            description: `Opening balances fiscal year ${nextYear}`,
            periodYear: nextYear,
            periodMonth: 1,
            postedById: userId,
            postedAt: now,
            referenceType: "year_open",
            referenceId: fiscalYearId,
          })
          .returning();

        await tx.insert(financeJournalLinesTable).values(
          lineValues.map((l) => ({ ...l, journalEntryId: openingEntry.id }))
        );

        openingBalanceEntry = openingEntry;
      }

      // ── P&L closing entry (year_close) ─────────────────────────────────────
      // Zeroes revenue/expense accounts into retained earnings so the following
      // fiscal year starts with a clean income statement. referenceType
      // 'year_close', periodMonth = the last (max) fiscal period of the year.
      // Computed from the same posted-within-year data as the opening balances;
      // created AFTER those queries so it is never double-counted.
      const plAccounts = await tx
        .select()
        .from(financeAccountsTable)
        .where(and(
          eq(financeAccountsTable.tenantId, tenantId),
          inArray(financeAccountsTable.type, ["revenue", "expense"])
        ));

      const plAccountIds = plAccounts.map((a) => a.id);
      const plRows = plAccountIds.length > 0
        ? await tx
            .select({
              accountId: financeJournalLinesTable.accountId,
              totalDebit: sql<string>`COALESCE(SUM(${financeJournalLinesTable.debit}), 0)`,
              totalCredit: sql<string>`COALESCE(SUM(${financeJournalLinesTable.credit}), 0)`,
            })
            .from(financeJournalLinesTable)
            .innerJoin(
              financeJournalEntriesTable,
              eq(financeJournalLinesTable.journalEntryId, financeJournalEntriesTable.id)
            )
            .where(and(
              eq(financeJournalLinesTable.tenantId, tenantId),
              inArray(financeJournalLinesTable.accountId, plAccountIds),
              eq(financeJournalEntriesTable.status, "posted"),
              lte(financeJournalEntriesTable.postedAt, endDate)
            ))
            .groupBy(financeJournalLinesTable.accountId)
        : [];

      const plAccountMap = new Map(plAccounts.map((a) => [a.id, a]));
      const plLineValues: {
        journalEntryId: string;
        tenantId: string;
        accountId: string;
        debit: string;
        credit: string;
      }[] = [];
      let plTotalDebits = 0;
      let plTotalCredits = 0;
      for (const row of plRows) {
        const acc = plAccountMap.get(row.accountId);
        if (!acc) continue;
        const debit = parseFloat(row.totalDebit);
        const credit = parseFloat(row.totalCredit);
        // Revenue normal balance is credit; expense normal balance is debit.
        const amount = acc.type === "revenue" ? credit - debit : debit - credit;
        if (Math.abs(amount) < 0.0001) continue;
        if (acc.type === "revenue") {
          plLineValues.push({ journalEntryId: "", tenantId, accountId: acc.id, debit: amount.toFixed(4), credit: "0" });
          plTotalDebits += amount;
        } else {
          plLineValues.push({ journalEntryId: "", tenantId, accountId: acc.id, debit: "0", credit: amount.toFixed(4) });
          plTotalCredits += amount;
        }
      }

      let closingEntry: FinanceJournalEntry | null = null;
      if (plLineValues.length > 0) {
        const plNet = plTotalDebits - plTotalCredits; // revenue − expense

        // Retained-earnings equity account: company-config override if set,
        // else the first equity account whose code starts with '1' (PCG class 1),
        // else the largest-code equity account. Picked deterministically.
        let retainedEarningsAccountId: string | null = null;
        const configRows = await tx
          .select({ accountId: financeCompanyConfigsTable.retainedEarningsAccountId })
          .from(financeCompanyConfigsTable)
          .where(eq(financeCompanyConfigsTable.tenantId, tenantId));
        const configAccountId = configRows.map((r) => r.accountId).find((id) => id !== null) ?? null;
        if (configAccountId && accounts.some((a) => a.id === configAccountId && a.type === "equity")) {
          retainedEarningsAccountId = configAccountId;
        }
        if (!retainedEarningsAccountId) {
          retainedEarningsAccountId = accounts
            .filter((a) => a.type === "equity" && a.code.startsWith("1"))
            .sort((a, b) => a.code.localeCompare(b.code))[0]?.id ?? null;
        }
        if (!retainedEarningsAccountId) {
          retainedEarningsAccountId = accounts
            .filter((a) => a.type === "equity")
            .sort((a, b) => b.code.localeCompare(a.code))[0]?.id ?? null;
        }
        if (!retainedEarningsAccountId) {
          throw new FiscalYearCloseError("NO_RETAINED_EARNINGS_ACCOUNT", {
            message: "Cannot create P&L closing entry without an equity account for retained earnings",
          });
        }

        if (Math.abs(plNet) > 0.0001) {
          if (plNet > 0) {
            plLineValues.push({ journalEntryId: "", tenantId, accountId: retainedEarningsAccountId, debit: "0", credit: plNet.toFixed(4) });
          } else {
            plLineValues.push({ journalEntryId: "", tenantId, accountId: retainedEarningsAccountId, debit: (-plNet).toFixed(4), credit: "0" });
          }
        }

        const lastPeriodMonth = periods.length > 0
          ? Math.max(...periods.map((p) => p.periodMonth))
          : 12;

        const [closing] = await tx
          .insert(financeJournalEntriesTable)
          .values({
            tenantId,
            entryNumber: `YEC-${closeYear}-${Date.now()}`,
            status: "posted",
            description: `P&L closing fiscal year ${closeYear}`,
            periodYear: closeYear,
            periodMonth: lastPeriodMonth,
            postedById: userId,
            postedAt: now,
            referenceType: "year_close",
            referenceId: fiscalYearId,
          })
          .returning();

        await tx.insert(financeJournalLinesTable).values(
          plLineValues.map((l) => ({ ...l, journalEntryId: closing.id }))
        );

        closingEntry = closing;
      }

      const [closed] = await tx
        .update(financeFiscalYearsTable)
        .set({
          status: "closed",
          closedById: userId,
          closedAt: now,
          openingBalanceEntryId: openingBalanceEntry?.id ?? null,
        })
        .where(eq(financeFiscalYearsTable.id, fiscalYearId))
        .returning();

      return { fiscalYear: closed, openingBalanceEntry, closingEntry };
    });
  } catch (err) {
    if (err instanceof FiscalYearCloseError) {
      errorResponse(res, 409, "CONFLICT", err.code, err.details);
      return;
    }
    throw err;
  }

  void emitAuditEvent(tenantId, userId, "CLOSE", "fiscal_year", fiscalYearId, "finance-service", "success", {
    year: closeYear,
    openingBalanceEntryId: result.openingBalanceEntry?.id ?? null,
    closingEntryId: result.closingEntry?.id ?? null,
    closedAt: now,
  });

  res.json(result);
});

// POST /fiscal-years/:id/reopen — reopen a closed fiscal year.
// Reverses the linked OPEN-<year+1> opening-balance entry (status 'posted') in
// the same transaction so it does not dangle into the next fiscal year; if it
// was already reversed/voided by a previous close/reopen cycle, it is skipped.
fiscalYearsRouter.post("/:id/reopen", requireFinanceManager, async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }
  const userId = getUserId(req);

  const [fiscalYear] = await db
    .select()
    .from(financeFiscalYearsTable)
    .where(and(
      eq(financeFiscalYearsTable.id, req.params.id as string),
      eq(financeFiscalYearsTable.tenantId, tenantId)
    ))
    .limit(1);

  if (!fiscalYear) { errorResponse(res, 404, "NOT_FOUND", "Fiscal year not found"); return; }
  if (fiscalYear.status !== "closed") {
    errorResponse(res, 409, "CONFLICT", "Only closed fiscal years can be reopened");
    return;
  }

  const now = new Date();

  const result = await db.transaction(async (tx) => {
    let reversedOpeningEntryId: string | null = null;

    if (fiscalYear.openingBalanceEntryId) {
      const [opening] = await tx
        .select()
        .from(financeJournalEntriesTable)
        .where(eq(financeJournalEntriesTable.id, fiscalYear.openingBalanceEntryId))
        .limit(1);

      if (opening && opening.status === "posted") {
        const lines = await tx
          .select()
          .from(financeJournalLinesTable)
          .where(eq(financeJournalLinesTable.journalEntryId, opening.id));

        // Mandatory reversal: create a new entry with swapped debit/credit lines
        // and link it back via reversalOfId/reversalId.
        const [reversal] = await tx
          .insert(financeJournalEntriesTable)
          .values({
            tenantId,
            entryNumber: `REV-${opening.entryNumber}-${Date.now()}`,
            status: "posted",
            description: `Reversal of ${opening.entryNumber} on reopen of fiscal year ${fiscalYear.year}`,
            referenceType: "reversal",
            referenceId: opening.id,
            periodYear: opening.periodYear,
            periodMonth: opening.periodMonth,
            postedById: userId,
            postedAt: now,
            branchId: opening.branchId,
            companyId: opening.companyId,
            reversalOfId: opening.id,
            approvalLevel: opening.requiredApprovalLevel,
          })
          .returning();

        await tx.insert(financeJournalLinesTable).values(
          lines.map((l) => ({
            journalEntryId: reversal.id,
            tenantId,
            accountId: l.accountId,
            debit: l.credit,
            credit: l.debit,
            description: l.description,
            analyticAccountId: l.analyticAccountId,
          }))
        );

        await tx
          .update(financeJournalEntriesTable)
          .set({ status: "reversed", reversalId: reversal.id, reversedAt: now, reversedById: userId })
          .where(eq(financeJournalEntriesTable.id, opening.id));

        reversedOpeningEntryId = opening.id;
      }
    }

    const [updated] = await tx
      .update(financeFiscalYearsTable)
      .set({
        status: "open",
        reopenedById: userId,
        reopenedAt: now,
        // The next-year opening balance is being reversed; clear the link so a
        // subsequent close can generate a fresh OPEN-<year+1> entry.
        openingBalanceEntryId: reversedOpeningEntryId ? null : fiscalYear.openingBalanceEntryId,
      })
      .where(eq(financeFiscalYearsTable.id, fiscalYear.id))
      .returning();

    return { fiscalYear: updated, reversedOpeningEntryId };
  });

  if (result.reversedOpeningEntryId) {
    void emitAuditEvent(tenantId, userId, "REVERSED", "journal_entry", result.reversedOpeningEntryId, "finance-service", "success", {
      fiscalYear: fiscalYear.year,
      reason: "fiscal_year_reopen",
    });
  }
  void emitAuditEvent(tenantId, userId, "REOPENED", "fiscal_year", fiscalYear.id, "finance-service", "success", {
    year: fiscalYear.year,
    reversedOpeningEntryId: result.reversedOpeningEntryId,
  });

  res.json(result.fiscalYear);
});
