/**
 * Shared React Query hooks for vendor-service.
 */
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import type { UseQueryOptions, UseMutationOptions } from "@tanstack/react-query";
import { customFetch } from "../custom-fetch";

export const vendorsKeys = {
  all:       ()                    => ["vendors"] as const,
  list:      (p?: Record<string, string>) => ["vendors", "list", p] as const,
  detail:    (id: string)          => ["vendors", "detail", id] as const,
  products:  (id: string)          => ["vendors", "products", id] as const,
  contacts:  (id: string)          => ["vendors", "contacts", id] as const,
  rfqs:      (id: string)          => ["vendors", "rfqs", id] as const,
  pos:       (id: string)          => ["vendors", "pos", id] as const,
  evaluations:(id: string)         => ["vendors", "evaluations", id] as const,
  activity:  (id: string)          => ["vendors", "activity", id] as const,
  search:    (q: string)           => ["vendors", "search", q] as const,
};

export function useVendors(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({
    queryKey: vendorsKeys.list(params),
    queryFn: () => customFetch<unknown>(`/api/vendors${params ? `?${new URLSearchParams(params)}` : ""}`),
    ...(options as object),
  });
}

export function useVendor(id: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: vendorsKeys.detail(id),
    queryFn: () => customFetch<unknown>(`/api/vendors/${id}`),
    enabled: !!id,
    ...(options as object),
  });
}

export function useCreateVendor(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>("/api/vendors", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: vendorsKeys.all() }),
    ...(options as object),
  });
}

export function useUpdateVendor(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: ({ id, ...data }: { id: string } & Record<string, unknown>) =>
      customFetch<unknown>(`/api/vendors/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: vendorsKeys.all() }),
    ...(options as object),
  });
}

export function useDeleteVendor(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (id: string) => customFetch<unknown>(`/api/vendors/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: vendorsKeys.all() }),
    ...(options as object),
  });
}

export function useVendorProducts(vendorId: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: vendorsKeys.products(vendorId),
    queryFn: () => customFetch<unknown>(`/api/vendors/${vendorId}/products`),
    enabled: !!vendorId,
    ...(options as object),
  });
}

export function useAddVendorProduct(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: ({ vendorId, ...data }: { vendorId: string } & Record<string, unknown>) =>
      customFetch<unknown>(`/api/vendors/${vendorId}/products`, { method: "POST", body: JSON.stringify(data) }),
    onSuccess: (_data: unknown, vars: unknown) => {
      const { vendorId } = vars as { vendorId: string };
      qc.invalidateQueries({ queryKey: vendorsKeys.products(vendorId) });
    },
    ...(options as object),
  });
}

export function useUpdateVendorProduct(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: ({ vendorId, productId, ...data }: { vendorId: string; productId: string } & Record<string, unknown>) =>
      customFetch<unknown>(`/api/vendors/${vendorId}/products/${productId}`, { method: "PATCH", body: JSON.stringify(data) }),
    onSuccess: (_data: unknown, vars: unknown) => {
      const { vendorId } = vars as { vendorId: string };
      qc.invalidateQueries({ queryKey: vendorsKeys.products(vendorId) });
    },
    ...(options as object),
  });
}

export function useDeleteVendorProduct(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: ({ vendorId, productId }: { vendorId: string; productId: string }) =>
      customFetch<unknown>(`/api/vendors/${vendorId}/products/${productId}`, { method: "DELETE" }),
    onSuccess: (_data: unknown, vars: unknown) => {
      const { vendorId } = vars as { vendorId: string };
      qc.invalidateQueries({ queryKey: vendorsKeys.products(vendorId) });
    },
    ...(options as object),
  });
}

export function useVendorContacts(vendorId: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: vendorsKeys.contacts(vendorId),
    queryFn: () => customFetch<unknown>(`/api/vendors/${vendorId}/contacts`),
    enabled: !!vendorId,
    ...(options as object),
  });
}

export function useAddVendorContact(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: ({ vendorId, ...data }: { vendorId: string } & Record<string, unknown>) =>
      customFetch<unknown>(`/api/vendors/${vendorId}/contacts`, { method: "POST", body: JSON.stringify(data) }),
    onSuccess: (_data: unknown, vars: unknown) => {
      const { vendorId } = vars as { vendorId: string };
      qc.invalidateQueries({ queryKey: vendorsKeys.contacts(vendorId) });
    },
    ...(options as object),
  });
}

export function useVendorRfqs(vendorId: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: vendorsKeys.rfqs(vendorId),
    queryFn: () => customFetch<unknown>(`/api/procurement/rfqs?vendorId=${vendorId}`),
    enabled: !!vendorId,
    ...(options as object),
  });
}

export function useVendorPurchaseOrders(vendorId: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: vendorsKeys.pos(vendorId),
    queryFn: () => customFetch<unknown>(`/api/procurement/purchase-orders?vendorId=${vendorId}`),
    enabled: !!vendorId,
    ...(options as object),
  });
}

export function useVendorEvaluationHistory(vendorId: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: vendorsKeys.evaluations(vendorId),
    queryFn: () => customFetch<unknown>(`/api/procurement/vendor-evaluations?vendorId=${vendorId}`),
    enabled: !!vendorId,
    ...(options as object),
  });
}

export function useVendorActivity(vendorId: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: vendorsKeys.activity(vendorId),
    queryFn: () => customFetch<unknown>(`/api/collab/activity?entityType=vendor&entityId=${vendorId}`),
    enabled: !!vendorId,
    ...(options as object),
  });
}

export function useSearchVendorProducts(q: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: vendorsKeys.search(q),
    queryFn: () => customFetch<unknown>(`/api/vendors/products/search?q=${encodeURIComponent(q)}`),
    enabled: q.length > 1,
    ...(options as object),
  });
}

export function useVendorScorecards(vendorId: string, options?: UseQueryOptions) {
  return useQuery({ queryKey: ["vendors", vendorId, "scorecards"], queryFn: () => customFetch<unknown>(`/api/vendors/${vendorId}/scorecards`), enabled: !!vendorId, ...(options as object) });
}

export function useCreateVendorScorecard(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({ mutationFn: ({ vendorId, ...data }: { vendorId: string } & Record<string, unknown>) => customFetch<unknown>(`/api/vendors/${vendorId}/scorecards`, { method: "POST", body: JSON.stringify(data) }), onSuccess: (_data: unknown, vars: unknown) => qc.invalidateQueries({ queryKey: ["vendors", (vars as { vendorId: string }).vendorId, "scorecards"] }), ...(options as object) });
}
