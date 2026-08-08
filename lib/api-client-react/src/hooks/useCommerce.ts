/**
 * Shared React Query hooks for commerce-service.
 */
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import type { UseQueryOptions, UseMutationOptions } from "@tanstack/react-query";
import { customFetch } from "../custom-fetch";

// ─── Query key factories ──────────────────────────────────────────────────────

export const commerceOrdersKeys = {
  all:       ()                    => ["commerce-orders"] as const,
  list:      (p?: Record<string, string>) => ["commerce-orders", "list", p] as const,
  detail:    (id: string)          => ["commerce-orders", "detail", id] as const,
  invoices:  (id: string)          => ["commerce-orders", "invoices", id] as const,
  shipments: (id: string)          => ["commerce-orders", "shipments", id] as const,
  returns:   (id: string)          => ["commerce-orders", "returns", id] as const,
  activity:  (id: string)          => ["commerce-orders", "activity", id] as const,
};

export const commerceContractsKeys = {
  all:      ()                    => ["commerce-contracts"] as const,
  list:     (p?: Record<string, string>) => ["commerce-contracts", "list", p] as const,
  detail:   (id: string)          => ["commerce-contracts", "detail", id] as const,
  billing:  (id: string)          => ["commerce-contracts", "billing", id] as const,
  invoices: (id: string)          => ["commerce-contracts", "invoices", id] as const,
  activity: (id: string)          => ["commerce-contracts", "activity", id] as const,
};

export const commerceInvoicesKeys = {
  all:    ()                    => ["commerce-invoices"] as const,
  list:   (p?: Record<string, string>) => ["commerce-invoices", "list", p] as const,
  detail: (id: string)          => ["commerce-invoices", "detail", id] as const,
};

// ─── Orders hooks ─────────────────────────────────────────────────────────────

export function useCommerceOrders(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({
    queryKey: commerceOrdersKeys.list(params),
    queryFn: () => customFetch<unknown>(`/api/commerce/orders${params ? `?${new URLSearchParams(params)}` : ""}`),
    ...(options as object),
  });
}

export function useCommerceOrder(id: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: commerceOrdersKeys.detail(id),
    queryFn: () => customFetch<unknown>(`/api/commerce/orders/${id}`),
    enabled: !!id,
    ...(options as object),
  });
}

export function useCreateCommerceOrder(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>("/api/commerce/orders", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: commerceOrdersKeys.all() }),
    ...(options as object),
  });
}

export function useUpdateCommerceOrder(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: ({ id, ...data }: { id: string } & Record<string, unknown>) =>
      customFetch<unknown>(`/api/commerce/orders/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
    onSuccess: (_data: unknown, vars: unknown) => {
      const { id } = vars as { id: string };
      qc.invalidateQueries({ queryKey: commerceOrdersKeys.detail(id) });
      qc.invalidateQueries({ queryKey: commerceOrdersKeys.all() });
    },
    ...(options as object),
  });
}

export function useConfirmCommerceOrder(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (id: string) => customFetch<unknown>(`/api/commerce/orders/${id}/confirm`, { method: "POST" }),
    onSuccess: (_data: unknown, id: unknown) =>
      qc.invalidateQueries({ queryKey: commerceOrdersKeys.detail(id as string) }),
    ...(options as object),
  });
}

export function useCancelCommerceOrder(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      customFetch<unknown>(`/api/commerce/orders/${id}/cancel`, { method: "POST", body: JSON.stringify({ reason }) }),
    onSuccess: (_data: unknown, vars: unknown) => {
      const { id } = vars as { id: string };
      qc.invalidateQueries({ queryKey: commerceOrdersKeys.detail(id) });
    },
    ...(options as object),
  });
}

export function useCommerceOrderInvoices(id: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: commerceOrdersKeys.invoices(id),
    queryFn: () => customFetch<unknown>(`/api/commerce/invoices?orderId=${id}`),
    enabled: !!id,
    ...(options as object),
  });
}

export function useCommerceOrderShipments(id: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: commerceOrdersKeys.shipments(id),
    queryFn: () => customFetch<unknown>(`/api/commerce/orders/${id}/shipments`),
    enabled: !!id,
    ...(options as object),
  });
}

export function useCommerceOrderReturns(id: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: commerceOrdersKeys.returns(id),
    queryFn: () => customFetch<unknown>(`/api/commerce/orders/${id}/returns`),
    enabled: !!id,
    ...(options as object),
  });
}

export function useCommerceOrderActivity(id: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: commerceOrdersKeys.activity(id),
    queryFn: () => customFetch<unknown>(`/api/collab/activity?entityType=order&entityId=${id}`),
    enabled: !!id,
    ...(options as object),
  });
}

// ─── Contracts hooks ──────────────────────────────────────────────────────────

export function useCommerceContracts(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({
    queryKey: commerceContractsKeys.list(params),
    queryFn: () => customFetch<unknown>(`/api/commerce/contracts${params ? `?${new URLSearchParams(params)}` : ""}`),
    ...(options as object),
  });
}

export function useCommerceContract(id: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: commerceContractsKeys.detail(id),
    queryFn: () => customFetch<unknown>(`/api/commerce/contracts/${id}`),
    enabled: !!id,
    ...(options as object),
  });
}

export function useCreateCommerceContract(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>("/api/commerce/contracts", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: commerceContractsKeys.all() }),
    ...(options as object),
  });
}

export function useUpdateCommerceContract(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: ({ id, ...data }: { id: string } & Record<string, unknown>) =>
      customFetch<unknown>(`/api/commerce/contracts/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: commerceContractsKeys.all() }),
    ...(options as object),
  });
}

