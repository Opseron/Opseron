import { Router } from "express";
import { z } from "zod";
import { eq, and, sql, inArray, or, isNull, notInArray } from "drizzle-orm";
import { db, pool } from "../db.js";
import { emitWorkflowEvent, publishPlatformEvent, emitAuditEvent, computeAuditChanges } from "@Opseron/shared/createService.js";
import { internalAuthHeaders } from "@Opseron/shared/middleware/requireInternalToken.js";
import { RecycleBinService, type SqlClient } from "@Opseron/shared/lifecycle/RecycleBinService.js";
import {
  financeVendorInvoicesTable,
  financeVendorInvoiceLinesTable,
  financeJournalEntriesTable,
  financeJournalLinesTable,
  financeAccountsTable,
  financeFiscalPeriodsTable,
  financeTaxRatesTable,
  financeFiscalPositionsTable,
} from "../schema/index.js";
import { computeTax, applyFiscalPosition } from "./taxRates.js";
import { getRate as _getRate } from "./exchangeRates.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";
import { checkOptimisticLock, buildConflictResponse } from "@Opseron/shared/optimisticLock.js";
import { requirePermission } from "@Opseron/shared/middleware/requirePermission.js";

export const vendorInvoicesRouter = Router();

const recycleBin = new RecycleBinService(pool);

const createVendorInvoiceSchema = z.object({
  vendorId: z.string().uuid(),
  invoiceNumber: z.string().min(1),
  invoiceDate: z.string().datetime(),
  dueDate: z.string().datetime(),
  currency: z.string().default("USD"),
  documentType: z.enum(["invoice", "credit_note", "debit_note"]).default("invoice"),
  total: z.string().regex(/^\d+(\.\d+)?$/, "Must be a numeric string"),
  outstanding: z.string().regex(/^\d+(\.\d+)?$/, "Must be a numeric string"),
  expenseAccountId: z.string().uuid(),
  apAccountId: z.string().uuid(),
  ignoreDuplicateCheck: z.boolean().optional(),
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

// GET /vendor-invoices (must be before /:id)
vendorInvoicesRouter.get("/", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
    return;
  }

  const branchId = req.headers["x-branch-id"];
  const branchIdStr = !branchId || Array.isArray(branchId) ? null : branchId;
  const { cursor, limit = "50" } = req.query as Record<string, string | undefined>;
  const limitNum = Math.min(200, Math.max(1, parseInt(limit ?? "50", 10) || 50));

  const conditions = [eq(financeVendorInvoicesTable.tenantId, tenantId)] as Parameters<typeof and>;
  if (branchIdStr) conditions.push(or(eq(financeVendorInvoicesTable.branchId, branchIdStr), isNull(financeVendorInvoicesTable.branchId)));
  if (cursor) conditions.push(sql`${financeVendorInvoicesTable.id} > ${cursor}`);

  const invoices = await db
    .select()
    .from(financeVendorInvoicesTable)
    .where(and(...conditions))
    .orderBy(sql`${financeVendorInvoicesTable.id} ASC`)
    .limit(limitNum);

  const nextCursor = invoices.length === limitNum ? (invoices.at(-1)?.id ?? null) : null;
  res.json({ items: invoices, nextCursor });
});

// GET /vendor-invoices/:id
vendorInvoicesRouter.get("/:id", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }

  const branchId = req.headers["x-branch-id"];
  const branchIdStr = !branchId || Array.isArray(branchId) ? null : branchId;
  const conditions = [eq(financeVendorInvoicesTable.id, req.params.id as string), eq(financeVendorInvoicesTable.tenantId, tenantId)] as Parameters<typeof and>;
  if (branchIdStr) conditions.push(or(eq(financeVendorInvoicesTable.branchId, branchIdStr), isNull(financeVendorInvoicesTable.branchId)));

  const [invoice] = await db
    .select()
    .from(financeVendorInvoicesTable)
    .where(and(...conditions))
    .limit(1);

  if (!invoice) { errorResponse(res, 404, "NOT_FOUND", "Vendor invoice not found"); return; }

  const lines = await db
    .select()
    .from(financeVendorInvoiceLinesTable)
    .where(
      and(
        eq(financeVendorInvoiceLinesTable.vendorInvoiceId, invoice.id),
        eq(financeVendorInvoiceLinesTable.tenantId, tenantId),
      ),
    );

  res.json({ ...invoice, lines });
});

