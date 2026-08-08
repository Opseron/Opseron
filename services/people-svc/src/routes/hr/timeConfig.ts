import { Router } from "express";
import { z } from "zod";
import { eq, and, gte, lte, sql } from "drizzle-orm";
import { db } from "../../db.js";
import { emitAuditEvent } from "../../../../shared/createService.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";
import {
  hrShiftsTable,
  hrEmployeeShiftAssignmentsTable,
  hrHolidaysTable,
  hrOvertimeRequestsTable,
  hrAttendanceCorrectionsTable,
  hrAttendanceTable,
} from "../../schema/hr/index.js";

export const timeConfigRouter = Router();

export function toDateOnly(v: string | null | undefined): string | null {
  if (!v) return null;
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return v;
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
}

const TIME_RE = /^\d{2}:\d{2}(:\d{2})?$/;

// ── Shifts (3.3.4) ──────────────────────────────────────────────────────────

const createShiftSchema = z.object({
  name: z.string().min(1),
  code: z.string().optional().nullable(),
  startTime: z.string().regex(TIME_RE, "startTime must be HH:MM or HH:MM:SS"),
  endTime: z.string().regex(TIME_RE, "endTime must be HH:MM or HH:MM:SS"),
  breakMinutes: z.number().int().min(0).optional(),
  isOvernight: z.boolean().optional(),
  weekdays: z.array(z.number().int().min(0).max(6)).optional(),
  branchId: z.string().uuid().optional().nullable(),
  isActive: z.boolean().optional(),
});

const updateShiftSchema = createShiftSchema.partial();

export function validateShiftTiming(data: { startTime: string; endTime: string; isOvernight: boolean }): string | null {
  if (data.isOvernight) {
    // Overnight shifts must cross midnight: end < start.
    if (data.endTime >= data.startTime) return "overnight shift endTime must be earlier than startTime (crosses midnight)";
  } else if (data.endTime <= data.startTime) {
    return "endTime must be later than startTime for a non-overnight shift";
  }
  return null;
}

timeConfigRouter.get("/shifts", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const rows = await db.select().from(hrShiftsTable).where(eq(hrShiftsTable.tenantId, tenantId));
  if (req.query["isActive"] !== undefined) {
    return res.json(rows.filter((r) => r.isActive === (req.query["isActive"] === "true")));
  }
  return res.json(rows);
});

timeConfigRouter.post("/shifts", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const parsed = createShiftSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  const isOvernight = parsed.data.isOvernight ?? false;
  const timingError = validateShiftTiming({ startTime: parsed.data.startTime, endTime: parsed.data.endTime, isOvernight });
  if (timingError) return errorResponse(res, 422, "VALIDATION_ERROR", timingError);
  const [shift] = await db.insert(hrShiftsTable).values({
    tenantId,
    name: parsed.data.name,
    code: parsed.data.code ?? null,
    startTime: parsed.data.startTime,
    endTime: parsed.data.endTime,
    breakMinutes: parsed.data.breakMinutes ?? 0,
    isOvernight,
    weekdays: parsed.data.weekdays ?? [1, 2, 3, 4, 5],
    branchId: parsed.data.branchId ?? null,
    isActive: parsed.data.isActive ?? true,
  }).returning();
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "CREATE", "shift", shift!.id, "hr-service", "success", { name: parsed.data.name, isOvernight });
  return res.status(201).json(shift);
});

timeConfigRouter.get("/shifts/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [shift] = await db.select().from(hrShiftsTable).where(and(eq(hrShiftsTable.id, req.params.id as string), eq(hrShiftsTable.tenantId, tenantId)));
  if (!shift) return errorResponse(res, 404, "NOT_FOUND", "Shift not found");
  return res.json(shift);
});

