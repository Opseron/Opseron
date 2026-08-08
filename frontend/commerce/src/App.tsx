import React from "react";
import { Routes, Route, Navigate } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { KeyboardShortcutsPanel, useKeyboardShortcutsPanel } from "@shared/components/KeyboardShortcutsPanel";
import { useRegisterModuleNav } from "@shared/hooks/useRegisterModuleNav";
import type { ModuleNavBridgeItem } from "@shared/lib/moduleNavBridge";

const COMMERCE_SUBNAV: ModuleNavBridgeItem[] = [
  { label: "Dashboard",          route: "/commerce" },
  { label: "Orders",             route: "/commerce/orders" },
  { label: "Contracts",          route: "/commerce/contracts" },
  { label: "Invoices",           route: "/commerce/invoices" },
  { label: "Subscriptions",      route: "/commerce/subscriptions" },
  { label: "Returns",            route: "/commerce/return-orders" },
  { label: "Billing Schedules",  route: "/commerce/billing-schedules" },
  { label: "Revenue",            route: "/commerce/revenue-recognition" },
  { label: "Reports",            route: "/reports" },
];

// Pages
const OrdersList             = React.lazy(() => import("./pages/OrdersList"));
const InvoicesList           = React.lazy(() => import("./pages/InvoicesList"));
const ContractsList          = React.lazy(() => import("./pages/ContractsList"));
const BillingSchedules       = React.lazy(() => import("./pages/BillingSchedules"));
const ReturnOrders           = React.lazy(() => import("./pages/ReturnOrders"));
const SubscriptionManagement = React.lazy(() => import("./pages/SubscriptionManagement"));
const RevenueRecognition     = React.lazy(() => import("./pages/RevenueRecognition"));
const AdvancedBilling        = React.lazy(() => import("./pages/AdvancedBilling"));

// OrderDetail shell + tabs
import OrderDetail, {
  OrderOverviewTab,
  OrderLineItemsTab,
  OrderInvoicesTab,
  OrderShipmentsTab,
  OrderReturnsTab,
  OrderActivityTab } from "./pages/OrderDetail";

// ContractDetail shell + tabs
import ContractDetail, {
  ContractOverviewTab,
  ContractBillingTab,
  ContractInvoicesTab,
  ContractActivityTab } from "./pages/ContractDetail";

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000, retry: 1 } } });

const COMMERCE_SHORTCUTS = [
  { keys: ["N"],        description: "New Sales Order" },
  { keys: ["Ctrl", "K"], description: "Open Command Palette" },
  { keys: ["?"],        description: "Show Keyboard Shortcuts" },
  { keys: ["G", "O"],   description: "Go to Orders" },
  { keys: ["G", "C"],   description: "Go to Contracts" },
  { keys: ["G", "I"],   description: "Go to Invoices" },
  { keys: ["G", "R"],   description: "Go to Returns" },
  { keys: ["G", "S"],   description: "Go to Subscriptions" },
  { keys: ["Esc"],      description: "Close modal / panel" },
  { keys: ["/"],        description: "Focus search" },
];

export default function App() {
  const { open: shortcutsOpen, setOpen: setShortcutsOpen } = useKeyboardShortcutsPanel();
  useRegisterModuleNav("commerce", COMMERCE_SUBNAV, "tabs");
  return (
    <QueryClientProvider client={queryClient}>
      <div className="module-layout">
        <main className="module-content">
          <React.Suspense fallback={<div className="op-spinner op-spinner--md" style={{ margin: "4rem auto" }} />}>
            <Routes>
              {/* Dashboard */}
              <Route index element={<Navigate to="orders" replace />} />

              {/* Orders — list + deep detail */}
              <Route path="orders/new" element={<Navigate to="/commerce/orders?new=1" replace />} />
              <Route path="orders" element={<OrdersList />} />
              <Route path="orders/:id" element={<OrderDetail />}>
                <Route index element={<Navigate to="overview" replace />} />
                <Route path="overview"   element={<OrderOverviewTab />} />
                <Route path="line-items" element={<OrderLineItemsTab />} />
                <Route path="invoices"   element={<OrderInvoicesTab />} />
                <Route path="shipments"  element={<OrderShipmentsTab />} />
                <Route path="returns"    element={<OrderReturnsTab />} />
                <Route path="activity"   element={<OrderActivityTab />} />
              </Route>

              {/* Contracts — list + deep detail */}
              <Route path="contracts" element={<ContractsList />} />
              <Route path="contracts/:id" element={<ContractDetail />}>
                <Route index element={<Navigate to="overview" replace />} />
                <Route path="overview" element={<ContractOverviewTab />} />
                <Route path="billing"  element={<ContractBillingTab />} />
                <Route path="invoices" element={<ContractInvoicesTab />} />
                <Route path="activity" element={<ContractActivityTab />} />
              </Route>

              {/* Invoices */}
              <Route path="invoices" element={<InvoicesList />} />

              {/* Returns */}
              <Route path="return-orders" element={<ReturnOrders />} />

              {/* Subscriptions */}
              <Route path="subscriptions" element={<SubscriptionManagement />} />

              {/* Revenue recognition */}
              <Route path="revenue-recognition" element={<RevenueRecognition />} />

              {/* Advanced billing (usage-based) */}
              <Route path="billing" element={<AdvancedBilling />} />

              {/* Billing schedules */}
              <Route path="billing-schedules" element={<BillingSchedules />} />
            </Routes>
          </React.Suspense>
        </main>
        <KeyboardShortcutsPanel
          open={shortcutsOpen}
          onClose={() => setShortcutsOpen(false)}
          moduleName="Commerce"
          shortcuts={COMMERCE_SHORTCUTS}
        />
      </div>
    </QueryClientProvider>
  );
}
