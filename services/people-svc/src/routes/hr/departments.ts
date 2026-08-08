import { Router } from "express";
import { z } from "zod";
import { eq, and } from "drizzle-orm";
import { db } from "../../db.js";
import { hrDepartmentsTable, hrEmployeesTable } from "../../schema/hr/index.js";
import { emitAuditEvent } from "../../../../shared/createService.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";

export const departmentsRouter = Router();

// NOTE (org-chart): the org chart should derive from hr_employees.manager_id as
// the primary report and hr_reporting_lines (report_type primary/matrix) for
// matrix/reporting-history. Keeping the two sources consistent is the caller's
// responsibility: PATCH /employees (E1's file) sets hr_employees.manager_id
// directly, and POST /reporting-lines keeps the reporting history + matrix.
// This route deliberately does not cascade between the two to avoid a
// cross-file coupling.

function toDateOnly(v: string | null | undefined): string | null {
  if (!v) return null;
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return v;
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
}

const createDepartmentSchema = z.object({
  name: z.string().min(1),
  parentDepartmentId: z.string().uuid().optional().nullable(),
  managerId: z.string().uuid().optional().nullable(),
  costCenterId: z.string().uuid().optional().nullable(),
  code: z.string().optional().nullable(),
  branchId: z.string().uuid().optional().nullable(),
  effectiveFrom: z.string().optional().nullable(),
  effectiveTo: z.string().optional().nullable(),
  archived: z.boolean().optional(),
});

const updateDepartmentSchema = createDepartmentSchema.partial();

departmentsRouter.get("/departments", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const rows = await db.select().from(hrDepartmentsTable).where(eq(hrDepartmentsTable.tenantId, tenantId));
  const archivedParam = req.query["archived"];
  if (archivedParam !== undefined) {
    return res.json(rows.filter((r) => r.archived === (archivedParam === "true")));
  }
  return res.json(rows);
});

departmentsRouter.get("/departments/tree", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const rows = await db.select().from(hrDepartmentsTable).where(eq(hrDepartmentsTable.tenantId, tenantId));
  type DeptNode = typeof rows[number] & { children: DeptNode[] };
  const map = new Map<string, DeptNode>();
  for (const row of rows) { map.set(row.id, { ...row, children: [] }); }
  const roots: DeptNode[] = [];
  for (const node of map.values()) {
    if (node.parentDepartmentId && map.has(node.parentDepartmentId)) { map.get(node.parentDepartmentId)!.children.push(node); }
    else { roots.push(node); }
  }
  return res.json(roots);
});

// Org-history read: reconstructs the department's effective timeline from its
// current row (no dedicated history table exists yet). A full history would
// need an audit-log join — noted for Wave 2 QA.
departmentsRouter.get("/departments/:id/history", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [dept] = await db.select().from(hrDepartmentsTable).where(and(eq(hrDepartmentsTable.id, req.params.id as string), eq(hrDepartmentsTable.tenantId, tenantId)));
  if (!dept) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  const history: Array<Record<string, unknown>> = [
    { event: "created", at: dept.createdAt },
    { event: "effective_window", from: dept.effectiveFrom, to: dept.effectiveTo },
  ];
  if (dept.archived) history.push({ event: "archived", at: new Date().toISOString() });
  return res.json({ ...dept, history });
});

departmentsRouter.get("/departments/:id/employees", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [dept] = await db.select().from(hrDepartmentsTable).where(and(eq(hrDepartmentsTable.id, req.params.id as string), eq(hrDepartmentsTable.tenantId, tenantId)));
  if (!dept) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  const employees = await db.select().from(hrEmployeesTable).where(and(eq(hrEmployeesTable.departmentId, req.params.id as string), eq(hrEmployeesTable.tenantId, tenantId)));
  return res.json(employees);
});

departmentsRouter.post("/departments", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const parsed = createDepartmentSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  const branchId = req.headers["x-branch-id"] as string | undefined;
  const [dept] = await db.insert(hrDepartmentsTable).values({
    tenantId,
    ...parsed.data,
    branchId: branchId ?? parsed.data.branchId ?? null,
    effectiveFrom: toDateOnly(parsed.data.effectiveFrom),
    effectiveTo: toDateOnly(parsed.data.effectiveTo),
  }).returning();
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "CREATE", "department", dept!.id, "hr-service", "success", { name: parsed.data.name });
  return res.status(201).json(dept);
});

departmentsRouter.patch("/departments/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [existing] = await db.select().from(hrDepartmentsTable).where(and(eq(hrDepartmentsTable.id, req.params.id as string), eq(hrDepartmentsTable.tenantId, tenantId)));
  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  const parsed = updateDepartmentSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  const updateData: Record<string, unknown> = { ...parsed.data };
  if (parsed.data.effectiveFrom !== undefined) updateData["effectiveFrom"] = toDateOnly(parsed.data.effectiveFrom);
  if (parsed.data.effectiveTo !== undefined) updateData["effectiveTo"] = toDateOnly(parsed.data.effectiveTo);
  if (parsed.data.branchId !== undefined) updateData["branchId"] = parsed.data.branchId ?? null;
  if (parsed.data.parentDepartmentId !== undefined) updateData["parentDepartmentId"] = parsed.data.parentDepartmentId ?? null;
  if (parsed.data.managerId !== undefined) updateData["managerId"] = parsed.data.managerId ?? null;
  if (parsed.data.costCenterId !== undefined) updateData["costCenterId"] = parsed.data.costCenterId ?? null;
  const [updated] = await db.update(hrDepartmentsTable).set(updateData).where(eq(hrDepartmentsTable.id, existing.id)).returning();
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "UPDATE", "department", existing.id, "hr-service", "success", { name: parsed.data.name ?? existing.name });
  return res.json(updated);
});

departmentsRouter.delete("/departments/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [existing] = await db.select().from(hrDepartmentsTable).where(and(eq(hrDepartmentsTable.id, req.params.id as string), eq(hrDepartmentsTable.tenantId, tenantId)));
  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  // Soft delete: mark archived instead of hard-deleting (departments have FK
  // children across HR + employees reference department_id).
  await db.update(hrDepartmentsTable).set({ archived: true }).where(eq(hrDepartmentsTable.id, existing.id));
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "DELETE", "department", existing.id, "hr-service", "success", { name: existing.name, softDelete: true });
  return res.status(200).json({ success: true, softDelete: true });
});
