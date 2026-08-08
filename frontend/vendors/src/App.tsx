import React from "react";
import { Routes, Route, Navigate } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { KeyboardShortcutsPanel, useKeyboardShortcutsPanel } from "@shared/components/KeyboardShortcutsPanel";
import { useRegisterModuleNav } from "@shared/hooks/useRegisterModuleNav";
import type { ModuleNavBridgeItem } from "@shared/lib/moduleNavBridge";

const VENDORS_SUBNAV: ModuleNavBridgeItem[] = [
  { label: "Dashboard",    route: "/vendors" },
  { label: "Vendors",      route: "/vendors/list" },
  { label: "RFQ",          route: "/vendors/rfq" },
  { label: "Evaluations",  route: "/vendors/evaluations" },
  { label: "Portal",       route: "/vendors/portal" },
];

const VendorsList       = React.lazy(() => import("./pages/VendorsList"));
const VendorDetail      = React.lazy(() => import("./pages/VendorDetail"));
const RFQManagement     = React.lazy(() => import("./pages/RFQManagement"));
const VendorEvaluation  = React.lazy(() => import("./pages/VendorEvaluation"));
const EvaluationForm    = React.lazy(() => import("./pages/EvaluationForm"));
const VendorPortal      = React.lazy(() => import("./pages/VendorPortal"));

// Vendor detail tabs
const VendorOverview    = React.lazy(() => import("./pages/vendor-tabs/VendorOverview"));
const VendorRFQs        = React.lazy(() => import("./pages/vendor-tabs/VendorRFQs"));
const VendorPOs         = React.lazy(() => import("./pages/vendor-tabs/VendorPOs"));
const VendorEvaluations = React.lazy(() => import("./pages/vendor-tabs/VendorEvaluations"));
const VendorContacts    = React.lazy(() => import("./pages/vendor-tabs/VendorContacts"));
const VendorActivity    = React.lazy(() => import("./pages/vendor-tabs/VendorActivity"));

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000, retry: 1 } } });

const VENDORS_SHORTCUTS = [
  { keys: ["N"],        description: "New Vendor" },
  { keys: ["Ctrl", "K"], description: "Open Command Palette" },
  { keys: ["?"],        description: "Show Keyboard Shortcuts" },
  { keys: ["G", "L"],   description: "Go to Vendors List" },
  { keys: ["G", "R"],   description: "Go to RFQ" },
  { keys: ["G", "E"],   description: "Go to Evaluations" },
  { keys: ["G", "P"],   description: "Go to Vendor Portal" },
  { keys: ["Esc"],      description: "Close modal / panel" },
  { keys: ["/"],        description: "Focus search" },
];

export default function App() {
  const { open: shortcutsOpen, setOpen: setShortcutsOpen } = useKeyboardShortcutsPanel();
  useRegisterModuleNav("vendors", VENDORS_SUBNAV, "tabs");

  return (
    <QueryClientProvider client={queryClient}>
      <div className="module-layout">
        <main className="module-content">
          <React.Suspense fallback={<div className="op-spinner op-spinner--md" style={{ margin: "4rem auto" }} />}>
            <Routes>
              {/* Dashboard */}
              <Route index element={<Navigate to="list" replace />} />

              {/* Vendor list */}
              <Route path="list" element={<VendorsList />} />

              {/* Vendor detail — nested tabs */}
              <Route path="list/:id" element={<VendorDetail />}>
                <Route index element={<Navigate to="overview" replace />} />
                <Route path="overview"    element={<VendorOverview />} />
                <Route path="rfqs"        element={<VendorRFQs />} />
                <Route path="pos"         element={<VendorPOs />} />
                <Route path="evaluations" element={<VendorEvaluations />} />
                <Route path="contacts"    element={<VendorContacts />} />
                <Route path="activity"    element={<VendorActivity />} />
                <Route path="evaluate"    element={<EvaluationForm />} />
              </Route>

              {/* Top-level feature pages */}
              <Route path="rfq"         element={<RFQManagement />} />
              <Route path="evaluations" element={<VendorEvaluation />} />
              <Route path="portal"      element={<VendorPortal />} />

              {/* Legacy redirects — keep old :id route working */}
              <Route path=":id" element={<Navigate to="list/:id" replace />} />
            </Routes>
          </React.Suspense>
        </main>
        <KeyboardShortcutsPanel
          open={shortcutsOpen}
          onClose={() => setShortcutsOpen(false)}
          moduleName="Vendors"
          shortcuts={VENDORS_SHORTCUTS}
        />
      </div>
    </QueryClientProvider>
  );
}
