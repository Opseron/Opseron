import { sql } from "drizzle-orm";
import { pgTable, uuid, text, timestamp, pgEnum, integer, numeric, date, boolean, primaryKey } from "drizzle-orm/pg-core";

export const projectStatusEnum = pgEnum("project_status", ["planning", "active", "on_hold", "completed", "cancelled"]);
export const projectPriorityEnum = pgEnum("project_priority", ["low", "medium", "high", "critical"]);
export const taskStatusEnum = pgEnum("project_task_status", ["todo", "in_progress", "review", "done", "blocked"]);
export const costEntryTypeEnum = pgEnum("project_cost_entry_type", ["labor", "material", "expense", "other"]);

export const projectsTable = pgTable("projects", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  managerId: uuid("manager_id").notNull(),
  opportunityId: uuid("opportunity_id"),
  orderId: uuid("order_id"),
  quotationId: uuid("quotation_id"),
  name: text("name").notNull(),
  description: text("description"),
  status: projectStatusEnum("status").notNull().default("planning"),
  priority: projectPriorityEnum("priority").notNull().default("medium"),
  startDate: timestamp("start_date", { withTimezone: true }),
  targetEndDate: timestamp("target_end_date", { withTimezone: true }),
  actualEndDate: timestamp("actual_end_date", { withTimezone: true }),
  customerName: text("customer_name"),
  accountId: uuid("account_id"),
  notes: text("notes"),
  branchId: uuid("branch_id"),
  healthScore: numeric("health_score", { precision: 5, scale: 2 }).notNull().default("0"),
  budgetUtil: numeric("budget_util", { precision: 5, scale: 2 }).notNull().default("0"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const milestonesTable = pgTable("project_milestones", {
  id: uuid("id").primaryKey().defaultRandom(),
  projectId: uuid("project_id").notNull().references(() => projectsTable.id),
  tenantId: uuid("tenant_id").notNull(),
  name: text("name").notNull(),
  description: text("description"),
  dueDate: timestamp("due_date", { withTimezone: true }),
  status: text("status").notNull().default("pending"),
  completedAt: timestamp("completed_at", { withTimezone: true }),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const projectMilestonesTable = milestonesTable;

export const projectTasksTable = pgTable("project_tasks", {
  id: uuid("id").primaryKey().defaultRandom(),
  projectId: uuid("project_id").notNull().references(() => projectsTable.id),
  milestoneId: uuid("milestone_id").references(() => milestonesTable.id),
  tenantId: uuid("tenant_id").notNull(),
  assigneeId: uuid("assignee_id"),
  createdById: uuid("created_by_id").notNull(),
  title: text("title").notNull(),
  description: text("description"),
  status: taskStatusEnum("status").notNull().default("todo"),
  priority: projectPriorityEnum("priority").notNull().default("medium"),
  startDate: timestamp("start_date", { withTimezone: true }),
  dueDate: timestamp("due_date", { withTimezone: true }),
  completedAt: timestamp("completed_at", { withTimezone: true }),
  estimatedHours: integer("estimated_hours"),
  loggedHours: integer("logged_hours").notNull().default(0),
  actualHours: integer("actual_hours"),
  dependsOnTaskId: uuid("depends_on_task_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const projectTeamTable = pgTable("project_team_members", {
  id: uuid("id").primaryKey().defaultRandom(),
  projectId: uuid("project_id").notNull().references(() => projectsTable.id),
  userId: uuid("user_id").notNull(),
  role: text("role"),
  joinedAt: timestamp("joined_at", { withTimezone: true }).notNull().defaultNow(),
});

export const projectTemplatesTable = pgTable("project_templates", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  name: text("name").notNull(),
  description: text("description"),
  templateData: text("template_data").notNull(),
  createdById: uuid("created_by_id").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const projectCostEntriesTable = pgTable("project_cost_entries", {
  id: uuid("id").primaryKey().defaultRandom(),
  projectId: uuid("project_id").notNull().references(() => projectsTable.id),
  tenantId: uuid("tenant_id").notNull(),
  entryType: costEntryTypeEnum("entry_type").notNull().default("other"),
  description: text("description").notNull(),
  amount: numeric("amount", { precision: 20, scale: 2 }).notNull(),
  currency: text("currency").notNull().default("USD"),
  referenceType: text("reference_type"),
  referenceId: text("reference_id"),
  employeeId: uuid("employee_id"),
  incurredAt: timestamp("incurred_at", { withTimezone: true }).notNull().defaultNow(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const projectBudgetsTable = pgTable("project_budgets", {
  id: uuid("id").primaryKey().defaultRandom(),
  projectId: uuid("project_id").notNull().references(() => projectsTable.id),
  tenantId: uuid("tenant_id").notNull(),
  totalBudget: numeric("total_budget", { precision: 20, scale: 2 }).notNull().default("0"),
  currency: text("currency").notNull().default("USD"),
  laborBudget: numeric("labor_budget", { precision: 20, scale: 2 }).notNull().default("0"),
  materialBudget: numeric("material_budget", { precision: 20, scale: 2 }).notNull().default("0"),
  expenseBudget: numeric("expense_budget", { precision: 20, scale: 2 }).notNull().default("0"),
  spentAmount: numeric("spent_amount", { precision: 20, scale: 2 }).notNull().default("0"),
  notes: text("notes"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const projectResourcesTable = pgTable("project_resources", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: text("tenant_id").notNull(),
  projectId: uuid("project_id").notNull().references(() => projectsTable.id),
  userId: text("user_id").notNull(),
  role: text("role"),
  allocationPercent: integer("allocation_percent").notNull().default(100),
  startDate: date("start_date"),
  endDate: date("end_date"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const projectTimeEntriesTable = pgTable("project_time_entries", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: text("tenant_id").notNull(),
  projectId: uuid("project_id").notNull().references(() => projectsTable.id),
  taskId: uuid("task_id"),
  userId: text("user_id").notNull(),
  hours: numeric("hours", { precision: 10, scale: 2 }).notNull(),
  billable: boolean("billable").notNull().default(true),
  billableRate: numeric("billable_rate", { precision: 12, scale: 2 }),
  description: text("description"),
  loggedDate: date("logged_date").notNull(),
  loggedAt: timestamp("logged_at", { withTimezone: true }).notNull().defaultNow(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const projectTaskDependenciesTable = pgTable("project_task_dependencies", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  predecessorId: uuid("predecessor_id").notNull().references(() => projectTasksTable.id, { onDelete: "cascade" }),
  successorId: uuid("successor_id").notNull().references(() => projectTasksTable.id, { onDelete: "cascade" }),
  dependencyType: text("dependency_type").notNull().default("finish_to_start"),
  lagDays: integer("lag_days").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.predecessorId, t.successorId] })]);

export const projectBurnSnapshotsTable = pgTable("project_burn_snapshots", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  projectId: uuid("project_id").notNull().references(() => projectsTable.id, { onDelete: "cascade" }),
  snapshotDate: date("snapshot_date").notNull(),
  budgetTotal: numeric("budget_total", { precision: 15, scale: 2 }),
  budgetConsumed: numeric("budget_consumed", { precision: 15, scale: 2 }),
  hoursPlanned: numeric("hours_planned", { precision: 10, scale: 2 }),
  hoursLogged: numeric("hours_logged", { precision: 10, scale: 2 }),
  tasksTotal: integer("tasks_total"),
  tasksCompleted: integer("tasks_completed"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.projectId, t.snapshotDate] })]);

export const projectRisksTable = pgTable("project_risks", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  projectId: uuid("project_id").notNull().references(() => projectsTable.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  description: text("description"),
  probability: text("probability").notNull().default("medium"),
  impact: text("impact").notNull().default("medium"),
  status: text("status").notNull().default("open"),
  mitigationPlan: text("mitigation_plan"),
  ownerId: uuid("owner_id"),
  identifiedAt: timestamp("identified_at", { withTimezone: true }).notNull().defaultNow(),
  closedAt: timestamp("closed_at", { withTimezone: true }),
});

export const projectChangeRequestsTable = pgTable("project_change_requests", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  projectId: uuid("project_id").notNull().references(() => projectsTable.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  description: text("description"),
  impactSummary: text("impact_summary"),
  costDelta: numeric("cost_delta", { precision: 15, scale: 2 }),
  scheduleDeltaDays: integer("schedule_delta_days"),
  status: text("status").notNull().default("pending"),
  requestedById: uuid("requested_by_id").notNull(),
  decidedById: uuid("decided_by_id"),
  decidedAt: timestamp("decided_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const projectTaskCommentsTable = pgTable("project_task_comments", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  taskId: uuid("task_id").notNull().references(() => projectTasksTable.id, { onDelete: "cascade" }),
  authorId: uuid("author_id").notNull(),
  body: text("body").notNull(),
  mentions: text("mentions").array().notNull().default(sql`'{}'::text[]`),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export type Project = typeof projectsTable.$inferSelect;
export type ProjectMilestone = typeof milestonesTable.$inferSelect;
export type ProjectTask = typeof projectTasksTable.$inferSelect;
export type ProjectTeamMember = typeof projectTeamTable.$inferSelect;
export type ProjectTemplate = typeof projectTemplatesTable.$inferSelect;
export type ProjectCostEntry = typeof projectCostEntriesTable.$inferSelect;
export type ProjectBudget = typeof projectBudgetsTable.$inferSelect;
export type ProjectResource = typeof projectResourcesTable.$inferSelect;
export type ProjectTimeEntry = typeof projectTimeEntriesTable.$inferSelect;
export type ProjectTaskDependency = typeof projectTaskDependenciesTable.$inferSelect;
export type ProjectBurnSnapshot = typeof projectBurnSnapshotsTable.$inferSelect;
export type ProjectRisk = typeof projectRisksTable.$inferSelect;
export type ProjectChangeRequest = typeof projectChangeRequestsTable.$inferSelect;
export type ProjectTaskComment = typeof projectTaskCommentsTable.$inferSelect;
