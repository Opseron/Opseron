import { Router } from "express";
import { z } from "zod";
import { eq, and } from "drizzle-orm";
import { db } from "../../db.js";
import { emitAuditEvent } from "../../../../shared/createService.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";
import {
  hrBusinessUnitsTable,
  hrPositionsTable,
  hrReportingLinesTable,
  hrCostCentersTable,
} from "../../schema/hr/index.js";

export const orgStructureRouter = Router();

// ── Business Units (3.3.3) ──────────────────────────────────────────────────

const createBusinessUnitSchema = z.object({
  name: z.string().min(1),
  code: z.string().optional().nullable(),
  parentBusinessUnitId: z.string().uuid().optional().nullable(),
  branchId: z.string().uuid().optional().nullable(),
  ownerEmployeeId: z.string().uuid().optional().nullable(),
  isActive: z.boolean().optional(),
});

const updateBusinessUnitSchema = createBusinessUnitSchema.partial();

orgStructureRouter.get("/business-units", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const rows = await db.select().from(hrBusinessUnitsTable).where(eq(hrBusinessUnitsTable.tenantId, tenantId));
  const activeOnly = req.query["isActive"] !== undefined;
  if (activeOnly) {
    return res.json(rows.filter((r) => r.isActive === (req.query["isActive"] === "true")));
  }
  return res.json(rows);
});

orgStructureRouter.get("/business-units/tree", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const rows = await db.select().from(hrBusinessUnitsTable).where(eq(hrBusinessUnitsTable.tenantId, tenantId));
  type BUNode = (typeof rows)[number] & { children: BUNode[] };
  const map = new Map<string, BUNode>();
  for (const row of rows) map.set(row.id, { ...row, children: [] });
  const roots: BUNode[] = [];
  for (const node of map.values()) {
    if (node.parentBusinessUnitId && map.has(node.parentBusinessUnitId)) {
      map.get(node.parentBusinessUnitId)!.children.push(node);
    } else {
      roots.push(node);
    }
  }
  return res.json(roots);
});

orgStructureRouter.post("/business-units", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const parsed = createBusinessUnitSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  const branchId = req.headers["x-branch-id"] as string | undefined;
  const [bu] = await db.insert(hrBusinessUnitsTable).values({ tenantId, branchId: branchId ?? parsed.data.branchId ?? null, ...parsed.data }).returning();
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "CREATE", "business_unit", bu!.id, "hr-service", "success", { name: parsed.data.name });
  return res.status(201).json(bu);
});

orgStructureRouter.get("/business-units/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [bu] = await db.select().from(hrBusinessUnitsTable).where(and(eq(hrBusinessUnitsTable.id, req.params.id as string), eq(hrBusinessUnitsTable.tenantId, tenantId)));
  if (!bu) return errorResponse(res, 404, "NOT_FOUND", "Business unit not found");
  return res.json(bu);
});

orgStructureRouter.patch("/business-units/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [existing] = await db.select().from(hrBusinessUnitsTable).where(and(eq(hrBusinessUnitsTable.id, req.params.id as string), eq(hrBusinessUnitsTable.tenantId, tenantId)));
  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "Business unit not found");
  const parsed = updateBusinessUnitSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  const [updated] = await db.update(hrBusinessUnitsTable).set(parsed.data).where(eq(hrBusinessUnitsTable.id, existing.id)).returning();
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "UPDATE", "business_unit", existing.id, "hr-service", "success", { name: parsed.data.name ?? existing.name });
  return res.json(updated);
});

orgStructureRouter.delete("/business-units/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [existing] = await db.select().from(hrBusinessUnitsTable).where(and(eq(hrBusinessUnitsTable.id, req.params.id as string), eq(hrBusinessUnitsTable.tenantId, tenantId)));
  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "Business unit not found");
  await db.delete(hrBusinessUnitsTable).where(eq(hrBusinessUnitsTable.id, existing.id));
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "DELETE", "business_unit", existing.id, "hr-service", "success", { name: existing.name });
  return res.status(200).json({ success: true });
});

// ── Positions (3.3.3) ───────────────────────────────────────────────────────

const createPositionSchema = z.object({
  title: z.string().min(1),
  departmentId: z.string().uuid().optional().nullable(),
  parentPositionId: z.string().uuid().optional().nullable(),
  grade: z.string().optional().nullable(),
  reportsToPositionId: z.string().uuid().optional().nullable(),
  description: z.string().optional().nullable(),
  isActive: z.boolean().optional(),
});

const updatePositionSchema = createPositionSchema.partial();

orgStructureRouter.get("/positions", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const rows = await db.select().from(hrPositionsTable).where(eq(hrPositionsTable.tenantId, tenantId));
  if (req.query["isActive"] !== undefined) {
    return res.json(rows.filter((r) => r.isActive === (req.query["isActive"] === "true")));
  }
  return res.json(rows);
});

