/**
 * Pure project metrics helpers (no DB, no Express) shared by the project-service
 * route handlers and their unit tests. Each function derives a real KPI from
 * row data rather than a hardcoded placeholder.
 */

export type TaskLike = {
  status?: string | null;
  estimatedHours?: number | null;
  loggedHours?: number | null;
  dueDate?: Date | string | null;
  completedAt?: Date | string | null;
};

export type ProjectLike = {
  status?: string | null;
  startDate?: Date | string | null;
  targetEndDate?: Date | string | null;
  actualEndDate?: Date | string | null;
};

export type BudgetLike = {
  totalBudget?: string | number | null;
  spentAmount?: string | number | null;
};

export type CostEntryLike = {
  amount?: string | number | null;
};

/** A task's completion weight defaults to 1 when no estimate is present. */
export function taskWeight(task: TaskLike): number {
  const h = Number(task.estimatedHours ?? 0);
  return Number.isFinite(h) && h > 0 ? h : 1;
}

/** Per-task percent complete, driven by the task's own lifecycle status. */
export function taskPercentComplete(task: TaskLike): number {
  if (task.status === "done" || task.completedAt) return 100;
  if (task.status === "in_progress" || task.status === "review") return 50;
  return 0;
}

/**
 * Weighted project progress 0-100. Weights are task estimates so bigger
 * tasks move the needle more than trivial ones.
 */
export function computeProjectProgress(tasks: TaskLike[]): number {
  if (!tasks.length) return 0;
  let weight = 0;
  let earned = 0;
  for (const t of tasks) {
    const w = taskWeight(t);
    weight += w;
    earned += (taskPercentComplete(t) / 100) * w;
  }
  return weight > 0 ? Math.round((earned / weight) * 100) : 0;
}

/**
 * Project health 0-100 (100 = best). Completed-on-schedule projects score 100,
 * cancelled score 0, and active projects decay by 5/day past their target date.
 */
export function computeProjectHealthScore(project: ProjectLike, now = new Date()): number {
  const status = project.status;
  if (status === "completed") return 100;
  if (status === "cancelled") return 0;
  const target = project.targetEndDate ? new Date(project.targetEndDate) : null;
  if (!target || Number.isNaN(target.getTime())) return 60;
  const daysLeft = Math.ceil((target.getTime() - now.getTime()) / 86_400_000);
  if (daysLeft < 0) return Math.max(0, 60 + daysLeft * 5);
  if (daysLeft <= 7) return 70;
  return 90;
}

/** Budget utilization % (0-100+) computed from real spend over total budget. */
export function computeBudgetUtilization(budget: BudgetLike | null | undefined, spent = 0): number {
  const total = Number(budget?.totalBudget ?? 0);
  if (!Number.isFinite(total) || total <= 0) return 0;
  const s = Number.isFinite(spent) ? spent : 0;
  return Math.round((s / total) * 10000) / 100;
}

/** Sum of real cost-entry amounts. */
export function sumCostAmounts(entries: CostEntryLike[]): number {
  return entries.reduce((s, e) => {
    const v = Number(e.amount ?? 0);
    return s + (Number.isFinite(v) ? v : 0);
  }, 0);
}

/**
 * On-time delivery %: completed/active projects whose actual (or assumed) end
 * is not later than the target end date.
 */
export function computeOnTimeDelivery(projects: ProjectLike[], now = new Date()): number {
  const active = projects.filter(p => p.status === "completed" || p.status === "active");
  if (active.length === 0) return 0;
  const onTime = active.filter(p => {
    if (!p.targetEndDate) return true;
    const target = new Date(p.targetEndDate);
    if (p.actualEndDate) return new Date(p.actualEndDate) <= target;
    if (p.status === "completed") return true;
    return now <= target;
  }).length;
  return Math.round((onTime / active.length) * 100);
}

/**
 * Real resource utilization % for a week window: booked estimated hours over
 * available capacity (assignee count × 40h/week). Saturates at 100.
 */
export function computeResourceUtilization(
  tasks: TaskLike[],
  assignees: string[],
  weekHours = 40,
): number {
  const booked = tasks.reduce((s, t) => s + taskWeight(t), 0);
  if (assignees.length === 0) return 0;
  const capacity = assignees.length * weekHours;
  if (capacity <= 0) return 0;
  return Math.min(100, Math.round((booked / capacity) * 100));
}

export type BurnSnapshotInputs = {
  budgetTotal: number;
  budgetConsumed: number;
  hoursPlanned: number;
  hoursLogged: number;
  tasksTotal: number;
  tasksCompleted: number;
};

/** Snapshot inputs derived from live rows (used by the burn-snapshot writer). */
export function buildBurnSnapshot(
  budget: BudgetLike | null | undefined,
  costEntries: CostEntryLike[],
  tasks: TaskLike[],
  timeEntries: { hours?: string | number | null }[],
): BurnSnapshotInputs {
  const budgetConsumed = sumCostAmounts(costEntries);
  return {
    budgetTotal: Number(budget?.totalBudget ?? 0),
    budgetConsumed,
    hoursPlanned: tasks.reduce((s, t) => s + taskWeight(t), 0),
    hoursLogged: timeEntries.reduce((s, e) => s + Number(e.hours ?? 0), 0),
    tasksTotal: tasks.length,
    tasksCompleted: tasks.filter(t => t.status === "done" || t.completedAt).length,
  };
}
