import { widgetFetch } from "@shared/lib/authFetch";
import React from "react";
import { ActiveCampaignsWidget } from "./ActiveCampaignsWidget";
import { LeadScoreDistWidget } from "./LeadScoreDistWidget";
import { CampaignROIWidget } from "./CampaignROIWidget";

// Re-export all shared marketing components for external consumption
export {
  ABTestResultsCard,
  ABTestSetupForm,
  AttributionModelPicker,
  AutomationStepFunnel,
  BudgetProgressBar,
  CampaignFunnelChart,
  DeliverabilityGauge,
  DynamicContentBlock,
  EmailMergeTagPicker,
  ScoreSimulator,
  ScoringModelCard,
  SuppressionListTable,
} from "../components";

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
    widgetId: "marketing.active-campaigns",
    module: "marketing",
    title: "Active Campaigns",
    type: "kpi",
    defaultPosition: { col: 0, row: 21, w: 2, h: 2 },
    fetchFn: async (tenantId: string) => {
      const res = await widgetFetch("/api/marketing/campaigns?status=active", tenantId);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    },
    RenderComponent: ActiveCampaignsWidget,
    href: "/marketing/campaigns",
  });

  registry.register({
    widgetId: "marketing.lead-score-dist",
    module: "marketing",
    title: "Lead Score Distribution",
    type: "histogram",
    defaultPosition: { col: 2, row: 21, w: 4, h: 3 },
    fetchFn: async (tenantId: string) => {
      const res = await widgetFetch("/api/marketing/leads/score-distribution", tenantId);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    },
    RenderComponent: LeadScoreDistWidget,
    href: "/marketing/scoring",
  });

  registry.register({
    widgetId: "marketing.campaign-roi",
    module: "marketing",
    title: "Campaign ROI",
    type: "bar-chart",
    defaultPosition: { col: 6, row: 21, w: 4, h: 3 },
    fetchFn: async (tenantId: string) => {
      const res = await widgetFetch("/api/marketing/campaigns/roi", tenantId);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    },
    RenderComponent: CampaignROIWidget,
    href: "/marketing/campaigns",
  });

  registry.register({
    widgetId: "marketing.email-templates",
    module: "marketing",
    title: "Email Templates",
    type: "kpi",
    defaultPosition: { col: 10, row: 21, w: 2, h: 2 },
    fetchFn: async (tenantId: string) => {
      const res = await widgetFetch("/api/marketing/email-templates", tenantId);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    },
    RenderComponent: ({ data, isLoading }: { data: unknown; isLoading: boolean; error: Error | null }) => {
      const list = Array.isArray(data) ? data : [];
      return React.createElement(
        "div",
        {
          style: {
            padding: "16px 20px",
            background: "#fff",
            borderRadius: 12,
            border: "1px solid var(--op-border)",
            height: "100%",
            display: "flex",
            flexDirection: "column",
            justifyContent: "center",
          },
        },
        React.createElement(
          "div",
          { style: { fontSize: 11, color: "var(--op-muted)", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: 6 } },
          "Email Templates"
        ),
        React.createElement(
          "div",
          { style: { fontSize: 26, fontWeight: 700, color: "var(--op-brand-dk)" } },
          isLoading ? "…" : list.length
        )
      );
    },
    href: "/marketing/email",
  });

  registry.register({
    widgetId: "marketing.attribution-revenue",
    module: "marketing",
    title: "Attribution Revenue",
    type: "kpi",
    defaultPosition: { col: 0, row: 24, w: 3, h: 2 },
    fetchFn: async (tenantId: string) => {
      const res = await widgetFetch(
        "/api/marketing/attribution/report?model=last_touch",
        tenantId
      );
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    },
    RenderComponent: ({ data, isLoading }: { data: unknown; isLoading: boolean; error: Error | null }) => {
      const report = data as { totalRevenue?: number } | null;
      return React.createElement(
        "div",
        {
          style: {
            padding: "16px 20px",
            background: "#fff",
            borderRadius: 12,
            border: "1px solid var(--op-border)",
            height: "100%",
            display: "flex",
            flexDirection: "column",
            justifyContent: "center",
          },
        },
        React.createElement(
          "div",
          { style: { fontSize: 11, color: "var(--op-muted)", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: 6 } },
          "Attributed Revenue"
        ),
        React.createElement(
          "div",
          { style: { fontSize: 22, fontWeight: 700, color: "var(--op-accent)" } },
          isLoading
            ? "…"
            : report?.totalRevenue != null
            ? report.totalRevenue.toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 0 })
            : "—"
        )
      );
    },
    href: "/marketing/attribution",
  });
}
