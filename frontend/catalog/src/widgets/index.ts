import { widgetFetch } from "@shared/lib/authFetch";
import React from "react";
import { TotalProductsWidget } from "./TotalProductsWidget";
import { ActiveListingsWidget } from "./ActiveListingsWidget";
import { OutOfStockWidget } from "./OutOfStockWidget";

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
    widgetId: "catalog.total-products", module: "catalog", title: "Total Products", type: "kpi",
    defaultPosition: { col: 0, row: 0, w: 4, h: 2 },
    fetchFn: async (tenantId) => { const r = await widgetFetch("/api/catalog/stats/total-products", tenantId); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); },
    RenderComponent: TotalProductsWidget,
    href: "/catalog/products",
  });
  registry.register({
    widgetId: "catalog.active-listings", module: "catalog", title: "Active Listings", type: "kpi",
    defaultPosition: { col: 4, row: 0, w: 4, h: 2 },
    fetchFn: async (tenantId) => { const r = await widgetFetch("/api/catalog/stats/active-listings", tenantId); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); },
    RenderComponent: ActiveListingsWidget,
    href: "/catalog/products",
  });
  registry.register({
    widgetId: "catalog.out-of-stock", module: "catalog", title: "Out of Stock", type: "kpi",
    defaultPosition: { col: 8, row: 0, w: 4, h: 2 },
    fetchFn: async (tenantId) => { const r = await widgetFetch("/api/catalog/stats/out-of-stock", tenantId); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); },
    RenderComponent: OutOfStockWidget,
    href: "/catalog/products?filter=out-of-stock",
  });
}
