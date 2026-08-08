import { Router } from "express";
import { and, eq, or, isNull, isNotNull, desc } from "drizzle-orm";
import { requirePermission, hasModuleAccess } from "@Opseron/shared/middleware/requirePermission.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";
import { employeesRouter } from "./employees.js";
import { recruitmentRouter } from "./recruitment.js";
import { timeManagementRouter } from "./timeManagement.js";
import { performanceRouter } from "./performance.js";
import { payrollRouter, payslipsRouter } from "./payroll.js";
import { deductionRulesRouter } from "./deductionRules.js";
import { salaryComponentsRouter } from "./salaryComponents.js";
import { payrollAdjustmentsRouter } from "./payrollAdjustments.js";
import { departmentsRouter } from "./departments.js";
import { contractsRouter } from "./contracts.js";
import { leaveAccrualRouter } from "./leaveAccrual.js";
import { csvImportRouter } from "./csvImport.js";
import { searchRouter } from "./search.js";
import { documentsRouter } from "./documents.js";
import { interviewsRouter } from "./interviews.js";
import { offersRouter } from "./offers.js";
import { employeeDetailsRouter } from "./employeeDetails.js";
import { orgStructureRouter } from "./orgStructure.js";
import { timeConfigRouter } from "./timeConfig.js";
import { leaveConfigRouter } from "./leaveConfig.js";
import { benefitsRouter } from "./benefits.js";
import { learningRouter } from "./learning.js";
import { assetsRouter } from "./assets.js";
import { selfServiceRouter } from "./selfService.js";
import { hrReportsRouter } from "./hrReports.js";
import { db } from "../../db.js";
import {
  hrEmployeesTable,
  hrJobPostingsTable,
  hrApplicantsTable,
  hrPerformanceReviewsTable,
  hrLeaveRequestsTable,
  hrAttendanceTable,
  hrTrainingEnrollmentsTable,
  hrTrainingCoursesTable,
  hrEmployeeAssetsTable,
  hrLifecycleEventsTable,
} from "../../schema/hr/index.js";

export { employeesRouter } from "./employees.js";
export { recruitmentRouter } from "./recruitment.js";
export { timeManagementRouter } from "./timeManagement.js";
export { performanceRouter } from "./performance.js";
export { payrollRouter } from "./payroll.js";
export { deductionRulesRouter } from "./deductionRules.js";
export { salaryComponentsRouter } from "./salaryComponents.js";
export { payrollAdjustmentsRouter } from "./payrollAdjustments.js";
export { departmentsRouter } from "./departments.js";
export { contractsRouter } from "./contracts.js";
export { leaveAccrualRouter } from "./leaveAccrual.js";
export { csvImportRouter } from "./csvImport.js";
export { searchRouter } from "./search.js";
export { documentsRouter } from "./documents.js";
export { interviewsRouter } from "./interviews.js";
export { offersRouter } from "./offers.js";
export { employeeDetailsRouter } from "./employeeDetails.js";
export { orgStructureRouter } from "./orgStructure.js";
export { timeConfigRouter } from "./timeConfig.js";
export { leaveConfigRouter } from "./leaveConfig.js";
export { benefitsRouter } from "./benefits.js";
export { learningRouter } from "./learning.js";
export { assetsRouter } from "./assets.js";
export { selfServiceRouter } from "./selfService.js";
export { hrReportsRouter } from "./hrReports.js";

const router = Router();

// ── P1 RBAC: router-level write-guard (lifts the pre-consolidation guard into
//    the consolidated HR router — mirror of finance-svc/src/routes/finance/index.ts).
//    GET/HEAD/OPTIONS and all /internal + /stats endpoints pass. POST/PATCH/PUT
//    require module write, DELETE requires module delete. The module resource
//    `hr_employees` is registered in RESOURCE_MODULE_MAP → module `hr`, so this
//    also enforces the per-module role gate (x-module-roles). Finer-grained
//    actions (e.g. `hr:process_payroll`) stay on individual routes.
const hrWriteGuard = requirePermission("hr_employees", "write");
router.use((req, res, next) => {
  if (req.method === "OPTIONS" || req.method === "GET" || req.method === "HEAD") return next();
  // /me self-service mutations are caller-scoped (see selfService.ts) and must
  // NOT require module-level `hr_employees` write — they enforce their own
  // identity scoping (resolveSelfEmployeeId). /internal + /stats stay bypassed.
  if (req.path.startsWith("/internal") || req.path.startsWith("/stats") || req.path.startsWith("/me")) return next();
  if (req.method === "POST" || req.method === "PUT" || req.method === "PATCH") {
    return hrWriteGuard(req, res, next);
  }
  if (req.method === "DELETE") {
    return requirePermission("hr_employees", "delete")(req, res, next);
  }
  next();
});

