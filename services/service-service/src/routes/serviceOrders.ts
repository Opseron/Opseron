import { Router, Request, Response } from "express";
import { eq, and, desc, isNotNull } from "drizzle-orm";
import { db } from "../db.js";
import {
  serviceOrdersTable,
  insertServiceOrderSchema,
  updateServiceOrderSchema,
} from "../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";
import { nanoid } from "nanoid";
import {
  publishServiceOrderCreated,
  publishServiceOrderCompleted,
  publishServiceOrderSlaBreached,
} from "../events/serviceEventsProducer.js";

const router = Router();
const tid = (req: Request) => req.headers["x-tenant-id"] as string;

// GET /service-orders
router.get("/", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    const { status, priority, type, equipmentId, cursor, limit = "50" } = req.query as Record<string, string>;
    const limitNum = Math.min(200, Math.max(1, parseInt(limit ?? "50", 10) || 50));

    const validStatuses = ['draft','scheduled','in_progress','on_hold','completed','cancelled'];
    const statusMap: Record<string, string> = { open: 'scheduled', active: 'in_progress' };
    const resolvedStatus = status ? (statusMap[status] ?? (validStatuses.includes(status) ? status : undefined)) : undefined;

    const conditions = [eq(serviceOrdersTable.tenantId, tenantId)];
    if (resolvedStatus) conditions.push(eq(serviceOrdersTable.status, resolvedStatus as never));
    if (priority) conditions.push(eq(serviceOrdersTable.priority, priority as never));
    if (type) conditions.push(eq(serviceOrdersTable.type, type as never));
    if (equipmentId) conditions.push(eq(serviceOrdersTable.equipmentId, equipmentId));
    if (cursor) conditions.push(eq(serviceOrdersTable.id, cursor) as never);

    const rows = await db
      .select()
      .from(serviceOrdersTable)
      .where(and(...conditions))
      .orderBy(desc(serviceOrdersTable.createdAt))
      .limit(limitNum);

    const nextCursor = rows.length === limitNum ? (rows.at(-1)?.id ?? null) : null;
    res.json({ items: rows, nextCursor });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    errorResponse(res, 500, "INTERNAL_ERROR", msg);
  }
});

// GET /service-orders/sla-status (compat route for `/orders/sla-status`)
// Because this router is mounted at `/orders`, `GET /orders/:id` would otherwise
// treat `sla-status` as an `:id` and throw in UUID casting errors.
router.get("/sla-status", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    if (!tenantId) { res.json([]); return; }
    const now = new Date();

    const orders = await db.query.serviceOrdersTable.findMany({
      where: and(
        eq(serviceOrdersTable.tenantId, tenantId),
        isNotNull(serviceOrdersTable.slaDeadlineAt),
      ),
      orderBy: [desc(serviceOrdersTable.slaDeadlineAt)],
    });

    const activeOrders = orders.filter((o) => o.status !== "completed" && o.status !== "cancelled");

    const result = activeOrders.map((order) => {
      const deadline = order.slaDeadlineAt ? new Date(order.slaDeadlineAt) : null;
      const msRemaining = deadline ? deadline.getTime() - now.getTime() : null;
      const hoursRemaining = msRemaining != null ? msRemaining / (1000 * 60 * 60) : null;
      const breached = msRemaining != null && msRemaining < 0;
      const warning = !breached && hoursRemaining != null && hoursRemaining <= 2;

      return {
        ...order,
        slaStatus: breached ? "breached" : warning ? "warning" : "ok",
        hoursRemaining: hoursRemaining != null ? Math.round(hoursRemaining * 10) / 10 : null,
        breached,
        warning,
      };
    });

    res.json(result);
  } catch (err) {
    console.error("[service-service] /orders/sla-status error:", err);
    res.json([]);
  }
});

