/**
 * Re-exports collaboration hooks from the shared API client.
 */
export {
  collabKeys,
  useCollabActivity,
  useCollabTimeline,
  useAddFavorite,
} from "@workspace/api-client-react";

// ─── Module-specific hooks ────────────────────────────────────────────────────

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { isUuid } from "@shared/lib/isUuid";
import { customFetch } from "@workspace/api-client-react";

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

export function useActivity(params?: Record<string, string>) {
  const hasScopedParams = !!params?.["resourceType"] && !!params?.["resourceId"];
  return useQuery({
    queryKey: ["activity", params],
    queryFn: () =>
      hasScopedParams
        ? customFetch<unknown>(`/api/collaboration/activity?${new URLSearchParams(params!)}`)
        : customFetch<unknown>(`/api/collaboration/activity/global${params ? `?${new URLSearchParams(params)}` : ""}`),
  });
}

export function useGlobalActivity(limit = 50) {
  return useQuery({
    queryKey: ["activity", "global", limit],
    queryFn: () => customFetch<unknown>(`/api/collaboration/activity/global?limit=${limit}`),
  });
}

export function useMentions(read?: boolean) {
  return useQuery({
    queryKey: ["mentions", read],
    queryFn: () =>
      customFetch<unknown>(`/api/collaboration/mentions${read !== undefined ? `?read=${read}` : ""}`),
  });
}
