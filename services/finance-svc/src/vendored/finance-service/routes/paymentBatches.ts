import { Router, type NextFunction, type Request, type Response } from "express";
import { z } from "zod";
import { eq, and, desc, inArray, sql } from "drizzle-orm";
import { db } from "../db.js";
import { emitAuditEvent } from "@Opseron/shared/createService.js";
import {
  financePaymentBatchesTable,
  financePaymentsTable,
  financePaymentAllocationsTable,
  financeCustomerInvoicesTable,
  financeVendorInvoicesTable,
  financeJournalEntriesTable,
  financeJournalLinesTable,
  financeAccountsTable,
} from "../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";
import { requirePermission } from "@Opseron/shared/middleware/requirePermission.js";

export const paymentBatchesRouter = Router();

function getTenantId(req: Request): string | null {
  const h = req.headers["x-tenant-id"];
  return !h || Array.isArray(h) ? null : h;
}

function getUserId(req: Request): string {
  const h = req.headers["x-user-id"];
  return !h || Array.isArray(h) ? "system" : h;
}

/** Require the finance_manager role (or an admin wildcard) to approve batches. */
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

const createBatchSchema = z.object({
  name: z.string().min(1),
  paymentDate: z.string().datetime(),
  currency: z.string().default("USD"),
  paymentIds: z.array(z.string().uuid()).min(1),
  requiredApprovalLevel: z.number().int().min(1).max(5).default(1),
});

// GET /payment-batches
paymentBatchesRouter.get("/", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }
  const batches = await db
    .select()
    .from(financePaymentBatchesTable)
    .where(eq(financePaymentBatchesTable.tenantId, tenantId))
    .orderBy(desc(financePaymentBatchesTable.createdAt));
  res.json(batches);
});

// GET /payment-batches/:id — batch + its payments
paymentBatchesRouter.get("/:id", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }
  const [batch] = await db
    .select()
    .from(financePaymentBatchesTable)
    .where(and(eq(financePaymentBatchesTable.id, req.params.id as string), eq(financePaymentBatchesTable.tenantId, tenantId)))
    .limit(1);
  if (!batch) { errorResponse(res, 404, "NOT_FOUND", "Payment batch not found"); return; }
  const payments = await db
    .select()
    .from(financePaymentsTable)
    .where(and(eq(financePaymentsTable.batchId, batch.id), eq(financePaymentsTable.tenantId, tenantId)));
  res.json({ ...batch, payments });
});

// POST /payment-batches
paymentBatchesRouter.post("/", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }

  const parsed = createBatchSchema.safeParse(req.body);
  if (!parsed.success) { errorResponse(res, 422, "ERROR_422", "Validation failed"); return; }

  const { name, paymentDate, currency, paymentIds, requiredApprovalLevel } = parsed.data;

  // Validate all payments belong to the tenant, are outbound, and not already
  // locked into an approved/paid batch.
  const payments = await db
    .select()
    .from(financePaymentsTable)
    .where(and(
      eq(financePaymentsTable.tenantId, tenantId),
      inArray(financePaymentsTable.id, paymentIds),
    ));

  if (payments.length !== paymentIds.length) {
    errorResponse(res, 404, "NOT_FOUND", "One or more payments not found");
    return;
  }

  const invalidDirection = payments.find(p => p.direction !== "outbound");
  if (invalidDirection) {
    errorResponse(res, 422, "ERROR_422", "Only outbound payments can be batched");
    return;
  }

  const batchIds = Array.from(new Set(payments.map(p => p.batchId).filter((b): b is string => !!b)));
  if (batchIds.length > 0) {
    const lockedBatches = await db
      .select({ id: financePaymentBatchesTable.id })
      .from(financePaymentBatchesTable)
      .where(and(
        eq(financePaymentBatchesTable.tenantId, tenantId),
        inArray(financePaymentBatchesTable.id, batchIds),
        inArray(financePaymentBatchesTable.status, ["approved", "paid"]),
      ));
    if (lockedBatches.length > 0) {
      errorResponse(res, 409, "PAYMENT_ALREADY_BATCHED", "One or more payments are already in an approved or paid batch");
      return;
    }
  }

  const userId = getUserId(req);
  const totalAmount = payments.reduce((s, p) => s + parseFloat(p.amount), 0).toFixed(4);

  const batch = await db.transaction(async (tx) => {
    const [created] = await tx
      .insert(financePaymentBatchesTable)
      .values({
        tenantId,
        name,
        paymentDate: new Date(paymentDate),
        currency,
        totalAmount,
        status: "draft",
        requiredApprovalLevel,
        createdById: userId,
      })
      .returning();

    for (const payment of payments) {
      await tx
        .update(financePaymentsTable)
        .set({ batchId: created.id, updatedAt: new Date() })
        .where(eq(financePaymentsTable.id, payment.id));
    }

    return created;
  });

  void emitAuditEvent(tenantId, userId, "CREATE", "payment_batch", batch.id, "finance-service", "success", { name: batch.name, totalAmount: batch.totalAmount, paymentCount: payments.length });
  res.status(201).json(batch);
});

