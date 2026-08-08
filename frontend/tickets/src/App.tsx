import React from "react";
import { Routes, Route, Navigate } from "react-router-dom";
import { KeyboardShortcutsPanel, useKeyboardShortcutsPanel } from "@shared/components/KeyboardShortcutsPanel";
import { useRegisterModuleNav } from "@shared/hooks/useRegisterModuleNav";
import type { ModuleNavBridgeItem } from "@shared/lib/moduleNavBridge";
import { registerTicketsRelationships } from "./relationships";

const TICKETS_SUBNAV: ModuleNavBridgeItem[] = [
  { label: "Dashboard", route: "/tickets/dashboard" },
  { label: "Tickets", route: "/tickets/list" },
  { label: "SLA", route: "/tickets/sla" },
  { label: "SLA Config", route: "/tickets/sla-configuration" },
  { label: "Escalation", route: "/tickets/escalation" },
  { label: "Workload", route: "/tickets/agent-workload" },
  { label: "Templates", route: "/tickets/templates" },
  { label: "Canned Responses", route: "/tickets/canned-responses" },
  { label: "Analytics", route: "/tickets/analytics" },
  { label: "Portal Config", route: "/tickets/portal-config" },
  { label: "Knowledge", route: "/knowledge" },
];

const TicketsDashboard   = React.lazy(() => import("./pages/Dashboard"));
const TicketsList        = React.lazy(() => import("./pages/TicketsList"));
const TicketDetail       = React.lazy(() => import("./pages/TicketDetail"));
const CreateTicket       = React.lazy(() => import("./pages/CreateTicket"));
const SlaPage            = React.lazy(() => import("./pages/SlaPage"));
const SlaConfiguration   = React.lazy(() => import("./pages/SlaConfiguration"));
const EscalationRules    = React.lazy(() => import("./pages/EscalationRules"));
const TicketTemplates    = React.lazy(() => import("./pages/TicketTemplates"));
const CustomerPortal     = React.lazy(() => import("./pages/CustomerPortal"));
const PortalConfig       = React.lazy(() => import("./pages/PortalConfig"));
const AgentWorkload      = React.lazy(() => import("./pages/AgentWorkload"));
const Analytics          = React.lazy(() => import("./pages/Analytics"));
const CannedResponses    = React.lazy(() => import("./pages/CannedResponses"));

// Tab pages
const TicketOverviewTab          = React.lazy(() => import("./pages/tabs/TicketOverviewTab"));
const TicketCommentsTab          = React.lazy(() => import("./pages/tabs/TicketCommentsTab"));
const TicketRelatedTab           = React.lazy(() => import("./pages/tabs/TicketRelatedTab"));
const TicketSuggestedArticlesTab = React.lazy(() => import("./pages/tabs/TicketSuggestedArticlesTab"));
const TicketSLATab               = React.lazy(() => import("./pages/tabs/TicketSLATab"));
const TicketFilesTab             = React.lazy(() => import("./pages/tabs/TicketFilesTab"));
const TicketActivityTab          = React.lazy(() => import("./pages/tabs/TicketActivityTab"));

const TICKETS_SHORTCUTS = [
  { keys: ["N"], description: "New Ticket" },
  { keys: ["Ctrl", "K"], description: "Open Command Palette" },
  { keys: ["?"], description: "Show Keyboard Shortcuts" },
  { keys: ["G", "L"], description: "Go to Ticket List" },
  { keys: ["G", "S"], description: "Go to SLA Configuration" },
  { keys: ["G", "E"], description: "Go to Escalation Rules" },
  { keys: ["G", "W"], description: "Go to Agent Workload" },
  { keys: ["G", "P"], description: "Go to Portal Config" },
  { keys: ["G", "A"], description: "Go to Analytics" },
  { keys: ["G", "C"], description: "Go to Canned Responses" },
  { keys: ["Esc"], description: "Close modal / panel" },
  { keys: ["/"], description: "Focus search" },
];

export default function App() {
  React.useEffect(() => { registerTicketsRelationships(); }, []);
  const { open: shortcutsOpen, setOpen: setShortcutsOpen } = useKeyboardShortcutsPanel();
  useRegisterModuleNav("tickets", TICKETS_SUBNAV);
  return (
    <div className="module-layout">
      <main className="module-content">
        <React.Suspense fallback={<div className="op-spinner op-spinner--md" style={{ margin: "4rem auto" }} />}>
          <Routes>
            <Route index                        element={<Navigate replace to="/tickets/list" />} />
            <Route path="/dashboard"            element={<TicketsDashboard />} />
            <Route path="/list"                 element={<TicketsList />} />
            <Route path="/sla"                  element={<SlaPage />} />
            <Route path="/sla-configuration"    element={<SlaConfiguration />} />
            <Route path="/new"                  element={<CreateTicket />} />
            <Route path="/escalation"           element={<EscalationRules />} />
            <Route path="/escalation-rules"     element={<EscalationRules />} />
            <Route path="/templates"            element={<TicketTemplates />} />
            <Route path="/canned-responses"     element={<CannedResponses />} />
            <Route path="/portal-config"        element={<PortalConfig />} />
            <Route path="/agent-workload"       element={<AgentWorkload />} />
            <Route path="/analytics"            element={<Analytics />} />
            <Route path="/customer-portal/:tenantSlug" element={<CustomerPortal />} />

            {/* Ticket detail with nested tab routes */}
            <Route path="/list/:id" element={<TicketDetail />}>
              <Route index element={<Navigate replace to="overview" />} />
              <Route path="overview"           element={<TicketOverviewTab />} />
              <Route path="comments"           element={<TicketCommentsTab />} />
              <Route path="related"            element={<TicketRelatedTab />} />
              <Route path="suggested-articles" element={<TicketSuggestedArticlesTab />} />
              <Route path="sla"                element={<TicketSLATab />} />
              <Route path="files"              element={<TicketFilesTab />} />
              <Route path="activity"           element={<TicketActivityTab />} />
            </Route>

            {/* Backward compat: old /:id → /list/:id */}
            <Route path="/:id" element={<Navigate replace to="/tickets/list/:id" />} />
          </Routes>
        </React.Suspense>
      </main>
      <KeyboardShortcutsPanel
        open={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
        moduleName="Tickets"
        shortcuts={TICKETS_SHORTCUTS}
      />
    </div>
  );
}
