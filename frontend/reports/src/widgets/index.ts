import { widgetFetch } from "@shared/lib/authFetch";
import React from "react";
import { useTranslation } from "react-i18next";
import { KpiRenderer } from "@shared/components/widgets/KpiRenderer";
import { AreaChartRenderer } from "@shared/components/widgets/AreaChartWidget";
import { BarChartRenderer } from "@shared/components/widgets/BarChartWidget";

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
    widgetId: "reports.generated-count", module: "reports", title: "Reports Generated", type: "kpi",
    defaultPosition: { col: 0, row: 0, w: 3, h: 2 },
    fetchFn: async (t) => { const r = await widgetFetch("/api/reports/stats/generated", t); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); },
    RenderComponent: ({ data, isLoading, error }) => {
      const d = data as { count?: number } | null;
      return React.createElement(KpiRenderer, { data: { label: "Reports Generated", value: (d as { count?: number } | null)?.count ?? 0, color: "var(--op-accent)" }, isLoading, error,
    href: "/reports",
  });
    },
  });

  registry.register({
    widgetId: "reports.volume-trend", module: "reports", title: "Generation Volume Trend", type: "area-chart",
    defaultPosition: { col: 0, row: 2, w: 8, h: 3 },
    fetchFn: async (t) => { const r = await widgetFetch("/api/reports/stats/generation-volume-trend", t); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); },
    RenderComponent: ({ data, isLoading, error }) => {
      const pts = (data as { points?: Array<{ date: string; count: number }> })?.points ?? [];
      const { t } = useTranslation("widgets");
      return React.createElement(AreaChartRenderer, { data: { points: pts.map(p => ({ label: p.date, value: p.count })), color: "var(--op-accent)", title: t("widgets:labels.reports", "Reports") }, isLoading, error,
    href: "/reports",
  });
    },
  });

  registry.register({
    widgetId: "reports.usage-by-module", module: "reports", title: "Usage by Module", type: "bar-chart",
    defaultPosition: { col: 8, row: 2, w: 4, h: 3 },
    fetchFn: async (t) => { const r = await widgetFetch("/api/reports/stats/usage-by-module", t); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); },
    RenderComponent: ({ data, isLoading, error }) => {
      const mods = (data as { modules?: Array<{ module: string; count: number }> })?.modules ?? [];
      return React.createElement(BarChartRenderer, { data: { bars: mods.map(m => ({ label: m.module, value: m.count })), multiColor: true }, isLoading, error,
    href: "/reports",
  });
    },
  });
}
