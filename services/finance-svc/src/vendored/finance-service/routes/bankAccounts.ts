import { Router } from "express";
import { z } from "zod";
import { eq, and, inArray } from "drizzle-orm";
import { db } from "../db.js";
import {
  financeBankAccountsTable,
  financeJournalEntriesTable,
  financeJournalLinesTable,
  financeBankStatementLinesTable,
} from "../schema/index.js";
import { emitAuditEvent } from "@Opseron/shared/createService.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";
import {
  getReconciliationConfig,
  findJournalMatch,
  type JournalMatchCandidate,
} from "./bankStatements.js";

export const bankAccountsRouter = Router();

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

const createBankAccountSchema = z.object({
  accountName: z.string().min(1),  // API client sends accountName
  bankName: z.string().min(1),
  accountNumber: z.string().optional(),
  currency: z.string().default("USD"),
  currentBalance: z.string().regex(/^\d+(\.\d+)?$/).default("0"),
  glAccountId: z.string().uuid().optional(),
  isActive: z.boolean().default(true),
});

const reconcileSchema = z
  .object({
    // Explicit commit mode: statement-line IDs to mark reconciled
    matchIds: z.array(z.string().uuid()).optional(),
    // Declared residual difference (bank vs GL) — recorded on the audit
    difference: z.number().default(0),
    // Legacy auto-match mode: raw lines whose matches are now persisted
    statementLines: z.array(
      z.object({
        amount: z.number(),
        date: z.string(),
        reference: z.string().optional(),
      })
    ).optional(),
  })
  .refine(
    (data) =>
      (data.matchIds && data.matchIds.length > 0) ||
      (data.statementLines && data.statementLines.length > 0),
    { message: "Provide either matchIds or statementLines" }
  );

// PATCH /bank-accounts/:id
bankAccountsRouter.patch("/:id", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }

  const patchSchema = z.object({
    name: z.string().min(1).optional(),
    bankName: z.string().min(1).optional(),
    accountNumber: z.string().optional(),
    currency: z.string().optional(),
    currentBalance: z.string().regex(/^\d+(\.\d+)?$/).optional(),
    glAccountId: z.string().uuid().optional(),
    isActive: z.boolean().optional(),
  });

  const parsed = patchSchema.safeParse(req.body);
  if (!parsed.success) { errorResponse(res, 422, "ERROR_422", "Validation failed"); return; }

  const [existing] = await db
    .select()
    .from(financeBankAccountsTable)
    .where(and(eq(financeBankAccountsTable.id, req.params.id as string), eq(financeBankAccountsTable.tenantId, tenantId)))
    .limit(1);

  if (!existing) { errorResponse(res, 404, "NOT_FOUND", "Bank account not found"); return; }

  const [updated] = await db
    .update(financeBankAccountsTable)
    .set({ ...parsed.data, updatedAt: new Date() })
    .where(and(eq(financeBankAccountsTable.id, req.params.id as string), eq(financeBankAccountsTable.tenantId, tenantId)))
    .returning();

  res.json(updated);
});

// DELETE /bank-accounts/:id — soft delete (deactivate)
bankAccountsRouter.delete("/:id", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }

  const [existing] = await db
    .select()
    .from(financeBankAccountsTable)
    .where(and(eq(financeBankAccountsTable.id, req.params.id as string), eq(financeBankAccountsTable.tenantId, tenantId)))
    .limit(1);

  if (!existing) { errorResponse(res, 404, "NOT_FOUND", "Bank account not found"); return; }

  const [updated] = await db
    .update(financeBankAccountsTable)
    .set({ isActive: false, updatedAt: new Date() })
    .where(and(eq(financeBankAccountsTable.id, req.params.id as string), eq(financeBankAccountsTable.tenantId, tenantId)))
    .returning();

  res.json(updated);
});

// GET /bank-accounts
bankAccountsRouter.get("/", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
    return;
  }

  const accounts = await db
    .select()
    .from(financeBankAccountsTable)
    .where(eq(financeBankAccountsTable.tenantId, tenantId));

  res.json(accounts.map(a => ({ ...a, accountName: a.name })));
});

