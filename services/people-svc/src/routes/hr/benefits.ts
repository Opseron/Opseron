import { Router } from "express";
import { z } from "zod";
import { eq, and, inArray } from "drizzle-orm";
import { db } from "../../db.js";
import {
  hrBenefitsTable,
  hrEmployeeBenefitsTable,
  hrEmployeesTable,
  hrPositionsTable,
} from "../../schema/hr/index.js";
import { emitAuditEvent } from "../../../../shared/createService.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";

export const benefitsRouter = Router();

// ── Shared zod schemas ──────────────────────────────────────────────────────
// Exported so the legacy benefits endpoints in contracts.ts can reuse them
// without drift (Wave 0 kept the pre-consolidation benefit CRUD there).

export const createBenefitSchema = z.object({
  name: z.string().min(1),
  type: z.enum(["health", "dental", "vision", "life_insurance", "retirement", "other"]),
  description: z.string().optional().nullable(),
  providerName: z.string().optional().nullable(),
  monthlyCost: z.string().optional().nullable(),
  currency: z.string().default("USD"),
  branchId: z.string().uuid().optional().nullable(),
  eligibilityJobLevels: z.array(z.string()).optional().nullable(),
  eligibilityRule: z.enum(["all", "job_level", "branch"]).default("all"),
  autoEnroll: z.boolean().default(false),
  isActive: z.boolean().default(true),
});

export const updateBenefitSchema = createBenefitSchema.partial();

export const enrollBenefitSchema = z.object({
  benefitId: z.string().uuid(),
  employeeContribution: z.string().optional().nullable(),
  employerContribution: z.string().optional().nullable(),
  currency: z.string().default("USD"),
  notes: z.string().optional().nullable(),
});

const approveBenefitSchema = z.object({
  approved: z.boolean().default(true),
});

// ── Types ───────────────────────────────────────────────────────────────────

type BenefitRow = typeof hrBenefitsTable.$inferSelect;
type EnrollmentRow = typeof hrEmployeeBenefitsTable.$inferSelect;
type EmployeeRow = typeof hrEmployeesTable.$inferSelect;

export interface EmployeeEligibilityContext {
  jobLevel?: string | null;
  branchId?: string | null;
}

export interface BenefitEligibility {
  eligibilityRule?: string | null;
  eligibilityJobLevels?: unknown;
  branchId?: string | null;
  isActive?: boolean | null;
}

type EnrollOutcome =
  | { error: "NOT_FOUND"; row: null }
  | { error: "ALREADY_ENROLLED"; row: null }
  | { error: null; row: EnrollmentRow };

// ── Pure eligibility helper (exported for Wave 2 QA tests) ─────────────────

export function isEmployeeEligible(
  employee: EmployeeEligibilityContext,
  benefit: BenefitEligibility,
): boolean {
  if (benefit.isActive === false) return false;
  const rule = benefit.eligibilityRule ?? "all";
  switch (rule) {
    case "branch":
      // A benefit with no branchId is tenant-global and visible to every branch.
      if (!benefit.branchId) return true;
      return Boolean(employee.branchId) && employee.branchId === benefit.branchId;
    case "job_level": {
      const levels = Array.isArray(benefit.eligibilityJobLevels)
        ? benefit.eligibilityJobLevels.map(String)
        : [];
      if (levels.length === 0) return false;
      return levels.includes(String(employee.jobLevel ?? ""));
    }
    case "all":
    default:
      return true;
  }
}

export function benefitNeedsApproval(benefit: { eligibilityRule?: string | null; autoEnroll?: boolean | null }): boolean {
  return (benefit.eligibilityRule ?? "all") !== "all" || benefit.autoEnroll === false;
}

// Resolves an employee's job level: hr_positions.grade when the employee's
// job_title maps to a position, else hr_employees.salary_grade, else null.
// The pure decision (position grade beats salary_grade; null when neither)
// is extracted for Wave 2 QA tests.
export function resolveJobLevelFromPosition(
  positionGrade: string | null | undefined,
  salaryGrade: string | null | undefined,
): string | null {
  if (positionGrade) return positionGrade;
  return salaryGrade ?? null;
}

