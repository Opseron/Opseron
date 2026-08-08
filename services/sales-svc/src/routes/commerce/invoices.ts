import { Router, Request, Response } from "express";
import { z } from "zod";
import { eq, and } from "drizzle-orm";
import { db } from "../../db.js";
import { commerceInvoicesTable, commerceOrdersTable } from "../../schema/index.js";
import { publishInvoiceCreated, publishInvoicePaid } from "../../kafka/producer.js";
import { randomUUID } from "crypto";
import { errorResponse } from "@Opseron/shared/errorResponse.js";
import { emitAuditEvent } from "@Opseron/shared/createService.js";

export const invoicesRouter = Router();

const createInvoiceSchema = z.object({
  orderId: z.string().uuid().optional(),
  contractId: z.string().uuid().optional(),
  invoiceDate: z.string().datetime(),
  dueDate: z.string().datetime().optional(),
  currency: z.string().default("USD"),
  total: z.string().regex(/^\d+(\.\d{1,2})?$/),
});

const creditNoteSchema = z.object({
  total: z.string().regex(/^\d+(\.\d{1,2})?$/),
  reason: z.string().optional(),
});

const paymentSchema = z.object({
  amount: z.string().regex(/^\d+(\.\d{1,2})?$/),
  paymentMethod: z.string().optional(),
});

function generateInvoiceNumber(tenantId: string): string {
  const ts = Date.now().toString(36).toUpperCase();
  const suffix = tenantId.slice(0, 4).toUpperCase();
  return `INV-${suffix}-${ts}`;
}

// GET /invoices
invoicesRouter.get("/", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const invoices = await db
    .select()
    .from(commerceInvoicesTable)
    .where(eq(commerceInvoicesTable.tenantId, tenantId));

  return res.json(invoices);
});

// POST /invoices — generate invoice from confirmed Sales_Order
invoicesRouter.post("/", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = createInvoiceSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  // If orderId provided, verify order belongs to tenant and is confirmed
  let orderCustomerId: string | undefined;
  if (parsed.data.orderId) {
    const [order] = await db
      .select()
      .from(commerceOrdersTable)
      .where(
        and(
          eq(commerceOrdersTable.id, parsed.data.orderId),
          eq(commerceOrdersTable.tenantId, tenantId),
        ),
      );
    if (!order) return errorResponse(res, 404, "NOT_FOUND", "ORDER_NOT_FOUND");
    if (order.status !== "confirmed") {
      return errorResponse(res, 422, "ERROR_422", "Order must be confirmed to generate invoice");
    }
    orderCustomerId = order.customerId ?? undefined;
  }

  const invoiceNumber = generateInvoiceNumber(tenantId);

  const [invoice] = await db
    .insert(commerceInvoicesTable)
    .values({
      ...parsed.data,
      tenantId,
      invoiceNumber,
      invoiceDate: new Date(parsed.data.invoiceDate),
      dueDate: parsed.data.dueDate ? new Date(parsed.data.dueDate) : undefined,
      outstandingBalance: parsed.data.total,
    })
    .returning();

  // Publish commerce.invoice_created to Kafka invoices topic (REQ-BE-03)
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "CREATE", "commerce_invoice", invoice!.id, "commerce-service", "success", { invoiceNumber: invoice!.invoiceNumber, total: invoice!.total });
  void publishInvoiceCreated({
    eventId: randomUUID(),
    tenantId,
    commerceInvoiceId: invoice!.id,
    accountId: orderCustomerId,
    orderId: parsed.data.orderId,
    total: parsed.data.total,
    currency: parsed.data.currency ?? "USD",
    dueDate: parsed.data.dueDate,
  });

  return res.status(201).json(invoice);
});

// POST /invoices/:id/pay
invoicesRouter.post("/:id/pay", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = paymentSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const [invoice] = await db
    .select()
    .from(commerceInvoicesTable)
    .where(
      and(
        eq(commerceInvoicesTable.id, req.params.id as string),
        eq(commerceInvoicesTable.tenantId, tenantId),
      ),
    );

  if (!invoice) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  if (invoice.status === "paid") {
    return errorResponse(res, 422, "ERROR_422", "Invoice is already paid");
  }

  const [updated] = await db
    .update(commerceInvoicesTable)
    .set({
      status: "paid",
      outstandingBalance: "0",
      paidAt: new Date(),
      paymentMethod: parsed.data.paymentMethod,
      updatedAt: new Date(),
    })
    .where(eq(commerceInvoicesTable.id, invoice.id))
    .returning();

  // Publish invoice.paid so the notification handler fires and the finance
  // AR mirror marks its invoice paid (P3.6.1 gap 4). Previously the direct-pay
  // route bypassed the event bus entirely.
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "PAID", "commerce_invoice", invoice.id, "commerce-service", "success", { invoiceNumber: invoice.invoiceNumber, total: invoice.total });
  void publishInvoicePaid({
    eventId: randomUUID(),
    tenantId,
    id: invoice.id,
    invoiceId: invoice.id,
    invoiceNumber: invoice.invoiceNumber,
    orderId: invoice.orderId ?? undefined,
    total: invoice.total,
    currency: invoice.currency ?? "USD",
    paidAt: new Date().toISOString(),
  });

  return res.json(updated);
});

// POST /invoices/:id/credit-notes
invoicesRouter.post("/:id/credit-notes", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = creditNoteSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const [original] = await db
    .select()
    .from(commerceInvoicesTable)
    .where(
      and(
        eq(commerceInvoicesTable.id, req.params.id as string),
        eq(commerceInvoicesTable.tenantId, tenantId),
      ),
    );

  if (!original) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

  const creditNumber = generateInvoiceNumber(tenantId).replace("INV-", "CN-");

  const [creditNote] = await db
    .insert(commerceInvoicesTable)
    .values({
      tenantId,
      creditNoteForId: original.id,
      invoiceNumber: creditNumber,
      invoiceDate: new Date(),
      currency: original.currency,
      total: parsed.data.total,
      outstandingBalance: "0",
      status: "credit_note",
    })
    .returning();

  return res.status(201).json(creditNote);
});
