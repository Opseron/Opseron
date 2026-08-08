import { Router } from "express";
import { z } from "zod";
import { eq, and, sql, or, isNull, lte, notInArray } from "drizzle-orm";
import { db } from "../db.js";
import {
  financeCustomerInvoicesTable,
  financeJournalEntriesTable,
  financeJournalLinesTable,
  financeAccountsTable,
  financeFiscalPeriodsTable,
  financeRecurringEntriesTable,
} from "../schema/index.js";
import { getRate as _getRate } from "./exchangeRates.js";
import { publishPaymentRecorded } from "../kafka/producer.js";
import { randomUUID } from "crypto";
import { errorResponse } from "@Opseron/shared/errorResponse.js";
import { checkOptimisticLock, buildConflictResponse } from "@Opseron/shared/optimisticLock.js";
import { emitAuditEvent, computeAuditChanges } from "@Opseron/shared/createService.js";
import { requirePermission } from "@Opseron/shared/middleware/requirePermission.js";
import { advanceDate } from "./recurringEntries.js";

export const customerInvoicesRouter = Router();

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

/** True when the caller holds the finance_manager role (or an admin wildcard). */
function isFinanceManager(req: import("express").Request): boolean {
  const role = req.headers["x-user-role"];
  const baseRole = !role || Array.isArray(role) ? undefined : role;
  if (baseRole === "finance_manager" || baseRole === "admin" || baseRole === "super_admin") return true;
  const moduleRolesHdr = req.headers["x-module-roles"];
  if (moduleRolesHdr && !Array.isArray(moduleRolesHdr)) {
    try {
      const parsed = JSON.parse(moduleRolesHdr) as Record<string, unknown>;
      if (
        typeof parsed["finance"] === "string" &&
        (parsed["finance"] === "finance_manager" ||
          parsed["finance"] === "admin" ||
          parsed["finance"] === "super_admin")
      ) {
        return true;
      }
    } catch {
      /* ignore malformed header */
    }
  }
  return false;
}

/**
 * Resolve the customer's credit limit and their current outstanding AR balance.
 * Returns null when the account is unknown or has no (or zero) credit limit,
 * in which case enforcement is skipped.
 */
async function getCreditLimitContext(
  tenantId: string,
  customerId: string | null
): Promise<{ creditLimit: number; currentOutstanding: number } | null> {
  if (!customerId) return null;
  // Imported lazily to avoid a second static entry into the @workspace/db/schema
  // module graph from this file (keeps shared type resolution identical to the
  // rest of the vendored finance-service).
  const { crmAccountsTable } = await import("@workspace/db/schema");
  const [account] = await db
    .select({ creditLimit: crmAccountsTable.creditLimit })
    .from(crmAccountsTable)
    .where(and(eq(crmAccountsTable.id, customerId), eq(crmAccountsTable.tenantId, tenantId)))
    .limit(1);
  if (!account?.creditLimit) return null;
  const creditLimit = parseFloat(account.creditLimit);
  if (!(creditLimit > 0)) return null;
  const invoices = await db
    .select({ outstanding: financeCustomerInvoicesTable.outstanding })
    .from(financeCustomerInvoicesTable)
    .where(and(
      eq(financeCustomerInvoicesTable.tenantId, tenantId),
      eq(financeCustomerInvoicesTable.customerId, customerId),
      notInArray(financeCustomerInvoicesTable.status, ["voided"]),
    ));
  const currentOutstanding = invoices.reduce((s, i) => s + parseFloat(i.outstanding ?? "0"), 0);
  return { creditLimit, currentOutstanding };
}

/**
 * Create a customer invoice row together with its posted AR journal entry
 * (DR AR / CR revenue) and set the journalEntryId back-reference. Shared by the
 * create route and the recurring-invoice processor so both use identical GL
 * semantics.
 */
async function insertCustomerInvoiceWithGL(
  d: typeof db,
  params: {
    tenantId: string;
    customerId: string | null;
    invoiceNumber: string;
    invoiceDate: Date;
    dueDate: Date;
    currency: string;
    documentType: string;
    total: string;
    outstanding: string;
    arAccountId: string;
    revenueAccountId: string;
    branchId: string | null;
    userId: string;
  }
) {
  const [invoice] = await d
    .insert(financeCustomerInvoicesTable)
    .values({
      tenantId: params.tenantId,
      customerId: params.customerId,
      invoiceNumber: params.invoiceNumber,
      invoiceDate: params.invoiceDate,
      dueDate: params.dueDate,
      currency: params.currency,
      documentType: params.documentType,
      total: params.total,
      outstanding: params.outstanding,
      status: "issued",
      branchId: params.branchId,
    })
    .returning();

  const [entry] = await d
    .insert(financeJournalEntriesTable)
    .values({
      tenantId: params.tenantId,
      entryNumber: `INV-${params.invoiceNumber}`,
      description: `Customer Invoice ${params.invoiceNumber}`,
      referenceType: "customer_invoice",
      referenceId: invoice.id,
      postedById: params.userId,
      status: "posted",
      postedAt: new Date(),
      periodYear: params.invoiceDate.getFullYear(),
      periodMonth: params.invoiceDate.getMonth() + 1,
      branchId: params.branchId,
    })
    .returning();

  await d.insert(financeJournalLinesTable).values([
    {
      journalEntryId: entry.id,
      tenantId: params.tenantId,
      accountId: params.arAccountId,
      debit: params.total,
      credit: "0",
      description: `AR for ${params.invoiceNumber}`,
    },
    {
      journalEntryId: entry.id,
      tenantId: params.tenantId,
      accountId: params.revenueAccountId,
      debit: "0",
      credit: params.total,
      description: `Revenue for ${params.invoiceNumber}`,
    },
  ]);

  await d
    .update(financeCustomerInvoicesTable)
    .set({ journalEntryId: entry.id })
    .where(eq(financeCustomerInvoicesTable.id, invoice.id));

  return { invoice, journalEntryId: entry.id };
}

