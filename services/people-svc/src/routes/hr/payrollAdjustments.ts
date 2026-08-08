import { Router } from "express";
import { z } from "zod";
import { eq, and, desc } from "drizzle-orm";
import { db } from "../../db.js";
import { hrPayrollAdjustmentsTable, hrPayrollRunsTable } from "../../schema/hr/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";

export const payrollAdjustmentsRouter = Router();

const signedAmountSchema = z
  .union([z.number(), z.string().regex(/^-?\d+(\.\d{1,2})?$/, "amount must be a signed decimal")])
  .transform((v) => (typeof v === "number" ? String(v) : v));

const createAdjustmentSchema = z.object({
  payrollRunId: z.string().uuid(),
  employeeId: z.string().uuid().optional().nullable(),
  adjustmentType: z.string().optional().nullable(),
  amount: signedAmountSchema,
  reason: z.string().optional().nullable(),
});

const updateAdjustmentSchema = createAdjustmentSchema.partial();

payrollAdjustmentsRouter.get("/payroll-adjustments", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const payrollRunId = req.query["payrollRunId"] as string | undefined;
  const employeeId = req.query["employeeId"] as string | undefined;
  const conditions = [eq(hrPayrollAdjustmentsTable.tenantId, tenantId)];
  if (payrollRunId) conditions.push(eq(hrPayrollAdjustmentsTable.payrollRunId, payrollRunId));
  if (employeeId) conditions.push(eq(hrPayrollAdjustmentsTable.employeeId, employeeId));
  const rows = await db.select().from(hrPayrollAdjustmentsTable).where(and(...conditions)).orderBy(desc(hrPayrollAdjustmentsTable.createdAt));
  return res.json(rows);
});

payrollAdjustmentsRouter.post("/payroll-adjustments", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const parsed = createAdjustmentSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 422, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  const { payrollRunId, employeeId, adjustmentType, amount, reason } = parsed.data;
  const [run] = await db.select().from(hrPayrollRunsTable).where(and(eq(hrPayrollRunsTable.id, payrollRunId), eq(hrPayrollRunsTable.tenantId, tenantId)));
  if (!run) return errorResponse(res, 404, "NOT_FOUND", "Payroll run not found");
  if (run.locked) return errorResponse(res, 423, "LOCKED", "Payroll run is locked — adjustments are not allowed");
  const [row] = await db
    .insert(hrPayrollAdjustmentsTable)
    .values({
      tenantId,
      payrollRunId,
      employeeId: employeeId ?? null,
      adjustmentType: adjustmentType ?? null,
      amount,
      reason: reason ?? null,
      createdBy: (req.headers["x-user-id"] as string) ?? null,
    })
    .returning();
  return res.status(201).json(row);
});

payrollAdjustmentsRouter.get("/payroll-adjustments/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [row] = await db.select().from(hrPayrollAdjustmentsTable).where(and(eq(hrPayrollAdjustmentsTable.id, req.params.id as string), eq(hrPayrollAdjustmentsTable.tenantId, tenantId)));
  if (!row) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  return res.json(row);
});

payrollAdjustmentsRouter.patch("/payroll-adjustments/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [existing] = await db.select().from(hrPayrollAdjustmentsTable).where(and(eq(hrPayrollAdjustmentsTable.id, req.params.id as string), eq(hrPayrollAdjustmentsTable.tenantId, tenantId)));
  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  const parsed = updateAdjustmentSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 422, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  const { payrollRunId: _ignored, ...rest } = parsed.data;
  const updates: Partial<typeof hrPayrollAdjustmentsTable.$inferInsert> = { ...rest };
  const [updated] = await db.update(hrPayrollAdjustmentsTable).set(updates).where(eq(hrPayrollAdjustmentsTable.id, existing.id)).returning();
  return res.json(updated);
});

payrollAdjustmentsRouter.delete("/payroll-adjustments/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [existing] = await db.select().from(hrPayrollAdjustmentsTable).where(and(eq(hrPayrollAdjustmentsTable.id, req.params.id as string), eq(hrPayrollAdjustmentsTable.tenantId, tenantId)));
  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  const [run] = await db.select().from(hrPayrollRunsTable).where(and(eq(hrPayrollRunsTable.id, existing.payrollRunId), eq(hrPayrollRunsTable.tenantId, tenantId)));
  if (run?.locked) return errorResponse(res, 423, "LOCKED", "Payroll run is locked — adjustments are not allowed");
  await db.delete(hrPayrollAdjustmentsTable).where(eq(hrPayrollAdjustmentsTable.id, existing.id));
  return res.json({ success: true });
});
