import { Router, Request, Response } from "express";
import { eq, and, desc } from "drizzle-orm";
import { db } from "../db.js";
import {
  projectBurnSnapshotsTable,
  projectBudgetsTable,
  projectCostEntriesTable,
  projectTasksTable,
  projectTimeEntriesTable,
  projectsTable,
} from "../schema/index.js";
import { projectBranchCond, childBranchCond } from "./projectScope.js";
import { buildBurnSnapshot } from "./metrics.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";

const router = Router({ mergeParams: true });
const tid = (req: Request): string => req.headers["x-tenant-id"] as string;
const p = (req: Request, key: string): string => req.params[key] as string;

function checkTenant(req: Request, res: Response): string | null {
  const tenantId = tid(req);
  if (!tenantId) {
    errorResponse(res, 400, "MISSING_TENANT", "x-tenant-id header is required");
    return null;
  }
  return tenantId;
}

async function projectInScope(req: Request, res: Response): Promise<boolean> {
  const conditions: Parameters<typeof and>[number][] = [
    eq(projectsTable.id, p(req, "id")),
    eq(projectsTable.tenantId, tid(req)),
  ];
  const pbc = projectBranchCond(req);
  if (pbc) conditions.push(pbc);
  const project = await db
    .select({ id: projectsTable.id })
    .from(projectsTable)
    .where(and(...conditions))
    .limit(1)
    .then((rows) => rows[0] ?? null);
  if (!project) { errorResponse(res, 404, "NOT_FOUND", "Project not found in branch"); return false; }
  return true;
}

// GET /projects/:id/burn-snapshots
router.get("/", async (req: Request, res: Response) => {
  try {
    const tenantId = checkTenant(req, res);
    if (!tenantId) return;
    const conditions: Parameters<typeof and>[number][] = [
      eq(projectBurnSnapshotsTable.projectId, p(req, "id")),
      eq(projectBurnSnapshotsTable.tenantId, tenantId),
    ];
    const bc = childBranchCond(projectBurnSnapshotsTable, req);
    if (bc) conditions.push(bc);
    const items = await db
      .select()
      .from(projectBurnSnapshotsTable)
      .where(and(...conditions))
      .orderBy(desc(projectBurnSnapshotsTable.snapshotDate));
    res.json({ items });
  } catch (_e) {
    const msg = _e instanceof Error ? _e.message : String(_e);
    console.error("[project-service] burn-snapshots GET /:", msg);
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// POST /projects/:id/burn-snapshots — capture a snapshot for today from live rows
router.post("/", async (req: Request, res: Response) => {
  try {
    const tenantId = checkTenant(req, res);
    if (!tenantId) return;
    if (!(await projectInScope(req, res))) return;
    const projectId = p(req, "id");
    const snapshotDate = new Date().toISOString().slice(0, 10);

    const [budget] = await db
      .select()
      .from(projectBudgetsTable)
      .where(and(eq(projectBudgetsTable.projectId, projectId), eq(projectBudgetsTable.tenantId, tenantId)))
      .limit(1);
    const costEntries = await db
      .select()
      .from(projectCostEntriesTable)
      .where(and(eq(projectCostEntriesTable.projectId, projectId), eq(projectCostEntriesTable.tenantId, tenantId)));
    const tasks = await db
      .select()
      .from(projectTasksTable)
      .where(and(eq(projectTasksTable.projectId, projectId), eq(projectTasksTable.tenantId, tenantId)));
    const timeEntries = await db
      .select()
      .from(projectTimeEntriesTable)
      .where(and(eq(projectTimeEntriesTable.projectId, projectId), eq(projectTimeEntriesTable.tenantId, tenantId)));

    const values = buildBurnSnapshot(budget, costEntries, tasks, timeEntries);
    const [item] = await db
      .insert(projectBurnSnapshotsTable)
      .values({
        tenantId,
        projectId,
        snapshotDate,
        budgetTotal: values.budgetTotal.toFixed(2),
        budgetConsumed: values.budgetConsumed.toFixed(2),
        hoursPlanned: values.hoursPlanned.toFixed(2),
        hoursLogged: values.hoursLogged.toFixed(2),
        tasksTotal: values.tasksTotal,
        tasksCompleted: values.tasksCompleted,
      })
      .onConflictDoUpdate({
        target: [projectBurnSnapshotsTable.projectId, projectBurnSnapshotsTable.snapshotDate],
        set: {
          budgetTotal: values.budgetTotal.toFixed(2),
          budgetConsumed: values.budgetConsumed.toFixed(2),
          hoursPlanned: values.hoursPlanned.toFixed(2),
          hoursLogged: values.hoursLogged.toFixed(2),
          tasksTotal: values.tasksTotal,
          tasksCompleted: values.tasksCompleted,
        },
      })
      .returning();
    res.status(201).json(item);
  } catch (_e) {
    const msg = _e instanceof Error ? _e.message : String(_e);
    console.error("[project-service] burn-snapshots POST /:", msg);
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

export default router;