/** Compute aging bucket based on days past due */
function computeAgingBucket(dueDate: Date, now: Date): string {
  const msPerDay = 1000 * 60 * 60 * 24;
  const daysPastDue = Math.floor((now.getTime() - dueDate.getTime()) / msPerDay);
  if (daysPastDue <= 0) return "current";
  if (daysPastDue <= 30) return "0-30";
  if (daysPastDue <= 60) return "31-60";
  if (daysPastDue <= 90) return "61-90";
  return "90+";
}

const createCustomerInvoiceSchema = z.object({
  salesOrderId: z.string().uuid().optional(),
  customerId: z.string().uuid().optional(),
  invoiceNumber: z.string().min(1),
  invoiceDate: z.string().datetime(),
  dueDate: z.string().datetime(),
  currency: z.string().default("USD"),
  documentType: z.enum(["invoice", "credit_note", "debit_note"]).default("invoice"),
  total: z.string().regex(/^\d+(\.\d+)?$/, "Must be a numeric string"),
  outstanding: z.string().regex(/^\d+(\.\d+)?$/, "Must be a numeric string"),
  // Account IDs for the auto-generated journal entry
  arAccountId: z.string().uuid(),
  revenueAccountId: z.string().uuid(),
  // Only honored when the caller holds finance_manager (or an admin wildcard)
  bypassCreditLimit: z.boolean().optional(),
});

// GET /customer-invoices (must be before /:id)
customerInvoicesRouter.get("/", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
    return;
  }

  try {
    const branchId = req.headers["x-branch-id"];
    const branchIdStr = !branchId || Array.isArray(branchId) ? null : branchId;
    const { cursor, limit = "50", customerId, accountId, documentType } = req.query as Record<string, string | undefined>;
    const limitNum = Math.min(200, Math.max(1, parseInt(limit ?? "50", 10) || 50));

    const conditions = [eq(financeCustomerInvoicesTable.tenantId, tenantId)] as Parameters<typeof and>;
    if (branchIdStr) conditions.push(or(eq(financeCustomerInvoicesTable.branchId, branchIdStr), isNull(financeCustomerInvoicesTable.branchId)));
    if (cursor) conditions.push(sql`${financeCustomerInvoicesTable.id} > ${cursor}`);
    // Frontend uses /api/finance/invoices?accountId= — map to customer_id
    if (customerId) conditions.push(eq(financeCustomerInvoicesTable.customerId, customerId));
    if (accountId) conditions.push(eq(financeCustomerInvoicesTable.customerId, accountId));
    if (documentType) conditions.push(eq(financeCustomerInvoicesTable.documentType, documentType));

    const invoices = await db
      .select()
      .from(financeCustomerInvoicesTable)
      .where(and(...conditions))
      .orderBy(sql`${financeCustomerInvoicesTable.id} ASC`)
      .limit(limitNum);

    const nextCursor = invoices.length === limitNum ? (invoices.at(-1)?.id ?? null) : null;
    res.json({ items: invoices, nextCursor });
  } catch (_e) { const _msg = _e instanceof Error ? _e.message : String(_e); console.error("[finance-svc] GET /customer-invoices:", _msg); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

// GET /customer-invoices/:id
customerInvoicesRouter.get("/:id", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }

  const branchId = req.headers["x-branch-id"];
  const branchIdStr = !branchId || Array.isArray(branchId) ? null : branchId;
  const conditions = [eq(financeCustomerInvoicesTable.id, req.params.id as string), eq(financeCustomerInvoicesTable.tenantId, tenantId)] as Parameters<typeof and>;
  if (branchIdStr) conditions.push(or(eq(financeCustomerInvoicesTable.branchId, branchIdStr), isNull(financeCustomerInvoicesTable.branchId)));

  const [invoice] = await db
    .select()
    .from(financeCustomerInvoicesTable)
    .where(and(...conditions))
    .limit(1);

  if (!invoice) { errorResponse(res, 404, "NOT_FOUND", "Customer invoice not found"); return; }
  const now = new Date();
  res.json({ ...invoice, agingBucket: computeAgingBucket(new Date(invoice.dueDate), now) });
});

