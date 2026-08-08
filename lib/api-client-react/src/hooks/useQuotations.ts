/**
 * Shared React Query hooks for quotation-service.
 */
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import type { UseQueryOptions, UseMutationOptions } from "@tanstack/react-query";
import { customFetch } from "../custom-fetch";

export const quotationsKeys = {
  all:          ()                    => ["quotations"] as const,
  list:         (p?: Record<string, string>) => ["quotations", "list", p] as const,
  detail:       (id: string)          => ["quotations", "detail", id] as const,
  versions:     (id: string)          => ["quotations", "versions", id] as const,
  approvals:    (id: string)          => ["quotations", "approvals", id] as const,
  templates:    (p?: Record<string, string>) => ["quote-templates", p] as const,
  cpqRules:     (p?: Record<string, string>) => ["cpq-rules", p] as const,
  taxRates:     ()                    => ["tax-rates"] as const,
  analytics:    (type: string)        => ["quote-analytics", type] as const,
  expiring:     ()                    => ["quotes", "expiring"] as const,
  discountRules:()                    => ["discount-rules"] as const,
};

export function useQuotations(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({
    queryKey: quotationsKeys.list(params),
    queryFn: () => customFetch<unknown>(`/api/quotations${params ? `?${new URLSearchParams(params)}` : ""}`),
    ...(options as object),
  });
}

// ─── Quotation record type ────────────────────────────────────────────────────

export interface QuotationRecord {
  id?: string;
  quoteNumber?: string;
  title?: string;
  status?: string;
  currency?: string;
  subtotal?: number | string;
  taxAmount?: number | string;
  tax_amount?: number | string;
  shippingAmount?: number | string;
  shipping_amount?: number | string;
  total?: number | string;
  discountAmount?: number | string;
  marginPercent?: number | string;
  esignStatus?: string;
  esign_status?: string;
  viewCount?: number;
  firstViewedAt?: string;
  first_viewed_at?: string;
  items?: Record<string, unknown>[];
  accountName?: string;
  contactName?: string;
  opportunityName?: string;
  expiryDate?: string;
  paymentTerms?: string;
  notes?: string;
  createdAt?: string;
  updatedAt?: string;
  [key: string]: unknown;
}

export interface QuoteTemplateRecord {
  id: string;
  name: string;
  title?: string;
  description?: string;
  priority?: string;
  type?: string;
  category?: string;
  layout?: string;
  logoUrl?: string;
  logo_url?: string;
  primaryColor?: string;
  primary_color?: string;
  sections?: unknown[];
  isDefault?: boolean;
  is_default?: boolean;
  isActive?: boolean;
  [key: string]: unknown;
}

export function useQuotation(id: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: quotationsKeys.detail(id),
    queryFn: () => customFetch<QuotationRecord>(`/api/quotations/${id}`),
    enabled: !!id,
    ...(options as object),
  });
}

export function useQuoteTemplates(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({
    queryKey: quotationsKeys.templates(params),
    queryFn: () => customFetch<QuoteTemplateRecord[] | { items?: QuoteTemplateRecord[] }>(`/api/quote-templates${params ? `?${new URLSearchParams(params)}` : ""}`),
    ...(options as object),
  });
}

export function useCreateQuotation(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>("/api/quotations", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: quotationsKeys.all() }),
    ...(options as object),
  });
}

export function useUpdateQuotation(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: ({ id, ...data }: { id: string } & Record<string, unknown>) =>
      customFetch<unknown>(`/api/quotations/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: quotationsKeys.all() }),
    ...(options as object),
  });
}

export function useDeleteQuotation(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (id: string) => customFetch<unknown>(`/api/quotations/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: quotationsKeys.all() }),
    ...(options as object),
  });
}

export function useAddQuotationLineItem(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: ({ id, ...data }: { id: string } & Record<string, unknown>) =>
      customFetch<unknown>(`/api/quotations/${id}/items`, { method: "POST", body: JSON.stringify(data) }),
    onSuccess: (_data: unknown, vars: unknown) => {
      const { id } = vars as { id: string };
      qc.invalidateQueries({ queryKey: quotationsKeys.detail(id) });
    },
    ...(options as object),
  });
}

export function useDeleteQuotationLineItem(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: ({ id, itemId }: { id: string; itemId: string }) =>
      customFetch<unknown>(`/api/quotations/${id}/items/${itemId}`, { method: "DELETE" }),
    onSuccess: (_data: unknown, vars: unknown) => {
      const { id } = vars as { id: string };
      qc.invalidateQueries({ queryKey: quotationsKeys.detail(id) });
    },
    ...(options as object),
  });
}

export function useSubmitQuotation(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (id: string) => customFetch<unknown>(`/api/quotations/${id}/submit`, { method: "POST" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: quotationsKeys.all() }),
    ...(options as object),
  });
}

export function useApproveQuotation(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (id: string) => customFetch<unknown>(`/api/quotations/${id}/approve`, { method: "POST" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: quotationsKeys.all() }),
    ...(options as object),
  });
}

