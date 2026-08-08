/**
 * Shared React Query hooks for project-service.
 */
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import type { UseQueryOptions, UseMutationOptions } from "@tanstack/react-query";
import { customFetch } from "../custom-fetch";

// ─── Query key factories ──────────────────────────────────────────────────────

export const projectsKeys = {
  all:          ()                    => ["projects"] as const,
  list:         (p?: Record<string, string>) => ["projects", "list", p] as const,
  detail:       (id: string)          => ["projects", "detail", id] as const,
  tasks:        (id: string)          => ["projects", "tasks", id] as const,
  milestones:   (id: string)          => ["projects", "milestones", id] as const,
  team:         (id: string)          => ["projects", "team", id] as const,
  budget:       (id: string)          => ["projects", "budget", id] as const,
  costEntries:  (id: string)          => ["projects", "cost-entries", id] as const,
  gantt:        (id: string)          => ["projects", "gantt", id] as const,
  profitability:(id: string)          => ["projects", "profitability", id] as const,
  timeLogs:     (taskId: string)      => ["projects", "time-logs", taskId] as const,
  resources:    (week?: string)       => ["projects", "resources", week] as const,
  templates:    ()                    => ["projects", "templates"] as const,
  myTasks:      ()                    => ["projects", "my-tasks"] as const,
};

// ─── Projects hooks ───────────────────────────────────────────────────────────

export function useProjects(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({
    queryKey: projectsKeys.list(params),
    queryFn: () => customFetch<unknown>(`/api/projects${params ? `?${new URLSearchParams(params)}` : ""}`),
    ...(options as object),
  });
}

export function useProject(id: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: projectsKeys.detail(id),
    queryFn: () => customFetch<unknown>(`/api/projects/${id}`),
    enabled: !!id,
    ...(options as object),
  });
}

export function useCreateProject(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>("/api/projects", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: projectsKeys.all() }),
    ...(options as object),
  });
}

export function useUpdateProject(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: ({ id, ...data }: { id: string } & Record<string, unknown>) =>
      customFetch<unknown>(`/api/projects/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
    onSuccess: (_data: unknown, vars: unknown) => {
      const { id } = vars as { id: string };
      qc.invalidateQueries({ queryKey: projectsKeys.detail(id) });
      qc.invalidateQueries({ queryKey: projectsKeys.all() });
    },
    ...(options as object),
  });
}

export function useDeleteProject(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (id: string) => customFetch<unknown>(`/api/projects/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: projectsKeys.all() }),
    ...(options as object),
  });
}

// ─── Tasks hooks ──────────────────────────────────────────────────────────────

export function useProjectTasks(projectId: string, params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({
    queryKey: projectsKeys.tasks(projectId),
    queryFn: () => customFetch<unknown>(`/api/projects/${projectId}/tasks${params ? `?${new URLSearchParams(params)}` : ""}`),
    enabled: !!projectId,
    ...(options as object),
  });
}

export function useMyTasks(options?: UseQueryOptions) {
  return useQuery({
    queryKey: projectsKeys.myTasks(),
    queryFn: () => customFetch<unknown>("/api/projects/tasks?assignedToMe=true"),
    ...(options as object),
  });
}

export function useCreateProjectTask(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: ({ projectId, ...data }: { projectId: string } & Record<string, unknown>) =>
      customFetch<unknown>(`/api/projects/${projectId}/tasks`, { method: "POST", body: JSON.stringify(data) }),
    onSuccess: (_data: unknown, vars: unknown) => {
      const { projectId } = vars as { projectId: string };
      qc.invalidateQueries({ queryKey: projectsKeys.tasks(projectId) });
    },
    ...(options as object),
  });
}

export function useUpdateProjectTask(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: ({ projectId, taskId, ...data }: { projectId: string; taskId: string } & Record<string, unknown>) =>
      customFetch<unknown>(`/api/projects/${projectId}/tasks/${taskId}`, { method: "PATCH", body: JSON.stringify(data) }),
    onSuccess: (_data: unknown, vars: unknown) => {
      const { projectId } = vars as { projectId: string };
      qc.invalidateQueries({ queryKey: projectsKeys.tasks(projectId) });
    },
    ...(options as object),
  });
}

export function useDeleteProjectTask(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: ({ projectId, taskId }: { projectId: string; taskId: string }) =>
      customFetch<unknown>(`/api/projects/${projectId}/tasks/${taskId}`, { method: "DELETE" }),
    onSuccess: (_data: unknown, vars: unknown) => {
      const { projectId } = vars as { projectId: string };
      qc.invalidateQueries({ queryKey: projectsKeys.tasks(projectId) });
    },
    ...(options as object),
  });
}

// ─── Milestones hooks ─────────────────────────────────────────────────────────

export function useProjectMilestones(projectId: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: projectsKeys.milestones(projectId),
    queryFn: () => customFetch<unknown>(`/api/projects/${projectId}/milestones`),
    enabled: !!projectId,
    ...(options as object),
  });
}

export function useCreateProjectMilestone(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: ({ projectId, ...data }: { projectId: string } & Record<string, unknown>) =>
      customFetch<unknown>(`/api/projects/${projectId}/milestones`, { method: "POST", body: JSON.stringify(data) }),
    onSuccess: (_data: unknown, vars: unknown) => {
      const { projectId } = vars as { projectId: string };
      qc.invalidateQueries({ queryKey: projectsKeys.milestones(projectId) });
    },
    ...(options as object),
  });
}

export function useCompleteProjectMilestone(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: ({ projectId, milestoneId }: { projectId: string; milestoneId: string }) =>
      customFetch<unknown>(`/api/projects/${projectId}/milestones/${milestoneId}/complete`, { method: "PUT" }),
    onSuccess: (_data: unknown, vars: unknown) => {
      const { projectId } = vars as { projectId: string };
      qc.invalidateQueries({ queryKey: projectsKeys.milestones(projectId) });
    },
    ...(options as object),
  });
}

