/**
 * Projects API functions — use customFetch from @workspace/api-client-react.
 * Prefer importing hooks from src/hooks/index.ts for React components.
 */
import { customFetch } from "@workspace/api-client-react";

export const fetchProjects = (params?: Record<string, string>) =>
  customFetch<unknown>(`/api/projects${params ? `?${new URLSearchParams(params)}` : ""}`);

export const fetchProject = (id: string) =>
  customFetch<unknown>(`/api/projects/${id}`);

export const createProject = (data: Record<string, unknown>) =>
  customFetch<unknown>("/api/projects", { method: "POST", body: JSON.stringify(data) });

export const updateProject = (id: string, data: Record<string, unknown>) =>
  customFetch<unknown>(`/api/projects/${id}`, { method: "PATCH", body: JSON.stringify(data) });

export const deleteProject = (id: string) =>
  customFetch<unknown>(`/api/projects/${id}`, { method: "DELETE" });

export const fetchProjectTasks = (projectId: string, params?: Record<string, string>) =>
  customFetch<unknown>(`/api/projects/${projectId}/tasks${params ? `?${new URLSearchParams(params)}` : ""}`);

export const createTask = (projectId: string, data: Record<string, unknown>) =>
  customFetch<unknown>(`/api/projects/${projectId}/tasks`, { method: "POST", body: JSON.stringify(data) });

export const updateTask = (taskId: string, data: Record<string, unknown>) =>
  customFetch<unknown>(`/api/projects/tasks/${taskId}`, { method: "PATCH", body: JSON.stringify(data) });

export const deleteTask = (taskId: string) =>
  customFetch<unknown>(`/api/projects/tasks/${taskId}`, { method: "DELETE" });

export const fetchMyTasks = () =>
  customFetch<unknown>("/api/projects/tasks?assignedToMe=true");

export const fetchMilestones = (projectId: string) =>
  customFetch<unknown>(`/api/projects/${projectId}/milestones`);

export const createMilestone = (projectId: string, data: Record<string, unknown>) =>
  customFetch<unknown>(`/api/projects/${projectId}/milestones`, { method: "POST", body: JSON.stringify(data) });

export const completeMilestone = (projectId: string, milestoneId: string) =>
  customFetch<unknown>(`/api/projects/${projectId}/milestones/${milestoneId}/complete`, { method: "PUT" });

export const deleteMilestone = (projectId: string, milestoneId: string) =>
  customFetch<unknown>(`/api/projects/${projectId}/milestones/${milestoneId}`, { method: "DELETE" });

export const fetchProjectTeam = (projectId: string) =>
  customFetch<unknown>(`/api/projects/${projectId}/team`);

export const addTeamMember = (projectId: string, data: { userId: string; role?: string }) =>
  customFetch<unknown>(`/api/projects/${projectId}/team`, { method: "POST", body: JSON.stringify(data) });

export const removeTeamMember = (projectId: string, memberId: string) =>
  customFetch<unknown>(`/api/projects/${projectId}/team/${memberId}`, { method: "DELETE" });

export const fetchUsers = () =>
  customFetch<unknown>("/api/users");

export const fetchProfitability = (projectId: string) =>
  customFetch<unknown>(`/api/projects/${projectId}/profitability`);

export const fetchProjectBudget = (projectId: string) =>
  customFetch<unknown>(`/api/projects/${projectId}/budget`);

export const upsertProjectBudget = (projectId: string, data: Record<string, unknown>) =>
  customFetch<unknown>(`/api/projects/${projectId}/budget`, { method: "PUT", body: JSON.stringify(data) });

export const fetchCostEntries = (projectId: string) =>
  customFetch<unknown>(`/api/projects/${projectId}/cost-entries`);

export const createCostEntry = (projectId: string, data: Record<string, unknown>) =>
  customFetch<unknown>(`/api/projects/${projectId}/cost-entries`, { method: "POST", body: JSON.stringify(data) });

export const deleteCostEntry = (projectId: string, entryId: string) =>
  customFetch<unknown>(`/api/projects/${projectId}/cost-entries/${entryId}`, { method: "DELETE" });

export const fetchGantt = (projectId: string) =>
  customFetch<unknown>(`/api/projects/${projectId}/gantt`);

export const fetchResourceAssignments = (week?: string) =>
  customFetch<unknown>(`/api/projects/resources/assignments${week ? `?week=${week}` : ""}`);

export const fetchTimeLogs = (taskId: string) =>
  customFetch<unknown>(`/api/projects/tasks/${taskId}/time-logs`);

export const createTimeLog = (taskId: string, data: { hours: number; description?: string; loggedAt?: string }) =>
  customFetch<unknown>(`/api/projects/tasks/${taskId}/time-logs`, { method: "POST", body: JSON.stringify(data) });

export const fetchTemplates = () =>
  customFetch<unknown>("/api/projects/templates");

export const createFromTemplate = (data: { templateId: string; name: string; managerId?: string; startDate?: string }) =>
  customFetch<unknown>("/api/projects/from-template", { method: "POST", body: JSON.stringify(data) });
