/**
 * Quotations API functions — use customFetch from @workspace/api-client-react.
 */
import { customFetch } from "@workspace/api-client-react";

export interface CurrencyRate {
  code: string;
  name: string;
  symbol: string;
  rate: number;
  [key: string]: unknown;
}

export const fetchQuotations = (params?: Record<string, string>) =>
  customFetch<unknown>(`/api/quotations${params ? `?${new URLSearchParams(params)}` : ""}`);

export const fetchQuotation = (id: string) =>
  customFetch<unknown>(`/api/quotations/${id}`);

export const createQuotation = (data: Record<string, unknown>) =>
  customFetch<unknown>("/api/quotations", { method: "POST", body: JSON.stringify(data) });

export const updateQuotation = (id: string, data: Record<string, unknown>) =>
  customFetch<unknown>(`/api/quotations/${id}`, { method: "PATCH", body: JSON.stringify(data) });

export const deleteQuotation = (id: string) =>
  customFetch<unknown>(`/api/quotations/${id}`, { method: "DELETE" });

export const addLineItem = (id: string, data: Record<string, unknown>) =>
  customFetch<unknown>(`/api/quotations/${id}/items`, { method: "POST", body: JSON.stringify(data) });

export const updateLineItem = (id: string, itemId: string, data: Record<string, unknown>) =>
  customFetch<unknown>(`/api/quotations/${id}/items/${itemId}`, { method: "PATCH", body: JSON.stringify(data) });

export const deleteLineItem = (id: string, itemId: string) =>
  customFetch<unknown>(`/api/quotations/${id}/items/${itemId}`, { method: "DELETE" });

export const submitQuotation = (id: string) =>
  customFetch<unknown>(`/api/quotations/${id}/submit`, { method: "POST" });

export const approveQuotation = (id: string) =>
  customFetch<unknown>(`/api/quotations/${id}/approve`, { method: "POST" });

export const rejectQuotation = (id: string, reason: string) =>
  customFetch<unknown>(`/api/quotations/${id}/reject`, { method: "POST", body: JSON.stringify({ reason }) });

export const sendQuotation = (id: string, data?: Record<string, unknown>) =>
  customFetch<unknown>(`/api/quotations/${id}/send`, { method: "POST", ...(data ? { body: JSON.stringify(data) } : {}) });

export const duplicateQuotation = (id: string) =>
  customFetch<unknown>(`/api/quotations/${id}/duplicate`, { method: "POST" });

export const fetchBundles = () =>
  customFetch<unknown>("/api/catalog/bundles");

export const configureBundle = (quotationId: string, data: Record<string, unknown>) =>
  customFetch<unknown>(`/api/quotations/${quotationId}/configure`, { method: "POST", body: JSON.stringify(data) });

export const fetchDiscountRules = () =>
  customFetch<unknown>("/api/quotations/discount-rules");

export const applyDiscount = (quotationId: string, data: Record<string, unknown>) =>
  customFetch<unknown>(`/api/quotations/${quotationId}/apply-discount`, { method: "POST", body: JSON.stringify(data) });

export const fetchQuoteTemplates = (params?: Record<string, string>) =>
  customFetch<unknown>(`/api/quote-templates${params ? `?${new URLSearchParams(params)}` : ""}`);

export const fetchQuoteTemplate = (id: string) =>
  customFetch<unknown>(`/api/quote-templates/${id}`);

export const createQuoteTemplate = (data: Record<string, unknown>) =>
  customFetch<unknown>("/api/quote-templates", { method: "POST", body: JSON.stringify(data) });

export const updateQuoteTemplate = (id: string, data: Record<string, unknown>) =>
  customFetch<unknown>(`/api/quote-templates/${id}`, { method: "PATCH", body: JSON.stringify(data) });

export const deleteQuoteTemplate = (id: string) =>
  customFetch<unknown>(`/api/quote-templates/${id}`, { method: "DELETE" });

export const applyQuoteTemplate = (templateId: string, quoteId: string) =>
  customFetch<unknown>(`/api/quote-templates/${templateId}/apply/${quoteId}`, { method: "POST" });

export const fetchWinLossAnalytics = () =>
  customFetch<unknown>("/api/quotations/analytics/win-loss");

export const fetchCycleTimeAnalytics = () =>
  customFetch<unknown>("/api/quotations/analytics/cycle-time");