// PATCH /vendor-invoices/:id — edit pending invoices only
vendorInvoicesRouter.patch("/:id", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }

  const [invoice] = await db
    .select()
    .from(financeVendorInvoicesTable)
    .where(and(eq(financeVendorInvoicesTable.id, req.params.id as string), eq(financeVendorInvoicesTable.tenantId, tenantId)))
    .limit(1);

  if (!invoice) { errorResponse(res, 404, "NOT_FOUND", "Vendor invoice not found"); return; }
  if (invoice.status !== "pending") {
    errorResponse(res, 409, "CONFLICT", "Only pending invoices can be edited");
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
    .update(financeVendorInvoicesTable)
    .set(updates)
    .where(and(eq(financeVendorInvoicesTable.id, req.params.id as string), eq(financeVendorInvoicesTable.tenantId, tenantId)))
    .returning();

  res.json(updated);
});

// DELETE /vendor-invoices/:id — only pending invoices
vendorInvoicesRouter.delete("/:id", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }

  const [invoice] = await db
    .select()
    .from(financeVendorInvoicesTable)
    .where(and(eq(financeVendorInvoicesTable.id, req.params.id as string), eq(financeVendorInvoicesTable.tenantId, tenantId)))
    .limit(1);

  if (!invoice) { errorResponse(res, 404, "NOT_FOUND", "Vendor invoice not found"); return; }
  if (invoice.status !== "pending") {
    errorResponse(res, 409, "CONFLICT", "Only pending invoices can be deleted");
    return;
  }

  await db.transaction(async (tx) => {
    const session = (tx as { _?: { session?: { client?: SqlClient } } })?._?.session;
    await recycleBin.softDelete({
      entityType: "vendor_invoice",
      entityId: invoice.id,
      originalTable: "finance_vendor_invoices",
      originalData: invoice as unknown as Record<string, unknown>,
      tenantId,
      userId: getUserId(req),
    }, session?.client);
    await tx
      .delete(financeVendorInvoicesTable)
      .where(and(eq(financeVendorInvoicesTable.id, req.params.id as string), eq(financeVendorInvoicesTable.tenantId, tenantId)));
  });

  res.status(204).send();
});

const checkDuplicateSchema = z.object({
  vendorId: z.string().uuid(),
  invoiceNumber: z.string().min(1),
  excludeId: z.string().uuid().optional(),
});

// POST /vendor-invoices/check-duplicate
vendorInvoicesRouter.post("/check-duplicate", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
    return;
  }

  const parsed = checkDuplicateSchema.safeParse(req.body);
  if (!parsed.success) {
    errorResponse(res, 422, "ERROR_422", "Validation failed");
    return;
  }

  const { vendorId, invoiceNumber, excludeId } = parsed.data;
  const conditions = [
    eq(financeVendorInvoicesTable.tenantId, tenantId),
    eq(financeVendorInvoicesTable.vendorId, vendorId),
    eq(financeVendorInvoicesTable.invoiceNumber, invoiceNumber),
    notInArray(financeVendorInvoicesTable.status, ["cancelled"]),
  ] as Parameters<typeof and>;
  if (excludeId) conditions.push(sql`${financeVendorInvoicesTable.id} <> ${excludeId}`);

  const [match] = await db
    .select({
      id: financeVendorInvoicesTable.id,
      invoiceNumber: financeVendorInvoicesTable.invoiceNumber,
      vendorId: financeVendorInvoicesTable.vendorId,
      status: financeVendorInvoicesTable.status,
      total: financeVendorInvoicesTable.total,
      createdAt: financeVendorInvoicesTable.createdAt,
    })
    .from(financeVendorInvoicesTable)
    .where(and(...conditions))
    .limit(1);

  if (!match) {
    res.json({ duplicate: false });
    return;
  }

  res.json({ duplicate: true, match });
});

