/**
 * Shared React Query hooks for cross-cutting services:
 * - user-service
 * - auth-service
 * - collab-service (activity feeds, timelines)
 * - file-service
 * - notification-service
 * - reports-service
 * - copilot-service
 * - workflow-service
 * - integration-service
 */
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import type { UseQueryOptions, UseMutationOptions } from "@tanstack/react-query";
import { customFetch } from "../custom-fetch";

// ─── User Service hooks ───────────────────────────────────────────────────────

export const userKeys = {
  all:         ()                    => ["users"] as const,
  list:        (p?: Record<string, string>) => ["users", "list", p] as const,
  detail:      (id: string)          => ["users", "detail", id] as const,
  preferences: (id: string)          => ["users", "preferences", id] as const,
  profile:     ()                    => ["users", "profile"] as const,
  roles:       ()                    => ["users", "roles"] as const,
  permissions: ()                    => ["users", "permissions"] as const,
};

export function useUsers(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({
    queryKey: userKeys.list(params),
    queryFn: () => customFetch<unknown>(`/api/users${params ? `?${new URLSearchParams(params)}` : ""}`),
    ...(options as object),
  });
}

export function useUser(id: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: userKeys.detail(id),
    queryFn: () => customFetch<unknown>(`/api/users/${id}`),
    enabled: !!id,
    ...(options as object),
  });
}

export function useUserProfile(options?: UseQueryOptions) {
  return useQuery({
    queryKey: userKeys.profile(),
    queryFn: () => customFetch<unknown>("/api/auth/me"),
    ...(options as object),
  });
}

export function useUpdateUserProfile(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>("/api/users/profile", { method: "PATCH", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: userKeys.profile() }),
    ...(options as object),
  });
}

export function useUserPreferences(id: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: userKeys.preferences(id),
    queryFn: () => customFetch<unknown>(`/api/users/${id}/preferences`),
    enabled: !!id,
    ...(options as object),
  });
}

export function useUpdateUserPreferences(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: ({ id, ...data }: { id: string } & Record<string, unknown>) =>
      customFetch<unknown>(`/api/users/${id}/preferences`, { method: "PATCH", body: JSON.stringify(data) }),
    onSuccess: (_data: unknown, vars: unknown) => {
      const { id } = vars as { id: string };
      qc.invalidateQueries({ queryKey: userKeys.preferences(id) });
    },
    ...(options as object),
  });
}

export function useUserRoles(options?: UseQueryOptions) {
  return useQuery({
    queryKey: userKeys.roles(),
    queryFn: () => customFetch<unknown>("/api/users/roles"),
    ...(options as object),
  });
}

export function useInviteUser(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>("/api/users/invite", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: userKeys.all() }),
    ...(options as object),
  });
}

// ─── Collab Service hooks (activity feeds, timelines) ────────────────────────

export const collabKeys = {
  activity:  (entityType: string, entityId: string) => ["collab-activity", entityType, entityId] as const,
  timeline:  (entityType: string, entityId: string) => ["collab-timeline", entityType, entityId] as const,
  favorites: ()                                      => ["collab-favorites"] as const,
};

export function useCollabActivity(entityType: string, entityId: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: collabKeys.activity(entityType, entityId),
    queryFn: () => customFetch<unknown>(`/api/collab/activity?entityType=${entityType}&entityId=${entityId}`),
    enabled: !!entityId,
    ...(options as object),
  });
}

export function useCollabTimeline(entityType: string, entityId: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: collabKeys.timeline(entityType, entityId),
    queryFn: () => customFetch<unknown>(`/api/collab/graph/timeline/${entityType}/${entityId}`),
    enabled: !!entityId,
    retry: false,
    ...(options as object),
  });
}

export function useAddFavorite(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>("/api/collab/favorites", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: collabKeys.favorites() }),
    ...(options as object),
  });
}

// ─── File Service hooks ───────────────────────────────────────────────────────

export const fileKeys = {
  list: (entityType: string, entityId: string) => ["files", entityType, entityId] as const,
};

export function useFiles(entityType: string, entityId: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: fileKeys.list(entityType, entityId),
    queryFn: () => customFetch<unknown>(`/api/files?entityType=${entityType}&entityId=${entityId}`),
    enabled: !!entityId,
    retry: false,
    ...(options as object),
  });
}

export function useUploadFile(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: ({ entityType, entityId, formData }: { entityType: string; entityId: string; formData: FormData }) =>
      customFetch<unknown>(`/api/files?entityType=${entityType}&entityId=${entityId}`, {
        method: "POST",
        body: formData,
      }),
    onSuccess: (_data: unknown, vars: unknown) => {
      const { entityType, entityId } = vars as { entityType: string; entityId: string };
      qc.invalidateQueries({ queryKey: fileKeys.list(entityType, entityId) });
    },
    ...(options as object),
  });
}