export async function resolveEmployeeJobLevel(
  tenantId: string,
  employee: { jobTitle?: string | null; salaryGrade?: string | null },
): Promise<string | null> {
  if (employee.jobTitle) {
    const [position] = await db
      .select()
      .from(hrPositionsTable)
      .where(and(eq(hrPositionsTable.title, employee.jobTitle), eq(hrPositionsTable.tenantId, tenantId)))
      .limit(1);
    if (position?.grade) return position.grade;
  }
  return resolveJobLevelFromPosition(null, employee.salaryGrade);
}

// ── Catalog helpers (shared with the legacy contracts.ts endpoints) ────────

export async function listBenefits(
  tenantId: string,
  query: { branchId?: string; activeOnly?: boolean } = {},
): Promise<BenefitRow[]> {
  const rows = await db.select().from(hrBenefitsTable).where(eq(hrBenefitsTable.tenantId, tenantId));
  let filtered = rows;
  if (query.branchId) {
    const b = query.branchId;
    filtered = filtered.filter(r => !r.branchId || r.branchId === b);
  }
  if (query.activeOnly) filtered = filtered.filter(r => r.isActive);
  return filtered;
}

export async function getBenefitById(tenantId: string, id: string): Promise<BenefitRow | null> {
  const [row] = await db
    .select()
    .from(hrBenefitsTable)
    .where(and(eq(hrBenefitsTable.id, id), eq(hrBenefitsTable.tenantId, tenantId)));
  return row ?? null;
}

export async function createBenefit(
  tenantId: string,
  data: z.infer<typeof createBenefitSchema>,
  userId: string | null,
): Promise<BenefitRow> {
  const [row] = await db.insert(hrBenefitsTable).values({ tenantId, ...data }).returning();
  void emitAuditEvent(tenantId, userId, "CREATE", "benefit", row!.id, "hr-service", "success", {
    name: row!.name, type: row!.type, eligibilityRule: row!.eligibilityRule, autoEnroll: row!.autoEnroll,
  });
  return row!;
}

export async function updateBenefit(
  tenantId: string,
  id: string,
  data: z.infer<typeof updateBenefitSchema>,
  userId: string | null,
): Promise<BenefitRow | null> {
  const existing = await getBenefitById(tenantId, id);
  if (!existing) return null;
  const [row] = await db
    .update(hrBenefitsTable)
    .set(data)
    .where(and(eq(hrBenefitsTable.id, id), eq(hrBenefitsTable.tenantId, tenantId)))
    .returning();
  void emitAuditEvent(tenantId, userId, "UPDATE", "benefit", existing.id, "hr-service", "success", {
    name: row!.name, isActive: row!.isActive, ...data,
  });
  return row ?? null;
}

export async function deleteBenefit(
  tenantId: string,
  id: string,
  userId: string | null,
): Promise<boolean> {
  const existing = await getBenefitById(tenantId, id);
  if (!existing) return false;
  await db.delete(hrBenefitsTable).where(and(eq(hrBenefitsTable.id, id), eq(hrBenefitsTable.tenantId, tenantId)));
  void emitAuditEvent(tenantId, userId, "DELETE", "benefit", existing.id, "hr-service", "success", { name: existing.name });
  return true;
}

// ── Enrollment helpers (soft lifecycle — history is never lost) ────────────

export async function listEmployeeBenefits(
  tenantId: string,
  employeeId: string,
  includeHistory = false,
): Promise<Array<EnrollmentRow & { benefit: BenefitRow | null }>> {
  const rows = await db
    .select()
    .from(hrEmployeeBenefitsTable)
    .where(and(eq(hrEmployeeBenefitsTable.tenantId, tenantId), eq(hrEmployeeBenefitsTable.employeeId, employeeId)));
  const result = includeHistory ? rows : rows.filter(r => r.status === "active" || r.status === "pending");
  const benefitIds = [...new Set(result.map(r => r.benefitId))];
  if (benefitIds.length === 0) return result.map(r => ({ ...r, benefit: null }));
  const benefits = await db.select().from(hrBenefitsTable).where(inArray(hrBenefitsTable.id, benefitIds));
  const map = new Map(benefits.map(b => [b.id, b]));
  return result.map(r => ({ ...r, benefit: map.get(r.benefitId) ?? null }));
}

