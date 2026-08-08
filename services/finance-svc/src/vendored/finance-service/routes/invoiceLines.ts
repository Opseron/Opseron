import { Router } from "express";
import { z } from "zod";
import { eq, and } from "drizzle-orm";
import { db } from "../db.js";
import {
  financeVendorInvoiceLinesTable,
  financeCustomerInvoiceLinesTable,
  financeVendorInvoicesTable,
  financeCustomerInvoicesTable,
} from "../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";

export const vendorInvoiceLinesRouter = Router({ mergeParams: true });
export const customerInvoiceLinesRouter = Router({ mergeParams: true });

function getTenantId(req: import("express").Request): string | null {
  const h = req.headers["x-tenant-id"];
  return !h || Array.isArray(h) ? null : h;
}

const lineSchema = z.object({
  description: z.string().min(1),
  quantity: z.string().regex(/^\d+(\.\d+)?$/).default("1"),
  unitPrice: z.string().regex(/^\d+(\.\d+)?$/),
  taxRateId: z.string().uuid().optional(),
  taxAmount: z.string().regex(/^\d+(\.\d+)?$/).default("0"),
  lineTotal: z.string().regex(/^\d+(\.\d+)?$/),
  accountId: z.string().uuid().optional(),
  analyticAccountId: z.string().uuid().optional(),
});

// ─── Vendor Invoice Lines ─────────────────────────────────────────────────────

// GET /vendor-invoices/:invoiceId/lines
vendorInvoiceLinesRouter.get("/", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }
  const { invoiceId } = req.params as { invoiceId: string };
  const lines = await db.select().from(financeVendorInvoiceLinesTable)
    .where(and(eq(financeVendorInvoiceLinesTable.vendorInvoiceId, invoiceId), eq(financeVendorInvoiceLinesTable.tenantId, tenantId)));
  res.json(lines);
});

// POST /vendor-invoices/:invoiceId/lines
vendorInvoiceLinesRouter.post("/", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }
  const { invoiceId } = req.params as { invoiceId: string };
  const [invoice] = await db.select().from(financeVendorInvoicesTable)
    .where(and(eq(financeVendorInvoicesTable.id, invoiceId), eq(financeVendorInvoicesTable.tenantId, tenantId))).limit(1);
  if (!invoice) { errorResponse(res, 404, "NOT_FOUND", "Vendor invoice not found"); return; }
  if (invoice.status !== "pending") { errorResponse(res, 409, "CONFLICT", "Lines can only be added to pending invoices"); return; }
  const parsed = lineSchema.safeParse(req.body);
  if (!parsed.success) { errorResponse(res, 422, "ERROR_422", "Validation failed"); return; }
  const [line] = await db.insert(financeVendorInvoiceLinesTable).values({ tenantId, vendorInvoiceId: invoiceId, ...parsed.data }).returning();
  res.status(201).json(line);
});

// DELETE /vendor-invoices/:invoiceId/lines/:lineId
vendorInvoiceLinesRouter.delete("/:lineId", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }
  const { invoiceId, lineId } = req.params as { invoiceId: string; lineId: string };
  await db.delete(financeVendorInvoiceLinesTable)
    .where(and(eq(financeVendorInvoiceLinesTable.id, lineId), eq(financeVendorInvoiceLinesTable.vendorInvoiceId, invoiceId), eq(financeVendorInvoiceLinesTable.tenantId, tenantId)));
  res.status(204).send();
});

// ─── Customer Invoice Lines ───────────────────────────────────────────────────

// GET /customer-invoices/:invoiceId/lines
customerInvoiceLinesRouter.get("/", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }
  const { invoiceId } = req.params as { invoiceId: string };
  const lines = await db.select().from(financeCustomerInvoiceLinesTable)
    .where(and(eq(financeCustomerInvoiceLinesTable.customerInvoiceId, invoiceId), eq(financeCustomerInvoiceLinesTable.tenantId, tenantId)));
  res.json(lines);
});

// POST /customer-invoices/:invoiceId/lines
customerInvoiceLinesRouter.post("/", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }
  const { invoiceId } = req.params as { invoiceId: string };
  const [invoice] = await db.select().from(financeCustomerInvoicesTable)
    .where(and(eq(financeCustomerInvoicesTable.id, invoiceId), eq(financeCustomerInvoicesTable.tenantId, tenantId))).limit(1);
  if (!invoice) { errorResponse(res, 404, "NOT_FOUND", "Customer invoice not found"); return; }
  if (invoice.status === "paid" || invoice.status === "voided") { errorResponse(res, 409, "CONFLICT", "Cannot add lines to a paid or voided invoice"); return; }
  const parsed = lineSchema.safeParse(req.body);
  if (!parsed.success) { errorResponse(res, 422, "ERROR_422", "Validation failed"); return; }
  const [line] = await db.insert(financeCustomerInvoiceLinesTable).values({ tenantId, customerInvoiceId: invoiceId, ...parsed.data }).returning();
  res.status(201).json(line);
});

// DELETE /customer-invoices/:invoiceId/lines/:lineId
customerInvoiceLinesRouter.delete("/:lineId", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }
  const { invoiceId, lineId } = req.params as { invoiceId: string; lineId: string };
  await db.delete(financeCustomerInvoiceLinesTable)
    .where(and(eq(financeCustomerInvoiceLinesTable.id, lineId), eq(financeCustomerInvoiceLinesTable.customerInvoiceId, invoiceId), eq(financeCustomerInvoiceLinesTable.tenantId, tenantId)));
  res.status(204).send();
});
