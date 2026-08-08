/**
 * Shared React Query hooks for config-service.
 */
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import type { UseQueryOptions, UseMutationOptions } from "@tanstack/react-query";
import { customFetch } from "../custom-fetch";

export const configKeys = {
  featureFlags:       (p?: Record<string, string>) => ["config-feature-flags", p] as const,
  featureFlag:        (key: string)                => ["config-feature-flags", "detail", key] as const,
  customObjects:      (p?: Record<string, string>) => ["config-custom-objects", p] as const,
  customObject:       (id: string)                 => ["config-custom-objects", "detail", id] as const,
  customObjectRecords:(schemaId: string)           => ["config-custom-object-records", schemaId] as const,
  forms:              (p?: Record<string, string>) => ["config-forms", p] as const,
  form:               (id: string)                 => ["config-forms", "detail", id] as const,
  approvalWorkflows:  (p?: Record<string, string>) => ["config-approval-workflows", p] as const,
  approvalWorkflow:   (id: string)                 => ["config-approval-workflows", "detail", id] as const,
  customFields:       (entityType: string)         => ["config-custom-fields", entityType] as const,
  scheduledJobs:      (p?: Record<string, string>) => ["config-scheduled-jobs", p] as const,
  scheduledJob:       (id: string)                 => ["config-scheduled-jobs", "detail", id] as const,
};

// ─── Feature Flags hooks ──────────────────────────────────────────────────────

export function useFeatureFlags(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({
    queryKey: configKeys.featureFlags(params),
    queryFn: () => customFetch<unknown>(`/api/config/feature-flags${params ? `?${new URLSearchParams(params)}` : ""}`),
    ...(options as object),
  });
}

export function useFeatureFlag(key: string, tenantId?: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: configKeys.featureFlag(key),
    queryFn: () => customFetch<unknown>(`/api/config/feature-flags/${key}${tenantId ? `?tenantId=${tenantId}` : ""}`),
    enabled: !!key,
    ...(options as object),
  });
}

export function useCreateFeatureFlag(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>("/api/config/feature-flags", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: configKeys.featureFlags() }),
    ...(options as object),
  });
}

export function useUpdateFeatureFlag(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: ({ key, ...data }: { key: string } & Record<string, unknown>) =>
      customFetch<unknown>(`/api/config/feature-flags/${key}`, { method: "PATCH", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: configKeys.featureFlags() }),
    ...(options as object),
  });
}

// ─── Custom Objects hooks ─────────────────────────────────────────────────────

export function useCustomObjectSchemas(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({
    queryKey: configKeys.customObjects(params),
    queryFn: () => customFetch<unknown>(`/api/config/custom-objects${params ? `?${new URLSearchParams(params)}` : ""}`),
    ...(options as object),
  });
}

export function useCustomObjectSchema(id: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: configKeys.customObject(id),
    queryFn: () => customFetch<unknown>(`/api/config/custom-objects/${id}`),
    enabled: !!id,
    ...(options as object),
  });
}

export function useCreateCustomObjectSchema(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>("/api/config/custom-objects", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: configKeys.customObjects() }),
    ...(options as object),
  });
}

export function useCustomObjectRecords(schemaId: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: configKeys.customObjectRecords(schemaId),
    queryFn: () => customFetch<unknown>(`/api/config/custom-objects/${schemaId}/records`),
    enabled: !!schemaId,
    ...(options as object),
  });
}

export function useCreateCustomObjectRecord(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: ({ schemaId, ...data }: { schemaId: string } & Record<string, unknown>) =>
      customFetch<unknown>(`/api/config/custom-objects/${schemaId}/records`, {
        method: "POST",
        body: JSON.stringify(data),
      }),
    onSuccess: (_data: unknown, vars: unknown) => {
      const { schemaId } = vars as { schemaId: string };
      qc.invalidateQueries({ queryKey: configKeys.customObjectRecords(schemaId) });
    },
    ...(options as object),
  });
}

// ─── Forms hooks ──────────────────────────────────────────────────────────────

