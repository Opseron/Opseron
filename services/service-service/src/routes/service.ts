import { Router, Request, Response } from "express";
import { eq, and, desc, lte, isNotNull } from "drizzle-orm";
import { db } from "../db.js";
import {
  serviceOrdersTable,
  serviceMaintenanceSchedulesTable,
  serviceTechnicianAssignmentsTable,
  serviceDispatchEventsTable,
} from "../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";

const router = Router();
const tid = (req: Request) => req.headers["x-tenant-id"] as string;

// ── GET /service/orders/sla-status ────────────────────────────────────────────
// Returns open orders with SLA deadline, time remaining, and breach status
router.get("/orders/sla-status", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    const now = new Date();

    const orders = await db.query.serviceOrdersTable.findMany({
      where: and(
        eq(serviceOrdersTable.tenantId, tenantId),
        isNotNull(serviceOrdersTable.slaDeadlineAt),
      ),
      orderBy: [desc(serviceOrdersTable.slaDeadlineAt)],
    });

    const activeOrders = orders.filter(o => o.status !== "completed" && o.status !== "cancelled");

    const result = activeOrders.map(order => {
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
  } catch (e) {
    console.error("[service-service] /orders/sla-status error:", e);
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// ── GET /service/technicians/utilization ──────────────────────────────────────
// Returns per-technician assignment counts and utilization rate
router.get("/technicians/utilization", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);

    const assignments = await db.query.serviceTechnicianAssignmentsTable.findMany({
      where: eq(serviceTechnicianAssignmentsTable.tenantId, tenantId),
      orderBy: [desc(serviceTechnicianAssignmentsTable.assignedAt)],
    });

    // Group by technician
    const techMap = new Map<string, {
      technicianId: string;
      technicianName: string;
      total: number;
      active: number;
      completed: number;
    }>();

    for (const a of assignments) {
      const existing = techMap.get(a.technicianId) ?? {
        technicianId: a.technicianId,
        technicianName: a.technicianName,
        total: 0,
        active: 0,
        completed: 0,
      };
      existing.total++;
      if (a.completedAt) existing.completed++;
      else existing.active++;
      techMap.set(a.technicianId, existing);
    }

    const technicians = [...techMap.values()].map(t => ({
      ...t,
      utilizationRate: t.total > 0 ? Math.round((t.active / Math.max(t.total, 1)) * 100) : 0,
    }));

    // Overall utilization rate
    const totalActive = technicians.reduce((s, t) => s + t.active, 0);
    const totalAll = technicians.reduce((s, t) => s + t.total, 0);
    const rate = totalAll > 0 ? Math.round((totalActive / totalAll) * 100) : 0;

    res.json({ rate, technicians });
  } catch (e) {
    console.error("[service-service] /technicians/utilization error:", e);
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// ── POST /service/orders/:id/dispatch ─────────────────────────────────────────
// Dispatch a service order to a technician and record the event
router.post("/orders/:id/dispatch", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    const orderId = String(req.params["id"]);
    const { technicianId, message } = req.body as { technicianId?: string; message?: string };

    const order = await db.query.serviceOrdersTable.findFirst({
      where: and(eq(serviceOrdersTable.id, orderId), eq(serviceOrdersTable.tenantId, tenantId)),
    });
    if (!order) { errorResponse(res, 404, "NOT_FOUND", "Service order not found"); return; }

    // Update order status to scheduled if still draft
    if (order.status === "draft") {
      await db.update(serviceOrdersTable)
        .set({ status: "scheduled", updatedAt: new Date() })
        .where(and(eq(serviceOrdersTable.id, orderId), eq(serviceOrdersTable.tenantId, tenantId)));
    }

    // Record dispatch event
    const [event] = await db.insert(serviceDispatchEventsTable).values({
      tenantId,
      serviceOrderId: orderId,
      technicianId: technicianId ?? order.assignedTechnicianId ?? undefined,
      eventType: "dispatched",
      message: message ?? `Order ${order.orderNumber} dispatched`,
      dispatchedBy: req.headers["x-user-id"] as string | undefined,
    }).returning();

    // In a real system, emit push notification to notification-service here
    // await notificationService.send({ technicianId, type: "dispatch", orderId });

    res.json({ success: true, event });
  } catch (e) {
    console.error("[service-service] /orders/:id/dispatch error:", e);
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// ── GET /service/maintenance-schedules/upcoming ───────────────────────────────
// Returns upcoming maintenance events for calendar view
router.get("/maintenance-schedules/upcoming", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    const { days = "30" } = req.query as Record<string, string>;
    const until = new Date();
    until.setDate(until.getDate() + Number(days));

    const schedules = await db.query.serviceMaintenanceSchedulesTable.findMany({
      where: and(
        eq(serviceMaintenanceSchedulesTable.tenantId, tenantId),
        eq(serviceMaintenanceSchedulesTable.isActive, true),
        lte(serviceMaintenanceSchedulesTable.nextRunAt, until),
      ),
      orderBy: [desc(serviceMaintenanceSchedulesTable.nextRunAt)],
    });

    res.json(schedules);
  } catch (e) {
    console.error("[service-service] /maintenance-schedules/upcoming error:", e);
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// ── GET /service/orders/:id/dispatch-events ───────────────────────────────────
router.get("/orders/:id/dispatch-events", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    const orderId = String(req.params["id"]);
    const events = await db.query.serviceDispatchEventsTable.findMany({
      where: and(
        eq(serviceDispatchEventsTable.serviceOrderId, orderId),
        eq(serviceDispatchEventsTable.tenantId, tenantId),
      ),
      orderBy: [desc(serviceDispatchEventsTable.occurredAt)],
    });
    res.json(events);
  } catch (e) {
    console.error("[service-service] /orders/:id/dispatch-events error:", e);
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

export default router;
