/**
 * Shared React Query hooks for finance-service.
 */
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import type { UseQueryOptions, UseMutationOptions } from "@tanstack/react-query";
import { customFetch } from "../custom-fetch";

// ─── Query key factories ──────────────────────────────────────────────────────

export const financeInvoicesKeys = {
  all:      ()                    => ["finance-invoices"] as const,
  list:     (p?: Record<string, string>) => ["finance-invoices", "list", p] as const,
  detail:   (id: string)          => ["finance-invoices", "detail", id] as const,
  payments: (id: string)          => ["finance-invoices", "payments", id] as const,
  journal:  (id: string)          => ["finance-invoices", "journal", id] as const,
  timeline: (id: string)          => ["finance-invoices", "timeline", id] as const,
};

export const financeKeys = {
  ledger:           ()                    => ["finance-ledger"] as const,
  journalEntries:   (p?: Record<string, string>) => ["finance-journal-entries", p] as const,
  accounts:         (p?: Record<string, string>) => ["finance-accounts", p] as const,
  analyticAccounts: (p?: Record<string, string>) => ["finance-analytic-accounts", p] as const,
  payments:         (p?: Record<string, string>) => ["finance-payments", p] as const,
  dunning:          (p?: Record<string, string>) => ["finance-dunning", p] as const,
  budgets:          (p?: Record<string, string>) => ["finance-budgets", p] as const,
  exchangeRates:    ()                    => ["finance-exchange-rates"] as const,
  expenseReports:   (p?: Record<string, string>) => ["finance-expense-reports", p] as const,
  fixedAssets:      (p?: Record<string, string>) => ["finance-fixed-assets", p] as const,
  auditLog:         (p?: Record<string, string>) => ["finance-audit-log", p] as const,
  bankAccounts:     ()                    => ["finance-bank-accounts"] as const,
  recurringEntries: ()                    => ["finance-recurring-entries"] as const,
};

// ─── Invoice hooks ────────────────────────────────────────────────────────────

export function useFinanceInvoice(id: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: financeInvoicesKeys.detail(id),
    queryFn: async () => {
      // Try customer invoice first, fall back to vendor invoice
      try {
        return await customFetch<unknown>(`/api/finance/customer-invoices/${id}`);
      } catch {
        return customFetch<unknown>(`/api/finance/vendor-invoices/${id}`);
      }
    },
    enabled: !!id,
    retry: false,
    ...(options as object),
  });
}

export function useFinanceCustomerInvoices(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({
    queryKey: financeInvoicesKeys.list(params),
    queryFn: () => customFetch<unknown>(`/api/finance/customer-invoices${params ? `?${new URLSearchParams(params)}` : ""}`),
    ...(options as object),
  });
}

export function useCreateFinanceCustomerInvoice(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>("/api/finance/customer-invoices", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: financeInvoicesKeys.all() }),
    ...(options as object),
  });
}

