/**
 * Shared React Query hooks for mrp-service.
 */
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import type { UseQueryOptions, UseMutationOptions } from "@tanstack/react-query";
import { customFetch } from "../custom-fetch";

export const mrpKeys = {
  workOrders:         (p?: Record<string, string>) => ["mrp-work-orders", p] as const,
  workOrder:          (id: string)                 => ["mrp-work-orders", "detail", id] as const,
  boms:               (p?: Record<string, string>) => ["mrp-boms", p] as const,
  bom:                (id: string)                 => ["mrp-boms", "detail", id] as const,
  bomExplosion:       (id: string)                 => ["mrp-boms", "explosion", id] as const,
  qualityInspections: (p?: Record<string, string>) => ["mrp-quality-inspections", p] as const,
  qualityInspection:  (id: string)                 => ["mrp-quality-inspections", "detail", id] as const,
  workCenters:        ()                           => ["mrp-work-centers"] as const,
  capacityCalendar:   (p?: Record<string, string>) => ["mrp-capacity-calendar", p] as const,
  mrpRuns:            (p?: Record<string, string>) => ["mrp-runs", p] as const,
  mrpRun:             (id: string)                 => ["mrp-runs", "detail", id] as const,
};

// ─── Work Orders hooks ────────────────────────────────────────────────────────

export function useMrpWorkOrders(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({
    queryKey: mrpKeys.workOrders(params),
    queryFn: () => customFetch<unknown>(`/api/mrp/work-orders${params ? `?${new URLSearchParams(params)}` : ""}`),
    ...(options as object),
  });
}

export function useMrpWorkOrder(id: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: mrpKeys.workOrder(id),
    queryFn: () => customFetch<unknown>(`/api/mrp/work-orders/${id}`),
    enabled: !!id,
    ...(options as object),
  });
}

export function useCreateMrpWorkOrder(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>("/api/mrp/work-orders", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: mrpKeys.workOrders() }),
    ...(options as object),
  });
}

export function useUpdateMrpWorkOrder(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: ({ id, ...data }: { id: string } & Record<string, unknown>) =>
      customFetch<unknown>(`/api/mrp/work-orders/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: mrpKeys.workOrders() }),
    ...(options as object),
  });
}

// ─── BOMs hooks ───────────────────────────────────────────────────────────────

export function useMrpBoms(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({
    queryKey: mrpKeys.boms(params),
    queryFn: () => customFetch<unknown>(`/api/mrp/boms${params ? `?${new URLSearchParams(params)}` : ""}`),
    ...(options as object),
  });
}

export function useMrpBom(id: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: mrpKeys.bom(id),
    queryFn: () => customFetch<unknown>(`/api/mrp/boms/${id}`),
    enabled: !!id,
    ...(options as object),
  });
}

export function useCreateMrpBom(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>("/api/mrp/boms", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: mrpKeys.boms() }),
    ...(options as object),
  });
}

export function useUpdateMrpBom(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: ({ id, ...data }: { id: string } & Record<string, unknown>) =>
      customFetch<unknown>(`/api/mrp/boms/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: mrpKeys.boms() }),
    ...(options as object),
  });
}

export function useMrpBomExplosion(id: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: mrpKeys.bomExplosion(id),
    queryFn: () => customFetch<unknown>(`/api/mrp/boms/${id}/explosion`),
    enabled: !!id,
    ...(options as object),
  });
}

// ─── Quality Inspections hooks ────────────────────────────────────────────────

export function useMrpQualityInspections(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({
    queryKey: mrpKeys.qualityInspections(params),
    queryFn: () => customFetch<unknown>(`/api/mrp/quality-inspections${params ? `?${new URLSearchParams(params)}` : ""}`),
    ...(options as object),
  });
}

export function useMrpQualityInspection(id: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: mrpKeys.qualityInspection(id),
    queryFn: () => customFetch<unknown>(`/api/mrp/quality-inspections/${id}`),
    enabled: !!id,
    ...(options as object),
  });
}