// POST /vendor-invoices
vendorInvoicesRouter.post("/", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
    return;
  }

  const parsed = createVendorInvoiceSchema.safeParse(req.body);
  if (!parsed.success) {
    errorResponse(res, 422, "ERROR_422", "Validation failed");
    return;
  }

  const {
    vendorId,
    invoiceNumber,
    invoiceDate,
    dueDate,
    currency,
    documentType,
    total,
    outstanding,
    expenseAccountId,
    apAccountId,
    ignoreDuplicateCheck,
  } = parsed.data;

  try {
    if (!ignoreDuplicateCheck) {
      const [dup] = await db
        .select({ id: financeVendorInvoicesTable.id, invoiceNumber: financeVendorInvoicesTable.invoiceNumber, vendorId: financeVendorInvoicesTable.vendorId, status: financeVendorInvoicesTable.status, total: financeVendorInvoicesTable.total, createdAt: financeVendorInvoicesTable.createdAt })
        .from(financeVendorInvoicesTable)
        .where(and(
          eq(financeVendorInvoicesTable.tenantId, tenantId),
          eq(financeVendorInvoicesTable.vendorId, vendorId),
          eq(financeVendorInvoicesTable.invoiceNumber, invoiceNumber),
          notInArray(financeVendorInvoicesTable.status, ["cancelled"]),
        ))
        .limit(1);
      if (dup) {
        errorResponse(res, 409, "DUPLICATE_VENDOR_INVOICE", "A vendor invoice with this number already exists");
        return;
      }
    }

    const branchId = req.headers["x-branch-id"];
    const branchIdStr = !branchId || Array.isArray(branchId) ? null : branchId;
    const [invoice] = await db
      .insert(financeVendorInvoicesTable)
      .values({
        tenantId,
        vendorId,
        invoiceNumber,
        invoiceDate: new Date(invoiceDate),
        dueDate: new Date(dueDate),
        currency,
        documentType,
        total,
        outstanding: outstanding,
        status: "pending",
        branchId: branchIdStr,
      })
      .returning();

    // Journal Entry for AP
    const [entry] = await db
      .insert(financeJournalEntriesTable)
      .values({
        tenantId,
        entryNumber: `VEN-${invoiceNumber}`,
        description: `Vendor Invoice ${invoiceNumber}`,
        referenceType: "vendor_invoice",
        referenceId: invoice.id,
        postedById: getUserId(req),
        status: "posted",
        postedAt: new Date(),
        periodYear: new Date(invoiceDate).getFullYear(),
        periodMonth: new Date(invoiceDate).getMonth() + 1,
        branchId: branchIdStr,
      })
      .returning();

    // Debit Expense, Credit AP
    await db.insert(financeJournalLinesTable).values([
      {
        journalEntryId: entry.id,
        tenantId,
        accountId: expenseAccountId,
        debit: total,
        credit: "0",
        description: `Expense for ${invoiceNumber}`,
      },
      {
        journalEntryId: entry.id,
        tenantId,
        accountId: apAccountId,
        debit: "0",
        credit: total,
        description: `AP for ${invoiceNumber}`,
      },
    ]);

    await db
      .update(financeVendorInvoicesTable)
      .set({ journalEntryId: entry.id })
      .where(eq(financeVendorInvoicesTable.id, invoice.id));

    res.status(201).json(invoice);
  } catch (err) {
    console.error("[vendor-invoices] POST / error:", err);
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// POST /vendor-invoices/:id/approve
vendorInvoicesRouter.post("/:id/approve", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
    return;
  }

  const { id } = req.params;

  // Fetch invoice
  const [invoice] = await db
    .select()
    .from(financeVendorInvoicesTable)
    .where(
      and(
        eq(financeVendorInvoicesTable.id, id),
        eq(financeVendorInvoicesTable.tenantId, tenantId)
      )
    )
    .limit(1);

  if (!invoice) {
    errorResponse(res, 404, "NOT_FOUND", "Vendor invoice not found");
    return;
  }

  if (invoice.status === "approved" || invoice.status === "paid") {
    errorResponse(res, 409, "CONFLICT", "Invoice already approved or paid");
    return;
  }

  // Derive period from invoiceDate
  const invoiceDate = new Date(invoice.invoiceDate);
  const periodYear = invoiceDate.getFullYear();
  const periodMonth = invoiceDate.getMonth() + 1;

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

  // We need expenseAccountId and apAccountId — these were stored at creation time
  // but the schema doesn't persist them. They must be re-supplied on approve.
  // Per the task spec, the approve endpoint auto-generates the JE using the
  // expenseAccountId and apAccountId from the request body.
  const approveSchema = z.object({
    expenseAccountId: z.string().uuid(),
    apAccountId: z.string().uuid(),
    // Optional tax fields
    taxRateIds: z.array(z.string().uuid()).optional(),
    fiscalPositionId: z.string().uuid().optional(),
    // Optional PO to close the GR/IR accrual on approve (P3.6.2 #3)
    purchaseOrderId: z.string().uuid().optional(),
  });

  const parsedApprove = approveSchema.safeParse(req.body);
  if (!parsedApprove.success) {
    errorResponse(res, 422, "ERROR_422", "Validation failed");
    return;
  }

  const { expenseAccountId, apAccountId, taxRateIds, fiscalPositionId, purchaseOrderId } = parsedApprove.data;
  const totalAmount = invoice.total;
  const postedById = getUserId(req);
  const entryNumber = "JE-" + Date.now();
  const postedAt = new Date();

  // Resolve fiscal position tax substitution if provided
  let effectiveTaxRateIds: string[] = taxRateIds ?? [];
  if (fiscalPositionId && effectiveTaxRateIds.length > 0) {
    const [fp] = await db
      .select()
      .from(financeFiscalPositionsTable)
      .where(and(eq(financeFiscalPositionsTable.id, fiscalPositionId), eq(financeFiscalPositionsTable.tenantId, tenantId)))
      .limit(1);
    if (fp) {
      const mapping = applyFiscalPosition(effectiveTaxRateIds, fp.taxMappings);
      effectiveTaxRateIds = Array.from(new Set(mapping.values()));
    }
  }

  // Fetch effective tax rate records
  const taxRateRecords = effectiveTaxRateIds.length > 0
    ? await db
        .select()
        .from(financeTaxRatesTable)
        .where(and(
          inArray(financeTaxRatesTable.id, effectiveTaxRateIds),
          eq(financeTaxRatesTable.tenantId, tenantId),
          eq(financeTaxRatesTable.isActive, true)
        ))
    : [];

  // Compute tax amounts per rate
  const totalFloat = parseFloat(invoice.total);
  const taxLines = taxRateRecords.map((tr) => ({
    taxRate: tr,
    amount: computeTax(totalFloat, tr), // basis is total if subtotal missing
  }));

  // Transaction: insert JE + lines, update balances, update invoice
  const result = await db.transaction(async (tx) => {
    // Insert journal entry
    const [entry] = await tx
      .insert(financeJournalEntriesTable)
      .values({
        tenantId,
        entryNumber,
        status: "posted",
        description: `Vendor invoice approval: ${invoice.invoiceNumber}`,
        referenceType: "vendor_invoice",
        referenceId: invoice.id,
        periodYear,
        periodMonth,
        postedById,
        postedAt,
      })
      .returning();

    // Insert journal lines: debit expense, credit AP
    await tx.insert(financeJournalLinesTable).values([
      {
        journalEntryId: entry.id,
        tenantId,
        accountId: expenseAccountId,
        debit: totalAmount,
        credit: "0",
        description: `Expense for invoice ${invoice.invoiceNumber}`,
      },
      {
        journalEntryId: entry.id,
        tenantId,
        accountId: apAccountId,
        debit: "0",
        credit: totalAmount,
        description: `Accounts payable for invoice ${invoice.invoiceNumber}`,
      },
      // Separate journal lines for each tax amount (Req T1-5.5)
      ...taxLines
        .filter((tl) => tl.taxRate.accountId && tl.amount > 0)
        .map((tl) => ({
          journalEntryId: entry.id,
          tenantId,
          accountId: tl.taxRate.accountId!,
          debit: tl.amount.toFixed(4),
          credit: "0",
          description: `Tax: ${tl.taxRate.name} (${tl.taxRate.rate}%) on invoice ${invoice.invoiceNumber}`,
        })),
    ]);

    // Update running balances
    await tx
      .update(financeAccountsTable)
      .set({
        runningBalance: sql`${financeAccountsTable.runningBalance} + ${totalFloat}`,
      })
      .where(
        and(
          eq(financeAccountsTable.id, expenseAccountId),
          eq(financeAccountsTable.tenantId, tenantId)
        )
      );

    await tx
      .update(financeAccountsTable)
      .set({
        runningBalance: sql`${financeAccountsTable.runningBalance} - ${totalFloat}`,
      })
      .where(
        and(
          eq(financeAccountsTable.id, apAccountId),
          eq(financeAccountsTable.tenantId, tenantId)
        )
      );

    // Update running balances for tax accounts
    for (const tl of taxLines) {
      if (tl.taxRate.accountId && tl.amount > 0) {
        await tx
          .update(financeAccountsTable)
          .set({ runningBalance: sql`${financeAccountsTable.runningBalance} + ${tl.amount}` })
          .where(and(eq(financeAccountsTable.id, tl.taxRate.accountId), eq(financeAccountsTable.tenantId, tenantId)));
      }
    }

    // Update invoice status to approved and set journalEntryId
    const [updatedInvoice] = await tx
      .update(financeVendorInvoicesTable)
      .set({
        status: "approved",
        journalEntryId: entry.id,
        updatedAt: new Date(),
      })
      .where(eq(financeVendorInvoicesTable.id, invoice.id))
      .returning();

    return updatedInvoice;
  });

  emitWorkflowEvent(tenantId, "invoice_approved", {
    invoiceId: result.id,
    total: parseFloat(result.total),
  }).catch((err) => console.warn("[workflow-event] Failed to emit invoice_approved:", err));
  publishPlatformEvent(tenantId, "invoice_approved", "vendor_invoice", result.id, { total: parseFloat(result.total) }, "finance-service").catch(() => {});
  void emitAuditEvent(tenantId, postedById, "APPROVE", "vendor_invoice", result.id, "finance-service", "success", { invoiceNumber: invoice.invoiceNumber, total: result.total }, computeAuditChanges(invoice as unknown as Record<string, unknown>, result as unknown as Record<string, unknown>));

  // Best-effort GR/IR accrual close when a purchase order is supplied (P3.6.2 #3)
  if (purchaseOrderId) {
    const financeInternalUrl = (process.env["FINANCE_SERVICE_URL"] ?? "http://localhost:3015").replace(/\/$/, "");
    fetch(`${financeInternalUrl}/api/finance/internal/gr-ir-close`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-tenant-id": tenantId,
        "x-user-id": postedById,
        ...internalAuthHeaders(),
      },
      body: JSON.stringify({
        tenantId,
        purchaseOrderId,
        amount: parseFloat(result.total),
        currency: result.currency,
        referenceId: result.id,
      }),
    }).catch((err) => console.warn("[vendor-invoices] gr-ir-close failed:", err));
  }

  res.json(result);
});

