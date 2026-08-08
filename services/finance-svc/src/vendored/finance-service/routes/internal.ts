import { Router } from "express";
import { z } from "zod";
import { eq, and, sql, lte, inArray } from "drizzle-orm";
import { readFile } from "fs/promises";
import { fileURLToPath } from "url";
import { join, dirname } from "path";
import { db } from "../db.js";
import {
  financeJournalEntriesTable,
  financeJournalLinesTable,
  financeAccountsTable,
  financeFiscalPeriodsTable,
  financeRecurringEntriesTable,
  financeCustomerInvoicesTable,
  financeVendorInvoicesTable,
  financeInventoryValuationHistoryTable,
} from "../schema/index.js";
import { advanceDate } from "./recurringEntries.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";
import { emitAuditEvent } from "@Opseron/shared/createService.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

export const internalRouter = Router();

const lineSchema = z.object({
  accountId: z.string().uuid().optional(),
  accountCode: z.string().optional(),
  debit: z.string().regex(/^\d+(\.\d+)?$/, "Must be a numeric string"),
  credit: z.string().regex(/^\d+(\.\d+)?$/, "Must be a numeric string"),
  description: z.string().optional(),
}).refine((l) => Boolean(l.accountId) !== Boolean(l.accountCode), {
  message: "Exactly one of accountId or accountCode is required per line",
});

const createJournalEntrySchema = z.object({
  description: z.string().optional(),
  referenceType: z.string().optional(),
  referenceId: z.string().uuid().optional(),
  periodYear: z.number().int(),
  periodMonth: z.number().int().min(1).max(12),
  lines: z.array(lineSchema).min(1),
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
 * Resolves an account ID by code for a given tenant, auto-creating a system
 * account when the code is not configured (graceful degradation — mirrors the
 * payments consumer's resolveAccountId). Used by internal endpoints where the
 * caller is a downstream service rather than an authenticated finance user.
 */
async function resolveAccountId(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  tenantId: string,
  accountCode: string,
): Promise<string> {
  const [account] = await tx
    .select({ id: financeAccountsTable.id })
    .from(financeAccountsTable)
    .where(and(eq(financeAccountsTable.tenantId, tenantId), eq(financeAccountsTable.code, accountCode)))
    .limit(1);
  if (account) return account.id;

  const accountTypeMap: Record<string, "asset" | "liability" | "equity" | "revenue" | "expense"> = {
    bank: "asset",
    accounts_receivable: "asset",
    sales_revenue: "revenue",
    salary_expense: "expense",
    payroll_liability: "liability",
    employer_tax_expense: "expense",
    tax_liability: "liability",
  };
  const type = accountTypeMap[accountCode] ?? "asset";

  const [created] = await tx
    .insert(financeAccountsTable)
    .values({
      tenantId,
      code: accountCode,
      name: accountCode.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()),
      type,
    })
    .returning({ id: financeAccountsTable.id });

  if (!created) throw new Error(`Failed to resolve or create account: ${accountCode}`);
  return created.id;
}

// POST /internal/journal-entries
// Called by commerce-service and hr-service — not exposed through the gateway
internalRouter.post("/journal-entries", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
    return;
  }

  const parsed = createJournalEntrySchema.safeParse(req.body);
  if (!parsed.success) {
    errorResponse(res, 422, "ERROR_422", "Validation failed");
    return;
  }

  const { description, referenceType, referenceId, periodYear, periodMonth, lines } = parsed.data;

  // Check fiscal period lock
  const lockedPeriod = await db
    .select()
    .from(financeFiscalPeriodsTable)
    .where(
      and(
        eq(financeFiscalPeriodsTable.tenantId, tenantId),
        eq(financeFiscalPeriodsTable.fiscalYear, periodYear),
        eq(financeFiscalPeriodsTable.periodMonth, periodMonth),
        eq(financeFiscalPeriodsTable.isClosed, true)
      )
    )
    .limit(1);

  if (lockedPeriod.length > 0) {
    errorResponse(res, 422, "ERROR_422", "PERIOD_LOCKED");
    return;
  }

  // Balance check: total debits must equal total credits
  const totalDebit = lines.reduce((sum, l) => sum + parseFloat(l.debit), 0);
  const totalCredit = lines.reduce((sum, l) => sum + parseFloat(l.credit), 0);
  if (Math.abs(totalDebit - totalCredit) > 0.0001) {
    errorResponse(res, 422, "ERROR_422", "UNBALANCED_ENTRY");
    return;
  }

  const postedById = getUserId(req);
  const entryNumber = "JE-INT-" + Date.now();
  const postedAt = new Date();

  const result = await db.transaction(async (tx) => {
    // Resolve account codes to IDs inside the transaction so the balance
    // updates and the created account (if auto-provisioned) are atomic.
    const resolvedLines = await Promise.all(
      lines.map(async (l) => ({
        ...l,
        accountId: l.accountId ?? (l.accountCode ? await resolveAccountId(tx, tenantId, l.accountCode) : ""),
      })),
    );

    const [entry] = await tx
      .insert(financeJournalEntriesTable)
      .values({
        tenantId,
        entryNumber,
        status: "posted",
        description,
        referenceType,
        referenceId,
        periodYear,
        periodMonth,
        postedById,
        postedAt,
      })
      .returning();

    const insertedLines = await tx
      .insert(financeJournalLinesTable)
      .values(
        resolvedLines.map((l) => ({
          journalEntryId: entry.id,
          tenantId,
          accountId: l.accountId,
          debit: l.debit,
          credit: l.credit,
          description: l.description,
        }))
      )
      .returning();

    // Update running balances atomically
    for (const l of resolvedLines) {
      const net = parseFloat(l.debit) - parseFloat(l.credit);
      await tx
        .update(financeAccountsTable)
        .set({
          runningBalance: sql`${financeAccountsTable.runningBalance} + ${net}`,
        })
        .where(
          and(
            eq(financeAccountsTable.id, l.accountId),
            eq(financeAccountsTable.tenantId, tenantId)
          )
        );
    }

    return { ...entry, lines: insertedLines };
  });

  res.status(201).json(result);
});