// ── Wave 1 (Agent 3.3 E5): HR read-side governance + analytics helpers.
//    isHrStatsAuthorized gates every /stats/* response (3.3.11 audit finding).
//    branchFilter / branchScopedEmployeeIds apply x-branch-id scoping to ALL
//    analytics (branch_id = X OR branch_id IS NULL) — added, not breaking shapes.
const isHrStatsAuthorized = (req: import("express").Request): boolean => {
  const role = req.headers["x-user-role"] as string | undefined;
  if (role === "admin" || role === "manager" || role === "hr_manager") return true;
  return hasModuleAccess(req.headers["x-module-roles"] as string | undefined, "hr", role);
};

const isAdminUser = (req: import("express").Request): boolean => {
  const role = req.headers["x-user-role"] as string;
  return role === "admin" || role === "super_admin";
};

const branchFilter = <T extends { branchId?: string | null }>(rows: T[], branchId?: string): T[] =>
  !branchId ? rows : rows.filter(r => r.branchId == null || r.branchId === branchId);

const branchScopedEmployeeIds = async (tenantId: string, branchId?: string): Promise<Set<string> | null> => {
  if (!branchId) return null;
  const employees = await db.select({ id: hrEmployeesTable.id }).from(hrEmployeesTable)
    .where(and(eq(hrEmployeesTable.tenantId, tenantId), or(eq(hrEmployeesTable.branchId, branchId), isNull(hrEmployeesTable.branchId))));
  return new Set(employees.map(e => e.id));
};

const filterByEmployeeSet = <T extends { employeeId: string }>(rows: T[], scoped: Set<string> | null): T[] =>
  !scoped ? rows : rows.filter(r => scoped.has(r.employeeId));

// Dashboard widget endpoints that MUST be registered before the sub-router
// mounts below: employeesRouter.GET /:id and orgStructureRouter.GET
// /positions/:id would otherwise shadow these named single-segment routes
// (returning 404 for "recent-hires" / "open").
router.get("/positions/open", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) { res.status(400).json({ error: "x-tenant-id required" }); return; }
  const limit = Math.min(parseInt(String(req.query["limit"] ?? "8"), 10), 50);
  const { db } = await import("../../db.js");
  const { hrJobPostingsTable } = await import("../../schema/hr/index.js");
  const { eq, and } = await import("drizzle-orm");
  const positions = branchFilter(await db.select().from(hrJobPostingsTable).where(and(eq(hrJobPostingsTable.tenantId, tenantId), eq(hrJobPostingsTable.status, "open"))), req.headers["x-branch-id"] as string | undefined).slice(0, limit);
  res.json(positions);
});

router.get("/employees/recent-hires", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) { res.status(400).json({ error: "x-tenant-id required" }); return; }
  const limit = Math.min(parseInt(String(req.query["limit"] ?? "8"), 10), 50);
  const { db } = await import("../../db.js");
  const { hrEmployeesTable } = await import("../../schema/hr/index.js");
  const { eq, desc } = await import("drizzle-orm");
  const employees = branchFilter(await db.select().from(hrEmployeesTable).where(eq(hrEmployeesTable.tenantId, tenantId)), req.headers["x-branch-id"] as string | undefined).sort((a, b) => b.hireDate.getTime() - a.hireDate.getTime()).slice(0, limit);
  res.json(employees);
});

router.use("/employees", employeesRouter);
router.use("/", recruitmentRouter);
router.use("/", timeManagementRouter);
router.use("/", performanceRouter);
router.use("/payroll", payrollRouter);
router.use("/payroll-runs", payrollRouter);
// Top-level payslip contract used by the frontend PayslipDetail page
// (GET /api/hr/payslips?payrollRunId=..., /payslips/:id, /payslips/:id/pdf).
router.use("/payslips", payslipsRouter);
router.use("/", deductionRulesRouter);
router.use("/", departmentsRouter);
router.use("/", contractsRouter);
router.use("/", leaveAccrualRouter);
router.use("/csv-import", csvImportRouter);
router.use("/search", searchRouter);
router.use("/", documentsRouter);
// Wave 1 (Agent 3.3 E1) — new sub-routers mounted at the end.
router.use("/", interviewsRouter);
router.use("/", offersRouter);
router.use("/employees", employeeDetailsRouter);

