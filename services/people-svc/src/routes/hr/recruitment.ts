import { Router } from "express";
import { z } from "zod";
import { eq, and, or, ilike, sql } from "drizzle-orm";
import { db } from "../../db.js";
import { hrJobPostingsTable, hrApplicantsTable, hrApplicantStageHistoryTable, hrJobTemplatesTable } from "../../schema/hr/index.js";
import { emitAuditEvent } from "../../../../shared/createService.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";
import { hireApplicant } from "./hireWorkflow.js";

export const recruitmentRouter = Router();

const APPLICANT_STAGES = ["applied", "screening", "interview", "technical_assessment", "hr_interview", "manager_interview", "offer", "accepted", "hired", "rejected"] as const;
const EMPLOYMENT_TYPES = ["full_time", "part_time", "contractor", "intern", "freelance"] as const;

const createJobPostingSchema = z.object({
  title: z.string().min(1), department: z.string().optional(), location: z.string().optional(),
  employmentType: z.enum(EMPLOYMENT_TYPES).optional(),
  description: z.string().optional(), requirements: z.string().optional(),
  status: z.enum(["draft", "open", "closed", "filled"]).optional(),
  departmentId: z.string().uuid().optional().nullable(),
  branchId: z.string().uuid().optional().nullable(),
  hiringManagerId: z.string().uuid().optional().nullable(),
  minSalary: z.coerce.string().optional().nullable(),
  maxSalary: z.coerce.string().optional().nullable(),
  salaryCurrency: z.string().optional(),
  requiredSkills: z.array(z.string()).optional().nullable(),
  requiredCertifications: z.array(z.string()).optional().nullable(),
  templateId: z.string().uuid().optional().nullable(),
});

const updateJobPostingSchema = createJobPostingSchema.partial();

const createApplicantSchema = z.object({
  jobPostingId: z.string().uuid(), name: z.string().min(1), email: z.string().email(),
  resumeFileId: z.string().uuid().optional(), applicationDate: z.string().datetime().optional(),
  stage: z.enum(APPLICANT_STAGES).optional(),
  phone: z.string().optional().nullable(),
  title: z.string().optional().nullable(),
  currentCompany: z.string().optional().nullable(),
  source: z.string().optional().nullable(),
  skills: z.array(z.string()).optional().nullable(),
  experience: z.array(z.unknown()).optional().nullable(),
  education: z.array(z.unknown()).optional().nullable(),
  certifications: z.array(z.unknown()).optional().nullable(),
  portfolioUrl: z.string().optional().nullable(),
  socialProfiles: z.record(z.string(), z.unknown()).optional().nullable(),
  expectedSalary: z.coerce.string().optional().nullable(),
  availableFrom: z.string().optional().nullable(),
});

const updateApplicantStageSchema = z.object({
  stage: z.enum(APPLICANT_STAGES),
});

const createJobTemplateSchema = z.object({
  name: z.string().min(1),
  title: z.string().optional().nullable(),
  description: z.string().optional().nullable(),
  departmentId: z.string().uuid().optional().nullable(),
  employmentType: z.enum(EMPLOYMENT_TYPES).optional(),
  minSalary: z.coerce.string().optional().nullable(),
  maxSalary: z.coerce.string().optional().nullable(),
  salaryCurrency: z.string().optional(),
  requirements: z.string().optional().nullable(),
  requiredSkills: z.array(z.string()).optional().nullable(),
  requiredCertifications: z.array(z.string()).optional().nullable(),
  isActive: z.boolean().optional(),
});

const updateJobTemplateSchema = createJobTemplateSchema.partial();

recruitmentRouter.get("/job-postings", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const { status, approvalStatus } = req.query as Record<string, string | undefined>;
  const conditions = [eq(hrJobPostingsTable.tenantId, tenantId)] as Parameters<typeof and>;
  if (status) conditions.push(eq(hrJobPostingsTable.status, status));
  if (approvalStatus) conditions.push(eq(hrJobPostingsTable.approvalStatus, approvalStatus));
  const rows = await db.select().from(hrJobPostingsTable).where(and(...conditions));
  return res.json(rows);
});

