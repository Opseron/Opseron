import { widgetFetch } from "@shared/lib/authFetch";
import React from "react";
import { KpiRenderer } from "@shared/components/widgets/KpiRenderer";
import { AreaChartWidget } from "@shared/components/widgets/AreaChartWidget";
import { BarChartWidget } from "@shared/components/widgets/BarChartWidget";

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
    widgetId: "knowledge.total-articles", module: "knowledge", title: "Total Articles", type: "kpi",
    defaultPosition: { col: 0, row: 0, w: 3, h: 2 },
    fetchFn: async (t) => { const r = await widgetFetch("/api/knowledge/stats/total-articles", t); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); },
    RenderComponent: ({ data, isLoading, error }) => {
      const d = data as { count?: number } | null;
      return React.createElement(KpiRenderer, { data: { label: "Total Articles", value: (d as { count?: number } | null)?.count ?? 0, color: "var(--op-accent)" }, isLoading, error,
    href: "/knowledge/articles",
  });
    },
  });

  registry.register({
    widgetId: "knowledge.helpfulness-score", module: "knowledge", title: "Avg Helpfulness Score", type: "gauge",
    defaultPosition: { col: 3, row: 0, w: 3, h: 2 },
    fetchFn: async (t) => { const r = await widgetFetch("/api/knowledge/stats/helpfulness-score", t); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); },
    RenderComponent: ({ data, isLoading, error }) => {
      const d = data as { score?: number; avg?: number } | null;
      const val = d?.score ?? d?.avg ?? 0;
      return React.createElement(KpiRenderer, { data: { label: "Avg Helpfulness", value: `${val.toFixed(1)} / 5`, color: "var(--op-success)" }, isLoading, error,
    href: "/knowledge/articles",
  });
    },
  });

  registry.register({
    widgetId: "knowledge.views-trend", module: "knowledge", title: "Article Views Trend", type: "area-chart",
    defaultPosition: { col: 0, row: 2, w: 8, h: 3 },
    fetchFn: async (t) => { const r = await widgetFetch("/api/knowledge/stats/views-trend", t); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); },
    RenderComponent: ({ data, isLoading, error }) => {
      const pts = (data as { points?: Array<{ date: string; views: number }> })?.points ?? [];
      return React.createElement(AreaChartWidget, { data: { points: pts.map(p => ({ label: p.date, value: p.views })), color: "var(--op-accent)", title: "Views" }, isLoading, error,
    href: "/knowledge/articles",
  });
    },
  });

  registry.register({
    widgetId: "knowledge.top-search-terms", module: "knowledge", title: "Top Search Terms", type: "bar-chart",
    defaultPosition: { col: 8, row: 2, w: 4, h: 3 },
    fetchFn: async (t) => { const r = await widgetFetch("/api/knowledge/stats/top-search-terms", t); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); },
    RenderComponent: ({ data, isLoading, error }) => {
      const terms = (data as { terms?: Array<{ term: string; count: number }> })?.terms ?? [];
      return React.createElement(BarChartWidget, { data: { bars: terms.map(t => ({ label: t.term, value: t.count })), color: "var(--op-chart-3)", orientation: "horizontal" }, isLoading, error,
    href: "/knowledge",
  });
    },
  });
}
