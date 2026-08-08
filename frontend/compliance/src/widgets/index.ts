import { widgetFetch } from "@shared/lib/authFetch";
import React from "react";
import { OpenDSARsWidget } from "./OpenDSARsWidget";
import { OverdueRiskWidget } from "./OverdueRiskWidget";
import { AuditEventsWidget } from "./AuditEventsWidget";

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
    widgetId: "compliance.open-dsars",
    module: "compliance",
    title: "Open DSARs",
    type: "kpi",
    defaultPosition: { col: 0, row: 33, w: 2, h: 2 },
    fetchFn: async (tenantId: string) => {
      const res = await widgetFetch("/api/compliance/dsar?status=open", tenantId);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    },
    RenderComponent: OpenDSARsWidget,
    href: "/compliance/dsar",
  });

  registry.register({
    widgetId: "compliance.overdue-risk",
    module: "compliance",
    title: "Overdue Risk Assessments",
    type: "kpi",
    defaultPosition: { col: 2, row: 33, w: 2, h: 2 },
    fetchFn: async (tenantId: string) => {
      const res = await widgetFetch("/api/compliance/risk-assessments?overdue=true", tenantId);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    },
    RenderComponent: OverdueRiskWidget,
    href: "/compliance/risks",
  });

  registry.register({
    widgetId: "compliance.audit-events",
    module: "compliance",
    title: "Audit Events This Month",
    type: "kpi",
    defaultPosition: { col: 4, row: 33, w: 2, h: 2 },
    fetchFn: async (tenantId: string) => {
      const res = await widgetFetch("/api/compliance/audit-log", tenantId);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    },
    RenderComponent: AuditEventsWidget,
    href: "/compliance/audit-log",
  });
}