export const fetchDiscountAnalytics = () =>
  customFetch<unknown>("/api/quotations/analytics/discount");

export const fetchConversionRateAnalytics = () =>
  customFetch<unknown>("/api/quotations/analytics/conversion-rate");

export const fetchCpqRules = (params?: Record<string, string>) =>
  customFetch<unknown>(`/api/quotations/cpq-rules${params ? `?${new URLSearchParams(params)}` : ""}`);

export const fetchCpqRule = (id: string) =>
  customFetch<unknown>(`/api/quotations/cpq-rules/${id}`);

export const createCpqRule = (data: Record<string, unknown>) =>
  customFetch<unknown>("/api/quotations/cpq-rules", { method: "POST", body: JSON.stringify(data) });

export const updateCpqRule = (id: string, data: Record<string, unknown>) =>
  customFetch<unknown>(`/api/quotations/cpq-rules/${id}`, { method: "PATCH", body: JSON.stringify(data) });

export const deleteCpqRule = (id: string) =>
  customFetch<unknown>(`/api/quotations/cpq-rules/${id}`, { method: "DELETE" });

export const simulateCpqRules = (data: { lineItems: unknown[]; productConfig: Record<string, unknown> }) =>
  customFetch<{ violations?: { ruleId: string; ruleName: string; message: string; type?: string }[]; recommendations?: { ruleId: string; ruleName: string; description: string; priceImpact?: number }[]; adjustedPrice?: number }>("/api/quotations/cpq-rules/simulate", { method: "POST", body: JSON.stringify(data) });

export const fetchCpqRuleAnalytics = () =>
  customFetch<unknown>("/api/quotations/cpq-rules/analytics");

export const fetchExpiringQuotes = () =>
  customFetch<unknown>("/api/quotations/expiring");

export const extendQuoteExpiry = (id: string, data: { newExpiryDate: string; reason: string }) =>
  customFetch<unknown>(`/api/quotations/${id}/extend-expiry`, { method: "POST", body: JSON.stringify(data) });

export const fetchTaxRates = () =>
  customFetch<unknown>("/api/quotations/tax-rates");

export const createTaxRate = (data: { name: string; rate: number; region?: string; is_default?: boolean }) =>
  customFetch<unknown>("/api/quotations/tax-rates", { method: "POST", body: JSON.stringify(data) });

export const updateTaxRate = (id: string, data: Partial<{ name: string; rate: number; region: string; is_default: boolean }>) =>
  customFetch<unknown>(`/api/quotations/tax-rates/${id}`, { method: "PATCH", body: JSON.stringify(data) });

export const deleteTaxRate = (id: string) =>
  customFetch<unknown>(`/api/quotations/tax-rates/${id}`, { method: "DELETE" });

export const fetchQuoteComments = (quoteId: string) =>
  customFetch<unknown>(`/api/quotations/${quoteId}/comments`);

export const addQuoteComment = (quoteId: string, text: string) =>
  customFetch<unknown>(`/api/quotations/${quoteId}/comments`, { method: "POST", body: JSON.stringify({ text }) });

export const deleteQuoteComment = (quoteId: string, commentId: string) =>
  customFetch<unknown>(`/api/quotations/${quoteId}/comments/${commentId}`, { method: "DELETE" });

export const fetchQuoteViewEvents = (quoteId: string) =>
  customFetch<unknown>(`/api/quotations/${quoteId}/view-events`);

export const trackQuoteView = (quoteId: string, token: string) =>
  customFetch<unknown>(`/api/quotations/${quoteId}/track-view`, { method: "POST", body: JSON.stringify({ token }) });

export const fetchCurrencies = () =>
  customFetch<CurrencyRate[]>("/api/currencies");

export const convertQuoteCurrency = (quoteId: string, targetCurrency: string) =>
  customFetch<unknown>(`/api/quotations/${quoteId}/convert-currency`, { method: "POST", body: JSON.stringify({ targetCurrency }) });

export const calculateQuoteTax = (quoteId: string, taxRateId: string) =>
  customFetch<unknown>(`/api/quotations/${quoteId}/calculate-tax`, { method: "POST", body: JSON.stringify({ taxRateId }) });

export const sendESignRequest = (quoteId: string) =>
  customFetch<unknown>(`/api/quotations/${quoteId}/send-for-signature`, { method: "POST" });
