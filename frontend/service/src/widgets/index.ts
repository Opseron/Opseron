import { widgetFetch } from "@shared/lib/authFetch";
import React from "react";
import { OpenServiceOrdersWidget } from "./OpenServiceOrdersWidget";
import { TechnicianUtilizationWidget } from "./TechnicianUtilizationWidget";
import { EquipmentDueWidget } from "./EquipmentDueWidget";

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
    widgetId: "service.open-orders",
    module: "service",
    title: "Open Service Orders",
    type: "kpi",
    defaultPosition: { col: 0, row: 30, w: 2, h: 2 },
    fetchFn: async (tenantId: string) => {
      const res = await widgetFetch("/api/service/service-orders?status=scheduled", tenantId);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    },
    RenderComponent: OpenServiceOrdersWidget,
    href: "/service/service-orders",
  });

  registry.register({
    widgetId: "service.technician-utilization",
    module: "service",
    title: "Technician Utilization",
    type: "gauge",
    defaultPosition: { col: 2, row: 30, w: 3, h: 3 },
    fetchFn: async (tenantId: string) => {
      const res = await widgetFetch("/api/service/technicians/utilization", tenantId);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    },
    RenderComponent: TechnicianUtilizationWidget,
    href: "/service/technicians",
  });

  registry.register({
    widgetId: "service.equipment-due",
    module: "service",
    title: "Equipment Due for Maintenance",
    type: "list",
    defaultPosition: { col: 5, row: 30, w: 4, h: 3 },
    fetchFn: async (tenantId: string) => {
      const res = await widgetFetch("/api/service/equipment/due-for-maintenance", tenantId);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    },
    RenderComponent: EquipmentDueWidget,
    href: "/service/equipment",
  });
}