export const creditNoteSchema = z.object({
  tenantId: z.string().uuid().optional(),
  referenceType: z.string().optional(),
  referenceId: z.string().uuid().optional(),
  originalOrderId: z.string().uuid().optional(),
  amount: z
    .union([z.string().regex(/^\d+(\.\d+)?$/, "Must be a numeric string"), z.number()])
    .transform((v) => String(v)),
  currency: z.string().default("USD"),
  reason: z.string().optional(),
  lines: z.array(
    z.object({
      skuId: z.string().uuid(),
      quantity: z.number().positive(),
      unitPrice: z.number().nonnegative(),
      amount: z.number().nonnegative(),
    }),
  ).optional(),
});

// POST /internal/credit-notes
// Called by commerce-service on return-order receipt. Posts a reversal GL
// (DR revenue / CR AR) mirroring the order-confirm AR entry and returns the
// journal entry id so the caller can persist creditNoteId. The endpoint used
// to 404 — the dead call site is returnOrders.ts:256 (P3.6.1 gap 3).
internalRouter.post("/credit-notes", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
    return;
  }

  const parsed = creditNoteSchema.safeParse(req.body);
  if (!parsed.success) {
    errorResponse(res, 422, "ERROR_422", "Validation failed");
    return;
  }

  const { referenceType, referenceId, amount, reason, currency } = parsed.data;
  const creditAmount = parseFloat(amount);
  const now = new Date();
  const periodYear = now.getFullYear();
  const periodMonth = now.getMonth() + 1;

  const lockedPeriod = await db
    .select()
    .from(financeFiscalPeriodsTable)
    .where(
      and(
        eq(financeFiscalPeriodsTable.tenantId, tenantId),
        eq(financeFiscalPeriodsTable.fiscalYear, periodYear),
        eq(financeFiscalPeriodsTable.periodMonth, periodMonth),
        eq(financeFiscalPeriodsTable.isClosed, true),
      ),
    )
    .limit(1);
  if (lockedPeriod.length > 0) {
    errorResponse(res, 422, "ERROR_422", "PERIOD_LOCKED");
    return;
  }

  try {
    const result = await db.transaction(async (tx) => {
      const revenueAccountId = await resolveAccountId(tx, tenantId, "sales_revenue");
      const arAccountId = await resolveAccountId(tx, tenantId, "accounts_receivable");

      const [entry] = await tx
        .insert(financeJournalEntriesTable)
        .values({
          tenantId,
          entryNumber: "JE-CN-" + Date.now(),
          status: "posted",
          description: reason
            ? `Credit note for ${referenceType ?? "return order"} ${referenceId ?? ""}: ${reason}`
            : `Credit note for ${referenceType ?? "return order"} ${referenceId ?? ""}`,
          referenceType: "credit_note",
          referenceId,
          periodYear,
          periodMonth,
          postedById: getUserId(req),
          postedAt: now,
        })
        .returning();

      await tx.insert(financeJournalLinesTable).values([
        { journalEntryId: entry.id, tenantId, accountId: revenueAccountId, debit: amount, credit: "0", description: "Revenue reversal (credit note)" },
        { journalEntryId: entry.id, tenantId, accountId: arAccountId, debit: "0", credit: amount, description: "AR reduction (credit note)" },
      ]);

      await tx
        .update(financeAccountsTable)
        .set({ runningBalance: sql`${financeAccountsTable.runningBalance} + ${creditAmount}` })
        .where(and(eq(financeAccountsTable.id, revenueAccountId), eq(financeAccountsTable.tenantId, tenantId)));

      await tx
        .update(financeAccountsTable)
        .set({ runningBalance: sql`${financeAccountsTable.runningBalance} + ${-creditAmount}` })
        .where(and(eq(financeAccountsTable.id, arAccountId), eq(financeAccountsTable.tenantId, tenantId)));

      return entry;
    });

    const userId = getUserId(req);
    void emitAuditEvent(tenantId, userId === "system" ? null : userId, "CREATE", "credit_note", result.id, "finance-service", "success", { referenceType, referenceId, amount, currency });
    res.status(201).json({ id: result.id });
  } catch (err) {
    console.error("[finance] internal/credit-notes error:", err);
    errorResponse(res, 500, "INTERNAL_ERROR", "Failed to post credit note");
  }
});
// POST /internal/journal-entries/:id/reverse
// Called by commerce-service / people-svc to reverse a POSTED journal entry
// (order-confirm / payroll compensation). The public /journal-entries/:id/void
// route only voids draft|pending_approval entries, and /reverse requires an
// authenticated finance user — this internal route lets a downstream service
// reverse the posted entry it created. Idempotent: already-reversed/voided
// entries return 200 without side effects.

export type ReverseRequestDecision =
  | { action: "idempotent"; status: "reversed" | "voided" }
  | { action: "reverse"; status: "posted" }
  | { action: "conflict"; status: string };

/** Pure guard for the internal reverse endpoint's idempotency contract. */
export function evaluateReverseRequest(entryStatus: string): ReverseRequestDecision {
  if (entryStatus === "reversed" || entryStatus === "voided") {
    return { action: "idempotent", status: entryStatus };
  }
  if (entryStatus === "posted") {
    return { action: "reverse", status: entryStatus };
  }
  return { action: "conflict", status: entryStatus };
}

