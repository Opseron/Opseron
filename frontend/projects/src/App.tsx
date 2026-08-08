import React, { useEffect } from "react";
import { Routes, Route, Navigate, useParams } from "react-router-dom";
import { KeyboardShortcutsPanel, useKeyboardShortcutsPanel } from "@shared/components/KeyboardShortcutsPanel";
import { useRegisterModuleNav } from "@shared/hooks/useRegisterModuleNav";
import type { ModuleNavBridgeItem } from "@shared/lib/moduleNavBridge";

const PROJECTS_SUBNAV: ModuleNavBridgeItem[] = [
  { label: "Dashboard", route: "/projects" },
  { label: "All projects", route: "/projects/list" },
  { label: "Kanban", route: "/projects/board" },
  { label: "Gantt", route: "/projects/gantt-view" },
  { label: "Resources", route: "/projects/resources" },
  { label: "Budget", route: "/projects/budget" },
  { label: "Milestones", route: "/projects/milestones-overview" },
  { label: "Time log", route: "/projects/time/log" },
  { label: "Reports", route: "/reports" },
];

// ── Top-level pages ──────────────────────────────────────────────────────────
const ProjectsList          = React.lazy(() => import("./pages/ProjectsList"));
const ProjectDetail         = React.lazy(() => import("./pages/ProjectDetail"));
const CreateProject         = React.lazy(() => import("./pages/CreateProject"));
const KanbanBoard           = React.lazy(() => import("./pages/KanbanBoard"));
const TasksOverview         = React.lazy(() => import("./pages/TasksOverview"));
const MilestonesBoard       = React.lazy(() => import("./pages/MilestonesBoard"));
const ProfitabilityOverview = React.lazy(() => import("./pages/ProfitabilityOverview"));
const TimeLogEntry          = React.lazy(() => import("./pages/TimeLogEntry"));
const ResourceBoard         = React.lazy(() => import("./pages/ResourceBoard"));
const BudgetOverview        = React.lazy(() => import("./pages/BudgetOverview"));
const ProjectGantt          = React.lazy(() => import("./pages/ProjectGantt"));
const ResourcePlanning      = React.lazy(() => import("./pages/ResourcePlanning"));

// ── Detail tab pages ─────────────────────────────────────────────────────────
const ProjectOverviewTab    = React.lazy(() => import("./pages/tabs/ProjectOverviewTab"));
const ProjectTasksTab       = React.lazy(() => import("./pages/tabs/ProjectTasksTab"));
const ProjectGanttTab       = React.lazy(() => import("./pages/tabs/ProjectGanttTab"));
const ProjectBudgetTab      = React.lazy(() => import("./pages/tabs/ProjectBudgetTab"));
const ProjectResourcesTab   = React.lazy(() => import("./pages/tabs/ProjectResourcesTab"));
const ProjectMilestonesTab  = React.lazy(() => import("./pages/tabs/ProjectMilestonesTab"));
const ProjectTimeTab        = React.lazy(() => import("./pages/tabs/ProjectTimeTab"));
const ProjectFilesTab       = React.lazy(() => import("./pages/tabs/ProjectFilesTab"));
const ProjectActivityTab    = React.lazy(() => import("./pages/tabs/ProjectActivityTab"));

// ── Helpers ──────────────────────────────────────────────────────────────────

/** Redirects legacy /:id or /:id/sub routes to the new /list/:id/:tab structure */
function LegacyRedirect({ tab }: { tab: string }) {
  const { id } = useParams<{ id: string }>();
  return <Navigate to={`/projects/list/${id ?? ""}/${tab}`} replace />;
}

// ── Keyboard shortcuts ────────────────────────────────────────────────────────

const PROJECTS_SHORTCUTS = [
  { keys: ["N"], description: "New Project" },
  { keys: ["Ctrl", "K"], description: "Open Command Palette" },
  { keys: ["?"], description: "Show Keyboard Shortcuts" },
  { keys: ["G", "L"], description: "Go to Projects List" },
  { keys: ["G", "G"], description: "Go to Gantt View" },
  { keys: ["G", "R"], description: "Go to Resource Board" },
  { keys: ["G", "B"], description: "Go to Budget Overview" },
  { keys: ["G", "T"], description: "Go to Time Log" },
  { keys: ["Esc"], description: "Close modal / panel" },
  { keys: ["/"], description: "Focus search" },
];