// Named single-segment routes must stay BEFORE `/:id` (repo route-ordering bug class).
recruitmentRouter.get("/job-postings/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [posting] = await db.select().from(hrJobPostingsTable).where(and(eq(hrJobPostingsTable.id, req.params.id as string), eq(hrJobPostingsTable.tenantId, tenantId)));
  if (!posting) return errorResponse(res, 404, "NOT_FOUND", "Job posting not found");
  return res.json(posting);
});

recruitmentRouter.patch("/job-postings/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [existing] = await db.select().from(hrJobPostingsTable).where(and(eq(hrJobPostingsTable.id, req.params.id as string), eq(hrJobPostingsTable.tenantId, tenantId)));
  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "Job posting not found");
  const parsed = updateJobPostingSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  const [updated] = await db.update(hrJobPostingsTable).set({ ...parsed.data, updatedAt: new Date() }).where(and(eq(hrJobPostingsTable.id, existing.id), eq(hrJobPostingsTable.tenantId, tenantId))).returning();
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "UPDATE", "job_posting", existing.id, "hr-service", "success", { status: parsed.data.status ?? null });
  return res.json(updated);
});

recruitmentRouter.delete("/job-postings/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [existing] = await db.select().from(hrJobPostingsTable).where(and(eq(hrJobPostingsTable.id, req.params.id as string), eq(hrJobPostingsTable.tenantId, tenantId)));
  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "Job posting not found");
  const applicants = await db.select({ id: hrApplicantsTable.id }).from(hrApplicantsTable).where(and(eq(hrApplicantsTable.jobPostingId, existing.id), eq(hrApplicantsTable.tenantId, tenantId)));
  if (applicants.length > 0) return errorResponse(res, 409, "CONFLICT", "Cannot delete a job posting with applicants — close it instead");
  await db.delete(hrJobPostingsTable).where(and(eq(hrJobPostingsTable.id, existing.id), eq(hrJobPostingsTable.tenantId, tenantId)));
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "DELETE", "job_posting", existing.id, "hr-service", "success");
  return res.json({ success: true });
});

recruitmentRouter.post("/job-postings", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const parsed = createJobPostingSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  // approval_status defaults to 'pending' (schema + migration 023).
  const [posting] = await db.insert(hrJobPostingsTable).values({ ...parsed.data, tenantId }).returning();
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "CREATE", "job_posting", posting!.id, "hr-service", "success", { title: parsed.data.title, approvalStatus: posting!.approvalStatus });
  return res.status(201).json(posting);
});

recruitmentRouter.post("/job-postings/:id/approve", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [existing] = await db.select().from(hrJobPostingsTable).where(and(eq(hrJobPostingsTable.id, req.params.id as string), eq(hrJobPostingsTable.tenantId, tenantId)));
  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "Job posting not found");
  if (existing.approvalStatus === "approved") return errorResponse(res, 409, "CONFLICT", "Job posting already approved");
  const userId = req.headers["x-user-id"] as string ?? null;
  const [updated] = await db.update(hrJobPostingsTable)
    .set({ approvalStatus: "approved", approvedById: userId, approvedAt: new Date(), updatedAt: new Date() })
    .where(and(eq(hrJobPostingsTable.id, existing.id), eq(hrJobPostingsTable.tenantId, tenantId)))
    .returning();
  void emitAuditEvent(tenantId, userId, "APPROVE", "job_posting", existing.id, "hr-service", "success", { approvalStatus: "approved", approvedById: userId });
  return res.json(updated);
});

