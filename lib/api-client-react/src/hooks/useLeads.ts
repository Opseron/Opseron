/**
 * Shared React Query hooks for lead-service.
 * All frontend modules should import from here instead of making raw fetch/axios calls.
 */
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import type { UseQueryOptions, UseMutationOptions } from "@tanstack/react-query";
import { customFetch } from "../custom-fetch";

// ─── Query key factories ──────────────────────────────────────────────────────

export const leadsKeys = {
  all:              ()                    => ["leads"] as const,
  list:             (p?: Record<string, string>) => ["leads", "list", p] as const,
  detail:           (id: string)          => ["leads", "detail", id] as const,
  activities:       (id: string)          => ["leads", "activities", id] as const,
  files:            (id: string)          => ["leads", "files", id] as const,
  scoreHistory:     (id: string)          => ["leads", "score-history", id] as const,
  fieldHistory:     (id: string)          => ["leads", "field-history", id] as const,
  assignmentRules:  ()                    => ["leads", "assignment-rules"] as const,
  conversions:      ()                    => ["leads", "conversions"] as const,
  scoringRules:     ()                    => ["leads", "scoring-rules"] as const,
  duplicates:       ()                    => ["leads", "duplicates"] as const,
  pipeline:         ()                    => ["leads", "pipeline"] as const,
  forecast:         ()                    => ["leads", "forecast"] as const,
  winLoss:          (p?: Record<string, string>) => ["leads", "win-loss", p] as const,
  forecastManager:  (w: string)           => ["leads", "forecast-manager", w] as const,
};

export const opportunitiesKeys = {
  all:          ()                    => ["opportunities"] as const,
  list:         (p?: Record<string, string>) => ["opportunities", "list", p] as const,
  detail:       (id: string)          => ["opportunities", "detail", id] as const,
  riskScore:    (id: string)          => ["opportunities", "risk-score", id] as const,
  nextAction:   (id: string)          => ["opportunities", "next-action", id] as const,
  contacts:     (id: string)          => ["opportunities", "contacts", id] as const,
  team:         (id: string)          => ["opportunities", "team", id] as const,
  stageHistory: (id: string)          => ["opportunities", "stage-history", id] as const,
  activities:   (id: string)          => ["opportunities", "activities", id] as const,
  files:        (id: string)          => ["opportunities", "files", id] as const,
  forecast:     ()                    => ["opportunities", "forecast"] as const,
};

// ─── Leads hooks ──────────────────────────────────────────────────────────────

export function useLeads(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({
    queryKey: leadsKeys.list(params),
    queryFn: () => customFetch<unknown>(`/api/leads${params ? `?${new URLSearchParams(params)}` : ""}`),
    ...(options as object),
  });
}

export function useLead(id: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: leadsKeys.detail(id),
    queryFn: () => customFetch<unknown>(`/api/leads/${id}`),
    enabled: !!id,
    ...(options as object),
  });
}

export function useCreateLead(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>("/api/leads", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: leadsKeys.all() }),
    ...(options as object),
  });
}

export function useUpdateLead(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: ({ id, ...data }: { id: string } & Record<string, unknown>) =>
      customFetch<unknown>(`/api/leads/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
    onSuccess: (_data, variables) => {
      qc.invalidateQueries({ queryKey: leadsKeys.all() });
      if (variables?.id) qc.invalidateQueries({ queryKey: leadsKeys.detail(variables.id) });
    },
    ...(options as object),
  });
}

export function useDeleteLead(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (id: string) => customFetch<unknown>(`/api/leads/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: leadsKeys.all() }),
    ...(options as object),
  });
}

export function useConvertLead(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (input: string | ({ id: string } & Record<string, unknown>)) => {
      const id = typeof input === "string" ? input : input.id;
      const body = typeof input === "string" ? undefined : JSON.stringify(Object.fromEntries(Object.entries(input).filter(([key]) => key !== "id")));
      return customFetch<unknown>(`/api/leads/${id}/convert`, { method: "POST", ...(body ? { body } : {}) });
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: leadsKeys.all() }),
    ...(options as object),
  });
}

export function useLeadConversions(options?: UseQueryOptions) {
  return useQuery({
    queryKey: leadsKeys.conversions(),
    queryFn: () => customFetch<unknown>("/api/leads/conversions"),
    ...(options as object),
  });
}

export function useLeadScoringRules(options?: UseQueryOptions) {
  return useQuery({
    queryKey: leadsKeys.scoringRules(),
    queryFn: () => customFetch<unknown>("/api/leads/scoring-rules"),
    ...(options as object),
  });
}

export function useCreateLeadScoringRule(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (data: Record<string, unknown>) => customFetch<unknown>("/api/leads/scoring-rules", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: leadsKeys.scoringRules() }),
    ...(options as object),
  });
}

export function useBulkUpdateLeads(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (data: { ids: string[]; action: string; value?: string }) =>
      customFetch<unknown>("/api/leads/bulk", { method: "PATCH", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: leadsKeys.all() }),
    ...(options as object),
  });
}

export function useLeadActivities(id: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: leadsKeys.activities(id),
    queryFn: () => customFetch<unknown>(`/api/leads/${id}/activities`),
    enabled: !!id,
    ...(options as object),
  });
}

export function useLeadFiles(id: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: leadsKeys.files(id),
    queryFn: () => customFetch<unknown>(`/api/leads/${id}/files`),
    enabled: !!id,
    ...(options as object),
  });
}

