import { widgetFetch } from "@shared/lib/authFetch";
import React from "react";
import { NewLeadsWidget } from "./NewLeadsWidget";
import { PipelineSummaryWidget } from "./PipelineSummaryWidget";
import { ConversionRateWidget } from "./ConversionRateWidget";
import { OpportunityRiskWidget } from "./OpportunityRiskWidget";
import { PipelineStageValueWidget } from "./PipelineStageValueWidget";
import { ForecastQuotaWidget } from "./ForecastQuotaWidget";
import { ForecastTrendWidget } from "./ForecastTrendWidget";
import { LeadScoreBadgeWidget } from "./LeadScoreBadgeWidget";
import { NextActionWidget } from "./NextActionWidget";
import { StageProgressWidget } from "./StageProgressWidget";
import { ActivityTimelineWidget } from "./ActivityTimelineWidget";
import { FieldHistoryWidget } from "./FieldHistoryWidget";
import { ContactRoleWidget } from "./ContactRoleWidget";
import { DealTeamWidget } from "./DealTeamWidget";
import { FileAttachmentsWidget } from "./FileAttachmentsWidget";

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
    widgetId: "leads.new-leads",
    module: "leads",
    title: "New Leads This Month",
    type: "kpi",
    defaultPosition: { col: 0, row: 27, w: 2, h: 2 },
    fetchFn: async (tenantId: string) => {
      const res = await widgetFetch("/api/leads/metrics/new-this-month", tenantId);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    },
    RenderComponent: NewLeadsWidget,
    href: "/leads",
  });

  registry.register({
    widgetId: "leads.pipeline-summary",
    module: "leads",
    title: "Pipeline Summary",
    type: "list",
    defaultPosition: { col: 2, row: 27, w: 4, h: 3 },
    fetchFn: async (tenantId: string) => {
      const res = await widgetFetch("/api/leads/pipeline/summary", tenantId);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    },
    RenderComponent: PipelineSummaryWidget,
    href: "/leads/pipeline",
  });

  registry.register({
    widgetId: "leads.conversion-rate",
    module: "leads",
    title: "Conversion Rate",
    type: "kpi",
    defaultPosition: { col: 6, row: 27, w: 2, h: 2 },
    fetchFn: async (tenantId: string) => {
      const res = await widgetFetch("/api/leads/metrics/conversion-rate", tenantId);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    },
    RenderComponent: ConversionRateWidget,
    href: "/leads",
  });

  registry.register({
    widgetId: "leads.opportunity-risk",
    module: "leads",
    title: "Deal Risk Overview",
    type: "kpi",
    defaultPosition: { col: 0, row: 30, w: 3, h: 2 },
    fetchFn: async (tenantId: string) => {
      const res = await widgetFetch("/api/leads/opportunities/risk-summary", tenantId);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    },
    RenderComponent: OpportunityRiskWidget,
    href: "/leads/opportunities",
  });

  registry.register({
    widgetId: "leads.pipeline-stage-value",
    module: "leads",
    title: "Pipeline Value by Stage",
    type: "chart",
    defaultPosition: { col: 3, row: 30, w: 5, h: 4 },
    fetchFn: async (tenantId: string) => {
      const res = await widgetFetch("/api/leads/pipeline/summary", tenantId);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    },
    RenderComponent: PipelineStageValueWidget,
    href: "/leads/pipeline",
  });

  registry.register({
    widgetId: "leads.forecast-quota",
    module: "leads",
    title: "Forecast vs. Quota",
    type: "kpi",
    defaultPosition: { col: 0, row: 34, w: 3, h: 3 },
    fetchFn: async (tenantId: string) => {
      const res = await widgetFetch("/api/leads/forecast?window=3m", tenantId);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    },
    RenderComponent: ForecastQuotaWidget,
    href: "/leads/forecasting",
  });

  registry.register({
    widgetId: "leads.forecast-trend",
    module: "leads",
    title: "Pipeline Trend (8 Weeks)",
    type: "chart",
    defaultPosition: { col: 3, row: 34, w: 5, h: 3 },
    fetchFn: async (tenantId: string) => {
      const res = await widgetFetch("/api/leads/forecast?window=3m", tenantId);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    },
    RenderComponent: ForecastTrendWidget,
    href: "/leads/forecasting",
  });

  registry.register({
    widgetId: "leads.lead-score-overview",
    module: "leads",
    title: "Lead Score Overview",
    type: "kpi",
    defaultPosition: { col: 0, row: 37, w: 3, h: 3 },
    fetchFn: async (tenantId: string) => {
      const res = await widgetFetch("/api/leads/metrics/score-overview", tenantId);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    },
    RenderComponent: LeadScoreBadgeWidget,
    href: "/leads",
  });

  registry.register({
    widgetId: "leads.next-action",
    module: "leads",
    title: "Next Best Action",
    type: "kpi",
    defaultPosition: { col: 3, row: 37, w: 3, h: 3 },
    fetchFn: async (tenantId: string) => {
      const res = await widgetFetch("/api/leads/opportunities/next-action/top", tenantId);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    },
    RenderComponent: NextActionWidget,
    href: "/leads",
  });

  registry.register({
    widgetId: "leads.stage-progress",
    module: "leads",
    title: "Deal Stage Progress",
    type: "chart",
    defaultPosition: { col: 6, row: 37, w: 6, h: 3 },
    fetchFn: async (tenantId: string) => {
      const res = await widgetFetch("/api/leads/opportunities/top-deal/stage", tenantId);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    },
    RenderComponent: StageProgressWidget,
    href: "/leads/pipeline",
  });

  registry.register({
    widgetId: "leads.activity-timeline",
    module: "leads",
    title: "Recent Activity",
    type: "list",
    defaultPosition: { col: 0, row: 40, w: 6, h: 5 },
    fetchFn: async (tenantId: string) => {
      const res = await widgetFetch("/api/leads/activities/recent", tenantId);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    },
    RenderComponent: ActivityTimelineWidget,
    href: "/leads",
  });

  registry.register({
    widgetId: "leads.field-history",
    module: "leads",
    title: "Field Change History",
    type: "list",
    defaultPosition: { col: 6, row: 40, w: 6, h: 5 },
    fetchFn: async (tenantId: string) => {
      const res = await widgetFetch("/api/leads/history/recent", tenantId);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    },
    RenderComponent: FieldHistoryWidget,
    href: "/leads",
  });

  registry.register({
    widgetId: "leads.contact-roles",
    module: "leads",
    title: "Contact Roles",
    type: "list",
    defaultPosition: { col: 0, row: 45, w: 6, h: 4 },
    fetchFn: async (tenantId: string) => {
      const res = await widgetFetch("/api/leads/opportunities/contacts/summary", tenantId);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    },
    RenderComponent: ContactRoleWidget,
    href: "/leads",
  });

  registry.register({
    widgetId: "leads.deal-team",
    module: "leads",
    title: "Deal Team",
    type: "list",
    defaultPosition: { col: 6, row: 45, w: 6, h: 4 },
    fetchFn: async (tenantId: string) => {
      const res = await widgetFetch("/api/leads/opportunities/team/summary", tenantId);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    },
    RenderComponent: DealTeamWidget,
    href: "/leads",
  });

  registry.register({
    widgetId: "leads.file-attachments",
    module: "leads",
    title: "File Attachments",
    type: "list",
    defaultPosition: { col: 0, row: 49, w: 6, h: 4 },
    fetchFn: async (tenantId: string) => {
      const res = await widgetFetch("/api/leads/attachments/recent", tenantId);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    },
    RenderComponent: FileAttachmentsWidget,
    href: "/leads",
  });
}
