import { Router } from "express";
import { z } from "zod";
import { eq, and, sql, or, isNull } from "drizzle-orm";
import { db } from "../../db.js";
import { hrEmployeesTable, hrCompensationTable, hrPerformanceReviewsTable, hrApplicantsTable, hrLifecycleEventsTable } from "../../schema/hr/index.js";
import { checkOptimisticLock, buildConflictResponse } from "../../../../shared/optimisticLock.js";
import { emitAuditEvent, computeAuditChanges } from "../../../../shared/createService.js";
import { provisionUser, deactivateUser, assignUserToBranch } from "../../hrIdentity.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";
import { getEffectiveDepartments, departmentFilterExpr } from "@Opseron/shared/utils/departmentScope.js";

export const employeesRouter = Router();

const createEmployeeSchema = z.object({
  employeeNumber: z.string().min(1),
  firstName: z.string().min(1),
  lastName: z.string().min(1),
  email: z.string().email(),
  hireDate: z.string().datetime(),
  employmentType: z.enum(["full_time", "part_time", "contractor", "intern", "freelance"]).optional(),
  department: z.string().optional(),
  jobTitle: z.string().optional(),
  managerId: z.string().uuid().optional(),
  userId: z.string().uuid().optional(),
  /** Opt-in IAM provisioning on hire (invite or link existing auth user). */
  provisionUser: z.boolean().optional(),
  compensation: z.object({ salary: z.string(), currency: z.string().optional(), payFrequency: z.string().optional(), effectiveDate: z.string().datetime() }).optional(),
  phone: z.string().optional().nullable(),
  dateOfBirth: z.string().optional().nullable(),
  gender: z.string().optional().nullable(),
  maritalStatus: z.string().optional().nullable(),
  nationalId: z.string().optional().nullable(),
  passportNumber: z.string().optional().nullable(),
  passportExpiry: z.string().optional().nullable(),
  taxIdentifier: z.string().optional().nullable(),
  profilePhotoUrl: z.string().optional().nullable(),
  address: z.unknown().optional().nullable(),
  salaryGrade: z.string().optional().nullable(),
  departmentId: z.string().uuid().optional().nullable(),
  branchId: z.string().uuid().optional().nullable(),
});

const patchEmployeeSchema = z.object({
  firstName: z.string().optional(), lastName: z.string().optional(), email: z.string().optional(),
  department: z.string().optional(), jobTitle: z.string().optional(), managerId: z.string().uuid().optional(),
  employmentType: z.enum(["full_time", "part_time", "contractor", "intern", "freelance"]).optional(),
  status: z.enum(["active", "on_leave", "terminated"]).optional(), terminationReason: z.string().optional(),
  phone: z.string().optional().nullable(),
  dateOfBirth: z.string().optional().nullable(),
  gender: z.string().optional().nullable(),
  maritalStatus: z.string().optional().nullable(),
  nationalId: z.string().optional().nullable(),
  passportNumber: z.string().optional().nullable(),
  passportExpiry: z.string().optional().nullable(),
  taxIdentifier: z.string().optional().nullable(),
  profilePhotoUrl: z.string().optional().nullable(),
  address: z.unknown().optional().nullable(),
  salaryGrade: z.string().optional().nullable(),
  departmentId: z.string().uuid().optional().nullable(),
  /** Accepted on PATCH to enable transfers (branchId must be writable). */
  branchId: z.string().uuid().optional().nullable(),
});