// GET /service-orders/:id
router.get("/:id", async (req: Request, res: Response) => {
  try {
    const row = await db.query.serviceOrdersTable.findFirst({
      where: and(
        eq(serviceOrdersTable.id, String(req.params["id"])),
        eq(serviceOrdersTable.tenantId, tid(req)),
      ),
    });
    if (!row) { errorResponse(res, 404, "NOT_FOUND", "Not found"); return; }
    res.json(row);
  } catch (e) {
    console.error("[service-service] GET /service-orders/:id error:", e);
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// POST /service-orders
router.post("/", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    const parsed = insertServiceOrderSchema.safeParse({ ...req.body, tenantId });
    if (!parsed.success) { errorResponse(res, 400, "VALIDATION_ERROR", "Validation error", parsed.error.flatten()); return; }

    const orderNumber = `SO-${nanoid(8).toUpperCase()}`;
    const [row] = await db.insert(serviceOrdersTable).values({ ...parsed.data, orderNumber }).returning();

    // Publish service_order.created event (fire-and-forget)
    if (row) {
      void publishServiceOrderCreated({
        tenantId,
        serviceOrderId: row.id,
        crmAccountId: row.crmAccountId ?? null,
        priority: row.priority,
      });
    }

    res.status(201).json(row);
  } catch (_e) {
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// PATCH /service-orders/:id
router.patch("/:id", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    const parsed = updateServiceOrderSchema.safeParse(req.body);
    if (!parsed.success) { errorResponse(res, 400, "VALIDATION_ERROR", "Validation error", parsed.error.flatten()); return; }

    const existing = await db.query.serviceOrdersTable.findFirst({
      where: and(eq(serviceOrdersTable.id, String(req.params["id"])), eq(serviceOrdersTable.tenantId, tenantId)),
    });
    if (!existing) { errorResponse(res, 404, "NOT_FOUND", "Not found"); return; }

    const updates: Record<string, unknown> = { ...parsed.data, updatedAt: new Date() };

    // Auto-set timestamps on status transitions
    if (parsed.data.status === "in_progress" && !existing.startedAt) updates["startedAt"] = new Date();
    if (parsed.data.status === "completed" && !existing.completedAt) updates["completedAt"] = new Date();

    const [row] = await db
      .update(serviceOrdersTable)
      .set(updates)
      .where(and(eq(serviceOrdersTable.id, String(req.params["id"])), eq(serviceOrdersTable.tenantId, tenantId)))
      .returning();

    // Publish Kafka events on status transitions (fire-and-forget)
    if (row) {
      const newStatus = parsed.data.status;
      const wasCompleted = newStatus === "completed" && existing.status !== "completed";

      if (wasCompleted) {
        void publishServiceOrderCompleted({
          tenantId,
          serviceOrderId: row.id,
          crmAccountId: row.crmAccountId ?? null,
          startedAt: row.startedAt ? new Date(row.startedAt) : null,
          completedAt: new Date(row.completedAt ?? Date.now()),
          slaDeadlineAt: row.slaDeadlineAt ? new Date(row.slaDeadlineAt) : null,
        });
      }

      // Detect SLA breach: active order whose deadline just passed (or was already past)
      const now = new Date();
      const isActive = row.status !== "completed" && row.status !== "cancelled";
      const slaBreached = isActive && row.slaDeadlineAt != null && new Date(row.slaDeadlineAt) < now;
      const wasNotBreachedBefore = existing.slaDeadlineAt == null || new Date(existing.slaDeadlineAt) >= now;
      if (slaBreached && wasNotBreachedBefore) {
        void publishServiceOrderSlaBreached({
          tenantId,
          serviceOrderId: row.id,
          crmAccountId: row.crmAccountId ?? null,
        });
      }
    }

    res.json(row);
  } catch (_e) {
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// DELETE /service-orders/:id
router.delete("/:id", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    const existing = await db.query.serviceOrdersTable.findFirst({
      where: and(eq(serviceOrdersTable.id, String(req.params["id"])), eq(serviceOrdersTable.tenantId, tenantId)),
    });
    if (!existing) { errorResponse(res, 404, "NOT_FOUND", "Not found"); return; }

    await db.delete(serviceOrdersTable).where(
      and(eq(serviceOrdersTable.id, String(req.params["id"])), eq(serviceOrdersTable.tenantId, tenantId)),
    );
    res.json({ success: true });
  } catch (_e) {
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

export default router;
