import React from "react";
import { Routes, Route, Navigate, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { AuthGuard } from "@shared/components/AuthGuard";
import { RequireModule } from "@shared/components/RequireModule";
import ModuleDisabled from "./pages/ModuleDisabled";
import { useAuth } from "@shared/contexts/AuthContext";
import { useSelectedModules } from "@shared/hooks/useSelectedModules";
import { canAccess } from "@shared/lib/accessControl";
import { useModulePermissions } from "./hooks/useModulePermissions";
import { getHomeSubdomain } from "@shared/contexts/AuthContext";
import { redirectToSubdomain } from "@shared/lib/domain";
import { TopBar } from "./components/layout/TopBar";
import { MobileBottomNav } from "./components/layout/MobileBottomNav";
import { OfflineBanner } from "./components/OfflineBanner";
import { SandboxBanner } from "./components/SandboxBanner";
import { NavRegistryProvider } from "./contexts/NavRegistryContext";
import { ModuleNavProvider } from "./contexts/ModuleNavContext";
import { ModuleNavSlot } from "./components/layout/ModuleNavSlot";
import { BranchProvider } from "./contexts/BranchContext";
import { UIComplexityProvider } from "./contexts/UIComplexityContext";
import { WorkspaceProvider } from "./contexts/WorkspaceContext";
import { SearchProvider } from "./contexts/SearchProvider";
import { ObjectTypeRegistryProvider } from "./contexts/ObjectTypeRegistryContext";
import { AIInteractionProvider } from "@shared/contexts/AIInteractionContext";
import { RelationshipRegistryProvider } from "@shared/contexts/RelationshipRegistryContext";
import { WorkspacePersistenceProvider } from "@shared/contexts/WorkspacePersistenceContext";
import { WorkspaceLifecycleProvider } from "./contexts/WorkspaceLifecycleContext";
import { TabRegistryProvider } from "@shared/contexts/TabRegistryContext";
import { SearchRegistryProvider } from "@shared/contexts/SearchRegistryContext";
import { PermissionDebugOverlay } from "@shared/components/debug/PermissionDebugOverlay";
import { QuickActionsProvider } from "@shared/contexts/QuickActionsContext";
import { CommandPalette, useCommandPalette } from "./components/CommandPalette";
import { CommandRegistryProvider } from "./contexts/CommandRegistryContext";
import { useSubdomain } from "./contexts/SubdomainContext";
import { LeftSidebarContainer } from "./components/layout/LeftSidebar";
import { getRegisteredModules } from "./modules/moduleRegistry";
import { useShellServices } from "./services/useShellServices";
import { useUsageTracking } from "./services/useUsageTracking";
import { useLockScreen } from "./hooks/useLockScreen";
import { LockScreen } from "./components/LockScreen";

const Dashboard          = React.lazy(() => import("./pages/Dashboard"));
const NotFound           = React.lazy(() => import("./pages/NotFound"));
const Login              = React.lazy(() => import("@auth-fe/pages/Login"));
const Register           = React.lazy(() => import("@auth-fe/pages/Register"));
const ForgotPassword     = React.lazy(() => import("@auth-fe/pages/ForgotPassword"));
const ResetPassword      = React.lazy(() => import("@auth-fe/pages/ResetPassword"));
const CreateTenant       = React.lazy(() => import("@auth-fe/pages/CreateTenant"));
const AcceptInvitePage   = React.lazy(() => import("@auth-fe/pages/AcceptInvite"));
const LeadsApp           = React.lazy(() => import("@leads/App"));
const PresalesApp        = React.lazy(() => import("@presales/App"));
const VendorsApp         = React.lazy(() => import("@vendors/App"));
const QuotationsApp      = React.lazy(() => import("@quotations/App"));
const ProjectsApp        = React.lazy(() => import("@projects/App"));
const TicketsApp         = React.lazy(() => import("@tickets/App"));
const CustomerPortal     = React.lazy(() => import("@tickets/pages/CustomerPortal"));
const KnowledgeApp       = React.lazy(() => import("@knowledge/App"));
const KnowledgePortal    = React.lazy(() => import("@knowledge/pages/KnowledgePortal"));
const NotificationsApp   = React.lazy(() => import("@notifications/App"));
const CollaborationApp   = React.lazy(() => import("@collaboration/App"));
const Settings           = React.lazy(() => import("./pages/settings/Settings"));
const SearchPage         = React.lazy(() => import("./pages/SearchPage"));
const RelationshipsExplorer = React.lazy(() => import("./pages/RelationshipsExplorer"));
const Reports            = React.lazy(() => import("@reports-fe/App"));
const Workflows          = React.lazy(() => import("./pages/Workflows"));
const WorkInbox          = React.lazy(() => import("./pages/WorkInbox"));
const WorkflowEditor     = React.lazy(() => import("./pages/WorkflowEditor"));
const WorkflowRunHistory    = React.lazy(() => import("./pages/WorkflowRunHistory"));
const WorkflowVersionHistory = React.lazy(() => import("./pages/WorkflowVersionHistory"));
const ApprovalsInbox     = React.lazy(() => import("./pages/ApprovalsInbox"));
const Forbidden          = React.lazy(() => import("./pages/Forbidden"));
const PrivacyPolicy      = React.lazy(() => import("./pages/PrivacyPolicy"));
const OnboardingWizard   = React.lazy(() => import("./pages/OnboardingWizard"));
const Finance            = React.lazy(() => import("@finance-fe/App"));
const HR                 = React.lazy(() => import("@hr-fe/App"));
const Procurement        = React.lazy(() => import("@procurement-fe/App"));
const CRM                = React.lazy(() => import("@crm-fe/App"));
const Marketing          = React.lazy(() => import("@marketing-fe/App"));
const Commerce           = React.lazy(() => import("@commerce-fe/App"));
const Catalog            = React.lazy(() => import("@catalog-fe/App"));
const Developer          = React.lazy(() => import("@developer-fe/App"));
const Compliance         = React.lazy(() => import("@compliance-fe/App"));
const Config             = React.lazy(() => import("@config-fe/App"));
const MRP                = React.lazy(() => import("@mrp-fe/App"));
const ServiceApp         = React.lazy(() => import("@service-fe/App"));

// ── Module Dashboard Pages (kept for modules with real KPI value) ────────────
const FinanceDashboard      = React.lazy(() => import("./pages/dashboards/FinanceDashboard"));
const HRDashboard           = React.lazy(() => import("./pages/dashboards/HRDashboard"));
const MarketingDashboard    = React.lazy(() => import("./pages/dashboards/MarketingDashboard"));
const ReportsDashboard      = React.lazy(() => import("./pages/dashboards/ReportsDashboard"));
const LeadsDashboard         = React.lazy(() => import("./pages/dashboards/LeadsDashboard"));

const moduleRouteElements: Record<string, { dashboard?: React.ReactNode; app?: React.ReactNode }> = {
  leads: { dashboard: <LeadsDashboard />, app: <LeadsApp /> },
  presales: { app: <PresalesApp /> },
  quotations: { app: <QuotationsApp /> },
  crm: { app: <CRM /> },
  marketing: { dashboard: <MarketingDashboard />, app: <Marketing /> },
  commerce: { app: <Commerce /> },
  vendors: { app: <VendorsApp /> },
  projects: { app: <ProjectsApp /> },
  tickets: { app: <TicketsApp /> },
  knowledge: { app: <KnowledgeApp /> },
  service: { app: <ServiceApp /> },
  finance: { dashboard: <FinanceDashboard />, app: <Finance /> },
  hr: { dashboard: <HRDashboard />, app: <HR /> },
  procurement: { app: <Procurement /> },
  catalog: { app: <Catalog /> },
  mrp: { app: <MRP /> },
  reports: { dashboard: <ReportsDashboard />, app: <Reports /> },
  config: { app: <Config /> },
  developer: { app: <Developer /> },
  compliance: { app: <Compliance /> },
  notifications: { app: <NotificationsApp /> },
  collaboration: { app: <CollaborationApp /> } };

// ── SubdomainGuard ────────────────────────────────────────────────────────────
// Defined at module level (not inside AppLayout) so React never remounts it.
// Redirects to the subdomain's first allowed route if the current path is not
// in the allowed list. Utility routes (settings, notifications, etc.) always pass.
const ALWAYS_ALLOWED_PREFIXES = [
  "/", "/403", "/403-module", "/settings", "/notifications",
  "/activity", "/workflows", "/approvals", "/work", "/relationships",
];

/** Maps legacy bookmark URLs `/opportunities` → `/leads/opportunities` while preserving detail segments. */
function OpportunitiesLegacyRedirect() {
  const { pathname, search, hash } = useLocation();
  const tail =
    pathname === "/opportunities" || pathname === "/opportunities/"
      ? ""
      : pathname.startsWith("/opportunities/")
        ? pathname.slice("/opportunities".length)
        : "";
  return <Navigate to={`/leads/opportunities${tail}${search}${hash}`} replace />;
}

function SubdomainGuard({ allowedRoutes, children }: { allowedRoutes: string[] | null; children: React.ReactNode }) {
  const loc = useLocation();
  if (!Array.isArray(allowedRoutes)) return <>{children}</>;

  const alwaysOk = ALWAYS_ALLOWED_PREFIXES.some(
    p => loc.pathname === p || loc.pathname.startsWith(p + "/")
  );
  if (alwaysOk) return <>{children}</>;

  const ok = allowedRoutes.some(
    ar => loc.pathname === ar || loc.pathname.startsWith(ar + "/")
  );
  if (!ok) return <Navigate to={allowedRoutes[0] ?? "/"} replace />;
  return <>{children}</>;
}

function AppLayout() {
  const { user, logout } = useAuth();
  const { open: cmdOpen, setOpen: setCmdOpen } = useCommandPalette();
  const { allowedRoutes, subdomain } = useSubdomain();
  const { data: selectedModules } = useSelectedModules();
  const allowedModules = useModulePermissions();
  const { notificationCount } = useShellServices(!!user);
  const lockScreen = useLockScreen();
  useUsageTracking();
  const { t } = useTranslation();
  const [inlinePlugin, setInlinePlugin] = React.useState<{ id: string; name: string; entryPoint: string } | null>(null);

  // Determine if we're on the main app (app.opseron.com) or a subdomain
  const isMainApp = !subdomain || subdomain === "app";

  const registeredModules = getRegisteredModules();

  const renderModuleRoutes = () =>
    (Array.isArray(registeredModules) ? registeredModules : [])
      .filter((moduleDef) => Array.isArray(moduleDef?.routes))
      .flatMap((moduleDef) =>
        (moduleDef.routes ?? []).map((routeDef) => {
        const routeKey = `${moduleDef.id}:${routeDef.path}:${routeDef.kind}`;
        const routePrefix = routeDef.path.replace(/\/\*$/, "");
        const alwaysAllowed = ALWAYS_ALLOWED_PREFIXES.some(p => routePrefix === p || routePrefix.startsWith(`${p}/`));
        if (routePrefix && allowedRoutes && !alwaysAllowed && !allowedRoutes.some(ar => routePrefix === ar || routePrefix.startsWith(`${ar}/`))) return null;
        if (routeDef.kind === "alias" && routeDef.redirectTo) {
          if (routeDef.path === "/opportunities/*") {
            return <Route key={routeKey} path={routeDef.path} element={<OpportunitiesLegacyRedirect />} />;
          }
          return <Route key={routeKey} path={routeDef.path} element={<Navigate to={routeDef.redirectTo} replace />} />;
        }
        const moduleElements = moduleRouteElements[routeDef.module];
        const element = routeDef.kind === "dashboard" ? moduleElements?.dashboard : moduleElements?.app;
        if (!element) return null;
        return (
          <Route
            key={routeKey}
            path={routeDef.path}
            element={<RequireModule modules={[routeDef.module]} allowedModules={allowedModules}>{element}</RequireModule>}
          />
        );
      }),
    );

  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();
      if ((event.ctrlKey || event.metaKey) && key === "l") {
        event.preventDefault();
        lockScreen.lock();
      }
      if ((event.ctrlKey || event.metaKey) && key === "\\") {
        event.preventDefault();
        const current = localStorage.getItem("shell:sidebar:visible") !== "false";
        localStorage.setItem("shell:sidebar:visible", String(!current));
        window.dispatchEvent(new CustomEvent("op:shell:sidebar-toggle", { detail: { visible: !current } }));
      }
      if ((event.ctrlKey || event.metaKey) && key === "k") {
        event.preventDefault();
        setCmdOpen(true);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [lockScreen, setCmdOpen]);

  const tenantId = String((user as { tenantId?: string } | null)?.tenantId ?? "");

  React.useEffect(() => {
    const onPluginLaunch = async (event: Event) => {
      const pluginId = (event as CustomEvent<{ pluginId?: string }>).detail?.pluginId;
      if (!pluginId) return;
      try {
        const { data } = await fetch(`/api/developer/plugins/${pluginId}`, {
          headers: {
            "Content-Type": "application/json",
            "x-tenant-id": tenantId },
          credentials: "include" }).then(async (r) => ({ data: r.ok ? await r.json() : null }));
        if (!data || data.pluginType !== "ui_extension" || !data.entryPoint) return;
        setInlinePlugin({ id: data.id, name: data.name, entryPoint: data.entryPoint });
      } catch {
        // Ignore launch failures; quick-action plugins are handled in LeftSidebar.
      }
    };
    window.addEventListener("op:plugin:launch", onPluginLaunch as EventListener);
    return () => window.removeEventListener("op:plugin:launch", onPluginLaunch as EventListener);
  }, [tenantId]);

  React.useLayoutEffect(() => {
    // Use the CSS variable for collapsed sidebar width (56px icon strip + 12px left position = 68px)
    document.documentElement.style.setProperty("--sidebar-offset", "var(--content-offset-collapsed)");
  }, []);

  if (!user) return null;

  // Non-admin on app.opseron.com → redirect to role-specific subdomain
  if (isMainApp && user.role !== "admin") {
    const homeSubdomain = getHomeSubdomain(user.role);
    if (homeSubdomain !== "app") {
      redirectToSubdomain(homeSubdomain, "/");
      return null;
    }
  }

  return (
    <div className="app-layout">
      <SandboxBanner />
      <TopBar
        user={user}
        notificationCount={notificationCount}
        onLogout={logout}
        createActionsEnabled={true}
        isMainApp={isMainApp}
      />
      <OfflineBanner />
      <CommandPalette open={cmdOpen} onClose={() => setCmdOpen(false)} />
      <LeftSidebarContainer />
      <div className="app-body" style={{ marginTop: "calc(var(--nav-top-height) + var(--nav-module-height))", marginLeft: "var(--sidebar-offset)" }}>
        <main className="app-main full-bleed">
          <ModuleNavSlot />
          {inlinePlugin && (
          <section style={{ padding: "0.5rem 1rem", borderBottom: "1px solid var(--op-border)", background: "var(--op-surface)" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
              <strong style={{ fontSize: 13 }}>{inlinePlugin.name}</strong>
              <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => setInlinePlugin(null)}>
                {t("actions.close", "Close")}
              </button>
            </div>
            <iframe
              sandbox="allow-scripts allow-same-origin allow-forms"
              src={inlinePlugin.entryPoint}
              title={inlinePlugin.name}
              style={{ width: "100%", height: 360, border: "1px solid var(--op-border)", borderRadius: 8, background: "var(--op-surface)" }}
            />
          </section>
        )}
        <React.Suspense fallback={
          <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "12rem" }}>
            <div className="op-spinner op-spinner--md" />
          </div>
        }>
              <SubdomainGuard allowedRoutes={allowedRoutes}>
              <Routes>
              <Route path="/" element={<Dashboard />} />
              {renderModuleRoutes()}
              {canAccess(user, "/approvals", null, { allowedRoutes, selectedModules: selectedModules ?? null }) && (
                <Route path="/approvals" element={<ApprovalsInbox />} />
              )}

              {/* Always available regardless of subdomain */}
              <Route path="/search"         element={<SearchPage />} />
              <Route path="/relationships"  element={<RelationshipsExplorer />} />
              <Route path="/workflows"       element={<Workflows />} />
              <Route path="/work"            element={<WorkInbox />} />
              <Route path="/workflows/:id"   element={<WorkflowEditor />} />
              <Route path="/workflows/:id/runs"      element={<WorkflowRunHistory />} />
              <Route path="/workflows/:id/versions"  element={<WorkflowVersionHistory />} />
              <Route path="/settings/*"      element={<Settings />} />

              <Route path="/403"        element={<Forbidden />} />
              <Route path="/403-module" element={<ModuleDisabled />} />
              <Route path="*"           element={<NotFound />} />
              </Routes>
              </SubdomainGuard>
        </React.Suspense>
      </main>
      </div>
      <MobileBottomNav />
      <LockScreen isLocked={lockScreen.isLocked} unlock={lockScreen.unlock} forceUnlock={lockScreen.forceUnlock} />
    </div>
  );
}