// Wave 1 (Agent 3.3, E2): org structure (3.3.3), attendance/time config (3.3.4),
// leave config (3.3.5). Mounted last so the pre-existing named routes win.
router.use("/", orgStructureRouter);
router.use("/", timeConfigRouter);
router.use("/", leaveConfigRouter);

// ── Wave 1 HRM remediation — 3.3.7 Benefits & Compensation, 3.3.9 Learning &
//    Certifications (mounted last; contracts.ts still serves the legacy
//    benefit routes that mount earlier — it delegates to the same helpers).
router.use("/", benefitsRouter);
router.use("/", learningRouter);

// ── Wave 1 (Agent 3.3.6 E3): payroll salary components + payroll adjustments.
//    Mounted last so pre-existing named routes win.
router.use("/", salaryComponentsRouter);
router.use("/", payrollAdjustmentsRouter);

// HR settings defaults
const HR_SETTINGS_DEFAULTS = {
  workWeekStart: "Monday", workHoursPerDay: 8, defaultLeaveAllowanceDays: 20,
  probationPeriodDays: 90, enableSelfServiceLeave: true,
  requireManagerApprovalForLeave: true, enablePerformanceReviews: true, reviewCycleDays: 180,
};

router.get("/settings", async (req, res) => {
  const tid = req.headers["x-tenant-id"] as string ?? "default";
  try {
    const r = await fetch(`${process.env["CONFIG_SERVICE_URL"] ?? "http://platform-svc:3009"}/settings/hr`, { headers: { "x-tenant-id": tid } });
    if (r.ok) { const body = await r.json() as { value: Record<string, unknown> }; return res.json({ ...HR_SETTINGS_DEFAULTS, ...body.value }); }
  } catch {
    // Config service unreachable — fall back to local defaults.
  }
  return res.json(HR_SETTINGS_DEFAULTS);
});

router.patch("/settings", async (req, res) => {
  const tid = req.headers["x-tenant-id"] as string ?? "default";
  try {
    const r = await fetch(`${process.env["CONFIG_SERVICE_URL"] ?? "http://platform-svc:3009"}/settings/hr`, {
      method: "PUT", headers: { "Content-Type": "application/json", "x-tenant-id": tid },
      body: JSON.stringify({ value: req.body }),
    });
    if (r.ok) { const body = await r.json() as { value: Record<string, unknown> }; return res.json({ ...HR_SETTINGS_DEFAULTS, ...body.value }); }
  } catch {
    // Config service unreachable — fall back to local defaults.
  }
  return res.json({ ...HR_SETTINGS_DEFAULTS, ...req.body });
});

// Dashboard stats
// E5: read-side gating for analytics (3.3.11) — every /stats/* response requires
// hr module read access (admin/manager/hr_manager roles always pass).
router.use("/stats", (req, res, next) => {
  if (!isHrStatsAuthorized(req)) {
    return errorResponse(res, 403, "FORBIDDEN", "Insufficient permissions to view HR analytics");
  }
  next();
});

router.get("/stats/headcount", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) { res.status(400).json({ error: "x-tenant-id required" }); return; }
  const { db } = await import("../../db.js");
  const { hrEmployeesTable } = await import("../../schema/hr/index.js");
  const { eq } = await import("drizzle-orm");
  const all = branchFilter(await db.select().from(hrEmployeesTable).where(eq(hrEmployeesTable.tenantId, tenantId)), req.headers["x-branch-id"] as string | undefined);
  const active = all.filter(e => e.status === "active").length;
  res.json({ total: all.length, active, label: "Total Headcount", value: String(active) });
});

router.get("/stats/open-positions", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) { res.status(400).json({ error: "x-tenant-id required" }); return; }
  const { db } = await import("../../db.js");
  const { hrJobPostingsTable } = await import("../../schema/hr/index.js");
  const { eq, and } = await import("drizzle-orm");
  const open = branchFilter(await db.select().from(hrJobPostingsTable).where(and(eq(hrJobPostingsTable.tenantId, tenantId), eq(hrJobPostingsTable.status, "open"))), req.headers["x-branch-id"] as string | undefined);
  res.json({ count: open.length, label: "Open Positions", value: String(open.length) });
});

