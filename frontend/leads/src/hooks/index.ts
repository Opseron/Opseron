/**
 * Re-exports all leads and opportunities hooks from the shared API client.
 * No raw fetch/axios calls — all data fetching goes through @workspace/api-client-react.
 */
export {
  // Query key factories
  leadsKeys,
  opportunitiesKeys,

  // Leads hooks
  useLeads,
  useLead,
  useCreateLead,
  useUpdateLead,
  useDeleteLead,
  useConvertLead,
  useBulkUpdateLeads,
  useLeadActivities,
  useLeadScoreHistory,
  useLeadFieldHistory,
  useLeadAssignmentRules,
  useLeadAssignmentRules as useAssignmentRules,
  useLeadDuplicates,
  useMergeLeads,
  useImportLeads,
  useLeadPipelineKanban,
  useLeadForecast,
  useLeadWinLoss,
  useLeadForecastManager,

  // Opportunities hooks
  useOpportunities,
  useOpportunity,
  useCreateOpportunity,
  useUpdateOpportunity,
  useOpportunityRiskScore,
  useOpportunityNextAction,
  useOpportunityContacts,
  useOpportunityTeam,
  useOpportunityStageHistory,
  useOpportunityActivities,
  useOpportunitiesForecast,
} from "@workspace/api-client-react";

// ─── Module-specific hooks with toast notifications ───────────────────────────
// These wrap the shared hooks to add toast feedback for user actions.

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { customFetch, leadsKeys, opportunitiesKeys } from "@workspace/api-client-react";
import { isUuid } from "@shared/lib/isUuid";

const ENTITY_IDS_AS_UUID = new Set(["lead", "ticket", "project", "opportunity"]);

export function useEntityComments(entityType: string, entityId: string) {
  const needsUuid = ENTITY_IDS_AS_UUID.has(entityType.toLowerCase());
  return useQuery({
    queryKey: ["comments", entityType, entityId],
    queryFn: () =>
      customFetch<unknown>(`/api/collaboration/comments?entityType=${entityType}&entityId=${entityId}`),
    enabled: !!(entityType && entityId) && (!needsUuid || isUuid(entityId)),
  });
}

export function useAddComment(entityType: string, entityId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (content: string) =>
      customFetch<unknown>("/api/collaboration/comments", {
        method: "POST",
        body: JSON.stringify({ entityType, entityId, content }),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["comments", entityType, entityId] }),
    onError: () => toast.error("Failed to add comment"),
  });
}

/** Create assignment rule with toast feedback */
export function useCreateAssignmentRule() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>("/api/leads/assignment-rules", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: leadsKeys.assignmentRules() }); toast.success("Rule created"); },
    onError: () => toast.error("Failed to create rule"),
  });
}