// POST /bank-accounts
bankAccountsRouter.post("/", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
    return;
  }

  const parsed = createBankAccountSchema.safeParse(req.body);
  if (!parsed.success) {
    errorResponse(res, 422, "ERROR_422", "Validation failed");
    return;
  }

  const { accountName, bankName, accountNumber, currency, currentBalance, glAccountId, isActive } = parsed.data;

  const [account] = await db
    .insert(financeBankAccountsTable)
    .values({
      tenantId,
      name: accountName,   // map accountName → name (DB column)
      bankName,
      accountNumber,
      currency,
      currentBalance,
      glAccountId,
      isActive,
    })
    .returning();

  // Return with accountName field to match API client shape
  res.status(201).json({ ...account, accountName: account.name });
});

// POST /bank-accounts/:id/reconcile — persists matched statement lines
bankAccountsRouter.post("/:id/reconcile", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
    return;
  }
  const userId = getUserId(req);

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

  const parsed = reconcileSchema.safeParse(req.body);
  if (!parsed.success) {
    errorResponse(res, 422, "ERROR_422", "Validation failed");
    return;
  }

  const { matchIds, difference, statementLines } = parsed.data;

  const { tolerance, windowDays } = await getReconciliationConfig(tenantId);

  // Fetch all posted journal lines with their entries for this tenant
  const journalLines: JournalMatchCandidate[] = await db
    .select({
      lineId: financeJournalLinesTable.id,
      journalEntryId: financeJournalLinesTable.journalEntryId,
      debit: financeJournalLinesTable.debit,
      credit: financeJournalLinesTable.credit,
      postedAt: financeJournalEntriesTable.postedAt,
      referenceId: financeJournalEntriesTable.referenceId,
      entryNumber: financeJournalEntriesTable.entryNumber,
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

  const MS_PER_DAY = 1000 * 60 * 60 * 24;
  const updatedLines: Array<typeof financeBankStatementLinesTable.$inferSelect> = [];
  const failedIds: string[] = [];

  await db.transaction(async (tx) => {
    if (matchIds && matchIds.length > 0) {
      // ── Explicit commit mode ────────────────────────────────────────────────
      const lines = await tx
        .select()
        .from(financeBankStatementLinesTable)
        .where(inArray(financeBankStatementLinesTable.id, matchIds));

      for (const line of lines) {
        if (line.bankAccountId !== id) {
          failedIds.push(line.id);
          continue;
        }

        // Prefer an already-linked journal entry (e.g. from import auto-match);
        // otherwise resolve a match now from posted journal lines.
        let journalEntryId = line.journalEntryId;
        if (!journalEntryId) {
          const match = findJournalMatch(
            journalLines,
            parseFloat(line.amount),
            new Date(line.transactionDate),
            undefined,
            tolerance,
            windowDays
          );
          if (!match) {
            failedIds.push(line.id);
            continue;
          }
          journalEntryId = match.journalEntryId;
        }

        const [updated] = await tx
          .update(financeBankStatementLinesTable)
          .set({ isReconciled: true, journalEntryId })
          .where(
            and(
              eq(financeBankStatementLinesTable.id, line.id),
              eq(financeBankStatementLinesTable.tenantId, tenantId)
            )
          )
          .returning();
        if (updated) updatedLines.push(updated);
      }
    } else if (statementLines) {
      // ── Legacy auto-match mode (now persisted) ─────────────────────────────
      const existingLines = await tx
        .select()
        .from(financeBankStatementLinesTable)
        .where(
          and(
            eq(financeBankStatementLinesTable.bankAccountId, id),
            eq(financeBankStatementLinesTable.tenantId, tenantId),
            eq(financeBankStatementLinesTable.isReconciled, false)
          )
        );

      for (const line of statementLines) {
        const lineDate = new Date(line.date);
        const match = findJournalMatch(journalLines, line.amount, lineDate, line.reference, tolerance, windowDays);
        if (!match) continue;

        // Locate the persisted statement line matching amount + date (+ reference)
        const dbLine = existingLines.find((l) => {
          const lDate = new Date(l.transactionDate);
          const sameAmount = Math.abs(parseFloat(l.amount) - line.amount) < tolerance;
          const sameDate = Math.abs(lDate.getTime() - lineDate.getTime()) < windowDays * MS_PER_DAY;
          const sameRef = !line.reference || l.description === line.reference;
          return sameAmount && sameDate && sameRef;
        });
        if (!dbLine) continue;

        const [updated] = await tx
          .update(financeBankStatementLinesTable)
          .set({ isReconciled: true, journalEntryId: match.journalEntryId })
          .where(eq(financeBankStatementLinesTable.id, dbLine.id))
          .returning();
        if (updated) updatedLines.push(updated);
      }
    }
  });

  if (failedIds.length > 0) {
    errorResponse(res, 422, "UNMATCHABLE_LINES", "One or more statement lines could not be matched to a journal entry", { failedIds });
    return;
  }

  // Residual difference = sum of still-unreconciled statement lines
  const remainingLines = await db
    .select()
    .from(financeBankStatementLinesTable)
    .where(
      and(
        eq(financeBankStatementLinesTable.tenantId, tenantId),
        eq(financeBankStatementLinesTable.bankAccountId, id),
        eq(financeBankStatementLinesTable.isReconciled, false)
      )
    );
  const computedDifference = remainingLines.reduce((s, l) => s + parseFloat(l.amount), 0);
  const effectiveDifference =
    typeof difference === "number" && difference !== 0 ? difference : computedDifference;

  void emitAuditEvent(tenantId, userId, "RECONCILE", "bank_account", id, "finance-service", "success", {
    bankAccountId: id,
    bankAccountName: bankAccount.name,
    matchedLines: updatedLines.length,
    unreconciledLines: remainingLines.length,
    difference: parseFloat(effectiveDifference.toFixed(4)),
    tolerance,
    windowDays,
  });

  res.json({
    bankAccountId: id,
    totalLines: updatedLines.length + remainingLines.length,
    reconciled: updatedLines.length,
    unreconciled: remainingLines.length,
    difference: parseFloat(effectiveDifference.toFixed(4)),
    lines: updatedLines,
  });
});

