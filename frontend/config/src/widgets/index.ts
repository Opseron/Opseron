import { widgetFetch } from "@shared/lib/authFetch";
import React from "react";
import { useTranslation } from "react-i18next";
import { KpiRenderer } from "@shared/components/widgets/KpiRenderer";
import { BarChartRenderer } from "@shared/components/widgets/BarChartWidget";
import { DonutRenderer } from "@shared/components/widgets/DonutWidget";

interface WidgetRegistryLike {
  register(def: {
    widgetId: string; module: string; title: string; type: string;
    defaultPosition: { col: number; row: number; w: number; h: number };
    fetchFn: (tenantId: string) => Promise<unknown>;
    RenderComponent: React.ComponentType<{ data: unknown; isLoading: boolean; error: Error | null }>;
      href?: string;
  }): void;
}

const ROLE_COLORS = ["var(--op-accent)", "var(--op-success)", "var(--op-warning)", "var(--op-danger)", "var(--op-chart-3)", "var(--op-muted)"];

export function registerWidgets(registry: WidgetRegistryLike) {
  registry.register({
    widgetId: "config.active-modules", module: "config", title: "Active Modules", type: "kpi",
    defaultPosition: { col: 0, row: 0, w: 3, h: 2 },
    fetchFn: async (t) => { const r = await widgetFetch("/api/config/stats/active-modules", t); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); },
    RenderComponent: ({ data, isLoading, error }) => {
      const d = data as { count?: number } | null;
      return React.createElement(KpiRenderer, { data: { label: "Active Modules", value: (d as { count?: number } | null)?.count ?? 0, color: "var(--op-accent)" }, isLoading, error,
    href: "/settings/modules",
  });
    },
  });

  registry.register({
    widgetId: "config.module-adoption", module: "config", title: "Module Adoption", type: "bar-chart",
    defaultPosition: { col: 0, row: 2, w: 8, h: 3 },
    fetchFn: async (t) => { const r = await widgetFetch("/api/config/stats/module-adoption", t); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); },
    RenderComponent: ({ data, isLoading, error }) => {
      const mods = (data as { modules?: Array<{ module: string; users: number }> })?.modules ?? [];
      return React.createElement(BarChartRenderer, { data: { bars: mods.map(m => ({ label: m.module, value: m.users })), multiColor: true }, isLoading, error,
    href: "/settings/modules",
  });
    },
  });

  registry.register({
    widgetId: "config.role-distribution", module: "config", title: "User Role Distribution", type: "donut",
    defaultPosition: { col: 8, row: 2, w: 4, h: 3 },
    fetchFn: async (t) => { const r = await widgetFetch("/api/config/stats/user-role-distribution", t); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); },
    RenderComponent: ({ data, isLoading, error }) => {
      const roles = (data as { roles?: Array<{ role: string; count: number }> })?.roles ?? [];
      const { t } = useTranslation("widgets");
      return React.createElement(DonutRenderer, { data: { segments: roles.map((r, i) => ({ label: r.role, value: r.count, color: ROLE_COLORS[i % ROLE_COLORS.length] })), centerLabel: t("widgets:donut.users", "Users") }, isLoading, error,
    href: "/settings/permissions",
  });
    },
  });
}
