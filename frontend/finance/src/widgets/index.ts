import { widgetFetch } from "@shared/lib/authFetch";
import React from "react";
import { MonthlyRevenueWidget } from "./MonthlyRevenueWidget";
import { APOutstandingWidget } from "./APOutstandingWidget";
import { AROutstandingWidget } from "./AROutstandingWidget";
import { BudgetVarianceWidget } from "./BudgetVarianceWidget";
import { CashPositionWidget } from "./CashPositionWidget";
import { ExpenseBreakdownWidget } from "./ExpenseBreakdownWidget";
import { NetIncomeWidget } from "./NetIncomeWidget";
import { RevenueByRegionWidget } from "./RevenueByRegionWidget";
import { NetIncomeTrendWidget } from "./NetIncomeTrendWidget";
import { ExpenseCategoriesWidget } from "./ExpenseCategoriesWidget";
import { TopOverdueInvoicesWidget } from "./TopOverdueInvoicesWidget";
import { BudgetVsActualsWidget } from "./BudgetVsActualsWidget";
import { AccountsReceivableAgingWidget } from "./AccountsReceivableAgingWidget";

export {
  RevenueByRegionWidget,
  NetIncomeTrendWidget,
  ExpenseCategoriesWidget,
  TopOverdueInvoicesWidget,
  BudgetVsActualsWidget,
  AccountsReceivableAgingWidget,
};

interface WidgetRegistryLike {
  register(def: {
    widgetId: string;
    module: string;
    title: string;
    type: string;
    defaultPosition: { col: number; row: number; w: number; h: number };
    fetchFn: (tenantId: string) => Promise<unknown>;
    RenderComponent: React.ComponentType<{ data: unknown; isLoading: boolean; error: Error | null }>;
      href?: string;
  }): void;
}

export function registerWidgets(registry: WidgetRegistryLike) {
  registry.register({
    widgetId: "finance.monthly-revenue",
    module: "finance",
    title: "Monthly Revenue",
    type: "area-chart",
    defaultPosition: { col: 0, row: 0, w: 4, h: 3 },
    fetchFn: async (tenantId: string) => {
      const res = await widgetFetch("/api/finance/reports/pnl", tenantId);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    },
    RenderComponent: MonthlyRevenueWidget,
    href: "/finance/financial-reports",
  });

  registry.register({
    widgetId: "finance.ap-outstanding",
    module: "finance",
    title: "AP Outstanding",
    type: "kpi",
    defaultPosition: { col: 4, row: 0, w: 2, h: 2 },
    fetchFn: async (tenantId: string) => {
      const res = await widgetFetch("/api/finance/vendor-invoices?status=pending", tenantId);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    },
    RenderComponent: APOutstandingWidget,
    href: "/finance/invoices?type=ap",
  });

  registry.register({
    widgetId: "finance.ar-outstanding",
    module: "finance",
    title: "AR Outstanding",
    type: "kpi",
    defaultPosition: { col: 6, row: 0, w: 2, h: 2 },
    fetchFn: async (tenantId: string) => {
      const res = await widgetFetch("/api/finance/customer-invoices?status=issued", tenantId);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    },
    RenderComponent: AROutstandingWidget,
    href: "/finance/invoices?type=ar",
  });

  registry.register({
    widgetId: "finance.budget-variance",
    module: "finance",
    title: "Budget Variance",
    type: "bar-chart",
    defaultPosition: { col: 8, row: 0, w: 4, h: 3 },
    fetchFn: async (tenantId: string) => {
      const res = await widgetFetch("/api/finance/budgets/variance", tenantId);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    },
    RenderComponent: BudgetVarianceWidget,
    href: "/finance/budgets",
  });

  registry.register({
    widgetId: "finance.cash-position",
    module: "finance",
    title: "Cash Position",
    type: "kpi",
    defaultPosition: { col: 0, row: 3, w: 3, h: 2 },
    fetchFn: async (tenantId: string) => {
      const now = new Date();
      const start = new Date(now.getFullYear(), now.getMonth() - 5, 1).toISOString().slice(0, 10);
      const end = now.toISOString().slice(0, 10);
      const res = await widgetFetch(`/api/finance/reports/cash-flow?startDate=${start}&endDate=${end}`, tenantId);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    },
    RenderComponent: CashPositionWidget,
    href: "/finance/general-ledger",
  });

  registry.register({
    widgetId: "finance.expense-breakdown",
    module: "finance",
    title: "Expense Breakdown",
    type: "pie-chart",
    defaultPosition: { col: 3, row: 3, w: 3, h: 3 },
    fetchFn: async (tenantId: string) => {
      const res = await widgetFetch("/api/finance/expense-reports?status=approved", tenantId);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    },
    RenderComponent: ExpenseBreakdownWidget,
    href: "/finance/expense-reports",
  });

  registry.register({
    widgetId: "finance.net-income",
    module: "finance",
    title: "Net Revenue",
    type: "kpi",
    defaultPosition: { col: 6, row: 3, w: 3, h: 2 },
    fetchFn: async (tenantId: string) => {
      const now = new Date();
      const start = new Date(now.getFullYear(), 0, 1).toISOString().slice(0, 10);
      const end = now.toISOString().slice(0, 10);
      const res = await widgetFetch(`/api/finance/reports/pnl?startDate=${start}&endDate=${end}`, tenantId);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    },
    RenderComponent: NetIncomeWidget,
    href: "/finance/financial-reports",
  });
}
