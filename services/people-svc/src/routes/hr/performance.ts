import { Router } from "express";
import { z } from "zod";
import { eq, and, inArray } from "drizzle-orm";
import { db } from "../../db.js";
import {
  hrPerformanceReviewsTable,
  hrKpisTable,
  hrReviewTemplatesTable,
  hrReviewAssignmentsTable,
  hrGoalsTable,
  hrOneOnOnesTable,
} from "../../schema/hr/index.js";
import { emitAuditEvent, emitWorkflowEvent } from "../../../../shared/createService.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";

export const performanceRouter = Router();

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

const createReviewSchema = z.object({
  employeeId: z.string().uuid(), reviewerId: z.string().uuid(), reviewPeriod: z.string().min(1),
  templateId: z.string().uuid().optional().nullable(),
  periodStart: isoDate.optional().nullable(),
  periodEnd: isoDate.optional().nullable(),
  overallRating: z.number().int().min(1).max(5).optional(),
  comments: z.string().optional().nullable(),
  promotionRecommendation: z.string().optional().nullable(),
  managerReview: z.string().optional().nullable(),
  selfReview: z.string().optional().nullable(),
  reviewerCount: z.number().int().min(1).optional(),
  status: z.enum(["draft", "submitted", "acknowledged"]).optional(),
});

const updateReviewSchema = z.object({
  templateId: z.string().uuid().optional().nullable(),
  periodStart: isoDate.optional().nullable(),
  periodEnd: isoDate.optional().nullable(),
  overallRating: z.number().int().min(1).max(5).optional(),
  comments: z.string().optional().nullable(),
  promotionRecommendation: z.string().optional().nullable(),
  managerReview: z.string().optional().nullable(),
  selfReview: z.string().optional().nullable(),
  reviewerCount: z.number().int().min(1).optional(),
  status: z.enum(["draft", "submitted", "acknowledged"]).optional(),
});

const createKpiSchema = z.object({
  employeeId: z.string().uuid(), metricName: z.string().min(1),
  targetValue: z.string().optional(), actualValue: z.string().optional(),
  measurementPeriod: z.string().min(1), status: z.string().optional(),
});

const updateKpiSchema = createKpiSchema.partial();

const createReviewTemplateSchema = z.object({
  name: z.string().min(1),
  description: z.string().optional().nullable(),
  sections: z.array(z.unknown()).optional().nullable(),
  competencies: z.array(z.unknown()).optional().nullable(),
  isActive: z.boolean().default(true),
});

const updateReviewTemplateSchema = createReviewTemplateSchema.partial();

const createAssignmentSchema = z.object({
  reviewerId: z.string().uuid(),
  role: z.enum(["self", "manager", "peer", "360"]).default("manager"),
});

const updateAssignmentSchema = z.object({
  rating: z.number().int().min(1).max(5).optional(),
  feedback: z.string().optional().nullable(),
  status: z.enum(["pending", "submitted", "acknowledged"]).optional(),
});

const submitReviewSchema = z.object({
  overallRating: z.number().int().min(1).max(5).optional(),
});

const promotionSchema = z.object({
  recommendation: z.enum(["promote", "hold", "not_recommended"]),
  targetGrade: z.string().optional().nullable(),
  reason: z.string().optional().nullable(),
});

const createGoalSchema = z.object({
  employeeId: z.string().uuid(),
  cycleId: z.string().uuid().optional().nullable(),
  category: z.string().optional().nullable(),
  title: z.string().min(1),
  description: z.string().optional().nullable(),
  metric: z.string().optional().nullable(),
  targetValue: z.string().optional().nullable(),
  currentValue: z.string().optional().nullable(),
  weight: z.string().optional().nullable(),
  status: z.enum(["open", "in_progress", "achieved", "missed", "cancelled"]).optional(),
  dueDate: isoDate.optional().nullable(),
});

const updateGoalSchema = createGoalSchema.partial().omit({ employeeId: true });

const createOneOnOneSchema = z.object({
  employeeId: z.string().uuid(),
  managerId: z.string().uuid(),
  scheduledAt: z.string().datetime(),
  durationMinutes: z.number().int().min(1).default(30),
  agenda: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
  actionItems: z.array(z.unknown()).optional().nullable(),
  status: z.enum(["scheduled", "completed", "cancelled", "rescheduled"]).optional(),
});

