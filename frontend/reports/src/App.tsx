import React from "react";
import { Routes, Route } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useRegisterModuleNav } from "@shared/hooks/useRegisterModuleNav";
import type { ModuleNavBridgeItem } from "@shared/lib/moduleNavBridge";

const REPORTS_SUBNAV: ModuleNavBridgeItem[] = [
  { label: "Dashboard",    route: "/reports" },
  { label: "Scheduled",    route: "/reports/scheduled" },
  { label: "Builder",      route: "/reports/builder" },
  { label: "Dashboards",   route: "/reports/dashboards" },
  { label: "KPIs",         route: "/reports/kpis" },
  { label: "Analytics",    route: "/reports/analytics" },
  { label: "AI Insights",  route: "/reports/ai-insights" },
  { label: "Exec Center",  route: "/reports/exec" },
];

const ReportsDashboard  = React.lazy(() => import("./pages/ReportsDashboard"));
const ScheduledReports  = React.lazy(() => import("./pages/ScheduledReports"));
const ScheduleForm      = React.lazy(() => import("./pages/ScheduleForm"));
const ReportBuilder     = React.lazy(() => import("./pages/ReportBuilder"));
const ReportDetail      = React.lazy(() => import("./pages/ReportDetail"));
const DashboardsManager = React.lazy(() => import("./pages/DashboardsManager"));
const KpiManager        = React.lazy(() => import("./pages/KpiManager"));
const AnalyticsStudio   = React.lazy(() => import("./pages/AnalyticsStudio"));
const AiInsights        = React.lazy(() => import("./pages/AiInsights"));
const ExecCommandCenter = React.lazy(() => import("./pages/ExecCommandCenter"));

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000, retry: 1 } } });

export default function App() {
  useRegisterModuleNav("reports", REPORTS_SUBNAV, "tabs");
  return (
    <QueryClientProvider client={queryClient}>
      <div className="module-layout">
        <main className="module-content">
          <React.Suspense
            fallback={<div className="op-spinner op-spinner--md" style={{ margin: "4rem auto" }} />}
          >
            <Routes>
<Route index                    element={<ReportsDashboard />} />
              <Route path="scheduled"         element={<ScheduledReports />} />
              <Route path="scheduled/new"     element={<ScheduleForm />} />
              <Route path="builder"           element={<ReportBuilder />} />
              <Route path="dashboards"        element={<DashboardsManager />} />
              <Route path="kpis"              element={<KpiManager />} />
              <Route path="analytics"         element={<AnalyticsStudio />} />
              <Route path="ai-insights"       element={<AiInsights />} />
              <Route path="exec"              element={<ExecCommandCenter />} />
              <Route path=":id"               element={<ReportDetail />} />
            </Routes>
          </React.Suspense>
        </main>
      </div>
    </QueryClientProvider>
  );
}