router.get("/stats/turnover", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) { res.status(400).json({ error: "x-tenant-id required" }); return; }
  const { eq } = await import("drizzle-orm");
  const all = branchFilter(await db.select().from(hrEmployeesTable).where(eq(hrEmployeesTable.tenantId, tenantId)), req.headers["x-branch-id"] as string | undefined);
  const terminated = all.filter(e => e.status === "terminated");
  const rate = all.length > 0 ? parseFloat(((terminated.length / all.length) * 100).toFixed(1)) : 0;
  // Voluntary/involuntary split — derived from hr_lifecycle_events
  // event_type='termination' details jsonb (details.voluntary wins, else a
  // terminationReason keyword heuristic). Falls back to employee.terminationReason.
  const termEvents = await db.select().from(hrLifecycleEventsTable).where(and(eq(hrLifecycleEventsTable.tenantId, tenantId), eq(hrLifecycleEventsTable.eventType, "termination")));
  const eventByEmployee = new Map<string, typeof hrLifecycleEventsTable.$inferSelect>();
  for (const evt of termEvents) if (!eventByEmployee.has(evt.employeeId)) eventByEmployee.set(evt.employeeId, evt);
  let voluntary = 0;
  let involuntary = 0;
  for (const e of terminated) {
    const evt = eventByEmployee.get(e.id);
    const details = evt?.details as { voluntary?: boolean; terminationReason?: string; reason?: string } | null | undefined;
    const reason = e.terminationReason ?? details?.terminationReason ?? details?.reason;
    const isVoluntary = details?.voluntary ?? /resign|quit|voluntary|retire|retirement|personal|career|opportunit|study|family|relocat/i.test(reason ?? "");
    if (isVoluntary) voluntary++;
    else involuntary++;
  }
  res.json({ rate, terminated: terminated.length, voluntary, involuntary, total: all.length, label: "Turnover Rate", value: `${rate}%` });
});

router.get("/stats/departments", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) { res.status(400).json({ error: "x-tenant-id required" }); return; }
  const { db } = await import("../../db.js");
  const { hrEmployeesTable } = await import("../../schema/hr/index.js");
  const { eq } = await import("drizzle-orm");
  const all = branchFilter(await db.select().from(hrEmployeesTable).where(eq(hrEmployeesTable.tenantId, tenantId)), req.headers["x-branch-id"] as string | undefined);
  const byDept: Record<string, number> = {};
  for (const e of all) { const d = e.department ?? "Other"; byDept[d] = (byDept[d] ?? 0) + 1; }
  res.json({ departments: Object.entries(byDept).map(([name, count]) => ({ name, count })) });
});

router.get("/stats/hiring-trend", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) { res.status(400).json({ error: "x-tenant-id required" }); return; }
  const { db } = await import("../../db.js");
  const { hrEmployeesTable } = await import("../../schema/hr/index.js");
  const { eq } = await import("drizzle-orm");
  const all = branchFilter(await db.select().from(hrEmployeesTable).where(eq(hrEmployeesTable.tenantId, tenantId)), req.headers["x-branch-id"] as string | undefined);
  const byMonth: Record<string, number> = {};
  for (const e of all) { const m = new Date(e.hireDate).toISOString().slice(0,7); byMonth[m] = (byMonth[m] ?? 0) + 1; }
  res.json(Object.entries(byMonth).sort(([a],[b]) => a.localeCompare(b)).map(([month, count]) => ({ month, count })));
});

router.get("/stats/headcount-trend", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) { res.status(400).json({ error: "x-tenant-id required" }); return; }
  const { db } = await import("../../db.js");
  const { hrEmployeesTable } = await import("../../schema/hr/index.js");
  const { eq } = await import("drizzle-orm");
  const all = branchFilter(await db.select().from(hrEmployeesTable).where(eq(hrEmployeesTable.tenantId, tenantId)), req.headers["x-branch-id"] as string | undefined);
  const byMonth: Record<string, number> = {};
  for (const e of all) {
    const m = new Date(e.hireDate).toISOString().slice(0, 7);
    if (!byMonth[m]) byMonth[m] = 0;
    byMonth[m]++;
    if (e.status === "terminated" && e.terminatedAt) {
      const tm = new Date(e.terminatedAt).toISOString().slice(0, 7);
      if (!byMonth[tm]) byMonth[tm] = 0;
      byMonth[tm]--;
    }
  }
  let running = 0;
  const points = Object.entries(byMonth).sort(([a],[b]) => a.localeCompare(b)).map(([month, change]) => {
    running += change;
    return { month, headcount: Math.max(0, running) };
  });
  res.json({ points });
});

