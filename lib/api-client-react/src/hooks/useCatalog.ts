/**
 * Shared React Query hooks for catalog-service.
 */
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import type { UseQueryOptions, UseMutationOptions } from "@tanstack/react-query";
import { customFetch } from "../custom-fetch";

export const catalogKeys = {
  products:     (p?: Record<string, string>) => ["catalog-products", p] as const,
  product:      (id: string)                 => ["catalog-products", "detail", id] as const,
  skus:         (p?: Record<string, string>) => ["catalog-skus", p] as const,
  sku:          (id: string)                 => ["catalog-skus", "detail", id] as const,
  skuVariants:  (id: string)                 => ["catalog-skus", "variants", id] as const,
  bundles:      (p?: Record<string, string>) => ["catalog-bundles", p] as const,
  bundle:       (id: string)                 => ["catalog-bundles", "detail", id] as const,
  pricingTiers: (skuId: string)              => ["catalog-pricing-tiers", skuId] as const,
  categories:   ()                           => ["catalog-categories"] as const,
  category:     (id: string)                 => ["catalog-categories", "detail", id] as const,
  attributes:   ()                           => ["catalog-attributes"] as const,
};

// ─── Products hooks ───────────────────────────────────────────────────────────

export function useCatalogProducts(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({
    queryKey: catalogKeys.products(params),
    queryFn: () => customFetch<unknown>(`/api/catalog/products${params ? `?${new URLSearchParams(params)}` : ""}`),
    ...(options as object),
  });
}

export function useCatalogProduct(id: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: catalogKeys.product(id),
    queryFn: () => customFetch<unknown>(`/api/catalog/products/${id}`),
    enabled: !!id,
    ...(options as object),
  });
}

export function useCreateCatalogProduct(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>("/api/catalog/products", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: catalogKeys.products() }),
    ...(options as object),
  });
}

export function useUpdateCatalogProduct(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: ({ id, ...data }: { id: string } & Record<string, unknown>) =>
      customFetch<unknown>(`/api/catalog/products/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: catalogKeys.products() }),
    ...(options as object),
  });
}

export function useDeleteCatalogProduct(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (id: string) => customFetch<unknown>(`/api/catalog/products/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: catalogKeys.products() }),
    ...(options as object),
  });
}

// ─── SKUs hooks ───────────────────────────────────────────────────────────────

export function useCatalogSkus(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({
    queryKey: catalogKeys.skus(params),
    queryFn: () => customFetch<unknown>(`/api/catalog/skus${params ? `?${new URLSearchParams(params)}` : ""}`),
    ...(options as object),
  });
}

export function useCatalogSku(id: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: catalogKeys.sku(id),
    queryFn: () => customFetch<unknown>(`/api/catalog/skus/${id}`),
    enabled: !!id,
    ...(options as object),
  });
}

export function useCreateCatalogSku(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>("/api/catalog/skus", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: catalogKeys.skus() }),
    ...(options as object),
  });
}

export function useUpdateCatalogSku(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: ({ id, ...data }: { id: string } & Record<string, unknown>) =>
      customFetch<unknown>(`/api/catalog/skus/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: catalogKeys.skus() }),
    ...(options as object),
  });
}

export function useCatalogSkuVariants(skuId: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: catalogKeys.skuVariants(skuId),
    queryFn: () => customFetch<unknown>(`/api/catalog/skus/${skuId}/variants`),
    enabled: !!skuId,
    ...(options as object),
  });
}

export function useCreateCatalogSkuVariant(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: ({ skuId, ...data }: { skuId: string } & Record<string, unknown>) =>
      customFetch<unknown>(`/api/catalog/skus/${skuId}/variants`, { method: "POST", body: JSON.stringify(data) }),
    onSuccess: (_data: unknown, vars: unknown) => {
      const { skuId } = vars as { skuId: string };
      qc.invalidateQueries({ queryKey: catalogKeys.skuVariants(skuId) });
    },
    ...(options as object),
  });
}

// ─── Pricing Tiers hooks ──────────────────────────────────────────────────────

export function useCatalogPricingTiers(skuId: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: catalogKeys.pricingTiers(skuId),
    queryFn: () => customFetch<unknown>(`/api/catalog/pricing-tiers?skuId=${skuId}`),
    enabled: !!skuId,
    ...(options as object),
  });
}

export function useCreateCatalogPricingTier(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>("/api/catalog/pricing-tiers", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: (_data: unknown, vars: unknown) => {
      const { skuId } = vars as { skuId?: string };
      if (skuId) qc.invalidateQueries({ queryKey: catalogKeys.pricingTiers(skuId) });
    },
    ...(options as object),
  });
}

// ─── Bundles hooks ────────────────────────────────────────────────────────────

export function useCatalogBundles(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({
    queryKey: catalogKeys.bundles(params),
    queryFn: () => customFetch<unknown>(`/api/catalog/bundles${params ? `?${new URLSearchParams(params)}` : ""}`),
    ...(options as object),
  });
}

export function useCatalogBundle(id: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: catalogKeys.bundle(id),
    queryFn: () => customFetch<unknown>(`/api/catalog/bundles/${id}`),
    enabled: !!id,
    ...(options as object),
  });
}

export function useCreateCatalogBundle(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>("/api/catalog/bundles", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: catalogKeys.bundles() }),
    ...(options as object),
  });
}

export function useUpdateCatalogBundle(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: ({ id, ...data }: { id: string } & Record<string, unknown>) =>
      customFetch<unknown>(`/api/catalog/bundles/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: catalogKeys.bundles() }),
    ...(options as object),
  });
}

export function useDeleteCatalogBundle(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (id: string) => customFetch<unknown>(`/api/catalog/bundles/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: catalogKeys.bundles() }),
    ...(options as object),
  });
}

// ─── Categories & Attributes hooks ───────────────────────────────────────────

export function useCatalogCategories(options?: UseQueryOptions) {
  return useQuery({
    queryKey: catalogKeys.categories(),
    queryFn: () => customFetch<unknown>("/api/catalog/categories"),
    ...(options as object),
  });
}

export function useCatalogCategory(id: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: catalogKeys.category(id),
    queryFn: () => customFetch<unknown>(`/api/catalog/categories/${id}`),
    enabled: !!id,
    ...(options as object),
  });
}

export function useCreateCatalogCategory(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>("/api/catalog/categories", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: catalogKeys.categories() }),
    ...(options as object),
  });
}

export function useUpdateCatalogCategory(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: ({ id, ...data }: { id: string } & Record<string, unknown>) =>
      customFetch<unknown>(`/api/catalog/categories/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: catalogKeys.categories() }),
    ...(options as object),
  });
}

export function useDeleteCatalogCategory(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (id: string) => customFetch<unknown>(`/api/catalog/categories/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: catalogKeys.categories() }),
    ...(options as object),
  });
}

export function useCatalogAttributes(options?: UseQueryOptions) {
  return useQuery({
    queryKey: catalogKeys.attributes(),
    queryFn: () => customFetch<unknown>("/api/catalog/attributes"),
    ...(options as object),
  });
}