export function useRejectQuotation(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      customFetch<unknown>(`/api/quotations/${id}/reject`, { method: "POST", body: JSON.stringify({ reason }) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: quotationsKeys.all() }),
    ...(options as object),
  });
}

export function useSendQuotation(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (id: string) => customFetch<unknown>(`/api/quotations/${id}/send`, { method: "POST" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: quotationsKeys.all() }),
    ...(options as object),
  });
}

export function useDuplicateQuotation(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (id: string) => customFetch<unknown>(`/api/quotations/${id}/duplicate`, { method: "POST" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: quotationsKeys.all() }),
    ...(options as object),
  });
}

export function useQuotationVersions(id: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: quotationsKeys.versions(id),
    queryFn: () => customFetch<unknown>(`/api/quotations/${id}/versions`),
    enabled: !!id,
    ...(options as object),
  });
}

export function useQuotationApprovals(id: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: quotationsKeys.approvals(id),
    queryFn: () => customFetch<unknown>(`/api/quotations/${id}/approvals`),
    enabled: !!id,
    ...(options as object),
  });
}

// ─── Quote Templates hooks ────────────────────────────────────────────────────

export function useCreateQuoteTemplate(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>("/api/quote-templates", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: quotationsKeys.templates() }),
    ...(options as object),
  });
}

export function useUpdateQuoteTemplate(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: ({ id, ...data }: { id: string } & Record<string, unknown>) =>
      customFetch<unknown>(`/api/quote-templates/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: quotationsKeys.templates() }),
    ...(options as object),
  });
}

export function useDeleteQuoteTemplate(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (id: string) => customFetch<unknown>(`/api/quote-templates/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: quotationsKeys.templates() }),
    ...(options as object),
  });
}

// ─── CPQ Rules hooks ──────────────────────────────────────────────────────────

export function useCpqRules(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({
    queryKey: quotationsKeys.cpqRules(params),
    queryFn: () => customFetch<unknown>(`/api/quotations/cpq-rules${params ? `?${new URLSearchParams(params)}` : ""}`),
    ...(options as object),
  });
}

export function useCreateCpqRule(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>("/api/quotations/cpq-rules", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: quotationsKeys.cpqRules() }),
    ...(options as object),
  });
}

export function useUpdateCpqRule(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: ({ id, ...data }: { id: string } & Record<string, unknown>) =>
      customFetch<unknown>(`/api/quotations/cpq-rules/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: quotationsKeys.cpqRules() }),
    ...(options as object),
  });
}

export function useDeleteCpqRule(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (id: string) => customFetch<unknown>(`/api/quotations/cpq-rules/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: quotationsKeys.cpqRules() }),
    ...(options as object),
  });
}

// ─── Tax Rates hooks ──────────────────────────────────────────────────────────

export function useTaxRates(options?: UseQueryOptions) {
  return useQuery({
    queryKey: quotationsKeys.taxRates(),
    queryFn: () => customFetch<unknown>("/api/quotations/tax-rates"),
    ...(options as object),
  });
}

export function useCreateTaxRate(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>("/api/quotations/tax-rates", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: quotationsKeys.taxRates() }),
    ...(options as object),
  });
}

export function useUpdateTaxRate(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: ({ id, ...data }: { id: string } & Record<string, unknown>) =>
      customFetch<unknown>(`/api/quotations/tax-rates/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: quotationsKeys.taxRates() }),
    ...(options as object),
  });
}

// ─── Analytics hooks ──────────────────────────────────────────────────────────

export function useQuoteWinLossAnalytics(options?: UseQueryOptions) {
  return useQuery({
    queryKey: quotationsKeys.analytics("win-loss"),
    queryFn: () => customFetch<unknown>("/api/quotations/analytics/win-loss"),
    ...(options as object),
  });
}

export function useQuoteExpiringList(options?: UseQueryOptions) {
  return useQuery({
    queryKey: quotationsKeys.expiring(),
    queryFn: () => customFetch<unknown>("/api/quotations/expiring"),
    ...(options as object),
  });
}

export function useExtendQuoteExpiry(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: ({ id, days }: { id: string; days: number }) =>
      customFetch<unknown>(`/api/quotations/${id}/extend-expiry`, { method: "PATCH", body: JSON.stringify({ days }) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: quotationsKeys.expiring() }),
    ...(options as object),
  });
}

export function useQuoteDiscountRules(options?: UseQueryOptions) {
  return useQuery({
    queryKey: quotationsKeys.discountRules(),
    queryFn: () => customFetch<unknown>("/api/quotations/discount-rules"),
    ...(options as object),
  });
}

export function useApplyQuoteDiscount(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: ({ quotationId, ...data }: { quotationId: string } & Record<string, unknown>) =>
      customFetch<unknown>(`/api/quotations/${quotationId}/apply-discount`, {
        method: "POST",
        body: JSON.stringify(data),
      }),
    onSuccess: (_data: unknown, vars: unknown) => {
      const { quotationId } = vars as { quotationId: string };
      qc.invalidateQueries({ queryKey: quotationsKeys.detail(quotationId) });
    },
    ...(options as object),
  });
}