export function useUpdateFinanceInvoice(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: ({ id, ...data }: { id: string } & Record<string, unknown>) =>
      customFetch<unknown>(`/api/finance/customer-invoices/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
    onSuccess: (_data: unknown, vars: unknown) => {
      const { id } = vars as { id: string };
      qc.invalidateQueries({ queryKey: financeInvoicesKeys.detail(id) });
    },
    ...(options as object),
  });
}

export function useFinanceInvoicePayments(id: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: financeInvoicesKeys.payments(id),
    queryFn: () => customFetch<unknown>(`/api/finance/payments`),
    enabled: !!id,
    retry: false,
    ...(options as object),
  });
}

export function useFinanceInvoiceJournal(id: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: financeInvoicesKeys.journal(id),
    queryFn: () => customFetch<unknown>(`/api/finance/journal-entries`),
    enabled: !!id,
    retry: false,
    ...(options as object),
  });
}

export function useFinanceInvoiceTimeline(id: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: financeInvoicesKeys.timeline(id),
    queryFn: () => customFetch<unknown>(`/api/collab/graph/timeline/invoice/${id}`),
    enabled: !!id,
    retry: false,
    ...(options as object),
  });
}

// ─── General Ledger & Journal hooks ──────────────────────────────────────────

export function useFinanceLedger(options?: UseQueryOptions) {
  return useQuery({
    queryKey: financeKeys.ledger(),
    queryFn: () => customFetch<unknown>("/api/finance/ledger"),
    ...(options as object),
  });
}

export function useFinanceJournalEntries(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({
    queryKey: financeKeys.journalEntries(params),
    queryFn: () => customFetch<unknown>(`/api/finance/journal-entries${params ? `?${new URLSearchParams(params)}` : ""}`),
    ...(options as object),
  });
}

export function useCreateFinanceJournalEntry(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>("/api/finance/journal-entries", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: financeKeys.journalEntries() }),
    ...(options as object),
  });
}

// ─── Accounts (Chart of Accounts) hooks ──────────────────────────────────────

export function useFinanceAccounts(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({
    queryKey: financeKeys.accounts(params),
    queryFn: () => customFetch<unknown>(`/api/finance/accounts${params ? `?${new URLSearchParams(params)}` : ""}`),
    ...(options as object),
  });
}

export function useCreateFinanceAccount(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>("/api/finance/accounts", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: financeKeys.accounts() }),
    ...(options as object),
  });
}

// ─── Analytic Accounts hooks ──────────────────────────────────────────────────

export function useFinanceAnalyticAccounts(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({
    queryKey: financeKeys.analyticAccounts(params),
    queryFn: () => customFetch<unknown>(`/api/finance/analytic-accounts${params ? `?${new URLSearchParams(params)}` : ""}`),
    ...(options as object),
  });
}

export function useCreateFinanceAnalyticAccount(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>("/api/finance/analytic-accounts", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: financeKeys.analyticAccounts() }),
    ...(options as object),
  });
}

// ─── Payments hooks ───────────────────────────────────────────────────────────

export function useFinancePayments(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({
    queryKey: financeKeys.payments(params),
    queryFn: () => customFetch<unknown>(`/api/finance/payments${params ? `?${new URLSearchParams(params)}` : ""}`),
    ...(options as object),
  });
}

export function useRecordFinancePayment(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>("/api/finance/payments", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: financeKeys.payments() });
      qc.invalidateQueries({ queryKey: financeInvoicesKeys.all() });
    },
    ...(options as object),
  });
}

// ─── Dunning hooks ────────────────────────────────────────────────────────────

export function useFinanceDunning(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({
    queryKey: financeKeys.dunning(params),
    queryFn: () => customFetch<unknown>(`/api/finance/dunning${params ? `?${new URLSearchParams(params)}` : ""}`),
    ...(options as object),
  });
}

// ─── Budgets hooks ────────────────────────────────────────────────────────────

export function useFinanceBudgets(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({
    queryKey: financeKeys.budgets(params),
    queryFn: () => customFetch<unknown>(`/api/finance/budgets${params ? `?${new URLSearchParams(params)}` : ""}`),
    ...(options as object),
  });
}

export function useCreateFinanceBudget(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>("/api/finance/budgets", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: financeKeys.budgets() }),
    ...(options as object),
  });
}

// ─── Exchange Rates hooks ─────────────────────────────────────────────────────

export function useFinanceExchangeRates(options?: UseQueryOptions) {
  return useQuery({
    queryKey: financeKeys.exchangeRates(),
    queryFn: () => customFetch<unknown>("/api/finance/exchange-rates"),
    ...(options as object),
  });
}

export function useCreateFinanceExchangeRate(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>("/api/finance/exchange-rates", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: financeKeys.exchangeRates() }),
    ...(options as object),
  });
}

// ─── Expense Reports hooks ────────────────────────────────────────────────────

export function useFinanceExpenseReports(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({
    queryKey: financeKeys.expenseReports(params),
    queryFn: () => customFetch<unknown>(`/api/finance/expense-reports${params ? `?${new URLSearchParams(params)}` : ""}`),
    ...(options as object),
  });
}

export function useCreateFinanceExpenseReport(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>("/api/finance/expense-reports", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: financeKeys.expenseReports() }),
    ...(options as object),
  });
}

// ─── Fixed Assets hooks ───────────────────────────────────────────────────────

export function useFinanceFixedAssets(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({
    queryKey: financeKeys.fixedAssets(params),
    queryFn: () => customFetch<unknown>(`/api/finance/fixed-assets${params ? `?${new URLSearchParams(params)}` : ""}`),
    ...(options as object),
  });
}

// ─── Audit Log hooks ──────────────────────────────────────────────────────────

export function useFinanceAuditLog(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({
    queryKey: financeKeys.auditLog(params),
    queryFn: () => customFetch<unknown>(`/api/finance/audit-log${params ? `?${new URLSearchParams(params)}` : ""}`),
    ...(options as object),
  });
}

// ─── Bank Accounts hooks ──────────────────────────────────────────────────────

export function useFinanceBankAccounts(options?: UseQueryOptions) {
  return useQuery({
    queryKey: financeKeys.bankAccounts(),
    queryFn: () => customFetch<unknown>("/api/finance/bank-accounts"),
    ...(options as object),
  });
}

// ─── Recurring Entries hooks ──────────────────────────────────────────────────

export function useFinanceRecurringEntries(options?: UseQueryOptions) {
  return useQuery({
    queryKey: financeKeys.recurringEntries(),
    queryFn: () => customFetch<unknown>("/api/finance/recurring-entries"),
    ...(options as object),
  });
}

export function useFinanceGlPostings(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({ queryKey: ["finance-gl-postings", params], queryFn: () => customFetch<unknown>(`/api/finance/gl-postings${params ? `?${new URLSearchParams(params)}` : ""}`), ...(options as object) });
}

export function useCreateFinanceGlPosting(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({ mutationFn: (data: Record<string, unknown>) => customFetch<unknown>("/api/finance/gl-postings", { method: "POST", body: JSON.stringify(data) }), onSuccess: () => qc.invalidateQueries({ queryKey: ["finance-gl-postings"] }), ...(options as object) });
}


