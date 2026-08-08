import { Router } from "express";
import type { Request, Response } from "express";
import { z } from "zod";
import { eq, and, gte, lte } from "drizzle-orm";
import { db } from "../../db.js";
import { emitAuditEvent } from "../../../../shared/createService.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";
import {
  hrLeaveRequestsTable,
  hrLeaveBalancesTable,
  hrAttendanceTable,
  hrEmployeesTable,
  hrLeaveTypesTable,
  hrLeaveApprovalsTable,
  hrLeaveBlackoutPeriodsTable,
  hrHolidaysTable,
  hrTimesheetsTable,
  hrAttendanceCorrectionsTable,
} from "../../schema/hr/index.js";
import { publishHoursApproved, publishLeaveApproved } from "../../kafka/producer.js";

export const timeManagementRouter = Router();

export const VALID_LEAVE_TYPES = ["annual", "sick", "maternity", "paternity", "unpaid", "custom"] as const;
type LeaveTypeValue = (typeof VALID_LEAVE_TYPES)[number];

export function isLeaveTypeValue(v: string): v is LeaveTypeValue {
  return (VALID_LEAVE_TYPES as readonly string[]).includes(v);
}

// ── Shared helpers ──────────────────────────────────────────────────────────

export function utcDateStr(v: string | Date): string {
  const d = typeof v === "string" ? new Date(v) : v;
  if (Number.isNaN(d.getTime())) return v as string;
  return d.toISOString().slice(0, 10);
}

function validDate(v: string): boolean {
  return !Number.isNaN(new Date(v).getTime());
}

/** Manager/HR roles that may act on behalf of another employee. */
const MANAGER_ROLES = new Set(["manager", "admin", "super_admin", "hr_manager"]);
function isManager(req: Request): boolean {
  const role = req.headers["x-user-role"] as string | undefined;
  return !!role && MANAGER_ROLES.has(role);
}

/**
 * Self-service employee scoping: when x-user-id is present, the caller's linked
 * hr_employees.user_id resolves the acting employee. An explicit employeeId is
 * only honored for manager/HR roles. Returns null when it cannot be resolved.
 */
async function resolveSelfEmployeeId(req: Request, explicitEmployeeId?: string | undefined): Promise<string | null> {
  if (explicitEmployeeId) {
    if (!isManager(req)) return null;
    return explicitEmployeeId;
  }
  const userId = req.headers["x-user-id"] as string | undefined;
  if (!userId) return null;
  const [emp] = await db.select().from(hrEmployeesTable).where(eq(hrEmployeesTable.userId, userId)).limit(1);
  return emp?.id ?? null;
}

/**
 * Leave-type resolution: matches the leave type by code/name in hr_leave_types,
 * falling back to the hr_leave_type enum value (backward compat). Custom codes
 * that map to no enum value resolve to "custom".
 */
async function resolveLeaveType(
  tenantId: string,
  input: string,
): Promise<{ value: LeaveTypeValue; config: (typeof hrLeaveTypesTable.$inferSelect) | null }> {
  const types = await db.select().from(hrLeaveTypesTable).where(eq(hrLeaveTypesTable.tenantId, tenantId));
  const needle = input.trim().toLowerCase();
  const match = types.find(
    (t) => t.code.toLowerCase() === needle || t.name.toLowerCase() === needle,
  );
  if (match) {
    const cat = match.category;
    return { value: isLeaveTypeValue(cat) ? cat : "custom", config: match };
  }
  if (isLeaveTypeValue(input)) return { value: input, config: null };
  return { value: "custom", config: null };
}

/** Working days (Mon–Fri) between start and end inclusive, excluding holidays.
 *  Pure — extracted for Wave 2 QA tests. */
export function countWorkingDays(start: Date, end: Date, holidays: ReadonlySet<string> = new Set()): number {
  const sU = Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate());
  const eU = Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), end.getUTCDate());
  let count = 0;
  for (let t = sU; t <= eU; t += 86400000) {
    const day = new Date(t);
    const dow = day.getUTCDay();
    if (dow === 0 || dow === 6) continue;
    if (!holidays.has(day.toISOString().slice(0, 10))) count++;
  }
  return count;
}

/** Working days (Mon–Fri) between start and end inclusive, excluding holidays. */
async function computeLeaveWorkingDays(tenantId: string, start: Date, end: Date): Promise<number> {
  const startStr = utcDateStr(start);
  const endStr = utcDateStr(end);
  const holidays = await db.select({ d: hrHolidaysTable.holidayDate }).from(hrHolidaysTable).where(and(
    eq(hrHolidaysTable.tenantId, tenantId),
    gte(hrHolidaysTable.holidayDate, startStr),
    lte(hrHolidaysTable.holidayDate, endStr),
  ));
  const holidaySet = new Set(holidays.map((h) => h.d));
  return countWorkingDays(start, end, holidaySet);
}

