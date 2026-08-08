import { Router } from "express";
import { z } from "zod";
import { eq, and } from "drizzle-orm";
import { db } from "../../db.js";
import { hrEmployeeContractsTable } from "../../schema/hr/index.js";
import { emitAuditEvent } from "../../../../shared/createService.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";
import { internalAuthHeaders } from "@Opseron/shared/middleware/requireInternalToken.js";
import {
  createBenefitSchema,
  updateBenefitSchema,
  enrollBenefitSchema,
  createBenefit,
  updateBenefit,
  deleteBenefit,
  listBenefits,
  listEmployeeBenefits,
  enrollEmployeeBenefit,
  softCancelEnrollment,
} from "./benefits.js";

export const contractsRouter = Router();

async function emitWorkflowEvent(tenantId: string, eventType: string, payload: Record<string, unknown>): Promise<void> {
  const url = process.env["WORKFLOW_SERVICE_URL"] ?? "http://localhost:3007";
  await fetch(`${url}/internal/events`, {
    method: "POST", headers: { "Content-Type": "application/json", ...internalAuthHeaders() },
    body: JSON.stringify({ eventType, tenantId, payload }),
  }).catch((err: unknown) => console.warn(`[contracts] Failed to emit ${eventType}:`, err));
}

const createContractSchema = z.object({
  employeeId: z.string().uuid(),
  contractType: z.enum(["permanent", "fixed_term", "probation", "freelance"]).default("permanent"),
  startDate: z.string().datetime(), endDate: z.string().datetime().optional().nullable(),
  wageType: z.enum(["monthly", "hourly", "annual"]).default("monthly"),
  wage: z.string(), currency: z.string().default("USD"),
  trialEndDate: z.string().datetime().optional().nullable(),
  status: z.enum(["draft", "active", "expired", "terminated"]).default("draft"),
  notes: z.string().optional().nullable(),
});

const updateContractSchema = createContractSchema.partial().omit({ employeeId: true });

// NOTE: the benefit zod schemas + all benefit logic live in benefits.ts
// (shared with the richer /api/hr/benefits router). The routes registered
// below are the Wave-0 endpoints the frontend already depends on — they
// delegate to the same helpers so behavior (soft-cancel, eligibility-aware
// enrollment status) is identical to the new router.

contractsRouter.get("/employees/:employeeId/contracts", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const rows = await db.select().from(hrEmployeeContractsTable).where(and(eq(hrEmployeeContractsTable.tenantId, tenantId), eq(hrEmployeeContractsTable.employeeId, req.params.employeeId as string)));
  return res.json(rows);
});

contractsRouter.post("/employees/:employeeId/contracts", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const parsed = createContractSchema.safeParse({ ...req.body, employeeId: req.params.employeeId });
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  const { startDate, endDate, trialEndDate, ...rest } = parsed.data;
  const [contract] = await db.insert(hrEmployeeContractsTable).values({ tenantId, ...rest, startDate: new Date(startDate), endDate: endDate ? new Date(endDate) : null, trialEndDate: trialEndDate ? new Date(trialEndDate) : null }).returning();
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "CREATE", "employee_contract", contract!.id, "hr-service", "success", { employeeId: req.params.employeeId, contractType: contract!.contractType, status: contract!.status });
  return res.status(201).json(contract);
});

contractsRouter.patch("/contracts/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [existing] = await db.select().from(hrEmployeeContractsTable).where(and(eq(hrEmployeeContractsTable.id, req.params.id as string), eq(hrEmployeeContractsTable.tenantId, tenantId)));
  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  const parsed = updateContractSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  const { startDate, endDate, trialEndDate, ...rest } = parsed.data;
  const updates: Record<string, unknown> = { ...rest, updatedAt: new Date() };
  if (startDate !== undefined) updates["startDate"] = new Date(startDate);
  if (endDate !== undefined) updates["endDate"] = endDate ? new Date(endDate) : null;
  if (trialEndDate !== undefined) updates["trialEndDate"] = trialEndDate ? new Date(trialEndDate) : null;
  const [updated] = await db.update(hrEmployeeContractsTable).set(updates).where(eq(hrEmployeeContractsTable.id, existing.id)).returning();
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "UPDATE", "employee_contract", existing.id, "hr-service", "success", { status: updates["status"] as string | null ?? null });
  return res.json(updated);
});

