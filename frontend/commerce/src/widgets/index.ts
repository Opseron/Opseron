import { widgetFetch } from "@shared/lib/authFetch";
import React from "react";
import { MRRWidget } from "./MRRWidget";
import { ChurnRateWidget } from "./ChurnRateWidget";
import { RenewalsDueWidget } from "./RenewalsDueWidget";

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
    widgetId: "commerce.mrr",
    module: "commerce",
    title: "Monthly Recurring Revenue",
    type: "kpi",
    defaultPosition: { col: 0, row: 24, w: 2, h: 2 },
    fetchFn: async (tenantId: string) => {
      const res = await widgetFetch("/api/commerce/metrics/mrr", tenantId);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    },
    RenderComponent: MRRWidget,
    href: "/commerce/subscriptions",
  });

  registry.register({
    widgetId: "commerce.churn-rate",
    module: "commerce",
    title: "Churn Rate",
    type: "kpi",
    defaultPosition: { col: 2, row: 24, w: 2, h: 2 },
    fetchFn: async (tenantId: string) => {
      const res = await widgetFetch("/api/commerce/metrics/churn", tenantId);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    },
    RenderComponent: ChurnRateWidget,
    href: "/commerce/subscriptions",
  });

  registry.register({
    widgetId: "commerce.renewals-due",
    module: "commerce",
    title: "Renewals Due",
    type: "list",
    defaultPosition: { col: 4, row: 24, w: 4, h: 3 },
    fetchFn: async (tenantId: string) => {
      const res = await widgetFetch("/api/commerce/subscriptions/renewals-due", tenantId);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    },
    RenderComponent: RenewalsDueWidget,
    href: "/commerce/subscriptions",
  });
}