timeConfigRouter.patch("/shifts/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [existing] = await db.select().from(hrShiftsTable).where(and(eq(hrShiftsTable.id, req.params.id as string), eq(hrShiftsTable.tenantId, tenantId)));
  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "Shift not found");
  const parsed = updateShiftSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  const isOvernight = parsed.data.isOvernight ?? existing.isOvernight;
  const startTime = parsed.data.startTime ?? existing.startTime;
  const endTime = parsed.data.endTime ?? existing.endTime;
  const timingError = validateShiftTiming({ startTime, endTime, isOvernight });
  if (timingError) return errorResponse(res, 422, "VALIDATION_ERROR", timingError);
  const [updated] = await db.update(hrShiftsTable).set({ ...parsed.data, isOvernight, weekdays: parsed.data.weekdays ?? existing.weekdays }).where(eq(hrShiftsTable.id, existing.id)).returning();
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "UPDATE", "shift", existing.id, "hr-service", "success", { name: parsed.data.name ?? existing.name });
  return res.json(updated);
});

timeConfigRouter.delete("/shifts/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [existing] = await db.select().from(hrShiftsTable).where(and(eq(hrShiftsTable.id, req.params.id as string), eq(hrShiftsTable.tenantId, tenantId)));
  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "Shift not found");
  await db.delete(hrShiftsTable).where(eq(hrShiftsTable.id, existing.id));
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "DELETE", "shift", existing.id, "hr-service", "success", { name: existing.name });
  return res.status(200).json({ success: true });
});

// ── Employee shift assignments (3.3.4) ──────────────────────────────────────

const createShiftAssignmentSchema = z.object({
  shiftId: z.string().uuid(),
  effectiveFrom: z.string().optional().nullable(),
  effectiveTo: z.string().optional().nullable(),
});

timeConfigRouter.get("/employees/:employeeId/shift-assignments", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const rows = await db.select().from(hrEmployeeShiftAssignmentsTable).where(and(
    eq(hrEmployeeShiftAssignmentsTable.tenantId, tenantId),
    eq(hrEmployeeShiftAssignmentsTable.employeeId, req.params.employeeId as string),
  ));
  return res.json(rows);
});

timeConfigRouter.post("/employees/:employeeId/shift-assignments", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const parsed = createShiftAssignmentSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  const [assignment] = await db.insert(hrEmployeeShiftAssignmentsTable).values({
    tenantId,
    employeeId: req.params.employeeId as string,
    shiftId: parsed.data.shiftId,
    effectiveFrom: toDateOnly(parsed.data.effectiveFrom),
    effectiveTo: toDateOnly(parsed.data.effectiveTo),
  }).returning();
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "CREATE", "shift_assignment", assignment!.id, "hr-service", "success", { employeeId: req.params.employeeId as string, shiftId: parsed.data.shiftId });
  return res.status(201).json(assignment);
});

timeConfigRouter.delete("/shift-assignments/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [existing] = await db.select().from(hrEmployeeShiftAssignmentsTable).where(and(eq(hrEmployeeShiftAssignmentsTable.id, req.params.id as string), eq(hrEmployeeShiftAssignmentsTable.tenantId, tenantId)));
  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "Shift assignment not found");
  await db.delete(hrEmployeeShiftAssignmentsTable).where(eq(hrEmployeeShiftAssignmentsTable.id, existing.id));
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "DELETE", "shift_assignment", existing.id, "hr-service", "success", { employeeId: existing.employeeId });
  return res.status(200).json({ success: true });
});

// ── Holidays (3.3.4) ────────────────────────────────────────────────────────

const createHolidaySchema = z.object({
  name: z.string().min(1),
  holidayDate: z.string(),
  country: z.string().optional().nullable(),
  region: z.string().optional().nullable(),
  branchId: z.string().uuid().optional().nullable(),
  isRecurring: z.boolean().optional(),
});

const updateHolidaySchema = createHolidaySchema.partial();

