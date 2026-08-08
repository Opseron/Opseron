import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import pinoHttp from "pino-http";
import pino from "pino";
import { createObservabilityRouter, requestMetricsMiddleware, registerHealthCheck, createDatabaseHealthCheck } from "@Opseron/shared/observability.js";
import { asyncHandler, validateTenantId } from "@Opseron/shared/utils/errorHandler.js";
import projectsRouter from "./routes/projects.js";
import searchRouter from "./routes/search.js";
import milestonesRouter from "./routes/milestones.js";
import tasksRouter from "./routes/tasks.js";
import timeEntriesRouter from "./routes/timeEntries.js";
import resourcesRouter from "./routes/resources.js";
import budgetRouter from "./routes/budget.js";
import ganttRouter from "./routes/gantt.js";
import risksRouter from "./routes/risks.js";
import changeRequestsRouter from "./routes/changeRequests.js";
import dependenciesRouter from "./routes/dependencies.js";
import burnSnapshotsRouter from "./routes/burnSnapshots.js";
import taskCommentsRouter from "./routes/taskComments.js";
const logger = pino({ level: process.env["LOG_LEVEL"] ?? "info", transport: process.env["NODE_ENV"] !== "production" ? { target: "pino-pretty", options: { colorize: true } } : undefined, base: { service: "project-service" } });
const app = express();
app.use(pinoHttp({ logger })); app.use(cors({ origin: true, credentials: true })); app.use(cookieParser()); app.use(express.json()); app.use(express.urlencoded({ extended: true }));
app.use(createObservabilityRouter('project-service'));
app.use(requestMetricsMiddleware('project-service'));

// Register database health check
registerHealthCheck('database', createDatabaseHealthCheck(() => {
  return import("./db.js").then(({ db }) => db);
}));

app.use("/search", searchRouter);

// ── Dashboard stats endpoints (MUST be before projectsRouter /:id catch-all) ──
app.get("/stats", asyncHandler('project-service', 'stats', async (req, res) => {
  const tenantId = validateTenantId(req, res);
  if (!tenantId) return;

  const { db: dbInst } = await import("./db.js");
  const { projectsTable, projectTasksTable } = await import("./schema/index.js");
  const { eq, count } = await import("drizzle-orm");
  
  const [projCount] = await dbInst.select({ total: count() }).from(projectsTable).where(eq(projectsTable.tenantId, tenantId));
  const [taskCount] = await dbInst.select({ total: count() }).from(projectTasksTable).where(eq(projectTasksTable.tenantId, tenantId));
  
  res.json({ totalProjects: Number(projCount?.total ?? 0), totalTasks: Number(taskCount?.total ?? 0) });
}));

app.get("/stats/overdue", asyncHandler('project-service', 'stats-overdue', async (req, res) => {
  const tenantId = validateTenantId(req, res);
  if (!tenantId) return;

  const { db: dbInst } = await import("./db.js");
  const { projectsTable } = await import("./schema/index.js");
  const { eq } = await import("drizzle-orm");
  
  const all = await dbInst.select().from(projectsTable).where(eq(projectsTable.tenantId, tenantId));
  const now = new Date();
  const overdue = all.filter(p => p.targetEndDate && new Date(p.targetEndDate) < now && p.status !== "completed" && p.status !== "cancelled").length;
  
  res.json({ overdue, label: "Overdue Projects", value: String(overdue) });
}));

app.get("/stats/completion", asyncHandler('project-service', 'stats-completion', async (req, res) => {
  const tenantId = validateTenantId(req, res);
  if (!tenantId) return;

  const { db: dbInst } = await import("./db.js");
  const { projectTasksTable } = await import("./schema/index.js");
  const { eq } = await import("drizzle-orm");
  
  const tasks = await dbInst.select().from(projectTasksTable).where(eq(projectTasksTable.tenantId, tenantId));
  const done = tasks.filter(t => t.status === "done").length;
  const rate = tasks.length > 0 ? parseFloat(((done / tasks.length) * 100).toFixed(1)) : 0;
  
  res.json({ rate, done, total: tasks.length, label: "Completion Rate", value: `${rate}%` });
}));

