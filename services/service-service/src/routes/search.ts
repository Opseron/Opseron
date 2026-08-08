import { Router, Request, Response } from "express";
import { and, eq, ilike, or } from "drizzle-orm";
import { db } from "../db.js";
import { serviceOrdersTable, serviceEquipmentTable } from "../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";
import { hasModuleAccess } from "@Opseron/shared/middleware/requirePermission.js";

const router = Router();
const tid = (req: Request) => req.headers["x-tenant-id"] as string;

/* ── Global search — service orders + equipment ── */
router.get("/", async (req: Request, res: Response) => {
  try {
    if (req.headers["x-user-role"] !== "admin" && hasModuleAccess(req.headers["x-module-roles"] as string | undefined, "service") === false) { res.json([]); return; }
    const q = String(req.query["q"] ?? "").trim();
    const limit = Math.min(parseInt(String(req.query["limit"] ?? "5"), 10), 20);
    if (!q) { res.json([]); return; }
    const pattern = `%${q}%`;
    const tenantId = tid(req);

    const [orders, equipment] = await Promise.all([
      db
        .select()
        .from(serviceOrdersTable)
        .where(
          and(
            eq(serviceOrdersTable.tenantId, tenantId),
            or(
              ilike(serviceOrdersTable.title, pattern),
              ilike(serviceOrdersTable.orderNumber, pattern),
              ilike(serviceOrdersTable.customerName, pattern),
            ),
          ),
        )
        .limit(limit),
      db
        .select()
        .from(serviceEquipmentTable)
        .where(
          and(
            eq(serviceEquipmentTable.tenantId, tenantId),
            or(
              ilike(serviceEquipmentTable.name, pattern),
              ilike(serviceEquipmentTable.serialNumber, pattern),
              ilike(serviceEquipmentTable.model, pattern),
              ilike(serviceEquipmentTable.manufacturer, pattern),
            ),
          ),
        )
        .limit(limit),
    ]);

    const results = [
      ...orders.map(o => ({
        id: o.id,
        type: "service-order",
        title: o.title,
        subtitle: `${o.orderNumber} · ${o.customerName ?? ""}`.replace(/ · $/, ""),
        status: o.status,
        url: `/service/list/${o.id}/overview`,
      })),
      ...equipment.map(e => ({
        id: e.id,
        type: "equipment",
        title: e.name,
        subtitle: ([e.manufacturer, e.model].filter(Boolean).join(" ") || e.serialNumber) ?? undefined,
        status: e.status,
        url: `/service/equipment/${e.id}/overview`,
      })),
    ].slice(0, limit);

    res.json(results);
  } catch {
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

export default router;
