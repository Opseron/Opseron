import React from "react";
import { Routes, Route, Navigate, useParams } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useRegisterModuleNav } from "@shared/hooks/useRegisterModuleNav";
import type { ModuleNavBridgeItem } from "@shared/lib/moduleNavBridge";
import { emitCommandRegistration, type CommandDefinition } from "@shared/lib/commandBridge";
import { emitRelationshipTypeRegistration } from "@shared/lib/relationshipBridge";
import { emitSearchProviderRegistration } from "@shared/lib/searchBridge";

const SERVICE_SUBNAV: ModuleNavBridgeItem[] = [
  { label: "Dashboard",    route: "/service" },
  { label: "Orders",       route: "/service/list" },
  { label: "Dispatch",     route: "/service/dispatch" },
  { label: "Equipment",    route: "/service/equipment" },
  { label: "Maintenance",  route: "/service/maintenance" },
  { label: "Technicians",  route: "/service/technicians" },
  { label: "SLA",          route: "/service/sla" },
  { label: "Saved Views",  route: "/service/saved-views" },
  { label: "Favorites",    route: "/service/favorites" },
  { label: "AI Insights",  route: "/service/ai-insights" },
];

function LegacyServiceRedirect() {
  const { id } = useParams<{ id: string }>();
  return <Navigate to={`/service/list/${id ?? ""}`} replace />;
}

const Dashboard           = React.lazy(() => import("./pages/Dashboard"));
const ServiceOrdersList   = React.lazy(() => import("./pages/ServiceOrdersList"));
const ServiceOrderDetail  = React.lazy(() => import("./pages/ServiceOrderDetail"));
const ServiceOrderOverview  = React.lazy(() => import("./pages/service-order-tabs/ServiceOrderOverview"));
const ServiceOrderTechnician = React.lazy(() => import("./pages/service-order-tabs/ServiceOrderTechnician"));
const ServiceOrderSLA       = React.lazy(() => import("./pages/service-order-tabs/ServiceOrderSLA"));
const ServiceOrderActivity  = React.lazy(() => import("./pages/service-order-tabs/ServiceOrderActivity"));
const CreateServiceOrder    = React.lazy(() => import("./pages/CreateServiceOrder"));
const DispatchBoard         = React.lazy(() => import("./pages/DispatchBoard"));
const MaintenanceSchedule   = React.lazy(() => import("./pages/MaintenanceSchedule"));
const TechnicianManagement  = React.lazy(() => import("./pages/TechnicianManagement"));
const EquipmentList         = React.lazy(() => import("./pages/EquipmentList"));
const EquipmentDetail       = React.lazy(() => import("./pages/EquipmentDetail"));
const EquipmentOverview     = React.lazy(() => import("./pages/equipment-tabs/EquipmentOverview"));
const EquipmentServiceOrders = React.lazy(() => import("./pages/equipment-tabs/EquipmentServiceOrders"));
const SLATracking           = React.lazy(() => import("./pages/SLATracking"));
const SavedViews            = React.lazy(() => import("./pages/SavedViews"));
const Favorites             = React.lazy(() => import("./pages/Favorites"));
const AiInsights            = React.lazy(() => import("./pages/AiInsights"));

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000, retry: 1 } } });

