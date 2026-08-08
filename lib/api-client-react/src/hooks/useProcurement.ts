/**
 * Shared React Query hooks for procurement-service.
 */
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import type { UseQueryOptions, UseMutationOptions } from "@tanstack/react-query";
import { customFetch } from "../custom-fetch";

export const procurementKeys = {
  purchaseOrders:   (p?: Record<string, string>) => ["procurement-pos", p] as const,
  purchaseOrder:    (id: string)                 => ["procurement-pos", "detail", id] as const,
  purchaseRequests: (p?: Record<string, string>) => ["procurement-prs", p] as const,
  rfqs:             (p?: Record<string, string>) => ["procurement-rfqs", p] as const,
  rfq:              (id: string)                 => ["procurement-rfqs", "detail", id] as const,
  goodsReceipts:    (p?: Record<string, string>) => ["procurement-goods-receipts", p] as const,
  inventory:        (p?: Record<string, string>) => ["procurement-inventory", p] as const,
  warehouses:       ()                           => ["procurement-warehouses"] as const,
  shipments:        (p?: Record<string, string>) => ["procurement-shipments", p] as const,
  landedCosts:      (p?: Record<string, string>) => ["procurement-landed-costs", p] as const,
  threeWayMatch:    (p?: Record<string, string>) => ["procurement-three-way-match", p] as const,
  traceability:     (p?: Record<string, string>) => ["procurement-traceability", p] as const,
  demandForecasts:  (p?: Record<string, string>) => ["procurement-demand-forecasts", p] as const,
  vendorEvaluations:(p?: Record<string, string>) => ["procurement-vendor-evaluations", p] as const,
};

// ─── Purchase Orders hooks ────────────────────────────────────────────────────

export function useDeletePurchaseOrder(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (id: string) =>
      customFetch<unknown>(`/api/procurement/purchase-orders/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: procurementKeys.purchaseOrders() }),
    ...(options as object),
  });
}

export function usePurchaseOrders(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({
    queryKey: procurementKeys.purchaseOrders(params),
    queryFn: () => customFetch<unknown>(`/api/procurement/purchase-orders${params ? `?${new URLSearchParams(params)}` : ""}`),
    ...(options as object),
  });
}

export function usePurchaseOrder(id: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: procurementKeys.purchaseOrder(id),
    queryFn: () => customFetch<unknown>(`/api/procurement/purchase-orders/${id}`),
    enabled: !!id,
    ...(options as object),
  });
}

export function useCreatePurchaseOrder(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>("/api/procurement/purchase-orders", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: procurementKeys.purchaseOrders() }),
    ...(options as object),
  });
}

export function useUpdatePurchaseOrder(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: ({ id, ...data }: { id: string } & Record<string, unknown>) =>
      customFetch<unknown>(`/api/procurement/purchase-orders/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: procurementKeys.purchaseOrders() }),
    ...(options as object),
  });
}

// ─── Purchase Requests hooks ──────────────────────────────────────────────────

export function usePurchaseRequests(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({
    queryKey: procurementKeys.purchaseRequests(params),
    queryFn: () => customFetch<unknown>(`/api/procurement/purchase-requests${params ? `?${new URLSearchParams(params)}` : ""}`),
    ...(options as object),
  });
}

export function useCreatePurchaseRequest(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>("/api/procurement/purchase-requests", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: procurementKeys.purchaseRequests() }),
    ...(options as object),
  });
}

export function useUpdatePurchaseRequest(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: ({ id, ...data }: { id: string } & Record<string, unknown>) =>
      customFetch<unknown>(`/api/procurement/purchase-requests/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: procurementKeys.purchaseRequests() }),
    ...(options as object),
  });
}

export function useDeletePurchaseRequest(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (id: string) =>
      customFetch<unknown>(`/api/procurement/purchase-requests/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: procurementKeys.purchaseRequests() }),
    ...(options as object),
  });
}

// ─── RFQ hooks ────────────────────────────────────────────────────────────────

export function useProcurementRfqs(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({
    queryKey: procurementKeys.rfqs(params),
    queryFn: () => customFetch<unknown>(`/api/procurement/rfqs${params ? `?${new URLSearchParams(params)}` : ""}`),
    ...(options as object),
  });
}

export function useProcurementRfq(id: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: procurementKeys.rfq(id),
    queryFn: () => customFetch<unknown>(`/api/procurement/rfqs/${id}`),
    enabled: !!id,
    ...(options as object),
  });
}

export function useCreateProcurementRfq(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>("/api/procurement/rfqs", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: procurementKeys.rfqs() }),
    ...(options as object),
  });
}

export function useUpdateProcurementRfq(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: ({ id, ...data }: { id: string } & Record<string, unknown>) =>
      customFetch<unknown>(`/api/procurement/rfqs/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: procurementKeys.rfqs() }),
    ...(options as object),
  });
}

export function useDeleteProcurementRfq(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (id: string) =>
      customFetch<unknown>(`/api/procurement/rfqs/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: procurementKeys.rfqs() }),
    ...(options as object),
  });
}

// ─── Goods Receipt hooks ──────────────────────────────────────────────────────

