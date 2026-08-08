import { Router, Request, Response } from "express";
import { eq, and, desc, lte, gt, asc } from "drizzle-orm";
import { db } from "../db.js";
import {
  serviceMaintenanceSchedulesTable,
  serviceOrdersTable,
  insertMaintenanceScheduleSchema,
  updateMaintenanceScheduleSchema,
} from "../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";

const router = Router();
const tid = (req: Request) => req.headers["x-tenant-id"] as string;

// GET /maintenance-schedules
router.get("/", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    const { equipmentId, isActive, cursor, limit = "50" } = req.query as Record<string, string>;
    const limitNum = Math.min(200, Math.max(1, parseInt(limit ?? "50", 10) || 50));

    const conditions = [eq(serviceMaintenanceSchedulesTable.tenantId, tenantId)];
    if (equipmentId) conditions.push(eq(serviceMaintenanceSchedulesTable.equipmentId, equipmentId));
    if (isActive !== undefined) conditions.push(eq(serviceMaintenanceSchedulesTable.isActive, isActive === "true"));
    if (cursor) conditions.push(gt(serviceMaintenanceSchedulesTable.id, cursor));

    const rows = await db
      .select()
      .from(serviceMaintenanceSchedulesTable)
      .where(and(...conditions))
      .orderBy(asc(serviceMaintenanceSchedulesTable.id))
      .limit(limitNum);

    const nextCursor = rows.length === limitNum ? (rows.at(-1)?.id ?? null) : null;
    res.json({ items: rows, nextCursor });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    errorResponse(res, 500, "INTERNAL_ERROR", msg);
  }
});

// GET /maintenance-schedules/upcoming
// NOTE: This route is required because this router also has a catch-all `/:id`
// route, and Express would otherwise interpret `upcoming` as `:id` (UUID casting error).
router.get("/upcoming", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    if (!tenantId) { res.json([]); return; }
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
  } catch (err) {
    console.error("[service-service] /maintenance-schedules/upcoming error:", err);
    res.json([]);
  }
});

// GET /maintenance-schedules/:id
router.get("/:id", async (req: Request, res: Response) => {
  try {
    const row = await db.query.serviceMaintenanceSchedulesTable.findFirst({
      where: and(
        eq(serviceMaintenanceSchedulesTable.id, String(req.params["id"])),
        eq(serviceMaintenanceSchedulesTable.tenantId, tid(req)),
      ),
    });
    if (!row) { errorResponse(res, 404, "NOT_FOUND", "Not found"); return; }
    res.json(row);
  } catch (e) {
    console.error("[service-service] GET /maintenance-schedules/:id error:", e);
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// POST /maintenance-schedules
router.post("/", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    const parsed = insertMaintenanceScheduleSchema.safeParse({ ...req.body, tenantId });
    if (!parsed.success) { errorResponse(res, 400, "VALIDATION_ERROR", "Validation error", parsed.error.flatten()); return; }

    const [row] = await db.insert(serviceMaintenanceSchedulesTable).values(parsed.data).returning();
    res.status(201).json(row);
  } catch (_e) {
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// PATCH /maintenance-schedules/:id
router.patch("/:id", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    const parsed = updateMaintenanceScheduleSchema.safeParse(req.body);
    if (!parsed.success) { errorResponse(res, 400, "VALIDATION_ERROR", "Validation error", parsed.error.flatten()); return; }

    const existing = await db.query.serviceMaintenanceSchedulesTable.findFirst({
      where: and(
        eq(serviceMaintenanceSchedulesTable.id, String(req.params["id"])),
        eq(serviceMaintenanceSchedulesTable.tenantId, tenantId),
      ),
    });
    if (!existing) { errorResponse(res, 404, "NOT_FOUND", "Not found"); return; }

    const [row] = await db
      .update(serviceMaintenanceSchedulesTable)
      .set({ ...parsed.data, updatedAt: new Date() })
      .where(and(
        eq(serviceMaintenanceSchedulesTable.id, String(req.params["id"])),
        eq(serviceMaintenanceSchedulesTable.tenantId, tenantId),
      ))
      .returning();
    res.json(row);
  } catch (_e) {
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// DELETE /maintenance-schedules/:id
router.delete("/:id", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    const existing = await db.query.serviceMaintenanceSchedulesTable.findFirst({
      where: and(
        eq(serviceMaintenanceSchedulesTable.id, String(req.params["id"])),
        eq(serviceMaintenanceSchedulesTable.tenantId, tenantId),
      ),
    });
    if (!existing) { errorResponse(res, 404, "NOT_FOUND", "Not found"); return; }

    await db.delete(serviceMaintenanceSchedulesTable).where(
      and(
        eq(serviceMaintenanceSchedulesTable.id, String(req.params["id"])),
        eq(serviceMaintenanceSchedulesTable.tenantId, tenantId),
      ),
    );
    res.json({ success: true });
  } catch (_e) {
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// POST /maintenance-schedules/internal/process — called by job-service worker
router.post("/internal/process", async (req: Request, res: Response) => {
  try {
    const { tenantId } = req.body as { tenantId: string };
    if (!tenantId) { errorResponse(res, 400, "VALIDATION_ERROR", "tenantId required"); return; }

    const now = new Date();
    const due = await db.query.serviceMaintenanceSchedulesTable.findMany({
      where: and(
        eq(serviceMaintenanceSchedulesTable.tenantId, tenantId),
        eq(serviceMaintenanceSchedulesTable.isActive, true),
      ),
    });

    const dueSchedules = due.filter(s => s.nextRunAt && new Date(s.nextRunAt) <= now);
    const created: string[] = [];

    for (const schedule of dueSchedules) {
      // Import nanoid inline to avoid top-level import issues
      const { nanoid } = await import("nanoid");
      const orderNumber = `SO-${nanoid(8).toUpperCase()}`;

      const [order] = await db.insert(serviceOrdersTable).values({
        tenantId,
        orderNumber,
        title: `Scheduled Maintenance: ${schedule.name}`,
        description: schedule.description ?? undefined,
        type: "maintenance",
        status: "scheduled",
        priority: "medium",
        equipmentId: schedule.equipmentId,
        assignedTechnicianId: schedule.assignedTechnicianId ?? undefined,
        estimatedDurationMinutes: schedule.estimatedDurationMinutes,
        scheduledAt: now,
        maintenanceScheduleId: schedule.id,
      }).returning();

      // Advance nextRunAt based on frequency
      const nextRun = computeNextRun(now, schedule.frequency);
      await db.update(serviceMaintenanceSchedulesTable)
        .set({ lastRunAt: now, nextRunAt: nextRun, updatedAt: now })
        .where(eq(serviceMaintenanceSchedulesTable.id, schedule.id));

      created.push(order.id);
    }

    res.json({ processed: dueSchedules.length, created });
  } catch (_e) {
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

function computeNextRun(from: Date, frequency: string): Date {
  const d = new Date(from);
  switch (frequency) {
    case "daily":       d.setDate(d.getDate() + 1); break;
    case "weekly":      d.setDate(d.getDate() + 7); break;
    case "monthly":     d.setMonth(d.getMonth() + 1); break;
    case "quarterly":   d.setMonth(d.getMonth() + 3); break;
    case "semi_annual": d.setMonth(d.getMonth() + 6); break;
    case "annual":      d.setFullYear(d.getFullYear() + 1); break;
    default:            d.setMonth(d.getMonth() + 1);
  }
  return d;
}

export default router;
