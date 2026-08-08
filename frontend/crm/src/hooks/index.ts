/**
 * Re-exports all CRM hooks from the shared API client.
 * No raw fetch/axios calls — all data fetching goes through @workspace/api-client-react.
 */
export {
  // Query key factories
  crmAccountsKeys,
  crmContactsKeys,
  crmActivitiesKeys,

  // CRM Accounts hooks
  useCrmAccounts,
  useCrmAccount,
  useCreateCrmAccount,
  useUpdateCrmAccount,
  useDeleteCrmAccount,
  useCrmAccountHealthScore,
  useComputeCrmAccountHealth,
  useCrmAccountMetrics,
  useCrmAccountContacts,
  useCrmAccountOpportunities,
  useCrmAccountOrders,
  useCrmAccountTickets,
  useCrmAccountInvoices,
  useCrmAccountProjects,
  useCrmAccountServiceOrders,
  useCrmAccountTimeline,
  useCrmAccountFiles,

  // CRM Contacts hooks
  useCrmContacts,
  useCrmContact,
  useCreateCrmContact,
  useUpdateCrmContact,
  useDeleteCrmContact,
  useCrmContactAccounts,
  useCrmContactTimeline,

  // CRM Activities hooks
  useCrmActivities,
  useCreateCrmActivity,
  useUpdateCrmActivity,
  useDeleteCrmActivity,

  // CRM misc hooks
  useCrmSegments,
  useCrmTerritories,
  useCrmPlaybooks,
  useCrmNpsSurveys,
  useCrmDuplicates,
  useCrmAiRecommendations,
} from "@workspace/api-client-react";

// ─── Module-specific hooks with toast notifications ───────────────────────────

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { isUuid } from "@shared/lib/isUuid";
import { customFetch, crmAccountsKeys, crmContactsKeys, getListCrmAccountsQueryKey } from "@workspace/api-client-react";

export function useCrmPipeline(params?: Record<string, string>) {
  return useQuery({
    queryKey: ["crm-pipeline", params],
    queryFn: () => customFetch<unknown>(`/api/leads/opportunities${params ? `?${new URLSearchParams(params)}` : ""}`),
  });
}

export function useCrmPipelineSummary() {
  return useQuery({
    queryKey: ["crm-pipeline-summary"],
    queryFn: () => customFetch<{
      totalPipelineValue: number;
      weightedPipelineValue: number;
      avgDealSize: number;
      avgCycleTimeDays: number;
    }>("/api/crm/accounts/pipeline/summary"),
  });
}

export function useUpdateOpportunityStage() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, stage }: { id: string; stage: string }) =>
      customFetch<unknown>(`/api/leads/opportunities/${id}`, { method: "PATCH", body: JSON.stringify({ stage }) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["crm-pipeline"] }),
    onError: () => toast.error("Failed to update stage"),
  });
}

export function useCrmNpsSummary() {
  return useQuery({
    queryKey: ["crm-nps-summary"],
    queryFn: () => customFetch<unknown>("/api/crm/nps-surveys/summary"),
  });
}

export function useSendCrmNpsSurvey() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>("/api/crm/nps-surveys", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["crm-nps-surveys"] });
      void qc.invalidateQueries({ queryKey: ["crm-nps-summary"] });
      toast.success("Survey sent");
    },
    onError: () => toast.error("Failed to send survey"),
  });
}

export function useCrmAccountDuplicates() {
  return useQuery({
    queryKey: ["crm-account-duplicates"],
    queryFn: () => customFetch<unknown>("/api/crm/accounts/duplicates"),
  });
}

export function useCrmContactDuplicates() {
  return useQuery({
    queryKey: ["crm-contact-duplicates"],
    queryFn: () => customFetch<unknown>("/api/crm/contacts/duplicates"),
  });
}

export function useMergeCrmAccounts() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: { primaryId: string; duplicateId: string; fieldChoices: Record<string, string> }) =>
      customFetch<unknown>("/api/crm/accounts/merge", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["crm-account-duplicates"] });
      qc.invalidateQueries({ queryKey: crmAccountsKeys.all() });
      toast.success("Accounts merged");
    },
    onError: () => toast.error("Failed to merge accounts"),
  });
}