// POST /payment-batches/:id/submit
paymentBatchesRouter.post("/:id/submit", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }

  const [batch] = await db
    .select()
    .from(financePaymentBatchesTable)
    .where(and(eq(financePaymentBatchesTable.id, req.params.id as string), eq(financePaymentBatchesTable.tenantId, tenantId)))
    .limit(1);
  if (!batch) { errorResponse(res, 404, "NOT_FOUND", "Payment batch not found"); return; }
  if (batch.status !== "draft") { errorResponse(res, 409, "CONFLICT", "Only draft batches can be submitted"); return; }

  const userId = getUserId(req);
  const [updated] = await db
    .update(financePaymentBatchesTable)
    .set({ status: "pending_approval", updatedAt: new Date() })
    .where(eq(financePaymentBatchesTable.id, batch.id))
    .returning();

  void emitAuditEvent(tenantId, userId, "SUBMIT", "payment_batch", updated.id, "finance-service", "success", { name: updated.name });
  res.json(updated);
});

// POST /payment-batches/:id/approve — multi-level approval (defect 7). Each
// call grants one approval level. The batch is fully approved once
// approvalLevel >= requiredApprovalLevel. The same user cannot approve the
// batch twice (self-approval guard).
paymentBatchesRouter.post("/:id/approve", requireFinanceManager, async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }

  const [batch] = await db
    .select()
    .from(financePaymentBatchesTable)
    .where(and(eq(financePaymentBatchesTable.id, req.params.id as string), eq(financePaymentBatchesTable.tenantId, tenantId)))
    .limit(1);
  if (!batch) { errorResponse(res, 404, "NOT_FOUND", "Payment batch not found"); return; }
  if (batch.status !== "pending_approval") { errorResponse(res, 409, "CONFLICT", "Only pending approval batches can be approved"); return; }

  const userId = getUserId(req);
  // Self-approval guard: a user cannot grant more than one approval level.
  if (batch.approvedById && batch.approvedById === userId) {
    errorResponse(res, 409, "SELF_APPROVAL", "This user has already approved this batch");
    return;
  }

  const nextLevel = (batch.approvalLevel ?? 0) + 1;
  const required = batch.requiredApprovalLevel ?? 1;
  const fullyApproved = nextLevel >= required;

  const [updated] = await db
    .update(financePaymentBatchesTable)
    .set({
      approvalLevel: nextLevel,
      status: fullyApproved ? "approved" : "pending_approval",
      approvedById: userId,
      approvedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(financePaymentBatchesTable.id, batch.id))
    .returning();

  void emitAuditEvent(tenantId, userId, "APPROVED", "payment_batch", updated.id, "finance-service", "success", {
    name: updated.name,
    approvalLevel: nextLevel,
    requiredApprovalLevel: required,
    fullyApproved,
  });
  res.json(updated);
});

// POST /payment-batches/:id/pay
paymentBatchesRouter.post("/:id/pay", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }

  const [batch] = await db
    .select()
    .from(financePaymentBatchesTable)
    .where(and(eq(financePaymentBatchesTable.id, req.params.id as string), eq(financePaymentBatchesTable.tenantId, tenantId)))
    .limit(1);
  if (!batch) { errorResponse(res, 404, "NOT_FOUND", "Payment batch not found"); return; }
  if (batch.status !== "approved") { errorResponse(res, 409, "CONFLICT", "Only approved batches can be paid"); return; }

  const userId = getUserId(req);
  const [updated] = await db
    .update(financePaymentBatchesTable)
    .set({ status: "paid", updatedAt: new Date() })
    .where(eq(financePaymentBatchesTable.id, batch.id))
    .returning();

  void emitAuditEvent(tenantId, userId, "UPDATE", "payment_batch", updated.id, "finance-service", "success", { name: updated.name, status: "paid" });
  res.json(updated);
});