recruitmentRouter.post("/job-postings/:id/reject", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [existing] = await db.select().from(hrJobPostingsTable).where(and(eq(hrJobPostingsTable.id, req.params.id as string), eq(hrJobPostingsTable.tenantId, tenantId)));
  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "Job posting not found");
  if (existing.approvalStatus === "rejected") return errorResponse(res, 409, "CONFLICT", "Job posting already rejected");
  const userId = req.headers["x-user-id"] as string ?? null;
  const [updated] = await db.update(hrJobPostingsTable)
    .set({ approvalStatus: "rejected", updatedAt: new Date() })
    .where(and(eq(hrJobPostingsTable.id, existing.id), eq(hrJobPostingsTable.tenantId, tenantId)))
    .returning();
  void emitAuditEvent(tenantId, userId, "REJECT", "job_posting", existing.id, "hr-service", "success", { approvalStatus: "rejected" });
  return res.json(updated);
});

// ── Job templates ────────────────────────────────────────────────────────────

recruitmentRouter.post("/job-templates", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const parsed = createJobTemplateSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  const [template] = await db.insert(hrJobTemplatesTable).values({ ...parsed.data, tenantId }).returning();
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "CREATE", "job_template", template!.id, "hr-service", "success", { name: parsed.data.name });
  return res.status(201).json(template);
});

recruitmentRouter.get("/job-templates", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const rows = await db.select().from(hrJobTemplatesTable).where(eq(hrJobTemplatesTable.tenantId, tenantId));
  return res.json(rows);
});

recruitmentRouter.get("/job-templates/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [template] = await db.select().from(hrJobTemplatesTable).where(and(eq(hrJobTemplatesTable.id, req.params.id as string), eq(hrJobTemplatesTable.tenantId, tenantId)));
  if (!template) return errorResponse(res, 404, "NOT_FOUND", "Job template not found");
  return res.json(template);
});

recruitmentRouter.patch("/job-templates/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [existing] = await db.select().from(hrJobTemplatesTable).where(and(eq(hrJobTemplatesTable.id, req.params.id as string), eq(hrJobTemplatesTable.tenantId, tenantId)));
  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "Job template not found");
  const parsed = updateJobTemplateSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  const [updated] = await db.update(hrJobTemplatesTable).set(parsed.data).where(and(eq(hrJobTemplatesTable.id, existing.id), eq(hrJobTemplatesTable.tenantId, tenantId))).returning();
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "UPDATE", "job_template", existing.id, "hr-service", "success", { name: parsed.data.name ?? existing.name });
  return res.json(updated);
});

recruitmentRouter.delete("/job-templates/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [existing] = await db.select().from(hrJobTemplatesTable).where(and(eq(hrJobTemplatesTable.id, req.params.id as string), eq(hrJobTemplatesTable.tenantId, tenantId)));
  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "Job template not found");
  await db.delete(hrJobTemplatesTable).where(and(eq(hrJobTemplatesTable.id, existing.id), eq(hrJobTemplatesTable.tenantId, tenantId)));
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "DELETE", "job_template", existing.id, "hr-service", "success", { name: existing.name });
  return res.json({ success: true });
});

// ── Applicants ───────────────────────────────────────────────────────────────
// Named single-segment routes (list, board) MUST be registered before
// `/applicants/:id` — otherwise /applicants/board is captured as :id.

recruitmentRouter.get("/applicants", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const { jobPostingId, stage, source, q } = req.query as Record<string, string | undefined>;
  const conditions = [eq(hrApplicantsTable.tenantId, tenantId)] as Parameters<typeof and>;
  if (jobPostingId) conditions.push(eq(hrApplicantsTable.jobPostingId, jobPostingId));
  const stageFilter = z.enum(APPLICANT_STAGES).safeParse(stage);
  if (stageFilter.success) conditions.push(eq(hrApplicantsTable.stage, stageFilter.data));
  if (source) conditions.push(eq(hrApplicantsTable.source, source));
  if (q) conditions.push(or(ilike(hrApplicantsTable.name, `%${q}%`), ilike(hrApplicantsTable.email, `%${q}%`)) as ReturnType<typeof eq>);
  const rows = await db.select().from(hrApplicantsTable).where(and(...conditions));
  return res.json(rows);
});