employeesRouter.get("/", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const branchId = req.headers["x-branch-id"] as string | undefined;
  const deptIds = getEffectiveDepartments(req.headers);
  const { cursor, limit = "50", includeDeleted } = req.query as Record<string, string | undefined>;
  const includeDeletedFlag = includeDeleted === "true" || includeDeleted === "1";
  const limitNum = Math.min(200, Math.max(1, parseInt(limit ?? "50", 10) || 50));
  if (branchId) {
    const employees = await db.execute(sql`
      SELECT e.* FROM hr_employees e
      WHERE e.tenant_id = ${tenantId} AND (e.branch_id = ${branchId} OR e.branch_id IS NULL)
      ${!includeDeletedFlag ? sql`AND e.deleted_at IS NULL` : sql``}
      ${deptIds ? sql`AND (e.department_id = ANY(${deptIds}) OR e.department_id IS NULL)` : sql``}
      ${cursor ? sql`AND e.id > ${cursor}` : sql``} ORDER BY e.id ASC LIMIT ${limitNum}
    `);
    const rows = employees.rows as Array<{ id?: string }>;
    const nextCursor = rows.length === limitNum ? (rows.at(-1)?.id ?? null) : null;
    return res.json({ items: rows, nextCursor });
  }
  const conditions = [eq(hrEmployeesTable.tenantId, tenantId)] as Parameters<typeof and>;
  if (!includeDeletedFlag) conditions.push(isNull(hrEmployeesTable.deletedAt) as ReturnType<typeof eq>);
  if (deptIds) conditions.push(departmentFilterExpr(hrEmployeesTable.departmentId, deptIds) as ReturnType<typeof eq>);
  if (cursor) conditions.push(sql`${hrEmployeesTable.id} > ${cursor}` as ReturnType<typeof eq>);
  const employees = await db.select().from(hrEmployeesTable).where(and(...conditions)).orderBy(hrEmployeesTable.id).limit(limitNum);
  const nextCursor = employees.length === limitNum ? (employees.at(-1)?.id ?? null) : null;
  return res.json({ items: employees, nextCursor });
});

const tid = (req: import("express").Request): string => (req.headers["x-tenant-id"] as string) ?? "";

const branchConds = (req: import("express").Request): Array<ReturnType<typeof eq>> => {
  const branchId = req.headers["x-branch-id"];
  const b = !branchId || Array.isArray(branchId) ? null : branchId;
  if (!b) return [];
  return [or(eq(hrEmployeesTable.branchId, b), isNull(hrEmployeesTable.branchId)) as ReturnType<typeof eq>];
};

const deptConds = (req: import("express").Request): Array<ReturnType<typeof eq>> => {
  const deptIds = getEffectiveDepartments(req.headers);
  if (!deptIds) return [];
  return [departmentFilterExpr(hrEmployeesTable.departmentId, deptIds) as ReturnType<typeof eq>];
};

employeesRouter.get("/stats", async (req, res) => {
  try {
    const tenantId = tid(req);
    const all = await db.query.hrEmployeesTable.findMany({ where: and(eq(hrEmployeesTable.tenantId, tenantId), ...branchConds(req), ...deptConds(req)) });
    const active = all.filter(e => (e as Record<string, unknown>).status !== "terminated");
    const now = new Date();
    const lastQ = all.filter(e => { const d = new Date((e as Record<string, unknown>).hireDate as string ?? e.createdAt); return d >= new Date(now.getFullYear(), now.getMonth() - 3, 1) && d < new Date(now.getFullYear(), now.getMonth(), 1); });
    const growthRate = lastQ.length > 0 ? parseFloat(((active.length - lastQ.length) / lastQ.length * 100).toFixed(1)) : 0;
    res.json({ headcount: active.length, total: active.length, growthRate });
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

employeesRouter.get("/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const { id } = req.params as { id: string };
  const branchId = req.headers["x-branch-id"] as string | undefined;
  const includeDeleted = req.query["includeDeleted"] === "true" || req.query["includeDeleted"] === "1";
  const conditions = [eq(hrEmployeesTable.id, id), eq(hrEmployeesTable.tenantId, tenantId)] as Parameters<typeof and>;
  if (!includeDeleted) conditions.push(isNull(hrEmployeesTable.deletedAt) as ReturnType<typeof eq>);
  if (branchId) conditions.push(or(eq(hrEmployeesTable.branchId, branchId), isNull(hrEmployeesTable.branchId)) as ReturnType<typeof eq>);
  const [employee] = await db.select().from(hrEmployeesTable).where(and(...conditions));
  if (!employee) return errorResponse(res, 404, "NOT_FOUND", "Employee not found");
  return res.json(employee);
});

employeesRouter.post("/", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const parsed = createEmployeeSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  const { compensation, provisionUser: provisionFlag, dateOfBirth, passportExpiry, ...employeeData } = parsed.data;
  const branchId = req.headers["x-branch-id"] as string | undefined;
  const employee = await db.transaction(async (tx) => {
    const [employee] = await tx.insert(hrEmployeesTable).values({
      ...employeeData,
      tenantId,
      branchId: parsed.data.branchId ?? branchId ?? null,
      hireDate: new Date(employeeData.hireDate),
      dateOfBirth: dateOfBirth ?? null,
      passportExpiry: passportExpiry ?? null,
    }).returning();
    if (!employee) return null;
    if (compensation) {
      const [comp] = await tx.insert(hrCompensationTable).values({ tenantId, employeeId: employee.id, salary: compensation.salary, currency: compensation.currency, payFrequency: compensation.payFrequency, effectiveDate: new Date(compensation.effectiveDate) }).returning();
      return { ...employee, compensation: comp };
    }
    return employee;
  });
  if (!employee) return errorResponse(res, 500, "INTERNAL_ERROR", "Failed to create employee");
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "CREATE", "employee", employee.id, "hr-service", "success", { employeeNumber: employee.employeeNumber, department: employee.department });

  // HR → IAM provisioning on hire. Best-effort: never fails the employee create.
  if (employeeData.email && provisionFlag !== false && !employeeData.userId) {
    const provision = await provisionUser({
      tenantId,
      email: employeeData.email,
      firstName: employeeData.firstName,
      lastName: employeeData.lastName,
      actorUserId: req.headers["x-user-id"] as string | null,
    });
    if (provision.userId && provision.userId !== employee.userId) {
      await db.update(hrEmployeesTable)
        .set({ userId: provision.userId, updatedAt: new Date() })
        .where(eq(hrEmployeesTable.id, employee.id));
      employee.userId = provision.userId;
    }
    if (provision.userId) {
      await assignUserToBranch(tenantId, employee.branchId ?? branchId, provision.userId);
    }
    void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "IAM_USER_PROVISIONED", "employee", employee.id, "hr-service", "success", {
      email: employeeData.email, iamStatus: provision.status, userId: provision.userId ?? null, inviteId: provision.inviteId ?? null,
    });
  }

  return res.status(201).json(employee);
});

