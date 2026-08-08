import { Router } from "express";
import { z } from "zod";
import { eq, and, desc } from "drizzle-orm";
import { db } from "../db.js";
import { emitAuditEvent } from "@Opseron/shared/createService.js";
import {
  financePaymentsTable,
  financePaymentAllocationsTable,
  financeCustomerInvoicesTable,
  financeVendorInvoicesTable,
  financeJournalEntriesTable,
  financeJournalLinesTable,
  financeAccountsTable,
  financeFiscalPeriodsTable,
} from "../schema/index.js";
import { sql } from "drizzle-orm";
import { errorResponse } from "@Opseron/shared/errorResponse.js";

export const paymentsRouter = Router();

function getTenantId(req: import("express").Request): string | null {
  const h = req.headers["x-tenant-id"];
  return !h || Array.isArray(h) ? null : h;
}
function getUserId(req: import("express").Request): string {
  const h = req.headers["x-user-id"];
  return !h || Array.isArray(h) ? "system" : h;
}

const allocationSchema = z.object({
  invoiceType: z.enum(["customer_invoice", "vendor_invoice"]),
  invoiceId: z.string().uuid(),
  allocatedAmount: z.string().regex(/^\d+(\.\d+)?$/),
});

const createPaymentSchema = z.object({
  direction: z.enum(["inbound", "outbound"]),
  paymentDate: z.string().datetime(),
  amount: z.string().regex(/^\d+(\.\d+)?$/),
  currency: z.string().default("USD"),
  method: z.enum(["bank_transfer", "check", "cash", "card", "other"]).default("bank_transfer"),
  reference: z.string().optional(),
  bankAccountId: z.string().uuid().optional(),
  arAccountId: z.string().uuid().optional(),
  apAccountId: z.string().uuid().optional(),
  bankGlAccountId: z.string().uuid().optional(),
  notes: z.string().optional(),
  allocations: z.array(allocationSchema).min(1),
});

// GET /payments
paymentsRouter.get("/", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }
  const payments = await db.select().from(financePaymentsTable)
    .where(eq(financePaymentsTable.tenantId, tenantId))
    .orderBy(desc(financePaymentsTable.paymentDate));
  res.json(payments);
});

// GET /payments/:id
paymentsRouter.get("/:id", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }
  const [payment] = await db.select().from(financePaymentsTable)
    .where(and(eq(financePaymentsTable.id, req.params.id as string), eq(financePaymentsTable.tenantId, tenantId))).limit(1);
  if (!payment) { errorResponse(res, 404, "NOT_FOUND", "Payment not found"); return; }
  const allocations = await db.select().from(financePaymentAllocationsTable)
    .where(eq(financePaymentAllocationsTable.paymentId, payment.id));
  res.json({ ...payment, allocations });
});