timeConfigRouter.get("/holidays", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const conditions = [eq(hrHolidaysTable.tenantId, tenantId)] as Parameters<typeof and>;
  const year = req.query["year"] as string | undefined;
  const country = req.query["country"] as string | undefined;
  const region = req.query["region"] as string | undefined;
  if (year && /^\d{4}$/.test(year)) {
    conditions.push(gte(hrHolidaysTable.holidayDate, `${year}-01-01`));
    conditions.push(lte(hrHolidaysTable.holidayDate, `${year}-12-31`));
  }
  if (country) conditions.push(eq(hrHolidaysTable.country, country));
  if (region) conditions.push(eq(hrHolidaysTable.region, region));
  const rows = await db.select().from(hrHolidaysTable).where(and(...conditions));
  return res.json(rows);
});

timeConfigRouter.get("/holidays/upcoming", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const days = Math.max(1, Math.min(365, parseInt(String(req.query["days"] ?? "30"), 10) || 30));
  const today = new Date();
  const horizon = new Date(today);
  horizon.setDate(horizon.getDate() + days);
  const rows = await db.select().from(hrHolidaysTable).where(and(
    eq(hrHolidaysTable.tenantId, tenantId),
    gte(hrHolidaysTable.holidayDate, toDateOnly(today.toISOString())!),
    lte(hrHolidaysTable.holidayDate, toDateOnly(horizon.toISOString())!),
  )).orderBy(hrHolidaysTable.holidayDate);
  return res.json(rows);
});

timeConfigRouter.post("/holidays", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const parsed = createHolidaySchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  const holidayDate = toDateOnly(parsed.data.holidayDate);
  if (!holidayDate) return errorResponse(res, 422, "VALIDATION_ERROR", "holidayDate must be a valid date");
  const [holiday] = await db.insert(hrHolidaysTable).values({
    tenantId,
    name: parsed.data.name,
    holidayDate,
    country: parsed.data.country ?? null,
    region: parsed.data.region ?? null,
    branchId: parsed.data.branchId ?? null,
    isRecurring: parsed.data.isRecurring ?? false,
  }).returning();
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "CREATE", "holiday", holiday!.id, "hr-service", "success", { name: parsed.data.name, holidayDate });
  return res.status(201).json(holiday);
});

timeConfigRouter.get("/holidays/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [holiday] = await db.select().from(hrHolidaysTable).where(and(eq(hrHolidaysTable.id, req.params.id as string), eq(hrHolidaysTable.tenantId, tenantId)));
  if (!holiday) return errorResponse(res, 404, "NOT_FOUND", "Holiday not found");
  return res.json(holiday);
});

timeConfigRouter.patch("/holidays/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [existing] = await db.select().from(hrHolidaysTable).where(and(eq(hrHolidaysTable.id, req.params.id as string), eq(hrHolidaysTable.tenantId, tenantId)));
  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "Holiday not found");
  const parsed = updateHolidaySchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  const updateData: Record<string, unknown> = { ...parsed.data };
  if (parsed.data.holidayDate !== undefined) updateData["holidayDate"] = toDateOnly(parsed.data.holidayDate);
  const [updated] = await db.update(hrHolidaysTable).set(updateData).where(eq(hrHolidaysTable.id, existing.id)).returning();
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "UPDATE", "holiday", existing.id, "hr-service", "success", { name: parsed.data.name ?? existing.name });
  return res.json(updated);
});

timeConfigRouter.delete("/holidays/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [existing] = await db.select().from(hrHolidaysTable).where(and(eq(hrHolidaysTable.id, req.params.id as string), eq(hrHolidaysTable.tenantId, tenantId)));
  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "Holiday not found");
  await db.delete(hrHolidaysTable).where(eq(hrHolidaysTable.id, existing.id));
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "DELETE", "holiday", existing.id, "hr-service", "success", { name: existing.name });
  return res.status(200).json({ success: true });
});

// ── Overtime requests (3.3.4) ───────────────────────────────────────────────