recruitmentRouter.get("/applicants/board", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const STAGES = APPLICANT_STAGES;
  const { jobPostingId } = req.query as Record<string, string>;
  const conditions = [eq(hrApplicantsTable.tenantId, tenantId)] as Parameters<typeof and>;
  if (jobPostingId) conditions.push(eq(hrApplicantsTable.jobPostingId, jobPostingId));
  const rows = await db.select().from(hrApplicantsTable).where(and(...conditions));
  const grouped: Record<string, typeof rows> = Object.fromEntries(STAGES.map(s => [s, []]));
  for (const applicant of rows) { const stage = applicant.stage ?? "applied"; if (!grouped[stage]) grouped[stage] = []; grouped[stage]!.push(applicant); }
  return res.json(grouped);
});

recruitmentRouter.get("/applicants/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [applicant] = await db.select().from(hrApplicantsTable).where(and(eq(hrApplicantsTable.id, req.params.id as string), eq(hrApplicantsTable.tenantId, tenantId)));
  if (!applicant) return errorResponse(res, 404, "NOT_FOUND", "Applicant not found");
  return res.json(applicant);
});

recruitmentRouter.post("/applicants", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const parsed = createApplicantSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  const [posting] = await db.select({ id: hrJobPostingsTable.id }).from(hrJobPostingsTable).where(and(eq(hrJobPostingsTable.id, parsed.data.jobPostingId), eq(hrJobPostingsTable.tenantId, tenantId)));
  if (!posting) return errorResponse(res, 404, "NOT_FOUND", "Job posting not found");

  // Duplicate detection: same tenant + same email (case-insensitive) →
  // link via duplicate_of_id and flag the created row. The row is still
  // created. NOTE: no DB-level constraint enforces this — the link is purely
  // application-level today (hr_applicants has no unique email constraint).
  const [existingDup] = await db.select({ id: hrApplicantsTable.id }).from(hrApplicantsTable)
    .where(and(eq(hrApplicantsTable.tenantId, tenantId), sql`LOWER(${hrApplicantsTable.email}) = LOWER(${parsed.data.email})`))
    .limit(1);
  const duplicateOfId = existingDup?.id ?? null;

  const [applicant] = await db.insert(hrApplicantsTable).values({
    ...parsed.data,
    tenantId,
    duplicateOfId,
    applicationDate: parsed.data.applicationDate ? new Date(parsed.data.applicationDate) : new Date(),
    availableFrom: parsed.data.availableFrom ?? null,
  }).returning();
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "CREATE", "applicant", applicant!.id, "hr-service", "success", {
    jobPostingId: parsed.data.jobPostingId, stage: applicant!.stage ?? "applied", duplicate: Boolean(duplicateOfId), duplicateOfId,
  });
  return res.status(201).json({ ...applicant, duplicate: Boolean(duplicateOfId) });
});

recruitmentRouter.patch("/applicants/:id/stage", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  const userId = req.headers["x-user-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  if (!userId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-user-id header");
  const parsed = updateApplicantStageSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  const [existing] = await db.select().from(hrApplicantsTable).where(and(eq(hrApplicantsTable.id, req.params.id as string), eq(hrApplicantsTable.tenantId, tenantId)));
  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  const fromStage = existing.stage;
  const toStage = parsed.data.stage;
  const [updated] = await db.update(hrApplicantsTable).set({ stage: toStage, updatedAt: new Date() }).where(and(eq(hrApplicantsTable.id, req.params.id as string), eq(hrApplicantsTable.tenantId, tenantId))).returning();
  await db.insert(hrApplicantStageHistoryTable).values({ tenantId, applicantId: existing.id, fromStage, toStage, changedById: userId });
  void emitAuditEvent(tenantId, userId, "STAGE_CHANGE", "applicant", existing.id, "hr-service", "success", { fromStage, toStage });
  if (toStage === "hired") {
    const outcome = await hireApplicant({ tenantId, applicantId: existing.id, jobPostingId: existing.jobPostingId, actorUserId: userId });
    return res.json({ ...updated, hired: { employeeId: outcome.employeeId, employeeNumber: outcome.employeeNumber } });
  }
  return res.json(updated);
});
