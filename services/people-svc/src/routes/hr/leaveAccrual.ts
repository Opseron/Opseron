import { Router } from "express";
import { z } from "zod";
import { eq, and } from "drizzle-orm";
import { db } from "../../db.js";
import { hrLeaveAccrualRulesTable, hrLeaveBalancesTable, hrEmployeesTable } from "../../schema/hr/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";

export const leaveAccrualRouter = Router();

const createRuleSchema = z.object({
  name: z.string().min(1), leaveType: z.enum(["annual", "sick", "maternity", "paternity", "unpaid", "custom"]),
  accrualMethod: z.enum(["monthly", "annual"]).default("monthly"),
  accrualAmount: z.string(), maxBalance: z.string().optional().nullable(),
  minTenureMonths: z.number().int().min(0).default(0),
  appliesTo: z.enum(["all", "full_time", "part_time", "contractor", "intern", "freelance"]).default("all"),
  isActive: z.boolean().default(true),
});

const updateRuleSchema = createRuleSchema.partial();

leaveAccrualRouter.get("/leave-accrual-rules", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const isActiveFilter = req.query["isActive"];
  let query = db.select().from(hrLeaveAccrualRulesTable).where(eq(hrLeaveAccrualRulesTable.tenantId, tenantId));
  const rows = await query;
  const filtered = isActiveFilter !== undefined ? rows.filter((r) => r.isActive === (isActiveFilter === "true")) : rows;
  return res.json(filtered);
});

leaveAccrualRouter.post("/leave-accrual-rules", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const parsed = createRuleSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  const [rule] = await db.insert(hrLeaveAccrualRulesTable).values({ tenantId, ...parsed.data }).returning();
  return res.status(201).json(rule);
});

leaveAccrualRouter.patch("/leave-accrual-rules/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [existing] = await db.select().from(hrLeaveAccrualRulesTable).where(and(eq(hrLeaveAccrualRulesTable.id, req.params.id as string), eq(hrLeaveAccrualRulesTable.tenantId, tenantId)));
  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  const parsed = updateRuleSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  const [updated] = await db.update(hrLeaveAccrualRulesTable).set({ ...parsed.data, updatedAt: new Date() }).where(eq(hrLeaveAccrualRulesTable.id, existing.id)).returning();
  return res.json(updated);
});

leaveAccrualRouter.delete("/leave-accrual-rules/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [existing] = await db.select().from(hrLeaveAccrualRulesTable).where(and(eq(hrLeaveAccrualRulesTable.id, req.params.id as string), eq(hrLeaveAccrualRulesTable.tenantId, tenantId)));
  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  await db.delete(hrLeaveAccrualRulesTable).where(eq(hrLeaveAccrualRulesTable.id, existing.id));
  return res.status(200).json({ success: true });
});

leaveAccrualRouter.post("/internal/leave-accrual/process", async (req, res) => {
  const tenantId = (req.headers["x-tenant-id"] as string | undefined) ?? (req.body?.tenantId as string | undefined);
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing tenantId");
  const now = new Date();
  const currentYear = now.getFullYear();
  const rules = await db.select().from(hrLeaveAccrualRulesTable).where(and(eq(hrLeaveAccrualRulesTable.tenantId, tenantId), eq(hrLeaveAccrualRulesTable.isActive, true)));
  if (rules.length === 0) { return res.json({ processed: 0, skipped: 0, message: "No active accrual rules" }); }
  const employees = await db.select().from(hrEmployeesTable).where(and(eq(hrEmployeesTable.tenantId, tenantId), eq(hrEmployeesTable.status, "active")));
  let processed = 0, skipped = 0;
  for (const employee of employees) {
    const hireDate = new Date(employee.hireDate);
    const tenureMonths = (now.getFullYear() - hireDate.getFullYear()) * 12 + (now.getMonth() - hireDate.getMonth());
    for (const rule of rules) {
      if (tenureMonths < rule.minTenureMonths) { skipped++; continue; }
      if (rule.appliesTo !== "all" && employee.employmentType !== rule.appliesTo) { skipped++; continue; }
      if (rule.accrualMethod !== "monthly") { skipped++; continue; }
      const accrualAmount = parseFloat(rule.accrualAmount);
      const [existingBalance] = await db.select().from(hrLeaveBalancesTable).where(and(eq(hrLeaveBalancesTable.tenantId, tenantId), eq(hrLeaveBalancesTable.employeeId, employee.id), eq(hrLeaveBalancesTable.leaveType, rule.leaveType), eq(hrLeaveBalancesTable.year, currentYear)));
      if (existingBalance) {
        const currentBalance = parseFloat(existingBalance.balanceDays);
        const maxBalance = rule.maxBalance ? parseFloat(rule.maxBalance) : Infinity;
        const newBalance = Math.min(currentBalance + accrualAmount, maxBalance);
        if (newBalance > currentBalance) { await db.update(hrLeaveBalancesTable).set({ balanceDays: String(newBalance) }).where(eq(hrLeaveBalancesTable.id, existingBalance.id)); processed++; }
        else { skipped++; }
      } else {
        const maxBalance = rule.maxBalance ? parseFloat(rule.maxBalance) : Infinity;
        const initialBalance = Math.min(accrualAmount, maxBalance);
        await db.insert(hrLeaveBalancesTable).values({ tenantId, employeeId: employee.id, leaveType: rule.leaveType, balanceDays: String(initialBalance), year: currentYear });
        processed++;
      }
    }
  }
  return res.json({ processed, skipped, employeesChecked: employees.length, rulesApplied: rules.length });
});