employeesRouter.patch("/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const parsed = patchEmployeeSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  const submittedUpdatedAt = (req.body as Record<string, unknown>)["updatedAt"] as string | undefined;
  const current = await db.query.hrEmployeesTable.findFirst({ where: and(eq(hrEmployeesTable.id, req.params.id as string), eq(hrEmployeesTable.tenantId, tenantId)) });
  if (!current) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  if (submittedUpdatedAt) {
    const lockResult = checkOptimisticLock(current as unknown as Record<string, unknown>, submittedUpdatedAt);
    if (lockResult.isConflict) { return res.status(409).json(buildConflictResponse(lockResult, parsed.data as Record<string, unknown>)); }
  }
  const updateData: Record<string, unknown> = { ...parsed.data, updatedAt: new Date() };
  if (parsed.data.status === "terminated") { updateData["terminatedAt"] = new Date(); }
  if (parsed.data.dateOfBirth !== undefined) { updateData["dateOfBirth"] = parsed.data.dateOfBirth ?? null; }
  if (parsed.data.passportExpiry !== undefined) { updateData["passportExpiry"] = parsed.data.passportExpiry ?? null; }
  const [updated] = await db.update(hrEmployeesTable).set(updateData).where(and(eq(hrEmployeesTable.id, req.params.id as string), eq(hrEmployeesTable.tenantId, tenantId))).returning();
  if (!updated) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

  // Audit what changed (diff of the pre-update vs post-update row).
  void emitAuditEvent(
    tenantId, req.headers["x-user-id"] as string ?? null, "UPDATE", "employee", updated.id, "hr-service", "success",
    { status: parsed.data.status ?? null, terminationReason: parsed.data.terminationReason ?? null },
    computeAuditChanges(current as unknown as Record<string, unknown>, updated as unknown as Record<string, unknown>),
  );

  // HR → IAM deactivation on termination. Best-effort: never blocks the update.
  if (parsed.data.status === "terminated" && updated.userId) {
    const deactivated = await deactivateUser(tenantId, updated.userId);
    void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "IAM_USER_DEACTIVATED", "employee", updated.id, "hr-service", "success", {
      userId: updated.userId, deactivated,
    });
  }

  // Best-effort lifecycle events for historical tracking — must never block the
  // update. Written on status changes (status_change/termination) AND on
  // department / position / manager / compensation changes (before/after diffs).
  const events: Array<{ eventType: string; details: Record<string, unknown> }> = [];
  if (parsed.data.status) {
    const isTermination = parsed.data.status === "terminated";
    events.push({
      eventType: isTermination ? "termination" : "status_change",
      details: {
        status: parsed.data.status,
        ...(parsed.data.terminationReason ? { terminationReason: parsed.data.terminationReason } : {}),
      },
    });
  }
  if (
    (parsed.data.departmentId !== undefined && current.departmentId !== parsed.data.departmentId) ||
    (parsed.data.department !== undefined && current.department !== parsed.data.department)
  ) {
    events.push({
      eventType: "department_change",
      details: {
        before: { department: current.department, departmentId: current.departmentId },
        after: { department: parsed.data.department ?? current.department, departmentId: parsed.data.departmentId ?? current.departmentId },
      },
    });
  }
  if (parsed.data.jobTitle !== undefined && current.jobTitle !== parsed.data.jobTitle) {
    events.push({
      eventType: "position_change",
      details: { before: { jobTitle: current.jobTitle }, after: { jobTitle: parsed.data.jobTitle } },
    });
  }
  if (parsed.data.managerId !== undefined && current.managerId !== parsed.data.managerId) {
    events.push({
      eventType: "manager_change",
      details: { before: { managerId: current.managerId }, after: { managerId: parsed.data.managerId } },
    });
  }
  if (parsed.data.salaryGrade !== undefined && current.salaryGrade !== parsed.data.salaryGrade) {
    events.push({
      eventType: "compensation_change",
      details: { before: { salaryGrade: current.salaryGrade }, after: { salaryGrade: parsed.data.salaryGrade } },
    });
  }
  if (events.length) {
    try {
      await db.insert(hrLifecycleEventsTable).values(events.map((e) => {
        const isTermination = e.eventType === "termination";
        const effective = isTermination && updateData["terminatedAt"]
          ? (updateData["terminatedAt"] as Date).toISOString().slice(0, 10)
          : new Date().toISOString().slice(0, 10);
        return {
          tenantId,
          employeeId: updated.id,
          eventType: e.eventType,
          effectiveDate: effective,
          details: e.details,
          triggeredById: (req.headers["x-user-id"] as string) ?? null,
        };
      }));
    } catch (err) {
      console.warn("[people-svc] Failed to record employee lifecycle events:", err);
    }
  }

  return res.json(updated);
});