app.get("/stats/status", asyncHandler('project-service', 'stats-status', async (req, res) => {
  const tenantId = validateTenantId(req, res);
  if (!tenantId) return;

  const { db: dbInst } = await import("./db.js");
  const { projectsTable } = await import("./schema/index.js");
  const { eq } = await import("drizzle-orm");
  
  const all = await dbInst.select().from(projectsTable).where(eq(projectsTable.tenantId, tenantId));
  const byStatus: Record<string, number> = {};
  for (const p of all) { byStatus[p.status] = (byStatus[p.status] ?? 0) + 1; }
  
  res.json({ byStatus, bars: Object.entries(byStatus).map(([label, value]) => ({ label, value })) });
}));

app.get("/stats/burndown", async (_req, res) => {
  res.json({ data: [], label: "Burndown" });
});

app.get("/stats/burn-rate", asyncHandler('project-service', 'stats-burn-rate', async (req, res) => {
  const tenantId = validateTenantId(req, res);
  if (!tenantId) return;

  const { db: dbInst } = await import("./db.js");
  const { projectTasksTable } = await import("./schema/index.js");
  const { eq } = await import("drizzle-orm");
  
  const tasks = await dbInst.select().from(projectTasksTable).where(eq(projectTasksTable.tenantId, tenantId));
  const done = tasks.filter(t => t.status === "done").length;
  const total = tasks.length;
  const rate = total > 0 ? parseFloat(((done / total) * 100).toFixed(1)) : 0;
  
  res.json({ rate, done, total, label: "Burn Rate", value: `${rate}%` });
}));

app.get("/tasks/stats", asyncHandler('project-service', 'tasks-stats', async (req, res) => {
  const tenantId = validateTenantId(req, res);
  if (!tenantId) return;

  const { db: dbInst } = await import("./db.js");
  const { projectTasksTable } = await import("./schema/index.js");
  const { eq } = await import("drizzle-orm");
  
  const tasks = await dbInst.select().from(projectTasksTable).where(eq(projectTasksTable.tenantId, tenantId));
  const byStatus: Record<string, number> = {};
  for (const t of tasks) { byStatus[t.status] = (byStatus[t.status] ?? 0) + 1; }
  
  res.json({ total: tasks.length, byStatus });
}));

app.get("/milestones/stats", asyncHandler('project-service', 'milestones-stats', async (req, res) => {
  const tenantId = validateTenantId(req, res);
  if (!tenantId) return;

  // Return empty stats if no milestones table access
  res.json({ total: 0, completed: 0, upcoming: 0 });
}));

app.get("/events", asyncHandler('project-service', 'events', async (req, res) => {
  const tenantId = validateTenantId(req, res);
  if (!tenantId) return;

  const { db: dbInst } = await import("./db.js");
  const { projectTasksTable } = await import("./schema/index.js");
  const { eq, and, isNotNull } = await import("drizzle-orm");
  
  const tasks = await dbInst.select().from(projectTasksTable)
    .where(and(eq(projectTasksTable.tenantId, tenantId), isNotNull(projectTasksTable.dueDate)))
    .limit(50);
  
  res.json(tasks.map(t => ({ id: t.id, title: t.title, date: t.dueDate, type: "task", status: t.status })));
}));

// ── Dashboard stats missing from project service ──────────────────────────────
app.get("/stats/on-time-delivery", asyncHandler('project-service', 'stats-on-time-delivery', async (req, res) => {
  const tenantId = validateTenantId(req, res);
  if (!tenantId) return;

  const { db: dbInst } = await import("./db.js");
  const { projectsTable } = await import("./schema/index.js");
  const { eq } = await import("drizzle-orm");
  
  const all = await dbInst.select().from(projectsTable).where(eq(projectsTable.tenantId, tenantId));
  const completed = all.filter(p => p.status === "completed");
  const onTime = completed.filter(p => !p.targetEndDate || !p.actualEndDate || new Date(p.actualEndDate) <= new Date(p.targetEndDate)).length;
  const rate = completed.length > 0 ? parseFloat(((onTime / completed.length) * 100).toFixed(1)) : 0;
  
  res.json({ rate, onTime, total: completed.length, label: "On-Time Delivery", value: `${rate}%` });
}));

