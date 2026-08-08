import express, { Router } from "express";
import { z } from "zod";
import { eq, and } from "drizzle-orm";
import { db } from "../db.js";
import {
  financeBankStatementLinesTable,
  financeBankAccountsTable,
  financeJournalLinesTable,
  financeJournalEntriesTable,
  financeCompanyConfigsTable,
} from "../schema/index.js";
import { emitAuditEvent } from "@Opseron/shared/createService.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";

export const bankStatementsRouter = Router();
export const bankStatementLinesRouter = Router();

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

// ─── Reconciliation configuration ─────────────────────────────────────────────
// reconciliationMatchTolerance / reconciliationMatchWindowDays come from the
// tenant's finance_company_configs (migration 022), falling back to 0.01 / 5.

export interface ReconciliationConfig {
  tolerance: number;
  windowDays: number;
}

export async function getReconciliationConfig(tenantId: string): Promise<ReconciliationConfig> {
  const [cfg] = await db
    .select({
      tolerance: financeCompanyConfigsTable.reconciliationMatchTolerance,
      windowDays: financeCompanyConfigsTable.reconciliationMatchWindowDays,
    })
    .from(financeCompanyConfigsTable)
    .where(eq(financeCompanyConfigsTable.tenantId, tenantId))
    .limit(1);

  return {
    tolerance:
      cfg?.tolerance !== undefined && cfg?.tolerance !== null
        ? parseFloat(cfg.tolerance)
        : 0.01,
    windowDays: cfg?.windowDays ?? 5,
  };
}

// ─── Journal match candidate ──────────────────────────────────────────────────

export interface JournalMatchCandidate {
  lineId: string;
  journalEntryId: string;
  debit: string;
  credit: string;
  postedAt: Date | null;
  referenceId: string | null;
  entryNumber: string;
}

/**
 * Find a posted journal line that matches an amount within `tolerance`, a date
 * within `windowDays`, and (optionally) a reference. Returns the closest date
 * match, or null when nothing qualifies.
 */
export function findJournalMatch(
  candidates: JournalMatchCandidate[],
  amount: number,
  date: Date,
  reference: string | undefined,
  tolerance: number,
  windowDays: number
): { lineId: string; journalEntryId: string } | null {
  const MS_PER_DAY = 1000 * 60 * 60 * 24;
  const absAmount = Math.abs(amount);
  const targetTime = date.getTime();

  const matches = candidates.filter((jl) => {
    const debit = parseFloat(jl.debit ?? "0");
    const credit = parseFloat(jl.credit ?? "0");
    const amountMatch =
      Math.abs(debit - absAmount) < tolerance || Math.abs(credit - absAmount) < tolerance;
    if (!amountMatch) return false;

    if (!jl.postedAt) return false;
    const daysDiff = Math.abs(new Date(jl.postedAt).getTime() - targetTime) / MS_PER_DAY;
    if (daysDiff > windowDays) return false;

    if (reference) {
      const refMatch = jl.referenceId === reference || jl.entryNumber === reference;
      if (!refMatch) return false;
    }
    return true;
  });

  if (matches.length === 0) return null;
  matches.sort(
    (a, b) =>
      Math.abs(new Date(a.postedAt!).getTime() - targetTime) -
      Math.abs(new Date(b.postedAt!).getTime() - targetTime)
  );
  return { lineId: matches[0]!.lineId, journalEntryId: matches[0]!.journalEntryId };
}

// ─── CSV Parser ───────────────────────────────────────────────────────────────

interface ParsedStatementLine {
  date: string;
  description: string;
  amount: number;
  reference?: string;
}

function parseDate(raw: string): Date | null {
  const s = raw.trim();
  // ISO: YYYY-MM-DD or YYYY-MM-DDTHH:mm:ssZ
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
    const d = new Date(s);
    return isNaN(d.getTime()) ? null : d;
  }
  // MM/DD/YYYY
  const mdy = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (mdy) {
    const d = new Date(`${mdy[3]}-${mdy[1].padStart(2, "0")}-${mdy[2].padStart(2, "0")}`);
    return isNaN(d.getTime()) ? null : d;
  }
  // DD/MM/YYYY
  const dmy = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (dmy) {
    const d = new Date(`${dmy[3]}-${dmy[2].padStart(2, "0")}-${dmy[1].padStart(2, "0")}`);
    return isNaN(d.getTime()) ? null : d;
  }
  return null;
}