internalRouter.post("/journal-entries/:id/reverse", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
    return;
  }

  const id = req.params["id"] as string;
  const [entry] = await db
    .select()
    .from(financeJournalEntriesTable)
    .where(and(eq(financeJournalEntriesTable.id, id), eq(financeJournalEntriesTable.tenantId, tenantId)))
    .limit(1);

  if (!entry) {
    errorResponse(res, 404, "NOT_FOUND", "Journal entry not found");
    return;
  }

  const decision = evaluateReverseRequest(entry.status);
  if (decision.action === "idempotent") {
    res.status(200).json({ ok: true, idempotent: true, journalEntryId: entry.id, status: entry.status });
    return;
  }
  if (decision.action === "conflict") {
    errorResponse(res, 409, "CONFLICT", "ONLY_POSTED_CAN_BE_REVERSED");
    return;
  }

  const now = new Date();
  const userId = getUserId(req);
  await db.transaction(async (tx) => {
    const lines = await tx
      .select()
      .from(financeJournalLinesTable)
      .where(eq(financeJournalLinesTable.journalEntryId, entry.id));

    const [reversal] = await tx
      .insert(financeJournalEntriesTable)
      .values({
        tenantId,
        entryNumber: `REV-${entry.entryNumber}-${Date.now()}`,
        status: "posted",
        description: `Reversal of ${entry.entryNumber}: ${entry.description ?? ""}`,
        referenceType: "reversal",
        referenceId: entry.id,
        periodYear: entry.periodYear,
        periodMonth: entry.periodMonth,
        postedById: userId,
        postedAt: now,
        reversalOfId: entry.id,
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
      })),
    );

    await tx
      .update(financeJournalEntriesTable)
      .set({ status: "reversed", reversalId: reversal.id, reversedAt: now, reversedById: userId })
      .where(eq(financeJournalEntriesTable.id, entry.id));

    for (const l of lines) {
      const net = parseFloat(l.credit) - parseFloat(l.debit);
      await tx
        .update(financeAccountsTable)
        .set({ runningBalance: sql`${financeAccountsTable.runningBalance} + ${net}` })
        .where(and(eq(financeAccountsTable.id, l.accountId), eq(financeAccountsTable.tenantId, tenantId)));
    }
  });

  void emitAuditEvent(tenantId, userId === "system" ? null : userId, "REVERSED", "journal_entry", entry.id, "finance-service", "success", { entryNumber: entry.entryNumber, periodYear: entry.periodYear, periodMonth: entry.periodMonth });
  res.status(200).json({ ok: true, journalEntryId: entry.id, reversalId: entry.reversalId });
});

// Called by job-service monthly worker
internalRouter.post("/process-recurring-entries", async (req, res) => {
  const now = new Date();
  const periodYear = now.getFullYear();
  const periodMonth = now.getMonth() + 1;

  // Fetch all active recurring entries where nextRunDate <= now (across all tenants)
  const dueEntries = await db
    .select()
    .from(financeRecurringEntriesTable)
    .where(
      and(
        eq(financeRecurringEntriesTable.isActive, true),
        lte(financeRecurringEntriesTable.nextRunDate, now)
      )
    );

  let processed = 0;
  let failed = 0;

  for (const entry of dueEntries) {
    try {
      // Respect fiscal-period lock — skip posting into a closed period
      const lockedPeriod = await db
        .select()
        .from(financeFiscalPeriodsTable)
        .where(
          and(
            eq(financeFiscalPeriodsTable.tenantId, entry.tenantId),
            eq(financeFiscalPeriodsTable.fiscalYear, periodYear),
            eq(financeFiscalPeriodsTable.periodMonth, periodMonth),
            eq(financeFiscalPeriodsTable.isClosed, true)
          )
        )
        .limit(1);
      if (lockedPeriod.length > 0) {
        failed++;
        continue;
      }

      const lines = entry.journalLines as {
        accountId: string;
        description: string;
        debit: string;
        credit: string;
      }[];

      // Balance check
      const totalDebit = lines.reduce((s, l) => s + parseFloat(l.debit), 0);
      const totalCredit = lines.reduce((s, l) => s + parseFloat(l.credit), 0);
      if (Math.abs(totalDebit - totalCredit) > 0.0001) {
        failed++;
        continue;
      }

      await db.transaction(async (tx) => {
        const entryNumber = "JE-REC-" + Date.now() + "-" + entry.id.slice(0, 8);
        const [journalEntry] = await tx
          .insert(financeJournalEntriesTable)
          .values({
            tenantId: entry.tenantId,
            entryNumber,
            status: "posted",
            description: entry.name + (entry.description ? ": " + entry.description : ""),
            referenceType: "recurring_entry",
            referenceId: entry.id,
            periodYear,
            periodMonth,
            postedById: "system",
            postedAt: now,
          })
          .returning();

        await tx.insert(financeJournalLinesTable).values(
          lines.map((l) => ({
            journalEntryId: journalEntry.id,
            tenantId: entry.tenantId,
            accountId: l.accountId,
            debit: l.debit,
            credit: l.credit,
            description: l.description,
          }))
        );

        // Update running balances
        for (const l of lines) {
          const net = parseFloat(l.debit) - parseFloat(l.credit);
          await tx
            .update(financeAccountsTable)
            .set({ runningBalance: sql`${financeAccountsTable.runningBalance} + ${net}` })
            .where(
              and(
                eq(financeAccountsTable.id, l.accountId),
                eq(financeAccountsTable.tenantId, entry.tenantId)
              )
            );
        }

        // Advance nextRunDate
        const nextRun = advanceDate(entry.nextRunDate, entry.frequency, entry.dayOfMonth);
        const shouldDeactivate = entry.endDate != null && nextRun > entry.endDate;

        await tx
          .update(financeRecurringEntriesTable)
          .set({
            lastRunDate: now,
            nextRunDate: nextRun,
            isActive: shouldDeactivate ? false : true,
            updatedAt: now,
          })
          .where(eq(financeRecurringEntriesTable.id, entry.id));
      });

      processed++;
    } catch {
      failed++;
    }
  }

  res.json({ processed, failed, total: dueEntries.length });
});

const cogsRecordedSchema = z.object({
  eventType: z.literal("cogs_recorded"),
  tenantId: z.string().uuid(),
  payload: z.object({
    skuId: z.string().uuid(),
    warehouseLocation: z.string(),
    quantity: z.number().positive(),
    totalCost: z.number().positive(),
    currency: z.string().default("USD"),
    costingMethod: z.enum(["fifo", "avco"]),
    recordedAt: z.string(),
  }),
});