app.get("/stats/team-utilization", asyncHandler('project-service', 'stats-team-utilization', async (req, res) => {
  const tenantId = validateTenantId(req, res);
  if (!tenantId) return;

  const { db: dbInst } = await import("./db.js");
  const { projectTasksTable } = await import("./schema/index.js");
  const { eq } = await import("drizzle-orm");
  
  const tasks = await dbInst.select().from(projectTasksTable).where(eq(projectTasksTable.tenantId, tenantId));
  const active = tasks.filter(t => t.status === "in_progress").length;
  const rate = tasks.length > 0 ? parseFloat(((active / tasks.length) * 100).toFixed(1)) : 0;
  
  res.json({ rate, activeTasks: active, totalTasks: tasks.length, label: "Team Utilization", value: `${rate}%` });
}));

app.get("/stats/hours-trend", asyncHandler('project-service', 'stats-hours-trend', async (req, res) => {
  const tenantId = validateTenantId(req, res);
  if (!tenantId) return;

  const { db: dbInst } = await import("./db.js");
  const { projectTasksTable } = await import("./schema/index.js");
  const { eq } = await import("drizzle-orm");
  
  const tasks = await dbInst.select().from(projectTasksTable).where(eq(projectTasksTable.tenantId, tenantId));
  const byMonth: Record<string, number> = {};
  for (const t of tasks) {
    const m = new Date(t.createdAt).toISOString().slice(0,7);
    byMonth[m] = (byMonth[m] ?? 0) + Number(t.estimatedHours ?? 0);
  }
  const points = Object.entries(byMonth).sort(([a],[b]) => a.localeCompare(b)).map(([month, hours]) => ({ month, hours, value: hours }));
  
  res.json({ points });
}));

app.get("/tasks/overdue", asyncHandler('project-service', 'tasks-overdue', async (req, res) => {
  const tenantId = validateTenantId(req, res);
  if (!tenantId) return;

  const { db: dbInst } = await import("./db.js");
  const { projectTasksTable } = await import("./schema/index.js");
  const { eq } = await import("drizzle-orm");
  
  const now = new Date();
  const tasks = await dbInst.select().from(projectTasksTable).where(eq(projectTasksTable.tenantId, tenantId));
  const overdue = tasks.filter(t => t.dueDate && new Date(t.dueDate) < now && t.status !== "done");
  
  res.json(overdue);
}));

app.get("/at-risk", asyncHandler('project-service', 'at-risk', async (req, res) => {
  const tenantId = validateTenantId(req, res);
  if (!tenantId) return;

  const limit = Math.min(parseInt(String(req.query["limit"] ?? "8"), 10), 50);
  const { db: dbInst } = await import("./db.js");
  const { projectsTable } = await import("./schema/index.js");
  const { eq } = await import("drizzle-orm");
  
  const now = new Date();
  const all = await dbInst.select().from(projectsTable).where(eq(projectsTable.tenantId, tenantId));
  const atRisk = all.filter(p =>
    p.status !== "completed" && p.status !== "cancelled" &&
    p.targetEndDate && new Date(p.targetEndDate) < new Date(now.getTime() + 14 * 86400000)
  ).slice(0, limit);
  
  res.json(atRisk);
}));

app.get("/milestones/upcoming", asyncHandler('project-service', 'milestones-upcoming', async (req, res) => {
  const tenantId = validateTenantId(req, res);
  if (!tenantId) return;

  const limit = Math.min(parseInt(String(req.query["limit"] ?? "8"), 10), 50);
  const { db: dbInst } = await import("./db.js");
  const { milestonesTable } = await import("./schema/index.js");
  const { eq, asc } = await import("drizzle-orm");
  
  const milestones = await dbInst.select().from(milestonesTable)
    .where(eq(milestonesTable.tenantId, tenantId))
    .orderBy(asc(milestonesTable.dueDate))
    .limit(limit);
  
  res.json(milestones);
}));

