import { widgetFetch } from "@shared/lib/authFetch";
import React from "react";
import { OpenPOsWidget } from "./OpenPOsWidget";
import { InventoryAlertsWidget } from "./InventoryAlertsWidget";
import { PendingMatchWidget } from "./PendingMatchWidget";

interface WidgetRegistryLike {
  register(def: {
    widgetId: string;
    module: string;
    title: string;
    type: string;
    defaultPosition: { col: number; row: number; w: number; h: number };
    fetchFn: (tenantId: string) => Promise<unknown>;
    RenderComponent: React.ComponentType<{ data: unknown; isLoading: boolean; error: Error | null }>;
      href?: string;
  }): void;
}

export function registerWidgets(registry: WidgetRegistryLike) {
  registry.register({
    widgetId: "procurement.open-pos",
    module: "procurement",
    title: "Open Purchase Orders",
    type: "kpi",
    defaultPosition: { col: 0, row: 9, w: 2, h: 2 },
    fetchFn: async (tenantId: string) => {
      const res = await widgetFetch("/api/procurement/purchase-orders?status=sent", tenantId);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    },
    RenderComponent: OpenPOsWidget,
    href: "/procurement/purchase-orders",
  });

  registry.register({
    widgetId: "procurement.inventory-alerts",
    module: "procurement",
    title: "Inventory Alerts",
    type: "list",
    defaultPosition: { col: 2, row: 9, w: 4, h: 3 },
    fetchFn: async (tenantId: string) => {
      const res = await widgetFetch("/api/procurement/inventory/alerts", tenantId);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    },
    RenderComponent: InventoryAlertsWidget,
    href: "/procurement/inventory-levels",
  });

  registry.register({
    widgetId: "procurement.pending-match",
    module: "procurement",
    title: "Pending 3-Way Match",
    type: "kpi",
    defaultPosition: { col: 6, row: 9, w: 2, h: 2 },
    fetchFn: async (tenantId: string) => {
      const res = await widgetFetch("/api/procurement/goods-receipts/unmatched", tenantId);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    },
    RenderComponent: PendingMatchWidget,
    href: "/procurement/three-way-match",
  });
}