export function useLeadScoreHistory(id: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: leadsKeys.scoreHistory(id),
    queryFn: () => customFetch<unknown>(`/api/leads/${id}/score-history`),
    enabled: !!id,
    ...(options as object),
  });
}

export function useLeadFieldHistory(id: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: leadsKeys.fieldHistory(id),
    queryFn: () => customFetch<unknown>(`/api/leads/${id}/history`),
    enabled: !!id,
    ...(options as object),
  });
}

export function useLeadAssignmentRules(options?: UseQueryOptions) {
  return useQuery({
    queryKey: leadsKeys.assignmentRules(),
    queryFn: () => customFetch<unknown>("/api/leads/assignment-rules"),
    ...(options as object),
  });
}

export function useLeadDuplicates(options?: UseQueryOptions) {
  return useQuery({
    queryKey: leadsKeys.duplicates(),
    queryFn: () => customFetch<unknown>("/api/leads/duplicates"),
    ...(options as object),
  });
}

export function useMergeLeads(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (data: { primaryId: string; duplicateId: string; fieldChoices: Record<string, string> }) =>
      customFetch<unknown>("/api/leads/merge", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: leadsKeys.all() });
      qc.invalidateQueries({ queryKey: leadsKeys.duplicates() });
    },
    ...(options as object),
  });
}

export function useImportLeads(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (data: { rows: Record<string, string>[]; fieldMapping: Record<string, string> }) =>
      customFetch<unknown>("/api/leads/import", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: leadsKeys.all() }),
    ...(options as object),
  });
}

export function useLeadPipelineKanban(options?: UseQueryOptions) {
  return useQuery({
    queryKey: leadsKeys.pipeline(),
    queryFn: () => customFetch<unknown>("/api/leads/pipeline/kanban"),
    ...(options as object),
  });
}

export function useLeadForecast(options?: UseQueryOptions) {
  return useQuery({
    queryKey: leadsKeys.forecast(),
    queryFn: () => customFetch<unknown>("/api/leads/forecast"),
    ...(options as object),
  });
}

export function useLeadWinLoss(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({
    queryKey: leadsKeys.winLoss(params),
    queryFn: () => customFetch<unknown>(`/api/leads/opportunities/win-loss${params ? `?${new URLSearchParams(params)}` : ""}`),
    ...(options as object),
  });
}

export function useLeadForecastManager(window: "3m" | "6m", options?: UseQueryOptions) {
  return useQuery({
    queryKey: leadsKeys.forecastManager(window),
    queryFn: () => customFetch<unknown>(`/api/leads/opportunities/forecast-manager?window=${window}`),
    ...(options as object),
  });
}

// ─── Opportunities hooks ──────────────────────────────────────────────────────

export function useOpportunities(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({
    queryKey: opportunitiesKeys.list(params),
    queryFn: () => customFetch<unknown>(`/api/leads/opportunities${params ? `?${new URLSearchParams(params)}` : ""}`),
    ...(options as object),
  });
}

export function useOpportunity(id: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: opportunitiesKeys.detail(id),
    queryFn: () => customFetch<unknown>(`/api/leads/opportunities/${id}`),
    enabled: !!id,
    ...(options as object),
  });
}

export function useCreateOpportunity(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>("/api/leads/opportunities", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: opportunitiesKeys.all() }),
    ...(options as object),
  });
}

export function useUpdateOpportunity(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: ({ id, ...data }: { id: string } & Record<string, unknown>) =>
      customFetch<unknown>(`/api/leads/opportunities/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: opportunitiesKeys.all() }),
    ...(options as object),
  });
}

export function useOpportunityRiskScore(id: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: opportunitiesKeys.riskScore(id),
    queryFn: () => customFetch<unknown>(`/api/leads/opportunities/${id}/risk-score`),
    enabled: !!id,
    ...(options as object),
  });
}

export function useOpportunityNextAction(id: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: opportunitiesKeys.nextAction(id),
    queryFn: () => customFetch<unknown>(`/api/leads/opportunities/${id}/next-action`),
    enabled: !!id,
    ...(options as object),
  });
}

export function useOpportunityContacts(id: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: opportunitiesKeys.contacts(id),
    queryFn: () => customFetch<unknown>(`/api/leads/opportunities/${id}/contacts`),
    enabled: !!id,
    ...(options as object),
  });
}

export function useOpportunityTeam(id: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: opportunitiesKeys.team(id),
    queryFn: () => customFetch<unknown>(`/api/leads/opportunities/${id}/team`),
    enabled: !!id,
    ...(options as object),
  });
}

export function useOpportunityStageHistory(id: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: opportunitiesKeys.stageHistory(id),
    queryFn: () => customFetch<unknown>(`/api/leads/opportunities/${id}/stage-history`),
    enabled: !!id,
    ...(options as object),
  });
}

export function useOpportunityActivities(id: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: opportunitiesKeys.activities(id),
    queryFn: () => customFetch<unknown>(`/api/leads/opportunities/${id}/activities`),
    enabled: !!id,
    ...(options as object),
  });
}

export function useOpportunityFiles(id: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: opportunitiesKeys.files(id),
    queryFn: () => customFetch<unknown>(`/api/leads/opportunities/${id}/files`),
    enabled: !!id,
    ...(options as object),
  });
}

export function useOpportunitiesForecast(options?: UseQueryOptions) {
  return useQuery({
    queryKey: opportunitiesKeys.forecast(),
    queryFn: () => customFetch<unknown>("/api/leads/opportunities/forecast"),
    ...(options as object),
  });
}