app.get("/resources/allocation", asyncHandler('project-service', 'resources-allocation', async (req, res) => {
  const tenantId = validateTenantId(req, res);
  if (!tenantId) return;

  const limit = Math.min(parseInt(String(req.query["limit"] ?? "8"), 10), 50);
  const { db: dbInst } = await import("./db.js");
  const { projectTasksTable } = await import("./schema/index.js");
  const { eq } = await import("drizzle-orm");
  
  const tasks = await dbInst.select().from(projectTasksTable).where(eq(projectTasksTable.tenantId, tenantId));
  const byAssignee: Record<string, { assigneeId: string; taskCount: number; hours: number }> = {};
  for (const t of tasks.filter(t => t.assigneeId)) {
    const id = t.assigneeId!;
    if (!byAssignee[id]) byAssignee[id] = { assigneeId: id, taskCount: 0, hours: 0 };
    byAssignee[id]!.taskCount++;
    byAssignee[id]!.hours += Number(t.estimatedHours ?? 0);
  }
  const allocation = Object.values(byAssignee).sort((a, b) => b.hours - a.hours).slice(0, limit);
  
  res.json(allocation);
}));

// ── Missing stats endpoints called by ProjectsDashboard ──────────────────────
app.get("/stats/active", asyncHandler('project-service', 'stats-active', async (req, res) => {
  const tenantId = validateTenantId(req, res);
  if (!tenantId) return;

  const { db: dbInst } = await import("./db.js");
  const { projectsTable } = await import("./schema/index.js");
  const { eq } = await import("drizzle-orm");
  
  const all = await dbInst.select().from(projectsTable).where(eq(projectsTable.tenantId, tenantId));
  const count = all.filter(p => p.status === "active" || p.status === "planning" || p.status === "on_hold").length;
  
  res.json({ count, total: count, label: "Active Projects", value: String(count) });
}));

app.get("/stats/overdue-tasks", asyncHandler('project-service', 'stats-overdue-tasks', async (req, res) => {
  const tenantId = validateTenantId(req, res);
  if (!tenantId) return;

  const { db: dbInst } = await import("./db.js");
  const { projectTasksTable } = await import("./schema/index.js");
  const { eq } = await import("drizzle-orm");
  
  const tasks = await dbInst.select().from(projectTasksTable).where(eq(projectTasksTable.tenantId, tenantId));
  const now = new Date();
  const count = tasks.filter(t => t.dueDate && new Date(t.dueDate) < now && t.status !== "done").length;
  
  res.json({ count, total: count, label: "Overdue Tasks", value: String(count) });
}));

app.get("/stats/budget-utilization", asyncHandler('project-service', 'stats-budget-utilization', async (req, res) => {
  const tenantId = validateTenantId(req, res);
  if (!tenantId) return;

  const { db: dbInst } = await import("./db.js");
  const { projectBudgetsTable, projectCostEntriesTable } = await import("./schema/index.js");
  const { eq } = await import("drizzle-orm");
  
  const [budgets, costs] = await Promise.all([
    dbInst.select().from(projectBudgetsTable).where(eq(projectBudgetsTable.tenantId, tenantId)),
    dbInst.select().from(projectCostEntriesTable).where(eq(projectCostEntriesTable.tenantId, tenantId)),
  ]);
  
  const totalBudget = budgets.reduce((s, b) => s + Number(b.totalBudget ?? 0), 0);
  const totalSpent = costs.reduce((s, c) => s + Number(c.amount ?? 0), 0);
  const rate = totalBudget > 0 ? parseFloat(((totalSpent / totalBudget) * 100).toFixed(1)) : 0;
  
  res.json({ rate, utilization: rate, spent: totalSpent, budget: totalBudget, label: "Budget Utilization", value: `${rate}%` });
}));