/** Rejects leave creation that overlaps an active blackout for the employee's branch/department. */
async function findOverlappingBlackout(
  tenantId: string,
  employeeId: string,
  startStr: string,
  endStr: string,
): Promise<{ name: string } | null> {
  const [emp] = await db.select().from(hrEmployeesTable).where(and(eq(hrEmployeesTable.id, employeeId), eq(hrEmployeesTable.tenantId, tenantId)));
  const blackouts = await db.select().from(hrLeaveBlackoutPeriodsTable).where(and(
    eq(hrLeaveBlackoutPeriodsTable.tenantId, tenantId),
    eq(hrLeaveBlackoutPeriodsTable.isActive, true),
    lte(hrLeaveBlackoutPeriodsTable.startDate, endStr),
    gte(hrLeaveBlackoutPeriodsTable.endDate, startStr),
  ));
  const overlapping = blackouts.find((bp) => {
    const branchOk = !emp?.branchId || bp.branchId == null || bp.branchId === emp.branchId;
    const deptOk = !emp?.departmentId || bp.departmentId == null || bp.departmentId === emp.departmentId;
    return branchOk && deptOk;
  });
  return overlapping ? { name: overlapping.name } : null;
}

// ── Leave requests (3.3.5) ──────────────────────────────────────────────────

const createLeaveRequestSchema = z.object({
  employeeId: z.string().uuid(),
  leaveType: z.string().min(1),
  startDate: z.string().min(1),
  endDate: z.string().min(1),
  durationDays: z.string().optional(),
  reason: z.string().optional().nullable(),
});

timeManagementRouter.get("/leave-requests", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const conditions = [eq(hrLeaveRequestsTable.tenantId, tenantId)] as Parameters<typeof and>;
  const employeeId = req.query["employeeId"] as string | undefined;
  const status = req.query["status"] as string | undefined;
  if (employeeId) conditions.push(eq(hrLeaveRequestsTable.employeeId, employeeId));
  if (status) conditions.push(eq(hrLeaveRequestsTable.status, status as "pending" | "approved" | "rejected" | "cancelled"));
  const rows = await db.select().from(hrLeaveRequestsTable).where(and(...conditions));
  return res.json(rows);
});

timeManagementRouter.post("/leave-requests", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const parsed = createLeaveRequestSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  const { employeeId, leaveType, startDate, endDate, durationDays, reason } = parsed.data;
  if (!validDate(startDate) || !validDate(endDate)) return errorResponse(res, 422, "VALIDATION_ERROR", "Invalid startDate/endDate");
  const start = new Date(startDate);
  const end = new Date(endDate);
  if (start > end) return errorResponse(res, 422, "VALIDATION_ERROR", "startDate must not be after endDate");

  // Resolve configurable leave type (code/name → hr_leave_types, fallback to enum).
  const { value: resolvedLeaveType, config } = await resolveLeaveType(tenantId, leaveType);
  const requiredApprovalLevel = config?.approvalLevels ?? 1;

  // Blackout enforcement (tenant + employee branch/department).
  const startStr = utcDateStr(start);
  const endStr = utcDateStr(end);
  const blackout = await findOverlappingBlackout(tenantId, employeeId, startStr, endStr);
  if (blackout) return errorResponse(res, 409, "BLACKOUT_PERIOD", `Leave overlaps blackout period: ${blackout.name}`);

  // Holiday-aware duration: if not provided, count working days excluding holidays + weekends.
  let days = durationDays;
  if (days === undefined) {
    days = String(await computeLeaveWorkingDays(tenantId, start, end));
  }
  const requestedDays = parseFloat(days);
  if (!Number.isFinite(requestedDays) || requestedDays <= 0) {
    return errorResponse(res, 422, "VALIDATION_ERROR", "durationDays must be a positive number");
  }

  // Balance check — skipped for unpaid leave (no entitlement deducted).
  const currentYear = start.getFullYear();
  const isUnpaid = resolvedLeaveType === "unpaid" || config?.category === "unpaid";
  if (!isUnpaid) {
    const [balance] = await db.select().from(hrLeaveBalancesTable).where(and(
      eq(hrLeaveBalancesTable.tenantId, tenantId),
      eq(hrLeaveBalancesTable.employeeId, employeeId),
      eq(hrLeaveBalancesTable.leaveType, resolvedLeaveType),
      eq(hrLeaveBalancesTable.year, currentYear),
    ));
    const availableBalance = parseFloat(balance?.balanceDays ?? "0");
    if (requestedDays > availableBalance) {
      return errorResponse(res, 422, "INSUFFICIENT_BALANCE", `Requested ${requestedDays} days but only ${availableBalance} days available`);
    }
  }

  const [leaveRequest] = await db.insert(hrLeaveRequestsTable).values({
    tenantId,
    employeeId,
    leaveType: resolvedLeaveType,
    startDate: start,
    endDate: end,
    durationDays: days,
    reason: reason ?? null,
    status: "pending",
    requiredApprovalLevel,
  }).returning();
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "CREATE", "leave_request", leaveRequest!.id, "hr-service", "success", { employeeId, leaveType: resolvedLeaveType, durationDays: days, status: "pending", requiredApprovalLevel });
  return res.status(201).json(leaveRequest);
});

// Employee-scoped leave routes used by the frontend EmployeeLeave tab.
timeManagementRouter.get("/employees/:employeeId/leave-requests", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const rows = await db.select().from(hrLeaveRequestsTable).where(and(eq(hrLeaveRequestsTable.tenantId, tenantId), eq(hrLeaveRequestsTable.employeeId, req.params.employeeId as string)));
  return res.json(rows);
});