// POST /payments — create payment with allocations
paymentsRouter.post("/", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }
  const parsed = createPaymentSchema.safeParse(req.body);
  if (!parsed.success) { errorResponse(res, 422, "ERROR_422", "Validation failed"); return; }
  const { allocations, arAccountId, apAccountId, bankGlAccountId, ...paymentData } = parsed.data;

  // Validate total allocations <= payment amount
  const totalAllocated = allocations.reduce((s, a) => s + parseFloat(a.allocatedAmount), 0);
  if (totalAllocated > parseFloat(paymentData.amount) + 0.01) {
    errorResponse(res, 422, "ERROR_422", "Total allocations exceed payment amount"); return;
  }

  // Check fiscal period lock
  const payDate = new Date(paymentData.paymentDate);
  const lockedPeriod = await db.select().from(financeFiscalPeriodsTable)
    .where(and(
      eq(financeFiscalPeriodsTable.tenantId, tenantId),
      eq(financeFiscalPeriodsTable.fiscalYear, payDate.getFullYear()),
      eq(financeFiscalPeriodsTable.periodMonth, payDate.getMonth() + 1),
      eq(financeFiscalPeriodsTable.isClosed, true)
    )).limit(1);
  if (lockedPeriod.length > 0) { errorResponse(res, 422, "ERROR_422", "PERIOD_LOCKED"); return; }

  const userId = getUserId(req);

  const result = await db.transaction(async (tx) => {
    // Create payment record
    const [payment] = await tx.insert(financePaymentsTable).values({
      tenantId,
      direction: paymentData.direction,
      paymentDate: payDate,
      amount: paymentData.amount,
      currency: paymentData.currency,
      method: paymentData.method,
      reference: paymentData.reference,
      bankAccountId: paymentData.bankAccountId,
      notes: paymentData.notes,
      createdById: userId,
    }).returning();

    // Create allocations and update invoice outstanding balances
    for (const alloc of allocations) {
      await tx.insert(financePaymentAllocationsTable).values({
        tenantId,
        paymentId: payment.id,
        invoiceType: alloc.invoiceType,
        invoiceId: alloc.invoiceId,
        allocatedAmount: alloc.allocatedAmount,
      });

      const allocAmt = parseFloat(alloc.allocatedAmount);

      if (alloc.invoiceType === "customer_invoice") {
        const [inv] = await tx.select().from(financeCustomerInvoicesTable)
          .where(and(eq(financeCustomerInvoicesTable.id, alloc.invoiceId), eq(financeCustomerInvoicesTable.tenantId, tenantId))).limit(1);
        if (inv) {
          const newBal = Math.max(0, parseFloat(inv.outstanding) - allocAmt);
          await tx.update(financeCustomerInvoicesTable).set({
            outstanding: newBal.toFixed(4),
            status: newBal <= 0.01 ? "paid" : "issued",
            updatedAt: new Date(),
          }).where(eq(financeCustomerInvoicesTable.id, inv.id));
        }
      } else {
        const [inv] = await tx.select().from(financeVendorInvoicesTable)
          .where(and(eq(financeVendorInvoicesTable.id, alloc.invoiceId), eq(financeVendorInvoicesTable.tenantId, tenantId))).limit(1);
        if (inv) {
          const newBal = Math.max(0, parseFloat(inv.outstanding) - allocAmt);
          await tx.update(financeVendorInvoicesTable).set({
            outstanding: newBal.toFixed(4),
            status: newBal <= 0.01 ? "paid" : "approved",
            updatedAt: new Date(),
          }).where(eq(financeVendorInvoicesTable.id, inv.id));
        }
      }
    }

    // Auto-generate journal entry if GL accounts provided
    if (bankGlAccountId && (arAccountId || apAccountId)) {
      const glAccount = paymentData.direction === "inbound" ? arAccountId : apAccountId;
      if (glAccount) {
        const [entry] = await tx.insert(financeJournalEntriesTable).values({
          tenantId,
          entryNumber: `PAY-${Date.now()}`,
          status: "posted",
          description: `Payment ${paymentData.reference ?? payment.id}`,
          referenceType: "payment",
          referenceId: payment.id,
          periodYear: payDate.getFullYear(),
          periodMonth: payDate.getMonth() + 1,
          postedById: userId,
          postedAt: payDate,
        }).returning();

        const amt = paymentData.amount;
        // Inbound: DR Bank, CR AR | Outbound: DR AP, CR Bank
        const lines = paymentData.direction === "inbound"
          ? [
              { journalEntryId: entry.id, tenantId, accountId: bankGlAccountId, debit: amt, credit: "0", description: "Bank receipt" },
              { journalEntryId: entry.id, tenantId, accountId: glAccount, debit: "0", credit: amt, description: "AR cleared" },
            ]
          : [
              { journalEntryId: entry.id, tenantId, accountId: glAccount, debit: amt, credit: "0", description: "AP cleared" },
              { journalEntryId: entry.id, tenantId, accountId: bankGlAccountId, debit: "0", credit: amt, description: "Bank payment" },
            ];

        await tx.insert(financeJournalLinesTable).values(lines);

        // Update running balances
        const amtF = parseFloat(amt);
        if (paymentData.direction === "inbound") {
          await tx.update(financeAccountsTable).set({ runningBalance: sql`${financeAccountsTable.runningBalance} + ${amtF}` })
            .where(and(eq(financeAccountsTable.id, bankGlAccountId), eq(financeAccountsTable.tenantId, tenantId)));
          await tx.update(financeAccountsTable).set({ runningBalance: sql`${financeAccountsTable.runningBalance} - ${amtF}` })
            .where(and(eq(financeAccountsTable.id, glAccount), eq(financeAccountsTable.tenantId, tenantId)));
        } else {
          await tx.update(financeAccountsTable).set({ runningBalance: sql`${financeAccountsTable.runningBalance} - ${amtF}` })
            .where(and(eq(financeAccountsTable.id, glAccount), eq(financeAccountsTable.tenantId, tenantId)));
          await tx.update(financeAccountsTable).set({ runningBalance: sql`${financeAccountsTable.runningBalance} - ${amtF}` })
            .where(and(eq(financeAccountsTable.id, bankGlAccountId), eq(financeAccountsTable.tenantId, tenantId)));
        }

        await tx.update(financePaymentsTable).set({ journalEntryId: entry.id })
          .where(eq(financePaymentsTable.id, payment.id));
      }
    }

    return payment;
  });

  void emitAuditEvent(tenantId, userId, "CREATE", "payment", result.id, "finance-service", "success", { amount: result.amount, direction: result.direction });
  res.status(201).json(result);
});