export default function App() {
  const { defaultPath, isPublicOnly } = useSubdomain();

  // Auth-only public paths — always accessible on every subdomain
  const authPaths = ["/login", "/register", "/forgot-password", "/reset-password", "/create-tenant", "/accept-invite"];

  return (
    <Routes>
      {/* auth.localhost → redirect non-auth paths to /login, but let /login itself render */}
      {isPublicOnly && authPaths.map(p => (
        <Route key={p} path={p} element={<React.Suspense fallback={null}>{
          p === "/login"          ? <Login /> :
          p === "/register"       ? <Register /> :
          p === "/forgot-password"? <ForgotPassword /> :
          p === "/reset-password" ? <ResetPassword /> :
          p === "/accept-invite"  ? <AcceptInvitePage /> :
                                    <CreateTenant />
        }</React.Suspense>} />
      ))}
      {isPublicOnly && <Route path="/privacy" element={<React.Suspense fallback={null}><PrivacyPolicy /></React.Suspense>} />}
      {isPublicOnly && <Route path="*" element={<Navigate to="/login" replace />} />}

      {!isPublicOnly && (
        <>
          {/* Redirect subdomain root to its primary route */}
          {defaultPath && <Route path="/" element={<Navigate to={defaultPath} replace />} />}

          <Route path="/login"           element={<React.Suspense fallback={null}><Login /></React.Suspense>} />
          <Route path="/register"        element={<React.Suspense fallback={null}><Register /></React.Suspense>} />
          <Route path="/forgot-password" element={<React.Suspense fallback={null}><ForgotPassword /></React.Suspense>} />
          <Route path="/reset-password"  element={<React.Suspense fallback={null}><ResetPassword /></React.Suspense>} />
          <Route path="/create-tenant"   element={<React.Suspense fallback={null}><CreateTenant /></React.Suspense>} />
          <Route path="/accept-invite"   element={<React.Suspense fallback={null}><AcceptInvitePage /></React.Suspense>} />
          <Route path="/onboarding"      element={<AuthGuard><React.Suspense fallback={null}><OnboardingWizard /></React.Suspense></AuthGuard>} />
          <Route path="/portal/:tenantSlug/tickets"  element={<React.Suspense fallback={null}><CustomerPortal /></React.Suspense>} />
          <Route path="/portal/:tenantSlug/knowledge" element={<React.Suspense fallback={null}><KnowledgePortal /></React.Suspense>} />
          <Route path="/portal/:tenantSlug/vendors"  element={<React.Suspense fallback={null}><VendorsApp /></React.Suspense>} />
          <Route path="/privacy" element={<React.Suspense fallback={null}><PrivacyPolicy /></React.Suspense>} />
          <Route path="/*" element={
            <AuthGuard>
              <NavRegistryProvider><ModuleNavProvider><BranchProvider><WorkspaceProvider><WorkspaceLifecycleProvider><CommandRegistryProvider><SearchProvider><ObjectTypeRegistryProvider><TabRegistryProvider><RelationshipRegistryProvider><SearchRegistryProvider><AIInteractionProvider><UIComplexityProvider><WorkspacePersistenceProvider><QuickActionsProvider>
                <AppLayout />
                {import.meta.env.DEV && <PermissionDebugOverlay />}
              </QuickActionsProvider></WorkspacePersistenceProvider></UIComplexityProvider></AIInteractionProvider></SearchRegistryProvider></RelationshipRegistryProvider></TabRegistryProvider></ObjectTypeRegistryProvider></SearchProvider></CommandRegistryProvider></WorkspaceLifecycleProvider></WorkspaceProvider></BranchProvider></ModuleNavProvider></NavRegistryProvider>
            </AuthGuard>
          } />
        </>
      )}
    </Routes>
  );
}

