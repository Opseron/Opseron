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
    widgetId: "collaboration.messages-today", module: "collaboration", title: "Messages Today", type: "kpi",
    defaultPosition: { col: 0, row: 0, w: 3, h: 2 },
    fetchFn: async (t) => { const r = await widgetFetch("/api/activity/stats/messages-today", t); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); },
    RenderComponent: ({ data, isLoading, error }) => {
      const d = data as { count?: number } | null;
      return React.createElement(KpiRenderer, { data: { label: "Messages Today", value: d?.count ?? 0, color: "var(--op-accent)" }, isLoading, error,
    href: "/collaboration",
  });
    },
  });

  registry.register({
    widgetId: "collaboration.active-users", module: "collaboration", title: "Active Users", type: "kpi",
    defaultPosition: { col: 3, row: 0, w: 3, h: 2 },
    fetchFn: async (t) => { const r = await widgetFetch("/api/activity/stats/active-users", t); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); },
    RenderComponent: ({ data, isLoading, error }) => {
      const d = data as { count?: number } | null;
      return React.createElement(KpiRenderer, { data: { label: "Active Users", value: d?.count ?? 0, color: "var(--op-success)" }, isLoading, error,
    href: "/collaboration",
  });
    },
  });

  registry.register({
    widgetId: "collaboration.message-trend", module: "collaboration", title: "Message Volume Trend", type: "area-chart",
    defaultPosition: { col: 0, row: 2, w: 8, h: 3 },
    fetchFn: async (t) => { const r = await widgetFetch("/api/activity/stats/message-volume-trend", t); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); },
    RenderComponent: ({ data, isLoading, error }) => {
      const pts = (data as { points?: Array<{ date: string; count: number }> })?.points ?? [];
      const { t } = useTranslation("widgets");
      return React.createElement(AreaChartRenderer, { data: { points: pts.map(p => ({ label: p.date, value: p.count })), color: "var(--op-accent)", title: t("widgets:labels.messages", "Messages") }, isLoading, error,
    href: "/collaboration",
  });
    },
  });

  registry.register({
    widgetId: "collaboration.room-activity", module: "collaboration", title: "Activity by Room", type: "bar-chart",
    defaultPosition: { col: 8, row: 2, w: 4, h: 3 },
    fetchFn: async (t) => { const r = await widgetFetch("/api/activity/stats/activity-by-room", t); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); },
    RenderComponent: ({ data, isLoading, error }) => {
      const rooms = (data as { rooms?: Array<{ room: string; messages: number }> })?.rooms ?? [];
      return React.createElement(BarChartRenderer, { data: { bars: rooms.map(r => ({ label: r.room, value: r.messages })), multiColor: true }, isLoading, error,
    href: "/collaboration",
  });
    },
  });
}