timeManagementRouter.get("/employees/:employeeId/leave-balances", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const rows = await db.select().from(hrLeaveBalancesTable).where(and(eq(hrLeaveBalancesTable.tenantId, tenantId), eq(hrLeaveBalancesTable.employeeId, req.params.employeeId as string)));
  const approved = await db.select().from(hrLeaveRequestsTable).where(and(eq(hrLeaveRequestsTable.tenantId, tenantId), eq(hrLeaveRequestsTable.employeeId, req.params.employeeId as string), eq(hrLeaveRequestsTable.status, "approved")));
  const usedByType = new Map<string, number>();
  for (const r of approved) { const t = r.leaveType; usedByType.set(t, (usedByType.get(t) ?? 0) + parseFloat(r.durationDays)); }
  return res.json(rows.map(b => {
    const used = usedByType.get(b.leaveType) ?? 0;
    const balance = parseFloat(b.balanceDays);
    return { leaveType: b.leaveType, year: b.year, balance, used, total: balance + used };
  }));
});

// Balance override (manager-only). Upserts on the (tenant, employee, leaveType, year) unique key.
const overrideBalanceSchema = z.object({
  leaveType: z.string().min(1),
  balanceDays: z.string().min(1),
  year: z.number().int().min(2000).max(2100),
  reason: z.string().optional().nullable(),
});

timeManagementRouter.post("/employees/:employeeId/leave-balances/override", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  const userId = req.headers["x-user-id"] as string | undefined;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  if (!isManager(req)) return errorResponse(res, 403, "FORBIDDEN", "Manager or HR role required to override leave balances");
  const parsed = overrideBalanceSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  const { value: resolvedLeaveType } = await resolveLeaveType(tenantId, parsed.data.leaveType);
  const employeeId = req.params.employeeId as string;
  const [existing] = await db.select().from(hrLeaveBalancesTable).where(and(
    eq(hrLeaveBalancesTable.tenantId, tenantId),
    eq(hrLeaveBalancesTable.employeeId, employeeId),
    eq(hrLeaveBalancesTable.leaveType, resolvedLeaveType),
    eq(hrLeaveBalancesTable.year, parsed.data.year),
  ));
  let result;
  if (existing) {
    [result] = await db.update(hrLeaveBalancesTable).set({ balanceDays: parsed.data.balanceDays }).where(eq(hrLeaveBalancesTable.id, existing.id)).returning();
  } else {
    [result] = await db.insert(hrLeaveBalancesTable).values({
      tenantId, employeeId, leaveType: resolvedLeaveType,
      balanceDays: parsed.data.balanceDays, year: parsed.data.year,
    }).returning();
  }
  void emitAuditEvent(tenantId, userId ?? null, "BALANCE_OVERRIDE", "leave_balance", result!.id, "hr-service", "success", { employeeId, leaveType: resolvedLeaveType, balanceDays: parsed.data.balanceDays, year: parsed.data.year, reason: parsed.data.reason ?? null });
  return res.status(200).json(result);
});

// Top-level leave balances with carry-over computed on read.
timeManagementRouter.get("/leave-balances", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const employeeId = req.query["employeeId"] as string | undefined;
  const year = req.query["year"] ? parseInt(String(req.query["year"]), 10) : new Date().getFullYear();
  const conditions = [eq(hrLeaveBalancesTable.tenantId, tenantId), eq(hrLeaveBalancesTable.year, year)] as Parameters<typeof and>;
  if (employeeId) conditions.push(eq(hrLeaveBalancesTable.employeeId, employeeId));
  const rows = await db.select().from(hrLeaveBalancesTable).where(and(...conditions));

  // Approved usage per (employee, leaveType).
  const approvedConds = [eq(hrLeaveRequestsTable.tenantId, tenantId), eq(hrLeaveRequestsTable.status, "approved")] as Parameters<typeof and>;
  if (employeeId) approvedConds.push(eq(hrLeaveRequestsTable.employeeId, employeeId));
  const approved = await db.select().from(hrLeaveRequestsTable).where(and(...approvedConds));
  const usedByEmpType = new Map<string, number>();
  for (const r of approved) {
    if (r.startDate.getFullYear() !== year) continue;
    const key = `${r.employeeId}:${r.leaveType}`;
    usedByEmpType.set(key, (usedByEmpType.get(key) ?? 0) + parseFloat(r.durationDays));
  }

  // Carry-over: for a new year, if no balance row exists for (employee, leaveType, year),
  // carry up to carry_over_max_days from the prior year's balance (computed on read, no write).
  const types = await db.select().from(hrLeaveTypesTable).where(eq(hrLeaveTypesTable.tenantId, tenantId));
  const carryOverMap = new Map<string, number | null>();
  for (const t of types) {
    const max = t.carryOverMaxDays != null ? parseFloat(t.carryOverMaxDays) : null;
    carryOverMap.set(t.code.toLowerCase(), max);
    carryOverMap.set(t.category, max);
  }
  const employeesInScope = employeeId ? [employeeId] : [...new Set(rows.map((r) => r.employeeId))];
  const entries: Array<Record<string, unknown>> = [];
  for (const b of rows) {
    const used = usedByEmpType.get(`${b.employeeId}:${b.leaveType}`) ?? 0;
    const balance = parseFloat(b.balanceDays);
    entries.push({ employeeId: b.employeeId, leaveType: b.leaveType, year: b.year, balance, used, total: balance + used, carriedOver: false });
  }
  if (employeesInScope.length > 0) {
    const inScope = new Set(employeesInScope);
    const priorRows = await db.select().from(hrLeaveBalancesTable).where(and(
      eq(hrLeaveBalancesTable.tenantId, tenantId),
      eq(hrLeaveBalancesTable.year, year - 1),
    ));
    for (const p of priorRows) {
      if (!inScope.has(p.employeeId)) continue;
      const exists = rows.some((r) => r.employeeId === p.employeeId && r.leaveType === p.leaveType);
      if (exists) continue;
      const max = carryOverMap.get(p.leaveType.toLowerCase()) ?? carryOverMap.get(p.leaveType) ?? null;
      const carry = max != null ? Math.min(parseFloat(p.balanceDays), max) : parseFloat(p.balanceDays);
      entries.push({ employeeId: p.employeeId, leaveType: p.leaveType, year, balance: carry, used: 0, total: carry, carriedOver: true, carryOverFromYear: year - 1 });
    }
  }
  return res.json(entries);
});

