import { Router, Request, Response } from "express";
import { and, eq, ilike, isNull, or } from "drizzle-orm";
import { db } from "../db.js";
import {
  financeAccountsTable,
  financeCustomerInvoicesTable,
  financeVendorInvoicesTable,
} from "../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";
import { hasModuleAccess } from "@Opseron/shared/middleware/requirePermission.js";

export const searchRouter = Router();

const tid = (req: Request) => req.headers["x-tenant-id"] as string;

searchRouter.get("/", async (req: Request, res: Response) => {
  try {
    if (req.headers["x-user-role"] !== "admin" && hasModuleAccess(req.headers["x-module-roles"] as string | undefined, "finance") === false) { res.json([]); return; }
    const q = String(req.query["q"] ?? "").trim();
    const limit = Math.min(parseInt(String(req.query["limit"] ?? "5"), 10), 20);
    if (!q) { res.json([]); return; }
    const pattern = `%${q}%`;
    const tenantId = tid(req);
    const branchId = req.headers["x-branch-id"] as string | undefined;
    const custInvoiceConditions = [eq(financeCustomerInvoicesTable.tenantId, tenantId)] as Parameters<typeof and>;
    if (branchId) custInvoiceConditions.push(or(eq(financeCustomerInvoicesTable.branchId, branchId), isNull(financeCustomerInvoicesTable.branchId)));
    custInvoiceConditions.push(ilike(financeCustomerInvoicesTable.invoiceNumber, pattern));
    const vendInvoiceConditions = [eq(financeVendorInvoicesTable.tenantId, tenantId)] as Parameters<typeof and>;
    if (branchId) vendInvoiceConditions.push(or(eq(financeVendorInvoicesTable.branchId, branchId), isNull(financeVendorInvoicesTable.branchId)));
    vendInvoiceConditions.push(ilike(financeVendorInvoicesTable.invoiceNumber, pattern));

    const [accounts, custInvoices, vendInvoices] = await Promise.all([
      db.select().from(financeAccountsTable)
        .where(and(eq(financeAccountsTable.tenantId, tenantId), or(ilike(financeAccountsTable.name, pattern), ilike(financeAccountsTable.code, pattern))))
        .limit(limit),
      db.select().from(financeCustomerInvoicesTable)
        .where(and(...custInvoiceConditions))
        .limit(limit),
      db.select().from(financeVendorInvoicesTable)
        .where(and(...vendInvoiceConditions))
        .limit(limit),
    ]);

    const results = [
      ...accounts.map(a => ({
        id: a.id, type: "finance-account", title: `${a.code} — ${a.name}`,
        subtitle: a.type, status: a.isActive ? "active" : "inactive",
        url: `/finance/ledger?account=${a.id}`,
      })),
      ...custInvoices.map(i => ({
        id: i.id, type: "invoice", title: `Invoice ${i.invoiceNumber}`,
        subtitle: `AR · ${i.currency} ${i.total}`, status: i.status,
        url: `/finance/invoices/${i.id}/overview`,
      })),
      ...vendInvoices.map(i => ({
        id: i.id, type: "invoice", title: `Bill ${i.invoiceNumber}`,
        subtitle: `AP · ${i.currency} ${i.total}`, status: i.status,
        url: `/finance/payable`,
      })),
    ].slice(0, limit);

    res.json(results);
  } catch { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});
