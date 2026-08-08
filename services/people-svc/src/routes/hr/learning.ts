import { Router, type Request } from "express";
import { z } from "zod";
import { eq, and, inArray } from "drizzle-orm";
import { db } from "../../db.js";
import {
  hrTrainingCoursesTable,
  hrTrainingEnrollmentsTable,
  hrLearningPathsTable,
  hrCertificationsTable,
  hrEmployeeProfessionalTable,
} from "../../schema/hr/index.js";
import { emitAuditEvent } from "../../../../shared/createService.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";

export const learningRouter = Router();

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

// Roles allowed to bulk-assign training courses to employees.
const MANAGER_ROLES = ["admin", "super_admin", "manager", "hr_manager", "branch-manager", "project_manager"];

function isManagerRole(req: Request): boolean {
  const role = (req.headers["x-user-role"] as string | undefined) ?? "";
  return MANAGER_ROLES.includes(role);
}

// ── Training catalog ────────────────────────────────────────────────────────

const createCourseSchema = z.object({
  title: z.string().min(1),
  description: z.string().optional().nullable(),
  category: z.string().optional().nullable(),
  durationHours: z.string().optional().nullable(),
  provider: z.string().optional().nullable(),
  url: z.string().url().optional().nullable(),
  isMandatory: z.boolean().default(false),
});

const updateCourseSchema = createCourseSchema.partial();

const enrollSchema = z.object({ employeeId: z.string().uuid() });
const assignSchema = z.object({ employeeIds: z.array(z.string().uuid()).min(1) });

const updateEnrollmentSchema = z.object({
  status: z.enum(["enrolled", "in_progress", "completed", "failed", "expired"]).optional(),
  score: z.string().optional().nullable(),
  certificateUrl: z.string().optional().nullable(),
  completedAt: z.string().datetime().optional().nullable(),
});

// ── Learning paths ──────────────────────────────────────────────────────────

const createLearningPathSchema = z.object({
  name: z.string().min(1),
  description: z.string().optional().nullable(),
  courseIds: z.array(z.string().uuid()).default([]),
  isActive: z.boolean().default(true),
});

const updateLearningPathSchema = createLearningPathSchema.partial();

// ── Certifications ──────────────────────────────────────────────────────────

const createCertificationSchema = z.object({
  employeeId: z.string().uuid(),
  name: z.string().min(1),
  issuer: z.string().optional().nullable(),
  issueDate: isoDate.optional().nullable(),
  expiryDate: isoDate.optional().nullable(),
  credentialUrl: z.string().optional().nullable(),
  isActive: z.boolean().default(true),
});

const updateCertificationSchema = createCertificationSchema.partial().omit({ employeeId: true });

const renewCertificationSchema = z.object({
  issueDate: isoDate.optional(),
  expiryDate: isoDate.optional(),
  credentialUrl: z.string().optional().nullable(),
});

type CertificationRow = typeof hrCertificationsTable.$inferSelect;

// Attaches computed expiry flags — the GET endpoints report expired:true once
// an active certification's expiry_date has passed.
function withExpiryFlags(rows: CertificationRow[]) {
  const now = new Date();
  return rows.map(r => {
    let expired = false;
    let daysUntilExpiry: number | null = null;
    if (r.expiryDate && r.isActive) {
      const exp = new Date(`${r.expiryDate}T23:59:59`);
      if (exp < now) expired = true;
      else daysUntilExpiry = Math.ceil((exp.getTime() - now.getTime()) / 86400000);
    }
    return { ...r, expired, daysUntilExpiry };
  });
}

// ── Training catalog routes ─────────────────────────────────────────────────

learningRouter.get("/training-courses", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const { mandatory, category } = req.query as Record<string, string | undefined>;
  const rows = await db.select().from(hrTrainingCoursesTable).where(eq(hrTrainingCoursesTable.tenantId, tenantId));
  let filtered = rows;
  if (mandatory === "true") filtered = filtered.filter(r => r.isMandatory);
  else if (mandatory === "false") filtered = filtered.filter(r => !r.isMandatory);
  if (category) filtered = filtered.filter(r => r.category === category);
  return res.json(filtered);
});

