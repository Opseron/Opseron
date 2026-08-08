import React from "react";
import { Routes, Route, Navigate } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { KeyboardShortcutsPanel, useKeyboardShortcutsPanel } from "@shared/components/KeyboardShortcutsPanel";
import { useRegisterModuleNav } from "@shared/hooks/useRegisterModuleNav";
import { useRegisterCommands } from "@shared/hooks/useRegisterCommands";
import type { ModuleNavBridgeItem } from "@shared/lib/moduleNavBridge";
import type { CommandDefinition } from "@shared/lib/commandBridge";
import { ProductTour, useProductTour, resetTour } from "@shared/components/ProductTour";
import { CRM_TOUR_ID, CRM_TOUR_STEPS } from "./tour/crmTour";
import { registerCrmRelationships } from "./relationships";
import { registerCrmWidgets } from "./registerWidgets";
import { commands as crmCommands } from "./commands";

const CrmDashboard      = React.lazy(() => import("./pages/Dashboard"));
const AccountsList      = React.lazy(() => import("./pages/AccountsList"));
const AccountDetail     = React.lazy(() => import("./pages/AccountDetail"));
const AccountOverview   = React.lazy(() => import("./pages/AccountDetail").then(m => ({ default: m.AccountOverviewTab })));
const AccountRelationships = React.lazy(() => import("./pages/AccountDetail").then(m => ({ default: m.AccountRelationshipsTab })));
const AccountContacts   = React.lazy(() => import("./pages/AccountDetail").then(m => ({ default: m.AccountContactsTab })));
const AccountOpps       = React.lazy(() => import("./pages/AccountDetail").then(m => ({ default: m.AccountOpportunitiesTab })));
const AccountOrders     = React.lazy(() => import("./pages/AccountDetail").then(m => ({ default: m.AccountOrdersTab })));
const AccountTickets    = React.lazy(() => import("./pages/AccountDetail").then(m => ({ default: m.AccountTicketsTab })));
const AccountInvoices   = React.lazy(() => import("./pages/AccountDetail").then(m => ({ default: m.AccountInvoicesTab })));
const AccountProjects   = React.lazy(() => import("./pages/AccountDetail").then(m => ({ default: m.AccountProjectsTab })));
const AccountService    = React.lazy(() => import("./pages/AccountDetail").then(m => ({ default: m.AccountServiceTab })));
const AccountEmails     = React.lazy(() => import("./pages/AccountDetail").then(m => ({ default: m.AccountEmailsTab })));
const AccountActivity   = React.lazy(() => import("./pages/AccountDetail").then(m => ({ default: m.AccountActivityTab })));
const AccountFiles      = React.lazy(() => import("./pages/AccountDetail").then(m => ({ default: m.AccountFilesTab })));
const AccountLoggedActivities = React.lazy(() => import("./pages/AccountDetail").then(m => ({ default: m.AccountActivitiesTab })));
const AccountHierarchy  = React.lazy(() => import("./pages/AccountDetail").then(m => ({ default: m.AccountHierarchyTab })));
const AccountTeam       = React.lazy(() => import("./pages/AccountDetail").then(m => ({ default: m.AccountTeamTab })));
const ContactsList      = React.lazy(() => import("./pages/ContactsList"));
const ContactDetail     = React.lazy(() => import("./pages/ContactDetail"));
const ContactOverview   = React.lazy(() => import("./pages/ContactDetail").then(m => ({ default: m.ContactOverviewTab })));
const ContactAccounts   = React.lazy(() => import("./pages/ContactDetail").then(m => ({ default: m.ContactAccountsTab })));
const ContactActivities = React.lazy(() => import("./pages/ContactDetail").then(m => ({ default: m.ContactActivitiesTab })));
const ContactFiles      = React.lazy(() => import("./pages/ContactDetail").then(m => ({ default: m.ContactFilesTab })));
const CsvImport         = React.lazy(() => import("./pages/CsvImport"));
const Segmentation      = React.lazy(() => import("./pages/Segmentation"));
const ActivityCalendar  = React.lazy(() => import("./pages/ActivityCalendar"));
const Duplicates        = React.lazy(() => import("./pages/Duplicates"));
const Territories       = React.lazy(() => import("./pages/Territories"));
const Playbooks         = React.lazy(() => import("./pages/Playbooks"));
const NpsDashboard      = React.lazy(() => import("./pages/NpsDashboard"));
const AiRecommendations = React.lazy(() => import("./pages/AiRecommendations"));
const Pipeline          = React.lazy(() => import("./pages/Pipeline"));
const DealDetail        = React.lazy(() => import("./pages/DealDetail"));
const DealOverview      = React.lazy(() => import("./pages/DealDetail").then(m => ({ default: m.DealOverviewTab })));
const DealAi            = React.lazy(() => import("./pages/DealDetail").then(m => ({ default: m.DealAiTab })));
const DealTimeline      = React.lazy(() => import("./pages/DealDetail").then(m => ({ default: m.DealTimelineTab })));
const LeadList          = React.lazy(() => import("./pages/LeadList"));
const Reports          = React.lazy(() => import("./pages/Reports"));
const SavedViews       = React.lazy(() => import("./pages/SavedViews"));
const Favorites        = React.lazy(() => import("./pages/Favorites"));
const EmailSignatures  = React.lazy(() => import("./pages/EmailSignaturesManager"));

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000, retry: 1 } } });