orgStructureRouter.get("/positions/tree", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const rows = await db.select().from(hrPositionsTable).where(eq(hrPositionsTable.tenantId, tenantId));
  type PosNode = (typeof rows)[number] & { children: PosNode[] };
  const map = new Map<string, PosNode>();
  for (const row of rows) map.set(row.id, { ...row, children: [] });
  const roots: PosNode[] = [];
  for (const node of map.values()) {
    if (node.parentPositionId && map.has(node.parentPositionId)) {
      map.get(node.parentPositionId)!.children.push(node);
    } else {
      roots.push(node);
    }
  }
  return res.json(roots);
});

orgStructureRouter.post("/positions", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const parsed = createPositionSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  const [pos] = await db.insert(hrPositionsTable).values({ tenantId, ...parsed.data }).returning();
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "CREATE", "position", pos!.id, "hr-service", "success", { title: parsed.data.title });
  return res.status(201).json(pos);
});

orgStructureRouter.get("/positions/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [pos] = await db.select().from(hrPositionsTable).where(and(eq(hrPositionsTable.id, req.params.id as string), eq(hrPositionsTable.tenantId, tenantId)));
  if (!pos) return errorResponse(res, 404, "NOT_FOUND", "Position not found");
  return res.json(pos);
});

orgStructureRouter.patch("/positions/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [existing] = await db.select().from(hrPositionsTable).where(and(eq(hrPositionsTable.id, req.params.id as string), eq(hrPositionsTable.tenantId, tenantId)));
  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "Position not found");
  const parsed = updatePositionSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  const [updated] = await db.update(hrPositionsTable).set({ ...parsed.data, updatedAt: new Date() }).where(eq(hrPositionsTable.id, existing.id)).returning();
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "UPDATE", "position", existing.id, "hr-service", "success", { title: parsed.data.title ?? existing.title });
  return res.json(updated);
});

orgStructureRouter.delete("/positions/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [existing] = await db.select().from(hrPositionsTable).where(and(eq(hrPositionsTable.id, req.params.id as string), eq(hrPositionsTable.tenantId, tenantId)));
  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "Position not found");
  await db.delete(hrPositionsTable).where(eq(hrPositionsTable.id, existing.id));
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "DELETE", "position", existing.id, "hr-service", "success", { title: existing.title });
  return res.status(200).json({ success: true });
});

// ── Matrix reporting / reporting history (3.3.3) ────────────────────────────

const createReportingLineSchema = z.object({
  employeeId: z.string().uuid(),
  managerId: z.string().uuid().optional().nullable(),
  reportType: z.enum(["primary", "matrix"]).default("primary"),
  effectiveFrom: z.string().optional().nullable(),
  effectiveTo: z.string().optional().nullable(),
  isActive: z.boolean().optional(),
});

const updateReportingLineSchema = z.object({
  managerId: z.string().uuid().optional().nullable(),
  reportType: z.enum(["primary", "matrix"]).optional(),
  effectiveFrom: z.string().optional().nullable(),
  effectiveTo: z.string().optional().nullable(),
  isActive: z.boolean().optional(),
});

function toDateOnly(v: string | null | undefined): string | null {
  if (!v) return null;
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return v;
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
}

orgStructureRouter.get("/reporting-lines", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const conditions = [eq(hrReportingLinesTable.tenantId, tenantId)] as Parameters<typeof and>;
  const employeeId = req.query["employeeId"] as string | undefined;
  const managerId = req.query["managerId"] as string | undefined;
  const activeOnly = req.query["activeOnly"] as string | undefined;
  if (employeeId) conditions.push(eq(hrReportingLinesTable.employeeId, employeeId));
  if (managerId) conditions.push(eq(hrReportingLinesTable.managerId, managerId));
  let rows = await db.select().from(hrReportingLinesTable).where(and(...conditions));
  if (activeOnly === "true") rows = rows.filter((r) => r.isActive && !r.effectiveTo);
  return res.json(rows);
});

orgStructureRouter.post("/reporting-lines", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const parsed = createReportingLineSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  const { employeeId, reportType, effectiveFrom, effectiveTo, ...rest } = parsed.data;
  // At most one ACTIVE primary line per employee.
  if (reportType === "primary" && !effectiveTo) {
    const [activePrimary] = await db.select().from(hrReportingLinesTable).where(and(
      eq(hrReportingLinesTable.tenantId, tenantId),
      eq(hrReportingLinesTable.employeeId, employeeId),
      eq(hrReportingLinesTable.reportType, "primary"),
      eq(hrReportingLinesTable.isActive, true),
    ));
    if (activePrimary) {
      return errorResponse(res, 409, "DUPLICATE_PRIMARY_REPORTING_LINE", `Employee ${employeeId} already has an active primary reporting line`);
    }
  }
  const [line] = await db.insert(hrReportingLinesTable).values({
    tenantId,
    employeeId,
    reportType,
    effectiveFrom: toDateOnly(effectiveFrom),
    effectiveTo: toDateOnly(effectiveTo),
    ...rest,
  }).returning();
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "CREATE", "reporting_line", line!.id, "hr-service", "success", { employeeId, managerId: rest.managerId ?? null, reportType });
  return res.status(201).json(line);
});

