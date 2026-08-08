import { widgetFetch } from "@shared/lib/authFetch";
import React from "react";
import { HeadcountWidget } from "./HeadcountWidget";
import { OpenJobsWidget } from "./OpenJobsWidget";
import { PendingLeaveWidget } from "./PendingLeaveWidget";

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
    widgetId: "hr.headcount",
    module: "hr",
    title: "Headcount by Department",
    type: "bar-chart",
    defaultPosition: { col: 0, row: 6, w: 4, h: 3 },
    fetchFn: async (tenantId: string) => {
      const res = await widgetFetch("/api/hr/employees?groupBy=department", tenantId);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    },
    RenderComponent: HeadcountWidget,
    href: "/hr/employees",
  });

  registry.register({
    widgetId: "hr.open-jobs",
    module: "hr",
    title: "Open Jobs",
    type: "kpi",
    defaultPosition: { col: 4, row: 6, w: 2, h: 2 },
    fetchFn: async (tenantId: string) => {
      const res = await widgetFetch("/api/hr/job-postings?status=open", tenantId);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    },
    RenderComponent: OpenJobsWidget,
    href: "/hr/recruitment-board",
  });

  registry.register({
    widgetId: "hr.pending-leave",
    module: "hr",
    title: "Pending Leave Requests",
    type: "kpi",
    defaultPosition: { col: 6, row: 6, w: 2, h: 2 },
    fetchFn: async (tenantId: string) => {
      const res = await widgetFetch("/api/hr/leave-requests?status=pending", tenantId);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    },
    RenderComponent: PendingLeaveWidget,
    href: "/hr/leave-calendar",
  });
}