// POST /payments/:id/reallocate — replace the allocation set of an existing
// payment (defect 2). Restores the outstanding balance on every previously
// allocated invoice, then re-applies the new allocations atomically.
paymentsRouter.post("/:id/reallocate", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }

  const { id } = req.params as { id: string };

  const [payment] = await db.select().from(financePaymentsTable)
    .where(and(eq(financePaymentsTable.id, id), eq(financePaymentsTable.tenantId, tenantId))).limit(1);
  if (!payment) { errorResponse(res, 404, "NOT_FOUND", "Payment not found"); return; }

  const reallocationSchema = z.object({ allocations: z.array(allocationSchema).min(1) });
  const parsed = reallocationSchema.safeParse(req.body);
  if (!parsed.success) { errorResponse(res, 422, "ERROR_422", "Validation failed"); return; }
  const { allocations } = parsed.data;

  // Validate total allocations <= payment amount
  const totalAllocated = allocations.reduce((s, a) => s + parseFloat(a.allocatedAmount), 0);
  if (totalAllocated > parseFloat(payment.amount) + 0.01) {
    errorResponse(res, 422, "ERROR_422", "Total allocations exceed payment amount"); return;
  }

  const userId = getUserId(req);

  const result = await db.transaction(async (tx) => {
    // 1. Restore outstanding balances for the previously allocated invoices.
    const existing = await tx.select().from(financePaymentAllocationsTable)
      .where(eq(financePaymentAllocationsTable.paymentId, payment.id));

    for (const alloc of existing) {
      const allocAmt = parseFloat(alloc.allocatedAmount);
      if (alloc.invoiceType === "customer_invoice") {
        const [inv] = await tx.select().from(financeCustomerInvoicesTable)
          .where(and(eq(financeCustomerInvoicesTable.id, alloc.invoiceId), eq(financeCustomerInvoicesTable.tenantId, tenantId))).limit(1);
        if (inv) {
          const newBal = parseFloat(inv.outstanding) + allocAmt;
          await tx.update(financeCustomerInvoicesTable).set({
            outstanding: newBal.toFixed(4),
            status: newBal <= 0.01 ? "paid" : "issued",
            updatedAt: new Date(),
          }).where(eq(financeCustomerInvoicesTable.id, inv.id));
        }
      } else {
        const [inv] = await tx.select().from(financeVendorInvoicesTable)
          .where(and(eq(financeVendorInvoicesTable.id, alloc.invoiceId), eq(financeVendorInvoicesTable.tenantId, tenantId))).limit(1);
        if (inv) {
          const newBal = parseFloat(inv.outstanding) + allocAmt;
          await tx.update(financeVendorInvoicesTable).set({
            outstanding: newBal.toFixed(4),
            status: newBal <= 0.01 ? "paid" : "approved",
            updatedAt: new Date(),
          }).where(eq(financeVendorInvoicesTable.id, inv.id));
        }
      }
    }

    // 2. Replace the allocation rows.
    await tx.delete(financePaymentAllocationsTable)
      .where(eq(financePaymentAllocationsTable.paymentId, payment.id));

    for (const alloc of allocations) {
      await tx.insert(financePaymentAllocationsTable).values({
        tenantId,
        paymentId: payment.id,
        invoiceType: alloc.invoiceType,
        invoiceId: alloc.invoiceId,
        allocatedAmount: alloc.allocatedAmount,
      });

      // 3. Apply the new allocations to the invoice outstanding balances.
      const allocAmt = parseFloat(alloc.allocatedAmount);
      if (alloc.invoiceType === "customer_invoice") {
        const [inv] = await tx.select().from(financeCustomerInvoicesTable)
          .where(and(eq(financeCustomerInvoicesTable.id, alloc.invoiceId), eq(financeCustomerInvoicesTable.tenantId, tenantId))).limit(1);
        if (inv) {
          const newBal = Math.max(0, parseFloat(inv.outstanding) - allocAmt);
          await tx.update(financeCustomerInvoicesTable).set({
            outstanding: newBal.toFixed(4),
            status: newBal <= 0.01 ? "paid" : "issued",
            updatedAt: new Date(),
          }).where(eq(financeCustomerInvoicesTable.id, inv.id));
        }
      } else {
        const [inv] = await tx.select().from(financeVendorInvoicesTable)
          .where(and(eq(financeVendorInvoicesTable.id, alloc.invoiceId), eq(financeVendorInvoicesTable.tenantId, tenantId))).limit(1);
        if (inv) {
          const newBal = Math.max(0, parseFloat(inv.outstanding) - allocAmt);
          await tx.update(financeVendorInvoicesTable).set({
            outstanding: newBal.toFixed(4),
            status: newBal <= 0.01 ? "paid" : "approved",
            updatedAt: new Date(),
          }).where(eq(financeVendorInvoicesTable.id, inv.id));
        }
      }
    }

    return await tx.select().from(financePaymentAllocationsTable)
      .where(eq(financePaymentAllocationsTable.paymentId, payment.id));
  });

  void emitAuditEvent(tenantId, userId, "REALLOCATE", "payment", payment.id, "finance-service", "success", { allocations });
  res.json(result);
});