learningRouter.post("/training-courses", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const parsed = createCourseSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  const [course] = await db.insert(hrTrainingCoursesTable).values({ tenantId, ...parsed.data }).returning();
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "CREATE", "training_course", course!.id, "hr-service", "success", { title: course!.title, category: course!.category, isMandatory: course!.isMandatory });
  return res.status(201).json(course);
});

learningRouter.get("/training-courses/:id/enrollments", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [course] = await db.select().from(hrTrainingCoursesTable).where(and(eq(hrTrainingCoursesTable.id, req.params.id as string), eq(hrTrainingCoursesTable.tenantId, tenantId)));
  if (!course) return errorResponse(res, 404, "NOT_FOUND", "Course not found");
  const rows = await db.select().from(hrTrainingEnrollmentsTable).where(and(eq(hrTrainingEnrollmentsTable.tenantId, tenantId), eq(hrTrainingEnrollmentsTable.courseId, req.params.id as string)));
  return res.json(rows);
});

learningRouter.post("/training-courses/:id/enroll", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const parsed = enrollSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  const [course] = await db.select().from(hrTrainingCoursesTable).where(and(eq(hrTrainingCoursesTable.id, req.params.id as string), eq(hrTrainingCoursesTable.tenantId, tenantId)));
  if (!course) return errorResponse(res, 404, "NOT_FOUND", "Course not found");
  const [existing] = await db.select().from(hrTrainingEnrollmentsTable).where(and(
    eq(hrTrainingEnrollmentsTable.tenantId, tenantId),
    eq(hrTrainingEnrollmentsTable.courseId, req.params.id as string),
    eq(hrTrainingEnrollmentsTable.employeeId, parsed.data.employeeId),
  ));
  if (existing) return errorResponse(res, 409, "COURSE_ALREADY_ENROLLED", "Employee already enrolled in this course");
  const [enrollment] = await db.insert(hrTrainingEnrollmentsTable).values({ tenantId, courseId: req.params.id as string, employeeId: parsed.data.employeeId }).returning();
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "CREATE", "training_enrollment", enrollment!.id, "hr-service", "success", { courseId: req.params.id, employeeId: parsed.data.employeeId, status: "enrolled" });
  return res.status(201).json(enrollment);
});

learningRouter.post("/training-courses/:id/assign", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  if (!isManagerRole(req)) return errorResponse(res, 403, "FORBIDDEN", "Manager role required to assign courses");
  const parsed = assignSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  const [course] = await db.select().from(hrTrainingCoursesTable).where(and(eq(hrTrainingCoursesTable.id, req.params.id as string), eq(hrTrainingCoursesTable.tenantId, tenantId)));
  if (!course) return errorResponse(res, 404, "NOT_FOUND", "Course not found");
  const existingRows = await db.select().from(hrTrainingEnrollmentsTable).where(and(
    eq(hrTrainingEnrollmentsTable.tenantId, tenantId),
    eq(hrTrainingEnrollmentsTable.courseId, req.params.id as string),
    inArray(hrTrainingEnrollmentsTable.employeeId, parsed.data.employeeIds),
  ));
  const enrolled = new Set(existingRows.map(r => r.employeeId));
  const created: Array<typeof hrTrainingEnrollmentsTable.$inferSelect> = [];
  for (const employeeId of parsed.data.employeeIds) {
    if (enrolled.has(employeeId)) continue;
    const [row] = await db.insert(hrTrainingEnrollmentsTable).values({ tenantId, courseId: req.params.id as string, employeeId }).returning();
    created.push(row!);
    void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "CREATE", "training_enrollment", row!.id, "hr-service", "success", { courseId: req.params.id, employeeId, status: "enrolled", assigned: true });
  }
  return res.status(201).json({ assigned: created.length, skipped: parsed.data.employeeIds.length - created.length, items: created });
});

learningRouter.get("/training-courses/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [course] = await db.select().from(hrTrainingCoursesTable).where(and(eq(hrTrainingCoursesTable.id, req.params.id as string), eq(hrTrainingCoursesTable.tenantId, tenantId)));
  if (!course) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  return res.json(course);
});