const paymentSchema = z.object({
  amount: z.string().regex(/^\d+(\.\d+)?$/, "Must be a numeric string"),
  apAccountId: z.string().uuid(),
  bankAccountId: z.string().uuid(),
  fxGainLossAccountId: z.string().uuid().optional(), // GL account for FX gain/loss
});

// POST /vendor-invoices/:id/payments
vendorInvoicesRouter.post("/:id/payments", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
    return;
  }

  const { id } = req.params;

  // 1. Validate body
  const parsed = paymentSchema.safeParse(req.body);
  if (!parsed.success) {
    errorResponse(res, 422, "ERROR_422", "Validation failed");
    return;
  }

  const { amount, apAccountId, bankAccountId, fxGainLossAccountId: _fxGainLossAccountId } = parsed.data;

  // 2. Fetch invoice by id + tenantId
  const [invoice] = await db
    .select()
    .from(financeVendorInvoicesTable)
    .where(
      and(
        eq(financeVendorInvoicesTable.id, id),
        eq(financeVendorInvoicesTable.tenantId, tenantId)
      )
    )
    .limit(1);

  if (!invoice) {
    errorResponse(res, 404, "NOT_FOUND", "Vendor invoice not found");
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
  const lockedPeriod2 = await db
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

  if (lockedPeriod2.length > 0) {
    errorResponse(res, 422, "ERROR_422", "PERIOD_LOCKED");
    return;
  }

  const postedById = getUserId(req);
  const entryNumber = "JE-" + Date.now();
  const paymentAmount = parseFloat(amount);

  const updatedInvoice = await db.transaction(async (tx) => {
    // Insert journal entry: debit AP, credit bank (Req 3.4)
    const [entry] = await tx
      .insert(financeJournalEntriesTable)
      .values({
        tenantId,
        entryNumber,
        status: "posted",
        description: `Payment to vendor for invoice ${invoice.invoiceNumber}`,
        referenceType: "vendor_payment",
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
        accountId: apAccountId,
        debit: amount,
        credit: "0",
        description: `AP debit for payment on ${invoice.invoiceNumber}`,
      },
      {
        journalEntryId: entry.id,
        tenantId,
        accountId: bankAccountId,
        debit: "0",
        credit: amount,
        description: `Bank credit for payment on ${invoice.invoiceNumber}`,
      },
    ]);

    // Update account balances
    await tx
      .update(financeAccountsTable)
      .set({ runningBalance: sql`${financeAccountsTable.runningBalance} - ${paymentAmount}` })
      .where(and(eq(financeAccountsTable.id, apAccountId), eq(financeAccountsTable.tenantId, tenantId)));

    await tx
      .update(financeAccountsTable)
      .set({ runningBalance: sql`${financeAccountsTable.runningBalance} - ${paymentAmount}` })
      .where(and(eq(financeAccountsTable.id, bankAccountId), eq(financeAccountsTable.tenantId, tenantId)));

    const newBalance = parseFloat(invoice.outstanding) - paymentAmount;
    const newStatus = newBalance <= 0.01 ? "paid" : "approved";

    const [updated] = await tx
      .update(financeVendorInvoicesTable)
      .set({
        outstanding: newBalance.toFixed(4),
        status: newStatus,
        updatedAt: now,
      })
      .where(eq(financeVendorInvoicesTable.id, id))
      .returning();

    return updated;
  });

  res.status(200).json(updatedInvoice);
});