const updateOneOnOneSchema = createOneOnOneSchema.partial().omit({ employeeId: true });

async function emitReviewSubmittedNotification(tenantId: string, reviewId: string, employeeId: string) {
  try {
    await fetch(`${process.env["NOTIFICATION_SERVICE_URL"] ?? "http://localhost:3010"}/api/notifications/emit`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-tenant-id": tenantId, "x-user-id": "system" },
      body: JSON.stringify({ type: "performance_review_submitted", entityType: "performance_review", entityId: reviewId, userId: employeeId, payload: { reviewId, employeeId } }),
    });
  } catch (err) { console.warn("[people-svc] Failed to emit performance_review_submitted event:", err); }
}

async function emitReviewSubmitted(tenantId: string, review: { id: string; employeeId: string; overallRating: number | null; reviewerCount: number }) {
  void emitReviewSubmittedNotification(tenantId, review.id, review.employeeId);
  void emitWorkflowEvent(tenantId, "performance_review_submitted", {
    reviewId: review.id,
    employeeId: review.employeeId,
    overallRating: review.overallRating,
    reviewerCount: review.reviewerCount,
  });
}

async function buildAssignmentCounts(tenantId: string, reviewIds: string[]): Promise<Map<string, number>> {
  const map = new Map<string, number>();
  if (reviewIds.length === 0) return map;
  const assignments = await db.select().from(hrReviewAssignmentsTable).where(and(
    eq(hrReviewAssignmentsTable.tenantId, tenantId),
    inArray(hrReviewAssignmentsTable.reviewId, reviewIds),
  ));
  for (const a of assignments) map.set(a.reviewId, (map.get(a.reviewId) ?? 0) + 1);
  return map;
}

performanceRouter.get("/performance-reviews", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const { employeeId } = req.query as Record<string, string | undefined>;
  const conditions = [eq(hrPerformanceReviewsTable.tenantId, tenantId)] as Parameters<typeof and>;
  if (employeeId) conditions.push(eq(hrPerformanceReviewsTable.employeeId, employeeId));
  const rows = await db.select().from(hrPerformanceReviewsTable).where(and(...conditions));
  return res.json(rows);
});

// Employee-scoped reviews — used by the frontend EmployeePerformance tab.
performanceRouter.get("/employees/:employeeId/performance-reviews", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const employeeId = req.params.employeeId as string;
  const rows = await db.select().from(hrPerformanceReviewsTable).where(and(eq(hrPerformanceReviewsTable.tenantId, tenantId), eq(hrPerformanceReviewsTable.employeeId, employeeId)));
  const counts = await buildAssignmentCounts(tenantId, rows.map(r => r.id));
  return res.json(rows.map(r => ({ ...r, assignmentCount: counts.get(r.id) ?? 0 })));
});

performanceRouter.post("/performance-reviews", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const parsed = createReviewSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  const [review] = await db.insert(hrPerformanceReviewsTable).values({ ...parsed.data, tenantId }).returning();
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "CREATE", "performance_review", review!.id, "hr-service", "success", { employeeId: parsed.data.employeeId, status: review!.status, templateId: parsed.data.templateId ?? null });
  return res.status(201).json(review);
});

performanceRouter.patch("/performance-reviews/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const parsed = updateReviewSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  const [existing] = await db.select().from(hrPerformanceReviewsTable).where(and(eq(hrPerformanceReviewsTable.id, req.params.id as string), eq(hrPerformanceReviewsTable.tenantId, tenantId)));
  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  const [updated] = await db.update(hrPerformanceReviewsTable).set({ ...parsed.data, updatedAt: new Date() }).where(and(eq(hrPerformanceReviewsTable.id, req.params.id as string), eq(hrPerformanceReviewsTable.tenantId, tenantId))).returning();
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "UPDATE", "performance_review", existing.id, "hr-service", "success", { status: parsed.data.status ?? null, overallRating: parsed.data.overallRating ?? null });
  if (parsed.data.status === "submitted" && updated) {
    void emitReviewSubmitted(tenantId, { id: updated.id, employeeId: updated.employeeId, overallRating: updated.overallRating, reviewerCount: updated.reviewerCount });
  }
  return res.json(updated);
});

// ── Review templates (3.3.8.1) ──────────────────────────────────────────────

