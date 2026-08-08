import { widgetFetch } from "@shared/lib/authFetch";
import React from "react";
import { OpportunitiesByStageWidget } from "./OpportunitiesByStageWidget";
import { WinRateWidget } from "./WinRateWidget";
import { TopAccountsWidget } from "./TopAccountsWidget";
import { AccountHierarchyWidget } from "./AccountHierarchyWidget";
import { AccountTeamWidget } from "./AccountTeamWidget";
import { HealthTrendWidget } from "./HealthTrendWidget";
import { Account360Widget } from "./Account360Widget";
import { ActivityCalendarWidget } from "./ActivityCalendarWidget";
import { GdprConsentWidget } from "./GdprConsentWidget";
import { EngagementScoreWidget } from "./EngagementScoreWidget";
import { ContactOpportunityRolesWidget } from "./ContactOpportunityRolesWidget";
import { ContactCampaignHistoryWidget } from "./ContactCampaignHistoryWidget";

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
    widgetId: "crm.opportunities-by-stage",
    module: "crm",
    title: "Opportunities by Stage",
    type: "donut",
    defaultPosition: { col: 0, row: 3, w: 4, h: 3 },
    fetchFn: async (tenantId: string) => {
      const res = await widgetFetch("/api/leads/opportunities?groupBy=stage", tenantId);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    },
    RenderComponent: OpportunitiesByStageWidget,
    href: "/crm/pipeline",
  });

  registry.register({
    widgetId: "crm.win-rate",
    module: "crm",
    title: "Win Rate",
    type: "gauge",
    defaultPosition: { col: 4, row: 3, w: 2, h: 2 },
    fetchFn: async (tenantId: string) => {
      const res = await widgetFetch("/api/reports/kpi-dashboard", tenantId);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    },
    RenderComponent: WinRateWidget,
    href: "/crm/pipeline",
  });

  registry.register({
    widgetId: "crm.top-accounts",
    module: "crm",
    title: "Top Accounts",
    type: "list",
    defaultPosition: { col: 6, row: 3, w: 3, h: 3 },
    fetchFn: async (tenantId: string) => {
      const res = await widgetFetch("/api/crm/accounts?sort=revenue&limit=5", tenantId);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    },
    RenderComponent: TopAccountsWidget,
    href: "/crm/accounts",
  });

  // ── New CRM widgets ──────────────────────────────────────────────────────────

  registry.register({
    widgetId: "crm.account-hierarchy",
    module: "crm",
    title: "Account Hierarchy",
    type: "tree",
    defaultPosition: { col: 0, row: 6, w: 4, h: 4 },
    fetchFn: async (tenantId: string) => {
      // Returns the hierarchy for the top-level account (tenant root)
      const res = await widgetFetch("/api/crm/accounts/hierarchy/summary", tenantId);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    },
    RenderComponent: AccountHierarchyWidget,
    href: "/crm/accounts",
  });

  registry.register({
    widgetId: "crm.account-team",
    module: "crm",
    title: "Account Team",
    type: "list",
    defaultPosition: { col: 4, row: 6, w: 4, h: 4 },
    fetchFn: async (tenantId: string) => {
      const res = await widgetFetch("/api/crm/accounts/team/summary", tenantId);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    },
    RenderComponent: AccountTeamWidget,
    href: "/crm/accounts",
  });

  registry.register({
    widgetId: "crm.health-trend",
    module: "crm",
    title: "Account Health Trend",
    type: "chart",
    defaultPosition: { col: 0, row: 10, w: 6, h: 3 },
    fetchFn: async (tenantId: string) => {
      const res = await widgetFetch("/api/crm/accounts/health-history/aggregate", tenantId);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    },
    RenderComponent: HealthTrendWidget,
    href: "/crm/accounts",
  });

  registry.register({
    widgetId: "crm.account-360",
    module: "crm",
    title: "Account 360° Summary",
    type: "kpi",
    defaultPosition: { col: 6, row: 10, w: 6, h: 3 },
    fetchFn: async (tenantId: string) => {
      const res = await widgetFetch("/api/crm/accounts/360/summary", tenantId);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    },
    RenderComponent: Account360Widget,
    href: "/crm/accounts",
  });

  registry.register({
    widgetId: "crm.activity-calendar",
    module: "crm",
    title: "Activity Calendar Summary",
    type: "kpi",
    defaultPosition: { col: 0, row: 13, w: 6, h: 2 },
    fetchFn: async (tenantId: string) => {
      const [allRes, overdueRes] = await Promise.all([
        widgetFetch("/api/crm/activities", tenantId),
        widgetFetch("/api/crm/activities/overdue", tenantId),
      ]);
      const all: Array<{ dueDate?: string; status?: string }> = allRes.ok ? await allRes.json() : [];
      const overdue: unknown[] = overdueRes.ok ? await overdueRes.json() : [];
      const now = new Date();
      const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      const todayEnd = new Date(todayStart.getTime() + 86400000);
      const weekEnd = new Date(todayStart.getTime() + 7 * 86400000);
      const scheduled = all.filter(a => a.dueDate);
      const todayCount = scheduled.filter(a => {
        const d = new Date(a.dueDate!);
        return d >= todayStart && d < todayEnd;
      }).length;
      const thisWeekCount = scheduled.filter(a => {
        const d = new Date(a.dueDate!);
        return d >= todayStart && d < weekEnd;
      }).length;
      return {
        totalScheduled: scheduled.length,
        overdueCount: (overdue as unknown[]).length,
        todayCount,
        thisWeekCount,
      };
    },
    RenderComponent: ActivityCalendarWidget,
    href: "/crm/activities",
  });

  // ── GDPR Consent widget (contact-level, uses first contact in tenant as summary) ──
  registry.register({
    widgetId: "crm.gdpr-consent-summary",
    module: "crm",
    title: "GDPR Consent Overview",
    type: "kpi",
    defaultPosition: { col: 6, row: 13, w: 3, h: 2 },
    fetchFn: async (tenantId: string) => {
      const res = await widgetFetch("/api/crm/contacts/gdpr-consent/summary", tenantId);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    },
    RenderComponent: GdprConsentWidget,
    href: "/crm/contacts",
  });

  // ── Engagement Score widget (tenant-level aggregate) ──
  registry.register({
    widgetId: "crm.engagement-score-summary",
    module: "crm",
    title: "Contact Engagement",
    type: "kpi",
    defaultPosition: { col: 9, row: 13, w: 3, h: 2 },
    fetchFn: async (tenantId: string) => {
      const res = await widgetFetch("/api/crm/contacts/engagement/summary", tenantId);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    },
    RenderComponent: EngagementScoreWidget,
    href: "/crm/contacts",
  });

  // ── Contact Opportunity Roles widget ──
  registry.register({
    widgetId: "crm.contact-opportunity-roles",
    module: "crm",
    title: "Contact Opportunity Roles",
    type: "list",
    defaultPosition: { col: 0, row: 15, w: 6, h: 3 },
    fetchFn: async (tenantId: string) => {
      // Returns aggregate opportunity roles across all contacts for the tenant
      const res = await widgetFetch("/api/crm/contacts/opportunity-roles/summary", tenantId);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    },
    RenderComponent: ContactOpportunityRolesWidget,
    href: "/crm/contacts",
  });

  // ── Contact Campaign History widget ──
  registry.register({
    widgetId: "crm.contact-campaign-history",
    module: "crm",
    title: "Contact Campaign Memberships",
    type: "kpi",
    defaultPosition: { col: 6, row: 15, w: 6, h: 3 },
    fetchFn: async (tenantId: string) => {
      // Returns campaign membership summary across all contacts for the tenant
      const res = await widgetFetch("/api/marketing/campaigns/membership-summary", tenantId);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    },
    RenderComponent: ContactCampaignHistoryWidget,
    href: "/crm/contacts",
  });
}
