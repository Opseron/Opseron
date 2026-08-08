/**
 * Shared React Query hooks for service-service.
 */
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import type { UseQueryOptions, UseMutationOptions } from "@tanstack/react-query";
import { customFetch } from "../custom-fetch";

export const serviceKeys = {
  orders:       (p?: Record<string, string>) => ["service-orders", p] as const,
  order:        (id: string)                 => ["service-orders", "detail", id] as const,
  orderActivity:(id: string)                 => ["service-orders", "activity", id] as const,
  equipment:    (p?: Record<string, string>) => ["service-equipment", p] as const,
  equipmentItem:(id: string)                 => ["service-equipment", "detail", id] as const,
  equipmentHistory:(id: string)              => ["service-equipment", "history", id] as const,
  maintenance:  (p?: Record<string, string>) => ["service-maintenance", p] as const,
  technicians:  (p?: Record<string, string>) => ["service-technicians", p] as const,
  slaTracking:  (p?: Record<string, string>) => ["service-sla", p] as const,
  dispatch:     ()                           => ["service-dispatch"] as const,
};

// ─── Service Orders hooks ─────────────────────────────────────────────────────

export function useServiceOrders(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({
    queryKey: serviceKeys.orders(params),
    queryFn: () => customFetch<unknown>(`/api/service/orders${params ? `?${new URLSearchParams(params)}` : ""}`),
    ...(options as object),
  });
}

export function useServiceOrder(id: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: serviceKeys.order(id),
    queryFn: () => customFetch<unknown>(`/api/service/orders/${id}`),
    enabled: !!id,
    ...(options as object),
  });
}

export function useCreateServiceOrder(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>("/api/service/orders", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: serviceKeys.orders() }),
    ...(options as object),
  });
}

export function useUpdateServiceOrder(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: ({ id, ...data }: { id: string } & Record<string, unknown>) =>
      customFetch<unknown>(`/api/service/orders/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
    onSuccess: (_data: unknown, vars: unknown) => {
      const { id } = vars as { id: string };
      qc.invalidateQueries({ queryKey: serviceKeys.order(id) });
      qc.invalidateQueries({ queryKey: serviceKeys.orders() });
    },
    ...(options as object),
  });
}

export function useDeleteServiceOrder(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (id: string) => customFetch<unknown>(`/api/service/orders/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: serviceKeys.orders() }),
    ...(options as object),
  });
}

export function useServiceOrderActivity(id: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: serviceKeys.orderActivity(id),
    queryFn: () => customFetch<unknown>(`/api/collab/activity?entityType=service-order&entityId=${id}`),
    enabled: !!id,
    ...(options as object),
  });
}

// ─── Equipment hooks ──────────────────────────────────────────────────────────

export function useServiceEquipment(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({
    queryKey: serviceKeys.equipment(params),
    queryFn: () => customFetch<unknown>(`/api/service/equipment${params ? `?${new URLSearchParams(params)}` : ""}`),
    ...(options as object),
  });
}

export function useServiceEquipmentItem(id: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: serviceKeys.equipmentItem(id),
    queryFn: () => customFetch<unknown>(`/api/service/equipment/${id}`),
    enabled: !!id,
    ...(options as object),
  });
}

export function useCreateServiceEquipment(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>("/api/service/equipment", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: serviceKeys.equipment() }),
    ...(options as object),
  });
}

export function useUpdateServiceEquipment(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: ({ id, ...data }: { id: string } & Record<string, unknown>) =>
      customFetch<unknown>(`/api/service/equipment/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
    onSuccess: (_data: unknown, vars: unknown) => {
      const { id } = vars as { id: string };
      qc.invalidateQueries({ queryKey: serviceKeys.equipmentItem(id) });
      qc.invalidateQueries({ queryKey: serviceKeys.equipment() });
    },
    ...(options as object),
  });
}

export function useServiceEquipmentHistory(id: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: serviceKeys.equipmentHistory(id),
    queryFn: () => customFetch<unknown>(`/api/service/equipment/${id}/service-history`),
    enabled: !!id,
    ...(options as object),
  });
}

// ─── Maintenance hooks ────────────────────────────────────────────────────────

export function useServiceMaintenanceSchedules(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({
    queryKey: serviceKeys.maintenance(params),
    queryFn: () => customFetch<unknown>(`/api/service/maintenance-schedules${params ? `?${new URLSearchParams(params)}` : ""}`),
    ...(options as object),
  });
}

export function useCreateServiceMaintenanceSchedule(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>("/api/service/maintenance-schedules", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: serviceKeys.maintenance() }),
    ...(options as object),
  });
}

// ─── Technicians hooks ────────────────────────────────────────────────────────

export function useServiceTechnicians(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({
    queryKey: serviceKeys.technicians(params),
    queryFn: () => customFetch<unknown>(`/api/service/technicians${params ? `?${new URLSearchParams(params)}` : ""}`),
    ...(options as object),
  });
}

export function useCreateServiceTechnician(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>("/api/service/technicians", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: serviceKeys.technicians() }),
    ...(options as object),
  });
}

// ─── SLA Tracking hooks ───────────────────────────────────────────────────────

export function useServiceSlaTracking(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({
    queryKey: serviceKeys.slaTracking(params),
    queryFn: () => customFetch<unknown>(`/api/service/sla${params ? `?${new URLSearchParams(params)}` : ""}`),
    ...(options as object),
  });
}

// ─── Dispatch hooks ───────────────────────────────────────────────────────────

export function useServiceDispatch(options?: UseQueryOptions) {
  return useQuery({
    queryKey: serviceKeys.dispatch(),
    queryFn: () => customFetch<unknown>("/api/service/dispatch"),
    ...(options as object),
  });
}
