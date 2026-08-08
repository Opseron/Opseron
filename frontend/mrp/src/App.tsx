import React from "react";
import { Routes, Route, Navigate } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { KeyboardShortcutsPanel, useKeyboardShortcutsPanel } from "@shared/components/KeyboardShortcutsPanel";
import { useRegisterModuleNav } from "@shared/hooks/useRegisterModuleNav";
import type { ModuleNavBridgeItem } from "@shared/lib/moduleNavBridge";

const MRP_SUBNAV: ModuleNavBridgeItem[] = [
  { label: "Dashboard",          route: "/mrp" },
  { label: "BOMs",               route: "/mrp/boms" },
  { label: "Work Orders",        route: "/mrp/work-orders" },
  { label: "WO Board",           route: "/mrp/work-order-board" },
  { label: "Quality",            route: "/mrp/quality-inspections" },
  { label: "NCRs",               route: "/mrp/ncrs" },
  { label: "CAPA",               route: "/mrp/capa" },
  { label: "Inspection Plans",   route: "/mrp/inspection-plans" },
  { label: "Capacity",           route: "/mrp/capacity-planning" },
  { label: "Capacity Calendar",  route: "/mrp/capacity-calendar" },
  { label: "MRP Run",            route: "/mrp/mrp-run" },
  { label: "MRP Run Detail",     route: "/mrp/mrp-run-detail" },
  { label: "Work Centers",       route: "/mrp/work-centers" },
  { label: "Reports",            route: "/reports" },
];

const BomsList                 = React.lazy(() => import("./pages/BomsList"));
const BomDetail                = React.lazy(() => import("./pages/BomDetail"));
const WorkOrdersList           = React.lazy(() => import("./pages/WorkOrdersList"));
const WorkOrderDetail          = React.lazy(() => import("./pages/WorkOrderDetail"));
const WorkOrderBoard           = React.lazy(() => import("./pages/WorkOrderBoard"));
const QualityInspectionsList   = React.lazy(() => import("./pages/QualityInspectionsList"));
const QualityInspectionDetail  = React.lazy(() => import("./pages/QualityInspectionDetail"));
const NcrsList                 = React.lazy(() => import("./pages/NcrsList"));
const NcrDetail                = React.lazy(() => import("./pages/NcrDetail"));
const CapaList                 = React.lazy(() => import("./pages/CapaList"));
const InspectionPlansList      = React.lazy(() => import("./pages/InspectionPlansList"));
const CapacityCalendar         = React.lazy(() => import("./pages/CapacityCalendar"));
const CapacityPlanning         = React.lazy(() => import("./pages/CapacityPlanning"));
const MrpRun                   = React.lazy(() => import("./pages/MrpRun"));
const MrpRunDetail             = React.lazy(() => import("./pages/MrpRunDetail"));
const WorkCenters              = React.lazy(() => import("./pages/WorkCenters"));

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000, retry: 1 } } });

const MRP_SHORTCUTS = [
  { keys: ["N"], description: "New Work Order" },
  { keys: ["Ctrl", "K"], description: "Open Command Palette" },
  { keys: ["?"], description: "Show Keyboard Shortcuts" },
  { keys: ["G", "B"], description: "Go to BOM Browser" },
  { keys: ["G", "W"], description: "Go to Work Orders" },
  { keys: ["G", "C"], description: "Go to Capacity Planning" },
  { keys: ["G", "M"], description: "Go to MRP Run" },
  { keys: ["G", "Q"], description: "Go to Quality Inspections" },
  { keys: ["G", "N"], description: "Go to NCRs" },
  { keys: ["G", "P"], description: "Go to Inspection Plans" },
  { keys: ["Esc"], description: "Close modal / panel" },
  { keys: ["/"], description: "Focus search" },
];

export default function App() {
  const { open: shortcutsOpen, setOpen: setShortcutsOpen } = useKeyboardShortcutsPanel();
  useRegisterModuleNav("mrp", MRP_SUBNAV, "tabs");
  return (
    <QueryClientProvider client={queryClient}>
      <div className="module-layout">
        <main className="module-content">
          <React.Suspense
            fallback={<div className="op-spinner op-spinner--md" style={{ margin: "4rem auto" }} />}
          >
            <Routes>
              <Route index                                          element={<Navigate to="work-orders" replace />} />
              <Route path="boms"                                    element={<BomsList />} />
              <Route path="boms/:id"                               element={<BomDetail />} />
              <Route path="work-orders"                            element={<WorkOrdersList />} />
              <Route path="work-orders/:id"                        element={<WorkOrderDetail />} />
              <Route path="work-order-board"                       element={<WorkOrderBoard />} />
              <Route path="quality-inspections"                    element={<QualityInspectionsList />} />
              <Route path="quality-inspections/:id"               element={<QualityInspectionDetail />} />
              <Route path="ncrs"                                   element={<NcrsList />} />
              <Route path="ncrs/:id"                              element={<NcrDetail />} />
              <Route path="capa"                                  element={<CapaList />} />
              <Route path="inspection-plans"                      element={<InspectionPlansList />} />
              <Route path="capacity-calendar"                      element={<CapacityCalendar />} />
              <Route path="capacity-planning"                      element={<CapacityPlanning />} />
              <Route path="mrp-run"                                element={<MrpRun />} />
              <Route path="mrp-run-detail"                         element={<MrpRunDetail />} />
              <Route path="work-centers"                           element={<WorkCenters />} />
            </Routes>
          </React.Suspense>
        </main>
        <KeyboardShortcutsPanel
          open={shortcutsOpen}
          onClose={() => setShortcutsOpen(false)}
          moduleName="MRP"
          shortcuts={MRP_SHORTCUTS}
        />
      </div>
    </QueryClientProvider>
  );
}
