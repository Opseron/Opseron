import { widgetFetch } from "@shared/lib/authFetch";
import React from "react";
import { ActiveVendorsWidget } from "./ActiveVendorsWidget";
import { ExpiringContractsWidget } from "./ExpiringContractsWidget";
import { OnTimeDeliveryWidget } from "./OnTimeDeliveryWidget";
import { VendorScoreWidget } from "./VendorScoreWidget";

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
    widgetId: "vendors.active-count", module: "vendors", title: "Active Vendors", type: "kpi",
    defaultPosition: { col: 0, row: 0, w: 3, h: 2 },
    fetchFn: async (tenantId) => { const r = await widgetFetch("/api/vendors/stats/active", tenantId); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); },
    RenderComponent: ActiveVendorsWidget,
    href: "/vendors/list",
  });
  registry.register({
    widgetId: "vendors.expiring-contracts", module: "vendors", title: "Contracts Expiring", type: "kpi",
    defaultPosition: { col: 3, row: 0, w: 3, h: 2 },
    fetchFn: async (tenantId) => { const r = await widgetFetch("/api/vendors/stats/contracts-expiring", tenantId); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); },
    RenderComponent: ExpiringContractsWidget,
    href: "/vendors/list",
  });
  registry.register({
    widgetId: "vendors.on-time-delivery", module: "vendors", title: "On-Time Delivery", type: "kpi",
    defaultPosition: { col: 6, row: 0, w: 3, h: 2 },
    fetchFn: async (tenantId) => { const r = await widgetFetch("/api/vendors/stats/on-time-delivery", tenantId); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); },
    RenderComponent: OnTimeDeliveryWidget,
    href: "/vendors/evaluations",
  });
  registry.register({
    widgetId: "vendors.quality-score", module: "vendors", title: "Quality Score", type: "kpi",
    defaultPosition: { col: 9, row: 0, w: 3, h: 2 },
    fetchFn: async (tenantId) => { const r = await widgetFetch("/api/vendors/stats/quality-score", tenantId); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); },
    RenderComponent: VendorScoreWidget,
    href: "/vendors/evaluations",
  });
}