performanceRouter.get("/review-templates", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const { activeOnly } = req.query as Record<string, string | undefined>;
  const rows = await db.select().from(hrReviewTemplatesTable).where(eq(hrReviewTemplatesTable.tenantId, tenantId));
  return res.json(activeOnly === "true" ? rows.filter(r => r.isActive) : rows);
});

performanceRouter.post("/review-templates", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const parsed = createReviewTemplateSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  const [template] = await db.insert(hrReviewTemplatesTable).values({ tenantId, ...parsed.data }).returning();
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "CREATE", "review_template", template!.id, "hr-service", "success", { name: template!.name, isActive: template!.isActive });
  return res.status(201).json(template);
});

performanceRouter.get("/review-templates/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [template] = await db.select().from(hrReviewTemplatesTable).where(and(eq(hrReviewTemplatesTable.id, req.params.id as string), eq(hrReviewTemplatesTable.tenantId, tenantId)));
  if (!template) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  return res.json(template);
});

performanceRouter.patch("/review-templates/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const parsed = updateReviewTemplateSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  const [existing] = await db.select().from(hrReviewTemplatesTable).where(and(eq(hrReviewTemplatesTable.id, req.params.id as string), eq(hrReviewTemplatesTable.tenantId, tenantId)));
  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  const [updated] = await db.update(hrReviewTemplatesTable).set(parsed.data).where(and(eq(hrReviewTemplatesTable.id, existing.id), eq(hrReviewTemplatesTable.tenantId, tenantId))).returning();
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "UPDATE", "review_template", existing.id, "hr-service", "success", { name: parsed.data.name ?? existing.name, isActive: parsed.data.isActive ?? null });
  return res.json(updated);
});

performanceRouter.delete("/review-templates/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [existing] = await db.select().from(hrReviewTemplatesTable).where(and(eq(hrReviewTemplatesTable.id, req.params.id as string), eq(hrReviewTemplatesTable.tenantId, tenantId)));
  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  await db.delete(hrReviewTemplatesTable).where(and(eq(hrReviewTemplatesTable.id, existing.id), eq(hrReviewTemplatesTable.tenantId, tenantId)));
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "DELETE", "review_template", existing.id, "hr-service", "success", { name: existing.name });
  return res.status(200).json({ success: true });
});

// ── Multi-reviewer assignments (3.3.8.2) ────────────────────────────────────

performanceRouter.get("/performance-reviews/:id/assignments", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [review] = await db.select().from(hrPerformanceReviewsTable).where(and(eq(hrPerformanceReviewsTable.id, req.params.id as string), eq(hrPerformanceReviewsTable.tenantId, tenantId)));
  if (!review) return errorResponse(res, 404, "NOT_FOUND", "Review not found");
  const rows = await db.select().from(hrReviewAssignmentsTable).where(and(eq(hrReviewAssignmentsTable.tenantId, tenantId), eq(hrReviewAssignmentsTable.reviewId, req.params.id as string)));
  return res.json(rows);
});

performanceRouter.post("/performance-reviews/:id/assignments", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const parsed = createAssignmentSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  const [review] = await db.select().from(hrPerformanceReviewsTable).where(and(eq(hrPerformanceReviewsTable.id, req.params.id as string), eq(hrPerformanceReviewsTable.tenantId, tenantId)));
  if (!review) return errorResponse(res, 404, "NOT_FOUND", "Review not found");
  const [assignment] = await db.insert(hrReviewAssignmentsTable).values({ tenantId, reviewId: review.id, reviewerId: parsed.data.reviewerId, role: parsed.data.role }).returning();
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "CREATE", "review_assignment", assignment!.id, "hr-service", "success", { reviewId: review.id, reviewerId: parsed.data.reviewerId, role: parsed.data.role });
  return res.status(201).json(assignment);
});