export function useCreateMrpQualityInspection(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>("/api/mrp/quality-inspections", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: mrpKeys.qualityInspections() }),
    ...(options as object),
  });
}

export function useUpdateMrpQualityInspection(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: ({ id, ...data }: { id: string } & Record<string, unknown>) =>
      customFetch<unknown>(`/api/mrp/quality-inspections/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: mrpKeys.qualityInspections() }),
    ...(options as object),
  });
}

export function useDeleteMrpQualityInspection(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, string>({
    mutationFn: (id: string) =>
      customFetch<unknown>(`/api/mrp/quality-inspections/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: mrpKeys.qualityInspections() }),
    ...(options as object),
  });
}

// ─── Work Centers hooks ───────────────────────────────────────────────────────

export function useMrpWorkCenters(options?: UseQueryOptions) {
  return useQuery({
    queryKey: mrpKeys.workCenters(),
    queryFn: () => customFetch<unknown>("/api/mrp/work-centers"),
    ...(options as object),
  });
}

export function useCreateMrpWorkCenter(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>("/api/mrp/work-centers", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: mrpKeys.workCenters() }),
    ...(options as object),
  });
}

// ─── Capacity Calendar hooks ──────────────────────────────────────────────────

export function useMrpCapacityCalendar(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({
    queryKey: mrpKeys.capacityCalendar(params),
    queryFn: () => customFetch<unknown>(`/api/mrp/capacity-calendar${params ? `?${new URLSearchParams(params)}` : ""}`),
    ...(options as object),
  });
}

// ─── MRP Runs hooks ───────────────────────────────────────────────────────────

export function useMrpRuns(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({
    queryKey: mrpKeys.mrpRuns(params),
    queryFn: () => customFetch<unknown>(`/api/mrp/runs${params ? `?${new URLSearchParams(params)}` : ""}`),
    ...(options as object),
  });
}

export function useMrpRun(id: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: mrpKeys.mrpRun(id),
    queryFn: () => customFetch<unknown>(`/api/mrp/runs/${id}`),
    enabled: !!id,
    ...(options as object),
  });
}

export function useRunMrp(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>("/api/mrp/runs", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: mrpKeys.mrpRuns() }),
    ...(options as object),
  });
}

export function useMrpBomVersions(id: string, options?: UseQueryOptions) {
  return useQuery({ queryKey: ["mrp-boms", id, "versions"], queryFn: () => customFetch<unknown>(`/api/mrp/boms/${id}/versions`), enabled: !!id, ...(options as object) });
}

export function useCreateMrpBomVersion(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({ mutationFn: ({ bomId, ...data }: { bomId: string } & Record<string, unknown>) => customFetch<unknown>(`/api/mrp/boms/${bomId}/versions`, { method: "POST", body: JSON.stringify(data) }), onSuccess: (_data: unknown, vars: unknown) => qc.invalidateQueries({ queryKey: ["mrp-boms", (vars as { bomId: string }).bomId, "versions"] }), ...(options as object) });
}

export function useMrpWorkOrderTimeLogs(id: string, options?: UseQueryOptions) {
  return useQuery({ queryKey: ["mrp-work-orders", id, "time-logs"], queryFn: () => customFetch<unknown>(`/api/mrp/work-orders/${id}/time-logs`), enabled: !!id, ...(options as object) });
}

export function useCreateMrpWorkOrderTimeLog(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({ mutationFn: ({ workOrderId, ...data }: { workOrderId: string } & Record<string, unknown>) => customFetch<unknown>(`/api/mrp/work-orders/${workOrderId}/time-logs`, { method: "POST", body: JSON.stringify(data) }), onSuccess: (_data: unknown, vars: unknown) => qc.invalidateQueries({ queryKey: ["mrp-work-orders", (vars as { workOrderId: string }).workOrderId, "time-logs"] }), ...(options as object) });
}