learningRouter.patch("/training-courses/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const parsed = updateCourseSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  const [existing] = await db.select().from(hrTrainingCoursesTable).where(and(eq(hrTrainingCoursesTable.id, req.params.id as string), eq(hrTrainingCoursesTable.tenantId, tenantId)));
  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  const [updated] = await db.update(hrTrainingCoursesTable).set(parsed.data).where(and(eq(hrTrainingCoursesTable.id, req.params.id as string), eq(hrTrainingCoursesTable.tenantId, tenantId))).returning();
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "UPDATE", "training_course", existing.id, "hr-service", "success", { title: parsed.data.title ?? existing.title, isMandatory: parsed.data.isMandatory ?? null });
  return res.json(updated);
});

learningRouter.delete("/training-courses/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [existing] = await db.select().from(hrTrainingCoursesTable).where(and(eq(hrTrainingCoursesTable.id, req.params.id as string), eq(hrTrainingCoursesTable.tenantId, tenantId)));
  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  await db.delete(hrTrainingCoursesTable).where(and(eq(hrTrainingCoursesTable.id, existing.id), eq(hrTrainingCoursesTable.tenantId, tenantId)));
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "DELETE", "training_course", existing.id, "hr-service", "success", { title: existing.title });
  return res.status(200).json({ success: true });
});

// ── Training enrollment routes ──────────────────────────────────────────────

learningRouter.get("/employees/:employeeId/trainings", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const employeeId = req.params.employeeId as string;
  const rows = await db.select().from(hrTrainingEnrollmentsTable).where(and(eq(hrTrainingEnrollmentsTable.tenantId, tenantId), eq(hrTrainingEnrollmentsTable.employeeId, employeeId)));
  const courseIds = [...new Set(rows.map(r => r.courseId))];
  if (courseIds.length === 0) return res.json(rows.map(r => ({ ...r, course: null })));
  const courses = await db.select().from(hrTrainingCoursesTable).where(inArray(hrTrainingCoursesTable.id, courseIds));
  const map = new Map(courses.map(c => [c.id, c]));
  return res.json(rows.map(r => ({ ...r, course: map.get(r.courseId) ?? null })));
});

learningRouter.patch("/training-enrollments/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const parsed = updateEnrollmentSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  const [existing] = await db.select().from(hrTrainingEnrollmentsTable).where(and(eq(hrTrainingEnrollmentsTable.id, req.params.id as string), eq(hrTrainingEnrollmentsTable.tenantId, tenantId)));
  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  const updates: Record<string, unknown> = { ...parsed.data };
  if (parsed.data.completedAt !== undefined) updates["completedAt"] = parsed.data.completedAt ? new Date(parsed.data.completedAt) : null;
  if (parsed.data.status === "completed" && !existing.completedAt && !parsed.data.completedAt) updates["completedAt"] = new Date();
  const [updated] = await db.update(hrTrainingEnrollmentsTable).set(updates).where(and(eq(hrTrainingEnrollmentsTable.id, existing.id), eq(hrTrainingEnrollmentsTable.tenantId, tenantId))).returning();
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "UPDATE", "training_enrollment", existing.id, "hr-service", "success", {
    courseId: existing.courseId, employeeId: existing.employeeId, status: parsed.data.status ?? null, score: parsed.data.score ?? null,
  });
  return res.json(updated);
});

learningRouter.delete("/training-enrollments/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [existing] = await db.select().from(hrTrainingEnrollmentsTable).where(and(eq(hrTrainingEnrollmentsTable.id, req.params.id as string), eq(hrTrainingEnrollmentsTable.tenantId, tenantId)));
  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  await db.delete(hrTrainingEnrollmentsTable).where(and(eq(hrTrainingEnrollmentsTable.id, existing.id), eq(hrTrainingEnrollmentsTable.tenantId, tenantId)));
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "DELETE", "training_enrollment", existing.id, "hr-service", "success", { courseId: existing.courseId, employeeId: existing.employeeId });
  return res.status(200).json({ success: true });
});