export async function enrollEmployeeBenefit(
  tenantId: string,
  employeeId: string,
  data: z.infer<typeof enrollBenefitSchema>,
  userId: string | null,
): Promise<EnrollOutcome> {
  const benefit = await getBenefitById(tenantId, data.benefitId);
  if (!benefit) return { error: "NOT_FOUND", row: null };

  const existing = await db
    .select()
    .from(hrEmployeeBenefitsTable)
    .where(and(
      eq(hrEmployeeBenefitsTable.tenantId, tenantId),
      eq(hrEmployeeBenefitsTable.employeeId, employeeId),
      eq(hrEmployeeBenefitsTable.benefitId, data.benefitId),
    ));
  if (existing.some(r => r.status === "active")) return { error: "ALREADY_ENROLLED", row: null };

  // Benefits whose eligibility_rule is scoped, or that are not auto-enrolled,
  // start as "pending" and require explicit approval before becoming active.
  const status = benefitNeedsApproval(benefit) ? "pending" : "active";
  const cancelled = existing.filter(r => r.status === "cancelled");

  if (cancelled.length > 0) {
    const target = cancelled.sort((a, b) =>
      new Date(b.cancelledAt ?? b.createdAt).getTime() - new Date(a.cancelledAt ?? a.createdAt).getTime(),
    )[0];
    const [row] = await db
      .update(hrEmployeeBenefitsTable)
      .set({
        status,
        cancelledById: null,
        cancelledAt: null,
        unenrolledAt: null,
        enrolledAt: new Date(),
        employeeContribution: data.employeeContribution ?? null,
        employerContribution: data.employerContribution ?? null,
        currency: data.currency ?? "USD",
        notes: data.notes ?? null,
      })
      .where(eq(hrEmployeeBenefitsTable.id, target!.id))
      .returning();
    void emitAuditEvent(tenantId, userId, "REACTIVATE", "employee_benefit", row!.id, "hr-service", "success", {
      employeeId, benefitId: data.benefitId, status,
    });
    return { error: null, row: row! };
  }

  const [row] = await db
    .insert(hrEmployeeBenefitsTable)
    .values({
      tenantId,
      employeeId,
      benefitId: data.benefitId,
      employeeContribution: data.employeeContribution ?? null,
      employerContribution: data.employerContribution ?? null,
      currency: data.currency ?? "USD",
      notes: data.notes ?? null,
      status,
    })
    .returning();
  void emitAuditEvent(tenantId, userId, "CREATE", "employee_benefit", row!.id, "hr-service", "success", {
    employeeId, benefitId: data.benefitId, status,
  });
  return { error: null, row: row! };
}

export async function softCancelEnrollment(
  tenantId: string,
  employeeId: string,
  enrollmentId: string,
  userId: string | null,
): Promise<{ already: boolean; row: EnrollmentRow } | null> {
  const [existing] = await db
    .select()
    .from(hrEmployeeBenefitsTable)
    .where(and(
      eq(hrEmployeeBenefitsTable.id, enrollmentId),
      eq(hrEmployeeBenefitsTable.tenantId, tenantId),
      eq(hrEmployeeBenefitsTable.employeeId, employeeId),
    ));
  if (!existing) return null;
  if (existing.status === "cancelled") return { already: true, row: existing };
  const [row] = await db
    .update(hrEmployeeBenefitsTable)
    .set({ status: "cancelled", cancelledById: userId, cancelledAt: new Date(), unenrolledAt: new Date() })
    .where(eq(hrEmployeeBenefitsTable.id, existing.id))
    .returning();
  void emitAuditEvent(tenantId, userId, "CANCEL", "employee_benefit", existing.id, "hr-service", "success", {
    employeeId, benefitId: existing.benefitId,
  });
  return { already: false, row: row! };
}

export async function approveEnrollment(
  tenantId: string,
  employeeId: string,
  enrollmentId: string,
  userId: string | null,
  approved = true,
): Promise<{ already: boolean; row: EnrollmentRow } | null> {
  const [existing] = await db
    .select()
    .from(hrEmployeeBenefitsTable)
    .where(and(
      eq(hrEmployeeBenefitsTable.id, enrollmentId),
      eq(hrEmployeeBenefitsTable.tenantId, tenantId),
      eq(hrEmployeeBenefitsTable.employeeId, employeeId),
    ));
  if (!existing) return null;
  if (approved && existing.status === "active") return { already: true, row: existing };
  const targetStatus = approved ? "active" : existing.status;
  const [row] = await db
    .update(hrEmployeeBenefitsTable)
    .set({ status: targetStatus })
    .where(eq(hrEmployeeBenefitsTable.id, existing.id))
    .returning();
  void emitAuditEvent(tenantId, userId, approved ? "APPROVE" : "REJECT", "employee_benefit", existing.id, "hr-service", "success", {
    employeeId, benefitId: existing.benefitId, fromStatus: existing.status, toStatus: targetStatus, approvedBy: userId,
  });
  return { already: false, row: row! };
}

