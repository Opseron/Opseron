import React from "react";
import { Routes, Route, Navigate } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useRegisterModuleNav } from "@shared/hooks/useRegisterModuleNav";
import type { ModuleNavBridgeItem } from "@shared/lib/moduleNavBridge";

const CONFIG_SUBNAV: ModuleNavBridgeItem[] = [
  { label: "Dashboard",          route: "/config" },
  { label: "Custom Fields",      route: "/config/custom-fields" },
  { label: "Custom Objects",     route: "/config/custom-objects" },
  { label: "Form Builder",       route: "/config/forms" },
  { label: "Approval Workflows", route: "/config/approval-workflows" },
  { label: "Feature Flags",      route: "/config/feature-flags" },
  { label: "Scheduled Jobs",     route: "/config/jobs" },
];

const CustomFieldsList    = React.lazy(() => import("./pages/CustomFieldsList"));
const CustomObjectsList   = React.lazy(() => import("./pages/CustomObjectsList"));
const CustomObjectDetail  = React.lazy(() => import("./pages/CustomObjectDetail"));
const FormsList           = React.lazy(() => import("./pages/FormsList"));
const FormDefinitionDetail = React.lazy(() => import("./pages/FormDefinitionDetail"));
const ApprovalWorkflows   = React.lazy(() => import("./pages/ApprovalWorkflows"));
const FeatureFlags        = React.lazy(() => import("./pages/FeatureFlags"));
const JobScheduler        = React.lazy(() => import("./pages/JobScheduler"));

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000, retry: 1 } } });

export default function App() {
  useRegisterModuleNav("config", CONFIG_SUBNAV, "tabs");
  return (
    <QueryClientProvider client={queryClient}>
      <div className="module-layout">
        <main className="module-content">
          <React.Suspense fallback={<div className="op-spinner op-spinner--md" style={{ margin: "4rem auto" }} />}>
            <Routes>
              <Route index element={<Navigate to="custom-fields" replace />} />
              <Route path="custom-fields" element={<CustomFieldsList />} />
              <Route path="custom-objects" element={<CustomObjectsList />} />
              <Route path="custom-objects/:id" element={<CustomObjectDetail />} />
              <Route path="forms" element={<FormsList />} />
              <Route path="forms/:id" element={<FormDefinitionDetail />} />
              <Route path="approval-workflows" element={<ApprovalWorkflows />} />
              <Route path="feature-flags" element={<FeatureFlags />} />
              <Route path="jobs" element={<JobScheduler />} />
            </Routes>
          </React.Suspense>
        </main>
      </div>
    </QueryClientProvider>
  );
}
