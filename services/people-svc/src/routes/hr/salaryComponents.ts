import { Router } from "express";
import { z } from "zod";
import { eq, and } from "drizzle-orm";
import { db } from "../../db.js";
import { hrSalaryComponentsTable } from "../../schema/hr/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";

export const salaryComponentsRouter = Router();

const componentTypeEnum = z.enum(["basic", "bonus", "commission", "overtime", "allowance", "benefit", "deduction"]);

const amountSchema = z
  .union([z.number(), z.string().regex(/^\d+(\.\d{1,2})?$/, "amount must be a positive decimal")])
  .transform((v) => (typeof v === "number" ? String(v) : v));

const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "expected YYYY-MM-DD").nullable().optional();

const createComponentSchema = z.object({
  employeeId: z.string().uuid(),
  componentType: componentTypeEnum.default("basic"),
  name: z.string().min(1),
  amount: amountSchema,
  isRecurring: z.boolean().default(true),
  effectiveFrom: dateSchema,
  effectiveTo: dateSchema,
});

const updateComponentSchema = createComponentSchema.partial();

salaryComponentsRouter.get("/salary-components", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const employeeId = req.query["employeeId"] as string | undefined;
  const conditions = [eq(hrSalaryComponentsTable.tenantId, tenantId)];
  if (employeeId) conditions.push(eq(hrSalaryComponentsTable.employeeId, employeeId));
  const rows = await db.select().from(hrSalaryComponentsTable).where(and(...conditions));
  return res.json(rows);
});

salaryComponentsRouter.post("/salary-components", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const parsed = createComponentSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 422, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  const { effectiveFrom, effectiveTo, ...rest } = parsed.data;
  const [row] = await db
    .insert(hrSalaryComponentsTable)
    .values({ tenantId, ...rest, effectiveFrom: effectiveFrom ?? null, effectiveTo: effectiveTo ?? null })
    .returning();
  return res.status(201).json(row);
});

salaryComponentsRouter.get("/salary-components/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [row] = await db.select().from(hrSalaryComponentsTable).where(and(eq(hrSalaryComponentsTable.id, req.params.id as string), eq(hrSalaryComponentsTable.tenantId, tenantId)));
  if (!row) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  return res.json(row);
});

salaryComponentsRouter.patch("/salary-components/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [existing] = await db.select().from(hrSalaryComponentsTable).where(and(eq(hrSalaryComponentsTable.id, req.params.id as string), eq(hrSalaryComponentsTable.tenantId, tenantId)));
  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  const parsed = updateComponentSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 422, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  const { effectiveFrom, effectiveTo, employeeId, ...rest } = parsed.data;
  const updates: Partial<typeof hrSalaryComponentsTable.$inferInsert> = { ...rest, updatedAt: new Date() };
  if (employeeId !== undefined) updates.employeeId = employeeId;
  if (effectiveFrom !== undefined) updates.effectiveFrom = effectiveFrom ?? null;
  if (effectiveTo !== undefined) updates.effectiveTo = effectiveTo ?? null;
  const [updated] = await db.update(hrSalaryComponentsTable).set(updates).where(eq(hrSalaryComponentsTable.id, existing.id)).returning();
  return res.json(updated);
});

salaryComponentsRouter.delete("/salary-components/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [existing] = await db.select().from(hrSalaryComponentsTable).where(and(eq(hrSalaryComponentsTable.id, req.params.id as string), eq(hrSalaryComponentsTable.tenantId, tenantId)));
  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  await db.delete(hrSalaryComponentsTable).where(eq(hrSalaryComponentsTable.id, existing.id));
  return res.json({ success: true });
});
