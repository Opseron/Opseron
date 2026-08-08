import { widgetFetch } from "@shared/lib/authFetch";
import React from "react";
import { WorkOrdersWidget } from "./WorkOrdersWidget";
import { CapacityWidget } from "./CapacityWidget";
import { MaterialShortagesWidget } from "./MaterialShortagesWidget";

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
    widgetId: "mrp.work-orders",
    module: "mrp",
    title: "Work Orders In Progress",
    type: "kpi",
    defaultPosition: { col: 0, row: 12, w: 2, h: 2 },
    fetchFn: async (tenantId: string) => {
      const res = await widgetFetch("/api/mrp/work-orders?status=in_progress", tenantId);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    },
    RenderComponent: WorkOrdersWidget,
    href: "/mrp/work-orders",
  });

  registry.register({
    widgetId: "mrp.capacity",
    module: "mrp",
    title: "Capacity Utilization",
    type: "gauge",
    defaultPosition: { col: 2, row: 12, w: 3, h: 3 },
    fetchFn: async (tenantId: string) => {
      const res = await widgetFetch("/api/mrp/capacity/utilization", tenantId);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    },
    RenderComponent: CapacityWidget,
    href: "/mrp/capacity-planning",
  });

  registry.register({
    widgetId: "mrp.material-shortages",
    module: "mrp",
    title: "Material Shortages",
    type: "list",
    defaultPosition: { col: 5, row: 12, w: 4, h: 3 },
    fetchFn: async (tenantId: string) => {
      const res = await widgetFetch("/api/mrp/materials/shortages", tenantId);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    },
    RenderComponent: MaterialShortagesWidget,
    href: "/mrp/mrp-run",
  });
}