export function parseCsv(text: string): ParsedStatementLine[] {
  const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length === 0) return [];

  // Detect delimiter
  const firstLine = lines[0];
  const delimiter = firstLine.includes(";") ? ";" : ",";

  // Skip header row
  const dataLines = lines.slice(1);

  const results: ParsedStatementLine[] = [];
  for (const line of dataLines) {
    const cols = line.split(delimiter).map((c) => c.trim().replace(/^"|"$/g, ""));
    // Expected columns: date, description, amount, reference (optional)
    if (cols.length < 3) continue;
    const [rawDate, description, rawAmount, reference] = cols;
    const parsedDate = parseDate(rawDate);
    if (!parsedDate) continue;
    const amount = parseFloat(rawAmount);
    if (isNaN(amount)) continue;
    results.push({
      date: parsedDate.toISOString(),
      description: description ?? "",
      amount,
      reference: reference && reference.length > 0 ? reference : undefined,
    });
  }
  return results;
}

// ─── Auto-matching algorithm ──────────────────────────────────────────────────

async function autoMatch(
  tenantId: string,
  userId: string,
  lineId: string,
  transactionDate: Date,
  amount: number,
  description: string
): Promise<void> {
  const MS_PER_DAY = 1000 * 60 * 60 * 24;
  const absAmount = Math.abs(amount);

  const { tolerance, windowDays } = await getReconciliationConfig(tenantId);

  // Date window: ±windowDays days
  const dateFrom = new Date(transactionDate.getTime() - windowDays * MS_PER_DAY);
  const dateTo = new Date(transactionDate.getTime() + windowDays * MS_PER_DAY);

  const candidates = await db
    .select({
      lineId: financeJournalLinesTable.id,
      journalEntryId: financeJournalLinesTable.journalEntryId,
      debit: financeJournalLinesTable.debit,
      credit: financeJournalLinesTable.credit,
      postedAt: financeJournalEntriesTable.postedAt,
      entryNumber: financeJournalEntriesTable.entryNumber,
      referenceId: financeJournalEntriesTable.referenceId,
    })
    .from(financeJournalLinesTable)
    .innerJoin(
      financeJournalEntriesTable,
      and(
        eq(financeJournalLinesTable.journalEntryId, financeJournalEntriesTable.id),
        eq(financeJournalEntriesTable.status, "posted"),
        eq(financeJournalEntriesTable.tenantId, tenantId)
      )
    )
    .where(eq(financeJournalLinesTable.tenantId, tenantId));

  // Filter in JS for amount + date proximity
  const matched = candidates.filter((jl) => {
    const debit = parseFloat(jl.debit ?? "0");
    const credit = parseFloat(jl.credit ?? "0");
    const amountMatch =
      Math.abs(debit - absAmount) < tolerance || Math.abs(credit - absAmount) < tolerance;
    if (!amountMatch) return false;

    if (!jl.postedAt) return false;
    const postedAt = new Date(jl.postedAt).getTime();
    return postedAt >= dateFrom.getTime() && postedAt <= dateTo.getTime();
  });

  if (matched.length === 0) return;

  // Prefer description match if available
  let chosen = matched[0]!;
  if (description && matched.length > 1) {
    const descMatch = matched.find((jl) => jl.entryNumber === description);
    if (descMatch) chosen = descMatch;
  }

  // Only auto-match if exactly one candidate
  if (matched.length === 1) {
    await db
      .update(financeBankStatementLinesTable)
      .set({
        isReconciled: true,
        journalEntryId: chosen.journalEntryId,
      })
      .where(eq(financeBankStatementLinesTable.id, lineId));

    void emitAuditEvent(tenantId, userId, "MATCH", "bank_statement_line", lineId, "finance-service", "success", {
      journalEntryId: chosen.journalEntryId,
      method: "auto",
      tolerance,
      windowDays,
    });
  }
}