export function useDeleteFile(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: ({ fileId, entityType: _entityType, entityId: _entityId }: { fileId: string; entityType: string; entityId: string }) =>
      customFetch<unknown>(`/api/files/${fileId}`, { method: "DELETE" }),
    onSuccess: (_data: unknown, vars: unknown) => {
      const { entityType, entityId } = vars as { entityType: string; entityId: string };
      qc.invalidateQueries({ queryKey: fileKeys.list(entityType, entityId) });
    },
    ...(options as object),
  });
}

// ─── Notification Service hooks ───────────────────────────────────────────────

export const notificationKeys = {
  list:        (p?: Record<string, string>) => ["notifications", p] as const,
  unreadCount: ()                           => ["notifications", "unread-count"] as const,
  preferences: (userId: string)             => ["notification-preferences", userId] as const,
};

export function useNotifications(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({
    queryKey: notificationKeys.list(params),
    queryFn: () => customFetch<unknown>(`/api/notifications${params ? `?${new URLSearchParams(params)}` : ""}`),
    ...(options as object),
  });
}

export function useNotificationUnreadCount(options?: UseQueryOptions) {
  return useQuery({
    queryKey: notificationKeys.unreadCount(),
    queryFn: () => customFetch<unknown>("/api/notifications/unread-count"),
    ...(options as object),
  });
}

export function useMarkNotificationRead(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (id: string) =>
      customFetch<unknown>(`/api/notifications/${id}/read`, { method: "PATCH" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: notificationKeys.list() });
      qc.invalidateQueries({ queryKey: notificationKeys.unreadCount() });
    },
    ...(options as object),
  });
}

export function useMarkAllNotificationsRead(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: () => customFetch<unknown>("/api/notifications/read-all", { method: "PATCH" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: notificationKeys.list() });
      qc.invalidateQueries({ queryKey: notificationKeys.unreadCount() });
    },
    ...(options as object),
  });
}

// ─── Reports Service hooks ────────────────────────────────────────────────────

export const reportsKeys = {
  list:      (p?: Record<string, string>) => ["reports", p] as const,
  detail:    (id: string)                 => ["reports", "detail", id] as const,
  scheduled: ()                           => ["reports", "scheduled"] as const,
};

export function useReports(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({
    queryKey: reportsKeys.list(params),
    queryFn: () => customFetch<unknown>(`/api/reports${params ? `?${new URLSearchParams(params)}` : ""}`),
    ...(options as object),
  });
}

export function useReport(id: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: reportsKeys.detail(id),
    queryFn: () => customFetch<unknown>(`/api/reports/${id}`),
    enabled: !!id,
    ...(options as object),
  });
}

export function useRunReport(options?: UseMutationOptions) {
  return useMutation<unknown, Error, any>({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>("/api/reports/run", { method: "POST", body: JSON.stringify(data) }),
    ...(options as object),
  });
}

// ─── Workflow Service hooks ───────────────────────────────────────────────────

export const workflowKeys = {
  list:       (p?: Record<string, string>) => ["workflows", p] as const,
  detail:     (id: string)                 => ["workflows", "detail", id] as const,
  runs:       (id: string)                 => ["workflows", "runs", id] as const,
  runHistory: (p?: Record<string, string>) => ["workflow-run-history", p] as const,
};

export function useWorkflows(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({
    queryKey: workflowKeys.list(params),
    queryFn: () => customFetch<unknown>(`/api/workflows${params ? `?${new URLSearchParams(params)}` : ""}`),
    ...(options as object),
  });
}

export function useWorkflow(id: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: workflowKeys.detail(id),
    queryFn: () => customFetch<unknown>(`/api/workflows/${id}`),
    enabled: !!id,
    ...(options as object),
  });
}

export function useCreateWorkflow(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>("/api/workflows", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: workflowKeys.list() }),
    ...(options as object),
  });
}

export function useUpdateWorkflow(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: ({ id, ...data }: { id: string } & Record<string, unknown>) =>
      customFetch<unknown>(`/api/workflows/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: workflowKeys.list() }),
    ...(options as object),
  });
}

export function useDeleteWorkflow(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (id: string) => customFetch<unknown>(`/api/workflows/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: workflowKeys.list() }),
    ...(options as object),
  });
}

export function useTriggerWorkflow(options?: UseMutationOptions) {
  return useMutation<unknown, Error, any>({
    mutationFn: ({ id, ...data }: { id: string } & Record<string, unknown>) =>
      customFetch<unknown>(`/api/workflows/${id}/trigger`, { method: "POST", body: JSON.stringify(data) }),
    ...(options as object),
  });
}

export function useWorkflowRunHistory(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({
    queryKey: workflowKeys.runHistory(params),
    queryFn: () => customFetch<unknown>(`/api/workflows/runs${params ? `?${new URLSearchParams(params)}` : ""}`),
    ...(options as object),
  });
}

// ─── Global Search hook ───────────────────────────────────────────────────────

export function useGlobalSearch(q: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: ["global-search", q],
    queryFn: () => customFetch<unknown>(`/api/search?q=${encodeURIComponent(q)}`),
    enabled: q.length > 1,
    ...(options as object),
  });
}