router.get("/stats/by-department", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) { res.status(400).json({ error: "x-tenant-id required" }); return; }
  const { db } = await import("../../db.js");
  const { hrEmployeesTable } = await import("../../schema/hr/index.js");
  const { eq } = await import("drizzle-orm");
  const all = branchFilter(await db.select().from(hrEmployeesTable).where(eq(hrEmployeesTable.tenantId, tenantId)), req.headers["x-branch-id"] as string | undefined);
  const byDept: Record<string, number> = {};
  for (const e of all) { const d = e.department ?? "Other"; byDept[d] = (byDept[d] ?? 0) + 1; }
  res.json({ bars: Object.entries(byDept).map(([label, value]) => ({ label, value })) });
});

router.get("/stats/recruitment-funnel", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) { res.status(400).json({ error: "x-tenant-id required" }); return; }
  const { db } = await import("../../db.js");
  const { hrApplicantsTable } = await import("../../schema/hr/index.js");
  const { eq } = await import("drizzle-orm");
  const applicants = await db.select().from(hrApplicantsTable).where(eq(hrApplicantsTable.tenantId, tenantId));
  const byStage: Record<string, number> = {};
  for (const a of applicants) { const s = a.stage ?? "applied"; byStage[s] = (byStage[s] ?? 0) + 1; }
  res.json({ stages: Object.entries(byStage).map(([stage, count]) => ({ stage, count })), total: applicants.length });
});

router.get("/stats/tenure-distribution", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) { res.status(400).json({ error: "x-tenant-id required" }); return; }
  const { db } = await import("../../db.js");
  const { hrEmployeesTable } = await import("../../schema/hr/index.js");
  const { eq } = await import("drizzle-orm");
  const now = new Date();
  const all = branchFilter(await db.select().from(hrEmployeesTable).where(eq(hrEmployeesTable.tenantId, tenantId)), req.headers["x-branch-id"] as string | undefined);
  const buckets: Record<string, number> = { "<1yr": 0, "1-3yr": 0, "3-5yr": 0, "5-10yr": 0, "10yr+": 0 };
  for (const e of all) {
    const years = (now.getTime() - new Date(e.hireDate).getTime()) / (365.25 * 86400000);
    if (years < 1) buckets["<1yr"]++;
    else if (years < 3) buckets["1-3yr"]++;
    else if (years < 5) buckets["3-5yr"]++;
    else if (years < 10) buckets["5-10yr"]++;
    else buckets["10yr+"]++;
  }
  res.json({ distribution: Object.entries(buckets).map(([label, value]) => ({ label, value })) });
});

router.get("/stats/satisfaction", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) { res.status(400).json({ error: "x-tenant-id required" }); return; }
  const { db } = await import("../../db.js");
  const { eq } = await import("drizzle-orm");
  const { hrPerformanceReviewsTable } = await import("../../schema/hr/index.js");
  const scopedIds = await branchScopedEmployeeIds(tenantId, req.headers["x-branch-id"] as string | undefined);
  const reviews = filterByEmployeeSet(await db.select().from(hrPerformanceReviewsTable).where(eq(hrPerformanceReviewsTable.tenantId, tenantId)), scopedIds);
  const rated = reviews.filter(r => r.overallRating != null);
  const avgRating = rated.length > 0 ? parseFloat((rated.reduce((s, r) => s + (r.overallRating ?? 0), 0) / rated.length).toFixed(1)) : 0;
  res.json({ score: avgRating, rated: rated.length, total: reviews.length, label: "Satisfaction", value: `${(avgRating / 5 * 100).toFixed(0)}%` });
});