export function useMergeCrmContacts() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: { primaryId: string; duplicateId: string; fieldChoices: Record<string, string> }) =>
      customFetch<unknown>("/api/crm/contacts/merge", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["crm-contact-duplicates"] });
      qc.invalidateQueries({ queryKey: crmContactsKeys.all() });
      toast.success("Contacts merged");
    },
    onError: () => toast.error("Failed to merge contacts"),
  });
}

export function useBulkDeleteCrmAccounts() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (ids: string[]) =>
      customFetch<unknown>(`/api/crm/accounts/bulk-delete`, {
        method: "POST",
        body: JSON.stringify({ ids }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: getListCrmAccountsQueryKey() });
      toast.success("Accounts deleted");
    },
    onError: () => toast.error("Failed to delete accounts"),
  });
}

export function useCreateCrmTerritory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>("/api/crm/territories", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["crm-territories"] }); toast.success("Territory created"); },
    onError: () => toast.error("Failed to create territory"),
  });
}

export function useUpdateCrmTerritory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...data }: { id: string } & Record<string, unknown>) =>
      customFetch<unknown>(`/api/crm/territories/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["crm-territories"] }); toast.success("Territory updated"); },
    onError: () => toast.error("Failed to update territory"),
  });
}

export function useDeleteCrmTerritory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      customFetch<unknown>(`/api/crm/territories/${id}`, { method: "DELETE" }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["crm-territories"] }); toast.success("Territory deleted"); },
    onError: () => toast.error("Failed to delete territory"),
  });
}

export function useCreateCrmPlaybook() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>("/api/crm/playbooks", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["crm-playbooks"] }); toast.success("Playbook created"); },
    onError: () => toast.error("Failed to create playbook"),
  });
}

export function useUpdateCrmPlaybook() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...data }: { id: string } & Record<string, unknown>) =>
      customFetch<unknown>(`/api/crm/playbooks/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["crm-playbooks"] }); toast.success("Playbook updated"); },
    onError: () => toast.error("Failed to update playbook"),
  });
}

export function useDeleteCrmPlaybook() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      customFetch<unknown>(`/api/crm/playbooks/${id}`, { method: "DELETE" }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["crm-playbooks"] }); toast.success("Playbook deleted"); },
    onError: () => toast.error("Failed to delete playbook"),
  });
}

export function useTriggerCrmPlaybook() {
  return useMutation({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>("/api/crm/internal/playbooks/trigger", { method: "POST", body: JSON.stringify(data) }),
    onError: () => toast.error("Failed to trigger playbook"),
  });
}

export function useCreateCrmSegment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>("/api/crm/segments", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["crm-segments"] }); toast.success("Segment created"); },
    onError: () => toast.error("Failed to create segment"),
  });
}

export function useUpdateCrmSegment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...data }: { id: string } & Record<string, unknown>) =>
      customFetch<unknown>(`/api/crm/segments/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["crm-segments"] }); toast.success("Segment updated"); },
    onError: () => toast.error("Failed to update segment"),
  });
}

export function useDeleteCrmSegment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      customFetch<unknown>(`/api/crm/segments/${id}`, { method: "DELETE" }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["crm-segments"] }); toast.success("Segment deleted"); },
    onError: () => toast.error("Failed to delete segment"),
  });
}

export function useImportCrmCsv() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: { entityType: string; rows: Record<string, string>[]; fieldMapping: Record<string, string> }) => {
      const path = data.entityType === "accounts" || data.entityType === "customers" ? "customers" : "contacts";
      return customFetch<unknown>(`/api/crm/csv-import/${path}`, { method: "POST", body: JSON.stringify(data.rows) });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: crmAccountsKeys.all() });
      qc.invalidateQueries({ queryKey: crmContactsKeys.all() });
      toast.success("Import completed");
    },
    onError: () => toast.error("Import failed"),
  });
}

export function useCrmContactEngagement(id: string) {
  return useQuery({
    queryKey: ["crm-contact-engagement", id],
    queryFn: () => customFetch<unknown>(`/api/crm/contacts/${id}/engagement`),
    enabled: !!id && isUuid(id),
    retry: false,
  });
}

export function useCrmContactFiles(id: string) {
  return useQuery({
    queryKey: ["crm-contact-files", id],
    queryFn: () => customFetch<unknown>(`/api/files?entityType=contact&entityId=${id}`),
    enabled: !!id && isUuid(id),
    retry: false,
  });
}

// ─── Saved Views ───────────────────────────────────────────────────────────

export function useSavedViews(entityType?: string) {
  return useQuery({
    queryKey: ["crm-saved-views", entityType],
    queryFn: () => customFetch<unknown>(`/api/crm/saved-views${entityType ? `?entityType=${entityType}` : ""}`),
  });
}

export function useCreateSavedView() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>("/api/crm/saved-views", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["crm-saved-views"] }); toast.success("Saved view created"); },
    onError: () => toast.error("Failed to create saved view"),
  });
}

export function useUpdateSavedView() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...data }: { id: string } & Record<string, unknown>) =>
      customFetch<unknown>(`/api/crm/saved-views/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["crm-saved-views"] }); toast.success("Saved view updated"); },
    onError: () => toast.error("Failed to update saved view"),
  });
}