orgStructureRouter.patch("/reporting-lines/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [existing] = await db.select().from(hrReportingLinesTable).where(and(eq(hrReportingLinesTable.id, req.params.id as string), eq(hrReportingLinesTable.tenantId, tenantId)));
  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "Reporting line not found");
  const parsed = updateReportingLineSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  const effectiveTo = parsed.data.effectiveTo !== undefined ? toDateOnly(parsed.data.effectiveTo) : undefined;
  const updateData: Record<string, unknown> = { ...parsed.data };
  if (effectiveTo !== undefined) updateData["effectiveTo"] = effectiveTo;
  if (parsed.data.effectiveFrom !== undefined) updateData["effectiveFrom"] = toDateOnly(parsed.data.effectiveFrom);
  // Ending a primary/matrix line (effective_to set or isActive=false) deactivates it.
  if (effectiveTo || parsed.data.isActive === false) updateData["isActive"] = false;
  const [updated] = await db.update(hrReportingLinesTable).set(updateData).where(eq(hrReportingLinesTable.id, existing.id)).returning();
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "UPDATE", "reporting_line", existing.id, "hr-service", "success", { employeeId: existing.employeeId, reportType: existing.reportType, ...updateData });
  return res.json(updated);
});

// ── Cost centers (3.3.3) ────────────────────────────────────────────────────

const createCostCenterSchema = z.object({
  code: z.string().min(1),
  name: z.string().min(1),
  departmentId: z.string().uuid().optional().nullable(),
  ownerEmployeeId: z.string().uuid().optional().nullable(),
  budgetAmount: z.string().optional().nullable(),
  currency: z.string().optional(),
  budgetPeriod: z.string().optional().nullable(),
  isActive: z.boolean().optional(),
});

const updateCostCenterSchema = createCostCenterSchema.partial();

orgStructureRouter.get("/cost-centers", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const rows = await db.select().from(hrCostCentersTable).where(eq(hrCostCentersTable.tenantId, tenantId));
  if (req.query["isActive"] !== undefined) {
    return res.json(rows.filter((r) => r.isActive === (req.query["isActive"] === "true")));
  }
  return res.json(rows);
});

orgStructureRouter.post("/cost-centers", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const parsed = createCostCenterSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  const [cc] = await db.insert(hrCostCentersTable).values({
    tenantId,
    code: parsed.data.code,
    name: parsed.data.name,
    departmentId: parsed.data.departmentId ?? null,
    ownerEmployeeId: parsed.data.ownerEmployeeId ?? null,
    budgetAmount: parsed.data.budgetAmount ?? "0",
    currency: parsed.data.currency ?? "USD",
    budgetPeriod: parsed.data.budgetPeriod ?? null,
    isActive: parsed.data.isActive ?? true,
  }).returning();
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "CREATE", "cost_center", cc!.id, "hr-service", "success", { code: parsed.data.code, name: parsed.data.name });
  return res.status(201).json(cc);
});

orgStructureRouter.get("/cost-centers/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [cc] = await db.select().from(hrCostCentersTable).where(and(eq(hrCostCentersTable.id, req.params.id as string), eq(hrCostCentersTable.tenantId, tenantId)));
  if (!cc) return errorResponse(res, 404, "NOT_FOUND", "Cost center not found");
  return res.json(cc);
});

orgStructureRouter.patch("/cost-centers/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [existing] = await db.select().from(hrCostCentersTable).where(and(eq(hrCostCentersTable.id, req.params.id as string), eq(hrCostCentersTable.tenantId, tenantId)));
  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "Cost center not found");
  const parsed = updateCostCenterSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  const updateData: Record<string, unknown> = { ...parsed.data };
  if (parsed.data.budgetAmount !== undefined) updateData["budgetAmount"] = parsed.data.budgetAmount;
  if (parsed.data.departmentId !== undefined) updateData["departmentId"] = parsed.data.departmentId ?? null;
  if (parsed.data.ownerEmployeeId !== undefined) updateData["ownerEmployeeId"] = parsed.data.ownerEmployeeId ?? null;
  const [updated] = await db.update(hrCostCentersTable).set({ ...updateData, updatedAt: new Date() }).where(eq(hrCostCentersTable.id, existing.id)).returning();
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "UPDATE", "cost_center", existing.id, "hr-service", "success", { code: parsed.data.code ?? existing.code });
  return res.json(updated);
});

orgStructureRouter.delete("/cost-centers/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [existing] = await db.select().from(hrCostCentersTable).where(and(eq(hrCostCentersTable.id, req.params.id as string), eq(hrCostCentersTable.tenantId, tenantId)));
  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "Cost center not found");
  await db.delete(hrCostCentersTable).where(eq(hrCostCentersTable.id, existing.id));
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "DELETE", "cost_center", existing.id, "hr-service", "success", { code: existing.code });
  return res.status(200).json({ success: true });
});