// PATCH /customer-invoices/:id — edit issued invoices
customerInvoicesRouter.patch("/:id", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }

  const [invoice] = await db
    .select()
    .from(financeCustomerInvoicesTable)
    .where(and(eq(financeCustomerInvoicesTable.id, req.params.id as string), eq(financeCustomerInvoicesTable.tenantId, tenantId)))
    .limit(1);

  if (!invoice) { errorResponse(res, 404, "NOT_FOUND", "Customer invoice not found"); return; }
  if (invoice.status === "paid" || invoice.status === "voided") {
    errorResponse(res, 409, "CONFLICT", "Cannot edit a paid or voided invoice");
    return;
  }

  // Optimistic lock check
  const submittedUpdatedAt = (req.body as Record<string, unknown>)["updatedAt"] as string | undefined;
  if (submittedUpdatedAt) {
    const lockResult = checkOptimisticLock(invoice as unknown as Record<string, unknown>, submittedUpdatedAt);
    if (lockResult.isConflict) {
      res.status(409).json(buildConflictResponse(lockResult, req.body as Record<string, unknown>));
      return;
    }
  }

  const editSchema = z.object({
    invoiceNumber: z.string().min(1).optional(),
    invoiceDate: z.string().datetime().optional(),
    dueDate: z.string().datetime().optional(),
    currency: z.string().optional(),
    total: z.string().regex(/^\d+(\.\d+)?$/).optional(),
    outstanding: z.string().regex(/^\d+(\.\d+)?$/).optional(),
  });

  const parsed = editSchema.safeParse(req.body);
  if (!parsed.success) { errorResponse(res, 422, "ERROR_422", "Validation failed"); return; }

  const updates: Record<string, unknown> = { ...parsed.data, updatedAt: new Date() };
  if (parsed.data.invoiceDate) updates.invoiceDate = new Date(parsed.data.invoiceDate);
  if (parsed.data.dueDate) updates.dueDate = new Date(parsed.data.dueDate);

  const [updated] = await db
    .update(financeCustomerInvoicesTable)
    .set(updates)
    .where(and(eq(financeCustomerInvoicesTable.id, req.params.id as string), eq(financeCustomerInvoicesTable.tenantId, tenantId)))
    .returning();

  void emitAuditEvent(tenantId, getUserId(req) ?? null, "UPDATE", "customer_invoice", updated.id, "finance-service", "success", { invoiceNumber: updated.invoiceNumber, total: updated.total }, computeAuditChanges(invoice as unknown as Record<string, unknown>, updated as unknown as Record<string, unknown>));
  res.json(updated);
});

// DELETE /customer-invoices/:id — void invoice
customerInvoicesRouter.delete("/:id", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }

  const [invoice] = await db
    .select()
    .from(financeCustomerInvoicesTable)
    .where(and(eq(financeCustomerInvoicesTable.id, req.params.id as string), eq(financeCustomerInvoicesTable.tenantId, tenantId)))
    .limit(1);

  if (!invoice) { errorResponse(res, 404, "NOT_FOUND", "Customer invoice not found"); return; }
  if (invoice.status === "paid") {
    errorResponse(res, 409, "CONFLICT", "Cannot void a paid invoice");
    return;
  }

  const [updated] = await db
    .update(financeCustomerInvoicesTable)
    .set({ status: "voided", updatedAt: new Date() })
    .where(and(eq(financeCustomerInvoicesTable.id, req.params.id as string), eq(financeCustomerInvoicesTable.tenantId, tenantId)))
    .returning();

  void emitAuditEvent(tenantId, getUserId(req) ?? null, "DELETE", "customer_invoice", updated.id, "finance-service", "success", { invoiceNumber: updated.invoiceNumber, status: "voided" }, computeAuditChanges(invoice as unknown as Record<string, unknown>, updated as unknown as Record<string, unknown>));
  res.json(updated);
});