export function useCommerceContractBilling(id: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: commerceContractsKeys.billing(id),
    queryFn: () => customFetch<unknown>(`/api/commerce/contracts/${id}/billing-schedules`),
    enabled: !!id,
    ...(options as object),
  });
}

export function useCommerceContractInvoices(id: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: commerceContractsKeys.invoices(id),
    queryFn: () => customFetch<unknown>(`/api/commerce/invoices?contractId=${id}`),
    enabled: !!id,
    ...(options as object),
  });
}

// ─── Invoices hooks ───────────────────────────────────────────────────────────

export function useCommerceInvoices(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({
    queryKey: commerceInvoicesKeys.list(params),
    queryFn: () => customFetch<unknown>(`/api/commerce/invoices${params ? `?${new URLSearchParams(params)}` : ""}`),
    ...(options as object),
  });
}

export function useCommerceInvoice(id: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: commerceInvoicesKeys.detail(id),
    queryFn: () => customFetch<unknown>(`/api/commerce/invoices/${id}`),
    enabled: !!id,
    ...(options as object),
  });
}

export function useCreateCommerceInvoice(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>("/api/commerce/invoices", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: commerceInvoicesKeys.all() }),
    ...(options as object),
  });
}

// ─── Subscriptions & billing hooks ───────────────────────────────────────────

export function useCommerceSubscriptions(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({
    queryKey: ["commerce-subscriptions", params],
    queryFn: () => customFetch<unknown>(`/api/commerce/subscriptions${params ? `?${new URLSearchParams(params)}` : ""}`),
    ...(options as object),
  });
}

export function useCommerceReturnOrders(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({
    queryKey: ["commerce-return-orders", params],
    queryFn: () => customFetch<unknown>(`/api/commerce/return-orders${params ? `?${new URLSearchParams(params)}` : ""}`),
    ...(options as object),
  });
}

export function useCommerceRevenueRecognition(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({
    queryKey: ["commerce-revenue-recognition", params],
    queryFn: () => customFetch<unknown>(`/api/commerce/revenue-recognition${params ? `?${new URLSearchParams(params)}` : ""}`),
    ...(options as object),
  });
}

export function useCommerceBillingSchedules(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({
    queryKey: ["commerce-billing-schedules", params],
    queryFn: () => customFetch<unknown>(`/api/commerce/billing-schedules${params ? `?${new URLSearchParams(params)}` : ""}`),
    ...(options as object),
  });
}

export function useCommerceCheckoutSessions(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({ queryKey: ["commerce-checkout-sessions", params], queryFn: () => customFetch<unknown>(`/api/commerce/checkout-sessions${params ? `?${new URLSearchParams(params)}` : ""}`), ...(options as object) });
}

export function useCreateCommerceCheckoutSession(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({ mutationFn: (data: Record<string, unknown>) => customFetch<unknown>("/api/commerce/checkout-sessions", { method: "POST", body: JSON.stringify(data) }), onSuccess: () => qc.invalidateQueries({ queryKey: ["commerce-checkout-sessions"] }), ...(options as object) });
}
