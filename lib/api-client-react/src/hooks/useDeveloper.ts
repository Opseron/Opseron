/**
 * Shared React Query hooks for developer-service.
 */
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import type { UseQueryOptions, UseMutationOptions } from "@tanstack/react-query";
import { customFetch } from "../custom-fetch";

export const developerKeys = {
  apiKeys:    (p?: Record<string, string>) => ["developer-api-keys", p] as const,
  webhooks:   (p?: Record<string, string>) => ["developer-webhooks", p] as const,
  webhook:    (id: string)                 => ["developer-webhooks", "detail", id] as const,
  connectors: (p?: Record<string, string>) => ["developer-connectors", p] as const,
  connector:  (id: string)                 => ["developer-connectors", "detail", id] as const,
  plugins:    (p?: Record<string, string>) => ["developer-plugins", p] as const,
  plugin:     (id: string)                 => ["developer-plugins", "detail", id] as const,
  etlPipelines:(p?: Record<string, string>)=> ["developer-etl-pipelines", p] as const,
  eventStream:(p?: Record<string, string>) => ["developer-event-stream", p] as const,
};

// ─── API Keys hooks ───────────────────────────────────────────────────────────

export function useDeveloperApiKeys(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({
    queryKey: developerKeys.apiKeys(params),
    queryFn: () => customFetch<unknown>(`/api/developer/api-keys${params ? `?${new URLSearchParams(params)}` : ""}`),
    ...(options as object),
  });
}

export function useCreateDeveloperApiKey(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>("/api/developer/api-keys", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: developerKeys.apiKeys() }),
    ...(options as object),
  });
}

export function useRevokeDeveloperApiKey(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (id: string) => customFetch<unknown>(`/api/developer/api-keys/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: developerKeys.apiKeys() }),
    ...(options as object),
  });
}

// ─── Webhooks hooks ───────────────────────────────────────────────────────────

export function useDeveloperWebhooks(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({
    queryKey: developerKeys.webhooks(params),
    queryFn: () => customFetch<unknown>(`/api/developer/webhooks${params ? `?${new URLSearchParams(params)}` : ""}`),
    ...(options as object),
  });
}

export function useDeveloperWebhook(id: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: developerKeys.webhook(id),
    queryFn: () => customFetch<unknown>(`/api/developer/webhooks/${id}`),
    enabled: !!id,
    ...(options as object),
  });
}

export function useCreateDeveloperWebhook(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>("/api/developer/webhooks", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: developerKeys.webhooks() }),
    ...(options as object),
  });
}

export function useUpdateDeveloperWebhook(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: ({ id, ...data }: { id: string } & Record<string, unknown>) =>
      customFetch<unknown>(`/api/developer/webhooks/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: developerKeys.webhooks() }),
    ...(options as object),
  });
}

export function useDeleteDeveloperWebhook(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (id: string) => customFetch<unknown>(`/api/developer/webhooks/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: developerKeys.webhooks() }),
    ...(options as object),
  });
}

// ─── Connectors hooks ─────────────────────────────────────────────────────────

export function useDeveloperConnectors(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({
    queryKey: developerKeys.connectors(params),
    queryFn: () => customFetch<unknown>(`/api/developer/connectors${params ? `?${new URLSearchParams(params)}` : ""}`),
    ...(options as object),
  });
}

export function useDeveloperConnector(id: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: developerKeys.connector(id),
    queryFn: () => customFetch<unknown>(`/api/developer/connectors/${id}`),
    enabled: !!id,
    ...(options as object),
  });
}

export function useCreateDeveloperConnector(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>("/api/developer/connectors", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: developerKeys.connectors() }),
    ...(options as object),
  });
}

export function useUpdateDeveloperConnector(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: ({ id, ...data }: { id: string } & Record<string, unknown>) =>
      customFetch<unknown>(`/api/developer/connectors/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: developerKeys.connectors() }),
    ...(options as object),
  });
}

export function useDeleteDeveloperConnector(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (id: string) => customFetch<unknown>(`/api/developer/connectors/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: developerKeys.connectors() }),
    ...(options as object),
  });
}

// ─── Plugins hooks ────────────────────────────────────────────────────────────

export function useDeveloperPlugins(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({
    queryKey: developerKeys.plugins(params),
    queryFn: () => customFetch<unknown>(`/api/developer/plugins${params ? `?${new URLSearchParams(params)}` : ""}`),
    ...(options as object),
  });
}

export function useDeveloperPlugin(id: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: developerKeys.plugin(id),
    queryFn: () => customFetch<unknown>(`/api/developer/plugins/${id}`),
    enabled: !!id,
    ...(options as object),
  });
}

export function useInstallDeveloperPlugin(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>("/api/developer/plugins/install", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: developerKeys.plugins() }),
    ...(options as object),
  });
}

export function useUninstallDeveloperPlugin(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (id: string) => customFetch<unknown>(`/api/developer/plugins/${id}/uninstall`, { method: "POST" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: developerKeys.plugins() }),
    ...(options as object),
  });
}

// ─── ETL Pipelines hooks ──────────────────────────────────────────────────────

export function useDeveloperEtlPipelines(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({
    queryKey: developerKeys.etlPipelines(params),
    queryFn: () => customFetch<unknown>(`/api/developer/etl-pipelines${params ? `?${new URLSearchParams(params)}` : ""}`),
    ...(options as object),
  });
}

export function useCreateDeveloperEtlPipeline(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>("/api/developer/etl-pipelines", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: developerKeys.etlPipelines() }),
    ...(options as object),
  });
}

export function useUpdateDeveloperEtlPipeline(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: ({ id, ...data }: { id: string } & Record<string, unknown>) =>
      customFetch<unknown>(`/api/developer/etl-pipelines/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: developerKeys.etlPipelines() }),
    ...(options as object),
  });
}

export function useDeleteDeveloperEtlPipeline(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (id: string) => customFetch<unknown>(`/api/developer/etl-pipelines/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: developerKeys.etlPipelines() }),
    ...(options as object),
  });
}

// ─── Event Stream hooks ───────────────────────────────────────────────────────

export function useDeveloperEventStream(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({
    queryKey: developerKeys.eventStream(params),
    queryFn: () => customFetch<unknown>(`/api/developer/event-stream${params ? `?${new URLSearchParams(params)}` : ""}`),
    ...(options as object),
  });
}