// ── Multi-level leave approval (3.3.5) ──────────────────────────────────────

const approveLeaveRequestSchema = z.object({
  status: z.enum(["approved", "rejected", "cancelled"]),
  comment: z.string().optional().nullable(),
});

async function cancelLeaveRequest(
  res: Response,
  tenantId: string,
  userId: string | null,
  leaveRequestId: string,
): Promise<void> {
  const [existing] = await db.select().from(hrLeaveRequestsTable).where(and(eq(hrLeaveRequestsTable.id, leaveRequestId), eq(hrLeaveRequestsTable.tenantId, tenantId)));
  if (!existing) { errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND"); return; }
  if (existing.status !== "pending" && existing.status !== "approved") {
    errorResponse(res, 409, "CANNOT_CANCEL", `Cannot cancel request in status ${existing.status}`);
    return;
  }
  const balanceRestored = existing.status === "approved";
  if (balanceRestored) {
    const year = existing.startDate.getFullYear();
    const [balance] = await db.select().from(hrLeaveBalancesTable).where(and(
      eq(hrLeaveBalancesTable.tenantId, tenantId),
      eq(hrLeaveBalancesTable.employeeId, existing.employeeId),
      eq(hrLeaveBalancesTable.leaveType, existing.leaveType),
      eq(hrLeaveBalancesTable.year, year),
    ));
    if (balance) {
      const newBalance = (parseFloat(balance.balanceDays) + parseFloat(existing.durationDays)).toFixed(2);
      await db.update(hrLeaveBalancesTable).set({ balanceDays: newBalance }).where(eq(hrLeaveBalancesTable.id, balance.id));
    }
  }
  const [updated] = await db.update(hrLeaveRequestsTable).set({ status: "cancelled", cancelledAt: new Date(), updatedAt: new Date() }).where(eq(hrLeaveRequestsTable.id, existing.id)).returning();
  void emitAuditEvent(tenantId, userId, "CANCEL", "leave_request", existing.id, "hr-service", "success", { status: "cancelled", balanceRestored });
  res.json(updated);
}

timeManagementRouter.patch("/leave-requests/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  const userId = req.headers["x-user-id"] as string | null;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const parsed = approveLeaveRequestSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  const [existing] = await db.select().from(hrLeaveRequestsTable).where(and(eq(hrLeaveRequestsTable.id, req.params.id as string), eq(hrLeaveRequestsTable.tenantId, tenantId)));
  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

  if (parsed.data.status === "cancelled") {
    return cancelLeaveRequest(res, tenantId, userId, existing.id);
  }

  if (existing.status !== "pending") {
    return errorResponse(res, 409, "INVALID_STATE", `Cannot ${parsed.data.status} a request in status ${existing.status}`);
  }

  const comment = parsed.data.comment ?? null;

  if (parsed.data.status === "rejected") {
    const level = Math.max(existing.approvalLevel, 1);
    await db.insert(hrLeaveApprovalsTable).values({
      tenantId, leaveRequestId: existing.id, approverId: userId, level, decision: "rejected", comment, decidedAt: new Date(),
    });
    const [updated] = await db.update(hrLeaveRequestsTable).set({ status: "rejected", approvalLevel: level, updatedAt: new Date() }).where(eq(hrLeaveRequestsTable.id, existing.id)).returning();
    void emitAuditEvent(tenantId, userId, "STATUS_CHANGE", "leave_request", existing.id, "hr-service", "success", { status: "rejected", level });
    return res.json(updated);
  }

  // approved: record the approval step, finalize when cumulative level >= required.
  const required = existing.requiredApprovalLevel;
  const nextLevel = existing.approvalLevel + 1;
  await db.insert(hrLeaveApprovalsTable).values({
    tenantId, leaveRequestId: existing.id, approverId: userId, level: nextLevel, decision: "approved", comment, decidedAt: new Date(),
  });
  if (nextLevel >= required) {
    const [updated] = await db.update(hrLeaveRequestsTable).set({
      status: "approved", approvalLevel: nextLevel, approvedById: userId, approvedAt: new Date(), updatedAt: new Date(),
    }).where(eq(hrLeaveRequestsTable.id, existing.id)).returning();
    // Decrement balance (existing logic preserved).
    const year = existing.startDate.getFullYear();
    const [balance] = await db.select().from(hrLeaveBalancesTable).where(and(
      eq(hrLeaveBalancesTable.tenantId, tenantId),
      eq(hrLeaveBalancesTable.employeeId, existing.employeeId),
      eq(hrLeaveBalancesTable.leaveType, existing.leaveType),
      eq(hrLeaveBalancesTable.year, year),
    ));
    if (balance) {
      const newBalance = (parseFloat(balance.balanceDays) - parseFloat(existing.durationDays)).toFixed(2);
      await db.update(hrLeaveBalancesTable).set({ balanceDays: newBalance }).where(eq(hrLeaveBalancesTable.id, balance.id));
    }
    if (process.env["KAFKA_BROKERS"]) {
      const durationDays = parseFloat(existing.durationDays);
      const totalLeaveHours = durationDays * 8;
      void publishLeaveApproved({ eventId: `leave-approved-${existing.id}-${Date.now()}`, tenantId, employeeId: existing.employeeId, workCenterId: "default", leaveRequestId: existing.id, leaveType: existing.leaveType, startDate: existing.startDate.toISOString(), endDate: existing.endDate.toISOString(), totalLeaveHours, approvedAt: new Date().toISOString() });
    }
    void emitAuditEvent(tenantId, userId, "STATUS_CHANGE", "leave_request", existing.id, "hr-service", "success", { employeeId: existing.employeeId, leaveType: existing.leaveType, status: "approved", durationDays: existing.durationDays, approvalLevel: nextLevel, requiredApprovalLevel: required });
    return res.json(updated);
  }
  // Intermediate approval — request stays pending.
  const [updated] = await db.update(hrLeaveRequestsTable).set({ approvalLevel: nextLevel, updatedAt: new Date() }).where(eq(hrLeaveRequestsTable.id, existing.id)).returning();
  void emitAuditEvent(tenantId, userId, "APPROVAL_STEP", "leave_request", existing.id, "hr-service", "success", { status: "pending", approvalLevel: nextLevel, requiredApprovalLevel: required });
  return res.json(updated);
});