// ── Learning path routes ────────────────────────────────────────────────────

learningRouter.get("/learning-paths", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const { activeOnly } = req.query as Record<string, string | undefined>;
  const rows = await db.select().from(hrLearningPathsTable).where(eq(hrLearningPathsTable.tenantId, tenantId));
  return res.json(activeOnly === "true" ? rows.filter(r => r.isActive) : rows);
});

learningRouter.post("/learning-paths", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const parsed = createLearningPathSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  const [path] = await db.insert(hrLearningPathsTable).values({ tenantId, ...parsed.data }).returning();
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "CREATE", "learning_path", path!.id, "hr-service", "success", { name: path!.name, courseCount: path!.courseIds.length });
  return res.status(201).json(path);
});

learningRouter.get("/learning-paths/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [path] = await db.select().from(hrLearningPathsTable).where(and(eq(hrLearningPathsTable.id, req.params.id as string), eq(hrLearningPathsTable.tenantId, tenantId)));
  if (!path) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  return res.json(path);
});

learningRouter.patch("/learning-paths/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const parsed = updateLearningPathSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  const [existing] = await db.select().from(hrLearningPathsTable).where(and(eq(hrLearningPathsTable.id, req.params.id as string), eq(hrLearningPathsTable.tenantId, tenantId)));
  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  const [updated] = await db.update(hrLearningPathsTable).set(parsed.data).where(and(eq(hrLearningPathsTable.id, existing.id), eq(hrLearningPathsTable.tenantId, tenantId))).returning();
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "UPDATE", "learning_path", existing.id, "hr-service", "success", { name: parsed.data.name ?? existing.name, isActive: parsed.data.isActive ?? null });
  return res.json(updated);
});

learningRouter.delete("/learning-paths/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [existing] = await db.select().from(hrLearningPathsTable).where(and(eq(hrLearningPathsTable.id, req.params.id as string), eq(hrLearningPathsTable.tenantId, tenantId)));
  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  await db.delete(hrLearningPathsTable).where(and(eq(hrLearningPathsTable.id, existing.id), eq(hrLearningPathsTable.tenantId, tenantId)));
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "DELETE", "learning_path", existing.id, "hr-service", "success", { name: existing.name });
  return res.status(200).json({ success: true });
});

// ── Certification routes ────────────────────────────────────────────────────

// Named route — MUST be registered before GET /certifications/:id.
learningRouter.get("/certifications/expiring", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const withinDays = Math.max(0, parseInt(String(req.query["withinDays"] ?? "30"), 10) || 30);
  const rows = await db.select().from(hrCertificationsTable).where(eq(hrCertificationsTable.tenantId, tenantId));
  const now = new Date();
  const windowEnd = new Date(now.getTime() + withinDays * 86400000);
  const expiring = rows.filter(r => {
    if (!r.expiryDate || !r.isActive) return false;
    const exp = new Date(`${r.expiryDate}T23:59:59`);
    return exp >= now && exp <= windowEnd;
  });
  return res.json(withExpiryFlags(expiring));
});

// Internal scheduler endpoint — /internal paths bypass the router write guard.
learningRouter.get("/internal/certifications-expiring", async (req, res) => {
  const tenantId = (req.headers["x-tenant-id"] as string | undefined) ?? (req.query["tenantId"] as string | undefined);
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const withinDays = Math.max(0, parseInt(String(req.query["withinDays"] ?? "30"), 10) || 30);
  const rows = await db.select().from(hrCertificationsTable).where(eq(hrCertificationsTable.tenantId, tenantId));
  const now = new Date();
  const windowEnd = new Date(now.getTime() + withinDays * 86400000);
  const expiring = rows.filter(r => {
    if (!r.expiryDate || !r.isActive) return false;
    const exp = new Date(`${r.expiryDate}T23:59:59`);
    return exp >= now && exp <= windowEnd;
  });
  return res.json({ checked: rows.length, expiring: expiring.length, items: withExpiryFlags(expiring) });
});

