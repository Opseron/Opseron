/**
 * Re-exports all quotation hooks from the shared API client.
 */
export {
  quotationsKeys,
  useQuotations,
  useQuotation,
  useCreateQuotation,
  useUpdateQuotation,
  useDeleteQuotation,
  useAddQuotationLineItem,
  useDeleteQuotationLineItem,
  useSubmitQuotation,
  useApproveQuotation,
  useRejectQuotation,
  useSendQuotation,
  useDuplicateQuotation,
  useQuotationVersions,
  useQuotationApprovals,
  useQuoteTemplates,
  useCreateQuoteTemplate,
  useUpdateQuoteTemplate,
  useDeleteQuoteTemplate,
  useCpqRules,
  useCreateCpqRule,
  useUpdateCpqRule,
  useDeleteCpqRule,
  useTaxRates,
  useCreateTaxRate,
  useUpdateTaxRate,
  useQuoteWinLossAnalytics,
  useQuoteExpiringList,
  useExtendQuoteExpiry,
  useQuoteDiscountRules,
  useApplyQuoteDiscount,
} from "@workspace/api-client-react";

// ─── Module-specific hooks with toast notifications ───────────────────────────

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { customFetch, quotationsKeys } from "@workspace/api-client-react";

interface WinLossData {
  won?: number;
  lost?: number;
  byReason?: Array<{ reason: string; count: number }>;
  byRep?: Array<{ rep: string; won: number; lost: number }>;
  byProduct?: Array<{ product: string; won: number; lost: number }>;
  byDiscountLevel?: Array<{ level: string; won: number; lost: number }>;
}

interface CycleTimeData {
  avgDays?: number;
  byStage?: Array<{ stage: string; avgDays: number }>;
}

interface DiscountData {
  avgDiscount?: number;
  byProduct?: Array<{ product: string; avgDiscount: number }>;
  byRep?: Array<{ rep: string; avgDiscount: number }>;
  bySegment?: Array<{ segment: string; avgDiscount: number }>;
}

interface ConversionData {
  quoteToOrder?: number;
  byPeriod?: Array<{ period: string; rate: number; quotes: number; orders: number }>;
}

interface CpqAnalyticsData {
  mostTriggered?: { name: string; count: number }[];
  violationRate?: number;
  avgPriceImpact?: number;
}

export function useAddLineItem(quotationId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>(`/api/quotations/${quotationId}/items`, { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: quotationsKeys.detail(quotationId) }); toast.success("Item added"); },
    onError: () => toast.error("Failed to add item"),
  });
}

export function useDeleteLineItem(quotationId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (itemId: string) =>
      customFetch<unknown>(`/api/quotations/${quotationId}/items/${itemId}`, { method: "DELETE" }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: quotationsKeys.detail(quotationId) }); toast.success("Item removed"); },
    onError: () => toast.error("Failed to remove item"),
  });
}

export function useBundles() {
  return useQuery({
    queryKey: ["catalog-bundles"],
    queryFn: () => customFetch<unknown>("/api/catalog/bundles"),
  });
}

export function useConfigureBundle(quotationId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>(`/api/quotations/${quotationId}/configure`, { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: quotationsKeys.detail(quotationId) }); toast.success("Bundle added to quote"); },
    onError: () => toast.error("Failed to configure bundle"),
  });
}

export function useApplyDiscount(quotationId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>(`/api/quotations/${quotationId}/apply-discount`, { method: "POST", body: JSON.stringify(data) }),
    onSuccess: (result: unknown) => {
      qc.invalidateQueries({ queryKey: quotationsKeys.detail(quotationId) });
      const r = result as { requiresApproval?: boolean } | undefined;
      if (r?.requiresApproval) {
        toast.warning("Discount requires approval — submit quote for review");
      } else {
        toast.success("Discount applied");
      }
    },
    onError: () => toast.error("Failed to apply discount"),
  });
}

export function useQuoteTemplate(id: string) {
  return useQuery({
    queryKey: quotationsKeys.templates({ id }),
    queryFn: () => customFetch<unknown>(`/api/quote-templates/${id}`),
    enabled: !!id,
  });
}

export function useCpqRule(id: string) {
  return useQuery({
    queryKey: quotationsKeys.cpqRules({ id }),
    queryFn: () => customFetch<unknown>(`/api/quotations/cpq-rules/${id}`),
    enabled: !!id,
  });
}

export function useSimulateCpqRules() {
  return useMutation({
    mutationFn: (data: { lineItems: unknown[]; productConfig: Record<string, unknown> }) =>
      customFetch<unknown>("/api/quotations/cpq-rules/simulate", { method: "POST", body: JSON.stringify(data) }),
    onError: () => toast.error("Simulation failed"),
  });
}

export function useCpqRuleAnalytics() {
  return useQuery<CpqAnalyticsData>({
    queryKey: ["cpq-rules", "analytics"],
    queryFn: () => customFetch<CpqAnalyticsData>("/api/quotations/cpq-rules/analytics"),
  });
}

export function useWinLossAnalytics() {
  return useQuery<WinLossData>({
    queryKey: quotationsKeys.analytics("win-loss"),
    queryFn: () => customFetch<WinLossData>("/api/quotations/analytics/win-loss"),
  });
}

export function useCycleTimeAnalytics() {
  return useQuery<CycleTimeData>({
    queryKey: quotationsKeys.analytics("cycle-time"),
    queryFn: () => customFetch<CycleTimeData>("/api/quotations/analytics/cycle-time"),
  });
}

export function useDiscountAnalytics() {
  return useQuery<DiscountData>({
    queryKey: quotationsKeys.analytics("discount"),
    queryFn: () => customFetch<DiscountData>("/api/quotations/analytics/discount"),
  });
}

export function useConversionRateAnalytics() {
  return useQuery<ConversionData>({
    queryKey: quotationsKeys.analytics("conversion-rate"),
    queryFn: () => customFetch<ConversionData>("/api/quotations/analytics/conversion-rate"),
  });
}

export function useExpiringQuotes() {
  return useQuery({
    queryKey: quotationsKeys.expiring(),
    queryFn: () => customFetch<unknown>("/api/quotations/expiring"),
  });
}

export function useExtendQuoteExpiry_withToast() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...data }: { id: string; newExpiryDate: string; reason: string }) =>
      customFetch<unknown>(`/api/quotations/${id}/extend-expiry`, { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: quotationsKeys.expiring() });
      qc.invalidateQueries({ queryKey: quotationsKeys.all() });
      toast.success("Expiry date extended");
    },
    onError: () => toast.error("Failed to extend expiry date"),
  });
}

export function useDeleteTaxRate() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      customFetch<unknown>(`/api/quotations/tax-rates/${id}`, { method: "DELETE" }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: quotationsKeys.taxRates() }); toast.success("Tax rate deleted"); },
    onError: () => toast.error("Failed to delete tax rate"),
  });
}