// POST /customer-invoices
customerInvoicesRouter.post("/", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
    return;
  }

  const parsed = createCustomerInvoiceSchema.safeParse(req.body);
  if (!parsed.success) {
    errorResponse(res, 422, "ERROR_422", "Validation failed");
    return;
  }

  const {
    salesOrderId: _salesOrderId,
    customerId,
    invoiceNumber,
    invoiceDate,
    dueDate,
    currency,
    documentType,
    total,
    outstanding,
    arAccountId,
    revenueAccountId,
  } = parsed.data;

  try {
    const branchId = req.headers["x-branch-id"];
    const branchIdStr = !branchId || Array.isArray(branchId) ? null : branchId;

    // Credit-limit enforcement (defect 3): reject an invoice that would push the
    // customer's total outstanding AR past crm_accounts.credit_limit. Bypassed
    // for finance_manager/admin/super_admin or an explicit bypassCreditLimit flag.
    if (customerId && documentType !== "credit_note") {
      const bypassCreditLimit = parsed.data.bypassCreditLimit === true;
      const ctx = await getCreditLimitContext(tenantId, customerId);
      if (ctx) {
        const projected = ctx.currentOutstanding + parseFloat(total);
        if (!isFinanceManager(req) && !bypassCreditLimit && projected > ctx.creditLimit + 0.001) {
          errorResponse(res, 409, "CREDIT_LIMIT_EXCEEDED", "Invoice would exceed the customer's credit limit", {
            creditLimit: ctx.creditLimit,
            currentOutstanding: ctx.currentOutstanding,
            projectedTotal: projected,
          });
          return;
        }
      }
    }

    const { invoice } = await insertCustomerInvoiceWithGL(db, {
      tenantId,
      customerId: customerId ?? null,
      invoiceNumber,
      invoiceDate: new Date(invoiceDate),
      dueDate: new Date(dueDate),
      currency,
      documentType,
      total,
      outstanding,
      arAccountId,
      revenueAccountId,
      branchId: branchIdStr,
      userId: getUserId(req),
    });

    void emitAuditEvent(tenantId, getUserId(req) ?? null, "CREATE", "customer_invoice", invoice.id, "finance-service", "success", { invoiceNumber: invoice.invoiceNumber, amount: invoice.total });
    res.status(201).json(invoice);
  } catch (err) {
    console.error("[customer-invoices] POST / error:", err);
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

const paymentSchema = z.object({
  amount: z.string().regex(/^\d+(\.\d+)?$/, "Must be a numeric string"),
  arAccountId: z.string().uuid(),
  bankAccountId: z.string().uuid(),
  // Grace period in days before emitting overdue event (default 0 = emit immediately on overdue)
  gracePeriodDays: z.number().int().min(0).default(0),
});

// POST /customer-invoices/:id/payments
customerInvoicesRouter.post("/:id/payments", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
    return;
  }

  const { id } = req.params;

  const parsed = paymentSchema.safeParse(req.body);
  if (!parsed.success) {
    errorResponse(res, 422, "ERROR_422", "Validation failed");
    return;
  }

  const { amount, arAccountId, bankAccountId, gracePeriodDays } = parsed.data;

  const [invoice] = await db
    .select()
    .from(financeCustomerInvoicesTable)
    .where(
      and(
        eq(financeCustomerInvoicesTable.id, id),
        eq(financeCustomerInvoicesTable.tenantId, tenantId)
      )
    )
    .limit(1);

  if (!invoice) {
    errorResponse(res, 404, "NOT_FOUND", "Customer invoice not found");
    return;
  }

  if (parseFloat(amount) > parseFloat(invoice.outstanding)) {
    errorResponse(res, 422, "ERROR_422", "OVERPAYMENT");
    return;
  }

  const now = new Date();
  const periodYear = now.getFullYear();
  const periodMonth = now.getMonth() + 1;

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

  const postedById = getUserId(req);
  const entryNumber = "JE-" + Date.now();
  const paymentAmount = parseFloat(amount);

  const updatedInvoice = await db.transaction(async (tx) => {
    // Insert journal entry: debit bank, credit AR (Req 3.3)
    const [entry] = await tx
      .insert(financeJournalEntriesTable)
      .values({
        tenantId,
        entryNumber,
        status: "posted",
        description: `Customer payment for invoice ${invoice.invoiceNumber}`,
        referenceType: "customer_payment",
        referenceId: invoice.id,
        periodYear,
        periodMonth,
        postedById,
        postedAt: now,
      })
      .returning();

    await tx.insert(financeJournalLinesTable).values([
      {
        journalEntryId: entry.id,
        tenantId,
        accountId: bankAccountId,
        debit: amount,
        credit: "0",
        description: `Bank debit for payment on invoice ${invoice.invoiceNumber}`,
      },
      {
        journalEntryId: entry.id,
        tenantId,
        accountId: arAccountId,
        debit: "0",
        credit: amount,
        description: `AR credit for payment on invoice ${invoice.invoiceNumber}`,
      },
    ]);

    // Update running balances
    await tx
      .update(financeAccountsTable)
      .set({ runningBalance: sql`${financeAccountsTable.runningBalance} + ${paymentAmount}` })
      .where(and(eq(financeAccountsTable.id, bankAccountId), eq(financeAccountsTable.tenantId, tenantId)));

    await tx
      .update(financeAccountsTable)
      .set({ runningBalance: sql`${financeAccountsTable.runningBalance} + ${-paymentAmount}` })
      .where(and(eq(financeAccountsTable.id, arAccountId), eq(financeAccountsTable.tenantId, tenantId)));

    const newBalance = parseFloat(invoice.outstanding) - paymentAmount;
    const newStatus = newBalance <= 0.01 ? "paid" : "issued";

    const [result] = await tx
      .update(financeCustomerInvoicesTable)
      .set({
        outstanding: newBalance.toFixed(4),
        status: newStatus,
        updatedAt: now,
      })
      .where(eq(financeCustomerInvoicesTable.id, invoice.id))
      .returning();

    return result;
  });

  // Compute aging bucket (Req 3.4)
  const agingBucket = computeAgingBucket(new Date(invoice.dueDate), now);

  // Publish finance.payment_recorded to Kafka payments topic (REQ-BE-03)
  // Only when the invoice has a commerceInvoiceId (i.e. originated from commerce-service)
  if (invoice.commerceInvoiceId) {
    void publishPaymentRecorded({
      eventId: randomUUID(),
      tenantId,
      financeInvoiceId: invoice.id,
      commerceInvoiceId: invoice.commerceInvoiceId,
      amount,
      currency: invoice.currency ?? "USD",
      paidAt: now.toISOString(),
    });
  }

  // Emit overdue event if invoice is past due beyond grace period (Req 3.5)
  const msPerDay = 1000 * 60 * 60 * 24;
  const daysPastDue = Math.floor((now.getTime() - new Date(invoice.dueDate).getTime()) / msPerDay);
  if (daysPastDue > gracePeriodDays && updatedInvoice.status !== "paid") {
    const notifUrl = process.env["NOTIFICATION_SERVICE_URL"] ?? "http://localhost:3010";
    fetch(`${notifUrl}/api/notifications/emit`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-tenant-id": tenantId,
        "x-user-id": "system",
      },
      body: JSON.stringify({
        userId: tenantId,
        type: "invoice_overdue",
        title: "Invoice Overdue",
        body: `Customer invoice ${invoice.invoiceNumber} is overdue by ${daysPastDue} days.`,
        entityType: "customer_invoice",
        entityId: invoice.id,
      }),
    }).catch((err) => console.warn("[finance-service] Failed to emit overdue notification:", err));
  }

  void emitAuditEvent(tenantId, getUserId(req) ?? null, "STATUS_CHANGE", "customer_invoice", updatedInvoice.id, "finance-service", "success", { invoiceNumber: invoice.invoiceNumber, newStatus: updatedInvoice.status, amount }, computeAuditChanges(invoice as unknown as Record<string, unknown>, updatedInvoice as unknown as Record<string, unknown>));
  res.json({ ...updatedInvoice, agingBucket });
});