timeManagementRouter.get("/leave-requests/:id/approvals", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const rows = await db.select().from(hrLeaveApprovalsTable).where(and(eq(hrLeaveApprovalsTable.tenantId, tenantId), eq(hrLeaveApprovalsTable.leaveRequestId, req.params.id as string))).orderBy(hrLeaveApprovalsTable.level);
  return res.json(rows);
});

timeManagementRouter.post("/leave-requests/:id/cancel", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  const userId = req.headers["x-user-id"] as string | null;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  return cancelLeaveRequest(res, tenantId, userId, req.params.id as string);
});

// ── Attendance & time tracking (3.3.4) ──────────────────────────────────────

const createAttendanceSchema = z.object({
  employeeId: z.string().uuid(),
  date: z.string().min(1),
  clockIn: z.string().min(1).optional().nullable(),
  clockOut: z.string().min(1).optional().nullable(),
  totalHours: z.string().optional().nullable(),
  breakMinutes: z.number().int().min(0).optional(),
  overtimeHours: z.string().optional().nullable(),
  workType: z.enum(["onsite", "remote"]).optional(),
  source: z.enum(["manual", "biometric", "gps", "mobile"]).optional(),
  latitude: z.number().optional().nullable(),
  longitude: z.number().optional().nullable(),
  shiftId: z.string().uuid().optional().nullable(),
  status: z.enum(["present", "absent", "on_leave", "remote", "half_day"]).optional(),
  notes: z.string().optional().nullable(),
});

const patchAttendanceSchema = z.object({
  clockIn: z.string().min(1).optional().nullable(),
  clockOut: z.string().min(1).optional().nullable(),
  totalHours: z.string().optional().nullable(),
  breakMinutes: z.number().int().min(0).optional(),
  overtimeHours: z.string().optional().nullable(),
  workType: z.enum(["onsite", "remote"]).optional(),
  source: z.enum(["manual", "biometric", "gps", "mobile"]).optional(),
  latitude: z.number().optional().nullable(),
  longitude: z.number().optional().nullable(),
  shiftId: z.string().uuid().optional().nullable(),
  status: z.enum(["present", "absent", "on_leave", "remote", "half_day"]).optional(),
  notes: z.string().optional().nullable(),
});

type AttendanceInsert = typeof hrAttendanceTable.$inferInsert;

function buildAttendanceValues(tenantId: string, parsed: z.infer<typeof createAttendanceSchema>): AttendanceInsert {
  const values: AttendanceInsert = {
    tenantId,
    employeeId: parsed.employeeId,
    date: new Date(parsed.date),
  };
  if (parsed.clockIn) values["clockIn"] = new Date(parsed.clockIn);
  if (parsed.clockOut) values["clockOut"] = new Date(parsed.clockOut);
  if (parsed.totalHours != null) values["totalHours"] = parsed.totalHours;
  if (parsed.breakMinutes != null) values["breakMinutes"] = parsed.breakMinutes;
  if (parsed.overtimeHours != null) values["overtimeHours"] = parsed.overtimeHours;
  if (parsed.workType) values["workType"] = parsed.workType;
  if (parsed.source) values["source"] = parsed.source;
  if (parsed.latitude != null) values["latitude"] = String(parsed.latitude);
  if (parsed.longitude != null) values["longitude"] = String(parsed.longitude);
  if (parsed.shiftId != null) values["shiftId"] = parsed.shiftId;
  if (parsed.status) values["status"] = parsed.status;
  if (parsed.notes != null) values["notes"] = parsed.notes;
  return values;
}