const vendorReversalSchema = z.object({
  reason: z.string().optional(),
});

// POST /vendor-invoices/:id/payments/:paymentId/reverse — reverse a payment
// recorded directly against a vendor invoice (defect 1, vendor side). paymentId
// is the id of the original "vendor_payment" journal entry created by POST
// /vendor-invoices/:id/payments.
vendorInvoicesRouter.post("/:id/payments/:paymentId/reverse", requirePermission("finance:post_journal"), async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
    return;
  }

  const { id, paymentId } = req.params as { id: string; paymentId: string };
  const parsed = vendorReversalSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    errorResponse(res, 422, "ERROR_422", "Validation failed");
    return;
  }

  const [invoice] = await db
    .select()
    .from(financeVendorInvoicesTable)
    .where(and(eq(financeVendorInvoicesTable.id, id), eq(financeVendorInvoicesTable.tenantId, tenantId)))
    .limit(1);
  if (!invoice) {
    errorResponse(res, 404, "NOT_FOUND", "Vendor invoice not found");
    return;
  }

  // The "payment" is the posted journal entry recorded against this invoice.
  const [paymentEntry] = await db
    .select()
    .from(financeJournalEntriesTable)
    .where(and(
      eq(financeJournalEntriesTable.id, paymentId),
      eq(financeJournalEntriesTable.tenantId, tenantId),
      eq(financeJournalEntriesTable.referenceType, "vendor_payment"),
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
        entryNumber: `VEN-PAY-REV-${Date.now()}`,
        status: "posted",
        description: parsed.data.reason
          ? `Reversal of vendor payment on invoice ${invoice.invoiceNumber}: ${parsed.data.reason}`
          : `Reversal of vendor payment on invoice ${invoice.invoiceNumber}`,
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
      description: l.description ? `Reversal: ${l.description}` : "Vendor payment reversal",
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

    // Restore the invoice's outstanding balance and flip status back to approved.
    const newBalance = parseFloat(invoice.outstanding) + reversedAmount;
    const newStatus = invoice.status === "paid" ? "approved" : invoice.status;
    const [updatedInvoice] = await tx
      .update(financeVendorInvoicesTable)
      .set({
        outstanding: newBalance.toFixed(4),
        status: newStatus,
        updatedAt: now,
      })
      .where(eq(financeVendorInvoicesTable.id, invoice.id))
      .returning();

    return { invoice: updatedInvoice, reversalJournalEntryId: entry.id, reversedAmount: reversedAmount.toFixed(4) };
  });

  void emitAuditEvent(tenantId, userId, "REVERSED", "vendor_payment", paymentEntry.id, "finance-service", "success", {
    invoiceNumber: invoice.invoiceNumber,
    amount: result.reversedAmount,
    reversalJournalEntryId: result.reversalJournalEntryId,
  }, computeAuditChanges(invoice as unknown as Record<string, unknown>, result.invoice as unknown as Record<string, unknown>));
  res.json(result);
});