// ── Routes ──────────────────────────────────────────────────────────────────
// Note: contracts.ts registers the legacy benefit routes FIRST (it is mounted
// before this router), so the shared paths here are reachable through
// contracts.ts. Every handler below shares the same helpers, so behavior is
// identical. The routes unique to this file (eligible, /:id GET, history,
// cancel, approve) are served exclusively from here.

benefitsRouter.get("/benefits", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const { branchId, activeOnly } = req.query as Record<string, string | undefined>;
  const rows = await listBenefits(tenantId, { branchId, activeOnly: activeOnly === "true" });
  return res.json(rows);
});

benefitsRouter.post("/benefits", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const parsed = createBenefitSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  const benefit = await createBenefit(tenantId, parsed.data, req.headers["x-user-id"] as string ?? null);
  return res.status(201).json(benefit);
});

// Named route — MUST be registered before GET /benefits/:id.
benefitsRouter.get("/benefits/eligible", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const employeeId = req.query["employeeId"];
  if (!employeeId || typeof employeeId !== "string") return errorResponse(res, 422, "VALIDATION_ERROR", "employeeId query parameter is required");
  const [employee] = await db
    .select()
    .from(hrEmployeesTable)
    .where(and(eq(hrEmployeesTable.id, employeeId), eq(hrEmployeesTable.tenantId, tenantId)));
  if (!employee) return errorResponse(res, 404, "NOT_FOUND", "Employee not found");
  const jobLevel = await resolveEmployeeJobLevel(tenantId, employee);
  const context: EmployeeEligibilityContext = { jobLevel, branchId: employee.branchId };
  const benefits = await db.select().from(hrBenefitsTable).where(eq(hrBenefitsTable.tenantId, tenantId));
  const eligible = benefits.filter(b => isEmployeeEligible(context, b));
  return res.json(eligible);
});

benefitsRouter.get("/benefits/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const benefit = await getBenefitById(tenantId, req.params.id as string);
  if (!benefit) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  return res.json(benefit);
});

benefitsRouter.patch("/benefits/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const parsed = updateBenefitSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  const updated = await updateBenefit(tenantId, req.params.id as string, parsed.data, req.headers["x-user-id"] as string ?? null);
  if (!updated) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  return res.json(updated);
});

benefitsRouter.delete("/benefits/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const deleted = await deleteBenefit(tenantId, req.params.id as string, req.headers["x-user-id"] as string ?? null);
  if (!deleted) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  return res.status(200).json({ success: true });
});

// Employee-scoped enrollment history (all rows, including cancelled).
benefitsRouter.get("/employees/:employeeId/benefits/history", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const rows = await listEmployeeBenefits(tenantId, req.params.employeeId as string, true);
  return res.json(rows);
});

benefitsRouter.get("/employees/:employeeId/benefits", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const rows = await listEmployeeBenefits(tenantId, req.params.employeeId as string);
  return res.json(rows);
});

benefitsRouter.post("/employees/:employeeId/benefits", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const parsed = enrollBenefitSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  const result = await enrollEmployeeBenefit(tenantId, req.params.employeeId as string, parsed.data, req.headers["x-user-id"] as string ?? null);
  if (result.error === "NOT_FOUND") return errorResponse(res, 404, "NOT_FOUND", "Benefit not found");
  if (result.error === "ALREADY_ENROLLED") return errorResponse(res, 409, "BENEFIT_ALREADY_ENROLLED", "Employee already enrolled in this benefit");
  return res.status(201).json(result.row);
});

benefitsRouter.post("/employees/:employeeId/benefits/:enrollmentId/cancel", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const result = await softCancelEnrollment(tenantId, req.params.employeeId as string, req.params.enrollmentId as string, req.headers["x-user-id"] as string ?? null);
  if (!result) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  return res.json(result.row);
});

benefitsRouter.post("/employees/:employeeId/benefits/:enrollmentId/approve", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const parsed = approveBenefitSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  const result = await approveEnrollment(tenantId, req.params.employeeId as string, req.params.enrollmentId as string, req.headers["x-user-id"] as string ?? null, parsed.data.approved);
  if (!result) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  return res.json(result.row);
});