export function useDeleteSavedView() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      customFetch<unknown>(`/api/crm/saved-views/${id}`, { method: "DELETE" }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["crm-saved-views"] }); toast.success("Saved view deleted"); },
    onError: () => toast.error("Failed to delete saved view"),
  });
}

// ─── Favorites ─────────────────────────────────────────────────────────────────

export function useFavorites(entityType?: string) {
  return useQuery({
    queryKey: ["crm-favorites", entityType],
    queryFn: () => customFetch<Record<string, unknown>[]>("/api/crm/favorites" + (entityType ? `?entityType=${entityType}` : "")),
  });
}

export function useAddFavorite() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ entityType, entityId }: { entityType: string; entityId: string }) =>
      customFetch<unknown>("/api/crm/favorites", { method: "POST", body: JSON.stringify({ entityType, entityId }) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["crm-favorites"] }); toast.success("Favorite added"); },
    onError: () => toast.error("Failed to add favorite"),
  });
}

export function useRemoveFavorite() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => customFetch<unknown>(`/api/crm/favorites/${id}`, { method: "DELETE" }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["crm-favorites"] }); toast.success("Favorite removed"); },
    onError: () => toast.error("Failed to remove favorite"),
  });
}

// ─── Email Signatures ─────────────────────────────────────────────────────────

export function useEmailSignatures() {
  return useQuery({
    queryKey: ["crm-email-signatures"],
    queryFn: () => customFetch<EmailSignature[]>("/api/crm/email-signatures"),
  });
}

export function useCreateEmailSignature() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<EmailSignature>("/api/crm/email-signatures", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["crm-email-signatures"] }); toast.success("Signature created"); },
    onError: () => toast.error("Failed to create signature"),
  });
}

export function useUpdateEmailSignature() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...data }: { id: string } & Record<string, unknown>) =>
      customFetch<EmailSignature>(`/api/crm/email-signatures/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["crm-email-signatures"] }); toast.success("Signature updated"); },
    onError: () => toast.error("Failed to update signature"),
  });
}

export function useDeleteEmailSignature() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => customFetch<unknown>(`/api/crm/email-signatures/${id}`, { method: "DELETE" }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["crm-email-signatures"] }); toast.success("Signature deleted"); },
    onError: () => toast.error("Failed to delete signature"),
  });
}

export function useDefaultEmailSignature(): EmailSignature | undefined {
  const { data } = useEmailSignatures();
  const signatures = ((data ?? []) as unknown) as EmailSignature[] | undefined;
  return signatures?.find(s => s.isDefault) ?? signatures?.[0];
}

// ─── Email Messages (threading + tracking) ────────────────────────────────────

export function useCrmEmails(entityType: string, entityId: string) {
  return useQuery({
    queryKey: ["crm-emails", entityType, entityId],
    queryFn: () => customFetch<EmailThreadList>(`/api/crm/emails/${entityType}/${entityId}`),
    enabled: !!entityType && !!entityId,
  });
}

export function useComposeCrmEmail() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<EmailMessage>("/api/crm/emails", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["crm-emails"] });
      toast.success("Email queued");
    },
    onError: () => toast.error("Failed to send email"),
  });
}

export function useCrmEmailTracking(id: string) {
  return useQuery({
    queryKey: ["crm-email-tracking", id],
    queryFn: () => customFetch<EmailTrackingSummary>(`/api/crm/emails/${id}/tracking`),
    enabled: !!id,
  });
}

// ─── Shared email types (re-export for convenience) ───────────────────────────

import type {
  EmailSignature,
  EmailMessage,
  EmailTrackingSummary,
  EmailThreadList,
} from "../api";

export type { EmailSignature, EmailMessage, EmailTrackingSummary, EmailThreadList };
