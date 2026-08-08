/**
 * Re-exports all project hooks from the shared API client.
 * No raw fetch/axios calls — all data fetching goes through @workspace/api-client-react.
 */
export {
  projectsKeys,
  useProjects,
  useProject,
  useCreateProject,
  useUpdateProject,
  useDeleteProject,
  useProjectTasks,
  useMyTasks,
  useCreateProjectTask,
  useCreateProjectTask as useCreateTask,
  useUpdateProjectTask,
  useUpdateProjectTask as useUpdateTask,
  useDeleteProjectTask,
  useProjectMilestones,
  useProjectMilestones as useMilestones,
  useCreateProjectMilestone,
  useCreateProjectMilestone as useCreateMilestone,
  useCompleteProjectMilestone,
  useCompleteProjectMilestone as useCompleteMilestone,
  useProjectTeam,
  useAddProjectTeamMember,
  useRemoveProjectTeamMember,
  useProjectBudget,
  useUpsertProjectBudget,
  useProjectCostEntries,
  useCreateProjectCostEntry,
  useCreateProjectCostEntry as useCreateCostEntry,
  useProjectGantt,
  useProjectGantt as useGantt,
  useProjectProfitability,
  useResourceAssignments,
  useProjectTimeLogs,
  useCreateProjectTimeLog,
  useProjectTemplates,
  useCreateProjectFromTemplate,
} from "@workspace/api-client-react";

// ─── Module-specific hooks with toast notifications ───────────────────────────

import { useMutation, useQueryClient, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { customFetch, projectsKeys } from "@workspace/api-client-react";

/** Delete project with toast feedback */
export function useDeleteProject_withToast() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      customFetch<unknown>(`/api/projects/${id}`, { method: "DELETE" }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: projectsKeys.all() }); toast.success("Project deleted"); },
    onError: () => toast.error("Failed to delete project"),
  });
}

/** Delete task with toast feedback */
export function useDeleteTask(projectId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (taskId: string) =>
      customFetch<unknown>(`/api/projects/tasks/${taskId}`, { method: "DELETE" }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: projectsKeys.tasks(projectId) }); toast.success("Task deleted"); },
    onError: () => toast.error("Failed to delete task"),
  });
}

/** Delete milestone with toast feedback */
export function useDeleteMilestone(projectId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (milestoneId: string) =>
      customFetch<unknown>(`/api/projects/${projectId}/milestones/${milestoneId}`, { method: "DELETE" }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: projectsKeys.milestones(projectId) }); toast.success("Milestone deleted"); },
    onError: () => toast.error("Failed to delete milestone"),
  });
}

/** Delete cost entry with toast feedback */
export function useDeleteCostEntry(projectId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (entryId: string) =>
      customFetch<unknown>(`/api/projects/${projectId}/cost-entries/${entryId}`, { method: "DELETE" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: projectsKeys.costEntries(projectId) });
      qc.invalidateQueries({ queryKey: projectsKeys.profitability(projectId) });
      toast.success("Cost entry deleted");
    },
    onError: () => toast.error("Failed to delete cost entry"),
  });
}

/** Fetch users (for team member selector) */
export function useUsers() {
  return useQuery({
    queryKey: ["users"],
    queryFn: () => customFetch<unknown>("/api/users"),
  });
}

/** Create time log with toast feedback */
export function useCreateTimeLog(taskId: string, projectId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: { hours: number; description?: string; loggedAt?: string }) =>
      customFetch<unknown>(`/api/projects/tasks/${taskId}/time-logs`, { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: projectsKeys.timeLogs(taskId) });
      qc.invalidateQueries({ queryKey: projectsKeys.tasks(projectId) });
      qc.invalidateQueries({ queryKey: projectsKeys.gantt(projectId) });
      toast.success("Time logged");
    },
    onError: () => toast.error("Failed to log time"),
  });
}

// Convenience aliases matching the old hook names used in pages
export { useProjectTasks as useProjectTasksById } from "@workspace/api-client-react";