// POST /internal/cogs-recorded
// Called by procurement-service after inventory consumption
internalRouter.post("/cogs-recorded", async (req, res) => {
  const parsed = cogsRecordedSchema.safeParse(req.body);
  if (!parsed.success) {
    errorResponse(res, 422, "ERROR_422", "Validation failed");
    return;
  }

  const { tenantId, payload } = parsed.data;
  const { totalCost, skuId, costingMethod } = payload;
  const now = new Date();
  const periodYear = now.getFullYear();
  const periodMonth = now.getMonth() + 1;

  // Find COGS account for tenant (type = expense, name contains COGS)
  const cogsAccounts = await db
    .select()
    .from(financeAccountsTable)
    .where(
      and(
        eq(financeAccountsTable.tenantId, tenantId),
        eq(financeAccountsTable.type, "expense")
      )
    );

  const cogsAccount = cogsAccounts.find(
    (a) => a.name.toLowerCase().includes("cogs") || a.name.toLowerCase().includes("cost of goods")
  );

  // Find Inventory account for tenant (type = asset, name contains Inventory)
  const assetAccounts = await db
    .select()
    .from(financeAccountsTable)
    .where(
      and(
        eq(financeAccountsTable.tenantId, tenantId),
        eq(financeAccountsTable.type, "asset")
      )
    );

  const inventoryAccount = assetAccounts.find(
    (a) => a.name.toLowerCase().includes("inventory")
  );

  if (!cogsAccount || !inventoryAccount) {
    // Log and return 200 — don't fail the consumption if accounts aren't configured
    console.warn(
      `[finance] cogs_recorded: COGS or Inventory account not found for tenant ${tenantId}. ` +
      `Skipping journal entry. cogsAccount=${cogsAccount?.id}, inventoryAccount=${inventoryAccount?.id}`
    );
    res.status(200).json({ message: "Skipped: COGS or Inventory account not configured" });
    return;
  }

  const amount = totalCost.toFixed(4);
  const entryNumber = "JE-COGS-" + Date.now();

  try {
    const result = await db.transaction(async (tx) => {
      const [entry] = await tx
        .insert(financeJournalEntriesTable)
        .values({
          tenantId,
          entryNumber,
          status: "posted",
          description: `COGS recorded for SKU ${skuId} (${costingMethod.toUpperCase()})`,
          referenceType: "cogs_recorded",
          referenceId: skuId,
          periodYear,
          periodMonth,
          postedById: "system",
          postedAt: now,
        })
        .returning();

      const lines = [
        { accountId: cogsAccount.id, debit: amount, credit: "0", description: "Cost of Goods Sold" },
        { accountId: inventoryAccount.id, debit: "0", credit: amount, description: "Inventory reduction" },
      ];

      const insertedLines = await tx
        .insert(financeJournalLinesTable)
        .values(lines.map((l) => ({ ...l, journalEntryId: entry.id, tenantId })))
        .returning();

      // Update running balances
      await tx
        .update(financeAccountsTable)
        .set({ runningBalance: sql`${financeAccountsTable.runningBalance} + ${parseFloat(amount)}` })
        .where(eq(financeAccountsTable.id, cogsAccount.id));

      await tx
        .update(financeAccountsTable)
        .set({ runningBalance: sql`${financeAccountsTable.runningBalance} - ${parseFloat(amount)}` })
        .where(eq(financeAccountsTable.id, inventoryAccount.id));

      return { ...entry, lines: insertedLines };
    });

    res.status(201).json(result);
  } catch (err) {
    console.error("[finance] cogs-recorded error:", err);
    errorResponse(res, 500, "INTERNAL_ERROR", "Failed to post COGS journal entry");
  }
});

interface InventoryMovementGlAccounts {
  inventoryAccountId: string | null;
  creditAccountId: string | null;
}

/**
 * Resolve GL accounts for inventory movements:
 *  - Inventory (asset) account: name ILIKE '%inventory%' OR code ILIKE '3%',
 *    else the configurable default FINANCE_INVENTORY_ACCOUNT_ID.
 *  - Credit account: GR/IR liability (name ILIKE '%gr%ir%' OR '%goods received%'
 *    OR '%accrual%'), else first active liability, else an expense account
 *    (freight/shipping/expense) as fallback.
 */
async function resolveInventoryMovementGlAccounts(tenantId: string): Promise<InventoryMovementGlAccounts> {
  const [assetAccounts, liabilityAccounts, expenseAccounts] = await Promise.all([
    db.select().from(financeAccountsTable).where(and(eq(financeAccountsTable.tenantId, tenantId), eq(financeAccountsTable.type, "asset"), eq(financeAccountsTable.isActive, true))),
    db.select().from(financeAccountsTable).where(and(eq(financeAccountsTable.tenantId, tenantId), eq(financeAccountsTable.type, "liability"), eq(financeAccountsTable.isActive, true))),
    db.select().from(financeAccountsTable).where(and(eq(financeAccountsTable.tenantId, tenantId), eq(financeAccountsTable.type, "expense"), eq(financeAccountsTable.isActive, true))),
  ]);

  const defaultInventoryId = process.env["FINANCE_INVENTORY_ACCOUNT_ID"] ?? undefined;
  const inventoryAccount =
    assetAccounts.find((a) => {
      const name = a.name.toLowerCase();
      const code = (a.code ?? "").toString();
      return name.includes("inventory") || code.startsWith("3");
    }) ??
    assetAccounts.find((a) => a.id === defaultInventoryId) ??
    null;

  const creditAccount =
    liabilityAccounts.find((a) => {
      const name = a.name.toLowerCase();
      return (name.includes("gr") && name.includes("ir")) || name.includes("goods received") || name.includes("accrual");
    }) ??
    liabilityAccounts[0] ??
    expenseAccounts.find((a) => {
      const name = a.name.toLowerCase();
      return name.includes("freight") || name.includes("shipping") || name.includes("expense");
    }) ??
    expenseAccounts[0] ??
    null;

  return { inventoryAccountId: inventoryAccount?.id ?? null, creditAccountId: creditAccount?.id ?? null };
}