// GET /bank-accounts/:id/reconciliation-suggestions
bankAccountsRouter.get("/:id/reconciliation-suggestions", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
    return;
  }
  const bankAccountId = req.params.id as string;
  const [bankAccount] = await db
    .select({ id: financeBankAccountsTable.id })
    .from(financeBankAccountsTable)
    .where(and(eq(financeBankAccountsTable.id, bankAccountId), eq(financeBankAccountsTable.tenantId, tenantId)));
  if (!bankAccount) {
    errorResponse(res, 404, "NOT_FOUND", "Bank account not found");
    return;
  }

  const statementLines = await db
    .select()
    .from(financeBankStatementLinesTable)
    .where(and(
      eq(financeBankStatementLinesTable.tenantId, tenantId),
      eq(financeBankStatementLinesTable.bankAccountId, bankAccountId),
      eq(financeBankStatementLinesTable.isReconciled, false),
    ));

  const journalLines = await db
    .select({
      journalLineId: financeJournalLinesTable.id,
      debit: financeJournalLinesTable.debit,
      credit: financeJournalLinesTable.credit,
      postedAt: financeJournalEntriesTable.postedAt,
    })
    .from(financeJournalLinesTable)
    .innerJoin(
      financeJournalEntriesTable,
      and(
        eq(financeJournalLinesTable.journalEntryId, financeJournalEntriesTable.id),
        eq(financeJournalEntriesTable.tenantId, tenantId),
        eq(financeJournalEntriesTable.status, "posted"),
      ),
    )
    .where(eq(financeJournalLinesTable.tenantId, tenantId));

  const suggestions: Array<{ statementLineId: string; journalLineId: string; confidence: "high" | "medium"; matchReason: string }> = [];
  const MS_PER_DAY = 1000 * 60 * 60 * 24;
  for (const statement of statementLines) {
    const stmtAmount = Number(statement.amount);
    const stmtDate = new Date(statement.transactionDate);
    for (const journal of journalLines) {
      const jrAmount = Math.max(Number(journal.debit), Number(journal.credit));
      if (Math.abs(stmtAmount) !== Math.abs(jrAmount)) continue;
      if (!journal.postedAt) continue;
      const daysDiff = Math.abs(new Date(journal.postedAt).getTime() - stmtDate.getTime()) / MS_PER_DAY;
      if (daysDiff <= 3) {
        suggestions.push({
          statementLineId: statement.id,
          journalLineId: journal.journalLineId,
          confidence: "high",
          matchReason: "Exact amount and within 3 days",
        });
      } else if (daysDiff <= 7) {
        suggestions.push({
          statementLineId: statement.id,
          journalLineId: journal.journalLineId,
          confidence: "medium",
          matchReason: "Exact amount and within 7 days",
        });
      }
    }
  }

  res.json(suggestions);
});