performanceRouter.patch("/performance-reviews/:id/assignments/:assignmentId", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const parsed = updateAssignmentSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  const [existing] = await db.select().from(hrReviewAssignmentsTable).where(and(
    eq(hrReviewAssignmentsTable.id, req.params.assignmentId as string),
    eq(hrReviewAssignmentsTable.tenantId, tenantId),
    eq(hrReviewAssignmentsTable.reviewId, req.params.id as string),
  ));
  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  if (existing.status === "submitted") return errorResponse(res, 409, "ASSIGNMENT_ALREADY_SUBMITTED", "Assignment already submitted");
  const updates: Record<string, unknown> = { ...parsed.data };
  if (parsed.data.status === "submitted") updates["submittedAt"] = new Date();
  const [updated] = await db.update(hrReviewAssignmentsTable).set(updates).where(eq(hrReviewAssignmentsTable.id, existing.id)).returning();
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "UPDATE", "review_assignment", existing.id, "hr-service", "success", {
    reviewId: existing.reviewId, reviewerId: existing.reviewerId, role: existing.role, status: parsed.data.status ?? null, rating: parsed.data.rating ?? null,
  });
  return res.json(updated);
});

performanceRouter.post("/performance-reviews/:id/submit", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const parsed = submitReviewSchema.safeParse(req.body ?? {});
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  const [review] = await db.select().from(hrPerformanceReviewsTable).where(and(eq(hrPerformanceReviewsTable.id, req.params.id as string), eq(hrPerformanceReviewsTable.tenantId, tenantId)));
  if (!review) return errorResponse(res, 404, "NOT_FOUND", "Review not found");
  if (review.status !== "draft") return errorResponse(res, 409, "REVIEW_ALREADY_SUBMITTED", "Review is already submitted");
  const assignments = await db.select().from(hrReviewAssignmentsTable).where(and(eq(hrReviewAssignmentsTable.tenantId, tenantId), eq(hrReviewAssignmentsTable.reviewId, review.id)));
  const submitted = assignments.filter(a => a.status === "submitted");
  if (submitted.length === 0) return errorResponse(res, 422, "VALIDATION_ERROR", "At least one assignment must be submitted before finalizing the review");
  let overallRating = parsed.data.overallRating;
  if (overallRating === undefined) {
    const rated = submitted.filter(a => a.rating != null);
    overallRating = rated.length > 0
      ? Math.round(rated.reduce((s, a) => s + (a.rating ?? 0), 0) / rated.length)
      : undefined;
  }
  const [updated] = await db.update(hrPerformanceReviewsTable).set({
    status: "submitted",
    overallRating: overallRating ?? review.overallRating,
    reviewerCount: assignments.length,
    updatedAt: new Date(),
  }).where(and(eq(hrPerformanceReviewsTable.id, review.id), eq(hrPerformanceReviewsTable.tenantId, tenantId))).returning();
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "SUBMIT", "performance_review", review.id, "hr-service", "success", {
    employeeId: review.employeeId, overallRating: updated!.overallRating, reviewerCount: assignments.length, submittedAssignments: submitted.length,
  });
  void emitReviewSubmitted(tenantId, { id: updated!.id, employeeId: updated!.employeeId, overallRating: updated!.overallRating, reviewerCount: updated!.reviewerCount });
  return res.json(updated);
});

// ── Promotion recommendations (3.3.8.3) ─────────────────────────────────────

performanceRouter.post("/performance-reviews/:id/promotion", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const parsed = promotionSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  const [review] = await db.select().from(hrPerformanceReviewsTable).where(and(eq(hrPerformanceReviewsTable.id, req.params.id as string), eq(hrPerformanceReviewsTable.tenantId, tenantId)));
  if (!review) return errorResponse(res, 404, "NOT_FOUND", "Review not found");
  // targetGrade is stored inline in comments (the review table has no
  // target_grade column). Promotion → salary-update automation is a Phase-3
  // integration; the structured payload is carried on the workflow event.
  const targetGradeNote = parsed.data.targetGrade ? `Target grade: ${parsed.data.targetGrade}.` : "";
  const reasonNote = parsed.data.reason ? parsed.data.reason : "";
  const commentParts = [review.comments, targetGradeNote, reasonNote].filter(Boolean);
  const [updated] = await db.update(hrPerformanceReviewsTable).set({
    promotionRecommendation: parsed.data.recommendation,
    comments: commentParts.length > 0 ? commentParts.join("\n") : review.comments,
    updatedAt: new Date(),
  }).where(and(eq(hrPerformanceReviewsTable.id, review.id), eq(hrPerformanceReviewsTable.tenantId, tenantId))).returning();
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "UPDATE", "performance_review", review.id, "hr-service", "success", {
    employeeId: review.employeeId, promotionRecommendation: parsed.data.recommendation, targetGrade: parsed.data.targetGrade ?? null,
  });
  void emitWorkflowEvent(tenantId, "promotion_recommended", {
    reviewId: review.id,
    employeeId: review.employeeId,
    recommendation: parsed.data.recommendation,
    targetGrade: parsed.data.targetGrade ?? null,
    reason: parsed.data.reason ?? null,
  });
  return res.json(updated);
});