/** Update assignment rule with toast feedback */
export function useUpdateAssignmentRule() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...data }: { id: string } & Record<string, unknown>) =>
      customFetch<unknown>(`/api/leads/assignment-rules/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: leadsKeys.assignmentRules() }); toast.success("Rule updated"); },
    onError: () => toast.error("Failed to update rule"),
  });
}

/** Delete assignment rule with toast feedback */
export function useDeleteAssignmentRule() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      customFetch<unknown>(`/api/leads/assignment-rules/${id}`, { method: "DELETE" }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: leadsKeys.assignmentRules() }); toast.success("Rule deleted"); },
    onError: () => toast.error("Failed to delete rule"),
  });
}

/** Evaluate assignment rule */
export function useEvaluateAssignmentRule() {
  return useMutation({
    mutationFn: (leadPayload: Record<string, unknown>) =>
      customFetch<unknown>("/api/leads/assignment-rules/evaluate", { method: "POST", body: JSON.stringify(leadPayload) }),
    onError: () => toast.error("Failed to evaluate rule"),
  });
}

/** Override forecast with toast feedback */
export function useOverrideForecast() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...data }: { id: string; forecastCategory: string; overrideNote: string }) =>
      customFetch<unknown>(`/api/leads/opportunities/${id}/forecast-override`, { method: "PATCH", body: JSON.stringify(data) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: leadsKeys.forecastManager("3m") });
      qc.invalidateQueries({ queryKey: opportunitiesKeys.all() });
      toast.success("Forecast override saved");
    },
    onError: () => toast.error("Failed to save override"),
  });
}

/** Update activity outcome */
export function useUpdateActivityOutcome() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ activityId, ...data }: { activityId: string; outcome: string; notes?: string }) =>
      customFetch<unknown>(`/api/activities/${activityId}/outcome`, { method: "PATCH", body: JSON.stringify(data) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: leadsKeys.all() });
      toast.success("Outcome saved");
    },
    onError: () => toast.error("Failed to save outcome"),
  });
}

/** Create a backend-persisted lead activity */
export function useCreateLeadActivity(leadId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: { type: string; description: string; assigneeId?: string; dueDate?: string }) =>
      customFetch<unknown>(`/api/leads/${leadId}/activities`, { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: leadsKeys.activities(leadId) });
      qc.invalidateQueries({ queryKey: leadsKeys.detail(leadId) });
    },
    onError: () => toast.error("Failed to log activity"),
  });
}

const MAX_FILE_SIZE_BYTES = 100 * 1024 * 1024;

/** Read a File into a raw base64 string (no data: prefix) */
function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result as string | null;
      if (typeof result !== "string") { reject(new Error("Failed to read file")); return; }
      const commaIdx = result.indexOf(",");
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(reader.error ?? new Error("Failed to read file"));
    reader.readAsDataURL(file);
  });
}

/** Normalize platform-svc files_attachments rows into the AttachedFile shape */
function normalizeAttachments(rows: unknown): import("../components/FileAttachments").AttachedFile[] {
  const arr = Array.isArray(rows) ? rows : [];
  return arr.map((r) => {
    const rec = (r ?? {}) as Record<string, unknown>;
    return {
      id: String(rec.id ?? ""),
      name: String(rec.fileName ?? rec.name ?? ""),
      size: typeof rec.sizeBytes === "number" ? rec.sizeBytes : typeof rec.size === "number" ? rec.size : undefined,
      mimeType: rec.mimeType ? String(rec.mimeType) : undefined,
      url: rec.downloadUrl ? String(rec.downloadUrl) : undefined,
      uploadedBy: rec.uploadedBy ? String(rec.uploadedBy) : undefined,
      uploadedAt: String(rec.createdAt ?? rec.uploadedAt ?? ""),
    };
  }).filter((f) => f.id && f.name);
}

/** Lead files (platform-svc files API) */
export function useLeadFiles(leadId: string) {
  return useQuery({
    queryKey: leadsKeys.files(leadId),
    queryFn: () =>
      customFetch<unknown>(`/api/files?entityType=lead&entityId=${encodeURIComponent(leadId)}`).then(normalizeAttachments),
    enabled: !!leadId,
  });
}

/** Upload lead file — POST /api/files/upload with base64 content (platform-svc contract) */
export function useUploadLeadFile(leadId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (file: File) => {
      if (file.size > MAX_FILE_SIZE_BYTES) throw new Error("File exceeds the 100MB limit");
      const fileContent = await fileToBase64(file);
      return customFetch<{ fileId?: string; id?: string; downloadUrl?: string }>("/api/files/upload", {
        method: "POST",
        body: JSON.stringify({
          entityType: "lead",
          entityId: leadId,
          fileName: file.name,
          mimeType: file.type || "application/octet-stream",
          sizeBytes: file.size,
          fileContent,
        }),
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: leadsKeys.files(leadId) });
      toast.success("File uploaded");
    },
    onError: () => toast.error("Failed to upload file"),
  });
}

/** Delete lead file — DELETE /api/files/:fileId (platform-svc contract) */
export function useDeleteLeadFile(leadId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (fileId: string) =>
      customFetch<unknown>(`/api/files/${encodeURIComponent(fileId)}`, { method: "DELETE" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: leadsKeys.files(leadId) });
      toast.success("File deleted");
    },
    onError: () => toast.error("Failed to delete file"),
  });
}

/** Resolve a file download URL — GET /api/files/:fileId/download */
export function useFileDownload() {
  return useMutation({
    mutationFn: (fileId: string) =>
      customFetch<{ downloadUrl?: string }>(`/api/files/${encodeURIComponent(fileId)}/download`),
    onError: () => toast.error("Failed to prepare download"),
  });
}

/** Add opportunity contact with optimistic update */
export function useAddOpportunityContact(opportunityId: string) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, { contactId: string; role: string }>({
    mutationFn: (data: { contactId: string; role: string }) =>
      customFetch<unknown>(`/api/leads/opportunities/${opportunityId}/contacts`, { method: "POST", body: JSON.stringify(data) }),
    onMutate: async (data) => {
      await qc.cancelQueries({ queryKey: opportunitiesKeys.contacts(opportunityId) });
      const prev = qc.getQueryData(opportunitiesKeys.contacts(opportunityId));
      qc.setQueryData(opportunitiesKeys.contacts(opportunityId), (old: unknown) => {
        const arr = Array.isArray(old) ? old : [];
        return [...arr, { contactId: data.contactId, name: data.contactId, role: data.role }];
      });
      return { prev };
    },
    onError: (_err: Error, _vars, onMutateResult) => {
      const ctx = onMutateResult as { prev: unknown } | undefined;
      if (ctx?.prev !== undefined) qc.setQueryData(opportunitiesKeys.contacts(opportunityId), ctx.prev);
      toast.error("Failed to add contact");
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: opportunitiesKeys.contacts(opportunityId) });
      toast.success("Contact added");
    },
  });
}

/** Remove opportunity contact with optimistic update */
export function useRemoveOpportunityContact(opportunityId: string) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, string>({
    mutationFn: (contactId: string) =>
      customFetch<unknown>(`/api/leads/opportunities/${opportunityId}/contacts/${contactId}`, { method: "DELETE" }),
    onMutate: async (contactId) => {
      await qc.cancelQueries({ queryKey: opportunitiesKeys.contacts(opportunityId) });
      const prev = qc.getQueryData(opportunitiesKeys.contacts(opportunityId));
      qc.setQueryData(opportunitiesKeys.contacts(opportunityId), (old: unknown) => {
        const arr = Array.isArray(old) ? old : [];
        return arr.filter((c: { contactId: string }) => c.contactId !== contactId);
      });
      return { prev };
    },
    onError: (_err: Error, _vars, onMutateResult) => {
      const ctx = onMutateResult as { prev: unknown } | undefined;
      if (ctx?.prev !== undefined) qc.setQueryData(opportunitiesKeys.contacts(opportunityId), ctx.prev);
      toast.error("Failed to remove contact");
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: opportunitiesKeys.contacts(opportunityId) });
      toast.success("Contact removed");
    },
  });
}

/** Add opportunity team member with optimistic update */
export function useAddOpportunityTeamMember(opportunityId: string) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, { userId: string; role: string }>({
    mutationFn: (data: { userId: string; role: string }) =>
      customFetch<unknown>(`/api/leads/opportunities/${opportunityId}/team`, { method: "POST", body: JSON.stringify(data) }),
    onMutate: async (data) => {
      await qc.cancelQueries({ queryKey: opportunitiesKeys.team(opportunityId) });
      const prev = qc.getQueryData(opportunitiesKeys.team(opportunityId));
      qc.setQueryData(opportunitiesKeys.team(opportunityId), (old: unknown) => {
        const arr = Array.isArray(old) ? old : [];
        return [...arr, { userId: data.userId, name: data.userId, role: data.role }];
      });
      return { prev };
    },
    onError: (_err: Error, _vars, onMutateResult) => {
      const ctx = onMutateResult as { prev: unknown } | undefined;
      if (ctx?.prev !== undefined) qc.setQueryData(opportunitiesKeys.team(opportunityId), ctx.prev);
      toast.error("Failed to add team member");
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: opportunitiesKeys.team(opportunityId) });
      toast.success("Team member added");
    },
  });
}

/** Remove opportunity team member with optimistic update */
export function useRemoveOpportunityTeamMember(opportunityId: string) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, string>({
    mutationFn: (userId: string) =>
      customFetch<unknown>(`/api/leads/opportunities/${opportunityId}/team/${userId}`, { method: "DELETE" }),
    onMutate: async (userId) => {
      await qc.cancelQueries({ queryKey: opportunitiesKeys.team(opportunityId) });
      const prev = qc.getQueryData(opportunitiesKeys.team(opportunityId));
      qc.setQueryData(opportunitiesKeys.team(opportunityId), (old: unknown) => {
        const arr = Array.isArray(old) ? old : [];
        return arr.filter((m: { userId: string }) => m.userId !== userId);
      });
      return { prev };
    },
    onError: (_err: Error, _vars, onMutateResult) => {
      const ctx = onMutateResult as { prev: unknown } | undefined;
      if (ctx?.prev !== undefined) qc.setQueryData(opportunitiesKeys.team(opportunityId), ctx.prev);
      toast.error("Failed to remove team member");
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: opportunitiesKeys.team(opportunityId) });
      toast.success("Team member removed");
    },
  });
}

/** Opportunity files (platform-svc files API) */
export function useOpportunityFiles(opportunityId: string) {
  return useQuery({
    queryKey: opportunitiesKeys.files(opportunityId),
    queryFn: () =>
      customFetch<unknown>(`/api/files?entityType=opportunity&entityId=${encodeURIComponent(opportunityId)}`).then(normalizeAttachments),
    enabled: !!opportunityId,
  });
}

/** Upload opportunity file — POST /api/files/upload with base64 content (platform-svc contract) */
export function useUploadOpportunityFile(opportunityId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (file: File) => {
      if (file.size > MAX_FILE_SIZE_BYTES) throw new Error("File exceeds the 100MB limit");
      const fileContent = await fileToBase64(file);
      return customFetch<{ fileId?: string; id?: string; downloadUrl?: string }>("/api/files/upload", {
        method: "POST",
        body: JSON.stringify({
          entityType: "opportunity",
          entityId: opportunityId,
          fileName: file.name,
          mimeType: file.type || "application/octet-stream",
          sizeBytes: file.size,
          fileContent,
        }),
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: opportunitiesKeys.files(opportunityId) });
      toast.success("File uploaded");
    },
    onError: () => toast.error("Failed to upload file"),
  });
}

/** Delete opportunity file — DELETE /api/files/:fileId (platform-svc contract) */
export function useDeleteOpportunityFile(opportunityId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (fileId: string) =>
      customFetch<unknown>(`/api/files/${encodeURIComponent(fileId)}`, { method: "DELETE" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: opportunitiesKeys.files(opportunityId) });
      toast.success("File deleted");
    },
    onError: () => toast.error("Failed to delete file"),
  });
}

/** Linked quotes for an opportunity */
export function useLinkedQuotes(opportunityId: string) {
  return useQuery({
    queryKey: ["linked-quotes", opportunityId],
    queryFn: () => customFetch<unknown>(`/api/quotations?opportunityId=${opportunityId}`),
    enabled: !!opportunityId,
  });
}

// ─── Lead lifecycle (draft / nurturing / archived) ─────────────────────────────

/** Archive a lead — POST /api/leads/:id/archive */
export function useArchiveLead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      customFetch<{ id?: string; status?: string }>(`/api/leads/${id}/archive`, { method: "POST" }),
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: leadsKeys.all() });
      if (data?.id) qc.invalidateQueries({ queryKey: leadsKeys.detail(data.id) });
      toast.success("Lead archived");
    },
    onError: () => toast.error("Failed to archive lead"),
  });
}

/** Restore an archived lead — POST /api/leads/:id/restore */
export function useRestoreLead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      customFetch<{ id?: string; status?: string }>(`/api/leads/${id}/restore`, { method: "POST" }),
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: leadsKeys.all() });
      if (data?.id) qc.invalidateQueries({ queryKey: leadsKeys.detail(data.id) });
      toast.success("Lead restored");
    },
    onError: () => toast.error("Failed to restore lead"),
  });
}

/** Enroll a lead into nurturing — POST /api/leads/:id/enroll-nurture */
export function useEnrollLeadNurturing() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      customFetch<{ id?: string; status?: string }>(`/api/leads/${id}/enroll-nurture`, { method: "POST" }),
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: leadsKeys.all() });
      if (data?.id) qc.invalidateQueries({ queryKey: leadsKeys.detail(data.id) });
      toast.success("Lead enrolled in nurturing");
    },
    onError: () => toast.error("Failed to enroll lead in nurturing"),
  });
}

/** Reopen a closed (won/lost) opportunity — POST /api/leads/opportunities/:id/reopen */
export function useReopenOpportunity() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      customFetch<{ id?: string }>(`/api/leads/opportunities/${id}/reopen`, { method: "POST" }),
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: opportunitiesKeys.all() });
      if (data?.id) qc.invalidateQueries({ queryKey: opportunitiesKeys.detail(data.id) });
      toast.success("Opportunity reopened");
    },
    onError: () => toast.error("Failed to reopen opportunity"),
  });
}

/** Bulk-tag leads — PATCH /api/leads/bulk (action: "tag", value + mode) */
export function useBulkTagLeads() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ ids, tag, mode }: { ids: string[]; tag: string; mode: "add" | "remove" }) =>
      customFetch<unknown>("/api/leads/bulk", {
        method: "PATCH",
        body: JSON.stringify({ action: "tag", ids, value: tag, mode }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: leadsKeys.all() });
      toast.success("Tags updated");
    },
    onError: () => toast.error("Failed to update tags"),
  });
}