const CRM_COMMANDS: CommandDefinition[] = crmCommands.map((cmd) => ({ ...cmd, category: "navigation" }));


const CRM_SHORTCUTS = [
  { keys: ["N"], description: "New Account" },
  { keys: ["Ctrl", "K"], description: "Open Command Palette" },
  { keys: ["?"], description: "Show Keyboard Shortcuts" },
  { keys: ["G", "A"], description: "Go to Accounts" },
  { keys: ["G", "C"], description: "Go to Contacts" },
  { keys: ["G", "P"], description: "Go to Pipeline" },
  { keys: ["G", "T"], description: "Go to Territories" },
  { keys: ["G", "I"], description: "Go to AI Intelligence" },
  { keys: ["Esc"], description: "Close modal / panel" },
  { keys: ["/"], description: "Focus search" },
];

function ErrorBoundary({ children }: { children: React.ReactNode }) {
  const [hasError, setHasError] = React.useState(false);
  const [error, setError] = React.useState<Error | null>(null);

  React.useEffect(() => {
    const handler = (event: ErrorEvent) => {
      setHasError(true);
      setError(event.error);
    };
    window.addEventListener("error", handler);
    return () => window.removeEventListener("error", handler);
  }, []);

  if (hasError) {
    return (
      <div style={{ padding: "4rem 2rem", textAlign: "center" }}>
        <h1 style={{ color: "var(--op-danger)", marginBottom: "1rem" }}>Something went wrong</h1>
        <p style={{ color: "var(--op-muted)", marginBottom: "2rem" }}>
          {error?.message || "An unexpected error occurred"}
        </p>
        <button
          className="op-btn op-btn--primary"
          onClick={() => {
            setHasError(false);
            setError(null);
            window.location.reload();
          }}
        >
          Reload CRM
        </button>
      </div>
    );
  }

  return <>{children}</>;
}