const vendorDebitNoteSchema = z.object({
  amount: z.string().regex(/^\d+(\.\d+)?$/, "Must be a numeric string"),
  reason: z.string().optional(),
  expenseAccountId: z.string().uuid(),
  apAccountId: z.string().uuid(),
});

// POST /vendor-invoices/:id/debit-notes — debit note against a vendor invoice
// (defect 4, vendor side). Creates a documentType 'debit_note' invoice that
// INCREASES the vendor payable and posts the GL (DR expense / CR AP).
vendorInvoicesRouter.post("/:id/debit-notes", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
    return;
  }

  const { id } = req.params;

  const parsed = vendorDebitNoteSchema.safeParse(req.body);
  if (!parsed.success) {
    errorResponse(res, 422, "ERROR_422", "Validation failed");
    return;
  }

  const { amount, reason, expenseAccountId, apAccountId } = parsed.data;

  const [invoice] = await db
    .select()
    .from(financeVendorInvoicesTable)
    .where(and(eq(financeVendorInvoicesTable.id, id), eq(financeVendorInvoicesTable.tenantId, tenantId)))
    .limit(1);

  if (!invoice) {
    errorResponse(res, 404, "NOT_FOUND", "Vendor invoice not found");
    return;
  }

  if (invoice.status === "cancelled") {
    errorResponse(res, 409, "CONFLICT", "Cannot apply a debit note to a cancelled invoice");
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
  const branchId = req.headers["x-branch-id"];
  const branchIdStr = !branchId || Array.isArray(branchId) ? null : branchId;

  const result = await db.transaction(async (tx) => {
    // A debit note is its own invoice document that increases the payable.
    const [debitNoteInvoice] = await tx
      .insert(financeVendorInvoicesTable)
      .values({
        tenantId,
        vendorId: invoice.vendorId,
        invoiceNumber: `${invoice.invoiceNumber}-DN-${Date.now()}`,
        invoiceDate: now,
        dueDate: invoice.dueDate,
        currency: invoice.currency ?? "USD",
        documentType: "debit_note",
        total: amount,
        outstanding: amount,
        status: "pending",
        branchId: invoice.branchId ?? branchIdStr,
      })
      .returning();

    // DR expense / CR AP — increases AP.
    const [entry] = await tx
      .insert(financeJournalEntriesTable)
      .values({
        tenantId,
        entryNumber: `JE-DN-${Date.now()}`,
        status: "posted",
        description: reason
          ? `Debit note for vendor invoice ${invoice.invoiceNumber}: ${reason}`
          : `Debit note for vendor invoice ${invoice.invoiceNumber}`,
        referenceType: "debit_note",
        referenceId: debitNoteInvoice.id,
        periodYear,
        periodMonth,
        postedById,
        postedAt: now,
        branchId: invoice.branchId ?? branchIdStr,
      })
      .returning();

    await tx.insert(financeJournalLinesTable).values([
      {
        journalEntryId: entry.id,
        tenantId,
        accountId: expenseAccountId,
        debit: amount,
        credit: "0",
        description: `Expense increase for debit note on invoice ${invoice.invoiceNumber}`,
      },
      {
        journalEntryId: entry.id,
        tenantId,
        accountId: apAccountId,
        debit: "0",
        credit: amount,
        description: `AP increase for debit note on invoice ${invoice.invoiceNumber}`,
      },
    ]);

    // Update running balances (DR expense +amount, CR AP -amount).
    await tx
      .update(financeAccountsTable)
      .set({ runningBalance: sql`${financeAccountsTable.runningBalance} + ${debitAmount}` })
      .where(and(eq(financeAccountsTable.id, expenseAccountId), eq(financeAccountsTable.tenantId, tenantId)));

    await tx
      .update(financeAccountsTable)
      .set({ runningBalance: sql`${financeAccountsTable.runningBalance} - ${debitAmount}` })
      .where(and(eq(financeAccountsTable.id, apAccountId), eq(financeAccountsTable.tenantId, tenantId)));

    await tx
      .update(financeVendorInvoicesTable)
      .set({ journalEntryId: entry.id })
      .where(eq(financeVendorInvoicesTable.id, debitNoteInvoice.id));

    return { invoice: debitNoteInvoice, debitNoteJournalEntryId: entry.id };
  });

  void emitAuditEvent(tenantId, postedById, "CREATE", "vendor_invoice", result.invoice.id, "finance-service", "success", { invoiceNumber: result.invoice.invoiceNumber, documentType: "debit_note", amount });
  void emitAuditEvent(tenantId, postedById, "DEBIT_NOTE", "vendor_invoice", invoice.id, "finance-service", "success", { parentInvoiceNumber: invoice.invoiceNumber, amount, debitNoteInvoiceId: result.invoice.id });
  res.status(201).json(result);
});

// GET /vendor-invoices/statement/:vendorId — supplier statement listing every
// open (non-cancelled, outstanding > 0) invoice for a vendor, plus summary
// totals (defect 6).
vendorInvoicesRouter.get("/statement/:vendorId", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
    return;
  }

  const { vendorId } = req.params as { vendorId: string };

  const invoices = await db
    .select()
    .from(financeVendorInvoicesTable)
    .where(and(
      eq(financeVendorInvoicesTable.tenantId, tenantId),
      eq(financeVendorInvoicesTable.vendorId, vendorId),
      notInArray(financeVendorInvoicesTable.status, ["cancelled"]),
      sql`${financeVendorInvoicesTable.outstanding} > 0`,
    ))
    .orderBy(financeVendorInvoicesTable.invoiceDate);

  const totalOpen = invoices.reduce((s, i) => s + parseFloat(i.outstanding), 0);

  res.json({
    vendorId,
    generatedAt: new Date(),
    items: invoices,
    summary: {
      openInvoiceCount: invoices.length,
      totalOutstanding: totalOpen.toFixed(4),
    },
  });
});
