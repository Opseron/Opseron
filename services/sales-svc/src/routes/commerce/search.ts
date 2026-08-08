import { Router, Request, Response } from "express";
import { and, eq, ilike, isNull, or } from "drizzle-orm";
import { db } from "../../db.js";
import { commerceOrdersTable, commerceContractsTable } from "../../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";
import { hasModuleAccess } from "@Opseron/shared/middleware/requirePermission.js";

export const searchRouter = Router();

const tid = (req: Request) => req.headers["x-tenant-id"] as string;

/* ── Global search — orders + contracts ── */
searchRouter.get("/", async (req: Request, res: Response) => {
  try {
    if (req.headers["x-user-role"] !== "admin" && hasModuleAccess(req.headers["x-module-roles"] as string | undefined, "commerce") === false) { res.json([]); return; }
    const q = String(req.query["q"] ?? "").trim();
    const limit = Math.min(parseInt(String(req.query["limit"] ?? "5"), 10), 20);
    if (!q) { res.json([]); return; }
    const pattern = `%${q}%`;
    const tenantId = tid(req);
    const branchId = req.headers["x-branch-id"] as string | undefined;
    const orderConditions = [eq(commerceOrdersTable.tenantId, tenantId)] as Parameters<typeof and>;
    if (branchId) orderConditions.push(or(eq(commerceOrdersTable.branchId, branchId), isNull(commerceOrdersTable.branchId)));
    orderConditions.push(or(ilike(commerceOrdersTable.orderNumber, pattern)));
    const contractConditions = [eq(commerceContractsTable.tenantId, tenantId)] as Parameters<typeof and>;
    if (branchId) contractConditions.push(or(eq(commerceContractsTable.branchId, branchId), isNull(commerceContractsTable.branchId)));
    contractConditions.push(or(ilike(commerceContractsTable.paymentTerms, pattern)));

    const [orders, contracts] = await Promise.all([
      db
        .select()
        .from(commerceOrdersTable)
        .where(and(...orderConditions))
        .limit(limit),
      db
        .select()
        .from(commerceContractsTable)
        .where(and(...contractConditions))
        .limit(limit),
    ]);

    const results = [
      ...orders.map(o => ({
        id: o.id,
        type: "order",
        title: `Order ${o.orderNumber}`,
        subtitle: `${o.currency} ${o.total} · ${o.status}`,
        status: o.status,
        url: `/commerce/orders/${o.id}/overview`,
      })),
      ...contracts.map(c => ({
        id: c.id,
        type: "contract",
        title: `Contract ${c.id.slice(0, 8)}`,
        subtitle: [c.value, c.billingFrequency].filter(Boolean).join(" · ") || undefined,
        status: c.status,
        url: `/commerce/contracts/${c.id}/overview`,
      })),
    ].slice(0, limit);

    res.json(results);
  } catch {
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});
