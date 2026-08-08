/**
 * Re-exports all presales hooks from the shared API client.
 */
export {
  presalesKeys,
  usePresalesEngagements,
  usePresalesEngagement,
  useCreatePresalesEngagement,
  useUpdatePresalesEngagement,
  usePresalesDemos,
  usePresalesProposals,
  usePresalesTechnicalRequirements,
} from "@workspace/api-client-react";

// ─── Module-specific hooks with toast notifications ───────────────────────────

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { customFetch, presalesKeys } from "@workspace/api-client-react";

export interface PresaleRecord {
  id: string;
  title?: string;
  customerName?: string;
  status?: string;
  assignedTo?: string;
  expectedCloseDate?: string;
  description?: string;
  createdAt?: string;
  updatedAt?: string;
  [key: string]: unknown;
}

/** Alias matching old hook name */
export function usePresales(params?: Record<string, string>) {
  return useQuery({
    queryKey: presalesKeys.engagements(params),
    queryFn: () =>
      customFetch<{ items?: PresaleRecord[]; presales?: PresaleRecord[] } | PresaleRecord[]>(
        `/api/presales/engagements${params ? `?${new URLSearchParams(params)}` : ""}`
      ),
  });
}

export function usePresale(id: string) {
  return useQuery({
    queryKey: presalesKeys.engagement(id),
    queryFn: () => customFetch<PresaleRecord>(`/api/presales/engagements/${id}`),
    enabled: !!id,
  });
}

export function useCreatePresale() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<{ presale?: PresaleRecord } & PresaleRecord>("/api/presales/engagements", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: presalesKeys.engagements() }); toast.success("Presales request created"); },
    onError: () => toast.error("Failed to create presales request"),
  });
}

export function useUpdatePresale() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...data }: { id: string } & Record<string, unknown>) =>
      customFetch<unknown>(`/api/presales/engagements/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: presalesKeys.engagements() }); toast.success("Updated"); },
    onError: () => toast.error("Failed to update"),
  });
}

export function useSubmitPresale() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      customFetch<unknown>(`/api/presales/engagements/${id}/submit`, { method: "POST" }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: presalesKeys.engagements() }); toast.success("Submitted for review"); },
    onError: () => toast.error("Failed to submit"),
  });
}

export function useApprovePresale() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      customFetch<unknown>(`/api/presales/engagements/${id}/approve`, { method: "POST" }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: presalesKeys.engagements() }); toast.success("Approved"); },
    onError: () => toast.error("Failed to approve"),
  });
}

export function useBOM(presalesId: string) {
  return useQuery({
    queryKey: ["bom", presalesId],
    queryFn: () => customFetch<unknown>(`/api/presales/engagements/${presalesId}/bom`),
    enabled: !!presalesId,
  });
}

export function useAddBOMItem(presalesId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>(`/api/presales/engagements/${presalesId}/bom`, { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["bom", presalesId] }); toast.success("Item added"); },
    onError: () => toast.error("Failed to add item"),
  });
}

export function useDeleteBOMItem(presalesId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (itemId: string) =>
      customFetch<unknown>(`/api/presales/engagements/${presalesId}/bom/${itemId}`, { method: "DELETE" }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["bom", presalesId] }); toast.success("Item removed"); },
    onError: () => toast.error("Failed to remove item"),
  });
}
