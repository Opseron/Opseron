import { widgetFetch } from "@shared/lib/authFetch";
import React from "react";
import { ActiveDemosWidget } from "./ActiveDemosWidget";
import { POCSuccessWidget } from "./POCSuccessWidget";
import { DemoConversionWidget } from "./DemoConversionWidget";

interface WidgetRegistryLike {
  register(def: {
    widgetId: string; module: string; title: string; type: string;
    defaultPosition: { col: number; row: number; w: number; h: number };
    fetchFn: (tenantId: string) => Promise<unknown>;
    RenderComponent: React.ComponentType<{ data: unknown; isLoading: boolean; error: Error | null }>;
      href?: string;
  }): void;
}

export function registerWidgets(registry: WidgetRegistryLike) {
  registry.register({
    widgetId: "presales.active-demos", module: "presales", title: "Active Demos", type: "kpi",
    defaultPosition: { col: 0, row: 0, w: 4, h: 2 },
    fetchFn: async (tenantId) => { const r = await widgetFetch("/api/presales/stats/active-demos", tenantId); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); },
    RenderComponent: ActiveDemosWidget,
    href: "/presales/engagements",
  });
  registry.register({
    widgetId: "presales.poc-success", module: "presales", title: "POC Success Rate", type: "kpi",
    defaultPosition: { col: 4, row: 0, w: 4, h: 2 },
    fetchFn: async (tenantId) => { const r = await widgetFetch("/api/presales/stats/poc-success-rate", tenantId); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); },
    RenderComponent: POCSuccessWidget,
    href: "/presales",
  });
  registry.register({
    widgetId: "presales.demo-conversion", module: "presales", title: "Demo-to-Opportunity Rate", type: "kpi",
    defaultPosition: { col: 8, row: 0, w: 4, h: 2 },
    fetchFn: async (tenantId) => { const r = await widgetFetch("/api/presales/stats/demo-to-opportunity-rate", tenantId); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); },
    RenderComponent: DemoConversionWidget,
    href: "/presales",
  });
}