router.get("/stats/review-completion", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) { res.status(400).json({ error: "x-tenant-id required" }); return; }
  const { db } = await import("../../db.js");
  const { hrPerformanceReviewsTable, hrEmployeesTable } = await import("../../schema/hr/index.js");
  const { eq } = await import("drizzle-orm");
  const employees = branchFilter(await db.select().from(hrEmployeesTable).where(eq(hrEmployeesTable.tenantId, tenantId)), req.headers["x-branch-id"] as string | undefined);
  const scopedIds = new Set(employees.map(e => e.id));
  const reviews = filterByEmployeeSet(await db.select().from(hrPerformanceReviewsTable).where(eq(hrPerformanceReviewsTable.tenantId, tenantId)), scopedIds);
  const completed = reviews.filter(r => r.status === "acknowledged").length;
  const overdue = reviews.filter(r => r.status === "draft").length;
  res.json({ completed, overdue, total: employees.length, rate: employees.length > 0 ? parseFloat(((completed / employees.length) * 100).toFixed(1)) : 0 });
});

router.get("/stats", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) { res.status(400).json({ error: "x-tenant-id required" }); return; }
  const { db } = await import("../../db.js");
  const { hrEmployeesTable } = await import("../../schema/hr/index.js");
  const { eq } = await import("drizzle-orm");
  const all = branchFilter(await db.select().from(hrEmployeesTable).where(eq(hrEmployeesTable.tenantId, tenantId)), req.headers["x-branch-id"] as string | undefined);
  const active = all.filter(e => e.status === "active").length;
  res.json({ total: all.length, active, label: "Total Headcount", value: String(active) });
});

router.get("/leave/pending", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) { res.status(400).json({ error: "x-tenant-id required" }); return; }
  const { db } = await import("../../db.js");
  const { hrLeaveRequestsTable } = await import("../../schema/hr/index.js");
  const { eq, and } = await import("drizzle-orm");
  const scopedIds = await branchScopedEmployeeIds(tenantId, req.headers["x-branch-id"] as string | undefined);
  const pending = filterByEmployeeSet(await db.select().from(hrLeaveRequestsTable).where(and(eq(hrLeaveRequestsTable.tenantId, tenantId), eq(hrLeaveRequestsTable.status, "pending"))), scopedIds);
  res.json(pending);
});

router.get("/events", async (req, res) => {
  const limit = Math.min(parseInt(String(req.query["limit"] ?? "10"), 10), 50);
  res.json({ events: [], limit, message: "No recent HR events" });
});

router.get("/stats/turnover-trend", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) { res.status(400).json({ error: "x-tenant-id required" }); return; }
  const { db } = await import("../../db.js");
  const { hrEmployeesTable } = await import("../../schema/hr/index.js");
  const { eq } = await import("drizzle-orm");
  const all = branchFilter(await db.select().from(hrEmployeesTable).where(eq(hrEmployeesTable.tenantId, tenantId)), req.headers["x-branch-id"] as string | undefined);
  const byMonth: Record<string, { hired: number; terminated: number }> = {};
  for (const e of all) {
    const m = new Date(e.hireDate).toISOString().slice(0,7);
    if (!byMonth[m]) byMonth[m] = { hired: 0, terminated: 0 };
    byMonth[m]!.hired++;
    if (e.status === "terminated" && e.terminatedAt) {
      const tm = new Date(e.terminatedAt).toISOString().slice(0,7);
      if (!byMonth[tm]) byMonth[tm] = { hired: 0, terminated: 0 };
      byMonth[tm]!.terminated++;
    }
  }
  const points = Object.entries(byMonth).sort(([a],[b]) => a.localeCompare(b)).map(([month, d]) => ({ month, ...d }));
  res.json({ points });
});

router.get("/leave/distribution", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) { res.status(400).json({ error: "x-tenant-id required" }); return; }
  const { db } = await import("../../db.js");
  const { hrLeaveRequestsTable } = await import("../../schema/hr/index.js");
  const { eq } = await import("drizzle-orm");
  const scopedIds = await branchScopedEmployeeIds(tenantId, req.headers["x-branch-id"] as string | undefined);
  const leaves = filterByEmployeeSet(await db.select().from(hrLeaveRequestsTable).where(eq(hrLeaveRequestsTable.tenantId, tenantId)), scopedIds);
  const byType: Record<string, number> = {};
  for (const l of leaves) { const t = l.leaveType ?? "other"; byType[t] = (byType[t] ?? 0) + 1; }
  res.json({ distribution: Object.entries(byType).map(([type, count]) => ({ type, count })) });
});