const createOvertimeSchema = z.object({
  employeeId: z.string().uuid(),
  date: z.string(),
  hours: z.string().optional().nullable(),
  rateMultiplier: z.string().optional(),
  reason: z.string().optional().nullable(),
});

const updateOvertimeSchema = createOvertimeSchema.partial();

timeConfigRouter.get("/overtime-requests", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const conditions = [eq(hrOvertimeRequestsTable.tenantId, tenantId)] as Parameters<typeof and>;
  const employeeId = req.query["employeeId"] as string | undefined;
  const status = req.query["status"] as string | undefined;
  if (employeeId) conditions.push(eq(hrOvertimeRequestsTable.employeeId, employeeId));
  if (status) conditions.push(eq(hrOvertimeRequestsTable.status, status));
  const rows = await db.select().from(hrOvertimeRequestsTable).where(and(...conditions));
  return res.json(rows);
});

timeConfigRouter.post("/overtime-requests", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const parsed = createOvertimeSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  const overtimeDate = toDateOnly(parsed.data.date);
  if (!overtimeDate) return errorResponse(res, 422, "VALIDATION_ERROR", "Invalid date");
  const [ot] = await db.insert(hrOvertimeRequestsTable).values({
    tenantId,
    employeeId: parsed.data.employeeId,
    date: overtimeDate,
    hours: parsed.data.hours ?? null,
    rateMultiplier: parsed.data.rateMultiplier ?? "1.5",
    reason: parsed.data.reason ?? null,
  }).returning();
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "CREATE", "overtime_request", ot!.id, "hr-service", "success", { employeeId: parsed.data.employeeId, date: parsed.data.date, hours: parsed.data.hours ?? null });
  return res.status(201).json(ot);
});

timeConfigRouter.get("/overtime-requests/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [ot] = await db.select().from(hrOvertimeRequestsTable).where(and(eq(hrOvertimeRequestsTable.id, req.params.id as string), eq(hrOvertimeRequestsTable.tenantId, tenantId)));
  if (!ot) return errorResponse(res, 404, "NOT_FOUND", "Overtime request not found");
  return res.json(ot);
});

timeConfigRouter.patch("/overtime-requests/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [existing] = await db.select().from(hrOvertimeRequestsTable).where(and(eq(hrOvertimeRequestsTable.id, req.params.id as string), eq(hrOvertimeRequestsTable.tenantId, tenantId)));
  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "Overtime request not found");
  const parsed = updateOvertimeSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  const updateData: Record<string, unknown> = { ...parsed.data, updatedAt: new Date() };
  if (parsed.data.date !== undefined) updateData["date"] = toDateOnly(parsed.data.date);
  if (existing.status === "approved") {
    return errorResponse(res, 409, "ALREADY_APPROVED", "Approved overtime requests cannot be modified");
  }
  const [updated] = await db.update(hrOvertimeRequestsTable).set(updateData).where(eq(hrOvertimeRequestsTable.id, existing.id)).returning();
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "UPDATE", "overtime_request", existing.id, "hr-service", "success", { employeeId: existing.employeeId, hours: parsed.data.hours ?? existing.hours });
  return res.json(updated);
});

