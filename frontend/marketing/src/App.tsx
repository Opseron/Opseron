import React from "react";
import { Routes, Route, Navigate } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useRegisterModuleNav } from "@shared/hooks/useRegisterModuleNav";
import type { ModuleNavBridgeItem } from "@shared/lib/moduleNavBridge";

const MARKETING_SUBNAV: ModuleNavBridgeItem[] = [
  { label: "Dashboard",    route: "/marketing" },
  { label: "Campaigns",    route: "/marketing/campaigns" },
  { label: "Execution",    route: "/marketing/execution" },
  { label: "Email",        route: "/marketing/email" },
  { label: "Templates",    route: "/marketing/templates" },
  { label: "Automation",   route: "/marketing/automation" },
  { label: "Lead Scoring", route: "/marketing/scoring" },
  { label: "Score Models", route: "/marketing/scoring/models" },
  { label: "Calendar",     route: "/marketing/calendar" },
  { label: "Attribution",  route: "/marketing/attribution" },
  { label: "Analytics",    route: "/marketing/analytics" },
  { label: "Deliverability",route: "/marketing/deliverability" },
  { label: "Comparison",   route: "/marketing/compare" },
];

const MarketingDashboard  = React.lazy(() => import("./pages/Dashboard"));
const CampaignsList       = React.lazy(() => import("./pages/CampaignsList"));
const LeadScoresList      = React.lazy(() => import("./pages/LeadScoresList"));
const ScoringRules        = React.lazy(() => import("./pages/ScoringRules"));
const EmailBuilder        = React.lazy(() => import("./pages/EmailBuilder"));
const CampaignAnalytics   = React.lazy(() => import("./pages/CampaignAnalytics"));
const CampaignDetail      = React.lazy(() => import("./pages/CampaignDetail"));
const CampaignCalendar        = React.lazy(() => import("./pages/CampaignCalendar"));
const EmailTemplateLibrary    = React.lazy(() => import("./pages/EmailTemplateLibrary"));
const EmailTemplateEditor     = React.lazy(() => import("./pages/EmailTemplateEditor"));
const ABTestManager           = React.lazy(() => import("./pages/ABTestManager"));
const AttributionReport           = React.lazy(() => import("./pages/AttributionReport"));
const DeliverabilityDashboard     = React.lazy(() => import("./pages/DeliverabilityDashboard"));
const CampaignComparison     = React.lazy(() => import("./pages/CampaignComparison"));
const ScoringModelBuilder         = React.lazy(() => import("./pages/ScoringModelBuilder"));
const AutomationAnalytics         = React.lazy(() => import("./pages/AutomationAnalytics"));
const CampaignExecution           = React.lazy(() => import("./pages/CampaignExecution"));
const EmailWorkspace              = React.lazy(() => import("./pages/EmailWorkspace"));
const ScoringWorkspace            = React.lazy(() => import("./pages/ScoringWorkspace"));

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000, retry: 1 } } });

export default function App() {
  useRegisterModuleNav("marketing", MARKETING_SUBNAV, "tabs");
  return (
    <QueryClientProvider client={queryClient}>
      <div className="module-layout">
        <main className="module-content">
          <React.Suspense fallback={<div className="op-spinner op-spinner--md" style={{ margin: "4rem auto" }} />}>
            <Routes>
              <Route index element={<MarketingDashboard />} />
              <Route path="campaigns" element={<CampaignsList />} />
              <Route path="campaigns/new" element={<Navigate to="/marketing/campaigns?new=1" replace />} />
              <Route path="campaigns/:id" element={<CampaignDetail />} />
              <Route path="campaigns/:id/execution" element={<CampaignExecution />} />
              <Route path="execution" element={<CampaignExecution />} />
              <Route path="campaigns/:id/ab-test" element={<ABTestManager />} />
              <Route path="campaigns/:id/email" element={<EmailBuilder />} />
              <Route path="campaigns/:id/analytics" element={<CampaignAnalytics />} />
              <Route path="analytics" element={<CampaignAnalytics />} />
              <Route path="calendar" element={<CampaignCalendar />} />
              <Route path="templates" element={<EmailTemplateLibrary />} />
              <Route path="templates/:id/edit" element={<EmailTemplateEditor />} />
              <Route path="email" element={<EmailWorkspace />} />
              <Route path="email/builder" element={<EmailBuilder />} />
              <Route path="automation" element={<Navigate to="/workflows?category=marketing" replace />} />
              <Route path="automation/:id/analytics" element={<AutomationAnalytics />} />
              <Route path="lead-scores"   element={<LeadScoresList />} />
              <Route path="scoring" element={<ScoringWorkspace />} />
              <Route path="scoring-rules" element={<ScoringRules />} />
              <Route path="attribution" element={<AttributionReport />} />
              <Route path="deliverability" element={<DeliverabilityDashboard />} />
              <Route path="scoring/models" element={<ScoringModelBuilder />} />
              <Route path="compare" element={<CampaignComparison />} />
            </Routes>
          </React.Suspense>
        </main>
      </div>
    </QueryClientProvider>
  );
}