export function useGoodsReceipts(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({
    queryKey: procurementKeys.goodsReceipts(params),
    queryFn: () => customFetch<unknown>(`/api/procurement/goods-receipts${params ? `?${new URLSearchParams(params)}` : ""}`),
    ...(options as object),
  });
}

export function useCreateGoodsReceipt(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>("/api/procurement/goods-receipts", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: procurementKeys.goodsReceipts() }),
    ...(options as object),
  });
}

export function useUpdateGoodsReceipt(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: ({ poId, receiptId, ...data }: { poId: string; receiptId: string } & Record<string, unknown>) =>
      customFetch<unknown>(`/api/procurement/purchase-orders/${poId}/goods-receipts/${receiptId}`, { method: "PATCH", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: procurementKeys.goodsReceipts() }),
    ...(options as object),
  });
}

export function useDeleteGoodsReceipt(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: ({ poId, receiptId }: { poId: string; receiptId: string }) =>
      customFetch<unknown>(`/api/procurement/purchase-orders/${poId}/goods-receipts/${receiptId}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: procurementKeys.goodsReceipts() }),
    ...(options as object),
  });
}

// ─── Inventory hooks ──────────────────────────────────────────────────────────

export function useProcurementInventory(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({
    queryKey: procurementKeys.inventory(params),
    queryFn: () => customFetch<unknown>(`/api/procurement/inventory${params ? `?${new URLSearchParams(params)}` : ""}`),
    ...(options as object),
  });
}

export function useCreateProcurementInventory(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>("/api/procurement/inventory", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: procurementKeys.inventory() }),
    ...(options as object),
  });
}

// ─── Warehouses hooks ─────────────────────────────────────────────────────────

export function useProcurementWarehouses(options?: UseQueryOptions) {
  return useQuery({
    queryKey: procurementKeys.warehouses(),
    queryFn: () => customFetch<unknown>("/api/procurement/warehouses"),
    ...(options as object),
  });
}

// ─── Shipments hooks ──────────────────────────────────────────────────────────

export function useProcurementShipments(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({
    queryKey: procurementKeys.shipments(params),
    queryFn: () => customFetch<unknown>(`/api/procurement/shipments${params ? `?${new URLSearchParams(params)}` : ""}`),
    ...(options as object),
  });
}

// ─── Landed Costs hooks ───────────────────────────────────────────────────────

export function useLandedCosts(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({
    queryKey: procurementKeys.landedCosts(params),
    queryFn: () => customFetch<unknown>(`/api/procurement/landed-costs${params ? `?${new URLSearchParams(params)}` : ""}`),
    ...(options as object),
  });
}

export function useCreateLandedCost(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>("/api/procurement/landed-costs", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: procurementKeys.landedCosts() }),
    ...(options as object),
  });
}

// ─── Three-Way Match hooks ────────────────────────────────────────────────────

export function useThreeWayMatch(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({
    queryKey: procurementKeys.threeWayMatch(params),
    queryFn: () => customFetch<unknown>(`/api/procurement/three-way-match${params ? `?${new URLSearchParams(params)}` : ""}`),
    ...(options as object),
  });
}

export function useMatchPurchaseOrderInvoice(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: ({ purchaseOrderId, invoiceId }: { purchaseOrderId: string; invoiceId: string }) => customFetch<unknown>(`/api/procurement/purchase-orders/${purchaseOrderId}/match-invoice`, { method: "POST", body: JSON.stringify({ invoiceId }) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: procurementKeys.threeWayMatch() }),
    ...(options as object),
  });
}

// ─── Traceability hooks ───────────────────────────────────────────────────────

export function useProcurementTraceability(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({
    queryKey: procurementKeys.traceability(params),
    queryFn: () => customFetch<unknown>(`/api/procurement/traceability${params ? `?${new URLSearchParams(params)}` : ""}`),
    ...(options as object),
  });
}

// ─── Demand Forecasts hooks ───────────────────────────────────────────────────

export function useDemandForecasts(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({
    queryKey: procurementKeys.demandForecasts(params),
    queryFn: () => customFetch<unknown>(`/api/procurement/demand-forecasts${params ? `?${new URLSearchParams(params)}` : ""}`),
    ...(options as object),
  });
}

export function useCreateDemandForecast(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>("/api/procurement/demand-forecasts", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: procurementKeys.demandForecasts() }),
    ...(options as object),
  });
}

// ─── Vendor Evaluations hooks ─────────────────────────────────────────────────

export function useVendorEvaluations(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({
    queryKey: procurementKeys.vendorEvaluations(params),
    queryFn: () => customFetch<unknown>(`/api/procurement/vendor-evaluations${params ? `?${new URLSearchParams(params)}` : ""}`),
    ...(options as object),
  });
}

export function useCreateVendorEvaluation(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>("/api/procurement/vendor-evaluations", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: procurementKeys.vendorEvaluations() }),
    ...(options as object),
  });
}

// ─── Aliases used by frontend pages ──────────────────────────────────────────

/** Alias for useDemandForecasts — used by DemandForecasts.tsx */
export const useListDemandForecasts = useDemandForecasts;

/** Alias for useProcurementInventory — used by InventoryLevels.tsx */
export const useListInventory = useProcurementInventory;