export function useConfigForms(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({
    queryKey: configKeys.forms(params),
    queryFn: () => customFetch<unknown>(`/api/config/forms${params ? `?${new URLSearchParams(params)}` : ""}`),
    ...(options as object),
  });
}

export function useConfigForm(id: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: configKeys.form(id),
    queryFn: () => customFetch<unknown>(`/api/config/forms/${id}`),
    enabled: !!id,
    ...(options as object),
  });
}

export function useCreateConfigForm(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>("/api/config/forms", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: configKeys.forms() }),
    ...(options as object),
  });
}

export function useDeleteConfigForm(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (id: string) => customFetch<unknown>(`/api/config/forms/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: configKeys.forms() }),
    ...(options as object),
  });
}

// ─── Approval Workflows hooks ─────────────────────────────────────────────────

export function useApprovalWorkflows(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({
    queryKey: configKeys.approvalWorkflows(params),
    queryFn: () => customFetch<unknown>(`/api/config/approval-workflows${params ? `?${new URLSearchParams(params)}` : ""}`),
    ...(options as object),
  });
}

export function useApprovalWorkflow(id: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: configKeys.approvalWorkflow(id),
    queryFn: () => customFetch<unknown>(`/api/config/approval-workflows/${id}`),
    enabled: !!id,
    ...(options as object),
  });
}

export function useCreateApprovalWorkflow(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>("/api/config/approval-workflows", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: configKeys.approvalWorkflows() }),
    ...(options as object),
  });
}

// ─── Custom Fields hooks ──────────────────────────────────────────────────────

export function useCustomFields(entityType: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: configKeys.customFields(entityType),
    queryFn: () => customFetch<unknown>(`/api/config/custom-fields?entityType=${entityType}`),
    enabled: !!entityType,
    ...(options as object),
  });
}

export function useCreateCustomField(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>("/api/config/custom-fields", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: (_data: unknown, vars: unknown) => {
      const { entityType } = vars as { entityType?: string };
      if (entityType) qc.invalidateQueries({ queryKey: configKeys.customFields(entityType) });
    },
    ...(options as object),
  });
}

// ─── Scheduled Jobs hooks ─────────────────────────────────────────────────────

export function useScheduledJobs(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({
    queryKey: configKeys.scheduledJobs(params),
    queryFn: () => customFetch<unknown>(`/api/jobs${params ? `?${new URLSearchParams(params)}` : ""}`),
    ...(options as object),
  });
}

export function useScheduledJob(id: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: configKeys.scheduledJob(id),
    queryFn: () => customFetch<unknown>(`/api/jobs/${id}`),
    enabled: !!id,
    ...(options as object),
  });
}

export function useScheduleJob(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>("/api/jobs/schedule", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: configKeys.scheduledJobs() }),
    ...(options as object),
  });
}

export function useDeleteScheduledJob(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (id: string) => customFetch<unknown>(`/api/jobs/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: configKeys.scheduledJobs() }),
    ...(options as object),
  });
}

export function useRunScheduledJob(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (id: string) => customFetch<unknown>(`/api/jobs/${id}/run`, { method: "POST" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: configKeys.scheduledJobs() }),
    ...(options as object),
  });
}

// ─── Approval Workflow hooks (re-aliased from generated) ─────────────────────

export function useListApprovalWorkflows(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({
    queryKey: configKeys.approvalWorkflows(params),
    queryFn: () => customFetch<unknown>(`/api/config/approval-workflows${params ? `?${new URLSearchParams(params)}` : ""}`),
    ...(options as object),
  });
}

export function useListPendingApprovals(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({
    queryKey: ["config-pending-approvals", params],
    queryFn: () => customFetch<unknown>(`/api/config/approval-workflows/pending${params ? `?${new URLSearchParams(params)}` : ""}`),
    ...(options as object),
  });
}

export function useListCustomFields(entityType: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: configKeys.customFields(entityType),
    queryFn: () => customFetch<unknown>(`/api/config/custom-fields?entityType=${entityType}`),
    ...(options as object),
  });
}
