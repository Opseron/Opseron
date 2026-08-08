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
    widgetId: "developer.api-calls-24h", module: "developer", title: "API Calls (24h)", type: "kpi",
    defaultPosition: { col: 0, row: 0, w: 3, h: 2 },
    fetchFn: async (t) => { const r = await widgetFetch("/api/developer/stats/api-calls-24h", t); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); },
    RenderComponent: ({ data, isLoading, error }) => {
      const d = data as { count?: number } | null;
      return React.createElement(KpiRenderer, { data: { label: "API Calls (24h)", value: ((d as { count?: number } | null)?.count ?? 0).toLocaleString(), color: "var(--op-accent)" }, isLoading, error,
    href: "/developer",
  });
    },
  });

  registry.register({
    widgetId: "developer.error-rate", module: "developer", title: "Error Rate", type: "kpi",
    defaultPosition: { col: 3, row: 0, w: 3, h: 2 },
    fetchFn: async (t) => { const r = await widgetFetch("/api/developer/stats/error-rate", t); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); },
    RenderComponent: ({ data, isLoading, error }) => {
      const d = data as { rate?: number } | null;
      const rate = d?.rate ?? 0;
      return React.createElement(KpiRenderer, { data: { label: "Error Rate", value: `${rate.toFixed(2)}%`, alertState: rate > 5 ? "critical" : rate > 1 ? "warning" : "normal" }, isLoading, error,
    href: "/developer",
  });
    },
  });

  registry.register({
    widgetId: "developer.call-volume-trend", module: "developer", title: "API Call Volume", type: "area-chart",
    defaultPosition: { col: 0, row: 2, w: 8, h: 3 },
    fetchFn: async (t) => { const r = await widgetFetch("/api/developer/stats/call-volume-trend", t); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); },
    RenderComponent: ({ data, isLoading, error }) => {
      const pts = (data as { points?: Array<{ hour: string; count: number }> })?.points ?? [];
      const { t } = useTranslation("widgets");
      return React.createElement(AreaChartRenderer, { data: { points: pts.map(p => ({ label: p.hour, value: p.count })), color: "var(--op-accent)", title: t("widgets:labels.calls", "Calls") }, isLoading, error,
    href: "/developer",
  });
    },
  });

  registry.register({
    widgetId: "developer.endpoint-usage", module: "developer", title: "Endpoint Usage", type: "bar-chart",
    defaultPosition: { col: 8, row: 2, w: 4, h: 3 },
    fetchFn: async (t) => { const r = await widgetFetch("/api/developer/stats/endpoint-usage", t); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); },
    RenderComponent: ({ data, isLoading, error }) => {
      const eps = (data as { endpoints?: Array<{ endpoint: string; calls: number }> })?.endpoints ?? [];
      return React.createElement(BarChartRenderer, { data: { bars: eps.map(e => ({ label: e.endpoint, value: e.calls })), color: "var(--op-accent)", orientation: "horizontal" }, isLoading, error,
    href: "/developer",
  });
    },
  });
}
