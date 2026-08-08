import React from "react";
import { Routes, Route, Navigate } from "react-router-dom";
import { KeyboardShortcutsPanel, useKeyboardShortcutsPanel } from "@shared/components/KeyboardShortcutsPanel";
import { useRegisterModuleNav } from "@shared/hooks/useRegisterModuleNav";
import type { ModuleNavBridgeItem } from "@shared/lib/moduleNavBridge";

const QUOTATIONS_SUBNAV: ModuleNavBridgeItem[] = [
  { label: "Dashboard",    route: "/quotations" },
  { label: "Quotations",   route: "/quotations/list" },
  { label: "Approvals",    route: "/quotations/approvals" },
  { label: "Templates",    route: "/quotations/templates" },
  { label: "CPQ Rules",    route: "/quotations/cpq-rules" },
  { label: "Analytics",    route: "/quotations/analytics" },
  { label: "Win/Loss",     route: "/quotations/win-loss" },
  { label: "Expiry",       route: "/quotations/expiring" },
];

const QuotationsList        = React.lazy(() => import("./pages/QuotationsList"));
const QuotationDetail       = React.lazy(() => import("./pages/QuotationDetail"));
const QuotationOverview     = React.lazy(() => import("./pages/QuotationDetail").then(m => ({ default: m.QuotationOverviewTab })));
const QuotationLineItems    = React.lazy(() => import("./pages/QuotationDetail").then(m => ({ default: m.QuotationLineItemsTab })));
const QuotationApprovalsTab = React.lazy(() => import("./pages/QuotationDetail").then(m => ({ default: m.QuotationApprovalsTab })));
const QuotationVersionsTab  = React.lazy(() => import("./pages/QuotationDetail").then(m => ({ default: m.QuotationVersionsTab })));
const QuotationActivityTab  = React.lazy(() => import("./pages/QuotationDetail").then(m => ({ default: m.QuotationActivityTab })));
const CreateQuotation       = React.lazy(() => import("./pages/CreateQuotation"));
const QuotationApprovals    = React.lazy(() => import("./pages/QuotationApprovals"));
const QuoteTemplateLibrary  = React.lazy(() => import("./pages/QuoteTemplateLibrary"));
const QuoteTemplateEditor   = React.lazy(() => import("./pages/QuoteTemplateEditor"));
const QuoteAnalytics        = React.lazy(() => import("./pages/QuoteAnalytics"));
const CPQRuleBuilder        = React.lazy(() => import("./pages/CPQRuleBuilder"));
const QuoteExpiryManager    = React.lazy(() => import("./pages/QuoteExpiryManager"));
const TaxRateSettings       = React.lazy(() => import("./pages/TaxRateSettings"));
const QuoteBuilder          = React.lazy(() => import("./pages/QuoteBuilder"));
const QuotePreview          = React.lazy(() => import("./pages/QuotePreview"));
const WinLossAnalytics      = React.lazy(() => import("./pages/WinLossAnalytics"));
const ProductConfiguratorPage = React.lazy(() => import("./pages/ProductConfiguratorPage"));

const QUOTATIONS_SHORTCUTS = [
  { keys: ["N"], description: "New Quote" },
  { keys: ["Ctrl", "K"], description: "Open Command Palette" },
  { keys: ["?"], description: "Show Keyboard Shortcuts" },
  { keys: ["G", "L"], description: "Go to Quotes List" },
  { keys: ["G", "A"], description: "Go to Approvals" },
  { keys: ["G", "T"], description: "Go to Templates" },
  { keys: ["G", "W"], description: "Go to Win/Loss Analytics" },
  { keys: ["G", "R"], description: "Go to CPQ Rules" },
  { keys: ["Esc"], description: "Close modal / panel" },
  { keys: ["/"], description: "Focus search" },
];

export default function App() {
  const { open: shortcutsOpen, setOpen: setShortcutsOpen } = useKeyboardShortcutsPanel();
  useRegisterModuleNav("quotations", QUOTATIONS_SUBNAV, "tabs");
  return (
    <div className="module-layout">
      <main className="module-content">
        <React.Suspense fallback={<div className="op-spinner op-spinner--md" style={{ margin: "4rem auto" }} />}>
          <Routes>
            {/* Dashboard */}
            <Route index element={<Navigate to="list" replace />} />

            {/* Quotation list + deep detail routes */}
            <Route path="list" element={<QuotationsList />} />
            <Route path="list/:id" element={<QuotationDetail />}>
              <Route index element={<Navigate to="overview" replace />} />
              <Route path="overview"    element={<QuotationOverview />} />
              <Route path="line-items"  element={<QuotationLineItems />} />
              <Route path="approvals"   element={<QuotationApprovalsTab />} />
              <Route path="versions"    element={<QuotationVersionsTab />} />
              <Route path="activity"    element={<QuotationActivityTab />} />
            </Route>

            {/* Create / build / preview */}
            <Route path="new"                     element={<CreateQuotation />} />
            <Route path="builder"                 element={<QuoteBuilder />} />
            <Route path="configure"               element={<ProductConfiguratorPage />} />
            <Route path="preview/:id"             element={<QuotePreview />} />

            {/* Per-quote build & preview (legacy deep links) */}
            <Route path=":id/build"               element={<QuoteBuilder />} />
            <Route path=":id/preview"             element={<QuotePreview />} />
            <Route path=":id/configurator"        element={<ProductConfiguratorPage />} />

            {/* Approval queue */}
            <Route path="approvals"               element={<QuotationApprovals />} />

            {/* Templates */}
            <Route path="templates"               element={<QuoteTemplateLibrary />} />
            <Route path="templates/:id/edit"      element={<QuoteTemplateEditor />} />

            {/* Analytics */}
            <Route path="analytics"               element={<QuoteAnalytics />} />
            <Route path="win-loss"                element={<WinLossAnalytics />} />

            {/* Expiry management (alias "expiry" for bookmarks / older links) */}
            <Route path="expiring"                element={<QuoteExpiryManager />} />
            <Route path="expiry"                  element={<Navigate to="/quotations/expiring" replace />} />

            {/* CPQ rules — task 11.3 */}
            <Route path="cpq-rules"               element={<CPQRuleBuilder />} />

            {/* Tax rates — task 11.4 */}
            <Route path="tax-rates"               element={<TaxRateSettings />} />
          </Routes>
        </React.Suspense>
      </main>
      <KeyboardShortcutsPanel
        open={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
        moduleName="Quotations"
        shortcuts={QUOTATIONS_SHORTCUTS}
      />
    </div>
  );
}
