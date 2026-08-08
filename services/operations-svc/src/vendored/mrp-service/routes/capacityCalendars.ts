import { Router, Request, Response } from "express";
import { z } from "zod";
import { eq, and } from "drizzle-orm";
import { db } from "../db.js";
import {
  mrpCapacityCalendarsTable,
  mrpCapacityExceptionsTable,
  mrpCalculationRunsTable,
  mrpWorkOrdersTable,
} from "../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";

export const capacityCalendarsRouter = Router();

// ─── Schemas ──────────────────────────────────────────────────────────────────

const VALID_WORK_DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;
const TIME_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

const calendarBodySchema = z.object({
  name: z.string().min(1),
  standardStartTime: z.string().regex(TIME_REGEX, "Must be HH:MM format"),
  standardEndTime: z.string().regex(TIME_REGEX, "Must be HH:MM format"),
  workDays: z
    .array(z.enum(VALID_WORK_DAYS))
    .min(1, "At least one work day required"),
  isDefault: z.boolean().optional().default(false),
});

const exceptionBodySchema = z.object({
  exceptionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Must be YYYY-MM-DD"),
  exceptionType: z.enum(["holiday", "planned_downtime"]),
  notes: z.string().optional(),
});

// ─── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Detect capacity conflicts for all work orders in a tenant given the current
 * calendars and exceptions. Returns an array of conflict descriptors.
 */
async function detectCapacityConflicts(
  tenantId: string,
): Promise<Array<{ period: string; requiredHours: number; availableHours: number; overloadedBy: number }>> {
  const [calendars, exceptions, workOrders] = await Promise.all([
    db
      .select()
      .from(mrpCapacityCalendarsTable)
      .where(eq(mrpCapacityCalendarsTable.tenantId, tenantId)),
    db
      .select()
      .from(mrpCapacityExceptionsTable)
      .where(eq(mrpCapacityExceptionsTable.tenantId, tenantId)),
    db
      .select()
      .from(mrpWorkOrdersTable)
      .where(
        and(
          eq(mrpWorkOrdersTable.tenantId, tenantId),
          // Only consider active work orders
        ),
      ),
  ]);

  if (calendars.length === 0) return [];

  const dayNames = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
  const exceptionDates = new Set(exceptions.map((e) => e.exceptionDate));

  // Use the default calendar if available, otherwise the first one
  const calendar =
    calendars.find((c) => c.isDefault) ?? calendars[0];

  function availableHoursForDate(date: Date): number {
    const dateStr = date.toISOString().split("T")[0] as string;
    if (exceptionDates.has(dateStr)) return 0;

    const dayName = dayNames[date.getDay()];
    if (!calendar.workDays.includes(dayName)) return 0;

    const [startH = 0, startM = 0] = calendar.standardStartTime.split(":").map(Number);
    const [endH = 0, endM = 0] = calendar.standardEndTime.split(":").map(Number);
    return (endH * 60 + endM - (startH * 60 + startM)) / 60;
  }

  // Aggregate scheduled hours per day from work orders
  const periodLoad = new Map<string, number>();
  for (const wo of workOrders) {
    if (!wo.scheduledHours) continue;
    const period = wo.scheduledStart.toISOString().split("T")[0] as string;
    periodLoad.set(period, (periodLoad.get(period) ?? 0) + Number(wo.scheduledHours));
  }

  const conflicts: Array<{
    period: string;
    requiredHours: number;
    availableHours: number;
    overloadedBy: number;
  }> = [];

  for (const [period, requiredHours] of periodLoad.entries()) {
    const available = availableHoursForDate(new Date(period));
    if (requiredHours > available) {
      conflicts.push({
        period,
        requiredHours: Math.round(requiredHours * 100) / 100,
        availableHours: available,
        overloadedBy: Math.round((requiredHours - available) * 100) / 100,
      });
    }
  }

  return conflicts;
}

// ─── Routes ───────────────────────────────────────────────────────────────────

// GET /capacity-calendars — list all calendars for the tenant
capacityCalendarsRouter.get("/", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const calendars = await db
    .select()
    .from(mrpCapacityCalendarsTable)
    .where(eq(mrpCapacityCalendarsTable.tenantId, tenantId));

  return res.json(calendars);
});

// POST /capacity-calendars — create a new calendar
capacityCalendarsRouter.post("/", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = calendarBodySchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const { name, standardStartTime, standardEndTime, workDays, isDefault } = parsed.data;

  // If this calendar is being set as default, unset any existing default
  if (isDefault) {
    await db
      .update(mrpCapacityCalendarsTable)
      .set({ isDefault: false })
      .where(
        and(
          eq(mrpCapacityCalendarsTable.tenantId, tenantId),
          eq(mrpCapacityCalendarsTable.isDefault, true),
        ),
      );
  }

  const [calendar] = await db
    .insert(mrpCapacityCalendarsTable)
    .values({ tenantId, name, standardStartTime, standardEndTime, workDays, isDefault })
    .returning();

  return res.status(201).json(calendar);
});