// ── Goals (3.3.8.4) ─────────────────────────────────────────────────────────

performanceRouter.get("/goals", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const { employeeId, category } = req.query as Record<string, string | undefined>;
  const conditions = [eq(hrGoalsTable.tenantId, tenantId)] as Parameters<typeof and>;
  if (employeeId) conditions.push(eq(hrGoalsTable.employeeId, employeeId));
  if (category) conditions.push(eq(hrGoalsTable.category, category));
  const rows = await db.select().from(hrGoalsTable).where(and(...conditions));
  return res.json(rows);
});

performanceRouter.post("/goals", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const parsed = createGoalSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  const values: Record<string, unknown> = { ...parsed.data, tenantId };
  if (parsed.data.status === "achieved") values["completedAt"] = new Date();
  const [goal] = await db.insert(hrGoalsTable).values(values as typeof createGoalSchema._output & { tenantId: string }).returning();
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "CREATE", "goal", goal!.id, "hr-service", "success", { employeeId: parsed.data.employeeId, title: parsed.data.title, category: parsed.data.category ?? null, status: goal!.status });
  return res.status(201).json(goal);
});

performanceRouter.get("/goals/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [goal] = await db.select().from(hrGoalsTable).where(and(eq(hrGoalsTable.id, req.params.id as string), eq(hrGoalsTable.tenantId, tenantId)));
  if (!goal) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  return res.json(goal);
});

performanceRouter.patch("/goals/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const parsed = updateGoalSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  const [existing] = await db.select().from(hrGoalsTable).where(and(eq(hrGoalsTable.id, req.params.id as string), eq(hrGoalsTable.tenantId, tenantId)));
  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  const updates: Record<string, unknown> = { ...parsed.data };
  if (parsed.data.status === "achieved" && !existing.completedAt) updates["completedAt"] = new Date();
  const [updated] = await db.update(hrGoalsTable).set(updates).where(and(eq(hrGoalsTable.id, existing.id), eq(hrGoalsTable.tenantId, tenantId))).returning();
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "UPDATE", "goal", existing.id, "hr-service", "success", { title: parsed.data.title ?? existing.title, status: parsed.data.status ?? null, currentValue: parsed.data.currentValue ?? null });
  return res.json(updated);
});

performanceRouter.delete("/goals/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [existing] = await db.select().from(hrGoalsTable).where(and(eq(hrGoalsTable.id, req.params.id as string), eq(hrGoalsTable.tenantId, tenantId)));
  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  await db.delete(hrGoalsTable).where(and(eq(hrGoalsTable.id, existing.id), eq(hrGoalsTable.tenantId, tenantId)));
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "DELETE", "goal", existing.id, "hr-service", "success", { title: existing.title, employeeId: existing.employeeId });
  return res.status(200).json({ success: true });
});

// ── One-on-ones (3.3.8.6) ───────────────────────────────────────────────────

performanceRouter.get("/one-on-ones", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const { employeeId, managerId } = req.query as Record<string, string | undefined>;
  const conditions = [eq(hrOneOnOnesTable.tenantId, tenantId)] as Parameters<typeof and>;
  if (employeeId) conditions.push(eq(hrOneOnOnesTable.employeeId, employeeId));
  if (managerId) conditions.push(eq(hrOneOnOnesTable.managerId, managerId));
  const rows = await db.select().from(hrOneOnOnesTable).where(and(...conditions));
  return res.json(rows);
});

performanceRouter.post("/one-on-ones", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const parsed = createOneOnOneSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  const { scheduledAt, ...rest } = parsed.data;
  const [oneOnOne] = await db.insert(hrOneOnOnesTable).values({ tenantId, ...rest, actionItems: rest.actionItems ?? [], scheduledAt: new Date(scheduledAt) }).returning();
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "CREATE", "one_on_one", oneOnOne!.id, "hr-service", "success", { employeeId: parsed.data.employeeId, managerId: parsed.data.managerId, status: oneOnOne!.status });
  return res.status(201).json(oneOnOne);
});

