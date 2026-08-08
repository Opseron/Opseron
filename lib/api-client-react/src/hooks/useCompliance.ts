/**
 * Shared React Query hooks for compliance-service.
 */
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import type { UseQueryOptions, UseMutationOptions } from "@tanstack/react-query";
import { customFetch } from "../custom-fetch";

export const complianceKeys = {
  dsarRequests:    (p?: Record<string, string>) => ["compliance-dsar", p] as const,
  dsarRequest:     (id: string)                 => ["compliance-dsar", "detail", id] as const,
  erasureRequests: (p?: Record<string, string>) => ["compliance-erasure", p] as const,
  erasureRequest:  (id: string)                 => ["compliance-erasure", "detail", id] as const,
  riskAssessments: (p?: Record<string, string>) => ["compliance-risks", p] as const,
  riskAssessment:  (id: string)                 => ["compliance-risks", "detail", id] as const,
  consentRecords:  (p?: Record<string, string>) => ["compliance-consent", p] as const,
  checklists:      (p?: Record<string, string>) => ["compliance-checklists", p] as const,
  checklist:       (id: string)                 => ["compliance-checklists", "detail", id] as const,
};

// ─── DSAR hooks ───────────────────────────────────────────────────────────────

export function useDsarRequests(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({
    queryKey: complianceKeys.dsarRequests(params),
    queryFn: () => customFetch<unknown>(`/api/compliance/dsar-requests${params ? `?${new URLSearchParams(params)}` : ""}`),
    ...(options as object),
  });
}

export function useDsarRequest(id: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: complianceKeys.dsarRequest(id),
    queryFn: () => customFetch<unknown>(`/api/compliance/dsar-requests/${id}`),
    enabled: !!id,
    ...(options as object),
  });
}

export function useCreateDsarRequest(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>("/api/compliance/dsar-requests", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: complianceKeys.dsarRequests() }),
    ...(options as object),
  });
}

export function useUpdateDsarRequest(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: ({ id, ...data }: { id: string } & Record<string, unknown>) =>
      customFetch<unknown>(`/api/compliance/dsar-requests/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: complianceKeys.dsarRequests() }),
    ...(options as object),
  });
}

// ─── Erasure Requests hooks ───────────────────────────────────────────────────

export function useErasureRequests(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({
    queryKey: complianceKeys.erasureRequests(params),
    queryFn: () => customFetch<unknown>(`/api/compliance/erasure-requests${params ? `?${new URLSearchParams(params)}` : ""}`),
    ...(options as object),
  });
}

export function useErasureRequest(id: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: complianceKeys.erasureRequest(id),
    queryFn: () => customFetch<unknown>(`/api/compliance/erasure-requests/${id}`),
    enabled: !!id,
    ...(options as object),
  });
}

export function useCreateErasureRequest(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>("/api/compliance/erasure-requests", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: complianceKeys.erasureRequests() }),
    ...(options as object),
  });
}

export function useUpdateErasureRequest(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: ({ id, ...data }: { id: string } & Record<string, unknown>) =>
      customFetch<unknown>(`/api/compliance/erasure-requests/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: complianceKeys.erasureRequests() }),
    ...(options as object),
  });
}

export function useDeleteErasureRequest(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (id: string) => customFetch<unknown>(`/api/compliance/erasure-requests/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: complianceKeys.erasureRequests() }),
    ...(options as object),
  });
}

// ─── Risk Assessments hooks ───────────────────────────────────────────────────

export function useRiskAssessments(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({
    queryKey: complianceKeys.riskAssessments(params),
    queryFn: () => customFetch<unknown>(`/api/compliance/risk-assessments${params ? `?${new URLSearchParams(params)}` : ""}`),
    ...(options as object),
  });
}

export function useRiskAssessment(id: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: complianceKeys.riskAssessment(id),
    queryFn: () => customFetch<unknown>(`/api/compliance/risk-assessments/${id}`),
    enabled: !!id,
    ...(options as object),
  });
}

export function useCreateRiskAssessment(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>("/api/compliance/risk-assessments", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: complianceKeys.riskAssessments() }),
    ...(options as object),
  });
}

export function useUpdateRiskAssessment(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: ({ id, ...data }: { id: string } & Record<string, unknown>) =>
      customFetch<unknown>(`/api/compliance/risk-assessments/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: complianceKeys.riskAssessments() }),
    ...(options as object),
  });
}

export function useDeleteRiskAssessment(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (id: string) => customFetch<unknown>(`/api/compliance/risk-assessments/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: complianceKeys.riskAssessments() }),
    ...(options as object),
  });
}

// ─── Consent Records hooks ────────────────────────────────────────────────────

export function useConsentRecords(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({
    queryKey: complianceKeys.consentRecords(params),
    queryFn: () => customFetch<unknown>(`/api/compliance/consent-records${params ? `?${new URLSearchParams(params)}` : ""}`),
    ...(options as object),
  });
}

export function useCreateConsentRecord(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>("/api/compliance/consent-records", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: complianceKeys.consentRecords() }),
    ...(options as object),
  });
}

export function useDeleteConsentRecord(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (id: string) => customFetch<unknown>(`/api/compliance/consent-records/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: complianceKeys.consentRecords() }),
    ...(options as object),
  });
}

// ─── Checklists hooks ─────────────────────────────────────────────────────────

export function useComplianceChecklists(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({
    queryKey: complianceKeys.checklists(params),
    queryFn: () => customFetch<unknown>(`/api/compliance/checklists${params ? `?${new URLSearchParams(params)}` : ""}`),
    ...(options as object),
  });
}

export function useComplianceChecklist(id: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: complianceKeys.checklist(id),
    queryFn: () => customFetch<unknown>(`/api/compliance/checklists/${id}`),
    enabled: !!id,
    ...(options as object),
  });
}

export function useCreateComplianceChecklist(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>("/api/compliance/checklists", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: complianceKeys.checklists() }),
    ...(options as object),
  });
}

export function useUpdateComplianceChecklist(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: ({ id, ...data }: { id: string } & Record<string, unknown>) =>
      customFetch<unknown>(`/api/compliance/checklists/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: complianceKeys.checklists() }),
    ...(options as object),
  });
}

export function useDeleteComplianceChecklist(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (id: string) => customFetch<unknown>(`/api/compliance/checklists/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: complianceKeys.checklists() }),
    ...(options as object),
  });
}