const creditNoteSchema = z.object({
  amount: z.string().regex(/^\d+(\.\d+)?$/, "Must be a numeric string"),
  reason: z.string().optional(),
  arAccountId: z.string().uuid(),
  revenueAccountId: z.string().uuid(),
});

// POST /customer-invoices/:id/credit-notes
customerInvoicesRouter.post("/:id/credit-notes", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
    return;
  }

  const { id } = req.params;

  const parsed = creditNoteSchema.safeParse(req.body);
  if (!parsed.success) {
    errorResponse(res, 422, "ERROR_422", "Validation failed");
    return;
  }

  const { amount, reason, arAccountId, revenueAccountId } = parsed.data;

  const [invoice] = await db
    .select()
    .from(financeCustomerInvoicesTable)
    .where(
      and(
        eq(financeCustomerInvoicesTable.id, id),
        eq(financeCustomerInvoicesTable.tenantId, tenantId)
      )
    )
    .limit(1);

  if (!invoice) {
    errorResponse(res, 404, "NOT_FOUND", "Customer invoice not found");
    return;
  }

  if (invoice.status === "voided") {
    errorResponse(res, 409, "CONFLICT", "Cannot apply credit note to a voided invoice");
    return;
  }

  const creditAmount = parseFloat(amount);
  if (creditAmount > parseFloat(invoice.outstanding)) {
    errorResponse(res, 422, "ERROR_422", "CREDIT_EXCEEDS_BALANCE");
    return;
  }

  const now = new Date();
  const periodYear = now.getFullYear();
  const periodMonth = now.getMonth() + 1;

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

  const postedById = getUserId(req);
  const entryNumber = "JE-CN-" + Date.now();

  const result = await db.transaction(async (tx) => {
    // Reversing Journal Entry: debit revenue, credit AR (Req 3.6)
    const [entry] = await tx
      .insert(financeJournalEntriesTable)
      .values({
        tenantId,
        entryNumber,
        status: "posted",
        description: reason
          ? `Credit note for invoice ${invoice.invoiceNumber}: ${reason}`
          : `Credit note for invoice ${invoice.invoiceNumber}`,
        referenceType: "credit_note",
        referenceId: invoice.id,
        periodYear,
        periodMonth,
        postedById,
        postedAt: now,
      })
      .returning();

    await tx.insert(financeJournalLinesTable).values([
      {
        journalEntryId: entry.id,
        tenantId,
        accountId: revenueAccountId,
        debit: amount,
        credit: "0",
        description: `Revenue reversal for credit note on invoice ${invoice.invoiceNumber}`,
      },
      {
        journalEntryId: entry.id,
        tenantId,
        accountId: arAccountId,
        debit: "0",
        credit: amount,
        description: `AR reduction for credit note on invoice ${invoice.invoiceNumber}`,
      },
    ]);

    // Update running balances (reverse of original invoice JE)
    await tx
      .update(financeAccountsTable)
      .set({ runningBalance: sql`${financeAccountsTable.runningBalance} + ${creditAmount}` })
      .where(and(eq(financeAccountsTable.id, revenueAccountId), eq(financeAccountsTable.tenantId, tenantId)));

    await tx
      .update(financeAccountsTable)
      .set({ runningBalance: sql`${financeAccountsTable.runningBalance} + ${-creditAmount}` })
      .where(and(eq(financeAccountsTable.id, arAccountId), eq(financeAccountsTable.tenantId, tenantId)));

    // Reduce outstanding balance on the invoice
    const newBalance = parseFloat(invoice.outstanding) - creditAmount;
    const newStatus = newBalance <= 0.01 ? "paid" : "issued";

    const [updatedInvoice] = await tx
      .update(financeCustomerInvoicesTable)
      .set({
        outstanding: newBalance.toFixed(4),
        status: newStatus,
        updatedAt: now,
      })
      .where(eq(financeCustomerInvoicesTable.id, invoice.id))
      .returning();

    return { invoice: updatedInvoice, creditNoteJournalEntryId: entry.id };
  });

  res.status(201).json(result);
});

const reversalSchema = z.object({
  reason: z.string().optional(),
});

