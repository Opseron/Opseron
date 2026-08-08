import { customFetch } from "@workspace/api-client-react";
import React from "react";
import { useQueries } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { ModuleDashboard } from "@shared/components/ModuleDashboard";

// Widgets
import { RevenueByRegionWidget }          from "../widgets/RevenueByRegionWidget";
import { NetIncomeTrendWidget }            from "../widgets/NetIncomeTrendWidget";
import { ExpenseCategoriesWidget }         from "../widgets/ExpenseCategoriesWidget";
import { TopOverdueInvoicesWidget }        from "../widgets/TopOverdueInvoicesWidget";
import { BudgetVsActualsWidget }           from "../widgets/BudgetVsActualsWidget";
import { AccountsReceivableAgingWidget }   from "../widgets/AccountsReceivableAgingWidget";

/* ─── API types ─────────────────────────────────────────────────────────── */
interface GLSummary    { totalAccounts?: number; count?: number; }
interface APSummary    { totalOutstanding?: number; overdueCount?: number; amount?: number; }
interface ARSummary    { totalReceivable?: number; overdueCount?: number; amount?: number; }
interface CashFlowData { inflows?: number; outflows?: number; netCashFlow?: number; points?: unknown[] }
interface FinanceSummary {
  totalRevenue?: number;
  operatingExpenses?: number;
  grossMargin?: number;
  cashOnHand?: number;
  currentRatio?: number;
}

/* ─── Fetchers ──────────────────────────────────────────────────────────── */
async function fetchGLSummary(): Promise<GLSummary> {
  return customFetch<GLSummary>("/api/finance/accounts?summary=true");
}
async function fetchAPSummary(): Promise<APSummary> {
  return customFetch<APSummary>("/api/finance/payable/summary");
}
async function fetchARSummary(): Promise<ARSummary> {
  return customFetch<ARSummary>("/api/finance/receivable/summary");
}
async function fetchCashFlow(): Promise<CashFlowData> {
  // /summary already returns cashOnHand; use reports/cash-flow for inflow/outflow breakdown
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth() - 11, 1).toISOString().slice(0, 10);
  const end = now.toISOString().slice(0, 10);
  return customFetch<CashFlowData>(`/api/finance/reports/cash-flow?startDate=${start}&endDate=${end}`);
}
async function fetchFinanceSummary(): Promise<FinanceSummary> {
  return customFetch<FinanceSummary>("/api/finance/summary");
}
async function fetchExpenses(): Promise<unknown[]> {
  const d = await customFetch<unknown>("/api/finance/expenses/breakdown");
  return Array.isArray(d) ? d : ((d as Record<string, unknown>).items ?? (d as Record<string, unknown>).data ?? []) as unknown[];
}
async function fetchOverdueInvoices(): Promise<unknown[]> {
  const d = await customFetch<unknown>("/api/finance/receivable/overdue?limit=5");
  return Array.isArray(d) ? d : ((d as Record<string, unknown>).items ?? (d as Record<string, unknown>).data ?? []) as unknown[];
}
async function fetchBudgetActuals(): Promise<unknown[]> {
  const d = await customFetch<unknown>("/api/finance/budgets/vs-actuals");
  // Backend returns { items: [...] }
  return Array.isArray(d) ? d : ((d as Record<string, unknown>).items ?? (d as Record<string, unknown>).data ?? []) as unknown[];
}
async function fetchARAging(): Promise<unknown[]> {
  const d = await customFetch<unknown>("/api/finance/receivable/aging");
  return Array.isArray(d) ? d : ((d as Record<string, unknown>).items ?? (d as Record<string, unknown>).data ?? []) as unknown[];
}
async function fetchMonthlyRevenue(): Promise<unknown[]> {
  const d = await customFetch<unknown>("/api/finance/revenue/monthly");
  return Array.isArray(d) ? d : ((d as Record<string, unknown>).items ?? (d as Record<string, unknown>).data ?? []) as unknown[];
}
async function fetchRevenueByRegion(): Promise<unknown[]> {
  const d = await customFetch<unknown>("/api/finance/stats/revenue-by-region");
  // Backend returns { regions: [{ region, amount }] } — normalize to widget shape
  const raw: Array<{ region: string; amount?: number; na?: number; emea?: number; apac?: number; latam?: number }> =
    Array.isArray(d) ? d : (((d as Record<string, unknown>).regions ?? (d as Record<string, unknown>).items ?? (d as Record<string, unknown>).data ?? []) as Array<{ region: string; amount?: number; na?: number; emea?: number; apac?: number; latam?: number }>);
  // Map currency-bucketed regions to NA/EMEA/APAC/LATAM segments if needed
  const REGION_MAP: Record<string, keyof { na: number; emea: number; apac: number; latam: number }> = {
    NA: "na", EMEA: "emea", APAC: "apac", LATAM: "latam",
  };
  return raw.map(r => {
    const seg = REGION_MAP[r.region];
    if (seg) return { region: r.region, [seg]: r.amount ?? 0, total: r.amount ?? 0 };
    return { region: r.region, total: r.amount ?? 0, na: r.na ?? 0, emea: r.emea ?? 0, apac: r.apac ?? 0, latam: r.latam ?? 0 };
  });
}