timeConfigRouter.post("/overtime-requests/:id/approve", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  const userId = req.headers["x-user-id"] as string | undefined;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [existing] = await db.select().from(hrOvertimeRequestsTable).where(and(eq(hrOvertimeRequestsTable.id, req.params.id as string), eq(hrOvertimeRequestsTable.tenantId, tenantId)));
  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "Overtime request not found");
  if (existing.status !== "pending") return errorResponse(res, 409, "INVALID_STATE", `Cannot approve overtime request in status ${existing.status}`);
  const [updated] = await db.update(hrOvertimeRequestsTable).set({ status: "approved", approvedById: userId ?? null, approvedAt: new Date(), updatedAt: new Date() }).where(eq(hrOvertimeRequestsTable.id, existing.id)).returning();
  // Write the overtime hours back onto the matching attendance row (if present).
  if (existing.hours != null) {
    const attRows = await db.select().from(hrAttendanceTable).where(and(
      eq(hrAttendanceTable.tenantId, tenantId),
      eq(hrAttendanceTable.employeeId, existing.employeeId),
      sql`${hrAttendanceTable.date}::date = ${toDateOnly(existing.date)}`,
    ));
    for (const att of attRows) {
      const current = parseFloat(att.overtimeHours ?? "0");
      const added = (current + parseFloat(existing.hours)).toFixed(2);
      await db.update(hrAttendanceTable).set({ overtimeHours: added }).where(eq(hrAttendanceTable.id, att.id));
    }
  }
  void emitAuditEvent(tenantId, userId ?? null, "APPROVE", "overtime_request", existing.id, "hr-service", "success", { employeeId: existing.employeeId, hours: existing.hours, date: existing.date });
  return res.json(updated);
});

timeConfigRouter.post("/overtime-requests/:id/reject", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  const userId = req.headers["x-user-id"] as string | undefined;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [existing] = await db.select().from(hrOvertimeRequestsTable).where(and(eq(hrOvertimeRequestsTable.id, req.params.id as string), eq(hrOvertimeRequestsTable.tenantId, tenantId)));
  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "Overtime request not found");
  if (existing.status !== "pending") return errorResponse(res, 409, "INVALID_STATE", `Cannot reject overtime request in status ${existing.status}`);
  const [updated] = await db.update(hrOvertimeRequestsTable).set({ status: "rejected", approvedById: userId ?? null, approvedAt: new Date(), updatedAt: new Date() }).where(eq(hrOvertimeRequestsTable.id, existing.id)).returning();
  void emitAuditEvent(tenantId, userId ?? null, "REJECT", "overtime_request", existing.id, "hr-service", "success", { employeeId: existing.employeeId });
  return res.json(updated);
});

// ── Attendance corrections (3.3.4) ──────────────────────────────────────────

const createAttendanceCorrectionSchema = z.object({
  attendanceId: z.string().uuid(),
  requestedBy: z.string().uuid().optional().nullable(),
  reason: z.string().optional().nullable(),
  oldValues: z.record(z.unknown()).optional(),
  newValues: z.record(z.unknown()).optional(),
});

const APPROVABLE_ATTENDANCE_KEYS = [
  "clockIn", "clockOut", "date", "totalHours", "status", "breakMinutes",
  "overtimeHours", "workType", "source", "latitude", "longitude", "shiftId", "notes",
] as const;

timeConfigRouter.get("/attendance-corrections", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const conditions = [eq(hrAttendanceCorrectionsTable.tenantId, tenantId)] as Parameters<typeof and>;
  const attendanceId = req.query["attendanceId"] as string | undefined;
  const status = req.query["status"] as string | undefined;
  if (attendanceId) conditions.push(eq(hrAttendanceCorrectionsTable.attendanceId, attendanceId));
  if (status) conditions.push(eq(hrAttendanceCorrectionsTable.status, status));
  const rows = await db.select().from(hrAttendanceCorrectionsTable).where(and(...conditions));
  return res.json(rows);
});

timeConfigRouter.post("/attendance-corrections", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const parsed = createAttendanceCorrectionSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  const [attendance] = await db.select().from(hrAttendanceTable).where(and(eq(hrAttendanceTable.id, parsed.data.attendanceId), eq(hrAttendanceTable.tenantId, tenantId)));
  if (!attendance) return errorResponse(res, 404, "NOT_FOUND", "Attendance record not found");
  const callerUserId = typeof req.headers["x-user-id"] === "string" ? req.headers["x-user-id"] : null;
  const [correction] = await db.insert(hrAttendanceCorrectionsTable).values({
    tenantId,
    attendanceId: parsed.data.attendanceId,
    employeeId: attendance.employeeId,
    requestedBy: parsed.data.requestedBy ?? callerUserId,
    reason: parsed.data.reason ?? null,
    oldValues: parsed.data.oldValues ?? {},
    newValues: parsed.data.newValues ?? {},
  }).returning();
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "CREATE", "attendance_correction", correction!.id, "hr-service", "success", { attendanceId: parsed.data.attendanceId, employeeId: attendance.employeeId });
  return res.status(201).json(correction);
});