export default function App() {
  const { t } = useTranslation();
  const { open: shortcutsOpen, setOpen: setShortcutsOpen } = useKeyboardShortcutsPanel();
  const tour = useProductTour(CRM_TOUR_ID, CRM_TOUR_STEPS, { autoStart: true });
  React.useEffect(() => {
    registerCrmRelationships();
    registerCrmWidgets();
    const handler = () => { resetTour(CRM_TOUR_ID); tour.start(); };
    window.addEventListener("crm:start-tour", handler);
    return () => window.removeEventListener("crm:start-tour", handler);
  }, [tour]);
  const CRM_SUBNAV: ModuleNavBridgeItem[] = React.useMemo(() => [
    { label: t("crm.nav.dashboard", "Dashboard"), route: "/crm" },
    { label: t("crm.nav.accounts", "Accounts"), route: "/crm/accounts" },
    { label: t("crm.nav.contacts", "Contacts"), route: "/crm/contacts" },
    { label: t("crm.nav.pipeline", "Pipeline"), route: "/crm/pipeline" },
    { label: t("crm.nav.leads", "Leads"), route: "/crm/leads" },
    { label: t("crm.nav.activities", "Activities"), route: "/crm/activities" },
    { label: t("crm.nav.calendar", "Activity Calendar"), route: "/crm/calendar" },
    { label: t("crm.nav.ai", "AI Intelligence"), route: "/crm/ai-intelligence" },
    { label: t("crm.nav.import", "Import"), route: "/crm/import" },
    { label: t("crm.nav.duplicates", "Duplicates"), route: "/crm/duplicates" },
    { label: t("crm.nav.segmentation", "Segmentation"), route: "/crm/segmentation" },
    { label: t("crm.nav.territories", "Territories"), route: "/crm/territories" },
    { label: t("crm.nav.playbooks", "Playbooks"), route: "/crm/playbooks" },
    { label: t("crm.nav.nps", "NPS"), route: "/crm/nps" },
    { label: t("crm.nav.savedViews", "Saved Views"), route: "/crm/saved-views" },
    { label: t("crm.nav.reports", "Reports"), route: "/crm/reports" },
    { label: t("crm.nav.favorites", "Favorites"), route: "/crm/favorites" },
    { label: t("crm.nav.emailSignatures", "Email Signatures"), route: "/crm/email-signatures" },
  ], [t]);
  useRegisterModuleNav("crm", CRM_SUBNAV, "tabs");
  useRegisterCommands("crm", CRM_COMMANDS);
  return (
    <QueryClientProvider client={queryClient}>
      <div className="module-layout">
        <main className="module-content">
          <ErrorBoundary>
            <React.Suspense fallback={<div className="op-spinner op-spinner--md" style={{ margin: "4rem auto" }} />}>
              <Routes>
              <Route index element={<CrmDashboard />} />
              <Route path="accounts/new" element={<AccountsList />} />
              <Route path="accounts" element={<AccountsList />} />
              <Route path="accounts/:id" element={<AccountDetail />}>
                <Route index element={<AccountOverview />} />
                <Route path="overview"       element={<AccountOverview />} />
                <Route path="relationships"  element={<AccountRelationships />} />
                <Route path="contacts"       element={<AccountContacts />} />
                <Route path="opportunities"  element={<AccountOpps />} />
                <Route path="orders"         element={<AccountOrders />} />
                <Route path="tickets"        element={<AccountTickets />} />
                <Route path="invoices"       element={<AccountInvoices />} />
                <Route path="projects"       element={<AccountProjects />} />
                <Route path="service"        element={<AccountService />} />
                <Route path="email"          element={<AccountEmails />} />
                <Route path="logged-activities" element={<AccountLoggedActivities />} />
                <Route path="hierarchy"      element={<AccountHierarchy />} />
                <Route path="team"           element={<AccountTeam />} />
                <Route path="activity"       element={<AccountActivity />} />
                <Route path="files"          element={<AccountFiles />} />
              </Route>
              <Route path="contacts/new" element={<ContactsList />} />
              <Route path="contacts" element={<ContactsList />} />
              <Route path="contacts/:id" element={<ContactDetail />}>
                <Route index element={<ContactOverview />} />
                <Route path="overview"    element={<ContactOverview />} />
                <Route path="accounts"    element={<ContactAccounts />} />
                <Route path="activities"  element={<ContactActivities />} />
                <Route path="files"       element={<ContactFiles />} />
              </Route>
              <Route path="segmentation"    element={<Segmentation />} />
              <Route path="calendar"        element={<ActivityCalendar />} />
              <Route path="activities"      element={<ActivityCalendar />} />
              <Route path="duplicates"      element={<Duplicates />} />
              <Route path="territories"     element={<Territories />} />
              <Route path="playbooks"       element={<Playbooks />} />
              <Route path="nps"             element={<NpsDashboard />} />
              <Route path="ai-intelligence" element={<AiRecommendations />} />
              <Route path="import"          element={<CsvImport />} />
              <Route path="pipeline"        element={<Pipeline />} />
              <Route path="leads"           element={<LeadList />} />
              <Route path="reports"           element={<Reports />} />
              <Route path="saved-views"      element={<SavedViews />} />
              <Route path="favorites"         element={<Favorites />} />
              <Route path="email-signatures"  element={<EmailSignatures />} />
              <Route path="opportunities/:id" element={<DealDetail />}>
                <Route index element={<DealOverview />} />
                <Route path="overview"  element={<DealOverview />} />
                <Route path="ai"        element={<DealAi />} />
                <Route path="timeline"  element={<DealTimeline />} />
              </Route>
              <Route path="*" element={<Navigate to="/crm" replace />} />
            </Routes>
          </React.Suspense>
          </ErrorBoundary>
        </main>
        <KeyboardShortcutsPanel
          open={shortcutsOpen}
          onClose={() => setShortcutsOpen(false)}
          moduleName="CRM"
          shortcuts={CRM_SHORTCUTS}
        />
        <ProductTour controller={tour} />
      </div>
    </QueryClientProvider>
  );
}

