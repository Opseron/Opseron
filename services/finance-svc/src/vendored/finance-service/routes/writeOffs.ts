import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { eq, and, desc, sql } from "drizzle-orm";
import { db } from "../db.js";
import { emitAuditEvent } from "@Opseron/shared/createService.js";
import {
  financeCustomerWriteOffsTable,
  financeCustomerInvoicesTable,
  financeJournalEntriesTable,
  financeJournalLinesTable,
  financeAccountsTable,
} from "../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";

export const writeOffsRouter = Router();

function getTenantId(req: Request): string | null {
  const h = req.headers["x-tenant-id"];
  return !h || Array.isArray(h) ? null : h;
}

function getUserId(req: Request): string {
  const h = req.headers["x-user-id"];
  return !h || Array.isArray(h) ? "system" : h;
}

const writeOffSchema = z.object({
  amount: z.string().regex(/^\d+(\.\d+)?$/, "Must be a numeric string"),
  reason: z.string().optional(),
  glAccountId: z.string().uuid().optional(),
  arControlAccountId: z.string().uuid().optional(),
});

// GET /write-offs
writeOffsRouter.get("/", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }
  const writeOffs = await db
    .select()
    .from(financeCustomerWriteOffsTable)
    .where(eq(financeCustomerWriteOffsTable.tenantId, tenantId))
    .orderBy(desc(financeCustomerWriteOffsTable.createdAt));
  res.json(writeOffs);
});

// POST /write-offs/customer-invoices/:invoiceId/write-off
writeOffsRouter.post("/customer-invoices/:invoiceId/write-off", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }

  const parsed = writeOffSchema.safeParse(req.body);
  if (!parsed.success) { errorResponse(res, 422, "ERROR_422", "Validation failed"); return; }

  const { invoiceId } = req.params;
  const { amount, reason, glAccountId, arControlAccountId } = parsed.data;
  const amountFloat = parseFloat(amount);

  const [invoice] = await db
    .select()
    .from(financeCustomerInvoicesTable)
    .where(and(eq(financeCustomerInvoicesTable.id, invoiceId as string), eq(financeCustomerInvoicesTable.tenantId, tenantId)))
    .limit(1);
  if (!invoice) { errorResponse(res, 404, "NOT_FOUND", "Customer invoice not found"); return; }
  if (invoice.status === "paid") { errorResponse(res, 409, "CONFLICT", "Cannot write off a paid invoice"); return; }
  if (amountFloat > parseFloat(invoice.outstanding) + 0.01) {
    errorResponse(res, 409, "EXCEEDS_OUTSTANDING", "Write-off amount exceeds invoice outstanding balance");
    return;
  }

  const userId = getUserId(req);
  const invoiceDate = new Date(invoice.invoiceDate);

  const result = await db.transaction(async (tx) => {
    const [writeOff] = await tx
      .insert(financeCustomerWriteOffsTable)
      .values({
        tenantId,
        customerInvoiceId: invoice.id,
        amount,
        reason,
        glAccountId,
        writtenOffById: userId,
      })
      .returning();

    let journalEntryId: string | null = null;
    let journalEntry: (typeof financeJournalEntriesTable.$inferSelect) | null = null;

    if (glAccountId && arControlAccountId) {
      const [entry] = await tx
        .insert(financeJournalEntriesTable)
        .values({
          tenantId,
          entryNumber: `WO-${Date.now()}`,
          status: "posted",
          description: `Write-off for customer invoice ${invoice.invoiceNumber}${reason ? `: ${reason}` : ""}`,
          referenceType: "write_off",
          referenceId: invoice.id,
          periodYear: invoiceDate.getFullYear(),
          periodMonth: invoiceDate.getMonth() + 1,
          postedById: userId,
          postedAt: new Date(),
        })
        .returning();

      await tx.insert(financeJournalLinesTable).values([
        {
          journalEntryId: entry.id,
          tenantId,
          accountId: glAccountId,
          debit: amount,
          credit: "0",
          description: `Bad debt write-off for ${invoice.invoiceNumber}`,
        },
        {
          journalEntryId: entry.id,
          tenantId,
          accountId: arControlAccountId,
          debit: "0",
          credit: amount,
          description: `AR reduction for write-off ${invoice.invoiceNumber}`,
        },
      ]);

      await tx.update(financeAccountsTable)
        .set({ runningBalance: sql`${financeAccountsTable.runningBalance} + ${amountFloat}` })
        .where(and(eq(financeAccountsTable.id, glAccountId), eq(financeAccountsTable.tenantId, tenantId)));
      await tx.update(financeAccountsTable)
        .set({ runningBalance: sql`${financeAccountsTable.runningBalance} - ${amountFloat}` })
        .where(and(eq(financeAccountsTable.id, arControlAccountId), eq(financeAccountsTable.tenantId, tenantId)));

      await tx.update(financeCustomerWriteOffsTable)
        .set({ journalEntryId: entry.id })
        .where(eq(financeCustomerWriteOffsTable.id, writeOff.id));

      journalEntryId = entry.id;
      journalEntry = entry;
    }

    const newBalance = parseFloat(invoice.outstanding) - amountFloat;
    const newStatus = newBalance <= 0.01 ? "paid" : invoice.status === "voided" ? invoice.status : "issued";
    const [updatedInvoice] = await tx
      .update(financeCustomerInvoicesTable)
      .set({
        outstanding: Math.max(0, newBalance).toFixed(4),
        status: newStatus,
        updatedAt: new Date(),
      })
      .where(eq(financeCustomerInvoicesTable.id, invoice.id))
      .returning();

    return {
      writeOff: { ...writeOff, journalEntryId },
      invoice: updatedInvoice,
      journalEntry,
    };
  });

  void emitAuditEvent(tenantId, userId, "WRITE_OFF", "customer_invoice", invoice.id, "finance-service", "success", { amount, reason, writeOffId: result.writeOff.id });
  res.status(201).json(result);
});