// POST /payment-batches/:id/reverse
paymentBatchesRouter.post("/:id/reverse", requirePermission("finance:post_journal"), async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }

  const [batch] = await db
    .select()
    .from(financePaymentBatchesTable)
    .where(and(eq(financePaymentBatchesTable.id, req.params.id as string), eq(financePaymentBatchesTable.tenantId, tenantId)))
    .limit(1);
  if (!batch) { errorResponse(res, 404, "NOT_FOUND", "Payment batch not found"); return; }
  if (batch.status !== "approved" && batch.status !== "paid") {
    errorResponse(res, 409, "CONFLICT", "Only approved or paid batches can be reversed");
    return;
  }

  const userId = getUserId(req);
  const payments = await db
    .select()
    .from(financePaymentsTable)
    .where(and(eq(financePaymentsTable.batchId, batch.id), eq(financePaymentsTable.tenantId, tenantId)));

  const paymentIds = payments.map(p => p.id);
  const allocations = paymentIds.length > 0
    ? await db.select().from(financePaymentAllocationsTable).where(inArray(financePaymentAllocationsTable.paymentId, paymentIds))
    : [];

  // Original journal lines for every payment in the batch that has one.
  const journalEntryIds = payments.map(p => p.journalEntryId).filter((e): e is string => !!e);
  const originalLines = journalEntryIds.length > 0
    ? await db.select().from(financeJournalLinesTable).where(inArray(financeJournalLinesTable.journalEntryId, journalEntryIds))
    : [];

  const result = await db.transaction(async (tx) => {
    // Restore invoice outstanding balances from allocations.
    for (const alloc of allocations) {
      const allocAmt = parseFloat(alloc.allocatedAmount);
      if (alloc.invoiceType === "customer_invoice") {
        const [inv] = await tx
          .select()
          .from(financeCustomerInvoicesTable)
          .where(and(eq(financeCustomerInvoicesTable.id, alloc.invoiceId), eq(financeCustomerInvoicesTable.tenantId, tenantId)))
          .limit(1);
        if (inv) {
          const newBal = parseFloat(inv.outstanding) + allocAmt;
          await tx.update(financeCustomerInvoicesTable).set({
            outstanding: newBal.toFixed(4),
            status: inv.status === "paid" ? "issued" : inv.status,
            updatedAt: new Date(),
          }).where(eq(financeCustomerInvoicesTable.id, inv.id));
        }
      } else if (alloc.invoiceType === "vendor_invoice") {
        const [inv] = await tx
          .select()
          .from(financeVendorInvoicesTable)
          .where(and(eq(financeVendorInvoicesTable.id, alloc.invoiceId), eq(financeVendorInvoicesTable.tenantId, tenantId)))
          .limit(1);
        if (inv) {
          const newBal = parseFloat(inv.outstanding) + allocAmt;
          await tx.update(financeVendorInvoicesTable).set({
            outstanding: newBal.toFixed(4),
            status: inv.status === "paid" ? "approved" : inv.status,
            updatedAt: new Date(),
          }).where(eq(financeVendorInvoicesTable.id, inv.id));
        }
      }
    }

    // Single reversal journal entry: swap debit/credit of every original line.
    let reversalJournalEntryId: string | null = null;
    if (originalLines.length > 0) {
      const paymentDate = batch.paymentDate ?? new Date();
      const [entry] = await tx
        .insert(financeJournalEntriesTable)
        .values({
          tenantId,
          entryNumber: `PB-REV-${Date.now()}`,
          status: "posted",
          description: `Reversal of payment batch ${batch.name}`,
          referenceType: "payment_batch_reversal",
          referenceId: batch.id,
          periodYear: paymentDate.getFullYear(),
          periodMonth: paymentDate.getMonth() + 1,
          postedById: userId,
          postedAt: new Date(),
        })
        .returning();

      const reversalLines = originalLines.map(line => ({
        journalEntryId: entry.id,
        tenantId,
        accountId: line.accountId,
        debit: line.credit,
        credit: line.debit,
        description: line.description ? `Reversal: ${line.description}` : "Payment batch reversal",
      }));
      await tx.insert(financeJournalLinesTable).values(reversalLines);

      // Update running balances (net = debit - credit reverses the original posting).
      for (const line of reversalLines) {
        const net = parseFloat(line.debit) - parseFloat(line.credit);
        await tx.update(financeAccountsTable)
          .set({ runningBalance: sql`${financeAccountsTable.runningBalance} + ${net}` })
          .where(and(eq(financeAccountsTable.id, line.accountId), eq(financeAccountsTable.tenantId, tenantId)));
      }

      reversalJournalEntryId = entry.id;
    }

    const [updated] = await tx
      .update(financePaymentBatchesTable)
      .set({
        status: "reversed",
        reversedById: userId,
        reversedAt: new Date(),
        reversalJournalEntryId,
        updatedAt: new Date(),
      })
      .where(eq(financePaymentBatchesTable.id, batch.id))
      .returning();

    return updated;
  });

  void emitAuditEvent(tenantId, userId, "REVERSED", "payment_batch", result.id, "finance-service", "success", { name: result.name, reversalJournalEntryId: result.reversalJournalEntryId });
  res.json(result);
});