// ─── POST /bank-accounts/:id/statements ──────────────────────────────────────

const statementLineSchema = z.object({
  date: z.string(),
  description: z.string(),
  amount: z.number(),
  reference: z.string().optional(),
});

const importBodySchema = z.object({
  lines: z.array(statementLineSchema),
});

bankStatementsRouter.post(
  "/:id/statements",
  express.text({ type: "text/csv" }),
  async (req, res) => {
    const tenantId = getTenantId(req);
    if (!tenantId) {
      errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
      return;
    }

    const { id } = req.params;
    const userId = getUserId(req);

    // Verify bank account exists and belongs to tenant
    const [bankAccount] = await db
      .select()
      .from(financeBankAccountsTable)
      .where(
        and(
          eq(financeBankAccountsTable.id, id),
          eq(financeBankAccountsTable.tenantId, tenantId)
        )
      )
      .limit(1);

    if (!bankAccount) {
      errorResponse(res, 404, "NOT_FOUND", "Bank account not found");
      return;
    }

    // Parse input: CSV text or JSON body
    let parsedLines: ParsedStatementLine[];
    const contentType = req.headers["content-type"] ?? "";

    if (contentType.includes("text/csv") && typeof req.body === "string") {
      parsedLines = parseCsv(req.body);
    } else {
      const bodyParsed = importBodySchema.safeParse(req.body);
      if (!bodyParsed.success) {
        errorResponse(res, 422, "ERROR_422", "Validation failed");
        return;
      }
      parsedLines = bodyParsed.data.lines;
    }

    if (parsedLines.length === 0) {
      errorResponse(res, 422, "ERROR_422", "No valid statement lines found");
      return;
    }

    // Insert all lines
    const inserted: Array<{
      id: string;
      transactionDate: Date;
      amount: string;
      description: string;
    }> = await db
      .insert(financeBankStatementLinesTable)
      .values(
        parsedLines.map((l) => ({
          tenantId,
          bankAccountId: id,
          transactionDate: new Date(l.date),
          description: l.description,
          amount: l.amount.toFixed(4),
          currency: "USD",
          isReconciled: false,
        }))
      )
      .returning();

    // Run auto-matching on each inserted line
    await Promise.all(
      inserted.map((line) =>
        autoMatch(
          tenantId,
          userId,
          line.id,
          new Date(line.transactionDate),
          parseFloat(line.amount),
          line.description
        )
      )
    );

    // Fetch updated lines to get final statuses
    const updatedLines = await db
      .select()
      .from(financeBankStatementLinesTable)
      .where(
        and(
          eq(financeBankStatementLinesTable.tenantId, tenantId),
          eq(financeBankStatementLinesTable.bankAccountId, id)
        )
      );

    // Count only the lines we just inserted
    const insertedIds = new Set(inserted.map((l) => l.id));
    const ourLines = updatedLines.filter((l) => insertedIds.has(l.id));
    const matchedCount = ourLines.filter((l) => l.isReconciled).length;
    const unmatchedCount = ourLines.filter((l) => !l.isReconciled).length;

    void emitAuditEvent(tenantId, userId, "IMPORT", "bank_statement", id, "finance-service", "success", {
      bankAccountId: id,
      imported: inserted.length,
      matched: matchedCount,
      unmatched: unmatchedCount,
    });

    res.status(201).json({
      imported: inserted.length,
      matched: matchedCount,
      unmatched: unmatchedCount,
      lines: ourLines,
    });
  }
);

// ─── GET /bank-accounts/:id/reconciliation-summary ───────────────────────────