contractsRouter.delete("/contracts/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [existing] = await db.select().from(hrEmployeeContractsTable).where(and(eq(hrEmployeeContractsTable.id, req.params.id as string), eq(hrEmployeeContractsTable.tenantId, tenantId)));
  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  await db.delete(hrEmployeeContractsTable).where(eq(hrEmployeeContractsTable.id, existing.id));
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "DELETE", "employee_contract", existing.id, "hr-service", "success");
  return res.status(200).json({ success: true });
});

contractsRouter.get("/benefits", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const { branchId, activeOnly } = req.query as Record<string, string | undefined>;
  const rows = await listBenefits(tenantId, { branchId, activeOnly: activeOnly === "true" });
  return res.json(rows);
});

contractsRouter.post("/benefits", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const parsed = createBenefitSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  const benefit = await createBenefit(tenantId, parsed.data, req.headers["x-user-id"] as string ?? null);
  return res.status(201).json(benefit);
});

contractsRouter.patch("/benefits/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const parsed = updateBenefitSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  const updated = await updateBenefit(tenantId, req.params.id as string, parsed.data, req.headers["x-user-id"] as string ?? null);
  if (!updated) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  return res.json(updated);
});

contractsRouter.delete("/benefits/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const deleted = await deleteBenefit(tenantId, req.params.id as string, req.headers["x-user-id"] as string ?? null);
  if (!deleted) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  return res.status(200).json({ success: true });
});

contractsRouter.get("/employees/:employeeId/benefits", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const rows = await listEmployeeBenefits(tenantId, req.params.employeeId as string);
  return res.json(rows);
});

contractsRouter.post("/employees/:employeeId/benefits", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const parsed = enrollBenefitSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  const result = await enrollEmployeeBenefit(tenantId, req.params.employeeId as string, parsed.data, req.headers["x-user-id"] as string ?? null);
  if (result.error === "NOT_FOUND") return errorResponse(res, 404, "NOT_FOUND", "Benefit not found");
  if (result.error === "ALREADY_ENROLLED") return errorResponse(res, 409, "BENEFIT_ALREADY_ENROLLED", "Employee already enrolled in this benefit");
  return res.status(201).json(result.row);
});

// Hard-DELETE kept for backward compatibility, but it now performs a SOFT
// cancel (status='cancelled' + cancelled_by_id + cancelled_at) so enrollment
// history is never lost. Use POST .../benefits/:enrollmentId/cancel for the
// explicit soft-cancel contract.
contractsRouter.delete("/employees/:employeeId/benefits/:enrollmentId", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const result = await softCancelEnrollment(tenantId, req.params.employeeId as string, req.params.enrollmentId as string, req.headers["x-user-id"] as string ?? null);
  if (!result) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  return res.status(200).json({ success: true });
});

contractsRouter.post("/internal/check-expiring-contracts", async (req, res) => {
  const tenantId = (req.headers["x-tenant-id"] as string | undefined) ?? (req.body?.tenantId as string | undefined);
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing tenantId");
  const now = new Date();
  const thirtyDaysFromNow = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
  const contracts = await db.select().from(hrEmployeeContractsTable).where(eq(hrEmployeeContractsTable.tenantId, tenantId));
  const expiring = contracts.filter(c => { if (!c.endDate || c.status !== "active") return false; const end = new Date(c.endDate); return end >= now && end <= thirtyDaysFromNow; });
  for (const contract of expiring) {
    const daysUntilExpiry = Math.ceil((new Date(contract.endDate!).getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
    await emitWorkflowEvent(tenantId, "contract_expiring", { contractId: contract.id, employeeId: contract.employeeId, daysUntilExpiry, endDate: contract.endDate });
  }
  return res.json({ checked: contracts.length, expiring: expiring.length });
});
