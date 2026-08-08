import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { eq, and, sql } from "drizzle-orm";
import { db } from "../db.js";
import { emitAuditEvent } from "@Opseron/shared/createService.js";
import {
  financeBankAccountsTable,
  financeFiscalPeriodsTable,
  financeJournalEntriesTable,
  financeJournalLinesTable,
  financeAccountsTable,
} from "../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";

export const cashManagementRouter = Router();

function getTenantId(req: Request): string | null {
  const h = req.headers["x-tenant-id"];
  return !h || Array.isArray(h) ? null : h;
}

function getUserId(req: Request): string {
  const h = req.headers["x-user-id"];
  return !h || Array.isArray(h) ? "system" : h;
}

type SelectClient = Pick<typeof db, "select">;

/** Returns true if a closed fiscal period covers the given date. */
async function checkPeriodLock(tx: SelectClient, tenantId: string, date: Date): Promise<boolean> {
  const [period] = await tx
    .select({ id: financeFiscalPeriodsTable.id })
    .from(financeFiscalPeriodsTable)
    .where(and(
      eq(financeFiscalPeriodsTable.tenantId, tenantId),
      eq(financeFiscalPeriodsTable.isClosed, true),
      sql`${financeFiscalPeriodsTable.startDate} <= ${date}`,
      sql`${financeFiscalPeriodsTable.endDate} >= ${date}`,
    ))
    .limit(1);
  return !!period;
}

const transferSchema = z.object({
  fromAccountId: z.string().uuid(),
  toAccountId: z.string().uuid(),
  amount: z.string().regex(/^\d+(\.\d+)?$/, "Must be a numeric string"),
  currency: z.string().default("USD"),
  reference: z.string().optional(),
  description: z.string().optional(),
});

// POST /bank-accounts/transfer
cashManagementRouter.post("/transfer", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }

  const parsed = transferSchema.safeParse(req.body);
  if (!parsed.success) { errorResponse(res, 422, "ERROR_422", "Validation failed"); return; }

  const { fromAccountId, toAccountId, amount, currency, reference, description } = parsed.data;
  const amountFloat = parseFloat(amount);
  if (fromAccountId === toAccountId) {
    errorResponse(res, 422, "ERROR_422", "From and to accounts must differ");
    return;
  }

  const [fromAccount, toAccount] = await Promise.all([
    db.select().from(financeBankAccountsTable).where(and(eq(financeBankAccountsTable.id, fromAccountId), eq(financeBankAccountsTable.tenantId, tenantId))).limit(1),
    db.select().from(financeBankAccountsTable).where(and(eq(financeBankAccountsTable.id, toAccountId), eq(financeBankAccountsTable.tenantId, tenantId))).limit(1),
  ]);
  if (!fromAccount[0] || !toAccount[0]) { errorResponse(res, 404, "NOT_FOUND", "Bank account not found"); return; }
  if (parseFloat(fromAccount[0].currentBalance) < amountFloat) {
    errorResponse(res, 409, "INSUFFICIENT_FUNDS", "Source account balance is insufficient");
    return;
  }

  const now = new Date();
  if (await checkPeriodLock(db, tenantId, now)) {
    errorResponse(res, 422, "ERROR_422", "PERIOD_LOCKED");
    return;
  }

  const userId = getUserId(req);

  const result = await db.transaction(async (tx) => {
    await tx.update(financeBankAccountsTable)
      .set({ currentBalance: sql`${financeBankAccountsTable.currentBalance} - ${amountFloat}`, updatedAt: now })
      .where(eq(financeBankAccountsTable.id, fromAccountId));
    await tx.update(financeBankAccountsTable)
      .set({ currentBalance: sql`${financeBankAccountsTable.currentBalance} + ${amountFloat}`, updatedAt: now })
      .where(eq(financeBankAccountsTable.id, toAccountId));

    let journalEntry = null;
    if (fromAccount[0].glAccountId && toAccount[0].glAccountId) {
      const [entry] = await tx
        .insert(financeJournalEntriesTable)
        .values({
          tenantId,
          entryNumber: `XFER-${Date.now()}`,
          status: "posted",
          description: description ?? `Bank transfer from ${fromAccount[0].name} to ${toAccount[0].name}${reference ? ` (${reference})` : ""}`,
          referenceType: "bank_transfer",
          referenceId: toAccountId,
          periodYear: now.getFullYear(),
          periodMonth: now.getMonth() + 1,
          postedById: userId,
          postedAt: now,
        })
        .returning();

      await tx.insert(financeJournalLinesTable).values([
        {
          journalEntryId: entry.id,
          tenantId,
          accountId: toAccount[0].glAccountId!,
          debit: amount,
          credit: "0",
          description: `Transfer from ${fromAccount[0].name}`,
        },
        {
          journalEntryId: entry.id,
          tenantId,
          accountId: fromAccount[0].glAccountId!,
          debit: "0",
          credit: amount,
          description: `Transfer to ${toAccount[0].name}`,
        },
      ]);

      await tx.update(financeAccountsTable)
        .set({ runningBalance: sql`${financeAccountsTable.runningBalance} + ${amountFloat}` })
        .where(and(eq(financeAccountsTable.id, toAccount[0].glAccountId!), eq(financeAccountsTable.tenantId, tenantId)));
      await tx.update(financeAccountsTable)
        .set({ runningBalance: sql`${financeAccountsTable.runningBalance} - ${amountFloat}` })
        .where(and(eq(financeAccountsTable.id, fromAccount[0].glAccountId!), eq(financeAccountsTable.tenantId, tenantId)));

      journalEntry = entry;
    }

    return { fromAccountId, toAccountId, amount, currency, reference, journalEntryId: journalEntry?.id ?? null, journalEntry };
  });

  void emitAuditEvent(tenantId, userId, "CREATE", "bank_transfer", toAccountId, "finance-service", "success", { amount, fromAccountId, toAccountId, reference });
  res.status(201).json(result);
});

