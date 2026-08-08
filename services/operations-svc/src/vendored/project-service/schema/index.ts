import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

import {
  projectsTable, milestonesTable, projectTasksTable,
  projectTeamTable, projectTemplatesTable,
  projectBudgetsTable, projectCostEntriesTable,
  projectResourcesTable, projectTimeEntriesTable,
  projectRisksTable, projectChangeRequestsTable,
  projectTaskDependenciesTable, projectBurnSnapshotsTable,
  projectTaskCommentsTable,
  projectStatusEnum, projectPriorityEnum, taskStatusEnum, costEntryTypeEnum,
} from "@workspace/db/schema";

export {
  projectsTable, milestonesTable, projectTasksTable,
  projectTeamTable, projectTemplatesTable,
  projectBudgetsTable, projectCostEntriesTable,
  projectResourcesTable, projectTimeEntriesTable,
  projectRisksTable, projectChangeRequestsTable,
  projectTaskDependenciesTable, projectBurnSnapshotsTable,
  projectTaskCommentsTable,
  projectStatusEnum, projectPriorityEnum, taskStatusEnum, costEntryTypeEnum,
};

export const insertProjectSchema = createInsertSchema(projectsTable).omit({ id: true, createdAt: true, updatedAt: true, actualEndDate: true });
export const insertMilestoneSchema = createInsertSchema(milestonesTable).omit({ id: true, createdAt: true, completedAt: true });

// Id columns that receive gateway header values (tenantId, createdById) or
// seeded version-0 ids (00000000-...-0001 etc.) must NOT be validated with
// z.uuid() — zod v4 rejects version-0 UUIDs at the regex level.
const laxId = () => z.string().min(1);

export const insertTaskSchema = z.object({
  projectId: laxId(),
  milestoneId: laxId().nullable().optional(),
  title: z.string().min(1),
  description: z.string().nullable().optional(),
  assigneeId: laxId().nullable().optional(),
  status: z.enum(["todo", "in_progress", "review", "done", "blocked"]).optional(),
  priority: z.enum(["low", "medium", "high", "critical"]).optional(),
  dueDate: z.coerce.date().nullable().optional(),
  startDate: z.coerce.date().nullable().optional(),
  estimatedHours: z.number().optional(),
  actualHours: z.number().optional(),
  dependsOnTaskId: laxId().nullable().optional(),
  tenantId: laxId(),
  createdById: laxId(),
});

export const updateProjectSchema = z.object({
  status: z.enum(["planning", "active", "on_hold", "completed", "cancelled"]).optional(),
  name: z.string().min(1).optional(),
  description: z.string().optional(),
  priority: z.enum(["low", "medium", "high", "critical"]).optional(),
  targetEndDate: z.coerce.date().optional(),
  notes: z.string().optional(),
});

export const updateTaskSchema = z.object({
  status: z.enum(["todo", "in_progress", "review", "done", "blocked"]).optional(),
  assigneeId: laxId().nullable().optional(),
  priority: z.enum(["low", "medium", "high", "critical"]).optional(),
  startDate: z.coerce.date().nullable().optional(),
  dueDate: z.coerce.date().nullable().optional(),
  estimatedHours: z.number().optional(),
  actualHours: z.number().optional(),
  dependsOnTaskId: laxId().nullable().optional(),
  title: z.string().min(1).optional(),
  description: z.string().optional(),
});

export const insertProjectBudgetSchema = createInsertSchema(projectBudgetsTable).omit({ id: true, createdAt: true, updatedAt: true });
export const insertCostEntrySchema = createInsertSchema(projectCostEntriesTable).omit({ id: true, createdAt: true });

export type { Project, ProjectTask, ProjectBudget, ProjectCostEntry, ProjectTemplate } from "@workspace/db/schema";