// POST /customer-invoices/:id/payments/:paymentId/reverse — reverse a payment
// recorded directly against a customer invoice (defect 1). paymentId is the id
// of the original "customer_payment" journal entry created by POST
// /customer-invoices/:id/payments.
customerInvoicesRouter.post("/:id/payments/:paymentId/reverse", requirePermission("finance:post_journal"), async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
    return;
  }

  const { id, paymentId } = req.params as { id: string; paymentId: string };
  const parsed = reversalSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    errorResponse(res, 422, "ERROR_422", "Validation failed");
    return;
  }

  const [invoice] = await db
    .select()
    .from(financeCustomerInvoicesTable)
    .where(and(eq(financeCustomerInvoicesTable.id, id), eq(financeCustomerInvoicesTable.tenantId, tenantId)))
    .limit(1);
  if (!invoice) {
    errorResponse(res, 404, "NOT_FOUND", "Customer invoice not found");
    return;
  }

  // The "payment" is the posted journal entry recorded against this invoice.
  const [paymentEntry] = await db
    .select()
    .from(financeJournalEntriesTable)
    .where(and(
      eq(financeJournalEntriesTable.id, paymentId),
      eq(financeJournalEntriesTable.tenantId, tenantId),
      eq(financeJournalEntriesTable.referenceType, "customer_payment"),
      eq(financeJournalEntriesTable.referenceId, invoice.id),
    ))
    .limit(1);
  if (!paymentEntry) {
    errorResponse(res, 404, "NOT_FOUND", "Payment not found for this invoice");
    return;
  }

  // Guard: reject if already reversed (409).
  const existingReversal = await db
    .select({ id: financeJournalEntriesTable.id })
    .from(financeJournalEntriesTable)
    .where(and(
      eq(financeJournalEntriesTable.tenantId, tenantId),
      eq(financeJournalEntriesTable.referenceType, "payment_reversal"),
      eq(financeJournalEntriesTable.reversalOfId, paymentEntry.id),
    ))
    .limit(1);
  if (existingReversal.length > 0) {
    errorResponse(res, 409, "ALREADY_REVERSED", "Payment has already been reversed");
    return;
  }

  const originalLines = await db
    .select()
    .from(financeJournalLinesTable)
    .where(eq(financeJournalLinesTable.journalEntryId, paymentEntry.id));
  if (originalLines.length === 0) {
    errorResponse(res, 409, "CONFLICT", "Payment journal entry has no lines to reverse");
    return;
  }
  const reversedAmount = originalLines.reduce((s, l) => s + parseFloat(l.credit), 0);

  const now = new Date();
  const userId = getUserId(req);
  const result = await db.transaction(async (tx) => {
    // Reversal GL entry: swap debit/credit of every original line.
    const [entry] = await tx
      .insert(financeJournalEntriesTable)
      .values({
        tenantId,
        entryNumber: `CUST-PAY-REV-${Date.now()}`,
        status: "posted",
        description: parsed.data.reason
          ? `Reversal of customer payment on invoice ${invoice.invoiceNumber}: ${parsed.data.reason}`
          : `Reversal of customer payment on invoice ${invoice.invoiceNumber}`,
        referenceType: "payment_reversal",
        referenceId: invoice.id,
        reversalOfId: paymentEntry.id,
        periodYear: now.getFullYear(),
        periodMonth: now.getMonth() + 1,
        postedById: userId,
        postedAt: now,
      })
      .returning();

    const reversalLines = originalLines.map((l) => ({
      journalEntryId: entry.id,
      tenantId,
      accountId: l.accountId,
      debit: l.credit,
      credit: l.debit,
      description: l.description ? `Reversal: ${l.description}` : "Customer payment reversal",
    }));
    await tx.insert(financeJournalLinesTable).values(reversalLines);

    // Update running balances (net = debit - credit reverses the original posting).
    for (const line of reversalLines) {
      const net = parseFloat(line.debit) - parseFloat(line.credit);
      await tx
        .update(financeAccountsTable)
        .set({ runningBalance: sql`${financeAccountsTable.runningBalance} + ${net}` })
        .where(and(eq(financeAccountsTable.id, line.accountId), eq(financeAccountsTable.tenantId, tenantId)));
    }

    // Restore the invoice's outstanding balance and flip status back to issued.
    const newBalance = parseFloat(invoice.outstanding) + reversedAmount;
    const newStatus = invoice.status === "paid" ? "issued" : invoice.status;
    const [updatedInvoice] = await tx
      .update(financeCustomerInvoicesTable)
      .set({
        outstanding: newBalance.toFixed(4),
        status: newStatus,
        updatedAt: now,
      })
      .where(eq(financeCustomerInvoicesTable.id, invoice.id))
      .returning();

    return { invoice: updatedInvoice, reversalJournalEntryId: entry.id, reversedAmount: reversedAmount.toFixed(4) };
  });

  void emitAuditEvent(tenantId, userId, "REVERSED", "customer_payment", paymentEntry.id, "finance-service", "success", {
    invoiceNumber: invoice.invoiceNumber,
    amount: result.reversedAmount,
    reversalJournalEntryId: result.reversalJournalEntryId,
  }, computeAuditChanges(invoice as unknown as Record<string, unknown>, result.invoice as unknown as Record<string, unknown>));
  res.json(result);
});

// POST /customer-invoices/:id/debit-notes — debit note against a customer
// invoice (defect 4). Creates a documentType 'debit_note' invoice that
// INCREASES the customer's receivable and posts the GL (DR AR / CR revenue).
const debitNoteSchema = z.object({
  amount: z.string().regex(/^\d+(\.\d+)?$/, "Must be a numeric string"),
  reason: z.string().optional(),
  arAccountId: z.string().uuid(),
  revenueAccountId: z.string().uuid(),
});

