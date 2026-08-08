import { Router, Request, Response } from "express";
import { eq, and, desc, gte, lte, asc, gt, or, isNull, inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { z } from "zod";
import { db, pool } from "../db.js";
import * as schema from "../schema/index.js";
import { projectsTable, milestonesTable, projectTasksTable, projectTeamTable, projectBudgetsTable, projectCostEntriesTable, projectTimeEntriesTable, projectTemplatesTable, insertProjectSchema, insertMilestoneSchema, insertTaskSchema, updateProjectSchema, updateTaskSchema, insertProjectBudgetSchema, insertCostEntrySchema } from "../schema/index.js";
import { publishProjectStatusChanged } from "../kafka/producer.js";
import { emitAuditEvent } from "@Opseron/shared/createService.js";
import { RecycleBinService } from "@Opseron/shared/lifecycle/RecycleBinService.js";
import { checkOptimisticLock, buildConflictResponse } from "@Opseron/shared/optimisticLock.js";
import { requirePermission } from "@Opseron/shared/middleware/requirePermission.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";
import { checkResourceAccess } from "@Opseron/shared/utils/resourceAccess.js";
import { computeProjectHealthScore, computeBudgetUtilization, sumCostAmounts, computeOnTimeDelivery, computeResourceUtilization, computeProjectProgress } from "./metrics.js";

const router = Router();
const tid = (req: Request) => req.headers["x-tenant-id"] as string;
const uid = (req: Request) => req.headers["x-user-id"] as string;
const p = (req: Request, key: string) => req.params[key] as string;
const recycleBin = new RecycleBinService(pool);

function branchCond(req: Request): ReturnType<typeof or> {
  const branchId = req.headers["x-branch-id"] as string | undefined;
  return branchId ? or(eq(projectsTable.branchId, branchId), isNull(projectsTable.branchId)) : undefined;
}

function milestoneBranchCond(req: Request, projectId: string) {
  const bc = branchCond(req);
  if (!bc) return undefined;
  return inArray(
    milestonesTable.projectId,
    db.select({ id: projectsTable.id }).from(projectsTable).where(and(eq(projectsTable.id, projectId), bc)),
  );
}

function taskBranchCond(req: Request) {
  const bc = branchCond(req);
  if (!bc) return undefined;
  return inArray(
    projectTasksTable.projectId,
    db.select({ id: projectsTable.id }).from(projectsTable).where(bc),
  );
}

function milestoneStatsBranchCond(req: Request) {
  const bc = branchCond(req);
  if (!bc) return undefined;
  return inArray(
    milestonesTable.projectId,
    db.select({ id: projectsTable.id }).from(projectsTable).where(bc),
  );
}

function timeEntryBranchCond(req: Request) {
  const bc = branchCond(req);
  if (!bc) return undefined;
  return inArray(
    projectTimeEntriesTable.projectId,
    db.select({ id: projectsTable.id }).from(projectsTable).where(bc),
  );
}

// Verify the parent project exists and is in the caller's branch.
async function projectInScope(req: Request): Promise<boolean> {
  const conditions: Parameters<typeof and>[number][] = [
    eq(projectsTable.id, p(req, "id")),
    eq(projectsTable.tenantId, tid(req)),
  ];
  const bc = branchCond(req);
  if (bc) conditions.push(bc);
  const project = await db
    .select({ id: projectsTable.id })
    .from(projectsTable)
    .where(and(...conditions))
    .limit(1);
  return project.length > 0;
}

const updateMilestoneSchema = z.object({
  title: z.string().min(1).optional(),
  dueDate: z.coerce.date().optional(),
  completedAt: z.coerce.date().nullable().optional(),
});

const addTeamMemberSchema = z.object({
  userId: z.string().uuid(),
  role: z.string().optional(),
});

/* ── Standalone Task Routes (no projectId required) ── */
router.get("/tasks", async (req: Request, res: Response) => {
  try {
    const { assignedToMe, status, dueThisWeek, cursor, limit } = req.query as Record<string, string>;
    const limitNum = Math.min(200, Math.max(1, parseInt(limit ?? "50", 10) || 50));
    const conditions = [eq(projectTasksTable.tenantId, tid(req))];
    if (cursor) conditions.push(gt(projectTasksTable.id, cursor));
    const items = await db
      .select()
      .from(projectTasksTable)
      .where(and(...conditions))
      .orderBy(asc(projectTasksTable.id))
      .limit(limitNum);
    const now = new Date();
    const weekEnd = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    const filtered = items.filter(t => {
      if (status && t.status !== status) return false;
      if (assignedToMe && t.assigneeId !== uid(req)) return false;
      if (dueThisWeek === "true" && t.dueDate) {
        const due = new Date(t.dueDate);
        return due >= now && due <= weekEnd;
      }
      return true;
    });
    const nextCursor = items.length === limitNum ? (items.at(-1)?.id ?? null) : null;
    res.json({ items: filtered, nextCursor });
  } catch (_e) { const _msg = _e instanceof Error ? _e.message : String(_e); console.error("[project-service] ERROR:", _msg); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.put("/:projectId/tasks/:taskId", async (req: Request, res: Response) => {
  try {
    const parsed = updateTaskSchema.safeParse(req.body);
    if (!parsed.success) { errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten()); return; }
    const updates: Record<string, unknown> = { ...parsed.data, updatedAt: new Date() };
    if (parsed.data.status === "done") updates["completedAt"] = new Date();
    const [task] = await db.update(projectTasksTable).set(updates).where(and(eq(projectTasksTable.id, p(req, "taskId")), eq(projectTasksTable.projectId, p(req, "projectId")), eq(projectTasksTable.tenantId, tid(req)))).returning();
    if (!task) { errorResponse(res, 404, "NOT_FOUND", "Task not found"); return; }
    res.json(task);
  } catch (_e) { const _msg = _e instanceof Error ? _e.message : String(_e); console.error("[project-service] ERROR:", _msg); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.patch("/:projectId/tasks/:taskId", async (req: Request, res: Response) => {
  try {
    const parsed = updateTaskSchema.safeParse(req.body);
    if (!parsed.success) { errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten()); return; }
    const updates: Record<string, unknown> = { ...parsed.data, updatedAt: new Date() };
    if (parsed.data.status === "done") updates["completedAt"] = new Date();
    const [task] = await db.update(projectTasksTable).set(updates).where(and(eq(projectTasksTable.id, p(req, "taskId")), eq(projectTasksTable.projectId, p(req, "projectId")), eq(projectTasksTable.tenantId, tid(req)))).returning();
    if (!task) { errorResponse(res, 404, "NOT_FOUND", "Task not found"); return; }
    res.json(task);
  } catch (_e) { const _msg = _e instanceof Error ? _e.message : String(_e); console.error("[project-service] ERROR:", _msg); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.delete("/:projectId/tasks/:taskId", async (req: Request, res: Response) => {
  try {
    const [task] = await db.delete(projectTasksTable).where(and(eq(projectTasksTable.id, p(req, "taskId")), eq(projectTasksTable.projectId, p(req, "projectId")), eq(projectTasksTable.tenantId, tid(req)))).returning();
    if (!task) { errorResponse(res, 404, "NOT_FOUND", "Task not found"); return; }
    res.status(204).send();
  } catch (_e) { const _msg = _e instanceof Error ? _e.message : String(_e); console.error("[project-service] ERROR:", _msg); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* ── Projects ── */
router.get("/", async (req: Request, res: Response) => {
  try {
    const { status, priority, cursor, limit, accountId, memberId } = req.query as Record<string, string>;
    const limitNum = Math.min(200, Math.max(1, parseInt(limit ?? "50", 10) || 50));
    const bc = branchCond(req);
    const conditions = [eq(projectsTable.tenantId, tid(req))];
    if (bc) conditions.push(bc);
    if (cursor) conditions.push(gt(projectsTable.id, cursor));
    if (accountId) conditions.push(eq(projectsTable.accountId, accountId));
    if (memberId) {
      conditions.push(
        inArray(
          projectsTable.id,
          db.select({ id: projectTeamTable.projectId }).from(projectTeamTable).where(eq(projectTeamTable.userId, memberId)),
        ),
      );
    }
    const items = await db
      .select()
      .from(projectsTable)
      .where(and(...conditions))
      .orderBy(asc(projectsTable.id))
      .limit(limitNum);
    const filtered = items.filter(proj => (!status || proj.status === status) && (!priority || proj.priority === priority));
    const nextCursor = items.length === limitNum ? (items.at(-1)?.id ?? null) : null;
    res.json({ items: filtered, nextCursor });
  } catch (_e) { const _msg = _e instanceof Error ? _e.message : String(_e); console.error("[project-service] ERROR:", _msg); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.post("/", async (req: Request, res: Response) => {
  try {
    const managerId = (req.body?.managerId as string) ?? (req.body?.ownerId as string) ?? uid(req);
    const parsed = insertProjectSchema.safeParse({ ...req.body, tenantId: tid(req), managerId });
    if (!parsed.success) { errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten()); return; }
    const branchId = req.headers["x-branch-id"] as string | undefined;
    const healthScore = computeProjectHealthScore({
      status: parsed.data.status ?? "planning",
      targetEndDate: parsed.data.targetEndDate,
    });
    const [project] = await db.insert(projectsTable).values({ ...parsed.data, branchId: branchId ?? null, healthScore: healthScore.toFixed(2), budgetUtil: "0" }).returning();
    void emitAuditEvent(tid(req), uid(req), "CREATE", "project", project!.id, "project-service", "success", { name: project!.name, status: project!.status });
    res.status(201).json(project);
  } catch (_e) { const _msg = _e instanceof Error ? _e.message : String(_e); console.error("[project-service] ERROR:", _msg); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.get("/search", async (req: Request, res: Response) => {
  try {
    const q = String(req.query["q"] ?? "").trim();
    const limit = Math.min(parseInt(String(req.query["limit"] ?? "5"), 10), 20);
    if (!q) { res.json([]); return; }
    const all = await db.query.projectsTable.findMany({ where: and(eq(projectsTable.tenantId, tid(req)), branchCond(req)), limit: 200 });
    const lower = q.toLowerCase();
    const results = all
      .filter(p => p.name.toLowerCase().includes(lower) || (p.description ?? "").toLowerCase().includes(lower))
      .slice(0, limit)
      .map(p => ({ id: p.id, type: "project", title: p.name, subtitle: p.status, status: p.status, url: `/projects/${p.id}` }));
    res.json(results);
  } catch { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.post("/:id/team", async (req: Request, res: Response) => {
  try {
    const parsed = addTeamMemberSchema.safeParse(req.body);
    if (!parsed.success) { errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten()); return; }
    const project = await db.query.projectsTable.findFirst({
      where: and(eq(projectsTable.id, p(req, "id")), eq(projectsTable.tenantId, tid(req)), branchCond(req)),
    });
    if (!project) { errorResponse(res, 404, "NOT_FOUND", "Project not found"); return; }
    const [member] = await db.insert(projectTeamTable).values({ projectId: p(req, "id"), userId: parsed.data.userId, role: parsed.data.role }).returning();
    res.status(201).json(member);
  } catch (_e) { const _msg = _e instanceof Error ? _e.message : String(_e); console.error("[project-service] ERROR:", _msg); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.delete("/:id/team/:memberId", async (req: Request, res: Response) => {
  try {
    const project = await db.query.projectsTable.findFirst({ where: and(eq(projectsTable.id, p(req, "id")), eq(projectsTable.tenantId, tid(req)), branchCond(req)) });
    if (!project) { errorResponse(res, 404, "NOT_FOUND", "Project not found"); return; }
    await db.delete(projectTeamTable).where(eq(projectTeamTable.id, p(req, "memberId")));
    res.status(204).send();
  } catch (_e) { const _msg = _e instanceof Error ? _e.message : String(_e); console.error("[project-service] ERROR:", _msg); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* ── Internal: auto-provision a project from a quote.accepted event ── */
router.post("/internal/auto-provision", async (req: Request, res: Response) => {
  try {
    const {
      tenantId: bodyTenantId,
      opportunityId,
      orderId,
      quotationId,
      projectName,
      managerId,
    } = req.body as {
      tenantId?: string;
      opportunityId?: string;
      orderId?: string;
      quotationId?: string;
      projectName?: string;
      managerId?: string;
    };

    const tenantId = bodyTenantId ?? tid(req);
    if (!tenantId) {
      errorResponse(res, 400, "VALIDATION_ERROR", "tenantId is required");
      return;
    }
    if (!projectName) {
      errorResponse(res, 400, "VALIDATION_ERROR", "projectName is required");
      return;
    }

    // Idempotency: if a project already exists for this orderId, return it
    if (orderId) {
      const existing = await db.query.projectsTable.findFirst({
        where: and(eq(projectsTable.tenantId, tenantId), eq(projectsTable.orderId, orderId)),
      });
      if (existing) {
        res.status(200).json({ projectId: existing.id, alreadyExisted: true });
        return;
      }
    }

    const [project] = await db
      .insert(projectsTable)
      .values({
        tenantId,
        managerId: managerId ?? uid(req) ?? tenantId, // fallback to tenantId if no user header
        branchId: (req.headers["x-branch-id"] as string | undefined) ?? null,
        opportunityId: opportunityId ?? undefined,
        orderId: orderId ?? undefined,
        quotationId: quotationId ?? undefined,
        name: projectName,
        status: "planning",
        healthScore: computeProjectHealthScore({ status: "planning" }).toFixed(2),
        budgetUtil: "0",
      })
      .returning();

    res.status(201).json({ projectId: project!.id });
  } catch (_e) {
    const _msg = _e instanceof Error ? _e.message : String(_e);
    console.error("[project-service] ERROR:", _msg);
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

/* ── Internal: receive labor cost entries from HR_Service ── */
router.post("/internal/cost-entries/labor", async (req: Request, res: Response) => {
  try {
    const { employeeId, payslipId, payrollRunId, grossPay, currency, periodStart, periodEnd, tenantId: bodyTenantId } = req.body as {
      employeeId: string;
      payslipId: string;
      payrollRunId: string;
      grossPay: string | number;
      currency: string;
      periodStart: string;
      periodEnd: string;
      tenantId: string;
    };
    const tenantId = bodyTenantId ?? tid(req);
    if (!employeeId || !payslipId || !tenantId) {
      errorResponse(res, 400, "VALIDATION_ERROR", "employeeId, payslipId, and tenantId are required");
      return;
    }

    // Find all projects this employee is a team member of
    const teamMemberships = await db.query.projectTeamTable.findMany({
      where: eq(projectTeamTable.userId, employeeId),
    });

    if (teamMemberships.length === 0) {
      res.json({ created: 0, message: "Employee not assigned to any projects" });
      return;
    }

    // Distribute labor cost equally across all assigned projects
    const share = parseFloat(String(grossPay)) / teamMemberships.length;
    const entries = teamMemberships.map(m => ({
      projectId: m.projectId,
      tenantId,
      entryType: "labor" as const,
      description: `Labor cost from payroll run ${payrollRunId} (period: ${periodStart?.slice(0, 10)} – ${periodEnd?.slice(0, 10)})`,
      amount: share.toFixed(2),
      currency: currency ?? "USD",
      referenceType: "payslip",
      referenceId: payslipId,
      employeeId,
      incurredAt: new Date(),
    }));

    const created = entries.length > 0
      ? await db.insert(projectCostEntriesTable).values(entries).returning()
      : [];

    res.json({ created: created.length });
  } catch (_e) { const _msg = _e instanceof Error ? _e.message : String(_e); console.error("[project-service] ERROR:", _msg); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});
/* ── Cost Entries ── */
router.get("/:id/cost-entries", async (req: Request, res: Response) => {
  try {
    if (!(await projectInScope(req))) { errorResponse(res, 404, "NOT_FOUND", "Project not found in branch"); return; }
    const entries = await db.query.projectCostEntriesTable.findMany({
      where: and(eq(projectCostEntriesTable.projectId, p(req, "id")), eq(projectCostEntriesTable.tenantId, tid(req))),
      orderBy: [desc(projectCostEntriesTable.incurredAt)],
    });
    res.json(entries);
  } catch (_e) { const _msg = _e instanceof Error ? _e.message : String(_e); console.error("[project-service] ERROR:", _msg); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.post("/:id/cost-entries", async (req: Request, res: Response) => {
  try {
    if (!(await projectInScope(req))) { errorResponse(res, 404, "NOT_FOUND", "Project not found in branch"); return; }
    const parsed = insertCostEntrySchema.safeParse({ ...req.body, projectId: p(req, "id"), tenantId: tid(req) });
    if (!parsed.success) { errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten()); return; }
    const [entry] = await db.insert(projectCostEntriesTable).values(parsed.data).returning();
    // Recompute real spend + budget utilization on the canonical budget row.
    const budget = await db.query.projectBudgetsTable.findFirst({
      where: and(eq(projectBudgetsTable.projectId, p(req, "id")), eq(projectBudgetsTable.tenantId, tid(req))),
    });
    const allEntries = await db.query.projectCostEntriesTable.findMany({
      where: and(eq(projectCostEntriesTable.projectId, p(req, "id")), eq(projectCostEntriesTable.tenantId, tid(req))),
    });
    const totalActual = sumCostAmounts(allEntries);
    const util = computeBudgetUtilization(budget, totalActual);
    if (budget) {
      await db.update(projectBudgetsTable)
        .set({ spentAmount: totalActual.toFixed(2), updatedAt: new Date() })
        .where(eq(projectBudgetsTable.id, budget.id));
      if (totalActual > parseFloat(budget.totalBudget)) {
        void emitAuditEvent(tid(req), uid(req), "BUDGET_EXCEEDED", "project", p(req, "id"), "project-service", "success", { totalActual, totalBudget: parseFloat(budget.totalBudget) });
      }
    }
    await db.update(projectsTable)
      .set({ budgetUtil: util.toFixed(2), updatedAt: new Date() })
      .where(eq(projectsTable.id, p(req, "id")));
    res.status(201).json(entry);
  } catch (_e) { const _msg = _e instanceof Error ? _e.message : String(_e); console.error("[project-service] ERROR:", _msg); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.delete("/:id/cost-entries/:entryId", async (req: Request, res: Response) => {
  try {
    if (!(await projectInScope(req))) { errorResponse(res, 404, "NOT_FOUND", "Project not found in branch"); return; }
    const [deleted] = await db.delete(projectCostEntriesTable).where(
      and(eq(projectCostEntriesTable.id, p(req, "entryId")), eq(projectCostEntriesTable.tenantId, tid(req))),
    ).returning();
    if (!deleted) { errorResponse(res, 404, "NOT_FOUND", "Cost entry not found"); return; }
    // Recompute real spend + budget utilization on the canonical budget row.
    const budget = await db.query.projectBudgetsTable.findFirst({
      where: and(eq(projectBudgetsTable.projectId, p(req, "id")), eq(projectBudgetsTable.tenantId, tid(req))),
    });
    const allEntries = await db.query.projectCostEntriesTable.findMany({
      where: and(eq(projectCostEntriesTable.projectId, p(req, "id")), eq(projectCostEntriesTable.tenantId, tid(req))),
    });
    const totalActual = sumCostAmounts(allEntries);
    const util = computeBudgetUtilization(budget, totalActual);
    if (budget) {
      await db.update(projectBudgetsTable)
        .set({ spentAmount: totalActual.toFixed(2), updatedAt: new Date() })
        .where(eq(projectBudgetsTable.id, budget.id));
    }
    await db.update(projectsTable)
      .set({ budgetUtil: util.toFixed(2), updatedAt: new Date() })
      .where(eq(projectsTable.id, p(req, "id")));
    res.status(204).send();
  } catch (_e) { const _msg = _e instanceof Error ? _e.message : String(_e); console.error("[project-service] ERROR:", _msg); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* ── Profitability ── */
router.get("/:id/profitability", async (req: Request, res: Response) => {
  try {
    const project = await db.query.projectsTable.findFirst({
      where: and(eq(projectsTable.id, p(req, "id")), eq(projectsTable.tenantId, tid(req)), branchCond(req)),
    });
    if (!project) { errorResponse(res, 404, "NOT_FOUND", "Project not found"); return; }

    const budget = await db.query.projectBudgetsTable.findFirst({
      where: and(eq(projectBudgetsTable.projectId, p(req, "id")), eq(projectBudgetsTable.tenantId, tid(req))),
    });

    const costEntries = await db.query.projectCostEntriesTable.findMany({
      where: and(eq(projectCostEntriesTable.projectId, p(req, "id")), eq(projectCostEntriesTable.tenantId, tid(req))),
    });

    // Aggregate actual costs by type
    const actualByType: Record<string, number> = { labor: 0, material: 0, expense: 0, other: 0 };
    for (const entry of costEntries) {
      actualByType[entry.entryType] = (actualByType[entry.entryType] ?? 0) + parseFloat(entry.amount);
    }
    const totalActualCost = Object.values(actualByType).reduce((s, v) => s + v, 0);

    const totalBudget = budget ? parseFloat(budget.totalBudget) : 0;
    const budgetVariance = totalBudget - totalActualCost;
    const budgetUtilizationPct = totalBudget > 0 ? Math.round((totalActualCost / totalBudget) * 100) : null;

    res.json({
      projectId: project.id,
      projectName: project.name,
      currency: budget?.currency ?? "USD",
      budget: budget ? {
        total: parseFloat(budget.totalBudget),
        labor: parseFloat(budget.laborBudget),
        material: parseFloat(budget.materialBudget),
        expense: parseFloat(budget.expenseBudget),
      } : null,
      actualCosts: {
        total: totalActualCost,
        byType: actualByType,
      },
      variance: budgetVariance,
      budgetUtilizationPct,
      costEntries,
    });
  } catch (_e) { const _msg = _e instanceof Error ? _e.message : String(_e); console.error("[project-service] ERROR:", _msg); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* ── Resource Assignments ── */
router.get("/resources/assignments", async (req: Request, res: Response) => {
  try {
    const { week } = req.query as Record<string, string>;
    // Parse week start (ISO date string) and compute week end
    const weekStart = week ? new Date(week) : (() => {
      const d = new Date(); d.setHours(0,0,0,0);
      d.setDate(d.getDate() - d.getDay()); return d;
    })();
    const weekEnd = new Date(weekStart);
    weekEnd.setDate(weekEnd.getDate() + 7);

    const tasks = await db.query.projectTasksTable.findMany({
      where: and(
        eq(projectTasksTable.tenantId, tid(req)),
        gte(projectTasksTable.dueDate, weekStart),
        lte(projectTasksTable.dueDate, weekEnd),
      ),
    });

    // Group by assigneeId
    const byAssignee: Record<string, typeof tasks> = {};
    for (const t of tasks) {
      if (!t.assigneeId) continue;
      if (!byAssignee[t.assigneeId]) byAssignee[t.assigneeId] = [];
      byAssignee[t.assigneeId].push(t);
    }

    res.json({ weekStart, weekEnd, assignments: byAssignee });
  } catch (_e) { const _msg = _e instanceof Error ? _e.message : String(_e); console.error("[project-service] ERROR:", _msg); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* ── Time Logs (canonical table: project_time_entries) ── */
router.get("/tasks/:taskId/time-logs", async (req: Request, res: Response) => {
  try {
    const task = await db.query.projectTasksTable.findFirst({ where: and(eq(projectTasksTable.id, p(req, "taskId")), eq(projectTasksTable.tenantId, tid(req))) });
    if (!task) { errorResponse(res, 404, "NOT_FOUND", "Task not found"); return; }
    const logs = await db.query.projectTimeEntriesTable.findMany({
      where: and(eq(projectTimeEntriesTable.taskId, p(req, "taskId")), eq(projectTimeEntriesTable.tenantId, tid(req))),
      orderBy: [desc(projectTimeEntriesTable.loggedAt)],
    });
    res.json(logs.map(e => ({
      id: e.id,
      taskId: e.taskId,
      projectId: e.projectId,
      tenantId: e.tenantId,
      userId: e.userId,
      hours: Number(e.hours ?? 0),
      billable: e.billable,
      billableRate: e.billableRate ? Number(e.billableRate) : null,
      description: e.description,
      loggedAt: e.loggedAt ?? e.loggedDate,
      createdAt: e.createdAt,
    })));
  } catch (_e) { const _msg = _e instanceof Error ? _e.message : String(_e); console.error("[project-service] ERROR:", _msg); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.post("/tasks/:taskId/time-logs", async (req: Request, res: Response) => {
  try {
    const { hours, description, loggedAt } = req.body as { hours: number; description?: string; loggedAt?: string };
    if (!hours || hours <= 0) { errorResponse(res, 400, "VALIDATION_ERROR", "hours must be a positive number"); return; }

    const task = await db.query.projectTasksTable.findFirst({ where: and(eq(projectTasksTable.id, p(req, "taskId")), eq(projectTasksTable.tenantId, tid(req))) });
    if (!task) { errorResponse(res, 404, "NOT_FOUND", "Task not found"); return; }

    const loggedAtDate = loggedAt ? new Date(loggedAt) : new Date();
    const [log] = await db.insert(projectTimeEntriesTable).values({
      taskId: p(req, "taskId"),
      projectId: task.projectId,
      tenantId: tid(req),
      userId: uid(req),
      hours: String(hours),
      billable: true,
      description,
      loggedDate: loggedAtDate.toISOString().slice(0, 10),
      loggedAt: loggedAtDate,
    }).returning();

    // Accumulate logged_hours on the task
    await db.update(projectTasksTable)
      .set({ loggedHours: (task.loggedHours ?? 0) + hours, updatedAt: new Date() })
      .where(eq(projectTasksTable.id, p(req, "taskId")));

    res.status(201).json({ ...log, hours: Number(log.hours ?? 0) });
  } catch (_e) { const _msg = _e instanceof Error ? _e.message : String(_e); console.error("[project-service] ERROR:", _msg); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* ── Health Distribution (widget) ── */
router.get("/health-distribution", async (req: Request, res: Response) => {
  try {
    const conditions = [eq(projectsTable.tenantId, tid(req))];
    const bc = branchCond(req);
    if (bc) conditions.push(bc);
    const all = await db.query.projectsTable.findMany({ where: and(...conditions), limit: 5000 });
    const dist: Record<string, number> = { on_track: 0, at_risk: 0, delayed: 0, completed: 0 };
    const now = new Date();
    for (const p of all) {
      if (p.status === "completed" || p.status === "cancelled") { dist["completed"]++; continue; }
      if (!p.targetEndDate) { dist["on_track"]++; continue; }
      const daysLeft = Math.ceil((new Date(p.targetEndDate).getTime() - now.getTime()) / 86_400_000);
      if (daysLeft < 0) dist["delayed"]++;
      else if (daysLeft <= 7) dist["at_risk"]++;
      else dist["on_track"]++;
    }
    res.json(Object.entries(dist).map(([label, count]) => ({ label, count })));
  } catch (_e) { const _msg = _e instanceof Error ? _e.message : String(_e); console.error("[project-service] ERROR:", _msg); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* ── Templates ── */
router.get("/templates", async (req: Request, res: Response) => {
  try {
    const templates = await db.query.projectTemplatesTable.findMany({
      where: eq(projectTemplatesTable.tenantId, tid(req)),
      orderBy: [desc(projectTemplatesTable.createdAt)],
    });
    res.json(templates);
  } catch (_e) { console.error("[project-service] GET /templates error:", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.post("/templates", async (req: Request, res: Response) => {
  try {
    const { name, description, templateData } = req.body as { name: string; description?: string; templateData: unknown };
    if (!name || !templateData) { errorResponse(res, 400, "VALIDATION_ERROR", "name and templateData are required"); return; }
    const [template] = await db.insert(projectTemplatesTable).values({
      tenantId: tid(req),
      name,
      description,
      templateData: typeof templateData === "string" ? templateData : JSON.stringify(templateData),
      createdById: uid(req),
    }).returning();
    res.status(201).json(template);
  } catch (_e) { const _msg = _e instanceof Error ? _e.message : String(_e); console.error("[project-service] ERROR:", _msg); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.post("/from-template", async (req: Request, res: Response) => {
  try {
    const { templateId, name, managerId, startDate } = req.body as { templateId: string; name: string; managerId?: string; startDate?: string };
    if (!templateId || !name) { errorResponse(res, 400, "VALIDATION_ERROR", "templateId and name are required"); return; }

    const template = await db.query.projectTemplatesTable.findFirst({
      where: and(eq(projectTemplatesTable.id, templateId), eq(projectTemplatesTable.tenantId, tid(req))),
    });
    if (!template) { errorResponse(res, 404, "NOT_FOUND", "Template not found"); return; }

    const templateData = JSON.parse(template.templateData) as { description?: string; tasks?: Array<Record<string, unknown>> };

    const branchId = req.headers["x-branch-id"] as string | undefined;

    const client = await pool.connect();
    let project: typeof projectsTable.$inferSelect | undefined;
    try {
      await client.query("BEGIN");
      const txDb = drizzle(client, { schema });
      const [insertedProject] = await txDb.insert(projectsTable).values({
        tenantId: tid(req),
        managerId: managerId ?? uid(req),
        name,
        description: templateData.description,
        branchId: branchId ?? null,
        healthScore: computeProjectHealthScore({ status: "planning" }).toFixed(2),
        budgetUtil: "0",
        startDate: startDate ? new Date(startDate) : undefined,
      }).returning();

      // Create tasks from template
      if (Array.isArray(templateData.tasks) && templateData.tasks.length > 0) {
        const taskRows = templateData.tasks.map((t: Record<string, unknown>) => ({
          projectId: insertedProject.id,
          tenantId: tid(req),
          createdById: uid(req),
          title: String(t.title ?? "Task"),
          description: t.description ? String(t.description) : undefined,
          priority: (t.priority as "low" | "medium" | "high" | "critical") ?? "medium",
          estimatedHours: t.estimatedHours ? Number(t.estimatedHours) : undefined,
        }));
        await txDb.insert(projectTasksTable).values(taskRows);
      }

      await client.query("COMMIT");
      project = insertedProject;
    } catch (err) {
      try { await client.query("ROLLBACK"); } catch { /* original error wins */ }
      throw err;
    } finally {
      client.release();
    }

    res.status(201).json(project);
  } catch (_e) { const _msg = _e instanceof Error ? _e.message : String(_e); console.error("[project-service] ERROR:", _msg); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

// ── Widget stat endpoints (must be before /:id) ──

router.get("/stats", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    const conditions = [eq(projectsTable.tenantId, tenantId)];
    const bc = branchCond(req);
    if (bc) conditions.push(bc);
    const all = await db.query.projectsTable.findMany({ where: and(...conditions), limit: 5000 });
    const active  = all.filter(p => p.status === "active").length;
    const onTrack = all.filter(p => p.status === "active" && (!p.targetEndDate || p.targetEndDate >= new Date())).length;
    const overdue = all.filter(p => p.status === "active" && p.targetEndDate && p.targetEndDate < new Date()).length;
    res.json({ active, total: all.length, onTrack, overdue });
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.get("/stats/by-status", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    const conditions = [eq(projectsTable.tenantId, tenantId)];
    const bc = branchCond(req);
    if (bc) conditions.push(bc);
    const all = await db.query.projectsTable.findMany({ where: and(...conditions), limit: 5000 });
    const map = new Map<string, number>();
    for (const p of all) { const s = p.status ?? "planning"; map.set(s, (map.get(s) ?? 0) + 1); }
    res.json([...map.entries()].map(([status, count]) => ({ status, count })));
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.get("/stats/budget-utilization", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    const projectConditions = [eq(projectsTable.tenantId, tenantId)];
    const bc = branchCond(req);
    if (bc) projectConditions.push(bc);
    const projects = await db.query.projectsTable.findMany({ where: and(...projectConditions), limit: 5000 });
    const projectIds = projects.map(p => p.id);
    const budgets  = projectIds.length > 0 ? await db.query.projectBudgetsTable.findMany({ where: and(eq(projectBudgetsTable.tenantId, tenantId), inArray(projectBudgetsTable.projectId, projectIds)) }) : [];
    const costs    = projectIds.length > 0 ? await db.query.projectCostEntriesTable.findMany({ where: and(eq(projectCostEntriesTable.tenantId, tenantId), inArray(projectCostEntriesTable.projectId, projectIds)) }) : [];
    const result = projects.slice(0, 10).map(p => {
      const budget = budgets.find(b => b.projectId === p.id);
      const spent  = costs.filter(c => c.projectId === p.id).reduce((s, c) => s + Number(c.amount ?? 0), 0);
      return { name: p.name, budget: Number(budget?.totalBudget ?? 0), spent: parseFloat(spent.toFixed(2)) };
    });
    res.json(result);
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.get("/stats/resource-utilization", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    const conditions = [eq(projectTasksTable.tenantId, tenantId)];
    const tbc = taskBranchCond(req);
    if (tbc) conditions.push(tbc);
    const all = await db.query.projectTasksTable.findMany({ where: and(...conditions), limit: 5000 });
    const assignees = [...new Set(all.map(t => t.assigneeId).filter(Boolean))];
    const utilization = computeResourceUtilization(all, assignees as string[]);
    res.json({ utilization, pct: utilization, assignees: assignees.length });
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.get("/stats/task-trend", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    const conditions = [eq(projectTasksTable.tenantId, tenantId)];
    const tbc = taskBranchCond(req);
    if (tbc) conditions.push(tbc);
    const all = await db.query.projectTasksTable.findMany({ where: and(...conditions), limit: 5000 });
    const now = new Date();
    const trend: Array<{ week: string; completed: number; created: number }> = [];
    for (let i = 11; i >= 0; i--) {
      const wk = new Date(now); wk.setDate(wk.getDate() - i * 7);
      const weekLabel = wk.toLocaleDateString("en-US", { month: "short", day: "numeric" });
      const weekEnd = new Date(wk); weekEnd.setDate(weekEnd.getDate() + 7);
      const completed = all.filter(t => t.completedAt && new Date(t.completedAt) >= wk && new Date(t.completedAt) < weekEnd).length;
      const created = all.filter(t => t.createdAt && new Date(t.createdAt) >= wk && new Date(t.createdAt) < weekEnd).length;
      trend.push({ week: weekLabel, completed, created });
    }
    res.json({ points: trend });
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.get("/stats/milestone-summary", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    const conditions = [eq(milestonesTable.tenantId, tenantId)];
    const mbc = milestoneStatsBranchCond(req);
    if (mbc) conditions.push(mbc);
    const all = await db.query.milestonesTable.findMany({ where: and(...conditions), limit: 5000 });
    const stages: Record<string, number> = { planned: 0, "in-progress": 0, review: 0, completed: 0 };
    for (const m of all) {
      if (m.completedAt) stages["completed"]++;
      else if (m.dueDate && new Date(m.dueDate) < new Date()) stages["review"]++;
      else if (m.dueDate && new Date(m.dueDate) >= new Date()) stages["in-progress"]++;
      else stages["planned"]++;
    }
    res.json({ stages: Object.entries(stages).map(([stage, count]) => ({ stage, count })) });
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.get("/stats/hours-by-member", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    const conditions = [eq(projectTimeEntriesTable.tenantId, tenantId)];
    const tlc = timeEntryBranchCond(req);
    if (tlc) conditions.push(tlc);
    const all = await db.query.projectTimeEntriesTable.findMany({ where: and(...conditions), limit: 5000 });
    const hours = new Map<string, number>();
    for (const t of all) {
      const name = t.userId ?? "Unknown";
      hours.set(name, (hours.get(name) ?? 0) + Number(t.hours ?? 0));
    }
    res.json({ members: [...hours.entries()].slice(0, 10).map(([name, hrs]) => ({ name, hours: parseFloat(hrs.toFixed(1)) })) });
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.get("/stats/on-time-delivery", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    const conditions = [eq(projectsTable.tenantId, tenantId)];
    const bc = branchCond(req);
    if (bc) conditions.push(bc);
    const all = await db.query.projectsTable.findMany({ where: and(...conditions), limit: 5000 });
    const rate = computeOnTimeDelivery(all);
    res.json({ rate, pct: rate });
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.get("/events", async (req: Request, res: Response) => {
  try {
    const limit = Math.min(parseInt(String(req.query["limit"] ?? "10"), 10), 50);
    const projects = await db.query.projectsTable.findMany({
      where: eq(projectsTable.tenantId, tid(req)),
      orderBy: [desc(projectsTable.updatedAt)],
      limit,
    });
    res.json(projects.map(p => ({
      id: p.id,
      projectName: p.name,
      type: p.status,
      description: `Project ${p.status}`,
      createdAt: p.updatedAt ?? p.createdAt,
    })));
  } catch (_e) { const _msg = _e instanceof Error ? _e.message : String(_e); console.error("[project-service] ERROR:", _msg); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* ── Dashboard stat endpoints (DON'T MOVE — must be before /:id) ── */
router.get("/stats/status", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    const conditions = [eq(projectsTable.tenantId, tenantId)];
    const bc = branchCond(req);
    if (bc) conditions.push(bc);
    const all = await db.select().from(projectsTable).where(and(...conditions)).limit(5000);
    const byStatus: Record<string, number> = {};
    for (const p of all) { byStatus[p.status] = (byStatus[p.status] ?? 0) + 1; }
    res.json({ byStatus, bars: Object.entries(byStatus).map(([label, value]) => ({ label, value })) });
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.get("/stats/completion", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    const conditions = [eq(projectTasksTable.tenantId, tenantId)];
    const tbc = taskBranchCond(req);
    if (tbc) conditions.push(tbc);
    const tasks = await db.select().from(projectTasksTable).where(and(...conditions)).limit(5000);
    const done = tasks.filter(t => t.status === "done").length;
    const rate = computeProjectProgress(tasks);
    res.json({ rate, done, total: tasks.length, label: "Completion Rate", value: `${rate}%` });
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.get("/stats/team-utilization", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    const conditions = [eq(projectTasksTable.tenantId, tenantId)];
    const tbc = taskBranchCond(req);
    if (tbc) conditions.push(tbc);
    const tasks = await db.select().from(projectTasksTable).where(and(...conditions)).limit(5000);
    const active = tasks.filter(t => t.status === "in_progress").length;
    const rate = tasks.length > 0 ? parseFloat(((active / tasks.length) * 100).toFixed(1)) : 0;
    res.json({ rate, activeTasks: active, totalTasks: tasks.length, label: "Team Utilization", value: `${rate}%` });
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.get("/stats/hours-trend", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    const conditions = [eq(projectTasksTable.tenantId, tenantId)];
    const tbc = taskBranchCond(req);
    if (tbc) conditions.push(tbc);
    const tasks = await db.select().from(projectTasksTable).where(and(...conditions)).limit(5000);
    const byMonth: Record<string, number> = {};
    for (const t of tasks) {
      const m = new Date(t.createdAt).toISOString().slice(0, 7);
      byMonth[m] = (byMonth[m] ?? 0) + Number(t.estimatedHours ?? 0);
    }
    const points = Object.entries(byMonth).sort(([a], [b]) => a.localeCompare(b)).map(([month, hours]) => ({ month, hours, value: hours }));
    res.json({ points });
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.get("/at-risk", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    const limit = Math.min(parseInt(String(req.query["limit"] ?? "8"), 10), 50);
    const now = new Date();
    const conditions = [eq(projectsTable.tenantId, tenantId)];
    const bc = branchCond(req);
    if (bc) conditions.push(bc);
    const all = await db.select().from(projectsTable).where(and(...conditions)).limit(5000);
    const atRisk = all.filter(p =>
      p.status !== "completed" && p.status !== "cancelled" &&
      p.targetEndDate && new Date(p.targetEndDate) < new Date(now.getTime() + 14 * 86400000)
    ).slice(0, limit);
    res.json(atRisk);
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.get("/resources/allocation", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    const limit = Math.min(parseInt(String(req.query["limit"] ?? "8"), 10), 50);
    const conditions = [eq(projectTasksTable.tenantId, tenantId)];
    const tbc = taskBranchCond(req);
    if (tbc) conditions.push(tbc);
    const tasks = await db.select().from(projectTasksTable).where(and(...conditions)).limit(5000);
    const byAssignee: Record<string, { assigneeId: string; taskCount: number; hours: number }> = {};
    for (const t of tasks.filter(t => t.assigneeId)) {
      const id = t.assigneeId!;
      if (!byAssignee[id]) byAssignee[id] = { assigneeId: id, taskCount: 0, hours: 0 };
      byAssignee[id]!.taskCount++;
      byAssignee[id]!.hours += Number(t.estimatedHours ?? 0);
    }
    const allocation = Object.values(byAssignee).sort((a, b) => b.hours - a.hours).slice(0, limit);
    res.json(allocation);
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* ── Project Export (must be before /:id) ── */
router.get("/export", requirePermission("projects", "read"), async (req: Request, res: Response) => {
  try {
    const branchId = req.headers["x-branch-id"];
    const branchIdStr = !branchId || Array.isArray(branchId) ? null : branchId;
    const conditions = [eq(projectsTable.tenantId, tid(req))];
    const bc = branchIdStr ? or(eq(projectsTable.branchId, branchIdStr), isNull(projectsTable.branchId)) : undefined;
    if (bc) conditions.push(bc);

    const projects = await db.query.projectsTable.findMany({
      where: and(...conditions),
      orderBy: [desc(projectsTable.createdAt)],
    });

    const columns = [
      "id", "name", "status", "priority", "ownerId",
      "startDate", "endDate", "createdAt", "updatedAt", "branchId",
    ];

    const escape = (val: unknown): string => {
      if (val === null || val === undefined) return "";
      const str = String(val);
      if (str.includes(",") || str.includes('"') || str.includes("\n")) {
        return `"${str.replace(/"/g, '""')}"`;
      }
      return str;
    };

    const rows = projects.map(proj => [
      proj.id, proj.name, proj.status, proj.priority, proj.managerId,
      proj.startDate ? new Date(proj.startDate).toISOString() : "",
      proj.targetEndDate ? new Date(proj.targetEndDate).toISOString() : "",
      proj.createdAt ? new Date(proj.createdAt).toISOString() : "",
      proj.updatedAt ? new Date(proj.updatedAt).toISOString() : "",
      proj.branchId ?? "",
    ].map(escape).join(","));

    const csv = [columns.join(","), ...rows].join("\n");

    void emitAuditEvent(tid(req), uid(req), "EXPORT", "project", null, "project-service", "success", { count: projects.length, format: "csv" });

    res.setHeader("Content-Type", "text/csv");
    res.setHeader("Content-Disposition", `attachment; filename="projects-export-${Date.now()}.csv"`);
    res.send(csv);
  } catch (_e) { const _msg = _e instanceof Error ? _e.message : String(_e); console.error("[project-service] ERROR:", _msg); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* ── Project/Ticket by ID (must be LAST to avoid catching named routes) ── */
router.get("/:id", async (req: Request, res: Response) => {
  try {
    const project = await db.query.projectsTable.findFirst({ where: and(eq(projectsTable.id, p(req, "id")), eq(projectsTable.tenantId, tid(req)), branchCond(req)) });
    if (!project) { errorResponse(res, 404, "NOT_FOUND", "Project not found"); return; }
    const resource = await checkResourceAccess({ tenantId: tid(req), branchId: project.branchId, resourceType: "project", resourceId: project.id, headers: req.headers, accessLevel: "read" });
    if (!resource) { errorResponse(res, 403, "FORBIDDEN", "Forbidden"); return; }
    res.json(project);
  } catch (_e) { const _msg = _e instanceof Error ? _e.message : String(_e); console.error("[project-service] ERROR:", _msg); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

async function updateProject(req: Request, res: Response) {
  try {
    const parsed = updateProjectSchema.safeParse(req.body);
    if (!parsed.success) { errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten()); return; }
    const updates: Record<string, unknown> = { ...parsed.data, updatedAt: new Date() };
    if (parsed.data.status === "completed") updates["actualEndDate"] = new Date();

    // Fetch current project to detect status change and check optimistic lock
    const existing = await db.query.projectsTable.findFirst({ where: and(eq(projectsTable.id, p(req, "id")), eq(projectsTable.tenantId, tid(req)), branchCond(req)) });
    if (!existing) { errorResponse(res, 404, "NOT_FOUND", "Project not found"); return; }
    const resource = await checkResourceAccess({ tenantId: tid(req), branchId: existing.branchId, resourceType: "project", resourceId: existing.id, headers: req.headers, accessLevel: "write" });
    if (!resource) { errorResponse(res, 403, "FORBIDDEN", "Forbidden"); return; }

    // Optimistic lock check
    const submittedUpdatedAt = (req.body as Record<string, unknown>)["updatedAt"] as string | undefined;
    if (submittedUpdatedAt) {
      const lockResult = checkOptimisticLock(existing as unknown as Record<string, unknown>, submittedUpdatedAt);
      if (lockResult.isConflict) {
        res.status(409).json(buildConflictResponse(lockResult, parsed.data as Record<string, unknown>));
        return;
      }
    }

    // Recompute the real health score whenever status or target end date moves.
    updates["healthScore"] = computeProjectHealthScore({
      status: parsed.data.status ?? existing.status,
      targetEndDate: parsed.data.targetEndDate ?? existing.targetEndDate,
    }).toFixed(2);

    const [updated] = await db.update(projectsTable).set(updates).where(and(eq(projectsTable.id, p(req, "id")), eq(projectsTable.tenantId, tid(req)), branchCond(req))).returning();
    if (!updated) { errorResponse(res, 404, "NOT_FOUND", "Project not found"); return; }

    // Emit Kafka event when status changes
    if (parsed.data.status && parsed.data.status !== existing.status) {
      void publishProjectStatusChanged({
        projectId: updated.id,
        tenantId: updated.tenantId,
        previousStatus: existing.status,
        newStatus: updated.status,
        managerId: updated.managerId ?? undefined,
      });
      void emitAuditEvent(tid(req), uid(req), "STATUS_CHANGE", "project", updated.id, "project-service", "success", { fromStatus: existing.status, toStatus: updated.status });
    }

    res.json(updated);
  } catch (_e) { const _msg = _e instanceof Error ? _e.message : String(_e); console.error("[project-service] ERROR:", _msg); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
}
router.put("/:id", updateProject);
router.patch("/:id", updateProject);

router.delete("/:id", async (req: Request, res: Response) => {
  try {
    const existing = await db.query.projectsTable.findFirst({ where: and(eq(projectsTable.id, p(req, "id")), eq(projectsTable.tenantId, tid(req)), branchCond(req)) });
    if (!existing) { errorResponse(res, 404, "NOT_FOUND", "Project not found"); return; }
    const resource = await checkResourceAccess({ tenantId: tid(req), branchId: existing.branchId, resourceType: "project", resourceId: existing.id, headers: req.headers, accessLevel: "write" });
    if (!resource) { errorResponse(res, 403, "FORBIDDEN", "Forbidden"); return; }
    // Snapshot into recycle bin before hard delete so records can be restored.
    try {
      await recycleBin.softDelete({
        entityType: "project",
        entityId: existing.id,
        originalTable: "projects",
        originalData: existing as unknown as Record<string, unknown>,
        tenantId: tid(req),
        userId: uid(req) ?? "system",
      });
    } catch (_snapErr) { console.warn("[project-service] Failed to snapshot project for recycle bin:", _snapErr); }
    await db.delete(projectsTable).where(and(eq(projectsTable.id, p(req, "id")), eq(projectsTable.tenantId, tid(req)), branchCond(req)));
    res.status(204).send();
  } catch (_e) { const _msg = _e instanceof Error ? _e.message : String(_e); console.error("[project-service] ERROR:", _msg); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* ── Milestones ── */
router.get("/:id/milestones", async (req: Request, res: Response) => {
  try {
    const conditions = [eq(milestonesTable.projectId, p(req, "id")), eq(milestonesTable.tenantId, tid(req))];
    const mbc = milestoneBranchCond(req, p(req, "id"));
    if (mbc) conditions.push(mbc);
    const milestones = await db.query.milestonesTable.findMany({ where: and(...conditions) });
    res.json(milestones);
  } catch (_e) { const _msg = _e instanceof Error ? _e.message : String(_e); console.error("[project-service] ERROR:", _msg); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.post("/:id/milestones", async (req: Request, res: Response) => {
  try {
    const parsed = insertMilestoneSchema.safeParse({ ...req.body, projectId: p(req, "id"), tenantId: tid(req) });
    if (!parsed.success) { errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten()); return; }
    const project = await db.query.projectsTable.findFirst({
      where: and(eq(projectsTable.id, p(req, "id")), eq(projectsTable.tenantId, tid(req)), branchCond(req)),
    });
    if (!project) { errorResponse(res, 404, "NOT_FOUND", "Project not found"); return; }
    const [milestone] = await db.insert(milestonesTable).values(parsed.data).returning();
    res.status(201).json(milestone);
  } catch (_e) { const _msg = _e instanceof Error ? _e.message : String(_e); console.error("[project-service] ERROR:", _msg); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.patch("/:id/milestones/:milestoneId", async (req: Request, res: Response) => {
  try {
    const parsed = updateMilestoneSchema.safeParse(req.body);
    if (!parsed.success) { errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten()); return; }
    const updates: Record<string, unknown> = {};
    if (parsed.data.title !== undefined) updates["name"] = parsed.data.title;
    if (parsed.data.dueDate !== undefined) updates["dueDate"] = parsed.data.dueDate;
    if (parsed.data.completedAt !== undefined) updates["completedAt"] = parsed.data.completedAt;
    const mbc = milestoneBranchCond(req, p(req, "id"));
    const [updated] = await db.update(milestonesTable).set(updates).where(and(eq(milestonesTable.id, p(req, "milestoneId")), eq(milestonesTable.projectId, p(req, "id")), eq(milestonesTable.tenantId, tid(req)), ...(mbc ? [mbc] : []))).returning();
    if (!updated) { errorResponse(res, 404, "NOT_FOUND", "Milestone not found"); return; }
    res.json(updated);
  } catch (_e) { const _msg = _e instanceof Error ? _e.message : String(_e); console.error("[project-service] ERROR:", _msg); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.put("/:id/milestones/:milestoneId/complete", async (req: Request, res: Response) => {
  try {
    const mbc = milestoneBranchCond(req, p(req, "id"));
    const [updated] = await db.update(milestonesTable).set({ completedAt: new Date() }).where(and(eq(milestonesTable.id, p(req, "milestoneId")), eq(milestonesTable.projectId, p(req, "id")), eq(milestonesTable.tenantId, tid(req)), ...(mbc ? [mbc] : []))).returning();
    if (!updated) { errorResponse(res, 404, "NOT_FOUND", "Milestone not found"); return; }
    res.json(updated);
  } catch (_e) { const _msg = _e instanceof Error ? _e.message : String(_e); console.error("[project-service] ERROR:", _msg); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.delete("/:id/milestones/:milestoneId", async (req: Request, res: Response) => {
  try {
    const mbc = milestoneBranchCond(req, p(req, "id"));
    await db.delete(milestonesTable).where(and(eq(milestonesTable.id, p(req, "milestoneId")), eq(milestonesTable.projectId, p(req, "id")), eq(milestonesTable.tenantId, tid(req)), ...(mbc ? [mbc] : [])));
    res.status(204).send();
  } catch (_e) { const _msg = _e instanceof Error ? _e.message : String(_e); console.error("[project-service] ERROR:", _msg); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* ── Tasks ── */
router.get("/:id/tasks", async (req: Request, res: Response) => {
  try {
    const { status, assigneeId } = req.query as Record<string, string>;
    const project = await db.query.projectsTable.findFirst({ where: and(eq(projectsTable.id, p(req, "id")), eq(projectsTable.tenantId, tid(req)), branchCond(req)) });
    if (!project) { errorResponse(res, 404, "NOT_FOUND", "Project not found"); return; }
    const all = await db.query.projectTasksTable.findMany({ where: and(eq(projectTasksTable.projectId, p(req, "id")), eq(projectTasksTable.tenantId, tid(req))) });
    res.json(all.filter(t => (!status || t.status === status) && (!assigneeId || t.assigneeId === assigneeId)));
  } catch (_e) { const _msg = _e instanceof Error ? _e.message : String(_e); console.error("[project-service] ERROR:", _msg); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.post("/:id/tasks", async (req: Request, res: Response) => {
  try {
    const parsed = insertTaskSchema.safeParse({ ...req.body, projectId: p(req, "id"), tenantId: tid(req), createdById: uid(req) });
    if (!parsed.success) { errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten()); return; }
    const project = await db.query.projectsTable.findFirst({ where: and(eq(projectsTable.id, p(req, "id")), eq(projectsTable.tenantId, tid(req)), branchCond(req)) });
    if (!project) { errorResponse(res, 404, "NOT_FOUND", "Project not found"); return; }
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const txDb = drizzle(client, { schema });
      const [task] = await txDb.insert(projectTasksTable).values(parsed.data).returning();
      await client.query("COMMIT");
      res.status(201).json(task);
    } catch (err) {
      try { await client.query("ROLLBACK"); } catch { /* original error wins */ }
      throw err;
    } finally {
      client.release();
    }
  } catch (_e) { const _msg = _e instanceof Error ? _e.message : String(_e); console.error("[project-service] ERROR:", _msg); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* ── Team ── */
router.get("/:id/team", async (req: Request, res: Response) => {
  try {
    const project = await db.query.projectsTable.findFirst({ where: and(eq(projectsTable.id, p(req, "id")), eq(projectsTable.tenantId, tid(req)), branchCond(req)) });
    if (!project) { errorResponse(res, 404, "NOT_FOUND", "Project not found"); return; }
    const team = await db.query.projectTeamTable.findMany({ where: eq(projectTeamTable.projectId, p(req, "id")) });
    res.json(team);
  } catch (_e) { const _msg = _e instanceof Error ? _e.message : String(_e); console.error("[project-service] ERROR:", _msg); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

// GET /tasks/stats — task summary KPIs for module dashboard
router.get("/tasks/stats", async (req: Request, res: Response) => {
  try {
    const all = await db.query.projectTasksTable.findMany({
      where: eq(projectTasksTable.tenantId, tid(req)),
    });
    const open = all.filter(t => t.status === "todo" || t.status === "in_progress").length;
    const inProgress = all.filter(t => t.status === "in_progress").length;
    const completed = all.filter(t => t.status === "done").length;
    res.json({ total: all.length, open, inProgress, completed });
  } catch (_e) { const _msg = _e instanceof Error ? _e.message : String(_e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

// GET /milestones/stats — milestone summary KPIs for module dashboard
router.get("/milestones/stats", async (req: Request, res: Response) => {
  try {
    const all = await db.query.milestonesTable.findMany({
      where: eq(milestonesTable.tenantId, tid(req)),
    });
    const now = new Date();
    const upcoming = all.filter(m =>
      !m.completedAt && m.dueDate && new Date(m.dueDate) >= now
    ).length;
    const overdue = all.filter(m =>
      !m.completedAt && m.dueDate && new Date(m.dueDate) < now
    ).length;
    res.json({ total: all.length, upcoming, overdue });
  } catch (_e) { const _msg = _e instanceof Error ? _e.message : String(_e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

export default router;
