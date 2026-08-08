import { Router } from "express";
import { z } from "zod";
import { eq, and } from "drizzle-orm";
import { db } from "../../db.js";
import { emitAuditEvent } from "../../../../shared/createService.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";
import { hrLeaveTypesTable, hrLeaveBlackoutPeriodsTable } from "../../schema/hr/index.js";

export const leaveConfigRouter = Router();

function toDateOnly(v: string | null | undefined): string | null {
  if (!v) return null;
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return v;
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
}

// ── Leave types (3.3.5) ─────────────────────────────────────────────────────

const createLeaveTypeSchema = z.object({
  code: z.string().min(1),
  name: z.string().min(1),
  category: z.enum(["annual", "sick", "maternity", "paternity", "unpaid", "custom"]).default("annual"),
  isPaid: z.boolean().optional(),
  maxDaysPerYear: z.string().optional().nullable(),
  carryOverMaxDays: z.string().optional().nullable(),
  carryOverExpiryMonths: z.number().int().min(0).optional().nullable(),
  requiresApproval: z.boolean().optional(),
  approvalLevels: z.number().int().min(1).optional(),
  minNoticeDays: z.number().int().min(0).optional(),
  isActive: z.boolean().optional(),
});

const updateLeaveTypeSchema = createLeaveTypeSchema.partial();

leaveConfigRouter.get("/leave-types", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const rows = await db.select().from(hrLeaveTypesTable).where(eq(hrLeaveTypesTable.tenantId, tenantId));
  if (req.query["isActive"] !== undefined) {
    return res.json(rows.filter((r) => r.isActive === (req.query["isActive"] === "true")));
  }
  return res.json(rows);
});

leaveConfigRouter.post("/leave-types", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const parsed = createLeaveTypeSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  const [lt] = await db.insert(hrLeaveTypesTable).values({
    tenantId,
    code: parsed.data.code,
    name: parsed.data.name,
    category: parsed.data.category,
    isPaid: parsed.data.isPaid ?? true,
    maxDaysPerYear: parsed.data.maxDaysPerYear ?? null,
    carryOverMaxDays: parsed.data.carryOverMaxDays ?? null,
    carryOverExpiryMonths: parsed.data.carryOverExpiryMonths ?? null,
    requiresApproval: parsed.data.requiresApproval ?? true,
    approvalLevels: parsed.data.approvalLevels ?? 1,
    minNoticeDays: parsed.data.minNoticeDays ?? 0,
    isActive: parsed.data.isActive ?? true,
  }).returning();
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "CREATE", "leave_type", lt!.id, "hr-service", "success", { code: parsed.data.code, name: parsed.data.name });
  return res.status(201).json(lt);
});

leaveConfigRouter.get("/leave-types/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [lt] = await db.select().from(hrLeaveTypesTable).where(and(eq(hrLeaveTypesTable.id, req.params.id as string), eq(hrLeaveTypesTable.tenantId, tenantId)));
  if (!lt) return errorResponse(res, 404, "NOT_FOUND", "Leave type not found");
  return res.json(lt);
});

leaveConfigRouter.patch("/leave-types/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [existing] = await db.select().from(hrLeaveTypesTable).where(and(eq(hrLeaveTypesTable.id, req.params.id as string), eq(hrLeaveTypesTable.tenantId, tenantId)));
  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "Leave type not found");
  const parsed = updateLeaveTypeSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  const [updated] = await db.update(hrLeaveTypesTable).set({ ...parsed.data, updatedAt: new Date() }).where(eq(hrLeaveTypesTable.id, existing.id)).returning();
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "UPDATE", "leave_type", existing.id, "hr-service", "success", { code: parsed.data.code ?? existing.code });
  return res.json(updated);
});

leaveConfigRouter.delete("/leave-types/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [existing] = await db.select().from(hrLeaveTypesTable).where(and(eq(hrLeaveTypesTable.id, req.params.id as string), eq(hrLeaveTypesTable.tenantId, tenantId)));
  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "Leave type not found");
  await db.delete(hrLeaveTypesTable).where(eq(hrLeaveTypesTable.id, existing.id));
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "DELETE", "leave_type", existing.id, "hr-service", "success", { code: existing.code });
  return res.status(200).json({ success: true });
});

// ── Blackout periods (3.3.5) ────────────────────────────────────────────────

