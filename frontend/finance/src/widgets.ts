/**
 * Finance widgets — decision engine approach.
 *
 *  1. finance-revenue-health    → "Are we growing revenue profitably?"
 *  2. finance-cash-risk         → "Do we have enough cash to operate?"
 *  3. finance-receivables-risk  → "Are we collecting what we're owed?"
 *  4. finance-budget-control    → "Are we spending within budget?"
 */
import { registerModuleWidgets } from "../../shell/src/lib/widgetRegistry";
import { InsightRenderer } from "../../shell/src/components/widgets/renderers/InsightRenderer";
import api from "@shared/lib/apiClient";

const ROLES = ["admin", "finance_manager"] as const;
const PERMS = ["finance:read"] as const;

const fmt = (n: number, prefix = "") =>
  `${prefix}${n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M` : n >= 1_000 ? `${(n / 1_000).toFixed(1)}K` : n.toLocaleString()}`;

type JsonRow = Record<string, unknown>;

registerModuleWidgets("finance", [

  // ── 1. "Are we growing revenue profitably?" ───────────────────────────────
  {
    widgetId: "finance-revenue-health",
    module: "finance",
    title: "Revenue Health",
    type: "insight",
    defaultPosition: { col: 0, row: 0, w: 6, h: 7 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, i18n) => {
      try {
        const [rev, exp, margin, netIncome, trend] = await Promise.allSettled([
          api.get("/api/finance/stats/revenue",          { params: { tenantId } }),
          api.get("/api/finance/stats/expenses",         { params: { tenantId } }),
          api.get("/api/finance/stats/gross-margin",     { params: { tenantId } }),
          api.get("/api/finance/stats/net-income",       { params: { tenantId } }),
          api.get("/api/finance/stats/net-income-trend", { params: { tenantId } }),
        ]);

        const r  = rev.status      === "fulfilled" ? rev.value.data      : {};
        const e  = exp.status      === "fulfilled" ? exp.value.data      : {};
        const m  = margin.status   === "fulfilled" ? margin.value.data   : {};
        const ni = netIncome.status === "fulfilled" ? netIncome.value.data : {};
        const tr = trend.status    === "fulfilled" ? trend.value.data    : {};

        const total   = Number(r?.total ?? 0);
        const growth  = Number(r?.growthRate ?? 0);
        const expTotal = Number(e?.total ?? 0);
        const grossMargin = Number(m?.margin ?? m?.grossMargin ?? 0);
        const netVal  = Number(ni?.netIncome ?? 0);
        const trendPts: Array<{ month?: string; label?: string; value?: number; netIncome?: number }> =
          Array.isArray(tr) ? tr : tr?.points ?? [];

        const status = growth >= 10 && grossMargin >= 30 ? "good"
          : growth >= 0 && grossMargin >= 20 ? "neutral"
          : growth < 0 || grossMargin < 20 ? "warning" : "neutral";

        const insightSummary = growth >= 10
          ? i18n.t("finance.widgets.revenueHealth.summaryGood", "Revenue is {{total}} with {{growth}}% growth and {{margin}}% gross margin — on track.", { total: fmt(total, "$"), growth: growth.toFixed(1), margin: grossMargin.toFixed(1) })
          : growth >= 0
            ? i18n.t("finance.widgets.revenueHealth.summaryStable", "Revenue at {{total}} is stable but gross margin of {{margin}}% is below the 30% target.", { total: fmt(total, "$"), margin: grossMargin.toFixed(1) })
            : i18n.t("finance.widgets.revenueHealth.summaryDeclining", "Revenue dropped {{growth}}% this period — {{total}} total with {{margin}}% margin.", { growth: Math.abs(growth).toFixed(1), total: fmt(total, "$"), margin: grossMargin.toFixed(1) });

        const confidence = total > 1_000_000 ? "high" : total > 100_000 ? "medium" : "low";

        return {
          question: i18n.t("finance.widgets.revenueHealth.question", "Are we growing revenue profitably?"),
          insightSummary,
          accentColor: "var(--op-badge-green)",
          confidence,
          dataFreshness: i18n.t("common.updatedNow", "Updated now"),
          metric: {
            value: fmt(total, "$"),
            trend: parseFloat(growth.toFixed(1)),
            targetLabel: i18n.t("finance.widgets.revenueHealth.targetLabel", "Gross margin: {{value}}%", { value: grossMargin.toFixed(1) }),
            previousLabel: i18n.t("finance.widgets.revenueHealth.previousLabel", "Expenses: {{value}}", { value: fmt(expTotal, "$") }),
            status,
            statusLabel: growth >= 10
              ? i18n.t("finance.widgets.revenueHealth.statusGood", "Strong growth")
              : growth >= 0
                ? i18n.t("finance.widgets.revenueHealth.statusStable", "Stable")
                : i18n.t("finance.widgets.revenueHealth.statusDeclining", "Revenue declining"),
          },
          secondary: {
            label: i18n.t("finance.widgets.revenueHealth.netProfit", "Net profit"),
            value: fmt(netVal, "$"),
            status: netVal > 0 ? "good" : "critical",
          },
          driversLabel: i18n.t("finance.widgets.revenueHealth.driversLabel", "Profitability drivers"),
          drivers: [
            { label: i18n.t("finance.widgets.revenueHealth.driverGrowth", "Revenue growth"), impact: parseFloat(growth.toFixed(1)), detail: `${fmt(total, "$")} total` },
            { label: i18n.t("finance.widgets.revenueHealth.driverMargin", "Gross margin"), impact: grossMargin >= 30 ? 5 : -8, detail: `${grossMargin.toFixed(1)}%` },
            { label: i18n.t("finance.widgets.revenueHealth.driverExpenses", "Operating expenses"), impact: expTotal > total * 0.7 ? -12 : 8, detail: fmt(expTotal, "$") },
          ],
          trend: trendPts.slice(-7).map(d => ({ label: d.month || d.label || "—", value: Number(d.netIncome ?? d.value ?? 0) })),
          actions: [
            { label: i18n.t("finance.widgets.revenueHealth.plReport", "P&L report"), href: "/finance/reports", variant: "primary" as const },
            { label: i18n.t("finance.widgets.revenueHealth.expenseReports", "Expense reports"), href: "/finance/expense-reports", variant: "secondary" as const },
          ],
        };
      } catch {
        return { question: i18n.t("finance.widgets.revenueHealth.question", "Are we growing revenue profitably?"), insightSummary: i18n.t("finance.widgets.revenueHealth.unableToLoad", "Unable to load revenue data."), metric: { value: "—", status: "neutral" as const, statusLabel: i18n.t("common.noData", "No data") } };
      }
    },
    RenderComponent: InsightRenderer,
  },

  // ── 2. "Do we have enough cash to operate?" ───────────────────────────────
  {
    widgetId: "finance-cash-risk",
    module: "finance",
    title: "Cash & Liquidity Risk",
    type: "insight",
    defaultPosition: { col: 6, row: 0, w: 6, h: 7 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, i18n) => {
      try {
        const [banks, ratio, cashflow] = await Promise.allSettled([
          api.get("/api/finance/bank-accounts",       { params: { tenantId } }),
          api.get("/api/finance/stats/current-ratio", { params: { tenantId } }),
          api.get("/api/finance/stats/cashflow",      { params: { tenantId } }),
        ]);

        const b  = banks.status    === "fulfilled" ? banks.value.data    : {};
        const cr = ratio.status    === "fulfilled" ? ratio.value.data    : {};
        const cf = cashflow.status === "fulfilled" ? cashflow.value.data : {};

        const accounts: JsonRow[] = Array.isArray(b) ? b as JsonRow[] : (b as Record<string, unknown>)?.accounts as JsonRow[] ?? [];
        const totalCash = accounts.reduce((s, a) => s + Number(a.currentBalance ?? 0), 0);
        const ratioVal  = Number(cr?.ratio ?? cr?.currentRatio ?? 0);
        const cfPts: Array<{ month: string; inflow: number; outflow: number }> =
          Array.isArray(cf) ? cf : cf?.points ?? [];
        const lastCf = cfPts[cfPts.length - 1];
        const netCf  = lastCf ? lastCf.inflow - lastCf.outflow : 0;

        const status = ratioVal >= 2 && netCf >= 0 ? "good"
          : ratioVal >= 1.2 ? "neutral"
          : ratioVal < 1 ? "critical" : "warning";

        const insightSummary = ratioVal >= 2 && netCf >= 0
          ? i18n.t("finance.widgets.cashRisk.summaryGood", "Cash position is {{cash}} with a {{ratio}}x current ratio — liquidity is healthy.", { cash: fmt(totalCash, "$"), ratio: ratioVal.toFixed(2) })
          : ratioVal < 1
            ? i18n.t("finance.widgets.cashRisk.summaryCritical", "Current ratio is {{ratio}}x — below 1.0 threshold. Cash of {{cash}} may not cover short-term obligations.", { ratio: ratioVal.toFixed(2), cash: fmt(totalCash, "$") })
            : i18n.t("finance.widgets.cashRisk.summaryWarning", "Cash at {{cash}} with {{ratio}}x ratio — monitor closely, net cash flow is {{direction}}.", { cash: fmt(totalCash, "$"), ratio: ratioVal.toFixed(2), direction: netCf >= 0 ? i18n.t("finance.widgets.cashRisk.positive", "positive") : i18n.t("finance.widgets.cashRisk.negative", "negative") });

        const confidence = accounts.length > 5 ? "high" : accounts.length > 2 ? "medium" : "low";

        return {
          question: i18n.t("finance.widgets.cashRisk.question", "Do we have enough cash to operate?"),
          insightSummary,
          accentColor: "var(--op-accent-dk)",
          confidence,
          dataFreshness: i18n.t("common.updatedNow", "Updated now"),
          metric: {
            value: fmt(totalCash, "$"),
            trend: netCf >= 0 ? 5 : -8,
            targetLabel: i18n.t("finance.widgets.cashRisk.targetLabel", "Current ratio: {{value}}", { value: ratioVal.toFixed(2) }),
            previousLabel: ratioVal >= 1.5 ? i18n.t("finance.widgets.cashRisk.healthyLiquidity", "Healthy liquidity") : i18n.t("finance.widgets.cashRisk.lowLiquidityRisk", "Low liquidity risk"),
            status,
            statusLabel: ratioVal >= 2
              ? i18n.t("finance.widgets.cashRisk.statusStrong", "Strong liquidity")
              : ratioVal >= 1.2
                ? i18n.t("finance.widgets.cashRisk.statusAdequate", "Adequate")
                : ratioVal < 1
                  ? i18n.t("finance.widgets.cashRisk.statusRisk", "Liquidity risk")
                  : i18n.t("finance.widgets.cashRisk.statusMonitor", "Monitor closely"),
          },
          secondary: {
            label: i18n.t("finance.widgets.cashRisk.secondaryLabel", "Net cash flow ({{month}})", { month: lastCf?.month ?? "latest" }),
            value: fmt(netCf, "$"),
            status: netCf >= 0 ? "good" : "critical",
          },
          driversLabel: i18n.t("finance.widgets.cashRisk.driversLabel", "Cash position factors"),
          drivers: [
            { label: i18n.t("finance.widgets.cashRisk.driverBankAccounts", "Bank accounts"), impact: totalCash > 0 ? 10 : -20, detail: `${accounts.length} accounts` },
            { label: i18n.t("finance.widgets.cashRisk.driverCurrentRatio", "Current ratio"), impact: ratioVal >= 1.5 ? 8 : -15, detail: `${ratioVal.toFixed(2)}x (target: 1.5x)` },
            { label: i18n.t("finance.widgets.cashRisk.driverCashFlow", "Cash flow trend"), impact: netCf >= 0 ? 12 : -18, detail: netCf >= 0 ? i18n.t("finance.widgets.cashRisk.positive", "Positive") : i18n.t("finance.widgets.cashRisk.negative", "Negative") },
          ],
          trend: cfPts.slice(-7).map(d => ({ label: d.month, value: d.inflow - d.outflow })),
          itemsLabel: i18n.t("finance.widgets.cashRisk.itemsLabel", "Bank accounts"),
          itemsLimit: 3,
          items: accounts.slice(0, 4).map(a => ({
            id: String(a.id ?? ""),
            title: String(a.name ?? a.bankName ?? "Account"),
            subtitle: fmt(Number(a.currentBalance ?? 0), "$"),
            reason: Number(a.currentBalance ?? 0) < 10000
              ? i18n.t("finance.widgets.cashRisk.balanceLow", "Balance below $10K threshold")
              : i18n.t("finance.widgets.cashRisk.balanceHealthy", "Balance healthy"),
            badge: Number(a.currentBalance ?? 0) < 10000 ? i18n.t("finance.widgets.cashRisk.lowBalance", "Low balance") : "OK",
            badgeStatus: Number(a.currentBalance ?? 0) < 10000 ? "warning" as const : "good" as const,
            href: "/finance/bank-reconciliation",
          })),
          actions: [
            { label: i18n.t("finance.widgets.cashRisk.bankReconciliation", "Bank reconciliation"), href: "/finance/bank-reconciliation", variant: "primary" as const },
            { label: i18n.t("finance.widgets.cashRisk.cashFlowReport", "Cash flow report"), href: "/finance/reports", variant: "secondary" as const },
          ],
        };
      } catch {
        return { question: i18n.t("finance.widgets.cashRisk.question", "Do we have enough cash to operate?"), insightSummary: i18n.t("finance.widgets.cashRisk.unableToLoad", "Unable to load cash data."), metric: { value: "—", status: "neutral" as const, statusLabel: i18n.t("common.noData", "No data") } };
      }
    },
    RenderComponent: InsightRenderer,
  },

  // ── 3. "Are we collecting what we're owed?" ───────────────────────────────
  {
    widgetId: "finance-receivables-risk",
    module: "finance",
    title: "Receivables Risk",
    type: "insight",
    defaultPosition: { col: 0, row: 7, w: 6, h: 7 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, i18n) => {
      try {
        const [arSummary, overdue, aging] = await Promise.allSettled([
          api.get("/api/finance/receivable/summary", { params: { tenantId } }),
          api.get("/api/finance/receivable/overdue", { params: { tenantId, limit: 5 } }),
          api.get("/api/finance/stats/ar-aging",     { params: { tenantId } }),
        ]);

        const ar = arSummary.status === "fulfilled" ? arSummary.value.data : {};
        const ov = overdue.status   === "fulfilled" ? overdue.value.data   : [];
        const ag = aging.status     === "fulfilled" ? aging.value.data     : {};

        const outstanding = Number(ar?.totalOutstanding ?? ar?.amount ?? 0);
        const overdueCount = Number(ar?.overdueCount ?? 0);
        const overdueItems: JsonRow[] = Array.isArray(ov) ? ov as JsonRow[] : (ov as Record<string, unknown>)?.invoices as JsonRow[] ?? [];
        const agingBars: Array<{ label: string; value: number }> = ag?.bars ?? [];
        const over90 = agingBars.find(b => b.label?.includes("90"))?.value ?? 0;

        const status = overdueCount === 0 ? "good"
          : overdueCount <= 3 ? "warning" : "critical";

        const insightSummary = overdueCount === 0
          ? i18n.t("finance.widgets.receivablesRisk.summaryGood", "All {{total}} in receivables is current — no overdue invoices.", { total: fmt(outstanding, "$") })
          : over90 > 0
            ? i18n.t("finance.widgets.receivablesRisk.summaryCritical", "{{count}} overdue invoices totaling {{total}} — {{over90}} is 90+ days old and at high risk.", { count: overdueCount, total: fmt(outstanding, "$"), over90: fmt(over90, "$") })
            : i18n.t("finance.widgets.receivablesRisk.summaryWarning", "{{count}} overdue invoices with {{total}} outstanding — collection action needed.", { count: overdueCount, total: fmt(outstanding, "$") });

        const confidence = overdueItems.length > 20 ? "high" : overdueItems.length > 5 ? "medium" : "low";

        return {
          question: i18n.t("finance.widgets.receivablesRisk.question", "Are we collecting what we're owed?"),
          insightSummary,
          accentColor: "var(--op-badge-red)",
          confidence,
          dataFreshness: i18n.t("common.updatedNow", "Updated now"),
          metric: {
            value: fmt(outstanding, "$"),
            trend: overdueCount > 0 ? -overdueCount * 2 : 5,
            targetLabel: i18n.t("finance.widgets.receivablesRisk.targetLabel", "{{count}} overdue invoices", { count: overdueCount }),
            previousLabel: over90 > 0 ? i18n.t("finance.widgets.receivablesRisk.previousLabel", "{{value}} over 90 days", { value: fmt(over90, "$") }) : i18n.t("finance.widgets.receivablesRisk.no90DayItems", "No 90+ day items"),
            status,
            statusLabel: overdueCount === 0
              ? i18n.t("finance.widgets.receivablesRisk.statusAllCollected", "All collected")
              : overdueCount <= 3
                ? i18n.t("finance.widgets.receivablesRisk.statusMinorOverdue", "Minor overdue")
                : i18n.t("finance.widgets.receivablesRisk.statusCollectionRisk", "Collection risk"),
          },
          secondary: {
            label: i18n.t("finance.widgets.receivablesRisk.over90Label", "Overdue > 90 days (high risk)"),
            value: fmt(over90, "$"),
            status: over90 > 0 ? "critical" : "good",
          },
          driversLabel: i18n.t("finance.widgets.receivablesRisk.driversLabel", "AR aging breakdown"),
          drivers: agingBars.slice(0, 3).map(b => ({
            label: b.label,
            impact: b.label?.includes("0-30") ? 5 : b.label?.includes("31-60") ? -5 : -15,
            detail: fmt(b.value, "$"),
          })),
          itemsLabel: i18n.t("finance.widgets.receivablesRisk.itemsLabel", "Overdue invoices — action needed"),
          itemsLimit: 3,
          items: overdueItems.slice(0, 5).map(inv => ({
            id: String(inv.id ?? ""),
            title: String(inv.invoiceNumber ?? `INV-${String(inv.id ?? "").slice(0, 6)}`),
            subtitle: String(inv.customerName ?? "—"),
            reason: inv.daysOverdue
              ? i18n.t("finance.widgets.receivablesRisk.daysOverdue", "{{days}} days overdue", { days: inv.daysOverdue })
              : i18n.t("finance.widgets.receivablesRisk.sendReminder", "Overdue — send reminder"),
            badge: i18n.t("finance.widgets.receivablesRisk.overdueBadge", "Overdue"),
            badgeStatus: "critical" as const,
            href: `/finance/invoices/${String(inv.id ?? "")}/overview`,
            action: { label: i18n.t("finance.widgets.receivablesRisk.sendReminderAction", "Send reminder"), href: `/finance/invoices/${String(inv.id ?? "")}/overview`, variant: "danger" as const },
          })),
          actions: [
            {
              label: overdueItems.length > 0
                ? i18n.t("finance.widgets.receivablesRisk.chaseOverdue", "Chase {{count}} overdue invoices", { count: overdueItems.length })
                : i18n.t("finance.widgets.receivablesRisk.dunningManagement", "Dunning management"),
              href: "/finance/receivable",
              variant: "danger" as const,
            },
            { label: i18n.t("finance.widgets.receivablesRisk.arReport", "AR report"), href: "/finance/reports", variant: "secondary" as const },
          ],
        };
      } catch {
        return { question: i18n.t("finance.widgets.receivablesRisk.question", "Are we collecting what we're owed?"), insightSummary: i18n.t("finance.widgets.receivablesRisk.unableToLoad", "Unable to load receivables data."), metric: { value: "—", status: "neutral" as const, statusLabel: i18n.t("common.noData", "No data") } };
      }
    },
    RenderComponent: InsightRenderer,
  },

  // ── 4. "Are we spending within budget?" ───────────────────────────────────
  {
    widgetId: "finance-budget-control",
    module: "finance",
    title: "Budget Control",
    type: "insight",
    defaultPosition: { col: 6, row: 7, w: 6, h: 7 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, i18n) => {
      try {
        const [budgets, bva, expCats] = await Promise.allSettled([
          api.get("/api/finance/budgets",            { params: { tenantId } }),
          api.get("/api/finance/budgets/vs-actuals", { params: { tenantId } }),
          api.get("/api/finance/stats/expense-categories", { params: { tenantId } }),
        ]);

        const bdg = budgets.status === "fulfilled" ? budgets.value.data : [];
        const bvaData = bva.status === "fulfilled" ? bva.value.data : {};
        const ec  = expCats.status === "fulfilled" ? expCats.value.data : {};

        const bdgList: JsonRow[] = Array.isArray(bdg) ? bdg as JsonRow[] : (bdg as Record<string, unknown>)?.budgets as JsonRow[] ?? [];
        const active = bdgList.find(b => b.status === "approved") ?? bdgList[0];
        const totalBudget = Number(active?.totalBudget ?? 0);
        const spent = Number(active?.spent ?? 0);
        const pct = totalBudget > 0 ? Math.round((spent / totalBudget) * 100) : 0;
        const bvaItems: Array<{ category: string; budget: number; actual: number }> = bvaData?.items ?? [];
        const cats: Array<{ category: string; amount: number }> = ec?.categories ?? [];
        const overBudget = bvaItems.filter(i => i.actual > i.budget);

        const status = pct <= 80 ? "good" : pct <= 95 ? "warning" : "critical";

        const insightSummary = pct <= 80
          ? i18n.t("finance.widgets.budgetControl.summaryGood", "Budget is {{pct}}% used — {{spent}} of {{total}} with {{status}}.", { pct, spent: fmt(spent, "$"), total: fmt(totalBudget, "$"), status: overBudget.length === 0 ? i18n.t("finance.widgets.budgetControl.allOnTrack", "all categories on track") : i18n.t("finance.widgets.budgetControl.categoriesOver", "{{count}} categories over budget", { count: overBudget.length }) })
          : pct <= 95
            ? i18n.t("finance.widgets.budgetControl.summaryWarning", "Budget is {{pct}}% used ({{spent}} of {{total}}) — approaching limit with {{count}} categories over budget.", { pct, spent: fmt(spent, "$"), total: fmt(totalBudget, "$"), count: overBudget.length })
            : i18n.t("finance.widgets.budgetControl.summaryCritical", "Budget exceeded: {{pct}}% used ({{spent}} of {{total}}). {{count}} categories are over budget.", { pct, spent: fmt(spent, "$"), total: fmt(totalBudget, "$"), count: overBudget.length });

        const confidence = bvaItems.length > 20 ? "high" : bvaItems.length > 5 ? "medium" : "low";

        return {
          question: i18n.t("finance.widgets.budgetControl.question", "Are we spending within budget?"),
          insightSummary,
          accentColor: "var(--op-badge-purple)",
          confidence,
          dataFreshness: i18n.t("common.updatedNow", "Updated now"),
          metric: {
            value: `${pct}%`,
            unit: " used",
            trend: pct > 80 ? -(pct - 80) : 5,
            targetLabel: i18n.t("finance.widgets.budgetControl.targetLabel", "{{spent}} of {{total}}", { spent: fmt(spent, "$"), total: fmt(totalBudget, "$") }),
            previousLabel: overBudget.length > 0
              ? i18n.t("finance.widgets.budgetControl.categoriesOverBudget", "{{count}} categories over budget", { count: overBudget.length })
              : i18n.t("finance.widgets.budgetControl.allOnTrack", "All categories on track"),
            status,
            statusLabel: pct <= 80
              ? i18n.t("finance.widgets.budgetControl.statusOnTrack", "On track")
              : pct <= 95
                ? i18n.t("finance.widgets.budgetControl.statusApproaching", "Approaching limit")
                : i18n.t("finance.widgets.budgetControl.statusOver", "Over budget"),
          },
          secondary: {
            label: i18n.t("finance.widgets.budgetControl.largestCategory", "Largest expense category"),
            value: cats[0]?.category ?? "—",
            status: "neutral",
          },
          driversLabel: i18n.t("finance.widgets.budgetControl.driversLabel", "Over-budget categories"),
          drivers: overBudget.length > 0
            ? overBudget.slice(0, 3).map(i => ({
                label: i.category,
                impact: -Math.round(((i.actual - i.budget) / i.budget) * 100),
                detail: `${fmt(i.actual, "$")} vs ${fmt(i.budget, "$")} budget`,
              }))
            : bvaItems.slice(0, 3).map(i => ({
                label: i.category,
                impact: Math.round(((i.budget - i.actual) / i.budget) * 100),
                detail: `${fmt(i.actual, "$")} of ${fmt(i.budget, "$")}`,
              })),
          itemsLabel: overBudget.length > 0
            ? i18n.t("finance.widgets.budgetControl.itemsLabelOver", "Categories over budget")
            : i18n.t("finance.widgets.budgetControl.itemsLabelAll", "Budget categories"),
          itemsLimit: 3,
          items: (overBudget.length > 0 ? overBudget : bvaItems).slice(0, 4).map(i => ({
            id: i.category,
            title: i.category,
            subtitle: `${fmt(i.actual, "$")} actual vs ${fmt(i.budget, "$")} budget`,
            reason: i.actual > i.budget
              ? i18n.t("finance.widgets.budgetControl.overBudgetPct", "{{pct}}% over budget", { pct: Math.round(((i.actual - i.budget) / i.budget) * 100) })
              : i18n.t("finance.widgets.budgetControl.remainingPct", "{{pct}}% remaining", { pct: Math.round(((i.budget - i.actual) / i.budget) * 100) }),
            badge: i.actual > i.budget ? i18n.t("finance.widgets.budgetControl.over", "Over") : i18n.t("finance.widgets.budgetControl.onTrack", "On track"),
            badgeStatus: i.actual > i.budget ? "critical" as const : "good" as const,
            href: "/finance/budgets",
          })),
          actions: [
            {
              label: overBudget.length > 0
                ? i18n.t("finance.widgets.budgetControl.fixOver", "Fix {{count}} over-budget categories", { count: overBudget.length })
                : i18n.t("finance.widgets.budgetControl.reviewBudgets", "Review budgets"),
              href: "/finance/budgets",
              variant: "primary" as const,
            },
            { label: i18n.t("finance.widgets.budgetControl.expenseReports", "Expense reports"), href: "/finance/expense-reports", variant: "secondary" as const },
          ],
        };
      } catch {
        return { question: i18n.t("finance.widgets.budgetControl.question", "Are we spending within budget?"), insightSummary: i18n.t("finance.widgets.budgetControl.unableToLoad", "Unable to load budget data."), metric: { value: "—", status: "neutral" as const, statusLabel: i18n.t("common.noData", "No data") } };
      }
    },
    RenderComponent: InsightRenderer,
  },
]);

// ── Chart / visual widgets ────────────────────────────────────────────────────
import { AreaChartRenderer } from "../../shell/src/components/widgets/renderers/AreaChartRenderer";
import { BarChartRenderer } from "../../shell/src/components/widgets/renderers/BarChartRenderer";
import { DonutRenderer } from "../../shell/src/components/widgets/renderers/DonutRenderer";
import { GaugeRenderer } from "../../shell/src/components/widgets/renderers/GaugeRenderer";
import { KpiRenderer } from "../../shell/src/components/widgets/renderers/KpiRenderer";
import { ProgressListRenderer } from "../../shell/src/components/widgets/renderers/ProgressListRenderer";

registerModuleWidgets("finance", [

  // ── Revenue vs Expenses trend (area chart, multi-series) ──────────────────
  {
    widgetId: "finance-rev-vs-exp-chart",
    module: "finance",
    title: "Revenue vs Expenses",
    type: "area-chart",
    defaultPosition: { col: 0, row: 14, w: 8, h: 6 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, i18n) => {
      try {
        const [revTrend, expTrend] = await Promise.allSettled([
          api.get("/api/finance/stats/revenue-trend",  { params: { tenantId } }),
          api.get("/api/finance/stats/expense-trend",  { params: { tenantId } }),
        ]);
        const rv = revTrend.status === "fulfilled" ? revTrend.value.data : [];
        const ex = expTrend.status === "fulfilled" ? expTrend.value.data : [];
        const revPts: Array<{ month?: string; label?: string; value?: number }> = Array.isArray(rv) ? rv : rv?.points ?? [];
        const expPts: Array<{ month?: string; label?: string; value?: number }> = Array.isArray(ex) ? ex : ex?.points ?? [];
        // Merge by index — both series should have same length
        const len = Math.max(revPts.length, expPts.length);
        const points = Array.from({ length: len }, (_, i) => ({
          label:    revPts[i]?.month ?? revPts[i]?.label ?? expPts[i]?.month ?? expPts[i]?.label ?? `M${i + 1}`,
          revenue:  Number(revPts[i]?.value ?? 0),
          expenses: Number(expPts[i]?.value ?? 0),
        }));
        return {
          points,
          series: [
            { key: "revenue",  label: i18n.t("widgets:labels.revenue", "Revenue"),  color: "var(--op-chart-5)" },
            { key: "expenses", label: i18n.t("widgets:labels.expenses", "Expenses"), color: "var(--op-danger)" },
          ],
          multiSeries: true,
          showGrid: true,
          showDots: points.length <= 12,
        };
      } catch {
        return { points: [], series: [{ key: "revenue", label: i18n.t("widgets:labels.revenue", "Revenue"), color: "var(--op-chart-5)" }] };
      }
    },
    RenderComponent: AreaChartRenderer,
  },

  // ── Expense breakdown by category (donut) ────────────────────────────────
  {
    widgetId: "finance-expense-breakdown-donut",
    module: "finance",
    title: "Expense Breakdown",
    type: "donut",
    defaultPosition: { col: 8, row: 14, w: 4, h: 6 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, i18n) => {
      try {
        const res = await api.get("/api/finance/stats/expense-by-category", { params: { tenantId } });
        const cats: Array<{ category: string; amount: number }> = Array.isArray(res.data) ? res.data : res.data?.categories ?? [];
        const total = cats.reduce((s, c) => s + c.amount, 0);
        const COLORS = ["var(--op-danger)", "var(--op-chart-2)", "var(--op-chart-4)", "var(--op-accent)", "var(--op-chart-3)", "var(--op-chart-7)"];
        return {
          segments: cats.slice(0, 6).map((c, i) => ({
            label: c.category,
            value: c.amount,
            color: COLORS[i % COLORS.length],
          })),
          centerLabel: i18n.t("widgets:donut.total", "total"),
          centerValue: fmt(total, "$"),
          showLegend: true,
        };
      } catch {
        return { segments: [], centerLabel: i18n.t("widgets:donut.total", "total"), centerValue: "$0" };
      }
    },
    RenderComponent: DonutRenderer,
  },

  // ── Cash flow trend (area chart) ──────────────────────────────────────────
  {
    widgetId: "finance-cash-flow-chart",
    module: "finance",
    title: "Cash Flow Trend",
    type: "area-chart",
    defaultPosition: { col: 0, row: 20, w: 6, h: 6 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, i18n) => {
      try {
        const res = await api.get("/api/finance/stats/cash-flow-trend", { params: { tenantId } });
        const raw: Array<{ month?: string; label?: string; inflow?: number; outflow?: number; net?: number }> =
          Array.isArray(res.data) ? res.data : res.data?.points ?? [];
        const points = raw.slice(-12).map(p => ({
          label:   p.month ?? p.label ?? "—",
          inflow:  Number(p.inflow  ?? 0),
          outflow: Number(p.outflow ?? 0),
          net:     Number(p.net     ?? (p.inflow ?? 0) - (p.outflow ?? 0)),
        }));
        return {
          points,
          series: [
            { key: "inflow",  label: i18n.t("widgets:labels.inflow", "Inflow"),  color: "var(--op-chart-5)" },
            { key: "outflow", label: i18n.t("widgets:labels.outflow", "Outflow"), color: "var(--op-danger)" },
            { key: "net",     label: i18n.t("widgets:labels.net", "Net"),     color: "var(--op-accent)" },
          ],
          multiSeries: true,
          showGrid: true,
        };
      } catch {
        return { points: [], series: [{ key: "net", label: i18n.t("widgets:labels.netCashFlow", "Net Cash Flow"), color: "var(--op-accent)" }] };
      }
    },
    RenderComponent: AreaChartRenderer,
  },

  // ── AR aging (horizontal bar) ─────────────────────────────────────────────
  {
    widgetId: "finance-ar-aging-bar",
    module: "finance",
    title: "AR Aging",
    type: "bar-chart",
    defaultPosition: { col: 6, row: 20, w: 6, h: 6 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, i18n) => {
      try {
        const res = await api.get("/api/finance/stats/ar-aging", { params: { tenantId } });
        const buckets: Array<{ bucket: string; amount: number }> = Array.isArray(res.data) ? res.data : res.data?.buckets ?? [];
        const COLORS = ["var(--op-chart-5)", "var(--op-chart-4)", "var(--op-chart-2)", "var(--op-danger)", "var(--op-badge-red)"];
        return {
          bars: buckets.map((b, i) => ({
            label: b.bucket,
            value: b.amount,
            color: COLORS[Math.min(i, COLORS.length - 1)],
          })),
          orientation: "horizontal",
        };
      } catch {
        return {
          bars: [
            { label: i18n.t("widgets:aging.current", "Current"),  value: 0, color: "var(--op-chart-5)" },
            { label: i18n.t("widgets:aging.oneThirty", "1–30d"),    value: 0, color: "var(--op-chart-4)" },
            { label: i18n.t("widgets:aging.thirtySixty", "31–60d"),   value: 0, color: "var(--op-chart-2)" },
            { label: i18n.t("widgets:aging.sixtyNinety", "61–90d"),   value: 0, color: "var(--op-danger)" },
            { label: i18n.t("widgets:aging.ninetyPlus", "90d+"),     value: 0, color: "var(--op-badge-red)" },
          ],
          orientation: "horizontal",
        };
      }
    },
    RenderComponent: BarChartRenderer,
  },

  // ── Gross margin gauge ────────────────────────────────────────────────────
  {
    widgetId: "finance-gross-margin-gauge",
    module: "finance",
    title: "Gross Margin",
    type: "gauge",
    defaultPosition: { col: 0, row: 26, w: 3, h: 6 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, i18n) => {
      try {
        const res = await api.get("/api/finance/stats/gross-margin", { params: { tenantId } });
        const margin = Number(res.data?.margin ?? res.data?.grossMargin ?? 0);
        return {
          value: parseFloat(margin.toFixed(1)),
          max: 60,
          label: i18n.t("widgets:labels.grossMargin", "Gross Margin"),
          unit: "%",
          zones: [
            { from: 0,    to: 0.33, color: "var(--op-danger)", label: i18n.t("widgets:zones.critical", "Critical") },
            { from: 0.33, to: 0.5,  color: "var(--op-chart-2)", label: i18n.t("widgets:zones.belowTarget", "Below target") },
            { from: 0.5,  to: 0.75, color: "var(--op-chart-4)", label: i18n.t("widgets:zones.nearTarget", "Near target") },
            { from: 0.75, to: 1,    color: "var(--op-chart-5)", label: i18n.t("widgets:zones.healthy", "Healthy") },
          ],
        };
      } catch {
        return { value: 0, max: 60, label: i18n.t("widgets:labels.grossMargin", "Gross Margin"), unit: "%" };
      }
    },
    RenderComponent: GaugeRenderer,
  },

  // ── Budget utilization by department (progress list) ─────────────────────
  {
    widgetId: "finance-budget-utilization-list",
    module: "finance",
    title: "Budget Utilization by Dept",
    type: "progress-list",
    defaultPosition: { col: 3, row: 26, w: 5, h: 6 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, _i18n) => {
      try {
        const res = await api.get("/api/finance/stats/budget-by-department", { params: { tenantId } });
        const depts: Array<{ department: string; spent: number; budget: number }> =
          Array.isArray(res.data) ? res.data : res.data?.departments ?? [];
        return {
          items: depts.slice(0, 8).map(d => ({
            label: d.department,
            value: d.spent,
            max: d.budget || 1,
            subtitle: `${fmt(d.spent, "$")} / ${fmt(d.budget, "$")}`,
            badge: `${Math.round((d.spent / Math.max(d.budget, 1)) * 100)}%`,
          })),
          showPercentage: true,
        };
      } catch {
        return { items: [] };
      }
    },
    RenderComponent: ProgressListRenderer,
  },

  // ── KPI: Total Revenue ────────────────────────────────────────────────────
  {
    widgetId: "finance-total-revenue-kpi",
    module: "finance",
    title: "Total Revenue",
    type: "kpi",
    defaultPosition: { col: 8, row: 26, w: 4, h: 3 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, i18n) => {
      try {
        const res = await api.get("/api/finance/stats/revenue", { params: { tenantId } });
        const total  = Number(res.data?.total ?? 0);
        const growth = Number(res.data?.growthRate ?? 0);
        return {
          label: i18n.t("widgets:labels.revenue", "Total Revenue"),
          rawValue: total,
          prefix: "$",
          trend: { value: Math.abs(parseFloat(growth.toFixed(1))), direction: growth >= 0 ? "up" as const : "down" as const },
          trendPoints: [total * 0.7, total * 0.8, total * 0.85, total * 0.9, total * 0.95, total * 0.98, total].map(v => ({ value: v })),
          comparisonLabel: "vs last period",
          alertState: growth < -5 ? "critical" : growth < 0 ? "warning" : "normal",
        };
      } catch {
        return { label: i18n.t("widgets:labels.revenue", "Total Revenue"), value: "—", alertState: "normal" };
      }
    },
    RenderComponent: KpiRenderer,
  },

  // ── KPI: Outstanding AR ───────────────────────────────────────────────────
  {
    widgetId: "finance-outstanding-ar-kpi",
    module: "finance",
    title: "Outstanding AR",
    type: "kpi",
    defaultPosition: { col: 8, row: 29, w: 4, h: 3 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, i18n) => {
      try {
        const res = await api.get("/api/finance/stats/outstanding-ar", { params: { tenantId } });
        const val     = Number(res.data?.total ?? res.data?.outstanding ?? 0);
        const overdue = Number(res.data?.overdue ?? 0);
        const pctOverdue = val > 0 ? Math.round((overdue / val) * 100) : 0;
        return {
          label: i18n.t("widgets:labels.outstandingAR", "Outstanding AR"),
          rawValue: val,
          prefix: "$",
          trend: { value: pctOverdue, direction: "down" as const },
          trendPoints: [val * 1.2, val * 1.1, val * 1.05, val * 1.02, val * 1.01, val * 1.005, val].map(v => ({ value: v })),
          comparisonLabel: `${pctOverdue}% overdue`,
          alertState: pctOverdue > 30 ? "critical" : pctOverdue > 15 ? "warning" : "normal",
        };
      } catch {
        return { label: i18n.t("widgets:labels.outstandingAR", "Outstanding AR"), value: "—", alertState: "normal" };
      }
    },
    RenderComponent: KpiRenderer,
  },
]);