timeManagementRouter.get("/attendance", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const conditions = [eq(hrAttendanceTable.tenantId, tenantId)] as Parameters<typeof and>;
  const employeeId = req.query["employeeId"] as string | undefined;
  const from = req.query["from"] as string | undefined;
  const to = req.query["to"] as string | undefined;
  const workType = req.query["workType"] as string | undefined;
  if (employeeId) conditions.push(eq(hrAttendanceTable.employeeId, employeeId));
  if (from && validDate(from)) conditions.push(gte(hrAttendanceTable.date, new Date(from)));
  if (to && validDate(to)) conditions.push(lte(hrAttendanceTable.date, new Date(to)));
  if (workType) conditions.push(eq(hrAttendanceTable.workType, workType));
  const rows = await db.select().from(hrAttendanceTable).where(and(...conditions));
  return res.json(rows);
});

timeManagementRouter.get("/attendance/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [record] = await db.select().from(hrAttendanceTable).where(and(eq(hrAttendanceTable.id, req.params.id as string), eq(hrAttendanceTable.tenantId, tenantId)));
  if (!record) return errorResponse(res, 404, "NOT_FOUND", "Attendance record not found");
  return res.json(record);
});

timeManagementRouter.post("/attendance", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const parsed = createAttendanceSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  const values = buildAttendanceValues(tenantId, parsed.data);
  const [record] = await db.insert(hrAttendanceTable).values(values).returning();
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "CREATE", "attendance", record!.id, "hr-service", "success", { employeeId: parsed.data.employeeId, date: parsed.data.date, source: parsed.data.source ?? "manual", workType: parsed.data.workType ?? "onsite" });
  return res.status(201).json(record);
});

// Manager attendance correction (direct PATCH, audit who/what). Corrections
// submitted through the formal flow use /attendance-corrections instead.
timeManagementRouter.patch("/attendance/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  const userId = req.headers["x-user-id"] as string | undefined;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [existing] = await db.select().from(hrAttendanceTable).where(and(eq(hrAttendanceTable.id, req.params.id as string), eq(hrAttendanceTable.tenantId, tenantId)));
  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "Attendance record not found");
  const parsed = patchAttendanceSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  const updateData: Record<string, unknown> = {};
  if (parsed.data.clockIn != null) updateData["clockIn"] = new Date(parsed.data.clockIn);
  if (parsed.data.clockOut != null) updateData["clockOut"] = new Date(parsed.data.clockOut);
  if (parsed.data.totalHours != null) updateData["totalHours"] = parsed.data.totalHours;
  if (parsed.data.breakMinutes != null) updateData["breakMinutes"] = parsed.data.breakMinutes;
  if (parsed.data.overtimeHours != null) updateData["overtimeHours"] = parsed.data.overtimeHours;
  if (parsed.data.workType) updateData["workType"] = parsed.data.workType;
  if (parsed.data.source) updateData["source"] = parsed.data.source;
  if (parsed.data.latitude != null) updateData["latitude"] = String(parsed.data.latitude);
  if (parsed.data.longitude != null) updateData["longitude"] = String(parsed.data.longitude);
  if (parsed.data.shiftId != null) updateData["shiftId"] = parsed.data.shiftId;
  if (parsed.data.status) updateData["status"] = parsed.data.status;
  if (parsed.data.notes != null) updateData["notes"] = parsed.data.notes;
  if (Object.keys(updateData).length === 0) return errorResponse(res, 422, "VALIDATION_ERROR", "No fields to update");
  const [updated] = await db.update(hrAttendanceTable).set(updateData).where(eq(hrAttendanceTable.id, existing.id)).returning();
  void emitAuditEvent(tenantId, userId ?? null, "UPDATE", "attendance", existing.id, "hr-service", "success", { employeeId: existing.employeeId, correctedBy: userId ?? null, changes: updateData });
  return res.json(updated);
});

// DELETE only allowed when no correction chain exists (no corrections reference
// this record, and no record is a correction-of this record).
timeManagementRouter.delete("/attendance/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [existing] = await db.select().from(hrAttendanceTable).where(and(eq(hrAttendanceTable.id, req.params.id as string), eq(hrAttendanceTable.tenantId, tenantId)));
  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "Attendance record not found");
  const [correction] = await db.select().from(hrAttendanceCorrectionsTable).where(and(eq(hrAttendanceCorrectionsTable.tenantId, tenantId), eq(hrAttendanceCorrectionsTable.attendanceId, existing.id)));
  const [correctionOf] = await db.select().from(hrAttendanceTable).where(and(eq(hrAttendanceTable.tenantId, tenantId), eq(hrAttendanceTable.correctionOfId, existing.id)));
  if (correction || correctionOf) {
    return errorResponse(res, 409, "CORRECTION_CHAIN_EXISTS", "Cannot delete attendance record with an existing correction chain");
  }
  await db.delete(hrAttendanceTable).where(eq(hrAttendanceTable.id, existing.id));
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "DELETE", "attendance", existing.id, "hr-service", "success", { employeeId: existing.employeeId });
  return res.status(200).json({ success: true });
});

// ── Clock in / clock out (3.3.4) ────────────────────────────────────────────

