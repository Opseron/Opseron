import { widgetFetch } from "@shared/lib/authFetch";
import React from "react";
import { TicketsByPriorityWidget } from "./TicketsByPriorityWidget";
import { SLAComplianceWidget } from "./SLAComplianceWidget";
import { AvgResolutionWidget } from "./AvgResolutionWidget";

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
    widgetId: "tickets.by-priority",
    module: "tickets",
    title: "Tickets by Priority",
    type: "bar-chart",
    defaultPosition: { col: 0, row: 15, w: 4, h: 3 },
    fetchFn: async (tenantId: string) => {
      const res = await widgetFetch("/api/tickets/stats/by-priority", tenantId);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    },
    RenderComponent: TicketsByPriorityWidget,
    href: "/tickets",
  });

  registry.register({
    widgetId: "tickets.sla-compliance",
    module: "tickets",
    title: "SLA Compliance",
    type: "gauge",
    defaultPosition: { col: 4, row: 15, w: 3, h: 3 },
    fetchFn: async (tenantId: string) => {
      const res = await widgetFetch("/api/tickets/sla/compliance-rate", tenantId);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    },
    RenderComponent: SLAComplianceWidget,
    href: "/tickets/sla-tracking",
  });

  registry.register({
    widgetId: "tickets.avg-resolution",
    module: "tickets",
    title: "Avg Resolution Time",
    type: "kpi",
    defaultPosition: { col: 7, row: 15, w: 2, h: 2 },
    fetchFn: async (tenantId: string) => {
      const res = await widgetFetch("/api/tickets/metrics/resolution-time", tenantId);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    },
    RenderComponent: AvgResolutionWidget,
    href: "/tickets",
  });
}