timeConfigRouter.get("/attendance-corrections/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [correction] = await db.select().from(hrAttendanceCorrectionsTable).where(and(eq(hrAttendanceCorrectionsTable.id, req.params.id as string), eq(hrAttendanceCorrectionsTable.tenantId, tenantId)));
  if (!correction) return errorResponse(res, 404, "NOT_FOUND", "Attendance correction not found");
  return res.json(correction);
});

timeConfigRouter.post("/attendance-corrections/:id/approve", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  const userId = req.headers["x-user-id"] as string | undefined;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [existing] = await db.select().from(hrAttendanceCorrectionsTable).where(and(eq(hrAttendanceCorrectionsTable.id, req.params.id as string), eq(hrAttendanceCorrectionsTable.tenantId, tenantId)));
  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "Attendance correction not found");
  if (existing.status !== "pending") return errorResponse(res, 409, "INVALID_STATE", `Cannot approve correction in status ${existing.status}`);
  const newValues = (existing.newValues ?? {}) as Record<string, unknown>;
  const updateData: Record<string, unknown> = {};
  for (const key of APPROVABLE_ATTENDANCE_KEYS) {
    if (newValues[key] === undefined) continue;
    if (key === "clockIn" || key === "clockOut") {
      updateData[key] = typeof newValues[key] === "string" ? new Date(newValues[key] as string) : newValues[key];
    } else if (key === "latitude" || key === "longitude" || key === "totalHours" || key === "overtimeHours") {
      updateData[key] = typeof newValues[key] === "number" ? String(newValues[key]) : newValues[key];
    } else {
      updateData[key] = newValues[key];
    }
  }
  if (Object.keys(updateData).length > 0) {
    await db.update(hrAttendanceTable).set(updateData).where(and(eq(hrAttendanceTable.id, existing.attendanceId), eq(hrAttendanceTable.tenantId, tenantId)));
  }
  const [updated] = await db.update(hrAttendanceCorrectionsTable).set({ status: "approved", approvedById: userId ?? null, approvedAt: new Date(), updatedAt: new Date() }).where(eq(hrAttendanceCorrectionsTable.id, existing.id)).returning();
  void emitAuditEvent(tenantId, userId ?? null, "APPROVE", "attendance_correction", existing.id, "hr-service", "success", { attendanceId: existing.attendanceId, applied: updateData });
  return res.json(updated);
});

timeConfigRouter.post("/attendance-corrections/:id/reject", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  const userId = req.headers["x-user-id"] as string | undefined;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [existing] = await db.select().from(hrAttendanceCorrectionsTable).where(and(eq(hrAttendanceCorrectionsTable.id, req.params.id as string), eq(hrAttendanceCorrectionsTable.tenantId, tenantId)));
  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "Attendance correction not found");
  if (existing.status !== "pending") return errorResponse(res, 409, "INVALID_STATE", `Cannot reject correction in status ${existing.status}`);
  const [updated] = await db.update(hrAttendanceCorrectionsTable).set({ status: "rejected", approvedById: userId ?? null, approvedAt: new Date(), updatedAt: new Date() }).where(eq(hrAttendanceCorrectionsTable.id, existing.id)).returning();
  void emitAuditEvent(tenantId, userId ?? null, "REJECT", "attendance_correction", existing.id, "hr-service", "success", { attendanceId: existing.attendanceId });
  return res.json(updated);
});