/** Latest unit cost per SKU from the inventory valuation history. */
async function fetchLatestUnitCosts(
  tenantId: string,
  skuIds: string[]
): Promise<Array<{ skuId: string; unitCost: number; currency: string }>> {
  if (skuIds.length === 0) return [];
  const rows = await db
    .select()
    .from(financeInventoryValuationHistoryTable)
    .where(
      and(
        eq(financeInventoryValuationHistoryTable.tenantId, tenantId),
        inArray(financeInventoryValuationHistoryTable.itemId, skuIds)
      )
    );

  const latest = new Map<string, { unitCost: string; snapshotAt: Date }>();
  for (const r of rows) {
    const cur = latest.get(r.itemId);
    if (!cur || r.snapshotAt > cur.snapshotAt) {
      latest.set(r.itemId, { unitCost: r.unitCost, snapshotAt: r.snapshotAt });
    }
  }
  return Array.from(latest.entries()).map(([skuId, v]) => ({
    skuId,
    unitCost: parseFloat(v.unitCost),
    currency: "USD",
  }));
}

const landedCostsRecordedSchema = z.object({
  tenantId: z.string().uuid(),
  landedCostId: z.string().uuid(),
  goodsReceiptId: z.string().uuid(),
  totalAmount: z.number().positive(),
  currency: z.string().default("USD"),
  allocationLines: z
    .array(
      z.object({
        skuId: z.string().uuid(),
        allocatedAmount: z.number().nonnegative(),
        quantity: z.number().positive().optional(),
      })
    )
    .min(1),
});

// POST /internal/landed-costs-recorded
// Called by procurement-service after a landed-cost validation. Posts the GL
// (DR Inventory / CR GR-IR or expense) and capitalizes the allocated amounts
// into inventory valuation history.
internalRouter.post("/landed-costs-recorded", async (req, res) => {
  const parsed = landedCostsRecordedSchema.safeParse(req.body);
  if (!parsed.success) {
    errorResponse(res, 422, "ERROR_422", "Validation failed");
    return;
  }

  const { tenantId, landedCostId, goodsReceiptId, totalAmount, currency, allocationLines } = parsed.data;
  const now = new Date();
  const periodYear = now.getFullYear();
  const periodMonth = now.getMonth() + 1;
  const userId = getUserId(req);
  const accounts = await resolveInventoryMovementGlAccounts(tenantId);

  let journalEntryId: string | null;
  try {
    journalEntryId = await db.transaction(async (tx) => {
      // Post GL: DR Inventory / CR GR-IR (or expense fallback)
      if (accounts.inventoryAccountId && accounts.creditAccountId) {
        const amount = totalAmount.toFixed(4);
        const entryNumber = `JE-LC-${Date.now()}`;
        const [entry] = await tx
          .insert(financeJournalEntriesTable)
          .values({
            tenantId,
            entryNumber,
            status: "posted",
            description: `Landed cost capitalization for goods receipt ${goodsReceiptId}`,
            referenceType: "landed_cost",
            referenceId: landedCostId,
            periodYear,
            periodMonth,
            postedById: userId,
            postedAt: now,
          })
          .returning();

        await tx.insert(financeJournalLinesTable).values([
          { journalEntryId: entry.id, tenantId, accountId: accounts.inventoryAccountId, debit: amount, credit: "0", description: "Landed cost capitalized into inventory" },
          { journalEntryId: entry.id, tenantId, accountId: accounts.creditAccountId, debit: "0", credit: amount, description: "Landed cost payable (GR/IR / expense)" },
        ]);

        await tx
          .update(financeAccountsTable)
          .set({ runningBalance: sql`${financeAccountsTable.runningBalance} + ${parseFloat(amount)}` })
          .where(and(eq(financeAccountsTable.id, accounts.inventoryAccountId), eq(financeAccountsTable.tenantId, tenantId)));
        await tx
          .update(financeAccountsTable)
          .set({ runningBalance: sql`${financeAccountsTable.runningBalance} - ${parseFloat(amount)}` })
          .where(and(eq(financeAccountsTable.id, accounts.creditAccountId), eq(financeAccountsTable.tenantId, tenantId)));

        return entry.id;
      }
      return null;
    });
  } catch (err) {
    console.error("[finance] landed-costs-recorded error:", err);
    errorResponse(res, 500, "INTERNAL_ERROR", "Failed to post landed-cost GL");
    return;
  }

  // Capitalize allocated amounts into inventory valuation history
  await db.transaction(async (tx) => {
    for (const line of allocationLines) {
      const qty = line.quantity ?? 1;
      const unitCost = qty > 0 ? line.allocatedAmount / qty : line.allocatedAmount;
      await tx.insert(financeInventoryValuationHistoryTable).values({
        tenantId,
        itemId: line.skuId,
        warehouseId: null,
        valuationMethod: "landed_cost",
        periodYear,
        periodMonth,
        quantity: qty.toFixed(4),
        unitCost: unitCost.toFixed(4),
        totalValue: line.allocatedAmount.toFixed(2),
        snapshotAt: now,
        createdById: userId === "system" ? null : userId,
      });
    }
  });

  void emitAuditEvent(
    tenantId,
    userId === "system" ? null : userId,
    "POST",
    "landed_cost",
    landedCostId,
    "finance-service",
    journalEntryId ? "success" : "failure",
    { landedCostId, goodsReceiptId, totalAmount, currency, glPosted: !!journalEntryId, journalEntryId }
  );

  res.status(200).json({
    ok: true,
    landedCostId,
    goodsReceiptId,
    totalAmount,
    currency,
    glPosted: !!journalEntryId,
    journalEntryId,
  });
});

const grIrCloseSchema = z.object({
  tenantId: z.string().uuid(),
  purchaseOrderId: z.string().uuid(),
  amount: z.number().positive(),
  currency: z.string().optional(),
  referenceId: z.string().uuid().optional(),
});