// ─── Team hooks ───────────────────────────────────────────────────────────────

export function useProjectTeam(projectId: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: projectsKeys.team(projectId),
    queryFn: () => customFetch<unknown>(`/api/projects/${projectId}/team`),
    enabled: !!projectId,
    ...(options as object),
  });
}

export function useAddProjectTeamMember(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: ({ projectId, ...data }: { projectId: string; userId: string; role?: string }) =>
      customFetch<unknown>(`/api/projects/${projectId}/team`, { method: "POST", body: JSON.stringify(data) }),
    onSuccess: (_data: unknown, vars: unknown) => {
      const { projectId } = vars as { projectId: string };
      qc.invalidateQueries({ queryKey: projectsKeys.team(projectId) });
    },
    ...(options as object),
  });
}

export function useRemoveProjectTeamMember(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: ({ projectId, memberId }: { projectId: string; memberId: string }) =>
      customFetch<unknown>(`/api/projects/${projectId}/team/${memberId}`, { method: "DELETE" }),
    onSuccess: (_data: unknown, vars: unknown) => {
      const { projectId } = vars as { projectId: string };
      qc.invalidateQueries({ queryKey: projectsKeys.team(projectId) });
    },
    ...(options as object),
  });
}

// ─── Budget hooks ─────────────────────────────────────────────────────────────

export function useProjectBudget(projectId: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: projectsKeys.budget(projectId),
    queryFn: () => customFetch<unknown>(`/api/projects/${projectId}/budget`),
    enabled: !!projectId,
    ...(options as object),
  });
}

export function useUpsertProjectBudget(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: ({ projectId, ...data }: { projectId: string } & Record<string, unknown>) =>
      customFetch<unknown>(`/api/projects/${projectId}/budget`, { method: "PUT", body: JSON.stringify(data) }),
    onSuccess: (_data: unknown, vars: unknown) => {
      const { projectId } = vars as { projectId: string };
      qc.invalidateQueries({ queryKey: projectsKeys.budget(projectId) });
      qc.invalidateQueries({ queryKey: projectsKeys.profitability(projectId) });
    },
    ...(options as object),
  });
}

export function useProjectCostEntries(projectId: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: projectsKeys.costEntries(projectId),
    queryFn: () => customFetch<unknown>(`/api/projects/${projectId}/cost-entries`),
    enabled: !!projectId,
    ...(options as object),
  });
}

export function useCreateProjectCostEntry(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: ({ projectId, ...data }: { projectId: string } & Record<string, unknown>) =>
      customFetch<unknown>(`/api/projects/${projectId}/cost-entries`, { method: "POST", body: JSON.stringify(data) }),
    onSuccess: (_data: unknown, vars: unknown) => {
      const { projectId } = vars as { projectId: string };
      qc.invalidateQueries({ queryKey: projectsKeys.costEntries(projectId) });
      qc.invalidateQueries({ queryKey: projectsKeys.profitability(projectId) });
    },
    ...(options as object),
  });
}

// ─── Gantt & Resources hooks ──────────────────────────────────────────────────

export function useProjectGantt(projectId: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: projectsKeys.gantt(projectId),
    queryFn: () => customFetch<unknown>(`/api/projects/${projectId}/gantt`),
    enabled: !!projectId,
    ...(options as object),
  });
}

export function useProjectProfitability(projectId: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: projectsKeys.profitability(projectId),
    queryFn: () => customFetch<unknown>(`/api/projects/${projectId}/profitability`),
    enabled: !!projectId,
    ...(options as object),
  });
}

export function useResourceAssignments(week?: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: projectsKeys.resources(week),
    queryFn: () => customFetch<unknown>(`/api/projects/resources/assignments${week ? `?week=${week}` : ""}`),
    ...(options as object),
  });
}

// ─── Time Logs hooks ──────────────────────────────────────────────────────────

export function useProjectTimeLogs(taskId: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: projectsKeys.timeLogs(taskId),
    queryFn: () => customFetch<unknown>(`/api/projects/tasks/${taskId}/time-logs`),
    enabled: !!taskId,
    ...(options as object),
  });
}

export function useCreateProjectTimeLog(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: ({ taskId, ...data }: { taskId: string; hours: number; description?: string; loggedAt?: string }) =>
      customFetch<unknown>(`/api/projects/tasks/${taskId}/time-logs`, { method: "POST", body: JSON.stringify(data) }),
    onSuccess: (_data: unknown, vars: unknown) => {
      const { taskId } = vars as { taskId: string };
      qc.invalidateQueries({ queryKey: projectsKeys.timeLogs(taskId) });
    },
    ...(options as object),
  });
}

// ─── Templates hooks ──────────────────────────────────────────────────────────

export function useProjectTemplates(options?: UseQueryOptions) {
  return useQuery({
    queryKey: projectsKeys.templates(),
    queryFn: () => customFetch<unknown>("/api/projects/templates"),
    ...(options as object),
  });
}

export function useCreateProjectFromTemplate(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (data: { templateId: string; name: string; managerId?: string; startDate?: string }) =>
      customFetch<unknown>("/api/projects/from-template", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: projectsKeys.all() }),
    ...(options as object),
  });
}

// ─── Aliases used by frontend pages ──────────────────────────────────────────

/** Alias for useProjectTasks — used by opportunity-tabs/OpportunityProjects.tsx */
export function useProjectTasksById(projectId: string, options?: UseQueryOptions) {
  return useProjectTasks(projectId, undefined, options);
}
