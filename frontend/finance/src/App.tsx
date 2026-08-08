import React from "react";
import { Routes, Route, Navigate } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { KeyboardShortcutsPanel, useKeyboardShortcutsPanel } from "@shared/components/KeyboardShortcutsPanel";
import { useRegisterModuleNav } from "@shared/hooks/useRegisterModuleNav";
import type { ModuleNavBridgeItem } from "@shared/lib/moduleNavBridge";

const FINANCE_SUBNAV: ModuleNavBridgeItem[] = [
  { label: "Dashboard",          route: "/finance" },
  { label: "General Ledger",     route: "/finance/ledger" },
  { label: "Journal Entries",    route: "/finance/journal-entries" },
  { label: "Accounts",           route: "/finance/accounts" },
  { label: "Analytic Accounts",  route: "/finance/analytic-accounts" },
  { label: "Payable",            route: "/finance/payable" },
  { label: "Receivable",         route: "/finance/receivable" },
  { label: "Payments",           route: "/finance/payments" },
  { label: "Dunning",            route: "/finance/dunning" },
  { label: "Bank",               route: "/finance/bank-reconciliation" },
  { label: "Recurring Entries",  route: "/finance/recurring-entries" },
  { label: "Budgets",            route: "/finance/budgets" },
  { label: "Expense Reports",    route: "/finance/expense-reports" },
  { label: "Fixed Assets",       route: "/finance/fixed-assets" },
  { label: "Tax Configuration",  route: "/finance/tax-configuration" },
  { label: "Exchange Rates",     route: "/finance/exchange-rates" },
  { label: "Audit Log",          route: "/finance/audit-log" },
  { label: "Companies",          route: "/finance/companies" },
  { label: "Currencies",         route: "/finance/currencies" },
  { label: "Fiscal Years",       route: "/finance/fiscal-years" },
  { label: "Financial Dimensions", route: "/finance/financial-dimensions" },
  { label: "Payment Batches",    route: "/finance/payment-batches" },
  { label: "Reports",            route: "/finance/reports" },
];

const FinanceDashboard   = React.lazy(() => import("./pages/Dashboard"));
const AccountsList       = React.lazy(() => import("./pages/AccountsList"));
const GeneralLedger      = React.lazy(() => import("./pages/GeneralLedger"));
const AccountsPayable    = React.lazy(() => import("./pages/AccountsPayable"));
const AccountsReceivable = React.lazy(() => import("./pages/AccountsReceivable"));
const FinancialReports   = React.lazy(() => import("./pages/FinancialReports"));
const FixedAssets        = React.lazy(() => import("./pages/FixedAssets"));
const BankReconciliation = React.lazy(() => import("./pages/BankReconciliation"));
const TaxConfiguration   = React.lazy(() => import("./pages/TaxConfiguration"));
const ExchangeRates      = React.lazy(() => import("./pages/ExchangeRates"));
const AnalyticAccounts   = React.lazy(() => import("./pages/AnalyticAccounts"));
const Budgets            = React.lazy(() => import("./pages/Budgets"));
const RecurringEntries   = React.lazy(() => import("./pages/RecurringEntries"));
const ExpenseReports     = React.lazy(() => import("./pages/ExpenseReports"));
const JournalEntriesList = React.lazy(() => import("./pages/JournalEntriesList"));
const Payments           = React.lazy(() => import("./pages/Payments"));
const Dunning            = React.lazy(() => import("./pages/Dunning"));
const AuditLog           = React.lazy(() => import("./pages/AuditLog"));
const Companies          = React.lazy(() => import("./pages/Companies"));
const Currencies         = React.lazy(() => import("./pages/Currencies"));
const FiscalYears        = React.lazy(() => import("./pages/FiscalYears"));
const FinancialDimensions = React.lazy(() => import("./pages/FinancialDimensions"));
const PaymentBatches     = React.lazy(() => import("./pages/PaymentBatches"));

// InvoiceDetail shell + tab components
const InvoiceDetail         = React.lazy(() => import("./pages/InvoiceDetail"));
const InvoiceOverviewTab    = React.lazy(() => import("./pages/InvoiceDetail").then(m => ({ default: m.InvoiceOverviewTab })));
const InvoicePaymentsTab    = React.lazy(() => import("./pages/InvoiceDetail").then(m => ({ default: m.InvoicePaymentsTab })));
const InvoiceJournalTab     = React.lazy(() => import("./pages/InvoiceDetail").then(m => ({ default: m.InvoiceJournalTab })));
const InvoiceActivityTab    = React.lazy(() => import("./pages/InvoiceDetail").then(m => ({ default: m.InvoiceActivityTab })));

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000, retry: 1 } } });