// ── App ───────────────────────────────────────────────────────────────────────

export default function App() {
  const { open: shortcutsOpen, setOpen: setShortcutsOpen } = useKeyboardShortcutsPanel();
  useRegisterModuleNav("projects", PROJECTS_SUBNAV, "tabs");

  // Register left-sidebar quick actions for the projects module
  useEffect(() => {
    window.dispatchEvent(
      new CustomEvent("op:quick-actions:register", {
        detail: {
          moduleId: "projects",
          actions: [
            { label: "Dashboard", icon: "dashboard", route: "/projects", moduleId: "projects" },
            { label: "All Projects", icon: "list", route: "/projects/list", moduleId: "projects" },
            { label: "Kanban", icon: "board", route: "/projects/board", moduleId: "projects" },
            { label: "Gantt", icon: "gantt", route: "/projects/gantt-view", moduleId: "projects" },
            { label: "Resources", icon: "resources", route: "/projects/resources", moduleId: "projects" },
            { label: "Budget", icon: "budgets", route: "/projects/budget", moduleId: "projects" },
            { label: "Milestones", icon: "milestones", route: "/projects/milestones-overview", moduleId: "projects" },
            { label: "Time Log", icon: "timelog", route: "/projects/time/log", moduleId: "projects" },
          ],
        },
      }),
    );
  }, []);

  return (
    <div className="module-layout">
      <main className="module-content">
        <React.Suspense fallback={<div className="op-spinner op-spinner--md" style={{ margin: "4rem auto" }} />}>
          <Routes>
            {/* ── Dashboard ── */}
            <Route path="/"                        element={<Navigate to="/projects/list" replace />} />

            {/* ── List ── */}
            <Route path="/list"                    element={<ProjectsList />} />

            {/* ── Detail shell with nested tab routes ── */}
            <Route path="/list/:id"                element={<ProjectDetail />}>
              <Route index                         element={<Navigate to="overview" replace />} />
              <Route path="overview"               element={<ProjectOverviewTab />} />
              <Route path="tasks"                  element={<ProjectTasksTab />} />
              <Route path="gantt"                  element={<ProjectGanttTab />} />
              <Route path="budget"                 element={<ProjectBudgetTab />} />
              <Route path="resources"              element={<ProjectResourcesTab />} />
              <Route path="milestones"             element={<ProjectMilestonesTab />} />
              <Route path="time"                   element={<ProjectTimeTab />} />
              <Route path="files"                  element={<ProjectFilesTab />} />
              <Route path="activity"               element={<ProjectActivityTab />} />
            </Route>

            {/* ── Create ── */}
            <Route path="/new"                     element={<CreateProject />} />

            {/* ── Cross-project views ── */}
            <Route path="/board"                   element={<KanbanBoard />} />
            <Route path="/tasks"                   element={<TasksOverview />} />
            <Route path="/milestones-overview"     element={<MilestonesBoard />} />
            <Route path="/gantt-view"              element={<ProjectGantt />} />
            <Route path="/resource-board"          element={<ResourceBoard />} />
            <Route path="/budget"                  element={<BudgetOverview />} />
            <Route path="/profitability"           element={<ProfitabilityOverview />} />
            <Route path="/time/log"                element={<TimeLogEntry />} />
            <Route path="/resources"               element={<ResourcePlanning />} />

            {/* ── Legacy deep routes → redirect to new nested structure ── */}
            <Route path="/:id/gantt"               element={<LegacyRedirect tab="gantt" />} />
            <Route path="/:id/resource-board"      element={<LegacyRedirect tab="resources" />} />
            <Route path="/:id/budget"              element={<LegacyRedirect tab="budget" />} />
            <Route path="/:id/milestones"          element={<LegacyRedirect tab="milestones" />} />

            {/* ── Legacy bare :id route → redirect to /list/:id/overview ── */}
            <Route path="/:id"                     element={<LegacyRedirect tab="overview" />} />
          </Routes>
        </React.Suspense>
      </main>
      <KeyboardShortcutsPanel
        open={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
        moduleName="Projects"
        shortcuts={PROJECTS_SHORTCUTS}
      />
    </div>
  );
}
