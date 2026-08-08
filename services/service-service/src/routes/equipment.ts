import { Router, Request, Response } from "express";
import { eq, and, desc, lte, asc, inArray } from "drizzle-orm";
import { db } from "../db.js";
import {
  serviceEquipmentTable,
  serviceMaintenanceSchedulesTable,
  serviceOrdersTable,
  insertEquipmentSchema,
  updateEquipmentSchema,
} from "../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";

const router = Router();
const tid = (req: Request) => req.headers["x-tenant-id"] as string;

// GET /equipment
router.get("/", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    const { status, customerId, cursor, limit = "50" } = req.query as Record<string, string>;
    const limitNum = Math.min(200, Math.max(1, parseInt(limit ?? "50", 10) || 50));

    const conditions = [eq(serviceEquipmentTable.tenantId, tenantId)];
    if (status) conditions.push(eq(serviceEquipmentTable.status, status as never));
    if (customerId) conditions.push(eq(serviceEquipmentTable.customerId, customerId));
    if (cursor) conditions.push(asc(serviceEquipmentTable.id) && eq(serviceEquipmentTable.id, cursor) as never);

    const rows = await db
      .select()
      .from(serviceEquipmentTable)
      .where(and(...conditions))
      .orderBy(asc(serviceEquipmentTable.id))
      .limit(limitNum);

    const nextCursor = rows.length === limitNum ? (rows.at(-1)?.id ?? null) : null;
    res.json({ items: rows, nextCursor });
  } catch (_e) {
    res.json({ items: [], nextCursor: null });
  }
});

// GET /equipment/due-for-maintenance
// NOTE: This route must be declared before `GET /equipment/:id`, otherwise
// `due-for-maintenance` would be interpreted as an `:id` and cause UUID casting errors.
router.get("/due-for-maintenance", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id"); return; }

    const { limit = "8", days = "30" } = req.query as Record<string, string>;

    const limitNum = Math.max(1, Math.min(parseInt(limit, 10) || 8, 50));
    const daysNum = Math.max(1, Math.min(parseInt(days, 10) || 30, 365));

    const until = new Date();
    until.setDate(until.getDate() + daysNum);

    const schedules = await db.query.serviceMaintenanceSchedulesTable.findMany({
      where: and(
        eq(serviceMaintenanceSchedulesTable.tenantId, tenantId),
        eq(serviceMaintenanceSchedulesTable.isActive, true),
        lte(serviceMaintenanceSchedulesTable.nextRunAt, until),
      ),
      orderBy: [asc(serviceMaintenanceSchedulesTable.nextRunAt)],
    });

    const sliced = schedules.slice(0, limitNum);

    if (sliced.length === 0) {
      res.json([]);
      return;
    }

    const equipmentIds = [...new Set(sliced.map((s) => s.equipmentId))];

    const equipmentRows = await db.query.serviceEquipmentTable.findMany({
      where: and(
        eq(serviceEquipmentTable.tenantId, tenantId),
        inArray(serviceEquipmentTable.id, equipmentIds),
      ),
    });

    const equipmentById = new Map<string, (typeof equipmentRows)[number]>(
      equipmentRows.map((e) => [e.id, e]),
    );

    const items = sliced.map((s) => {
      const eqm = equipmentById.get(s.equipmentId);
      return {
        id: s.id,
        equipmentName: eqm?.name ?? "Unknown Equipment",
        name: s.name,
        serialNumber: eqm?.serialNumber,
        dueDate: s.nextRunAt,
        scheduledDate: s.nextRunAt,
        maintenanceType: s.frequency,
        type: s.frequency,
        maintenanceScheduleName: s.name,
      };
    });

    res.json(items);
  } catch (err) {
    console.error("[service-service] /equipment/due-for-maintenance error:", err);
    // Return empty array instead of 500 so dashboard widgets degrade gracefully
    res.json([]);
  }
});

// GET /equipment/:id
router.get("/:id", async (req: Request, res: Response) => {
  try {
    const row = await db.query.serviceEquipmentTable.findFirst({
      where: and(
        eq(serviceEquipmentTable.id, String(req.params["id"])),
        eq(serviceEquipmentTable.tenantId, tid(req)),
      ),
    });
    if (!row) { errorResponse(res, 404, "NOT_FOUND", "Not found"); return; }
    res.json(row);
  } catch (_e) {
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// GET /equipment/:id/service-history
router.get("/:id/service-history", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    const equipment = await db.query.serviceEquipmentTable.findFirst({
      where: and(eq(serviceEquipmentTable.id, String(req.params["id"])), eq(serviceEquipmentTable.tenantId, tenantId)),
    });
    if (!equipment) { errorResponse(res, 404, "NOT_FOUND", "Not found"); return; }

    const orders = await db.query.serviceOrdersTable.findMany({
      where: and(
        eq(serviceOrdersTable.equipmentId, String(req.params["id"])),
        eq(serviceOrdersTable.tenantId, tenantId),
      ),
      orderBy: [desc(serviceOrdersTable.createdAt)],
    });
    res.json(orders);
  } catch (_e) {
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// POST /equipment
router.post("/", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    const parsed = insertEquipmentSchema.safeParse({ ...req.body, tenantId });
    if (!parsed.success) { errorResponse(res, 400, "VALIDATION_ERROR", "Validation error", parsed.error.flatten()); return; }

    const [row] = await db.insert(serviceEquipmentTable).values(parsed.data).returning();
    res.status(201).json(row);
  } catch (_e) {
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// PATCH /equipment/:id
router.patch("/:id", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    const parsed = updateEquipmentSchema.safeParse(req.body);
    if (!parsed.success) { errorResponse(res, 400, "VALIDATION_ERROR", "Validation error", parsed.error.flatten()); return; }

    const existing = await db.query.serviceEquipmentTable.findFirst({
      where: and(eq(serviceEquipmentTable.id, String(req.params["id"])), eq(serviceEquipmentTable.tenantId, tenantId)),
    });
    if (!existing) { errorResponse(res, 404, "NOT_FOUND", "Not found"); return; }

    const [row] = await db
      .update(serviceEquipmentTable)
      .set({ ...parsed.data, updatedAt: new Date() })
      .where(and(eq(serviceEquipmentTable.id, String(req.params["id"])), eq(serviceEquipmentTable.tenantId, tenantId)))
      .returning();
    res.json(row);
  } catch (_e) {
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// DELETE /equipment/:id
router.delete("/:id", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    const existing = await db.query.serviceEquipmentTable.findFirst({
      where: and(eq(serviceEquipmentTable.id, String(req.params["id"])), eq(serviceEquipmentTable.tenantId, tenantId)),
    });
    if (!existing) { errorResponse(res, 404, "NOT_FOUND", "Not found"); return; }

    await db.delete(serviceEquipmentTable).where(
      and(eq(serviceEquipmentTable.id, String(req.params["id"])), eq(serviceEquipmentTable.tenantId, tenantId)),
    );
    res.json({ success: true });
  } catch (_e) {
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

export default router;