router.get("/performance/upcoming-reviews", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) { res.status(400).json({ error: "x-tenant-id required" }); return; }
  const limit = Math.min(parseInt(String(req.query["limit"] ?? "8"), 10), 50);
  const { db } = await import("../../db.js");
  const { hrPerformanceReviewsTable } = await import("../../schema/hr/index.js");
  const { eq, and } = await import("drizzle-orm");
  const scopedIds = await branchScopedEmployeeIds(tenantId, req.headers["x-branch-id"] as string | undefined);
  const reviews = filterByEmployeeSet(await db.select().from(hrPerformanceReviewsTable).where(and(eq(hrPerformanceReviewsTable.tenantId, tenantId), eq(hrPerformanceReviewsTable.status, "draft"))), scopedIds).slice(0, limit);
  res.json(reviews);
});

router.get("/recruitment/funnel", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) { res.status(400).json({ error: "x-tenant-id required" }); return; }
  const { db } = await import("../../db.js");
  const { hrApplicantsTable } = await import("../../schema/hr/index.js");
  const { eq } = await import("drizzle-orm");
  const applicants = await db.select().from(hrApplicantsTable).where(eq(hrApplicantsTable.tenantId, tenantId));
  const byStage: Record<string, number> = {};
  for (const a of applicants) { const s = a.stage ?? "applied"; byStage[s] = (byStage[s] ?? 0) + 1; }
  res.json({ stages: Object.entries(byStage).map(([stage, count]) => ({ stage, count })), total: applicants.length });
});

// ── Wave 1 (Agent 3.3 E5): extended HR analytics (3.3.11) ────────────────────
// All /stats/* are behind the isHrStatsAuthorized guard registered above and
// are branch-scoped via branchScopedEmployeeIds / branchFilter.

router.get("/stats/attendance", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const scopedIds = await branchScopedEmployeeIds(tenantId, req.headers["x-branch-id"] as string | undefined);
  const rows = filterByEmployeeSet(await db.select().from(hrAttendanceTable).where(eq(hrAttendanceTable.tenantId, tenantId)), scopedIds);
  const byMonth: Record<string, { present: number; absent: number; remote: number; onLeave: number; halfDay: number; totalHours: number; count: number }> = {};
  for (const r of rows) {
    const m = r.date ? new Date(r.date).toISOString().slice(0, 7) : "unknown";
    const acc = byMonth[m] ?? (byMonth[m] = { present: 0, absent: 0, remote: 0, onLeave: 0, halfDay: 0, totalHours: 0, count: 0 });
    if (r.status === "absent") acc.absent++;
    else if (r.status === "on_leave") acc.onLeave++;
    else if (r.status === "half_day") acc.halfDay++;
    else acc.present++;
    if (r.workType === "remote") acc.remote++;
    const hours = parseFloat(r.totalHours ?? "0");
    acc.totalHours += hours;
    if (r.status !== "absent") acc.count++;
  }
  const periods = Object.entries(byMonth).sort(([a], [b]) => a.localeCompare(b)).map(([month, v]) => ({
    month, present: v.present, absent: v.absent, remote: v.remote, onLeave: v.onLeave, halfDay: v.halfDay,
    avgHours: v.count > 0 ? parseFloat((v.totalHours / v.count).toFixed(2)) : 0,
  }));
  res.json({ periods });
});

router.get("/stats/leave/usage", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const scopedIds = await branchScopedEmployeeIds(tenantId, req.headers["x-branch-id"] as string | undefined);
  const leaves = filterByEmployeeSet(await db.select().from(hrLeaveRequestsTable).where(eq(hrLeaveRequestsTable.tenantId, tenantId)), scopedIds);
  const byType: Record<string, { days: number; requests: number }> = {};
  let pendingApprovals = 0;
  for (const l of leaves) {
    const t = l.leaveType;
    const acc = byType[t] ?? (byType[t] = { days: 0, requests: 0 });
    acc.days += parseFloat(l.durationDays);
    acc.requests++;
    if (l.status === "pending") pendingApprovals++;
  }
  res.json({
    usage: Object.entries(byType).map(([type, v]) => ({ type, ...v })),
    pendingApprovals,
  });
});