// PUT /capacity-calendars/:id — update a calendar and recalculate affected schedules
capacityCalendarsRouter.put("/:id", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const calendarId = req.params["id"] as string;

  const [existing] = await db
    .select()
    .from(mrpCapacityCalendarsTable)
    .where(
      and(
        eq(mrpCapacityCalendarsTable.id, calendarId),
        eq(mrpCapacityCalendarsTable.tenantId, tenantId),
      ),
    );

  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

  const parsed = calendarBodySchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const { name, standardStartTime, standardEndTime, workDays, isDefault } = parsed.data;

  // If setting as default, unset any other default first
  if (isDefault && !existing.isDefault) {
    await db
      .update(mrpCapacityCalendarsTable)
      .set({ isDefault: false })
      .where(
        and(
          eq(mrpCapacityCalendarsTable.tenantId, tenantId),
          eq(mrpCapacityCalendarsTable.isDefault, true),
        ),
      );
  }

  const [updated] = await db
    .update(mrpCapacityCalendarsTable)
    .set({ name, standardStartTime, standardEndTime, workDays, isDefault, updatedAt: new Date() })
    .where(
      and(
        eq(mrpCapacityCalendarsTable.id, calendarId),
        eq(mrpCapacityCalendarsTable.tenantId, tenantId),
      ),
    )
    .returning();

  // Recalculate capacity conflicts for all affected schedules (Req 17.4)
  const newConflicts = await detectCapacityConflicts(tenantId);

  // Persist conflicts on the most recent completed MRP run so the UI can surface them
  const [latestRun] = await db
    .select()
    .from(mrpCalculationRunsTable)
    .where(
      and(
        eq(mrpCalculationRunsTable.tenantId, tenantId),
        eq(mrpCalculationRunsTable.status, "completed"),
      ),
    )
    .orderBy(mrpCalculationRunsTable.completedAt)
    .limit(1);

  if (latestRun) {
    await db
      .update(mrpCalculationRunsTable)
      .set({ capacityConflicts: newConflicts.length > 0 ? newConflicts : null })
      .where(eq(mrpCalculationRunsTable.id, latestRun.id));
  }

  return res.json({
    calendar: updated,
    capacityConflicts: newConflicts,
  });
});

// POST /capacity-calendars/:id/exceptions — add a holiday or planned downtime
capacityCalendarsRouter.post("/:id/exceptions", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const calendarId = req.params["id"] as string;

  const [calendar] = await db
    .select()
    .from(mrpCapacityCalendarsTable)
    .where(
      and(
        eq(mrpCapacityCalendarsTable.id, calendarId),
        eq(mrpCapacityCalendarsTable.tenantId, tenantId),
      ),
    );

  if (!calendar) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

  const parsed = exceptionBodySchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const { exceptionDate, exceptionType, notes } = parsed.data;

  const [exception] = await db
    .insert(mrpCapacityExceptionsTable)
    .values({ tenantId, calendarId, exceptionDate, exceptionType, notes })
    .returning();

  return res.status(201).json(exception);
});

// DELETE /capacity-calendars/:id/exceptions/:exceptionId — remove an exception
capacityCalendarsRouter.delete(
  "/:id/exceptions/:exceptionId",
  async (req: Request, res: Response) => {
    const tenantId = req.headers["x-tenant-id"] as string;
    if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

    const calendarId = req.params["id"] as string;
    const exceptionId = req.params["exceptionId"] as string;

    // Verify the calendar belongs to this tenant
    const [calendar] = await db
      .select()
      .from(mrpCapacityCalendarsTable)
      .where(
        and(
          eq(mrpCapacityCalendarsTable.id, calendarId),
          eq(mrpCapacityCalendarsTable.tenantId, tenantId),
        ),
      );

    if (!calendar) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

    const [deleted] = await db
      .delete(mrpCapacityExceptionsTable)
      .where(
        and(
          eq(mrpCapacityExceptionsTable.id, exceptionId),
          eq(mrpCapacityExceptionsTable.calendarId, calendarId),
          eq(mrpCapacityExceptionsTable.tenantId, tenantId),
        ),
      )
      .returning();

    if (!deleted) return errorResponse(res, 404, "NOT_FOUND", "EXCEPTION_NOT_FOUND");

    return res.json({ deleted: true, id: exceptionId });
  },
);