learningRouter.get("/certifications", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const { employeeId } = req.query as Record<string, string | undefined>;
  const conditions = [eq(hrCertificationsTable.tenantId, tenantId)] as Parameters<typeof and>;
  if (employeeId) conditions.push(eq(hrCertificationsTable.employeeId, employeeId));
  const rows = await db.select().from(hrCertificationsTable).where(and(...conditions));
  return res.json(withExpiryFlags(rows));
});

learningRouter.post("/certifications", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const parsed = createCertificationSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  const [cert] = await db.insert(hrCertificationsTable).values({ tenantId, ...parsed.data }).returning();
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "CREATE", "certification", cert!.id, "hr-service", "success", { employeeId: cert!.employeeId, name: cert!.name, expiryDate: cert!.expiryDate });
  return res.status(201).json(withExpiryFlags([cert!])[0]);
});

learningRouter.get("/certifications/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [cert] = await db.select().from(hrCertificationsTable).where(and(eq(hrCertificationsTable.id, req.params.id as string), eq(hrCertificationsTable.tenantId, tenantId)));
  if (!cert) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  return res.json(withExpiryFlags([cert])[0]);
});

learningRouter.patch("/certifications/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const parsed = updateCertificationSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  const [existing] = await db.select().from(hrCertificationsTable).where(and(eq(hrCertificationsTable.id, req.params.id as string), eq(hrCertificationsTable.tenantId, tenantId)));
  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  const [updated] = await db.update(hrCertificationsTable).set({ ...parsed.data, updatedAt: new Date() }).where(and(eq(hrCertificationsTable.id, existing.id), eq(hrCertificationsTable.tenantId, tenantId))).returning();
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "UPDATE", "certification", existing.id, "hr-service", "success", { name: parsed.data.name ?? existing.name, expiryDate: parsed.data.expiryDate ?? null, isActive: parsed.data.isActive ?? null });
  return res.json(withExpiryFlags([updated!])[0]);
});

learningRouter.delete("/certifications/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [existing] = await db.select().from(hrCertificationsTable).where(and(eq(hrCertificationsTable.id, req.params.id as string), eq(hrCertificationsTable.tenantId, tenantId)));
  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  await db.delete(hrCertificationsTable).where(and(eq(hrCertificationsTable.id, existing.id), eq(hrCertificationsTable.tenantId, tenantId)));
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "DELETE", "certification", existing.id, "hr-service", "success", { name: existing.name, employeeId: existing.employeeId });
  return res.status(200).json({ success: true });
});

learningRouter.post("/certifications/:id/renew", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const parsed = renewCertificationSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  const [existing] = await db.select().from(hrCertificationsTable).where(and(eq(hrCertificationsTable.id, req.params.id as string), eq(hrCertificationsTable.tenantId, tenantId)));
  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  const [updated] = await db.update(hrCertificationsTable).set({
    issueDate: parsed.data.issueDate ?? existing.issueDate,
    expiryDate: parsed.data.expiryDate ?? existing.expiryDate,
    credentialUrl: parsed.data.credentialUrl ?? existing.credentialUrl,
    isActive: true,
    updatedAt: new Date(),
  }).where(and(eq(hrCertificationsTable.id, existing.id), eq(hrCertificationsTable.tenantId, tenantId))).returning();
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "RENEW", "certification", existing.id, "hr-service", "success", {
    name: existing.name, employeeId: existing.employeeId, issueDate: updated!.issueDate, expiryDate: updated!.expiryDate,
  });
  return res.json(withExpiryFlags([updated!])[0]);
});

// ── Skill matrix (read-only aggregate of hr_employee_professional skills) ───

learningRouter.get("/employees/:id/skill-matrix", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const employeeId = req.params.id as string;
  const rows = await db.select().from(hrEmployeeProfessionalTable).where(and(
    eq(hrEmployeeProfessionalTable.tenantId, tenantId),
    eq(hrEmployeeProfessionalTable.employeeId, employeeId),
    eq(hrEmployeeProfessionalTable.category, "skill"),
  ));
  return res.json(rows.map(r => ({
    skill: r.title,
    proficiency: r.level ?? r.notes ?? null,
    lastVerified: r.isVerified ? r.createdAt : null,
    source: r,
  })));
});