performanceRouter.get("/one-on-ones/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [oneOnOne] = await db.select().from(hrOneOnOnesTable).where(and(eq(hrOneOnOnesTable.id, req.params.id as string), eq(hrOneOnOnesTable.tenantId, tenantId)));
  if (!oneOnOne) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  return res.json(oneOnOne);
});

performanceRouter.patch("/one-on-ones/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const parsed = updateOneOnOneSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  const [existing] = await db.select().from(hrOneOnOnesTable).where(and(eq(hrOneOnOnesTable.id, req.params.id as string), eq(hrOneOnOnesTable.tenantId, tenantId)));
  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  const updates: Record<string, unknown> = { ...parsed.data };
  if (parsed.data.scheduledAt !== undefined) updates["scheduledAt"] = new Date(parsed.data.scheduledAt);
  const [updated] = await db.update(hrOneOnOnesTable).set(updates).where(and(eq(hrOneOnOnesTable.id, existing.id), eq(hrOneOnOnesTable.tenantId, tenantId))).returning();
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "UPDATE", "one_on_one", existing.id, "hr-service", "success", { status: parsed.data.status ?? null, scheduledAt: parsed.data.scheduledAt ?? null });
  return res.json(updated);
});

performanceRouter.delete("/one-on-ones/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [existing] = await db.select().from(hrOneOnOnesTable).where(and(eq(hrOneOnOnesTable.id, req.params.id as string), eq(hrOneOnOnesTable.tenantId, tenantId)));
  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  await db.delete(hrOneOnOnesTable).where(and(eq(hrOneOnOnesTable.id, existing.id), eq(hrOneOnOnesTable.tenantId, tenantId)));
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "DELETE", "one_on_one", existing.id, "hr-service", "success", { employeeId: existing.employeeId, managerId: existing.managerId });
  return res.status(200).json({ success: true });
});

// ── KPIs (3.3.8.5) — GET/POST/PATCH/DELETE existed from Wave 0; PATCH is
//    extended to accept progress updates (targetValue/actualValue/status) and
//    audit them; GET supports employeeId/period filters. ─────────────────────

performanceRouter.get("/kpis", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const { employeeId, period } = req.query as Record<string, string | undefined>;
  const conditions = [eq(hrKpisTable.tenantId, tenantId)] as Parameters<typeof and>;
  if (employeeId) conditions.push(eq(hrKpisTable.employeeId, employeeId));
  if (period) conditions.push(eq(hrKpisTable.measurementPeriod, period));
  const rows = await db.select().from(hrKpisTable).where(and(...conditions));
  return res.json(rows);
});

performanceRouter.post("/kpis", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const parsed = createKpiSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  const [kpi] = await db.insert(hrKpisTable).values({ ...parsed.data, tenantId }).returning();
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "CREATE", "kpi", kpi!.id, "hr-service", "success", { employeeId: parsed.data.employeeId, metricName: parsed.data.metricName });
  return res.status(201).json(kpi);
});

performanceRouter.patch("/kpis/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [existing] = await db.select().from(hrKpisTable).where(and(eq(hrKpisTable.id, req.params.id as string), eq(hrKpisTable.tenantId, tenantId)));
  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  const parsed = updateKpiSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  const [updated] = await db.update(hrKpisTable).set({ ...parsed.data }).where(and(eq(hrKpisTable.id, existing.id), eq(hrKpisTable.tenantId, tenantId))).returning();
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "UPDATE", "kpi", existing.id, "hr-service", "success", {
    metricName: parsed.data.metricName ?? existing.metricName, status: parsed.data.status ?? null,
    targetValue: parsed.data.targetValue ?? null, actualValue: parsed.data.actualValue ?? null,
  });
  return res.json(updated);
});

performanceRouter.delete("/kpis/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [existing] = await db.select().from(hrKpisTable).where(and(eq(hrKpisTable.id, req.params.id as string), eq(hrKpisTable.tenantId, tenantId)));
  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  await db.delete(hrKpisTable).where(and(eq(hrKpisTable.id, existing.id), eq(hrKpisTable.tenantId, tenantId)));
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "DELETE", "kpi", existing.id, "hr-service", "success");
  return res.json({ success: true });
});
