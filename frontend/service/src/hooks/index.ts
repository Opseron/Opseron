import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { customFetch } from "@workspace/api-client-react";

// ─── Saved Views ───────────────────────────────────────────────────────────

export function useSavedViews(entityType?: string) {
  return useQuery({
    queryKey: ["service-saved-views", entityType],
    queryFn: () => customFetch<unknown>(`/api/service/saved-views${entityType ? `?entityType=${entityType}` : ""}`),
  });
}

export function useCreateSavedView() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>("/api/service/saved-views", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["service-saved-views"] }); toast.success("Saved view created"); },
    onError: () => toast.error("Failed to create saved view"),
  });
}

export function useUpdateSavedView() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...data }: { id: string } & Record<string, unknown>) =>
      customFetch<unknown>(`/api/service/saved-views/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["service-saved-views"] }); toast.success("Saved view updated"); },
    onError: () => toast.error("Failed to update saved view"),
  });
}

export function useDeleteSavedView() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      customFetch<unknown>(`/api/service/saved-views/${id}`, { method: "DELETE" }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["service-saved-views"] }); toast.success("Saved view deleted"); },
    onError: () => toast.error("Failed to delete saved view"),
  });
}

// ─── Favorites ─────────────────────────────────────────────────────────────────

export function useFavorites(entityType?: string) {
  return useQuery({
    queryKey: ["service-favorites", entityType],
    queryFn: () => customFetch<Record<string, unknown>[]>("/api/service/favorites" + (entityType ? `?entityType=${entityType}` : "")),
  });
}

export function useAddFavorite() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ entityType, entityId }: { entityType: string; entityId: string }) =>
      customFetch<unknown>("/api/service/favorites", { method: "POST", body: JSON.stringify({ entityType, entityId }) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["service-favorites"] }); toast.success("Favorite added"); },
    onError: () => toast.error("Failed to add favorite"),
  });
}

export function useRemoveFavorite() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => customFetch<unknown>(`/api/service/favorites/${id}`, { method: "DELETE" }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["service-favorites"] }); toast.success("Favorite removed"); },
    onError: () => toast.error("Failed to remove favorite"),
  });
}

// ─── Stats / Dashboard ─────────────────────────────────────────────────────────

export function useServiceStats() {
  return useQuery({
    queryKey: ["service-stats"],
    queryFn: () => customFetch<Record<string, unknown>>("/api/service/stats"),
  });
}

export function useServiceSlaStats() {
  return useQuery({
    queryKey: ["service-sla-stats"],
    queryFn: () => customFetch<Record<string, unknown>>("/api/service/stats/sla"),
  });
}
