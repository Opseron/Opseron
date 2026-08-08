import { widgetRegistry } from "@shared/lib/widgetRegistry";
import { OpportunitiesByStageWidget } from "./widgets/OpportunitiesByStageWidget";
import { WinRateWidget } from "./widgets/WinRateWidget";
import { TopAccountsWidget } from "./widgets/TopAccountsWidget";
import { AccountHierarchyWidget } from "./widgets/AccountHierarchyWidget";
import { AccountTeamWidget } from "./widgets/AccountTeamWidget";
import { HealthTrendWidget } from "./widgets/HealthTrendWidget";
import { Account360Widget } from "./widgets/Account360Widget";
import { customFetch } from "@workspace/api-client-react";

let registered = false;

async function firstAccountId(): Promise<string | null> {
  const raw = await customFetch<unknown>("/api/crm/accounts?limit=1");
  const items = Array.isArray(raw) ? raw : ((raw as { items?: unknown[] } | undefined)?.items ?? []);
  const first = items[0] as { id?: string } | undefined;
  return first?.id ?? null;
}

export function registerCrmWidgets() {
  if (registered) return;
  registered = true;
  const r = widgetRegistry;

  r.register({ widgetId: "crm-opportunities-stage", module: "crm", title: "Opportunities by Stage", type: "donut", defaultPosition: { col: 0, row: 0, w: 4, h: 4 }, fetchFn: async () => { const res = await customFetch("/api/leads/opportunities?groupBy=stage"); return res; }, RenderComponent: OpportunitiesByStageWidget, href: "/crm/pipeline" });
  r.register({ widgetId: "crm-win-rate", module: "crm", title: "Win Rate", type: "gauge", defaultPosition: { col: 4, row: 0, w: 2, h: 3 }, fetchFn: async () => { const res = await customFetch("/api/reports/kpi-dashboard"); return res; }, RenderComponent: WinRateWidget, href: "/crm/pipeline" });
  r.register({ widgetId: "crm-top-accounts", module: "crm", title: "Top Accounts", type: "list", defaultPosition: { col: 6, row: 0, w: 3, h: 4 }, fetchFn: async () => { const res = await customFetch("/api/crm/accounts?sort=revenue&limit=5"); return res; }, RenderComponent: TopAccountsWidget, href: "/crm/accounts" });
  r.register({ widgetId: "crm-account-hierarchy", module: "crm", title: "Account Hierarchy", type: "org-chart", defaultPosition: { col: 0, row: 4, w: 4, h: 4 }, fetchFn: async () => { const id = await firstAccountId(); if (!id) return null; return customFetch(`/api/crm/accounts/${id}/hierarchy`); }, RenderComponent: AccountHierarchyWidget, href: "/crm/accounts" });
  r.register({ widgetId: "crm-account-team", module: "crm", title: "Account Team", type: "list", defaultPosition: { col: 4, row: 3, w: 4, h: 4 }, fetchFn: async () => { const id = await firstAccountId(); if (!id) return null; return customFetch(`/api/crm/accounts/${id}/team`); }, RenderComponent: AccountTeamWidget, href: "/crm/accounts" });
  r.register({ widgetId: "crm-health-trend", module: "crm", title: "Account Health Trend", type: "area-chart", defaultPosition: { col: 0, row: 8, w: 6, h: 3 }, fetchFn: async () => { const id = await firstAccountId(); if (!id) return null; return customFetch(`/api/crm/accounts/${id}/health-history`); }, RenderComponent: HealthTrendWidget, href: "/crm/accounts" });
  r.register({ widgetId: "crm-account-360", module: "crm", title: "Account 360° Summary", type: "bar-chart", defaultPosition: { col: 6, row: 8, w: 6, h: 3 }, fetchFn: async () => { const res = await customFetch("/api/crm/accounts/360/summary"); return res; }, RenderComponent: Account360Widget, href: "/crm/accounts" });
}