function startOfToday(): Date {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

const clockSchema = z.object({
  employeeId: z.string().uuid().optional(),
  latitude: z.number().optional().nullable(),
  longitude: z.number().optional().nullable(),
  source: z.enum(["manual", "biometric", "gps", "mobile"]).optional(),
  workType: z.enum(["onsite", "remote"]).optional(),
  shiftId: z.string().uuid().optional().nullable(),
  notes: z.string().optional().nullable(),
});

timeManagementRouter.post("/attendance/clock-in", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  const userId = req.headers["x-user-id"] as string | undefined;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const parsed = clockSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  const employeeId = await resolveSelfEmployeeId(req, parsed.data.employeeId);
  if (!employeeId) return errorResponse(res, 403, "FORBIDDEN", "Could not resolve acting employee, or insufficient role to clock another employee");
  const today = startOfToday();
  const [open] = await db.select().from(hrAttendanceTable).where(and(
    eq(hrAttendanceTable.tenantId, tenantId),
    eq(hrAttendanceTable.employeeId, employeeId),
    eq(hrAttendanceTable.date, today),
  ));
  if (open && !open.clockOut) {
    return errorResponse(res, 409, "ALREADY_CLOCKED_IN", "Employee already has an open attendance record for today");
  }
  const now = new Date();
  const values: AttendanceInsert = {
    tenantId,
    employeeId,
    date: today,
    clockIn: now,
    status: "present",
    source: parsed.data.source ?? (userId ? "manual" : "biometric"),
    workType: parsed.data.workType ?? "onsite",
  };
  if (parsed.data.latitude != null) values["latitude"] = String(parsed.data.latitude);
  if (parsed.data.longitude != null) values["longitude"] = String(parsed.data.longitude);
  if (parsed.data.shiftId != null) values["shiftId"] = parsed.data.shiftId;
  if (parsed.data.notes != null) values["notes"] = parsed.data.notes;
  const [record] = await db.insert(hrAttendanceTable).values(values).returning();
  void emitAuditEvent(tenantId, userId ?? null, "CLOCK_IN", "attendance", record!.id, "hr-service", "success", { employeeId, date: today.toISOString(), source: values["source"] });
  return res.status(201).json(record);
});

timeManagementRouter.post("/attendance/clock-out", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  const userId = req.headers["x-user-id"] as string | undefined;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const parsed = clockSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  const employeeId = await resolveSelfEmployeeId(req, parsed.data.employeeId);
  if (!employeeId) return errorResponse(res, 403, "FORBIDDEN", "Could not resolve acting employee, or insufficient role to clock another employee");
  const today = startOfToday();
  const [open] = await db.select().from(hrAttendanceTable).where(and(
    eq(hrAttendanceTable.tenantId, tenantId),
    eq(hrAttendanceTable.employeeId, employeeId),
    eq(hrAttendanceTable.date, today),
  ));
  if (!open || !open.clockIn || open.clockOut) {
    return errorResponse(res, 404, "NO_OPEN_RECORD", "No open attendance record for today");
  }
  const clockOut = new Date();
  const workedMs = clockOut.getTime() - new Date(open.clockIn).getTime();
  const totalHours = Math.max(0, (workedMs / 3600000) - (open.breakMinutes / 60));
  const [updated] = await db.update(hrAttendanceTable).set({
    clockOut,
    totalHours: totalHours.toFixed(2),
  }).where(eq(hrAttendanceTable.id, open.id)).returning();
  void emitAuditEvent(tenantId, userId ?? null, "CLOCK_OUT", "attendance", open.id, "hr-service", "success", { employeeId, clockOut: clockOut.toISOString(), totalHours: totalHours.toFixed(2) });
  return res.json(updated);
});

// ── Timesheets (3.3.4) — real CRUD replacing the synthetic /timesheets/approve ──

const createTimesheetSchema = z.object({
  employeeId: z.string().uuid(),
  periodStart: z.string().min(1),
  periodEnd: z.string().min(1),
  totalHours: z.string().optional(),
});

const updateTimesheetSchema = z.object({
  periodStart: z.string().min(1).optional(),
  periodEnd: z.string().min(1).optional(),
  totalHours: z.string().optional(),
  status: z.enum(["draft", "submitted"]).optional(),
});

timeManagementRouter.get("/timesheets", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const conditions = [eq(hrTimesheetsTable.tenantId, tenantId)] as Parameters<typeof and>;
  const employeeId = req.query["employeeId"] as string | undefined;
  const periodStart = req.query["periodStart"] as string | undefined;
  const periodEnd = req.query["periodEnd"] as string | undefined;
  if (employeeId) conditions.push(eq(hrTimesheetsTable.employeeId, employeeId));
  if (periodStart) conditions.push(gte(hrTimesheetsTable.periodStart, periodStart));
  if (periodEnd) conditions.push(lte(hrTimesheetsTable.periodEnd, periodEnd));
  const rows = await db.select().from(hrTimesheetsTable).where(and(...conditions));
  return res.json(rows);
});

timeManagementRouter.post("/timesheets", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const parsed = createTimesheetSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  if (!validDate(parsed.data.periodStart) || !validDate(parsed.data.periodEnd)) {
    return errorResponse(res, 422, "VALIDATION_ERROR", "Invalid periodStart/periodEnd");
  }
  const [ts] = await db.insert(hrTimesheetsTable).values({
    tenantId,
    employeeId: parsed.data.employeeId,
    periodStart: utcDateStr(parsed.data.periodStart),
    periodEnd: utcDateStr(parsed.data.periodEnd),
    totalHours: parsed.data.totalHours ?? "0",
    status: "draft",
  }).returning();
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "CREATE", "timesheet", ts!.id, "hr-service", "success", { employeeId: parsed.data.employeeId, periodStart: parsed.data.periodStart, periodEnd: parsed.data.periodEnd, status: "draft" });
  return res.status(201).json(ts);
});