const COMMANDS: CommandDefinition[] = [
  { id: "service-dashboard",   label: "Service: Dashboard",        href: "/service",              icon: "layout",    keywords: ["field service", "fsm", "operations"],    category: "navigation" },
  { id: "service-orders",      label: "Service: Orders",         href: "/service/list",         icon: "clipboard", keywords: ["work orders", "service orders"],     category: "navigation" },
  { id: "service-new",         label: "Service: New Order",        href: "/service/new",          icon: "plus",      keywords: ["create order", "schedule"],         category: "navigation" },
  { id: "service-dispatch",    label: "Service: Dispatch",       href: "/service/dispatch",     icon: "map",       keywords: ["dispatch", "routing", "map"],        category: "navigation" },
  { id: "service-equipment",   label: "Service: Equipment",      href: "/service/equipment",    icon: "wrench",    keywords: ["assets", "install base"],           category: "navigation" },
  { id: "service-maintenance", label: "Service: Maintenance",    href: "/service/maintenance",  icon: "calendar",  keywords: ["preventive", "pm"],                  category: "navigation" },
  { id: "service-technicians", label: "Service: Technicians",    href: "/service/technicians", icon: "users",     keywords: ["techs", "crews"],                   category: "navigation" },
  { id: "service-sla",         label: "Service: SLA Tracking",    href: "/service/sla",          icon: "clock",    keywords: ["sla", "breach", "deadlines"],        category: "navigation" },
  { id: "service-saved-views", label: "Service: Saved Views",     href: "/service/saved-views", icon: "bookmark", keywords: ["saved", "views", "filters"],         category: "navigation" },
  { id: "service-favorites",   label: "Service: Favorites",       href: "/service/favorites",   icon: "star",     keywords: ["favorites", "starred", "bookmarks"],  category: "navigation" },
  { id: "service-ai",          label: "Service: AI Insights",     href: "/service/ai-insights", icon: "sparkles", keywords: ["ai", "insights", "intelligence"],     category: "navigation" },
];

export default function App() {
  useRegisterModuleNav("service", SERVICE_SUBNAV, "tabs");

  React.useEffect(() => {
    emitCommandRegistration({ moduleId: "service", commands: COMMANDS });
    emitRelationshipTypeRegistration({
      moduleId: "service",
      types: [
        { type: "service:order:account", label: "Account", sourceType: "service_order", targetType: "crm_account", cardinality: "one" },
        { type: "service:order:equipment", label: "Equipment", sourceType: "service_order", targetType: "service_equipment", cardinality: "one" },
        { type: "service:order:ticket", label: "Related Ticket", sourceType: "service_order", targetType: "ticket", cardinality: "one" },
        { type: "service:equipment:maintenance", label: "Maintenance Schedule", sourceType: "service_equipment", targetType: "service_maintenance", cardinality: "many" },
      ],
    });
    emitSearchProviderRegistration({
      id: "service",
      label: "Service Orders & Equipment",
    });
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <div className="module-layout">
        <main className="module-content">
          <React.Suspense fallback={<div className="op-spinner op-spinner--md" style={{ margin: "4rem auto" }} />}>
            <Routes>
              <Route index                    element={<Dashboard />} />
              <Route path="list"              element={<ServiceOrdersList />} />
              <Route path="list/:id"          element={<ServiceOrderDetail />}>
                <Route index                  element={<ServiceOrderOverview />} />
                <Route path="overview"        element={<ServiceOrderOverview />} />
                <Route path="technician"      element={<ServiceOrderTechnician />} />
                <Route path="sla"             element={<ServiceOrderSLA />} />
                <Route path="activity"        element={<ServiceOrderActivity />} />
              </Route>
              <Route path="new"               element={<CreateServiceOrder />} />
              <Route path="dispatch"          element={<DispatchBoard />} />
              <Route path="maintenance"       element={<MaintenanceSchedule />} />
              <Route path="technicians"       element={<TechnicianManagement />} />
              <Route path="equipment"         element={<EquipmentList />} />
              <Route path="equipment/:id"     element={<EquipmentDetail />}>
                <Route index                  element={<EquipmentOverview />} />
                <Route path="overview"        element={<EquipmentOverview />} />
                <Route path="service-orders"  element={<EquipmentServiceOrders />} />
              </Route>
              <Route path="sla"               element={<SLATracking />} />
              <Route path="saved-views"       element={<SavedViews />} />
              <Route path="favorites"         element={<Favorites />} />
              <Route path="ai-insights"       element={<AiInsights />} />

              {/* Backward compat: /:id → /list/:id (catch-all, must be last) */}
              <Route path=":id" element={<LegacyServiceRedirect />} />
            </Routes>
          </React.Suspense>
        </main>
      </div>
    </QueryClientProvider>
  );
}