/* ─── Finance sidebar navigation ─────────────────────────────────────────── */
const FINANCE_SHORTCUTS = [
  { keys: ["N"], description: "New Journal Entry" },
  { keys: ["Ctrl", "K"], description: "Open Command Palette" },
  { keys: ["?"], description: "Show Keyboard Shortcuts" },
  { keys: ["G", "L"], description: "Go to General Ledger" },
  { keys: ["G", "R"], description: "Go to Financial Reports" },
  { keys: ["G", "P"], description: "Go to Accounts Payable" },
  { keys: ["G", "A"], description: "Go to Accounts Receivable" },
  { keys: ["G", "B"], description: "Go to Bank Reconciliation" },
  { keys: ["G", "T"], description: "Go to Tax Configuration" },
  { keys: ["G", "C"], description: "Go to Companies" },
  { keys: ["G", "U"], description: "Go to Currencies" },
  { keys: ["G", "F"], description: "Go to Fiscal Years" },
  { keys: ["G", "D"], description: "Go to Financial Dimensions" },
  { keys: ["G", "Y"], description: "Go to Payment Batches" },
  { keys: ["/"], description: "Focus search" },
];

export default function App() {
  const { open: shortcutsOpen, setOpen: setShortcutsOpen } = useKeyboardShortcutsPanel();
  useRegisterModuleNav("finance", FINANCE_SUBNAV, "tabs");
  return (
    <QueryClientProvider client={queryClient}>
      <div className="module-layout">
        <main className="module-content">
          <React.Suspense fallback={<div className="op-spinner op-spinner--md" style={{ margin: "4rem auto" }} />}>
            <Routes>
              {/* Dashboard */}
              <Route index element={<FinanceDashboard />} />

              {/* GL & Journals */}
              <Route path="ledger"              element={<GeneralLedger />} />
              <Route path="journal-entries"     element={<JournalEntriesList />} />

              {/* Chart of accounts */}
              <Route path="accounts"            element={<AccountsList />} />
              <Route path="analytic-accounts"   element={<AnalyticAccounts />} />

              {/* AP / AR */}
              <Route path="payable"             element={<AccountsPayable />} />
              <Route path="receivable/new"     element={<Navigate to="/finance/receivable?new=1" replace />} />
              <Route path="receivable"          element={<AccountsReceivable />} />

              {/* Invoice detail — deep routing (design section 2.5) */}
              <Route path="invoices/:id" element={<InvoiceDetail />}>
                <Route index element={<Navigate to="overview" replace />} />
                <Route path="overview"  element={<InvoiceOverviewTab />} />
                <Route path="payments"  element={<InvoicePaymentsTab />} />
                <Route path="journal"   element={<InvoiceJournalTab />} />
                <Route path="activity"  element={<InvoiceActivityTab />} />
              </Route>

              {/* Payments register */}
              <Route path="payments"            element={<Payments />} />

              {/* Dunning management */}
              <Route path="dunning"             element={<Dunning />} />

              {/* Bank & reconciliation */}
              <Route path="bank-reconciliation" element={<BankReconciliation />} />
              <Route path="recurring-entries"   element={<RecurringEntries />} />

              {/* Expenses & assets */}
              <Route path="expense-reports/new" element={<Navigate to="/finance/expense-reports?new=1" replace />} />
              <Route path="expense-reports"     element={<ExpenseReports />} />
              <Route path="fixed-assets"        element={<FixedAssets />} />

              {/* Budgets & planning */}
              <Route path="budgets"             element={<Budgets />} />

              {/* Reports */}
              <Route path="reports"             element={<FinancialReports />} />

              {/* Configuration */}
              <Route path="tax-configuration"   element={<TaxConfiguration />} />
              <Route path="exchange-rates"      element={<ExchangeRates />} />
              <Route path="audit-log"           element={<AuditLog />} />

              {/* Master data */}
              <Route path="companies"           element={<Companies />} />
              <Route path="currencies"          element={<Currencies />} />
              <Route path="fiscal-years"        element={<FiscalYears />} />
              <Route path="financial-dimensions" element={<FinancialDimensions />} />

              {/* Cash management */}
              <Route path="payment-batches"     element={<PaymentBatches />} />
            </Routes>
          </React.Suspense>
        </main>
        <KeyboardShortcutsPanel
          open={shortcutsOpen}
          onClose={() => setShortcutsOpen(false)}
          moduleName="Finance"
          shortcuts={FINANCE_SHORTCUTS}
        />
      </div>
    </QueryClientProvider>
  );
}
