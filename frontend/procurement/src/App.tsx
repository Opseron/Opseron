import React from "react";
import { Routes, Route, Navigate } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { KeyboardShortcutsPanel, useKeyboardShortcutsPanel } from "@shared/components/KeyboardShortcutsPanel";
import { useRegisterModuleNav } from "@shared/hooks/useRegisterModuleNav";
import type { ModuleNavBridgeItem } from "@shared/lib/moduleNavBridge";

const PROCUREMENT_SUBNAV: ModuleNavBridgeItem[] = [
  { label: "Dashboard",          route: "/procurement" },
  { label: "Purchase Requests",  route: "/procurement/purchase-requests" },
  { label: "Purchase Orders",    route: "/procurement/purchase-orders" },
  { label: "RFQ",                route: "/procurement/rfq" },
  { label: "Goods Receipt",      route: "/procurement/goods-receipt" },
  { label: "Inventory",          route: "/procurement/inventory-levels" },
  { label: "Warehouses",         route: "/procurement/warehouses" },
  { label: "Shipments",          route: "/procurement/shipments" },
  { label: "Forecast",           route: "/procurement/demand-forecast" },
  { label: "3-Way Match",        route: "/procurement/three-way-match" },
  { label: "Traceability",       route: "/procurement/traceability" },
  { label: "Landed Costs",       route: "/procurement/landed-costs" },
  { label: "Vendor Evals",       route: "/procurement/vendor-evaluations" },
  { label: "Vendors",            route: "/vendors" },
  { label: "Reports",            route: "/reports" },
];

const PurchaseRequestsList = React.lazy(() => import("./pages/PurchaseRequestsList"));
const PurchaseOrdersList   = React.lazy(() => import("./pages/PurchaseOrdersList"));
const InventoryLevels      = React.lazy(() => import("./pages/InventoryLevels"));
const Shipments            = React.lazy(() => import("./pages/Shipments"));
const DemandForecasts      = React.lazy(() => import("./pages/DemandForecasts"));
const ThreeWayMatch        = React.lazy(() => import("./pages/ThreeWayMatch"));
const Traceability         = React.lazy(() => import("./pages/Traceability"));
const LandedCosts          = React.lazy(() => import("./pages/LandedCosts"));
const Warehouses           = React.lazy(() => import("./pages/Warehouses"));
const RfqList              = React.lazy(() => import("./pages/RfqList"));
const GoodsReceipt         = React.lazy(() => import("./pages/GoodsReceipt"));
const VendorEvaluations    = React.lazy(() => import("./pages/VendorEvaluations"));

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000, retry: 1 } } });

const PROCUREMENT_SHORTCUTS = [
  { keys: ["N"], description: "New Purchase Order" },
  { keys: ["Ctrl", "K"], description: "Open Command Palette" },
  { keys: ["?"], description: "Show Keyboard Shortcuts" },
  { keys: ["G", "P"], description: "Go to Purchase Orders" },
  { keys: ["G", "R"], description: "Go to Purchase Requests" },
  { keys: ["G", "I"], description: "Go to Inventory Levels" },
  { keys: ["G", "F"], description: "Go to Demand Forecast" },
  { keys: ["G", "M"], description: "Go to Three-Way Match" },
  { keys: ["Esc"], description: "Close modal / panel" },
  { keys: ["/"], description: "Focus search" },
];

export default function App() {
  const { open: shortcutsOpen, setOpen: setShortcutsOpen } = useKeyboardShortcutsPanel();
  useRegisterModuleNav("procurement", PROCUREMENT_SUBNAV, "tabs");
  return (
    <QueryClientProvider client={queryClient}>
      <div className="module-layout">
        <main className="module-content">
          <React.Suspense fallback={<div className="op-spinner" style={{ margin: "4rem auto" }} />}>
            <Routes>
              <Route index element={<Navigate to="purchase-orders" replace />} />
              <Route path="purchase-requests"  element={<PurchaseRequestsList />} />
              <Route path="purchase-orders"    element={<PurchaseOrdersList />} />
              <Route path="rfq"                element={<RfqList />} />
              <Route path="goods-receipt"      element={<GoodsReceipt />} />
              <Route path="inventory-levels"   element={<InventoryLevels />} />
              <Route path="shipments"          element={<Shipments />} />
              <Route path="demand-forecast"    element={<DemandForecasts />} />
              <Route path="three-way-match"    element={<ThreeWayMatch />} />
              <Route path="traceability"       element={<Traceability />} />
              <Route path="landed-costs"       element={<LandedCosts />} />
              <Route path="warehouses"         element={<Warehouses />} />
              <Route path="vendor-evaluations" element={<VendorEvaluations />} />
            </Routes>
          </React.Suspense>
        </main>
        <KeyboardShortcutsPanel
          open={shortcutsOpen}
          onClose={() => setShortcutsOpen(false)}
          moduleName="Procurement"
          shortcuts={PROCUREMENT_SHORTCUTS}
        />
      </div>
    </QueryClientProvider>
  );
}
