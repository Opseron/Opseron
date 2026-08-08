import React from "react";
import { Routes, Route, Navigate, useParams } from "react-router-dom";
import { useRegisterModuleNav } from "@shared/hooks/useRegisterModuleNav";
import type { ModuleNavBridgeItem } from "@shared/lib/moduleNavBridge";
import { registerLeadsRelationships } from "./relationships";

const LEADS_SUBNAV: ModuleNavBridgeItem[] = [
  { label: "Dashboard", route: "/leads" },
  { label: "Leads", route: "/leads/list" },
  { label: "Pipeline", route: "/leads/pipeline" },
  { label: "Opportunities", route: "/leads/opportunities" },
  { label: "Forecast", route: "/leads/forecast" },
  { label: "Forecast Manager", route: "/leads/forecast-manager" },
  { label: "Win / Loss", route: "/leads/win-loss" },
  { label: "Scoring", route: "/leads/scoring" },
  { label: "Import", route: "/leads/import" },
  { label: "Duplicates", route: "/leads/duplicates" },
  { label: "Assignment", route: "/leads/assignment-rules" },
];

const LeadsList            = React.lazy(() => import("./pages/LeadsList"));
const LeadDetail           = React.lazy(() => import("./pages/LeadDetail"));
const CreateLead           = React.lazy(() => import("./pages/CreateLead"));
const CreateOpportunity    = React.lazy(() => import("./pages/CreateOpportunity"));
const OpportunitiesList    = React.lazy(() => import("./pages/OpportunitiesList"));
const LeadsPipeline        = React.lazy(() => import("./pages/LeadsPipeline"));
const LeadsForecast        = React.lazy(() => import("./pages/LeadsForecast"));
const LeadDuplicates       = React.lazy(() => import("./pages/LeadDuplicates"));
const LeadImport           = React.lazy(() => import("./pages/LeadImport"));
const LeadAssignmentRules  = React.lazy(() => import("./pages/LeadAssignmentRules"));
const OpportunityWinLoss   = React.lazy(() => import("./pages/OpportunityWinLoss"));
const ForecastManager      = React.lazy(() => import("./pages/ForecastManager"));
const OpportunityDetail    = React.lazy(() => import("./pages/OpportunityDetail"));
const LeadScoring          = React.lazy(() => import("./pages/LeadScoring"));

// Lead tab pages
const LeadOverview    = React.lazy(() => import("./pages/lead-tabs/LeadOverview"));
const LeadActivities  = React.lazy(() => import("./pages/lead-tabs/LeadActivities"));
const LeadQuotes      = React.lazy(() => import("./pages/lead-tabs/LeadQuotes"));
const LeadContacts    = React.lazy(() => import("./pages/lead-tabs/LeadContacts"));
const LeadFiles       = React.lazy(() => import("./pages/lead-tabs/LeadFiles"));
const LeadAiTab       = React.lazy(() => import("./pages/lead-tabs/LeadAiTab"));
const LeadTimelineTab = React.lazy(() => import("./pages/lead-tabs/LeadTimelineTab"));
const LeadRelationships = React.lazy(() => import("./pages/lead-tabs/LeadRelationships"));

function LegacyLeadRedirect() {
  const { id } = useParams<{ id: string }>();
  return <Navigate to={`/leads/list/${id ?? ""}`} replace />;
}

// Opportunity tab pages
const OpportunityOverview    = React.lazy(() => import("./pages/opportunity-tabs/OpportunityOverview"));
const OpportunityActivities  = React.lazy(() => import("./pages/opportunity-tabs/OpportunityActivities"));
const OpportunityQuotes      = React.lazy(() => import("./pages/opportunity-tabs/OpportunityQuotes"));
const OpportunityProjects    = React.lazy(() => import("./pages/opportunity-tabs/OpportunityProjects"));
const OpportunityContacts    = React.lazy(() => import("./pages/opportunity-tabs/OpportunityContacts"));
const OpportunityTeam        = React.lazy(() => import("./pages/opportunity-tabs/OpportunityTeam"));
const OpportunityFiles       = React.lazy(() => import("./pages/opportunity-tabs/OpportunityFiles"));

const Suspense = ({ children }: { children: React.ReactNode }) => (
  <React.Suspense fallback={<div className="op-spinner op-spinner--md" style={{ margin: "4rem auto" }} />}>
    {children}
  </React.Suspense>
);

export default function App() {
  React.useEffect(() => { registerLeadsRelationships(); }, []);
  useRegisterModuleNav("leads", LEADS_SUBNAV, "tabs");
  return (
    <div className="module-layout">
      <main className="module-content">
        <Suspense>
          <Routes>
            {/* Dashboard handled at shell level — redirect to list */}
            <Route index element={<Navigate to="/leads/list" replace />} />

            {/* Leads list + detail with nested tabs */}
            <Route path="list" element={<LeadsList />} />
            <Route path="list/:id" element={<LeadDetail />}>
              <Route index element={<Navigate to="overview" replace />} />
              <Route path="overview"   element={<LeadOverview />} />
              <Route path="activities" element={<LeadActivities />} />
              <Route path="quotes"     element={<LeadQuotes />} />
              <Route path="contacts"   element={<LeadContacts />} />
              <Route path="files"      element={<LeadFiles />} />
              <Route path="ai"         element={<LeadAiTab />} />
              <Route path="timeline"   element={<LeadTimelineTab />} />
              <Route path="relationships" element={<LeadRelationships />} />
            </Route>

            {/* Create lead */}
            <Route path="new" element={<CreateLead />} />

            {/* Opportunities list + detail with nested tabs */}
            <Route path="opportunities" element={<OpportunitiesList />} />
            <Route path="opportunities/new" element={<CreateOpportunity />} />
            <Route path="opportunities/:id" element={<OpportunityDetail />}>
              <Route index element={<Navigate to="overview" replace />} />
              <Route path="overview"    element={<OpportunityOverview />} />
              <Route path="activities"  element={<OpportunityActivities />} />
              <Route path="quotes"      element={<OpportunityQuotes />} />
              <Route path="projects"    element={<OpportunityProjects />} />
              <Route path="contacts"    element={<OpportunityContacts />} />
              <Route path="team"        element={<OpportunityTeam />} />
              <Route path="files"       element={<OpportunityFiles />} />
            </Route>

            {/* Other top-level pages */}
            <Route path="pipeline"          element={<LeadsPipeline />} />
            <Route path="forecast"          element={<LeadsForecast />} />
            <Route path="forecast-manager"  element={<ForecastManager />} />
            <Route path="win-loss"          element={<OpportunityWinLoss />} />
            <Route path="scoring"           element={<LeadScoring />} />
            <Route path="duplicates"        element={<LeadDuplicates />} />
            <Route path="import"            element={<LeadImport />} />
            <Route path="assignment-rules"  element={<LeadAssignmentRules />} />

            {/* Backward compat: /:id → /list/:id (catch-all, must be last) */}
            <Route path=":id" element={<LegacyLeadRedirect />} />
          </Routes>
        </Suspense>
      </main>
    </div>
  );
}