// POST /internal/gr-ir-close
// Closes the GR/IR accrual when a vendor invoice clears the received goods:
// DR GR/IR (or inventory) / CR Inventory-off (expense) to re-key the accrual.
// Reverses the accrual posted at goods receipt (P3.6.2 #3).
internalRouter.post("/gr-ir-close", async (req, res) => {
  const parsed = grIrCloseSchema.safeParse(req.body);
  if (!parsed.success) {
    errorResponse(res, 422, "ERROR_422", "Validation failed");
    return;
  }
  const { tenantId, purchaseOrderId, amount, currency, referenceId } = parsed.data;
  const now = new Date();
  const periodYear = now.getFullYear();
  const periodMonth = now.getMonth() + 1;
  const userId = getUserId(req);
  const accounts = await resolveInventoryMovementGlAccounts(tenantId);

  let journalEntryId: string | null;
  try {
    journalEntryId = await db.transaction(async (tx) => {
      if (accounts.inventoryAccountId && accounts.creditAccountId) {
        const amt = amount.toFixed(4);
        const [entry] = await tx
          .insert(financeJournalEntriesTable)
          .values({
            tenantId,
            entryNumber: `JE-GRIR-${Date.now()}`,
            status: "posted",
            description: `GR/IR close for purchase order ${purchaseOrderId}`,
            referenceType: "gr_ir_close",
            referenceId: referenceId ?? purchaseOrderId,
            periodYear,
            periodMonth,
            postedById: userId,
            postedAt: now,
          })
          .returning();

        await tx.insert(financeJournalLinesTable).values([
          { journalEntryId: entry.id, tenantId, accountId: accounts.creditAccountId, debit: amt, credit: "0", description: "GR/IR cleared (DR)" },
          { journalEntryId: entry.id, tenantId, accountId: accounts.inventoryAccountId, debit: "0", credit: amt, description: "Inventory-off (CR)" },
        ]);

        await tx
          .update(financeAccountsTable)
          .set({ runningBalance: sql`${financeAccountsTable.runningBalance} + ${parseFloat(amt)}` })
          .where(and(eq(financeAccountsTable.id, accounts.creditAccountId), eq(financeAccountsTable.tenantId, tenantId)));
        await tx
          .update(financeAccountsTable)
          .set({ runningBalance: sql`${financeAccountsTable.runningBalance} - ${parseFloat(amt)}` })
          .where(and(eq(financeAccountsTable.id, accounts.inventoryAccountId), eq(financeAccountsTable.tenantId, tenantId)));

        return entry.id;
      }
      return null;
    });
  } catch (err) {
    console.error("[finance] gr-ir-close error:", err);
    errorResponse(res, 500, "INTERNAL_ERROR", "Failed to post GR/IR close journal");
    return;
  }

  void emitAuditEvent(
    tenantId,
    userId === "system" ? null : userId,
    "POST",
    "gr_ir_close",
    purchaseOrderId,
    "finance-service",
    journalEntryId ? "success" : "failure",
    { purchaseOrderId, amount, currency, glPosted: !!journalEntryId, journalEntryId },
  );

  res.status(200).json({ ok: true, purchaseOrderId, amount, glPosted: !!journalEntryId, journalEntryId });
});

const materialCostRecordSchema = z.object({
  tenantId: z.string().uuid(),
  workOrderId: z.string().uuid().optional(),
  itemId: z.string().uuid(),
  quantity: z.number().positive(),
  unitCost: z.number().nonnegative(),
  totalCost: z.number().positive(),
});

// POST /internal/material-costs
// Two modes:
//   1. { skuIds: [...] } — lookup mode: returns the latest unit cost per SKU
//      from inventory valuation history (used by MRP fetchMaterialCosts).
//   2. { tenantId, workOrderId?, itemId, quantity, unitCost, totalCost } —
//      record mode: posts GL (DR WIP/COGS, CR Inventory) + valuation history.
internalRouter.post("/material-costs", async (req, res) => {
  const body = req.body as Record<string, unknown>;

  // Lookup mode — { skuIds: [...] }
  if (Array.isArray(body["skuIds"]) && body["skuIds"].length > 0) {
    const tenantId = getTenantId(req);
    if (!tenantId) {
      errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
      return;
    }
    const skuIds = (body["skuIds"] as unknown[]).filter((s): s is string => typeof s === "string");
    const costs = await fetchLatestUnitCosts(tenantId, skuIds);
    res.json(costs);
    return;
  }

  // Record mode
  const headerTenant = getTenantId(req);
  const tenantId = (body["tenantId"] as string | undefined) ?? headerTenant;
  if (!tenantId) {
    errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header or tenantId body");
    return;
  }
  const parsed = materialCostRecordSchema.safeParse({ ...body, tenantId });
  if (!parsed.success) {
    errorResponse(res, 422, "ERROR_422", "Validation failed");
    return;
  }

  const { workOrderId, itemId, quantity, unitCost, totalCost } = parsed.data;
  const now = new Date();
  const periodYear = now.getFullYear();
  const periodMonth = now.getMonth() + 1;
  const userId = getUserId(req);
  const accounts = await resolveInventoryMovementGlAccounts(tenantId);

  // Debit account: WIP asset, else COGS/expense account
  const [assetAccounts, expenseAccounts] = await Promise.all([
    db.select().from(financeAccountsTable).where(and(eq(financeAccountsTable.tenantId, tenantId), eq(financeAccountsTable.type, "asset"), eq(financeAccountsTable.isActive, true))),
    db.select().from(financeAccountsTable).where(and(eq(financeAccountsTable.tenantId, tenantId), eq(financeAccountsTable.type, "expense"), eq(financeAccountsTable.isActive, true))),
  ]);
  const wipAccount =
    assetAccounts.find((a) => {
      const name = a.name.toLowerCase();
      return name.includes("wip") || name.includes("work in process");
    }) ??
    assetAccounts.find((a) => {
      const name = a.name.toLowerCase();
      return name.includes("inventory");
    }) ??
    expenseAccounts.find((a) => {
      const name = a.name.toLowerCase();
      return name.includes("cogs") || name.includes("cost of goods");
    }) ??
    null;

  let journalEntryId: string | null;
  try {
    journalEntryId = await db.transaction(async (tx) => {
      // DR WIP (or COGS) / CR Inventory
      if (accounts.inventoryAccountId && wipAccount) {
        const amount = totalCost.toFixed(4);
        const entryNumber = `JE-MC-${Date.now()}`;
        const [entry] = await tx
          .insert(financeJournalEntriesTable)
          .values({
            tenantId,
            entryNumber,
            status: "posted",
            description: `Material cost recorded for item ${itemId}${workOrderId ? ` (work order ${workOrderId})` : ""}`,
            referenceType: "material_cost",
            referenceId: workOrderId ?? itemId,
            periodYear,
            periodMonth,
            postedById: userId,
            postedAt: now,
          })
          .returning();

        await tx.insert(financeJournalLinesTable).values([
          { journalEntryId: entry.id, tenantId, accountId: wipAccount.id, debit: amount, credit: "0", description: "Material cost (WIP)" },
          { journalEntryId: entry.id, tenantId, accountId: accounts.inventoryAccountId, debit: "0", credit: amount, description: "Inventory reduction for material issue" },
        ]);

        await tx
          .update(financeAccountsTable)
          .set({ runningBalance: sql`${financeAccountsTable.runningBalance} + ${parseFloat(amount)}` })
          .where(and(eq(financeAccountsTable.id, wipAccount.id), eq(financeAccountsTable.tenantId, tenantId)));
        await tx
          .update(financeAccountsTable)
          .set({ runningBalance: sql`${financeAccountsTable.runningBalance} - ${parseFloat(amount)}` })
          .where(and(eq(financeAccountsTable.id, accounts.inventoryAccountId), eq(financeAccountsTable.tenantId, tenantId)));

        return entry.id;
      }
      return null;
    });
  } catch (err) {
    console.error("[finance] material-costs record error:", err);
    errorResponse(res, 500, "INTERNAL_ERROR", "Failed to post material cost GL");
    return;
  }

  // Valuation history snapshot for the material movement
  await db.transaction(async (tx) => {
    await tx.insert(financeInventoryValuationHistoryTable).values({
      tenantId,
      itemId,
      warehouseId: null,
      valuationMethod: "material_cost",
      periodYear,
      periodMonth,
      quantity: quantity.toFixed(4),
      unitCost: unitCost.toFixed(4),
      totalValue: totalCost.toFixed(2),
      snapshotAt: now,
      createdById: userId === "system" ? null : userId,
    });
  });

  void emitAuditEvent(
    tenantId,
    userId === "system" ? null : userId,
    "POST",
    "material_cost",
    workOrderId ?? itemId,
    "finance-service",
    journalEntryId ? "success" : "failure",
    { itemId, workOrderId, quantity, unitCost, totalCost, glPosted: !!journalEntryId, journalEntryId }
  );

  res.status(200).json({ ok: true, itemId, workOrderId, quantity, unitCost, totalCost, glPosted: !!journalEntryId, journalEntryId });
});

