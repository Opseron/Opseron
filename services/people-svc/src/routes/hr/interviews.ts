import { Router } from "express";
import { z } from "zod";
import { eq, and } from "drizzle-orm";
import { db } from "../../db.js";
import { hrInterviewsTable, hrInterviewFeedbackTable, hrApplicantsTable } from "../../schema/hr/index.js";
import { emitAuditEvent } from "../../../../shared/createService.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";

export const interviewsRouter = Router();

const APPLICANT_STAGES = ["applied", "screening", "interview", "technical_assessment", "hr_interview", "manager_interview", "offer", "accepted", "hired", "rejected"] as const;
const INTERVIEW_STATUSES = ["scheduled", "in_progress", "completed", "cancelled", "no_show"] as const;

const createInterviewSchema = z.object({
  applicantId: z.string().uuid(),
  jobPostingId: z.string().uuid().optional().nullable(),
  round: z.number().int().min(1).optional(),
  stage: z.enum(APPLICANT_STAGES).optional(),
  scheduledAt: z.string().datetime().optional().nullable(),
  durationMinutes: z.number().int().optional().nullable(),
  location: z.string().optional().nullable(),
  meetingUrl: z.string().optional().nullable(),
  interviewerIds: z.array(z.string().uuid()).optional(),
  status: z.enum(INTERVIEW_STATUSES).optional(),
});

const updateInterviewSchema = createInterviewSchema.omit({ applicantId: true, jobPostingId: true }).partial();

const createFeedbackSchema = z.object({
  interviewerId: z.string().uuid().optional().nullable(),
  rating: z.number().int().min(1).max(5).optional().nullable(),
  scores: z.record(z.string(), z.unknown()).optional().nullable(),
  feedback: z.string().optional().nullable(),
});

interviewsRouter.post("/interviews", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const parsed = createInterviewSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  const [applicant] = await db.select({ id: hrApplicantsTable.id }).from(hrApplicantsTable)
    .where(and(eq(hrApplicantsTable.id, parsed.data.applicantId), eq(hrApplicantsTable.tenantId, tenantId)));
  if (!applicant) return errorResponse(res, 404, "NOT_FOUND", "Applicant not found");
  const [interview] = await db.insert(hrInterviewsTable).values({
    tenantId,
    applicantId: parsed.data.applicantId,
    jobPostingId: parsed.data.jobPostingId ?? null,
    round: parsed.data.round,
    stageEnum: parsed.data.stage,
    scheduledAt: parsed.data.scheduledAt ? new Date(parsed.data.scheduledAt) : null,
    durationMinutes: parsed.data.durationMinutes ?? null,
    location: parsed.data.location ?? null,
    meetingUrl: parsed.data.meetingUrl ?? null,
    interviewerIds: parsed.data.interviewerIds ?? [],
    status: parsed.data.status ?? "scheduled",
  }).returning();
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "CREATE", "interview", interview!.id, "hr-service", "success", {
    applicantId: parsed.data.applicantId, jobPostingId: parsed.data.jobPostingId ?? null, round: interview!.round, status: interview!.status,
  });
  return res.status(201).json(interview);
});

interviewsRouter.get("/interviews", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const { applicantId, jobPostingId } = req.query as Record<string, string | undefined>;
  const conditions = [eq(hrInterviewsTable.tenantId, tenantId)] as Parameters<typeof and>;
  if (applicantId) conditions.push(eq(hrInterviewsTable.applicantId, applicantId));
  if (jobPostingId) conditions.push(eq(hrInterviewsTable.jobPostingId, jobPostingId));
  const rows = await db.select().from(hrInterviewsTable).where(and(...conditions));
  return res.json(rows);
});

interviewsRouter.get("/interviews/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [interview] = await db.select().from(hrInterviewsTable).where(and(eq(hrInterviewsTable.id, req.params.id as string), eq(hrInterviewsTable.tenantId, tenantId)));
  if (!interview) return errorResponse(res, 404, "NOT_FOUND", "Interview not found");
  return res.json(interview);
});

interviewsRouter.patch("/interviews/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [existing] = await db.select().from(hrInterviewsTable).where(and(eq(hrInterviewsTable.id, req.params.id as string), eq(hrInterviewsTable.tenantId, tenantId)));
  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "Interview not found");
  const parsed = updateInterviewSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  const updates: Record<string, unknown> = { updatedAt: new Date() };
  if (parsed.data.round !== undefined) updates["round"] = parsed.data.round;
  if (parsed.data.stage !== undefined) updates["stageEnum"] = parsed.data.stage;
  if (parsed.data.scheduledAt !== undefined) updates["scheduledAt"] = parsed.data.scheduledAt ? new Date(parsed.data.scheduledAt) : null;
  if (parsed.data.durationMinutes !== undefined) updates["durationMinutes"] = parsed.data.durationMinutes;
  if (parsed.data.location !== undefined) updates["location"] = parsed.data.location ?? null;
  if (parsed.data.meetingUrl !== undefined) updates["meetingUrl"] = parsed.data.meetingUrl ?? null;
  if (parsed.data.interviewerIds !== undefined) updates["interviewerIds"] = parsed.data.interviewerIds;
  if (parsed.data.status !== undefined) updates["status"] = parsed.data.status;
  const [updated] = await db.update(hrInterviewsTable).set(updates).where(eq(hrInterviewsTable.id, existing.id)).returning();
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "UPDATE", "interview", existing.id, "hr-service", "success", {
    status: parsed.data.status ?? null, scheduledAt: parsed.data.scheduledAt ?? null,
  });
  return res.json(updated);
});

interviewsRouter.delete("/interviews/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [existing] = await db.select().from(hrInterviewsTable).where(and(eq(hrInterviewsTable.id, req.params.id as string), eq(hrInterviewsTable.tenantId, tenantId)));
  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "Interview not found");
  await db.delete(hrInterviewsTable).where(eq(hrInterviewsTable.id, existing.id));
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "DELETE", "interview", existing.id, "hr-service", "success");
  return res.json({ success: true });
});

interviewsRouter.post("/interviews/:id/feedback", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [existing] = await db.select().from(hrInterviewsTable).where(and(eq(hrInterviewsTable.id, req.params.id as string), eq(hrInterviewsTable.tenantId, tenantId)));
  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "Interview not found");
  const parsed = createFeedbackSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  const [feedback] = await db.insert(hrInterviewFeedbackTable).values({
    tenantId,
    interviewId: existing.id,
    interviewerId: parsed.data.interviewerId ?? null,
    rating: parsed.data.rating ?? null,
    scores: parsed.data.scores ?? null,
    feedback: parsed.data.feedback ?? null,
    submittedAt: new Date(),
  }).returning();
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "CREATE", "interview_feedback", feedback!.id, "hr-service", "success", {
    interviewId: existing.id, interviewerId: parsed.data.interviewerId ?? null, rating: parsed.data.rating ?? null,
  });
  return res.status(201).json(feedback);
});

interviewsRouter.get("/interviews/:id/feedback", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [existing] = await db.select().from(hrInterviewsTable).where(and(eq(hrInterviewsTable.id, req.params.id as string), eq(hrInterviewsTable.tenantId, tenantId)));
  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "Interview not found");
  const rows = await db.select().from(hrInterviewFeedbackTable).where(and(eq(hrInterviewFeedbackTable.tenantId, tenantId), eq(hrInterviewFeedbackTable.interviewId, existing.id)));
  return res.json(rows);
});