customerInvoicesRouter.post("/:id/debit-notes", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
    return;
  }

  const { id } = req.params;

  const parsed = debitNoteSchema.safeParse(req.body);
  if (!parsed.success) {
    errorResponse(res, 422, "ERROR_422", "Validation failed");
    return;
  }

  const { amount, reason, arAccountId, revenueAccountId } = parsed.data;

  const [invoice] = await db
    .select()
    .from(financeCustomerInvoicesTable)
    .where(and(eq(financeCustomerInvoicesTable.id, id), eq(financeCustomerInvoicesTable.tenantId, tenantId)))
    .limit(1);

  if (!invoice) {
    errorResponse(res, 404, "NOT_FOUND", "Customer invoice not found");
    return;
  }

  if (invoice.status === "voided") {
    errorResponse(res, 409, "CONFLICT", "Cannot apply a debit note to a voided invoice");
    return;
  }

  const debitAmount = parseFloat(amount);
  const now = new Date();
  const periodYear = now.getFullYear();
  const periodMonth = now.getMonth() + 1;

  // Check fiscal period lock
  const lockedPeriod = await db
    .select()
    .from(financeFiscalPeriodsTable)
    .where(and(
      eq(financeFiscalPeriodsTable.tenantId, tenantId),
      eq(financeFiscalPeriodsTable.fiscalYear, periodYear),
      eq(financeFiscalPeriodsTable.periodMonth, periodMonth),
      eq(financeFiscalPeriodsTable.isClosed, true)
    ))
    .limit(1);

  if (lockedPeriod.length > 0) {
    errorResponse(res, 422, "ERROR_422", "PERIOD_LOCKED");
    return;
  }

  const postedById = getUserId(req);
  const entryNumber = "JE-DN-" + Date.now();

  const result = await db.transaction(async (tx) => {
    // A debit note is its own invoice document that increases the receivable.
    const [debitNoteInvoice] = await tx
      .insert(financeCustomerInvoicesTable)
      .values({
        tenantId,
        customerId: invoice.customerId,
        invoiceNumber: `${invoice.invoiceNumber}-DN-${Date.now()}`,
        invoiceDate: now,
        dueDate: invoice.dueDate,
        currency: invoice.currency ?? "USD",
        documentType: "debit_note",
        total: amount,
        outstanding: amount,
        status: "issued",
        branchId: invoice.branchId,
      })
      .returning();

    // DR AR / CR revenue — increases AR and revenue.
    const [entry] = await tx
      .insert(financeJournalEntriesTable)
      .values({
        tenantId,
        entryNumber,
        status: "posted",
        description: reason
          ? `Debit note for invoice ${invoice.invoiceNumber}: ${reason}`
          : `Debit note for invoice ${invoice.invoiceNumber}`,
        referenceType: "debit_note",
        referenceId: debitNoteInvoice.id,
        periodYear,
        periodMonth,
        postedById,
        postedAt: now,
      })
      .returning();

    await tx.insert(financeJournalLinesTable).values([
      {
        journalEntryId: entry.id,
        tenantId,
        accountId: arAccountId,
        debit: amount,
        credit: "0",
        description: `AR increase for debit note on invoice ${invoice.invoiceNumber}`,
      },
      {
        journalEntryId: entry.id,
        tenantId,
        accountId: revenueAccountId,
        debit: "0",
        credit: amount,
        description: `Revenue increase for debit note on invoice ${invoice.invoiceNumber}`,
      },
    ]);

    // Update running balances (DR AR +amount, CR revenue -amount).
    await tx
      .update(financeAccountsTable)
      .set({ runningBalance: sql`${financeAccountsTable.runningBalance} + ${debitAmount}` })
      .where(and(eq(financeAccountsTable.id, arAccountId), eq(financeAccountsTable.tenantId, tenantId)));

    await tx
      .update(financeAccountsTable)
      .set({ runningBalance: sql`${financeAccountsTable.runningBalance} + ${-debitAmount}` })
      .where(and(eq(financeAccountsTable.id, revenueAccountId), eq(financeAccountsTable.tenantId, tenantId)));

    await tx
      .update(financeCustomerInvoicesTable)
      .set({ journalEntryId: entry.id })
      .where(eq(financeCustomerInvoicesTable.id, debitNoteInvoice.id));

    return { invoice: debitNoteInvoice, debitNoteJournalEntryId: entry.id };
  });

  void emitAuditEvent(tenantId, postedById, "CREATE", "customer_invoice", result.invoice.id, "finance-service", "success", { invoiceNumber: result.invoice.invoiceNumber, documentType: "debit_note", amount });
  void emitAuditEvent(tenantId, postedById, "DEBIT_NOTE", "customer_invoice", invoice.id, "finance-service", "success", { parentInvoiceNumber: invoice.invoiceNumber, amount, debitNoteInvoiceId: result.invoice.id });
  res.status(201).json(result);
});

const recurringInvoiceSchema = z.object({
  name: z.string().min(1),
  frequency: z.enum(["monthly", "quarterly", "annually", "weekly"]).default("monthly"),
  dayOfMonth: z.number().int().min(1).max(28).default(1),
  nextRunDate: z.string().datetime(),
  endDate: z.string().datetime().optional(),
  total: z.string().regex(/^\d+(\.\d+)?$/, "Must be a numeric string"),
  dueDateOffsetDays: z.number().int().min(0).max(365).default(30),
  arAccountId: z.string().uuid(),
  revenueAccountId: z.string().uuid(),
});