timeManagementRouter.patch("/timesheets/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [existing] = await db.select().from(hrTimesheetsTable).where(and(eq(hrTimesheetsTable.id, req.params.id as string), eq(hrTimesheetsTable.tenantId, tenantId)));
  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "Timesheet not found");
  const parsed = updateTimesheetSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  if (existing.status === "approved" || existing.status === "rejected") {
    return errorResponse(res, 409, "INVALID_STATE", `Cannot update a ${existing.status} timesheet`);
  }
  const updateData: Record<string, unknown> = { ...parsed.data, updatedAt: new Date() };
  if (parsed.data.periodStart !== undefined) updateData["periodStart"] = utcDateStr(parsed.data.periodStart);
  if (parsed.data.periodEnd !== undefined) updateData["periodEnd"] = utcDateStr(parsed.data.periodEnd);
  const [updated] = await db.update(hrTimesheetsTable).set(updateData).where(eq(hrTimesheetsTable.id, existing.id)).returning();
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "UPDATE", "timesheet", existing.id, "hr-service", "success", { employeeId: existing.employeeId, status: existing.status });
  return res.json(updated);
});

timeManagementRouter.post("/timesheets/:id/submit", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [existing] = await db.select().from(hrTimesheetsTable).where(and(eq(hrTimesheetsTable.id, req.params.id as string), eq(hrTimesheetsTable.tenantId, tenantId)));
  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "Timesheet not found");
  if (existing.status !== "draft") return errorResponse(res, 409, "INVALID_STATE", `Cannot submit a ${existing.status} timesheet`);
  const [updated] = await db.update(hrTimesheetsTable).set({ status: "submitted", updatedAt: new Date() }).where(eq(hrTimesheetsTable.id, existing.id)).returning();
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "SUBMIT", "timesheet", existing.id, "hr-service", "success", { employeeId: existing.employeeId });
  return res.json(updated);
});

timeManagementRouter.post("/timesheets/:id/approve", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  const userId = req.headers["x-user-id"] as string | undefined;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [existing] = await db.select().from(hrTimesheetsTable).where(and(eq(hrTimesheetsTable.id, req.params.id as string), eq(hrTimesheetsTable.tenantId, tenantId)));
  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "Timesheet not found");
  if (existing.status === "approved" || existing.status === "rejected") {
    return errorResponse(res, 409, "INVALID_STATE", `Cannot approve a ${existing.status} timesheet`);
  }
  const periodStart = existing.periodStart ?? utcDateStr(existing.createdAt);
  const periodEnd = existing.periodEnd ?? periodStart;
  // Rebuild entries from attendance rows in the period (fallback to the total).
  const attendanceRows = await db.select({ date: hrAttendanceTable.date, totalHours: hrAttendanceTable.totalHours }).from(hrAttendanceTable).where(and(
    eq(hrAttendanceTable.tenantId, tenantId),
    eq(hrAttendanceTable.employeeId, existing.employeeId),
    gte(hrAttendanceTable.date, new Date(`${periodStart}T00:00:00.000Z`)),
    lte(hrAttendanceTable.date, new Date(`${periodEnd}T23:59:59.999Z`)),
  ));
  const entries = attendanceRows
    .filter((a) => a.totalHours != null)
    .map((a) => ({ workDate: a.date.toISOString().slice(0, 10), hours: parseFloat(a.totalHours as string) }));
  if (entries.length === 0) {
    entries.push({ workDate: periodStart, hours: parseFloat(existing.totalHours ?? "0") });
  }
  const [updated] = await db.update(hrTimesheetsTable).set({ status: "approved", approvedById: userId ?? null, approvedAt: new Date(), updatedAt: new Date() }).where(eq(hrTimesheetsTable.id, existing.id)).returning();
  if (process.env["KAFKA_BROKERS"]) {
    void publishHoursApproved({
      eventId: `hours-approved-${existing.id}-${Date.now()}`,
      tenantId,
      employeeId: existing.employeeId,
      workCenterId: "default",
      timesheetId: existing.id,
      entries,
      approvedAt: new Date().toISOString(),
    });
  }
  void emitAuditEvent(tenantId, userId ?? null, "APPROVE", "timesheet", existing.id, "hr-service", "success", { employeeId: existing.employeeId, periodStart, periodEnd, totalHours: existing.totalHours, entries: entries.length });
  return res.json(updated);
});

timeManagementRouter.post("/timesheets/:id/reject", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  const userId = req.headers["x-user-id"] as string | undefined;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [existing] = await db.select().from(hrTimesheetsTable).where(and(eq(hrTimesheetsTable.id, req.params.id as string), eq(hrTimesheetsTable.tenantId, tenantId)));
  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "Timesheet not found");
  if (existing.status === "approved" || existing.status === "rejected") {
    return errorResponse(res, 409, "INVALID_STATE", `Cannot reject a ${existing.status} timesheet`);
  }
  const [updated] = await db.update(hrTimesheetsTable).set({ status: "rejected", approvedById: userId ?? null, approvedAt: new Date(), updatedAt: new Date() }).where(eq(hrTimesheetsTable.id, existing.id)).returning();
  void emitAuditEvent(tenantId, userId ?? null, "REJECT", "timesheet", existing.id, "hr-service", "success", { employeeId: existing.employeeId });
  return res.json(updated);
});