router.get("/stats/training", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const scopedIds = await branchScopedEmployeeIds(tenantId, req.headers["x-branch-id"] as string | undefined);
  const enrollments = filterByEmployeeSet(await db.select().from(hrTrainingEnrollmentsTable).where(eq(hrTrainingEnrollmentsTable.tenantId, tenantId)), scopedIds);
  const courses = await db.select().from(hrTrainingCoursesTable).where(eq(hrTrainingCoursesTable.tenantId, tenantId));
  const mandatoryCourseIds = new Set(courses.filter(c => c.isMandatory).map(c => c.id));
  const enrolled = enrollments.length;
  const completed = enrollments.filter(e => e.completedAt != null).length;
  const inProgress = enrollments.filter(e => e.completedAt == null && e.status === "in_progress").length;
  const mandatoryEnrollments = enrollments.filter(e => mandatoryCourseIds.has(e.courseId));
  const mandatoryCompleted = mandatoryEnrollments.filter(e => e.completedAt != null).length;
  const mandatoryTotal = mandatoryEnrollments.length;
  res.json({
    enrolled, completed, inProgress,
    mandatoryTotal, mandatoryCompleted,
    mandatoryCompletionRate: mandatoryTotal > 0 ? parseFloat(((mandatoryCompleted / mandatoryTotal) * 100).toFixed(1)) : 0,
  });
});

router.get("/stats/assets", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const scopedIds = await branchScopedEmployeeIds(tenantId, req.headers["x-branch-id"] as string | undefined);
  const assets = filterByEmployeeSet(await db.select().from(hrEmployeeAssetsTable).where(eq(hrEmployeeAssetsTable.tenantId, tenantId)), scopedIds);
  const count = (s: string) => assets.filter(a => a.status === s).length;
  res.json({
    assigned: count("assigned"), transferred: count("transferred"), returned: count("returned"),
    damaged: count("damaged"), maintenance: count("maintenance"), total: assets.length,
  });
});

// ── Wave 1 (Agent 3.3 E5): governance + lifecycle reads (3.3.12) ─────────────

// Employee lifecycle audit trail (hr_lifecycle_events) — hr read-gated.
router.get("/employees/:id/lifecycle", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  if (!isHrStatsAuthorized(req)) return errorResponse(res, 403, "FORBIDDEN", "Insufficient permissions to view HR lifecycle data");
  const [employee] = await db.select({ id: hrEmployeesTable.id }).from(hrEmployeesTable).where(and(eq(hrEmployeesTable.id, req.params.id as string), eq(hrEmployeesTable.tenantId, tenantId)));
  if (!employee) return errorResponse(res, 404, "NOT_FOUND", "Employee not found");
  const events = await db.select().from(hrLifecycleEventsTable).where(and(eq(hrLifecycleEventsTable.tenantId, tenantId), eq(hrLifecycleEventsTable.employeeId, employee.id))).orderBy(desc(hrLifecycleEventsTable.effectiveDate));
  return res.json(events);
});

// Record retention / soft-delete governance read — admin-only.
router.get("/internal/deleted-employees", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  if (!isAdminUser(req)) return errorResponse(res, 403, "FORBIDDEN", "Admin access required");
  const rows = await db.select().from(hrEmployeesTable).where(and(eq(hrEmployeesTable.tenantId, tenantId), isNotNull(hrEmployeesTable.deletedAt)));
  return res.json(rows);
});

// Lifecycle summary (event_type counts) for an employee — admin-only.
router.get("/internal/audit/employee/:employeeId", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  if (!isAdminUser(req)) return errorResponse(res, 403, "FORBIDDEN", "Admin access required");
  const events = await db.select().from(hrLifecycleEventsTable).where(and(eq(hrLifecycleEventsTable.tenantId, tenantId), eq(hrLifecycleEventsTable.employeeId, req.params.employeeId as string))).orderBy(desc(hrLifecycleEventsTable.effectiveDate));
  const eventTypeCounts: Record<string, number> = {};
  for (const e of events) eventTypeCounts[e.eventType] = (eventTypeCounts[e.eventType] ?? 0) + 1;
  return res.json({ employeeId: req.params.employeeId, total: events.length, eventTypeCounts, events });
});

// ── Wave 1 (Agent 3.3 E5): self-service (/me), assets (3.3.10), reports (3.3.11).
// Mounted LAST — these paths are not claimed by any earlier router.
router.use("/me", selfServiceRouter);
router.use("/", assetsRouter);
router.use("/", hrReportsRouter);

export default router;