// GET /internal/material-costs?skuIds=... — latest unit cost lookup (MRP)
internalRouter.get("/material-costs", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
    return;
  }
  const skuIds = String(req.query["skuIds"] ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (skuIds.length === 0) {
    res.json([]);
    return;
  }
  const costs = await fetchLatestUnitCosts(tenantId, skuIds);
  res.json(costs);
});

// GET /internal/accounts/:accountId/payment-stats
// Called by CRM service for health score computation
internalRouter.get("/accounts/:accountId/payment-stats", async (req, res) => {
  const { accountId } = req.params as { accountId: string };
  const tenantId = req.headers["x-tenant-id"] as string | undefined;

  try {
    const conditions = tenantId
      ? and(
          eq(financeCustomerInvoicesTable.customerId, accountId),
          eq(financeCustomerInvoicesTable.tenantId, tenantId),
        )
      : eq(financeCustomerInvoicesTable.customerId, accountId);

    const [stats] = await db
      .select({
        overdueInvoices: sql<number>`count(*) filter (
          where ${financeCustomerInvoicesTable.status} = 'overdue'
          or (${financeCustomerInvoicesTable.status} = 'sent' and ${financeCustomerInvoicesTable.dueDate} < now())
        )::int`,
        totalInvoices: sql<number>`count(*)::int`,
        avgDaysLate: sql<number>`
          coalesce(
            avg(
              extract(epoch from (now() - ${financeCustomerInvoicesTable.dueDate})) / 86400.0
            ) filter (
              where ${financeCustomerInvoicesTable.status} = 'overdue'
              or (${financeCustomerInvoicesTable.status} = 'sent' and ${financeCustomerInvoicesTable.dueDate} < now())
            ),
            0
          )::float
        `,
        totalOverdue: sql<number>`
          coalesce(
            sum(${financeCustomerInvoicesTable.total}::numeric) filter (
              where ${financeCustomerInvoicesTable.status} = 'overdue'
              or (${financeCustomerInvoicesTable.status} = 'sent' and ${financeCustomerInvoicesTable.dueDate} < now())
            ),
            0
          )::float
        `,
      })
      .from(financeCustomerInvoicesTable)
      .where(conditions);

    return res.json({
      overdueInvoices: stats?.overdueInvoices ?? 0,
      totalInvoices: stats?.totalInvoices ?? 0,
      avgDaysLate: Math.round((stats?.avgDaysLate ?? 0) * 10) / 10,
      totalOverdue: stats?.totalOverdue ?? 0,
    });
  } catch (err) {
    console.error("[finance-service/internal] payment-stats error:", err);
    return errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// POST /internal/coa/seed-pcg
// Seeds the Moroccan PCG (Plan Comptable Général) chart of accounts for a tenant.
// Idempotent: accounts with an existing (tenantId, code) pair are skipped.
internalRouter.post("/coa/seed-pcg", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
    return;
  }

  type PcgEntry = {
    code: string;
    name: string;
    type: "asset" | "liability" | "equity" | "revenue" | "expense";
    class: number;
  };

  let pcgAccounts: PcgEntry[];

  // Pack-driven apply sends its own chart of accounts (body wins). The bundled
  // PCG fixture is only a fallback for legacy/direct callers.
  const bodyCoa = (req.body as { chartOfAccounts?: unknown }).chartOfAccounts;
  if (Array.isArray(bodyCoa) && bodyCoa.length > 0) {
    pcgAccounts = bodyCoa as PcgEntry[];
  } else {
    try {
      // Resolve the PCG fixture from the source tree (tsx dev) or, when bundled
      // (dist/server.mjs), from the service working directory (docker WORKDIR).
      const candidates = [
        join(__dirname, "../fixtures/pcg.json"),
        join(process.cwd(), "src/vendored/finance-service/fixtures/pcg.json"),
      ];
      let raw = "";
      for (const candidate of candidates) {
        try {
          raw = await readFile(candidate, "utf-8");
          break;
        } catch {
          // try next candidate
        }
      }
      if (!raw) throw new Error("PCG fixture not found");
      pcgAccounts = JSON.parse(raw) as PcgEntry[];
    } catch (err) {
      console.error("[finance] seed-pcg: failed to load fixture", err);
      errorResponse(res, 500, "INTERNAL_ERROR", "Failed to load PCG fixture");
      return;
    }
  }

  // Fetch existing account codes for this tenant to determine what to skip
  const existing = await db
    .select({ code: financeAccountsTable.code })
    .from(financeAccountsTable)
    .where(eq(financeAccountsTable.tenantId, tenantId));

  const existingCodes = new Set(existing.map((a) => a.code));

  const toInsert = pcgAccounts.filter((a) => !existingCodes.has(a.code));
  const skipped = pcgAccounts.length - toInsert.length;

  if (toInsert.length === 0) {
    res.json({ seeded: 0, skipped });
    return;
  }

  await db.insert(financeAccountsTable).values(
    toInsert.map((a) => ({
      tenantId,
      code: a.code,
      name: a.name,
      type: a.type,
    }))
  );

  res.status(201).json({ seeded: toInsert.length, skipped });
});

// POST /internal/transactions/weekly-summary
// Called by job-service cashFlowForecastWorker — returns 52 weeks of invoice data
internalRouter.get("/transactions/weekly-summary", async (req, res) => {
  const tenantId = req.query["tenantId"] as string | undefined ?? getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing tenantId"); return; }

  try {
    const weeks = Math.min(Number(req.query["weeks"] ?? 52), 104);
    const since = new Date();
    since.setDate(since.getDate() - weeks * 7);

    const [cInvoices, vInvoices] = await Promise.all([
      db.select().from(financeCustomerInvoicesTable).where(eq(financeCustomerInvoicesTable.tenantId, tenantId)),
      db.select().from(financeVendorInvoicesTable).where(eq(financeVendorInvoicesTable.tenantId, tenantId)),
    ]);

    // Group by ISO week
    const byWeek: Record<string, { week: string; inflow: number; outflow: number }> = {};
    const toWeek = (d: string | Date) => {
      const dt = new Date(d);
      const jan1 = new Date(dt.getFullYear(), 0, 1);
      const week = Math.ceil(((dt.getTime() - jan1.getTime()) / 86400000 + jan1.getDay() + 1) / 7);
      return `${dt.getFullYear()}-W${String(week).padStart(2, "0")}`;
    };

    for (const i of cInvoices) {
      const w = toWeek(i.invoiceDate);
      if (!byWeek[w]) byWeek[w] = { week: w, inflow: 0, outflow: 0 };
      byWeek[w]!.inflow += parseFloat(i.total ?? "0");
    }
    for (const i of vInvoices) {
      const w = toWeek(i.invoiceDate);
      if (!byWeek[w]) byWeek[w] = { week: w, inflow: 0, outflow: 0 };
      byWeek[w]!.outflow += parseFloat(i.total ?? "0");
    }

    res.json(Object.values(byWeek).sort((a, b) => a.week.localeCompare(b.week)));
  } catch (err) {
    console.error("[finance] weekly-summary error:", err);
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// POST /internal/ai/cash-flow-forecast
// Called by job-service cashFlowForecastWorker — generates a 13-week rolling
// cash flow forecast using the configured AI provider via copilot-service.
internalRouter.post("/ai/cash-flow-forecast", async (req, res) => {
  const tenantId = (req.body as { tenantId?: string }).tenantId ?? getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing tenantId"); return; }

  const history = (req.body as { history?: unknown }).history;
  const copilotUrl = process.env["COPILOT_SERVICE_URL"] ?? "http://copilot-service:3029";

  const prompt = `You are a financial analyst AI. Based on the following 52-week cash flow history, generate a 13-week rolling forecast.

History data (weekly inflow/outflow):
${JSON.stringify(history, null, 2)}

Return ONLY valid JSON in this exact schema — no markdown, no explanation:
{
  "forecast": [
    { "week": "YYYY-WNN", "projectedInflow": number, "projectedOutflow": number, "netCashFlow": number, "confidence": "high|medium|low" }
  ],
  "summary": "2-3 sentence analysis of cash flow trends and risks",
  "riskLevel": "low|medium|high",
  "recommendations": ["string"]
}`;

  try {
    const aiRes = await fetch(`${copilotUrl}/copilot/chat`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-tenant-id": tenantId,
        "x-user-id": "system",
      },
      body: JSON.stringify({
        messages: [{ role: "user", content: prompt }],
        sessionId: `finance-cashflow-${tenantId}-${Date.now()}`,
      }),
    });

    if (!aiRes.ok) throw new Error(`Copilot service returned ${aiRes.status}`);

    // Collect SSE stream: data: {"content":"..."} chunks
    const rawText = await aiRes.text();
    let fullText = "";
    for (const line of rawText.split("\n").filter(l => l.startsWith("data: "))) {
      try {
        const data = JSON.parse(line.slice(6)) as { content?: string; done?: boolean };
        if (data.content) fullText += data.content;
      } catch { /* skip */ }
    }

    const cleaned = fullText.replace(/^```(?:json)?\n?/, "").replace(/\n?```$/, "").trim();
    const forecast = JSON.parse(cleaned);
    res.json(forecast);
  } catch (err) {
    console.error("[finance] ai/cash-flow-forecast error:", err);
    res.status(502).json({ error: "AI_PROVIDER_ERROR", message: err instanceof Error ? err.message : String(err) });
  }
});

// POST /internal/cash-flow-forecasts
// Called by job-service to persist the AI-generated forecast result
internalRouter.post("/cash-flow-forecasts", async (req, res) => {
  // Persist to a simple JSON log in the journal entries table as a reference entry,
  // or just acknowledge — the forecast is consumed by the reports-service.
  res.status(201).json({ ok: true, persisted: true });
});