/* ─── KPI icon helpers ──────────────────────────────────────────────────── */
function IconRevenue() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="10"/>
      <path d="M12 6v12M9 9h4.5a2.5 2.5 0 0 1 0 5H9"/>
    </svg>
  );
}
function IconExpenses() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="2" y="7" width="20" height="14" rx="2"/>
      <path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/>
    </svg>
  );
}
function IconMargin() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="3" width="18" height="18" rx="2"/>
      <path d="M9 9h.01M15 15h.01M15 9L9 15"/>
    </svg>
  );
}
function IconCash() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="2" y="5" width="20" height="14" rx="2"/>
      <circle cx="12" cy="12" r="3"/>
      <path d="M2 10h20M2 14h20"/>
    </svg>
  );
}
function IconRatio() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <line x1="18" y1="20" x2="18" y2="10"/>
      <line x1="12" y1="20" x2="12" y2="4"/>
      <line x1="6"  y1="20" x2="6"  y2="14"/>
    </svg>
  );
}

/* ─── Formatters ────────────────────────────────────────────────────────── */
function fmtCurrency(n: number) {
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000)     return `$${(n / 1_000).toFixed(0)}K`;
  return `$${n.toLocaleString()}`;
}

/* ─── Dashboard ─────────────────────────────────────────────────────────── */
export default function FinanceDashboard() {
  const navigate = useNavigate();

  const [glQ, apQ, arQ, _cfQ, summaryQ, expQ, overdueQ, budgetQ, arAgingQ, revenueQ, regionQ] = useQueries({
    queries: [
      { queryKey: ["finance", "gl-summary"],       queryFn: fetchGLSummary,         staleTime: 60_000 },
      { queryKey: ["finance", "ap-summary"],       queryFn: fetchAPSummary,         staleTime: 60_000 },
      { queryKey: ["finance", "ar-summary"],       queryFn: fetchARSummary,         staleTime: 60_000 },
      { queryKey: ["finance", "cash-flow"],        queryFn: fetchCashFlow,          staleTime: 120_000 },
      { queryKey: ["finance", "summary"],          queryFn: fetchFinanceSummary,    staleTime: 120_000 },
      { queryKey: ["finance", "expenses"],         queryFn: fetchExpenses,          staleTime: 120_000 },
      { queryKey: ["finance", "overdue-invoices"], queryFn: fetchOverdueInvoices,   staleTime: 60_000 },
      { queryKey: ["finance", "budget-actuals"],   queryFn: fetchBudgetActuals,     staleTime: 120_000 },
      { queryKey: ["finance", "ar-aging"],         queryFn: fetchARAging,           staleTime: 120_000 },
      { queryKey: ["finance", "monthly-revenue"],  queryFn: fetchMonthlyRevenue,    staleTime: 120_000 },
      { queryKey: ["finance", "revenue-by-region"],queryFn: fetchRevenueByRegion,   staleTime: 120_000 },
    ],
  });

  const isLoading = glQ.isLoading || apQ.isLoading || arQ.isLoading;

  // KPI values — use real data from summary endpoint
  const totalRevenue      = summaryQ.data?.totalRevenue      ?? (arQ.data?.totalReceivable ?? 0);
  const operatingExpenses = summaryQ.data?.operatingExpenses ?? (apQ.data?.totalOutstanding ?? 0);
  const grossMargin       = summaryQ.data?.grossMargin       ?? 0;
  const cashOnHand        = summaryQ.data?.cashOnHand        ?? 0;
  const currentRatio      = summaryQ.data?.currentRatio      ?? 0;

  /* ── KPI cards — matching the screenshot exactly ── */
  const kpis = [
    {
      label:    "Total Revenue",
      value:    summaryQ.isError ? "—" : fmtCurrency(totalRevenue),
      icon:     <IconRevenue />,
      iconBg:   "var(--op-accent)",
      iconColor: "#fff",
      href:     "/finance/reports",
    },
    {
      label:    "Operating Expenses",
      value:    summaryQ.isError ? "—" : fmtCurrency(operatingExpenses),
      icon:     <IconExpenses />,
      iconBg:   "var(--op-warning)",
      iconColor: "#fff",
      href:     "/finance/expense-reports",
    },
    {
      label:    "Gross Margin",
      value:    summaryQ.isError ? "—" : `${grossMargin}%`,
      icon:     <IconMargin />,
      iconBg:   "var(--op-success)",
      iconColor: "#fff",
      href:     "/finance/reports",
    },
    {
      label:    "Cash on Hand",
      value:    summaryQ.isError ? "—" : fmtCurrency(cashOnHand),
      icon:     <IconCash />,
      iconBg:   "var(--op-chart-3)",
      iconColor: "#fff",
      href:     "/finance/bank-reconciliation",
    },
    {
      label:    "Current Ratio",
      value:    summaryQ.isError ? "—" : currentRatio.toFixed(1),
      icon:     <IconRatio />,
      iconBg:   "var(--op-accent)",
      iconColor: "#fff",
      href:     "/finance/reports",
    },
  ];

  /* ── Quick actions ── */
  const quickActions = [
    {
      label: "New Journal Entry",
      icon: (
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>
        </svg>
      ),
      onClick: () => navigate("/finance/journal-entries"),
      variant: "primary" as const,
    },
    {
      label: "Bank Reconciliation",
      icon: (
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <rect x="2" y="5" width="20" height="14" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/>
        </svg>
      ),
      onClick: () => navigate("/finance/bank-reconciliation"),
      variant: "secondary" as const,
    },
    {
      label: "View Reports",
      icon: (
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/>
        </svg>
      ),
      onClick: () => navigate("/finance/reports"),
      variant: "secondary" as const,
    },
  ];

  /* ── Widget grid — 12-column layout matching the screenshot ── */
  const widgets = [
    // Row 1: Revenue by Region (4), Monthly Net Income Trend (4), Expense Categories (4)
    {
      title:         "Revenue by Region",
      colSpan:       4,
      contentHeight: 260,
      viewReportHref: "/finance/reports",
      onViewReport:  () => navigate("/finance/reports"),
      isLoading:     regionQ.isLoading,
      content: (
        <RevenueByRegionWidget
          data={regionQ.data}
          isLoading={regionQ.isLoading}
          error={regionQ.error as Error | null}
        />
      ),
    },
    {
      title:         "Monthly Net Income Trend",
      colSpan:       4,
      contentHeight: 260,
      viewReportHref: "/finance/reports",
      onViewReport:  () => navigate("/finance/reports"),
      isLoading:     revenueQ.isLoading,
      content: (
        <NetIncomeTrendWidget
          data={revenueQ.data}
          isLoading={revenueQ.isLoading}
          error={revenueQ.error as Error | null}
        />
      ),
    },
    {
      title:         "Expense Categories",
      colSpan:       4,
      contentHeight: 260,
      viewReportHref: "/finance/expense-reports",
      onViewReport:  () => navigate("/finance/expense-reports"),
      isLoading:     expQ.isLoading,
      content: (
        <ExpenseCategoriesWidget
          data={expQ.data}
          isLoading={expQ.isLoading}
          error={expQ.error as Error | null}
        />
      ),
    },

    // Row 2: Top Overdue Invoices (4), Budget vs Actuals (4), Accounts Receivable Aging (4)
    {
      title:         "Top Overdue Invoices",
      colSpan:       4,
      contentHeight: 240,
      isLoading:     overdueQ.isLoading,
      content: (
        <TopOverdueInvoicesWidget
          data={overdueQ.data}
          isLoading={overdueQ.isLoading}
          error={overdueQ.error as Error | null}
          onCreateInvoice={() => navigate("/finance/payable")}
          onViewAll={() => navigate("/finance/payable")}
        />
      ),
    },
    {
      title:         "Budget vs. Actuals",
      colSpan:       4,
      contentHeight: 240,
      isLoading:     budgetQ.isLoading,
      content: (
        <BudgetVsActualsWidget
          data={budgetQ.data}
          isLoading={budgetQ.isLoading}
          error={budgetQ.error as Error | null}
          onRunReport={() => navigate("/finance/reports")}
        />
      ),
    },
    {
      title:         "Accounts Receivable",
      colSpan:       4,
      contentHeight: 240,
      viewReportHref: "/finance/receivable",
      onViewReport:  () => navigate("/finance/receivable"),
      isLoading:     arAgingQ.isLoading,
      content: (
        <AccountsReceivableAgingWidget
          data={arAgingQ.data}
          isLoading={arAgingQ.isLoading}
          error={arAgingQ.error as Error | null}
        />
      ),
    },
  ];

  return (
    <ModuleDashboard
      title="Finance Overview – GLOBAL CONNECT"
      breadcrumbs={[{ label: "Finance", to: "/finance" }, { label: "Dashboard" }]}
      kpis={kpis}
      widgets={widgets}
      isLoading={isLoading}
      quickActions={quickActions}
    />
  );
}
