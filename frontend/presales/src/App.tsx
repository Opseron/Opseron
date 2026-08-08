import React from "react";
import { Routes, Route, Navigate } from "react-router-dom";
import { useRegisterModuleNav } from "@shared/hooks/useRegisterModuleNav";
import type { ModuleNavBridgeItem } from "@shared/lib/moduleNavBridge";

const PRESALES_SUBNAV: ModuleNavBridgeItem[] = [
  { label: "Dashboard",    route: "/presales" },
  { label: "Engagements",  route: "/presales/engagements" },
  { label: "BOM Builder",  route: "/presales/bom-builder" },
  { label: "SE Workload",  route: "/presales/se-workload" },
  { label: "RFP Tracker",  route: "/presales/rfp-tracker" },
];

const PresalesList        = React.lazy(() => import("./pages/PresalesList"));
const PresalesDetail      = React.lazy(() => import("./pages/PresalesDetail"));
const CreatePresales      = React.lazy(() => import("./pages/CreatePresales"));
const TechnicalAssessment = React.lazy(() => import("./pages/TechnicalAssessment"));
const BOMBuilder          = React.lazy(() => import("./pages/BOMBuilder"));
const SolutionDesign      = React.lazy(() => import("./pages/SolutionDesign"));
const EngagementList      = React.lazy(() => import("./pages/EngagementList"));
const EngagementDetail    = React.lazy(() => import("./pages/EngagementDetail"));
const SEWorkload          = React.lazy(() => import("./pages/SEWorkload"));
const RFPTracker          = React.lazy(() => import("./pages/RFPTracker"));

export default function App() {
  useRegisterModuleNav("presales", PRESALES_SUBNAV, "tabs");
  return (
    <div className="module-layout">
      <main className="module-content">
        <React.Suspense fallback={<div className="op-spinner op-spinner--md" style={{ margin: "4rem auto" }} />}>
          <Routes>
            <Route index element={<Navigate to="list" replace />} />
            <Route path="list" element={<PresalesList />} />
            <Route path="new" element={<CreatePresales />} />
            <Route path="bom-builder" element={<BOMBuilder />} />
            <Route path="engagements" element={<EngagementList />} />
            <Route path="engagements/:id" element={<EngagementDetail />} />
            <Route path="engagements/:id/assessment" element={<TechnicalAssessment />} />
            <Route path="engagements/:id/solution-design" element={<SolutionDesign />} />
            <Route path="se-workload" element={<SEWorkload />} />
            <Route path="rfp-tracker" element={<RFPTracker />} />
            <Route path=":id/assessment" element={<TechnicalAssessment />} />
            <Route path=":id/bom" element={<BOMBuilder />} />
            <Route path=":id/solution" element={<SolutionDesign />} />
            <Route path=":id" element={<PresalesDetail />} />
          </Routes>
        </React.Suspense>
      </main>
    </div>
  );
}
