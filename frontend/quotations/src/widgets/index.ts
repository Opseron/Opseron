import { widgetFetch } from "@shared/lib/authFetch";
import React from "react";
import { OpenQuotesWidget } from "./OpenQuotesWidget";
import { WinRateWidget } from "./WinRateWidget";
import { ExpiringQuotesWidget } from "./ExpiringQuotesWidget";
import { AvgQuoteValueWidget } from "./AvgQuoteValueWidget";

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
    widgetId: "quotations.open-quotes", module: "quotations", title: "Open Quotes", type: "kpi",
    defaultPosition: { col: 0, row: 0, w: 3, h: 2 },
    fetchFn: async (tenantId) => { const r = await widgetFetch("/api/quotations/stats/open", tenantId); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); },
    RenderComponent: OpenQuotesWidget,
    href: "/quotations",
  });
  registry.register({
    widgetId: "quotations.win-rate", module: "quotations", title: "Win Rate", type: "kpi",
    defaultPosition: { col: 3, row: 0, w: 3, h: 2 },
    fetchFn: async (tenantId) => { const r = await widgetFetch("/api/quotations/stats/win-rate", tenantId); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); },
    RenderComponent: WinRateWidget,
    href: "/quotations/analytics",
  });
  registry.register({
    widgetId: "quotations.expiring-soon", module: "quotations", title: "Expiring Soon", type: "kpi",
    defaultPosition: { col: 6, row: 0, w: 3, h: 2 },
    fetchFn: async (tenantId) => { const r = await widgetFetch("/api/quotations/stats/expiring-soon", tenantId); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); },
    RenderComponent: ExpiringQuotesWidget,
    href: "/quotations?filter=expiring",
  });
  registry.register({
    widgetId: "quotations.avg-value", module: "quotations", title: "Avg Quote Value", type: "kpi",
    defaultPosition: { col: 9, row: 0, w: 3, h: 2 },
    fetchFn: async (tenantId) => { const r = await widgetFetch("/api/quotations/stats/avg-value", tenantId); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); },
    RenderComponent: AvgQuoteValueWidget,
    href: "/quotations",
  });
}