// POST /customer-invoices/:id/recurring — create a recurring invoice template
// (defect 5). Uses finance_recurring_entries as the template store: the invoice
// payload rides in the `description` json blob (marked with __template) while
// `journalLines` holds the AR/revenue split so the row stays a valid recurring
// journal template for GL engineers too. No schema changes required.
customerInvoicesRouter.post("/:id/recurring", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
    return;
  }

  const { id } = req.params;
  const [invoice] = await db
    .select()
    .from(financeCustomerInvoicesTable)
    .where(and(eq(financeCustomerInvoicesTable.id, id), eq(financeCustomerInvoicesTable.tenantId, tenantId)))
    .limit(1);
  if (!invoice) {
    errorResponse(res, 404, "NOT_FOUND", "Customer invoice not found");
    return;
  }

  const parsed = recurringInvoiceSchema.safeParse(req.body);
  if (!parsed.success) {
    errorResponse(res, 422, "ERROR_422", "Validation failed");
    return;
  }

  const { name, frequency, dayOfMonth, nextRunDate, endDate, total, dueDateOffsetDays } = parsed.data;

  const payload = {
    __template: "customer_invoice",
    customerId: invoice.customerId,
    invoiceNumber: invoice.invoiceNumber,
    currency: invoice.currency ?? "USD",
    arAccountId: parsed.data.arAccountId,
    revenueAccountId: parsed.data.revenueAccountId,
    dueDateOffsetDays,
    branchId: invoice.branchId,
  };

  const [created] = await db
    .insert(financeRecurringEntriesTable)
    .values({
      tenantId,
      name,
      description: JSON.stringify(payload),
      frequency,
      dayOfMonth,
      nextRunDate: new Date(nextRunDate),
      endDate: endDate ? new Date(endDate) : null,
      isActive: true,
      journalLines: [
        { accountId: parsed.data.arAccountId, description: `AR for ${name}`, debit: total, credit: "0" },
        { accountId: parsed.data.revenueAccountId, description: `Revenue for ${name}`, debit: "0", credit: total },
      ],
      currency: invoice.currency ?? "USD",
      totalAmount: total,
    })
    .returning();

  void emitAuditEvent(tenantId, getUserId(req), "CREATE", "recurring_invoice", created.id, "finance-service", "success", { invoiceNumber: invoice.invoiceNumber, total, frequency, nextRunDate });
  res.status(201).json(created);
});

// POST /customer-invoices/process-recurring — execute every due recurring
// invoice template (internal-ish scheduler endpoint). Each due template is
// re-invoked through the shared invoice-create GL logic, its schedule is
// advanced, and it is deactivated once past its end date.
customerInvoicesRouter.post("/process-recurring", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
    return;
  }

  const userId = getUserId(req);
  const now = new Date();

  const due = await db
    .select()
    .from(financeRecurringEntriesTable)
    .where(and(
      eq(financeRecurringEntriesTable.tenantId, tenantId),
      eq(financeRecurringEntriesTable.isActive, true),
      lte(financeRecurringEntriesTable.nextRunDate, now),
    ));

  const templates = due.filter((e) => {
    try {
      return (JSON.parse(e.description ?? "{}") as { __template?: string }).__template === "customer_invoice";
    } catch {
      return false;
    }
  });

  const created: { invoiceId: string; invoiceNumber: string; recurringEntryId: string }[] = [];
  for (const tpl of templates) {
    const payload = JSON.parse(tpl.description ?? "{}") as {
      customerId: string | null;
      invoiceNumber: string;
      currency: string;
      arAccountId: string;
      revenueAccountId: string;
      dueDateOffsetDays: number;
      branchId: string | null;
    };
    const invoiceDate = new Date(now);
    const dueDate = new Date(now);
    dueDate.setDate(dueDate.getDate() + (payload.dueDateOffsetDays ?? 30));
    const invoiceNumber = `${payload.invoiceNumber}-REC-${tpl.id.slice(0, 4)}-${Date.now()}`;

    const invoice = await db.transaction(async (tx) => {
      const result = await insertCustomerInvoiceWithGL(tx as unknown as typeof db, {
        tenantId,
        customerId: payload.customerId ?? null,
        invoiceNumber,
        invoiceDate,
        dueDate,
        currency: tpl.currency ?? payload.currency ?? "USD",
        documentType: "invoice",
        total: tpl.totalAmount,
        outstanding: tpl.totalAmount,
        arAccountId: payload.arAccountId,
        revenueAccountId: payload.revenueAccountId,
        branchId: payload.branchId ?? null,
        userId,
      });

      // Advance the schedule; deactivate once past the end date.
      const next = advanceDate(tpl.nextRunDate, tpl.frequency, tpl.dayOfMonth);
      const updates: Record<string, unknown> = { lastRunDate: now, nextRunDate: next, updatedAt: now };
      if (tpl.endDate && next > tpl.endDate) updates["isActive"] = false;
      await tx.update(financeRecurringEntriesTable).set(updates).where(eq(financeRecurringEntriesTable.id, tpl.id));

      return result.invoice;
    });

    created.push({ invoiceId: invoice.id, invoiceNumber: invoice.invoiceNumber, recurringEntryId: tpl.id });
    void emitAuditEvent(tenantId, userId, "RECURRING_INVOICE_CREATED", "customer_invoice", invoice.id, "finance-service", "success", { recurringEntryId: tpl.id, invoiceNumber: invoice.invoiceNumber, amount: invoice.total });
  }

  res.json({ processed: created.length, invoices: created });
});