bankStatementsRouter.get("/:id/reconciliation-summary", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
    return;
  }

  const { id } = req.params;

  const [bankAccount] = await db
    .select()
    .from(financeBankAccountsTable)
    .where(
      and(
        eq(financeBankAccountsTable.id, id),
        eq(financeBankAccountsTable.tenantId, tenantId)
      )
    )
    .limit(1);

  if (!bankAccount) {
    errorResponse(res, 404, "NOT_FOUND", "Bank account not found");
    return;
  }

  const lines = await db
    .select()
    .from(financeBankStatementLinesTable)
    .where(
      and(
        eq(financeBankStatementLinesTable.tenantId, tenantId),
        eq(financeBankStatementLinesTable.bankAccountId, id)
      )
    );

  const totalLines = lines.length;
  const matched = lines.filter((l) => l.isReconciled).length;
  const unmatched = lines.filter((l) => !l.isReconciled).length;

  const reconciledBalance = lines
    .filter((l) => l.isReconciled)
    .reduce((sum, l) => sum + parseFloat(l.amount), 0);

  res.json({
    bankAccountId: id,
    bankAccountName: bankAccount.name,
    currency: bankAccount.currency,
    currentBalance: parseFloat(bankAccount.currentBalance),
    totalLines,
    matched,
    unmatched,
    reconciledBalance: parseFloat(reconciledBalance.toFixed(4)),
  });
});

// ─── GET /bank-accounts/:id/statement-lines ───────────────────────────────────

bankStatementsRouter.get("/:id/statement-lines", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
    return;
  }

  const { id } = req.params;

  const [bankAccount] = await db
    .select()
    .from(financeBankAccountsTable)
    .where(
      and(
        eq(financeBankAccountsTable.id, id),
        eq(financeBankAccountsTable.tenantId, tenantId)
      )
    )
    .limit(1);

  if (!bankAccount) {
    errorResponse(res, 404, "NOT_FOUND", "Bank account not found");
    return;
  }

  const lines = await db
    .select()
    .from(financeBankStatementLinesTable)
    .where(
      and(
        eq(financeBankStatementLinesTable.tenantId, tenantId),
        eq(financeBankStatementLinesTable.bankAccountId, id)
      )
    );

  res.json(lines);
});

// ─── Manual match ─────────────────────────────────────────────────────────────
// Registered on BOTH the consolidated `/bank-accounts` router (reachable) and
// the legacy `/bank-statement-lines` router.

const manualMatchSchema = z.object({
  journalLineId: z.string().uuid(),
});

async function manualMatchHandler(req: import("express").Request, res: import("express").Response): Promise<void> {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
    return;
  }
  const userId = getUserId(req);

  const id = req.params.id as string;

  const [statementLine] = await db
    .select()
    .from(financeBankStatementLinesTable)
    .where(
      and(
        eq(financeBankStatementLinesTable.id, id),
        eq(financeBankStatementLinesTable.tenantId, tenantId)
      )
    )
    .limit(1);

  if (!statementLine) {
    errorResponse(res, 404, "NOT_FOUND", "Statement line not found");
    return;
  }

  const parsed = manualMatchSchema.safeParse(req.body);
  if (!parsed.success) {
    errorResponse(res, 422, "ERROR_422", "Validation failed");
    return;
  }

  const { journalLineId } = parsed.data;

  // Validate journal line exists and belongs to same tenant
  const [journalLine] = await db
    .select()
    .from(financeJournalLinesTable)
    .where(
      and(
        eq(financeJournalLinesTable.id, journalLineId),
        eq(financeJournalLinesTable.tenantId, tenantId)
      )
    )
    .limit(1);

  if (!journalLine) {
    errorResponse(res, 404, "NOT_FOUND", "Journal line not found");
    return;
  }

  const [updated] = await db
    .update(financeBankStatementLinesTable)
    .set({
      isReconciled: true,
      journalEntryId: journalLine.journalEntryId,
    })
    .where(eq(financeBankStatementLinesTable.id, id))
    .returning();

  void emitAuditEvent(tenantId, userId, "MATCH", "bank_statement_line", id, "finance-service", "success", {
    journalEntryId: journalLine.journalEntryId,
    journalLineId,
    bankAccountId: statementLine.bankAccountId,
    method: "manual",
  });

  res.json(updated);
}

// POST /bank-accounts/statement-lines/:id/match — consolidated mount (reachable)
bankStatementsRouter.post("/statement-lines/:id/match", manualMatchHandler);

// POST /bank-statement-lines/:id/match — legacy mount
bankStatementLinesRouter.post("/:id/match", manualMatchHandler);
