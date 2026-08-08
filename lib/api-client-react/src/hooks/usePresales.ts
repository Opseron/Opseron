/**
 * Shared React Query hooks for presales-service.
 */
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import type { UseQueryOptions, UseMutationOptions } from "@tanstack/react-query";
import { customFetch } from "../custom-fetch";

export const presalesKeys = {
  engagements:  (p?: Record<string, string>) => ["presales-engagements", p] as const,
  engagement:   (id: string)                 => ["presales-engagements", "detail", id] as const,
  demos:        (p?: Record<string, string>) => ["presales-demos", p] as const,
  proposals:    (p?: Record<string, string>) => ["presales-proposals", p] as const,
  technicalReqs:(p?: Record<string, string>) => ["presales-technical-reqs", p] as const,
  solutionComponents: (id: string) => ["presales-engagements", id, "solution-components"] as const,
  effortEstimates:    (id: string) => ["presales-engagements", id, "effort-estimates"] as const,
  proposalVersions:   (id: string) => ["presales-engagements", id, "proposal-versions"] as const,
  competitorAnalysis: (id: string) => ["presales-engagements", id, "competitor-analysis"] as const,
  winThemes:          (id: string) => ["presales-engagements", id, "win-themes"] as const,
};

export function usePresalesEngagements(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({
    queryKey: presalesKeys.engagements(params),
    queryFn: () => customFetch<unknown>(`/api/presales/engagements${params ? `?${new URLSearchParams(params)}` : ""}`),
    ...(options as object),
  });
}

export function usePresalesEngagement(id: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: presalesKeys.engagement(id),
    queryFn: () => customFetch<unknown>(`/api/presales/engagements/${id}`),
    enabled: !!id,
    ...(options as object),
  });
}

export function useCreatePresalesEngagement(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>("/api/presales/engagements", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: presalesKeys.engagements() }),
    ...(options as object),
  });
}

export function useUpdatePresalesEngagement(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: ({ id, ...data }: { id: string } & Record<string, unknown>) =>
      customFetch<unknown>(`/api/presales/engagements/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: presalesKeys.engagements() }),
    ...(options as object),
  });
}

export function usePresalesDemos(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({
    queryKey: presalesKeys.demos(params),
    queryFn: () => customFetch<unknown>(`/api/presales/demos${params ? `?${new URLSearchParams(params)}` : ""}`),
    ...(options as object),
  });
}

export function usePresalesProposals(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({
    queryKey: presalesKeys.proposals(params),
    queryFn: () => customFetch<unknown>(`/api/presales/proposals${params ? `?${new URLSearchParams(params)}` : ""}`),
    ...(options as object),
  });
}

export function usePresalesTechnicalRequirements(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({
    queryKey: presalesKeys.technicalReqs(params),
    queryFn: () => customFetch<unknown>(`/api/presales/technical-requirements${params ? `?${new URLSearchParams(params)}` : ""}`),
    ...(options as object),
  });
}

function usePresalesEngagementChild(id: string, child: string, queryKey: readonly unknown[], options?: UseQueryOptions) {
  return useQuery({ queryKey, queryFn: () => customFetch<unknown>(`/api/presales/engagements/${id}/${child}`), enabled: !!id, ...(options as object) });
}

export const usePresalesSolutionComponents = (id: string, options?: UseQueryOptions) => usePresalesEngagementChild(id, "solution-components", presalesKeys.solutionComponents(id), options);
export const usePresalesEffortEstimates = (id: string, options?: UseQueryOptions) => usePresalesEngagementChild(id, "effort-estimates", presalesKeys.effortEstimates(id), options);
export const usePresalesProposalVersions = (id: string, options?: UseQueryOptions) => usePresalesEngagementChild(id, "proposal-versions", presalesKeys.proposalVersions(id), options);
export const usePresalesCompetitorAnalysis = (id: string, options?: UseQueryOptions) => usePresalesEngagementChild(id, "competitor-analysis", presalesKeys.competitorAnalysis(id), options);
export const usePresalesWinThemes = (id: string, options?: UseQueryOptions) => usePresalesEngagementChild(id, "win-themes", presalesKeys.winThemes(id), options);

export function useCreatePresalesEngagementChild(child: "solution-components" | "effort-estimates" | "proposal-versions" | "competitor-analysis" | "win-themes", options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: ({ engagementId, ...data }: { engagementId: string } & Record<string, unknown>) => customFetch<unknown>(`/api/presales/engagements/${engagementId}/${child}`, { method: "POST", body: JSON.stringify(data) }),
    onSuccess: (_data: unknown, vars: unknown) => qc.invalidateQueries({ queryKey: presalesKeys.engagement((vars as { engagementId: string }).engagementId) }),
    ...(options as object),
  });
}

export function useDeletePresalesEngagement(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, string>({
    mutationFn: (id: string) =>
      customFetch<unknown>(`/api/presales/engagements/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: presalesKeys.engagements() }),
    ...(options as object),
  });
}

export function useDeletePresalesDemo(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, string>({
    mutationFn: (id: string) =>
      customFetch<unknown>(`/api/presales/demos/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: presalesKeys.demos() }),
    ...(options as object),
  });
}

export function useDeletePresalesProposal(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, string>({
    mutationFn: (id: string) =>
      customFetch<unknown>(`/api/presales/proposals/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: presalesKeys.proposals() }),
    ...(options as object),
  });
}

export function useCreatePresalesTechnicalRequirement(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>("/api/presales/technical-requirements", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: presalesKeys.technicalReqs() }),
    ...(options as object),
  });
}

export function useUpdatePresalesTechnicalRequirement(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: ({ id, ...data }: { id: string } & Record<string, unknown>) =>
      customFetch<unknown>(`/api/presales/technical-requirements/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: presalesKeys.technicalReqs() }),
    ...(options as object),
  });
}

export function useDeletePresalesTechnicalRequirement(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, string>({
    mutationFn: (id: string) =>
      customFetch<unknown>(`/api/presales/technical-requirements/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: presalesKeys.technicalReqs() }),
    ...(options as object),
  });
}