const cashMovementSchema = z.object({
  bankAccountId: z.string().uuid(),
  amount: z.string().regex(/^\d+(\.\d+)?$/, "Must be a numeric string"),
  direction: z.enum(["in", "out"]),
  method: z.enum(["cash", "check", "card", "bank_transfer"]).default("cash"),
  description: z.string().optional(),
  glAccountId: z.string().uuid().optional(),
});

// POST /bank-accounts/cash-movement
cashManagementRouter.post("/cash-movement", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }

  const parsed = cashMovementSchema.safeParse(req.body);
  if (!parsed.success) { errorResponse(res, 422, "ERROR_422", "Validation failed"); return; }

  const { bankAccountId, amount, direction, method, description, glAccountId } = parsed.data;
  const amountFloat = parseFloat(amount);

  const [account] = await db
    .select()
    .from(financeBankAccountsTable)
    .where(and(eq(financeBankAccountsTable.id, bankAccountId), eq(financeBankAccountsTable.tenantId, tenantId)))
    .limit(1);
  if (!account) { errorResponse(res, 404, "NOT_FOUND", "Bank account not found"); return; }

  const now = new Date();
  if (await checkPeriodLock(db, tenantId, now)) {
    errorResponse(res, 422, "ERROR_422", "PERIOD_LOCKED");
    return;
  }

  const userId = getUserId(req);
  const signedAmount = direction === "in" ? amountFloat : -amountFloat;

  const result = await db.transaction(async (tx) => {
    await tx.update(financeBankAccountsTable)
      .set({
        currentBalance: sql`${financeBankAccountsTable.currentBalance} + ${signedAmount}`,
        updatedAt: now,
      })
      .where(eq(financeBankAccountsTable.id, bankAccountId));

    let journalEntry = null;
    if (glAccountId && account.glAccountId) {
      const [entry] = await tx
        .insert(financeJournalEntriesTable)
        .values({
          tenantId,
          entryNumber: `CASH-${Date.now()}`,
          status: "posted",
          description: description ?? `Cash movement ${direction} on ${account.name} (${method})`,
          referenceType: "cash_movement",
          referenceId: bankAccountId,
          periodYear: now.getFullYear(),
          periodMonth: now.getMonth() + 1,
          postedById: userId,
          postedAt: now,
        })
        .returning();

      // in: DR bank / CR glAccount | out: DR glAccount / CR bank
      const bankLine = direction === "in"
        ? { debit: amount, credit: "0" }
        : { debit: "0", credit: amount };
      const glLine = direction === "in"
        ? { debit: "0", credit: amount }
        : { debit: amount, credit: "0" };

      await tx.insert(financeJournalLinesTable).values([
        {
          journalEntryId: entry.id,
          tenantId,
          accountId: account.glAccountId!,
          ...bankLine,
          description: `Bank ${direction}`,
        },
        {
          journalEntryId: entry.id,
          tenantId,
          accountId: glAccountId,
          ...glLine,
          description: description ?? `Cash movement ${direction}`,
        },
      ]);

      await tx.update(financeAccountsTable)
        .set({ runningBalance: sql`${financeAccountsTable.runningBalance} + ${parseFloat(bankLine.debit) - parseFloat(bankLine.credit)}` })
        .where(and(eq(financeAccountsTable.id, account.glAccountId!), eq(financeAccountsTable.tenantId, tenantId)));
      await tx.update(financeAccountsTable)
        .set({ runningBalance: sql`${financeAccountsTable.runningBalance} + ${parseFloat(glLine.debit) - parseFloat(glLine.credit)}` })
        .where(and(eq(financeAccountsTable.id, glAccountId), eq(financeAccountsTable.tenantId, tenantId)));

      journalEntry = entry;
    }

    return { bankAccountId, amount, direction, method, journalEntryId: journalEntry?.id ?? null, journalEntry };
  });

  void emitAuditEvent(tenantId, userId, "CREATE", "cash_movement", bankAccountId, "finance-service", "success", { amount, direction, method });
  res.status(201).json(result);
});
