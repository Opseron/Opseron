import React from "react";
import { Routes, Route, Navigate } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useRegisterModuleNav } from "@shared/hooks/useRegisterModuleNav";
import type { ModuleNavBridgeItem } from "@shared/lib/moduleNavBridge";
import "@shared/extensions/registerComponents";

const DEVELOPER_SUBNAV: ModuleNavBridgeItem[] = [
  { label: "Dashboard",    route: "/developer" },
  { label: "Extensions",   route: "/developer/extensions" },
  { label: "My Extensions",route: "/developer/extensions/custom" },
  { label: "API Keys",     route: "/developer/api-keys" },
  { label: "Webhooks",     route: "/developer/webhooks" },
  { label: "DLQ",          route: "/developer/webhooks/dlq" },
  { label: "OAuth Apps",   route: "/developer/oauth-apps" },
  { label: "Plugins",      route: "/developer/plugins" },
  { label: "Integrations", route: "/developer/integrations" },
  { label: "ETL",          route: "/developer/etl" },
  { label: "Event Stream", route: "/developer/events" },
];

const ApiKeysList   = React.lazy(() => import("./pages/ApiKeysList"));
const ApiKeyDetail  = React.lazy(() => import("./pages/ApiKeyDetail"));
const WebhooksList  = React.lazy(() => import("./pages/WebhooksList"));
const WebhookDetail = React.lazy(() => import("./pages/WebhookDetail"));
const PluginsList   = React.lazy(() => import("./pages/PluginsList"));
const PluginDetail  = React.lazy(() => import("./pages/PluginDetail"));
const IntegrationsList = React.lazy(() => import("./pages/IntegrationsList"));
const ETLPipelineList  = React.lazy(() => import("./pages/ETLPipelineList"));
const ETLBuilder       = React.lazy(() => import("./pages/ETLBuilder"));
const EventStream      = React.lazy(() => import("./pages/EventStream"));
const ExtensionsMarketplace = React.lazy(() => import("./pages/ExtensionsMarketplace"));
const ExtensionDetail       = React.lazy(() => import("./pages/ExtensionDetail"));
const CustomExtensions      = React.lazy(() => import("./pages/CustomExtensions"));
const ExtensionBuilder      = React.lazy(() => import("./pages/ExtensionBuilder"));
const OAuthAppsList         = React.lazy(() => import("./pages/OAuthAppsList"));
const WebhookDlq            = React.lazy(() => import("./pages/WebhookDlq"));

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000, retry: 1 } } });

export default function App() {
  useRegisterModuleNav("developer", DEVELOPER_SUBNAV, "tabs");
  return (
    <QueryClientProvider client={queryClient}>
      <div className="module-layout">
        <main className="module-content">
          <React.Suspense fallback={<div className="op-spinner op-spinner--md" style={{ margin: "4rem auto" }} />}>
            <Routes>
              <Route index element={<Navigate to="api-keys" replace />} />
              <Route path="api-keys" element={<ApiKeysList />} />
              <Route path="api-keys/:id" element={<ApiKeyDetail />} />
              <Route path="webhooks" element={<WebhooksList />} />
              <Route path="webhooks/:id" element={<WebhookDetail />} />
              <Route path="plugins"  element={<PluginsList />} />
              <Route path="plugins/:id" element={<PluginDetail />} />
              <Route path="integrations" element={<IntegrationsList />} />
              <Route path="etl" element={<ETLPipelineList />} />
              <Route path="etl/:id" element={<ETLBuilder />} />
              <Route path="events" element={<EventStream />} />
              <Route path="extensions" element={<ExtensionsMarketplace />} />
              <Route path="extensions/:id"  element={<ExtensionDetail />} />
              <Route path="extensions/custom"  element={<CustomExtensions />} />
              <Route path="extensions/builder" element={<ExtensionBuilder />} />
              <Route path="oauth-apps" element={<OAuthAppsList />} />
              <Route path="webhooks/dlq" element={<WebhookDlq />} />
            </Routes>
          </React.Suspense>
        </main>
      </div>
    </QueryClientProvider>
  );
}
