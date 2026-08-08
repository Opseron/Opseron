import React from "react";
import { Routes, Route, Navigate } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useRegisterModuleNav } from "@shared/hooks/useRegisterModuleNav";
import type { ModuleNavBridgeItem } from "@shared/lib/moduleNavBridge";

const COMPLIANCE_SUBNAV: ModuleNavBridgeItem[] = [
  { label: "Dashboard",        route: "/compliance" },
  { label: "DSAR Requests",    route: "/compliance/dsar-requests" },
  { label: "Erasure",          route: "/compliance/erasure-requests" },
  { label: "Consent Records",  route: "/compliance/consent-records" },
  { label: "Risk Assessments", route: "/compliance/risk-assessments" },
  { label: "Checklists",       route: "/compliance/checklists" },
  { label: "Audit Log",        route: "/compliance/audit-log" },
];

const DsarRequestsList    = React.lazy(() => import("./pages/DsarRequestsList"));
const DsarDetail          = React.lazy(() => import("./pages/DsarDetail"));
const ErasureRequestsList = React.lazy(() => import("./pages/ErasureRequestsList"));
const ErasureDetail       = React.lazy(() => import("./pages/ErasureDetail"));
const ConsentRecordsList  = React.lazy(() => import("./pages/ConsentRecordsList"));
const RiskAssessmentsList = React.lazy(() => import("./pages/RiskAssessmentsList"));
const RiskAssessmentDetail = React.lazy(() => import("./pages/RiskAssessmentDetail"));
const ChecklistsList      = React.lazy(() => import("./pages/ChecklistsList"));
const AuditLog            = React.lazy(() => import("./pages/AuditLog"));

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000, retry: 1 } } });

const _NAV = [
  { to: "/compliance",                  label: "Dashboard",        end: true  },
  { to: "/compliance/dsar-requests",    label: "DSAR Requests",    end: false },
  { to: "/compliance/erasure-requests", label: "Erasure Requests", end: false },
  { to: "/compliance/consent-records",  label: "Consent Records",  end: false },
  { to: "/compliance/risk-assessments", label: "Risk Assessments", end: false },
  { to: "/compliance/checklists",       label: "Checklists",       end: false },
  { to: "/compliance/audit-log",        label: "Audit Log",        end: false },
];

export default function App() {
  useRegisterModuleNav("compliance", COMPLIANCE_SUBNAV, "tabs");
  return (
    <QueryClientProvider client={queryClient}>
      <div className="module-layout">
        <main className="module-content">
          <React.Suspense fallback={<div className="op-spinner op-spinner--md" style={{ margin: "4rem auto" }} />}>
            <Routes>
              <Route index element={<Navigate to="dsar-requests" replace />} />
              <Route path="dsar-requests" element={<DsarRequestsList />} />
              <Route path="dsar-requests/:id" element={<DsarDetail />} />
              <Route path="erasure-requests" element={<ErasureRequestsList />} />
              <Route path="erasure-requests/:id" element={<ErasureDetail />} />
              <Route path="consent-records"  element={<ConsentRecordsList />} />
              <Route path="risk-assessments" element={<RiskAssessmentsList />} />
              <Route path="risk-assessments/:id" element={<RiskAssessmentDetail />} />
              <Route path="checklists"       element={<ChecklistsList />} />
              <Route path="audit-log"        element={<AuditLog />} />
            </Routes>
          </React.Suspense>
        </main>
      </div>
    </QueryClientProvider>
  );
}