app.get("/stats/timeline", asyncHandler('project-service', 'stats-timeline', async (req, res) => {
  const tenantId = validateTenantId(req, res);
  if (!tenantId) return;

  const { db: dbInst } = await import("./db.js");
  const { projectsTable, projectTasksTable } = await import("./schema/index.js");
  const { eq } = await import("drizzle-orm");
  
  const [projects, tasks] = await Promise.all([
    dbInst.select().from(projectsTable).where(eq(projectsTable.tenantId, tenantId)).limit(10),
    dbInst.select().from(projectTasksTable).where(eq(projectTasksTable.tenantId, tenantId)),
  ]);
  
  const projectsWithProgress = projects.map(p => {
    const projectTasks = tasks.filter(t => t.projectId === p.id);
    const done = projectTasks.filter(t => t.status === "done").length;
    const progress = projectTasks.length > 0 ? Math.round((done / projectTasks.length) * 100) : 0;
    return { id: p.id, name: p.name, progress, status: p.status, startDate: p.startDate, endDate: p.targetEndDate };
  });
  
  res.json({ projects: projectsWithProgress });
}));

app.get("/stats/budget-vs-actual", asyncHandler('project-service', 'stats-budget-vs-actual', async (req, res) => {
  const tenantId = validateTenantId(req, res);
  if (!tenantId) return;

  const { db: dbInst } = await import("./db.js");
  const { projectsTable, projectBudgetsTable, projectCostEntriesTable } = await import("./schema/index.js");
  const { eq } = await import("drizzle-orm");

  const [projects, budgets, costs] = await Promise.all([
    dbInst.select().from(projectsTable).where(eq(projectsTable.tenantId, tenantId)).limit(10),
    dbInst.select().from(projectBudgetsTable).where(eq(projectBudgetsTable.tenantId, tenantId)),
    dbInst.select().from(projectCostEntriesTable).where(eq(projectCostEntriesTable.tenantId, tenantId)),
  ]);

  const result = projects.map(p => {
    const budget = budgets.filter(b => b.projectId === p.id).reduce((s, b) => s + Number(b.totalBudget ?? 0), 0);
    const actual = costs.filter(c => c.projectId === p.id).reduce((s, c) => s + Number(c.amount ?? 0), 0);
    return { id: p.id, name: p.name, budget, actual };
  });

  res.json({ projects: result });
}));

app.get("/stats/task-status", asyncHandler('project-service', 'stats-task-status', async (req, res) => {
  const tenantId = validateTenantId(req, res);
  if (!tenantId) return;

  const { db: dbInst } = await import("./db.js");
  const { projectTasksTable } = await import("./schema/index.js");
  const { eq } = await import("drizzle-orm");
  
  const tasks = await dbInst.select().from(projectTasksTable).where(eq(projectTasksTable.tenantId, tenantId));
  const byStatus: Record<string, number> = {};
  for (const t of tasks) { byStatus[t.status] = (byStatus[t.status] ?? 0) + 1; }
  
  const statuses = Object.entries(byStatus).map(([status, count]) => ({ status, count }));
  
  res.json({ statuses, total: tasks.length });
}));

// ── Router + error handler (MUST be last) ────────────────────────────────────
const isDev = process.env["NODE_ENV"] !== "production";
app.use("/milestones", milestonesRouter);
app.use("/tasks", tasksRouter);
app.use("/projects/:id/time-entries", timeEntriesRouter);
app.use("/projects/:id/resources", resourcesRouter);
app.use("/projects/:id/budget", budgetRouter);
app.use("/projects/:id/gantt", ganttRouter);
app.use("/projects/:id/risks", risksRouter);
app.use("/projects/:id/change-requests", changeRequestsRouter);
app.use("/projects/:id/dependencies", dependenciesRouter);
app.use("/projects/:id/burn-snapshots", burnSnapshotsRouter);
app.use("/projects/:id/task-comments", taskCommentsRouter);
app.use("/", projectsRouter);
app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  const msg = err instanceof Error ? err.message : String(err);
  const stack = err instanceof Error ? err.stack : undefined;
  logger.error({ err }, `[project-service] Unhandled error: ${msg}`);
  if (isDev) console.error("[project-service] ERROR:", stack ?? msg);
  res.status(500).json({ error: "Internal server error", ...(isDev && { detail: msg, stack }) });
});

export default app;
