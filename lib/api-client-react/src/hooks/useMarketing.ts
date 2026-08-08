/**
 * Shared React Query hooks for marketing-service.
 */
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import type { UseQueryOptions, UseMutationOptions } from "@tanstack/react-query";
import { customFetch } from "../custom-fetch";

export const marketingKeys = {
  campaigns:    (p?: Record<string, string>) => ["marketing-campaigns", p] as const,
  campaign:     (id: string)                 => ["marketing-campaigns", "detail", id] as const,
  emailTemplates:(p?: Record<string, string>)=> ["marketing-email-templates", p] as const,
  automations:  (p?: Record<string, string>) => ["marketing-automations", p] as const,
  analytics:    (p?: Record<string, string>) => ["marketing-analytics", p] as const,
  attribution:  ()                           => ["marketing-attribution"] as const,
  leadScores:   (p?: Record<string, string>) => ["marketing-lead-scores", p] as const,
  audiences:    (p?: Record<string, string>) => ["marketing-audiences", p] as const,
};

export function useMarketingCampaigns(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({
    queryKey: marketingKeys.campaigns(params),
    queryFn: () => customFetch<unknown>(`/api/marketing/campaigns${params ? `?${new URLSearchParams(params)}` : ""}`),
    ...(options as object),
  });
}

export function useMarketingCampaign(id: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: marketingKeys.campaign(id),
    queryFn: () => customFetch<unknown>(`/api/marketing/campaigns/${id}`),
    enabled: !!id,
    ...(options as object),
  });
}

export function useCreateMarketingCampaign(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>("/api/marketing/campaigns", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: marketingKeys.campaigns() }),
    ...(options as object),
  });
}

export function useUpdateMarketingCampaign(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: ({ id, ...data }: { id: string } & Record<string, unknown>) =>
      customFetch<unknown>(`/api/marketing/campaigns/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: marketingKeys.campaigns() }),
    ...(options as object),
  });
}

export function useAddCampaignMember(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: ({ campaignId, ...data }: { campaignId: string } & Record<string, unknown>) =>
      customFetch<unknown>(`/api/marketing/campaigns/${campaignId}/members`, {
        method: "POST",
        body: JSON.stringify(data),
      }),
    onSuccess: (_data: unknown, vars: unknown) => {
      const { campaignId } = vars as { campaignId: string };
      qc.invalidateQueries({ queryKey: marketingKeys.campaign(campaignId) });
    },
    ...(options as object),
  });
}

export function useMarketingEmailTemplates(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({
    queryKey: marketingKeys.emailTemplates(params),
    queryFn: () => customFetch<unknown>(`/api/marketing/email-templates${params ? `?${new URLSearchParams(params)}` : ""}`),
    ...(options as object),
  });
}

export function useMarketingAutomations(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({
    queryKey: marketingKeys.automations(params),
    queryFn: () => customFetch<unknown>(`/api/marketing/automations${params ? `?${new URLSearchParams(params)}` : ""}`),
    ...(options as object),
  });
}

export function useCreateMarketingAutomation(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>("/api/marketing/automations", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: marketingKeys.automations() }),
    ...(options as object),
  });
}

export function useMarketingAnalytics(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({
    queryKey: marketingKeys.analytics(params),
    queryFn: () => customFetch<unknown>(`/api/marketing/analytics${params ? `?${new URLSearchParams(params)}` : ""}`),
    ...(options as object),
  });
}

export function useMarketingAttribution(options?: UseQueryOptions) {
  return useQuery({
    queryKey: marketingKeys.attribution(),
    queryFn: () => customFetch<unknown>("/api/marketing/attribution"),
    ...(options as object),
  });
}

export function useMarketingLeadScores(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({
    queryKey: marketingKeys.leadScores(params),
    queryFn: () => customFetch<unknown>(`/api/marketing/lead-scores${params ? `?${new URLSearchParams(params)}` : ""}`),
    ...(options as object),
  });
}

export function useComputeLeadScore(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>("/api/marketing/lead-scores/compute", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: marketingKeys.leadScores() }),
    ...(options as object),
  });
}

export function useMarketingAudiences(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({
    queryKey: marketingKeys.audiences(params),
    queryFn: () => customFetch<unknown>(`/api/marketing/audiences${params ? `?${new URLSearchParams(params)}` : ""}`),
    ...(options as object),
  });
}

export function useDeleteMarketingCampaign(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (id: string) =>
      customFetch<unknown>(`/api/marketing/campaigns/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: marketingKeys.campaigns() }),
    ...(options as object),
  });
}

export function useCreateMarketingEmailTemplate(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>("/api/marketing/email-templates", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: marketingKeys.emailTemplates() }),
    ...(options as object),
  });
}

export function useUpdateMarketingEmailTemplate(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: ({ id, ...data }: { id: string } & Record<string, unknown>) =>
      customFetch<unknown>(`/api/marketing/email-templates/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: marketingKeys.emailTemplates() }),
    ...(options as object),
  });
}

export function useDeleteMarketingEmailTemplate(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (id: string) =>
      customFetch<unknown>(`/api/marketing/email-templates/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: marketingKeys.emailTemplates() }),
    ...(options as object),
  });
}

export function useUpdateMarketingAutomation(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: ({ id, ...data }: { id: string } & Record<string, unknown>) =>
      customFetch<unknown>(`/api/marketing/automations/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: marketingKeys.automations() }),
    ...(options as object),
  });
}

export function useDeleteMarketingAutomation(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (id: string) =>
      customFetch<unknown>(`/api/marketing/automations/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: marketingKeys.automations() }),
    ...(options as object),
  });
}