const createBlackoutSchema = z.object({
  name: z.string().min(1),
  startDate: z.string(),
  endDate: z.string(),
  reason: z.string().optional().nullable(),
  branchId: z.string().uuid().optional().nullable(),
  departmentId: z.string().uuid().optional().nullable(),
  isActive: z.boolean().optional(),
});

const updateBlackoutSchema = createBlackoutSchema.partial();

leaveConfigRouter.get("/leave-blackout-periods", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const rows = await db.select().from(hrLeaveBlackoutPeriodsTable).where(eq(hrLeaveBlackoutPeriodsTable.tenantId, tenantId));
  if (req.query["isActive"] !== undefined) {
    return res.json(rows.filter((r) => r.isActive === (req.query["isActive"] === "true")));
  }
  return res.json(rows);
});

leaveConfigRouter.post("/leave-blackout-periods", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const parsed = createBlackoutSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  const startDate = toDateOnly(parsed.data.startDate);
  const endDate = toDateOnly(parsed.data.endDate);
  if (!startDate || !endDate) return errorResponse(res, 422, "VALIDATION_ERROR", "Invalid startDate/endDate");
  if (startDate > endDate) return errorResponse(res, 422, "VALIDATION_ERROR", "startDate must be before endDate");
  const [bp] = await db.insert(hrLeaveBlackoutPeriodsTable).values({
    tenantId,
    name: parsed.data.name,
    startDate,
    endDate,
    reason: parsed.data.reason ?? null,
    branchId: parsed.data.branchId ?? null,
    departmentId: parsed.data.departmentId ?? null,
    isActive: parsed.data.isActive ?? true,
  }).returning();
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "CREATE", "leave_blackout_period", bp!.id, "hr-service", "success", { name: parsed.data.name, startDate, endDate });
  return res.status(201).json(bp);
});

leaveConfigRouter.get("/leave-blackout-periods/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [bp] = await db.select().from(hrLeaveBlackoutPeriodsTable).where(and(eq(hrLeaveBlackoutPeriodsTable.id, req.params.id as string), eq(hrLeaveBlackoutPeriodsTable.tenantId, tenantId)));
  if (!bp) return errorResponse(res, 404, "NOT_FOUND", "Blackout period not found");
  return res.json(bp);
});

leaveConfigRouter.patch("/leave-blackout-periods/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [existing] = await db.select().from(hrLeaveBlackoutPeriodsTable).where(and(eq(hrLeaveBlackoutPeriodsTable.id, req.params.id as string), eq(hrLeaveBlackoutPeriodsTable.tenantId, tenantId)));
  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "Blackout period not found");
  const parsed = updateBlackoutSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  const updateData: Record<string, unknown> = { ...parsed.data };
  if (parsed.data.startDate !== undefined) updateData["startDate"] = toDateOnly(parsed.data.startDate);
  if (parsed.data.endDate !== undefined) updateData["endDate"] = toDateOnly(parsed.data.endDate);
  if (parsed.data.branchId !== undefined) updateData["branchId"] = parsed.data.branchId ?? null;
  if (parsed.data.departmentId !== undefined) updateData["departmentId"] = parsed.data.departmentId ?? null;
  const startDate = (updateData["startDate"] as string | undefined) ?? existing.startDate;
  const endDate = (updateData["endDate"] as string | undefined) ?? existing.endDate;
  if (startDate > endDate) return errorResponse(res, 422, "VALIDATION_ERROR", "startDate must be before endDate");
  const [updated] = await db.update(hrLeaveBlackoutPeriodsTable).set(updateData).where(eq(hrLeaveBlackoutPeriodsTable.id, existing.id)).returning();
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "UPDATE", "leave_blackout_period", existing.id, "hr-service", "success", { name: parsed.data.name ?? existing.name });
  return res.json(updated);
});

leaveConfigRouter.delete("/leave-blackout-periods/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [existing] = await db.select().from(hrLeaveBlackoutPeriodsTable).where(and(eq(hrLeaveBlackoutPeriodsTable.id, req.params.id as string), eq(hrLeaveBlackoutPeriodsTable.tenantId, tenantId)));
  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "Blackout period not found");
  await db.delete(hrLeaveBlackoutPeriodsTable).where(eq(hrLeaveBlackoutPeriodsTable.id, existing.id));
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "DELETE", "leave_blackout_period", existing.id, "hr-service", "success", { name: existing.name });
  return res.status(200).json({ success: true });
});
