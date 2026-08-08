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
    widgetId: "notifications.sent-today", module: "notifications", title: "Sent Today", type: "kpi",
    defaultPosition: { col: 0, row: 0, w: 3, h: 2 },
    fetchFn: async (t) => { const r = await widgetFetch("/api/notifications/stats/sent-today", t); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); },
    RenderComponent: ({ data, isLoading, error }) => {
      const d = data as { count?: number } | null;
      return React.createElement(KpiRenderer, { data: { label: "Sent Today", value: (d as { count?: number } | null)?.count ?? 0, color: "var(--op-accent)" }, isLoading, error,
    href: "/notifications",
  });
    },
  });

  registry.register({
    widgetId: "notifications.delivery-rate", module: "notifications", title: "Delivery Rate", type: "kpi",
    defaultPosition: { col: 3, row: 0, w: 3, h: 2 },
    fetchFn: async (t) => { const r = await widgetFetch("/api/notifications/stats/delivery-rate", t); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); },
    RenderComponent: ({ data, isLoading, error }) => {
      const d = data as { rate?: number } | null;
      const rate = d?.rate ?? 0;
      return React.createElement(KpiRenderer, { data: { label: "Delivery Rate", value: `${rate.toFixed(1)}%`, color: "var(--op-success)" }, isLoading, error,
    href: "/notifications",
  });
    },
  });

  registry.register({
    widgetId: "notifications.channel-volume", module: "notifications", title: "Volume by Channel", type: "bar-chart",
    defaultPosition: { col: 0, row: 2, w: 8, h: 3 },
    fetchFn: async (t) => { const r = await widgetFetch("/api/notifications/stats/volume-by-channel", t); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); },
    RenderComponent: ({ data, isLoading, error }) => {
      const channels = (data as { channels?: Array<{ channel: string; count: number }> })?.channels ?? [];
      return React.createElement(BarChartRenderer, { data: { bars: channels.map(c => ({ label: c.channel, value: c.count })), multiColor: true }, isLoading, error,
    href: "/notifications",
  });
    },
  });

  registry.register({
    widgetId: "notifications.delivery-trend", module: "notifications", title: "Delivery Rate Trend", type: "area-chart",
    defaultPosition: { col: 8, row: 2, w: 4, h: 3 },
    fetchFn: async (t) => { const r = await widgetFetch("/api/notifications/stats/delivery-rate-trend", t); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); },
    RenderComponent: ({ data, isLoading, error }) => {
      const pts = (data as { points?: Array<{ date: string; rate: number }> })?.points ?? [];
      const { t } = useTranslation("widgets");
      return React.createElement(AreaChartRenderer, { data: { points: pts.map(p => ({ label: p.date, value: p.rate })), color: "var(--op-success)", title: t("widgets:labels.delivery", "Delivery %") }, isLoading, error,
    href: "/notifications",
  });
    },
  });
}
