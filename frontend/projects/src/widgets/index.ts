import { widgetFetch } from "@shared/lib/authFetch";
import React from "react";
import { ActiveProjectsWidget } from "./ActiveProjectsWidget";
import { TasksDueWidget } from "./TasksDueWidget";
import { ProjectHealthWidget } from "./ProjectHealthWidget";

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
    widgetId: "projects.active",
    module: "projects",
    title: "Active Projects",
    type: "kpi",
    defaultPosition: { col: 0, row: 18, w: 2, h: 2 },
    fetchFn: async (tenantId: string) => {
      const res = await widgetFetch("/api/projects?status=active", tenantId);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    },
    RenderComponent: ActiveProjectsWidget,
    href: "/projects",
  });

  registry.register({
    widgetId: "projects.tasks-due",
    module: "projects",
    title: "Tasks Due This Week",
    type: "list",
    defaultPosition: { col: 2, row: 18, w: 4, h: 3 },
    fetchFn: async (tenantId: string) => {
      const res = await widgetFetch("/api/projects/tasks?dueThisWeek=true", tenantId);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    },
    RenderComponent: TasksDueWidget,
    href: "/projects",
  });

  registry.register({
    widgetId: "projects.health",
    module: "projects",
    title: "Project Health",
    type: "donut",
    defaultPosition: { col: 6, row: 18, w: 3, h: 3 },
    fetchFn: async (tenantId: string) => {
      const res = await widgetFetch("/api/projects/health-distribution", tenantId);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    },
    RenderComponent: ProjectHealthWidget,
    href: "/projects",
  });
}