employeesRouter.get("/stats/headcount-trend", async (req, res) => {
  try {
    const tenantId = tid(req);
    const all = await db.query.hrEmployeesTable.findMany({ where: and(eq(hrEmployeesTable.tenantId, tenantId), ...branchConds(req)) });
    const now = new Date();
    const points = Array.from({ length: 12 }, (_, i) => {
      const d = new Date(now.getFullYear(), now.getMonth() - (11 - i), 1);
      const next = new Date(now.getFullYear(), now.getMonth() - (11 - i) + 1, 1);
      const label = d.toLocaleString("default", { month: "short", year: "2-digit" });
      const headcount = all.filter(e => new Date((e as Record<string, unknown>).hireDate as string ?? e.createdAt) <= next).length;
      const hires = all.filter(e => { const c = new Date((e as Record<string, unknown>).hireDate as string ?? e.createdAt); return c >= d && c < next; }).length;
      const exits = all.filter(e => { const t = (e as Record<string, unknown>).terminationDate as string; if (!t) return false; const c = new Date(t); return c >= d && c < next; }).length;
      return { month: label, label, headcount, hires, exits };
    });
    res.json(points);
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

employeesRouter.get("/stats/by-department", async (req, res) => {
  try {
    const tenantId = tid(req);
    const all = await db.query.hrEmployeesTable.findMany({ where: and(eq(hrEmployeesTable.tenantId, tenantId), ...branchConds(req)) });
    const map = new Map<string, number>();
    for (const e of all) { const dept = (e as Record<string, unknown>).department as string ?? "Other"; map.set(dept, (map.get(dept) ?? 0) + 1); }
    res.json([...map.entries()].map(([department, count]) => ({ department, count })));
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

employeesRouter.get("/stats/recruitment-funnel", async (req, res) => {
  try {
    const tenantId = tid(req);
    const applicants = await db.query.hrApplicantsTable.findMany({ where: eq(hrApplicantsTable.tenantId, tenantId) });
    const stages = ["applied", "screening", "interview", "offer", "hired"];
    const map = new Map<string, number>(stages.map(s => [s, 0]));
    for (const a of applicants) { const stage = (a as Record<string, unknown>).stage as string ?? "applied"; if (map.has(stage)) map.set(stage, (map.get(stage) ?? 0) + 1); }
    res.json([...map.entries()].map(([stage, count]) => ({ stage, count })));
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

employeesRouter.get("/stats/tenure-distribution", async (req, res) => {
  try {
    const tenantId = tid(req);
    const all = await db.query.hrEmployeesTable.findMany({ where: and(eq(hrEmployeesTable.tenantId, tenantId), ...branchConds(req)) });
    const now = new Date();
    const buckets: Record<string, number> = { "<1 year": 0, "1–2 years": 0, "2–5 years": 0, "5–10 years": 0, "10+ years": 0 };
    for (const e of all) {
      const hire = new Date((e as Record<string, unknown>).hireDate as string ?? e.createdAt);
      const years = (now.getTime() - hire.getTime()) / (365.25 * 24 * 3600 * 1000);
      if (years < 1) buckets["<1 year"]++;
      else if (years < 2) buckets["1–2 years"]++;
      else if (years < 5) buckets["2–5 years"]++;
      else if (years < 10) buckets["5–10 years"]++;
      else buckets["10+ years"]++;
    }
    res.json(Object.entries(buckets).map(([range, count]) => ({ range, count })));
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

employeesRouter.get("/stats/satisfaction", async (req, res) => {
  try {
    const tenantId = tid(req);
    const reviews = await db.query.hrPerformanceReviewsTable.findMany({ where: and(eq(hrPerformanceReviewsTable.tenantId, tenantId), eq(hrPerformanceReviewsTable.status, "acknowledged")) });
    const withRating = reviews.filter(r => r.overallRating != null);
    const score = withRating.length > 0 ? parseFloat((withRating.reduce((s, r) => s + r.overallRating!, 0) / withRating.length).toFixed(1)) : 0;
    res.json({ score, eNPS: score });
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

employeesRouter.get("/stats/review-completion", async (req, res) => {
  try {
    const tenantId = tid(req);
    const reviews = await db.query.hrPerformanceReviewsTable.findMany({ where: eq(hrPerformanceReviewsTable.tenantId, tenantId) });
    const employees = await db.query.hrEmployeesTable.findMany({ where: and(eq(hrEmployeesTable.tenantId, tenantId), ...branchConds(req)) });
    const deptMap = new Map<string, { total: number; completed: number }>();
    for (const e of employees) { const dept = (e as Record<string, unknown>).department as string ?? "Other"; if (!deptMap.has(dept)) deptMap.set(dept, { total: 0, completed: 0 }); deptMap.get(dept)!.total++; }
    for (const r of reviews) { const emp = employees.find(e => e.id === (r as Record<string, unknown>).employeeId); if (!emp) continue; const dept = (emp as Record<string, unknown>).department as string ?? "Other"; if (!deptMap.has(dept)) deptMap.set(dept, { total: 0, completed: 0 }); if ((r as Record<string, unknown>).status === "completed") deptMap.get(dept)!.completed++; }
    res.json([...deptMap.entries()].map(([department, v]) => ({ department, ...v })));
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

employeesRouter.get("/stats/turnover", async (req, res) => {
  try {
    const tenantId = tid(req);
    const all = await db.query.hrEmployeesTable.findMany({ where: eq(hrEmployeesTable.tenantId, tenantId) });
    const now = new Date();
    const yearAgo = new Date(now.getFullYear() - 1, now.getMonth(), 1);
    const terminated = all.filter(e => { const t = (e as Record<string, unknown>).terminationDate as string; return t && new Date(t) >= yearAgo; }).length;
    const avgHeadcount = all.length || 1;
    const rate = parseFloat(((terminated / avgHeadcount) * 100).toFixed(1));
    res.json({ rate, turnoverRate: rate, terminated, total: all.length });
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});
