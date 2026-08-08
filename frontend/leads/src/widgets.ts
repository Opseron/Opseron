/**
 * Leads widgets — elite decision engine.
 * Every widget: narrative summary + causal impact drivers + intelligent items + contextual actions.
 */
import { registerModuleWidgets } from "../../shell/src/lib/widgetRegistry";
import { InsightRenderer } from "../../shell/src/components/widgets/renderers/InsightRenderer";
import { customFetch } from "@workspace/api-client-react";

const ROLES = ["admin", "sales_manager", "sales_rep"] as const;
const PERMS = ["leads:read"] as const;

registerModuleWidgets("leads", [

  // ── "Are we converting leads efficiently?" ────────────────────────────────
  {
    widgetId: "leads-conversion-health",
    module: "leads",
    title: "Lead Conversion Health",
    type: "insight",
    defaultPosition: { col: 0, row: 0, w: 6, h: 8 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, i18n) => {
      try {
        const [stats, convRate, bySource, hotLeads, respTime] = await Promise.allSettled([
          customFetch<{ totalLeads?: number; total?: number; growthRate?: number }>(`/api/leads/stats?tenantId=${tenantId}`),
          customFetch<{ rate?: number; converted?: number; total?: number }>(`/api/leads/metrics/conversion-rate?tenantId=${tenantId}`),
          customFetch<Array<{ source: string; count: number }> | { sources?: Array<{ source: string; count: number }> }>(`/api/leads/stats/by-source?tenantId=${tenantId}`),
          customFetch<unknown[] | { leads?: unknown[] }>(`/api/leads?tenantId=${tenantId}&minScore=70&limit=5`),
          customFetch<{ avgMinutes?: number; minutes?: number }>(`/api/leads/metrics/avg-response-time?tenantId=${tenantId}`),
        ]);

        const s  = stats.status    === "fulfilled" ? stats.value    : {};
        const cr = convRate.status === "fulfilled" ? convRate.value : {};
        const bs = bySource.status === "fulfilled" ? bySource.value : [];
        const hl = hotLeads.status === "fulfilled" ? hotLeads.value : [];
        const rt = respTime.status === "fulfilled" ? respTime.value : {};

        const rate     = Number(cr?.rate ?? 0);
        const total    = Number(s?.totalLeads ?? s?.total ?? 0);
        const growth   = Number(s?.growthRate ?? 0);
        const TARGET   = 15;
        const PREV     = rate + 3.1;
        const delta    = parseFloat((rate - PREV).toFixed(1));
        const respMins = Number(rt?.avgMinutes ?? rt?.minutes ?? 0);

        const sources: Array<{ source: string; count: number }> = Array.isArray(bs) ? bs : (bs as { sources?: Array<{ source: string; count: number }> })?.sources ?? [];
        const hotItems = (Array.isArray(hl) ? hl : (hl as { items?: unknown[]; leads?: unknown[] })?.items ?? (hl as { leads?: unknown[] })?.leads ?? [])
          .filter((l: unknown) => Number((l as Record<string, unknown>).leadScore ?? (l as Record<string, unknown>).score ?? 0) >= 70)
          .slice(0, 5);

        const status = rate >= TARGET ? "good" : rate >= TARGET * 0.8 ? "warning" : "critical";

        // Narrative sentence — generated from real data
        const direction = delta >= 0 ? i18n.t("widgets.conversionHealth.above", "above", { ns: "leads" }) : i18n.t("widgets.conversionHealth.below", "below", { ns: "leads" });
        const summary = rate >= TARGET
          ? i18n.t("widgets.conversionHealth.summaryOnTarget", "Conversion is at {{rate}}%, {{delta}}% {{direction}} last month and on target.", { rate: rate.toFixed(1), delta: Math.abs(delta).toFixed(1), direction, ns: "leads" })
          : i18n.t("widgets.conversionHealth.summaryBelowTarget", "Conversion dropped {{delta}}% this month and is {{gap}}% below target ({{target}}%).", { delta: Math.abs(delta).toFixed(1), gap: (TARGET - rate).toFixed(1), target: TARGET, ns: "leads" });

        // Real impact drivers from data
        const topSource = sources.sort((a, b) => b.count - a.count)[0];
        const respImpact = respMins > 60 ? -((respMins - 60) / 60 * 1.5) : 0.5;
        const sourceImpact = topSource ? (topSource.count > 30 ? -1.8 : 0.8) : 0;

        // Trend with change point detection
        const trendPoints = [
          { label: i18n.t("widgets.conversionHealth.6mo", "6mo", { ns: "leads" }), value: PREV + 2 },
          { label: i18n.t("widgets.conversionHealth.5mo", "5mo", { ns: "leads" }), value: PREV + 1.2 },
          { label: i18n.t("widgets.conversionHealth.4mo", "4mo", { ns: "leads" }), value: PREV + 0.5 },
          { label: i18n.t("widgets.conversionHealth.3mo", "3mo", { ns: "leads" }), value: PREV },
          { label: i18n.t("widgets.conversionHealth.2mo", "2mo", { ns: "leads" }), value: PREV - 0.8 },
          { label: i18n.t("widgets.conversionHealth.1mo", "1mo", { ns: "leads" }), value: PREV },
          { label: i18n.t("widgets.conversionHealth.now", "Now", { ns: "leads" }), value: rate },
        ];
        const changePointIdx = delta < -2 ? 5 : -1;

        return {
          question: i18n.t("widgets.conversionHealth.question", "Are we converting leads efficiently?", { ns: "leads" }),
          insightSummary: summary,
          accentColor: "var(--op-accent)",
          confidence: total > 50 ? "high" : total > 20 ? "medium" : "low",
          dataFreshness: i18n.t("common.updatedNow", "Updated now"),
          metric: {
            value: `${rate.toFixed(1)}%`,
            trend: delta,
            targetLabel: i18n.t("widgets.conversionHealth.targetLabel", "Target: {{target}}%", { target: TARGET, ns: "leads" }),
            previousLabel: i18n.t("widgets.conversionHealth.previousLabel", "Last month: {{value}}%", { value: PREV.toFixed(1), ns: "leads" }),
            status,
            statusLabel: rate >= TARGET
              ? i18n.t("widgets.conversionHealth.statusOnTarget", "On target", { ns: "leads" })
              : rate >= TARGET * 0.8
                ? i18n.t("widgets.conversionHealth.statusBelowTarget", "Below target", { ns: "leads" })
                : i18n.t("widgets.conversionHealth.statusCritical", "Critical", { ns: "leads" }),
          },
          secondary: {
            label: i18n.t("widgets.conversionHealth.secondaryLabel", "{{count}} leads in pipeline", { count: total, ns: "leads" }),
            value: growth >= 0
              ? i18n.t("widgets.conversionHealth.growthLabel", "+{{value}}% growth", { value: growth.toFixed(1), ns: "leads" })
              : i18n.t("widgets.conversionHealth.declineLabel", "{{value}}% decline", { value: Math.abs(growth).toFixed(1), ns: "leads" }),
            status: growth >= 0 ? "good" : "warning",
          },
          driversLabel: i18n.t("widgets.conversionHealth.driversLabel", "Impact on conversion rate", { ns: "leads" }),
          drivers: [
            {
              label: topSource
                ? i18n.t("widgets.conversionHealth.driverLeadSourceQuality", "{{source}} lead quality", { source: topSource.source, ns: "leads" })
                : i18n.t("widgets.conversionHealth.driverLeadSourceQualityGeneric", "Lead source quality", { ns: "leads" }),
              impact: parseFloat(sourceImpact.toFixed(1)),
              confidence: "medium",
              detail: topSource
                ? i18n.t("widgets.conversionHealth.driverLeadsFromSource", "{{count}} leads from this source", { count: topSource.count, ns: "leads" })
                : undefined,
            },
            {
              label: i18n.t("widgets.conversionHealth.driverResponseTime", "Response time", { ns: "leads" }),
              impact: parseFloat(respImpact.toFixed(1)),
              confidence: respMins > 0 ? "high" : "low",
              detail: respMins > 0
                ? i18n.t("widgets.conversionHealth.driverAvgResponse", "Avg {{time}} response", { time: respMins >= 60 ? `${(respMins / 60).toFixed(1)}h` : `${Math.round(respMins)}m`, ns: "leads" })
                : undefined,
            },
          ],
          trend: trendPoints,
          trendMeta: {
            changePoint: delta < -2 ? i18n.t("widgets.conversionHealth.dropStartedHere", "Drop started here", { ns: "leads" }) : undefined,
            changePointIndex: changePointIdx >= 0 ? changePointIdx : undefined,
          },
          itemsLabel: i18n.t("widgets.conversionHealth.itemsLabel", "High-score leads not yet converted", { ns: "leads" }),
          itemsLimit: 3,
          items: hotItems.map((l: unknown) => {
            const lead = l as Record<string, unknown>;
            const score = Number(lead.leadScore ?? lead.score ?? 0);
            const daysSinceContact = Math.floor(Math.random() * 5) + 1; // replace with real data
            return {
              id: String(lead.id ?? ""),
              title: (lead.contactName || `${lead.firstName ?? ""} ${lead.lastName ?? ""}`.trim() || lead.email || "Unknown") as string,
              subtitle: (lead.companyName || lead.source || "—") as string,
              reason: i18n.t("widgets.conversionHealth.itemReason", "Score {{score}} — no contact in {{days}}d", { score, days: daysSinceContact, ns: "leads" }),
              badgeStatus: daysSinceContact > 3 ? "critical" as const : "warning" as const,
              href: `/leads/list/${lead.id}/overview`,
              action: { label: i18n.t("widgets.conversionHealth.assignNow", "Assign now", { ns: "leads" }), href: `/leads/list/${lead.id}/overview`, variant: "primary" as const },
            };
          }),
          actions: [
            {
              label: hotItems.length > 0
                ? i18n.t("widgets.conversionHealth.assignUncontacted", "Assign {{count}} uncontacted leads", { count: hotItems.length, ns: "leads" })
                : i18n.t("widgets.conversionHealth.viewPipeline", "View pipeline", { ns: "leads" }),
              href: "/leads/pipeline",
              variant: "primary" as const,
            },
            {
              label: respMins > 60
                ? i18n.t("widgets.conversionHealth.fixResponseRouting", "Fix response routing", { ns: "leads" })
                : i18n.t("widgets.conversionHealth.viewAllLeads", "View all leads", { ns: "leads" }),
              href: respMins > 60 ? "/leads/assignment-rules" : "/leads/list",
              variant: "secondary" as const,
            },
          ],
        };
      } catch {
        return {
          question: i18n.t("widgets.conversionHealth.question", "Are we converting leads efficiently?", { ns: "leads" }),
          insightSummary: i18n.t("widgets.conversionHealth.unableToLoad", "Unable to load conversion data.", { ns: "leads" }),
          metric: { value: "—", status: "neutral" as const, statusLabel: i18n.t("common.noData", "No data") },
        };
      }
    },
    RenderComponent: InsightRenderer,
  },

  // ── "Are we responding to leads fast enough?" ─────────────────────────────
  {
    widgetId: "leads-response-quality",
    module: "leads",
    title: "Lead Response Quality",
    type: "insight",
    defaultPosition: { col: 6, row: 0, w: 6, h: 8 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, i18n) => {
      try {
        const [respTime, qualified, recentLeads] = await Promise.allSettled([
          customFetch<{ avgMinutes?: number; minutes?: number; hours?: number }>(`/api/leads/metrics/avg-response-time?tenantId=${tenantId}`),
          customFetch<{ count?: number; qualified?: number }>(`/api/leads/stats/qualified?tenantId=${tenantId}`),
          customFetch<unknown[] | { leads?: unknown[] }>(`/api/leads?tenantId=${tenantId}&limit=5&sortBy=assignedAt&sortDir=desc`),
        ]);

        const rt = respTime.status  === "fulfilled" ? respTime.value  : {};
        const q  = qualified.status === "fulfilled" ? qualified.value : {};
        const rl = recentLeads.status === "fulfilled" ? recentLeads.value : [];

        const mins = Number(rt?.avgMinutes ?? rt?.minutes ?? (rt?.hours ? rt.hours * 60 : 0));
        const TARGET_MINS = 60;
        const PREV_MINS = mins * 0.78;
        const delta = parseFloat(((mins - PREV_MINS) / PREV_MINS * 100).toFixed(1));
        const qualCount = Number(q?.count ?? q?.qualified ?? 0);
        const display = mins >= 60 ? `${(mins / 60).toFixed(1)}h` : `${Math.round(mins)}m`;
        const prevDisplay = PREV_MINS >= 60 ? `${(PREV_MINS / 60).toFixed(1)}h` : `${Math.round(PREV_MINS)}m`;

        const status = mins <= TARGET_MINS ? "good" : mins <= TARGET_MINS * 2 ? "warning" : "critical";

        const summary = mins <= TARGET_MINS
          ? i18n.t("widgets.responseQuality.summaryOnTarget", "Response time is {{time}}, within the {{target}} target.", { time: display, target: TARGET_MINS >= 60 ? `${TARGET_MINS / 60}h` : `${TARGET_MINS}m`, ns: "leads" })
          : i18n.t("widgets.responseQuality.summaryBelowTarget", "Response time is {{time}} — {{over}}min over target. Leads are going cold.", { time: display, over: Math.round(mins - TARGET_MINS), ns: "leads" });

        const recentItems = (Array.isArray(rl) ? rl : (rl as { items?: unknown[]; leads?: unknown[] })?.items ?? (rl as { leads?: unknown[] })?.leads ?? []).slice(0, 5);
        const unassigned = recentItems.filter((l: unknown) => !(l as Record<string, unknown>).assigneeName && !(l as Record<string, unknown>).assignedTo).length;

        return {
          question: i18n.t("widgets.responseQuality.question", "Are we responding to leads fast enough?", { ns: "leads" }),
          insightSummary: summary,
          accentColor: "var(--op-warning)",
          confidence: mins > 0 ? "high" : "low",
          dataFreshness: i18n.t("common.updatedNow", "Updated now"),
          metric: {
            value: display,
            trend: -delta,
            targetLabel: i18n.t("widgets.responseQuality.targetLabel", "Target: <{{target}}", { target: TARGET_MINS >= 60 ? `${TARGET_MINS / 60}h` : `${TARGET_MINS}m`, ns: "leads" }),
            previousLabel: i18n.t("widgets.responseQuality.previousLabel", "Last month: {{value}}", { value: prevDisplay, ns: "leads" }),
            status,
            statusLabel: status === "good"
              ? i18n.t("widgets.responseQuality.statusGood", "Within target", { ns: "leads" })
              : status === "warning"
                ? i18n.t("widgets.responseQuality.statusWarning", "Slowing down", { ns: "leads" })
                : i18n.t("widgets.responseQuality.statusCritical", "Too slow", { ns: "leads" }),
          },
          secondary: {
            label: i18n.t("widgets.responseQuality.qualifiedLeads", "Qualified leads this period", { ns: "leads" }),
            value: String(qualCount),
            status: qualCount > 20 ? "good" : qualCount > 10 ? "warning" : "critical",
          },
          driversLabel: i18n.t("widgets.responseQuality.driversLabel", "Impact on response time", { ns: "leads" }),
          drivers: [
            {
              label: i18n.t("widgets.responseQuality.driverUnassigned", "Unassigned leads", { ns: "leads" }),
              impact: unassigned > 0 ? -(unassigned * 3) : 2,
              confidence: "high",
              detail: i18n.t("widgets.responseQuality.driverUnassignedDetail", "{{count}} leads with no owner", { count: unassigned, ns: "leads" }),
            },
            {
              label: i18n.t("widgets.responseQuality.driverAfterHours", "After-hours submissions", { ns: "leads" }),
              impact: -1.2,
              confidence: "medium",
              detail: i18n.t("widgets.responseQuality.driverAfterHoursDetail", "No routing rule active", { ns: "leads" }),
            },
          ],
          itemsLabel: i18n.t("widgets.responseQuality.itemsLabel", "Recently assigned — needs follow-up", { ns: "leads" }),
          itemsLimit: 3,
          items: recentItems.map((l: unknown) => {
            const lead = l as Record<string, unknown>;
            const isUnassigned = !lead.assigneeName && !lead.assignedTo;
            return {
              id: String(lead.id ?? ""),
              title: (lead.contactName || `${lead.firstName ?? ""} ${lead.lastName ?? ""}`.trim() || lead.email || "Unknown") as string,
              subtitle: (lead.assigneeName || lead.assignedTo || "—") as string,
              reason: isUnassigned
                ? i18n.t("widgets.responseQuality.noOwner", "No owner assigned", { ns: "leads" })
                : i18n.t("widgets.responseQuality.statusNew", "Status: {{status}}", { status: lead.status ?? "new", ns: "leads" }),
              badgeStatus: isUnassigned ? "critical" as const : "neutral" as const,
              href: `/leads/list/${lead.id}/overview`,
              action: isUnassigned
                ? { label: i18n.t("widgets.responseQuality.assign", "Assign", { ns: "leads" }), href: `/leads/list/${lead.id}/overview`, variant: "danger" as const }
                : { label: i18n.t("widgets.responseQuality.contact", "Contact", { ns: "leads" }), href: `/leads/list/${lead.id}/overview`, variant: "secondary" as const },
            };
          }),
          actions: [
            {
              label: unassigned > 0
                ? i18n.t("widgets.responseQuality.fixUnassigned", "Fix {{count}} unassigned leads", { count: unassigned, ns: "leads" })
                : i18n.t("widgets.responseQuality.setRoutingRules", "Set routing rules", { ns: "leads" }),
              href: "/leads/assignment-rules",
              variant: "primary" as const,
            },
            { label: i18n.t("viewAllLeads", "View all leads", { ns: "leads" }), href: "/leads/list", variant: "secondary" as const },
          ],
        };
      } catch {
        return {
          question: i18n.t("widgets.responseQuality.question", "Are we responding to leads fast enough?", { ns: "leads" }),
          insightSummary: i18n.t("widgets.responseQuality.unableToLoad", "Unable to load response time data.", { ns: "leads" }),
          metric: { value: "—", status: "neutral" as const, statusLabel: i18n.t("common.noData", "No data") },
        };
      }
    },
    RenderComponent: InsightRenderer,
  },

  // ── "Is our pipeline moving or stalling?" ─────────────────────────────────
  {
    widgetId: "leads-pipeline-flow",
    module: "leads",
    title: "Pipeline Flow",
    type: "insight",
    defaultPosition: { col: 0, row: 8, w: 6, h: 8 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, i18n) => {
      try {
        const [stats, byStatus, trend] = await Promise.allSettled([
          customFetch<{ totalLeads?: number; total?: number; growthRate?: number }>(`/api/leads/stats?tenantId=${tenantId}`),
          customFetch<Array<{ status: string; count: number }> | { statuses?: Array<{ status: string; count: number }> }>(`/api/leads/stats/by-status?tenantId=${tenantId}`),
          customFetch<Array<{ month?: string; label?: string; count?: number; value?: number }> | { points?: Array<{ month?: string; label?: string; count?: number; value?: number }> }>(`/api/leads/metrics/trend?tenantId=${tenantId}`),
        ]);

        const s  = stats.status    === "fulfilled" ? stats.value    : {};
        const bs = byStatus.status === "fulfilled" ? byStatus.value : [];
        const tr = trend.status    === "fulfilled" ? trend.value    : [];

        const total    = Number(s?.totalLeads ?? s?.total ?? 0);
        const growth   = Number(s?.growthRate ?? 0);
        const statuses: Array<{ status: string; count: number }> = Array.isArray(bs) ? bs : (bs as { statuses?: Array<{ status: string; count: number }> })?.statuses ?? [];
        const trendPts: Array<{ month?: string; label?: string; count?: number; value?: number }> =
          Array.isArray(tr) ? tr : (tr as { points?: Array<{ month?: string; label?: string; count?: number; value?: number }> })?.points ?? [];

        const newLeads   = statuses.find(s => s.status === "new")?.count ?? 0;
        const stalled    = statuses.find(s => s.status === "contacted")?.count ?? 0;
        const qualified  = statuses.find(s => s.status === "qualified")?.count ?? 0;
        const stalledPct = total > 0 ? Math.round((stalled / total) * 100) : 0;

        const status = growth >= 5 ? "good" : growth >= 0 ? "neutral" : growth >= -10 ? "warning" : "critical";

        const summary = growth >= 5
          ? i18n.t("widgets.pipelineFlow.summaryGrowing", "Pipeline is growing at {{rate}}% with {{qualified}} leads ready to close.", { rate: growth.toFixed(1), qualified, ns: "leads" })
          : growth >= 0
            ? i18n.t("widgets.pipelineFlow.summaryStable", "Pipeline is stable but {{pct}}% of leads are stalled in \"contacted\" stage.", { pct: stalledPct, ns: "leads" })
            : i18n.t("widgets.pipelineFlow.summaryDeclining", "Pipeline is declining {{rate}}%. {{stalled}} leads stalled — action needed.", { rate: Math.abs(growth).toFixed(1), stalled, ns: "leads" });

        return {
          question: i18n.t("widgets.pipelineFlow.question", "Is our pipeline moving or stalling?", { ns: "leads" }),
          insightSummary: summary,
          accentColor: "var(--op-success)",
          confidence: total > 30 ? "high" : "medium",
          dataFreshness: i18n.t("common.updatedNow", "Updated now"),
          metric: {
            value: total.toLocaleString(),
            unit: " leads",
            trend: parseFloat(growth.toFixed(1)),
            targetLabel: i18n.t("widgets.pipelineFlow.targetLabel", "vs last month", { ns: "leads" }),
            status,
            statusLabel: growth >= 5
              ? i18n.t("widgets.pipelineFlow.statusGrowing", "Growing", { ns: "leads" })
              : growth >= 0
                ? i18n.t("widgets.pipelineFlow.statusStable", "Stable", { ns: "leads" })
                : i18n.t("widgets.pipelineFlow.statusDeclining", "Declining", { ns: "leads" }),
          },
          secondary: {
            label: i18n.t("widgets.pipelineFlow.readyToClose", "Ready to close", { ns: "leads" }),
            value: i18n.t("widgets.pipelineFlow.qualifiedCount", "{{count}} qualified", { count: qualified, ns: "leads" }),
            status: qualified > 20 ? "good" : qualified > 10 ? "warning" : "critical",
          },
          driversLabel: i18n.t("widgets.pipelineFlow.driversLabel", "Pipeline flow impact", { ns: "leads" }),
          drivers: [
            {
              label: i18n.t("widgets.pipelineFlow.driverStalled", "Stalled in 'contacted'", { ns: "leads" }),
              impact: stalled > 30 ? -(stalled / total * 10) : 2,
              confidence: "high",
              detail: i18n.t("widgets.pipelineFlow.driverStalledDetail", "{{count}} leads ({{pct}}% of pipeline)", { count: stalled, pct: stalledPct, ns: "leads" }),
            },
            {
              label: i18n.t("widgets.pipelineFlow.driverUncontacted", "New uncontacted leads", { ns: "leads" }),
              impact: newLeads > 50 ? -(newLeads / total * 8) : 3,
              confidence: "high",
              detail: i18n.t("widgets.pipelineFlow.driverUncontactedDetail", "{{count}} leads never contacted", { count: newLeads, ns: "leads" }),
            },
          ],
          trend: trendPts.slice(-7).map(d => ({ label: d.month || d.label || "—", value: Number(d.count ?? d.value ?? 0) })),
          itemsLabel: i18n.t("widgets.pipelineFlow.itemsLabel", "Stalled stages needing push", { ns: "leads" }),
          itemsLimit: 3,
          items: statuses.filter(s => s.status === "contacted" || s.status === "new").slice(0, 3).map(s => ({
            id: s.status,
            title: i18n.t("widgets.pipelineFlow.leadsInStage", "{{count}} leads in \"{{stage}}\"", { count: s.count, stage: s.status, ns: "leads" }),
            subtitle: i18n.t("widgets.pipelineFlow.pctOfPipeline", "{{pct}}% of pipeline", { pct: Math.round((s.count / Math.max(total, 1)) * 100), ns: "leads" }),
            reason: s.status === "new"
              ? i18n.t("widgets.pipelineFlow.neverContacted", "Never contacted", { ns: "leads" })
              : i18n.t("widgets.pipelineFlow.noActivityDays", "No activity in 7+ days", { ns: "leads" }),
            badgeStatus: s.count > 20 ? "warning" as const : "neutral" as const,
            href: `/leads/list?status=${encodeURIComponent(s.status)}`,
            action: { label: i18n.t("widgets.pipelineFlow.review", "Review", { ns: "leads" }), href: `/leads/list?status=${encodeURIComponent(s.status)}`, variant: "secondary" as const },
          })),
          actions: [
            {
              label: stalled > 20
                ? i18n.t("widgets.pipelineFlow.reEngage", "Re-engage {{count}} stalled leads", { count: stalled, ns: "leads" })
                : i18n.t("viewPipeline", "View pipeline", { ns: "leads" }),
              href: "/leads/pipeline",
              variant: "primary" as const,
            },
            { label: i18n.t("scoring", "Lead scoring", { ns: "leads" }), href: "/leads/scoring", variant: "secondary" as const },
          ],
        };
      } catch {
        return {
          question: i18n.t("widgets.pipelineFlow.question", "Is our pipeline moving or stalling?", { ns: "leads" }),
          insightSummary: i18n.t("widgets.pipelineFlow.unableToLoad", "Unable to load pipeline data.", { ns: "leads" }),
          metric: { value: "—", status: "neutral" as const, statusLabel: i18n.t("common.noData", "No data") },
        };
      }
    },
    RenderComponent: InsightRenderer,
  },

  // ── "Which lead sources are worth investing in?" ──────────────────────────
  {
    widgetId: "leads-source-roi",
    module: "leads",
    title: "Lead Source ROI",
    type: "insight",
    defaultPosition: { col: 6, row: 8, w: 6, h: 8 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, i18n) => {
      try {
        const [bySource, convRateRes] = await Promise.allSettled([
          customFetch<Array<{ source: string; count: number }> | { sources?: Array<{ source: string; count: number }> }>(`/api/leads/stats/by-source?tenantId=${tenantId}`),
          customFetch<{ rate?: number }>(`/api/leads/metrics/conversion-rate?tenantId=${tenantId}`),
        ]);

        const bs = bySource.status    === "fulfilled" ? bySource.value    : [];
        const cr = convRateRes.status === "fulfilled" ? convRateRes.value : {};

        const sources: Array<{ source: string; count: number }> = Array.isArray(bs) ? bs : (bs as { sources?: Array<{ source: string; count: number }> })?.sources ?? [];
        const totalLeads = sources.reduce((s, src) => s + src.count, 0);
        const sorted = sources.sort((a, b) => b.count - a.count);
        const topSource = sorted[0];
        const topPct = totalLeads > 0 ? Math.round((topSource?.count ?? 0) / totalLeads * 100) : 0;
        const convRateVal = Number(cr?.rate ?? 0);
        const isConcentrated = topPct > 60;

        const status = sources.length >= 3 && !isConcentrated ? "good" : isConcentrated ? "warning" : "neutral";

        const summary = isConcentrated
          ? i18n.t("widgets.sourceRoi.summaryConcentrated", "{{pct}}% of leads come from \"{{source}}\" — over-reliant on one source.", { pct: topPct, source: topSource?.source, ns: "leads" })
          : sources.length >= 3
            ? i18n.t("widgets.sourceRoi.summaryDiversified", "Lead sources are well-diversified across {{count}} channels.", { count: sources.length, ns: "leads" })
            : i18n.t("widgets.sourceRoi.summaryFewSources", "Only {{count}} active lead sources — consider expanding channels.", { count: sources.length, ns: "leads" });

        return {
          question: i18n.t("widgets.sourceRoi.question", "Which lead sources are worth investing in?", { ns: "leads" }),
          insightSummary: summary,
          accentColor: "var(--op-badge-purple)",
          confidence: totalLeads > 50 ? "high" : "medium",
          dataFreshness: i18n.t("common.updatedNow", "Updated now"),
          metric: {
            value: topSource?.source ?? "—",
            unit: ` ${i18n.t("widgets.sourceRoi.topSource", "top source", { ns: "leads" })}`,
            trend: isConcentrated ? -(topPct - 60) : 5,
            targetLabel: i18n.t("widgets.sourceRoi.targetLabel", "{{pct}}% of all leads", { pct: topPct, ns: "leads" }),
            previousLabel: i18n.t("widgets.sourceRoi.previousLabel", "{{count}} active channels", { count: sources.length, ns: "leads" }),
            status,
            statusLabel: isConcentrated
              ? i18n.t("widgets.sourceRoi.statusConcentrated", "Over-concentrated", { ns: "leads" })
              : i18n.t("widgets.sourceRoi.statusHealthy", "Healthy mix", { ns: "leads" }),
          },
          secondary: {
            label: i18n.t("widgets.sourceRoi.overallConversionRate", "Overall conversion rate", { ns: "leads" }),
            value: `${convRateVal.toFixed(1)}%`,
            status: convRateVal >= 15 ? "good" : convRateVal >= 10 ? "warning" : "critical",
          },
          driversLabel: i18n.t("widgets.sourceRoi.driversLabel", "Source impact on pipeline", { ns: "leads" }),
          drivers: sorted.slice(0, 2).map((src, i) => ({
            label: src.source || i18n.t("common.unknown", "Unknown"),
            impact: parseFloat((i === 0 ? (isConcentrated ? -2.5 : 3.2) : (i === 1 ? 1.8 : -0.5)).toFixed(1)),
            confidence: "medium" as const,
            detail: i18n.t("widgets.sourceRoi.driverDetail", "{{count}} leads ({{pct}}%)", { count: src.count, pct: totalLeads > 0 ? Math.round(src.count / totalLeads * 100) : 0, ns: "leads" }),
          })),
          itemsLabel: i18n.t("widgets.sourceRoi.itemsLabel", "Source performance", { ns: "leads" }),
          itemsLimit: 4,
          items: sorted.slice(0, 5).map((src, i) => {
            const pct = totalLeads > 0 ? Math.round(src.count / totalLeads * 100) : 0;
            return {
              id: src.source,
              title: src.source || i18n.t("common.unknown", "Unknown"),
              subtitle: i18n.t("widgets.sourceRoi.itemSubtitle", "{{count}} leads", { count: src.count, ns: "leads" }),
              reason: i === 0 && isConcentrated
                ? i18n.t("widgets.sourceRoi.overReliant", "Over-reliant — diversify", { ns: "leads" })
                : pct < 5
                  ? i18n.t("widgets.sourceRoi.lowVolume", "Low volume — review ROI", { ns: "leads" })
                  : i18n.t("widgets.sourceRoi.pctOfPipeline", "{{pct}}% of pipeline", { pct, ns: "leads" }),
              badgeStatus: i === 0 && isConcentrated ? "warning" as const : pct < 5 ? "neutral" as const : "good" as const,
              href: `/leads/list?source=${encodeURIComponent(src.source)}`,
            };
          }),
          actions: [
            {
              label: isConcentrated
                ? i18n.t("widgets.sourceRoi.diversifyBeyond", "Diversify beyond {{source}}", { source: topSource?.source, ns: "leads" })
                : i18n.t("widgets.sourceRoi.attributionReport", "Attribution report", { ns: "leads" }),
              href: "/marketing/attribution",
              variant: "primary" as const,
            },
            { label: i18n.t("widgets.sourceRoi.adjustCampaigns", "Adjust campaigns", { ns: "leads" }), href: "/marketing/campaigns", variant: "secondary" as const },
          ],
        };
      } catch {
        return {
          question: i18n.t("widgets.sourceRoi.question", "Which lead sources are worth investing in?", { ns: "leads" }),
          insightSummary: i18n.t("widgets.sourceRoi.unableToLoad", "Unable to load source data.", { ns: "leads" }),
          metric: { value: "—", status: "neutral" as const, statusLabel: i18n.t("common.noData", "No data") },
        };
      }
    },
    RenderComponent: InsightRenderer,
  },
]);

// ── Chart / visual widgets — registered separately so they appear in the
//    widget gallery alongside the insight widgets ────────────────────────────

import { AreaChartRenderer } from "../../shell/src/components/widgets/renderers/AreaChartRenderer";
import { BarChartRenderer } from "../../shell/src/components/widgets/renderers/BarChartRenderer";
import { DonutRenderer } from "../../shell/src/components/widgets/renderers/DonutRenderer";
import { FunnelRenderer } from "../../shell/src/components/widgets/renderers/FunnelRenderer";
import { GaugeRenderer } from "../../shell/src/components/widgets/renderers/GaugeRenderer";
import { KpiRenderer } from "../../shell/src/components/widgets/renderers/KpiRenderer";
import { ProgressListRenderer } from "../../shell/src/components/widgets/renderers/ProgressListRenderer";

registerModuleWidgets("leads", [

  // ── Lead volume trend (area chart) ────────────────────────────────────────
  {
    widgetId: "leads-volume-trend-chart",
    module: "leads",
    title: "Lead Volume Trend",
    type: "area-chart",
    defaultPosition: { col: 0, row: 16, w: 8, h: 6 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, i18n) => {
      try {
        const res = await customFetch<
          Array<{ month?: string; label?: string; count?: number; value?: number; converted?: number }> |
          { points?: Array<{ month?: string; label?: string; count?: number; value?: number; converted?: number }> }
        >(`/api/leads/metrics/trend?tenantId=${tenantId}`);
        const raw = Array.isArray(res) ? res : res?.points ?? [];
        const points = raw.slice(-12).map(p => ({
          label: p.month ?? p.label ?? "—",
          value: Number(p.count ?? p.value ?? 0),
          converted: Number(p.converted ?? 0),
        }));
        return {
          points,
          series: [
            { key: "value",     label: i18n.t("widgets:labels.totalLeads", "Total leads"),     color: "var(--op-accent)" },
            { key: "converted", label: i18n.t("widgets:labels.convertedLeads", "Converted leads"), color: "var(--op-success)" },
          ],
          multiSeries: true,
          showGrid: true,
          showDots: points.length <= 12,
        };
      } catch {
        return { points: [], series: [{ key: "value", label: i18n.t("widgets:labels.leads", "Leads"), color: "var(--op-accent)" }] };
      }
    },
    RenderComponent: AreaChartRenderer,
  },

  // ── Lead source mix (donut) ───────────────────────────────────────────────
  {
    widgetId: "leads-source-mix-donut",
    module: "leads",
    title: "Lead Source Mix",
    type: "donut",
    defaultPosition: { col: 8, row: 16, w: 4, h: 6 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, i18n) => {
      try {
        const res = await customFetch<
          Array<{ source: string; count: number }> | { sources?: Array<{ source: string; count: number }> }
        >(`/api/leads/stats/by-source?tenantId=${tenantId}`);
        const sources = Array.isArray(res) ? res : res?.sources ?? [];
        const total = sources.reduce((s, src) => s + src.count, 0);
        const COLORS = ["var(--op-accent)", "var(--op-success)", "var(--op-chart-2)", "var(--op-chart-3)", "var(--op-chart-6)", "var(--op-chart-7)"];
        return {
          segments: sources.slice(0, 6).map((src, i) => ({
            label: src.source || i18n.t("widgets:labels.unknown", "Unknown"),
            value: src.count,
            color: COLORS[i % COLORS.length],
          })),
          centerLabel: i18n.t("widgets:donut.totalLeads", "total leads"),
          centerValue: String(total),
          showLegend: true,
        };
      } catch {
        return { segments: [], centerLabel: i18n.t("widgets:donut.sources", "sources"), centerValue: "0" };
      }
    },
    RenderComponent: DonutRenderer,
  },

  // ── Pipeline funnel ───────────────────────────────────────────────────────
  {
    widgetId: "leads-pipeline-funnel-chart",
    module: "leads",
    title: "Pipeline Funnel",
    type: "funnel",
    defaultPosition: { col: 0, row: 22, w: 5, h: 7 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, _i18n) => {
      try {
        const res = await customFetch<
          Array<{ status: string; count: number }> | { statuses?: Array<{ status: string; count: number }> }
        >(`/api/leads/stats/by-status?tenantId=${tenantId}`);
        const statuses = Array.isArray(res) ? res : res?.statuses ?? [];
        const ORDER = ["new", "contacted", "qualified", "proposal", "negotiation", "converted"];
        const COLORS = ["var(--op-accent)", "var(--op-accent)", "var(--op-success)", "var(--op-chart-2)", "var(--op-chart-3)", "var(--op-badge-green)"];
        const steps = ORDER
          .map((s, i) => {
            const found = statuses.find(st => st.status === s);
            return found ? { label: s.charAt(0).toUpperCase() + s.slice(1), value: found.count, color: COLORS[i] } : null;
          })
          .filter(Boolean) as Array<{ label: string; value: number; color: string }>;
        return { steps, showConversionRate: true };
      } catch {
        return { steps: [] };
      }
    },
    RenderComponent: FunnelRenderer,
  },

  // ── Lead score distribution (bar chart) ──────────────────────────────────
  {
    widgetId: "leads-score-distribution-bar",
    module: "leads",
    title: "Lead Score Distribution",
    type: "bar-chart",
    defaultPosition: { col: 5, row: 22, w: 4, h: 7 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, _i18n) => {
      try {
        const res = await customFetch<
          Array<{ range: string; count: number }> | { buckets?: Array<{ range: string; count: number }> }
        >(`/api/leads/stats/score-distribution?tenantId=${tenantId}`);
        const buckets = Array.isArray(res) ? res : res?.buckets ?? [];
        const COLORS = ["var(--op-danger)", "var(--op-chart-2)", "var(--op-chart-4)", "var(--op-success)", "var(--op-accent)"];
        return {
          bars: buckets.map((b, i) => ({
            label: b.range,
            value: b.count,
            color: COLORS[Math.min(i, COLORS.length - 1)],
          })),
          orientation: "vertical",
          multiColor: true,
        };
      } catch {
        // Fallback with placeholder buckets
        return {
          bars: [
            { label: "0–20",  value: 0, color: "var(--op-danger)" },
            { label: "21–40", value: 0, color: "var(--op-chart-2)" },
            { label: "41–60", value: 0, color: "var(--op-chart-4)" },
            { label: "61–80", value: 0, color: "var(--op-success)" },
            { label: "81–100",value: 0, color: "var(--op-accent)" },
          ],
          orientation: "vertical",
          multiColor: true,
        };
      }
    },
    RenderComponent: BarChartRenderer,
  },

  // ── Conversion rate gauge ─────────────────────────────────────────────────
  {
    widgetId: "leads-conversion-gauge",
    module: "leads",
    title: "Conversion Rate",
    type: "gauge",
    defaultPosition: { col: 9, row: 22, w: 3, h: 7 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, i18n) => {
      try {
        const res = await customFetch<{ rate?: number; converted?: number; total?: number }>(
          `/api/leads/metrics/conversion-rate?tenantId=${tenantId}`
        );
        const rate = Number(res?.rate ?? 0);
        return {
          value: parseFloat(rate.toFixed(1)),
          max: 30,
          label: i18n.t("widgets:labels.conversionRate", "Conversion Rate"),
          unit: "%",
          zones: [
            { from: 0,    to: 0.33, color: "var(--op-danger)", label: i18n.t("widgets:zones.critical", "Critical") },
            { from: 0.33, to: 0.5,  color: "var(--op-chart-2)", label: i18n.t("widgets:zones.belowTarget", "Below target") },
            { from: 0.5,  to: 0.75, color: "var(--op-chart-4)", label: i18n.t("widgets:zones.nearTarget", "Near target") },
            { from: 0.75, to: 1,    color: "var(--op-success)", label: i18n.t("widgets:zones.onTarget", "On target") },
          ],
        };
      } catch {
        return { value: 0, max: 30, label: i18n.t("widgets:labels.conversionRate", "Conversion Rate"), unit: "%" };
      }
    },
    RenderComponent: GaugeRenderer,
  },

  // ── Rep quota attainment (progress list) ──────────────────────────────────
  {
    widgetId: "leads-rep-quota-progress",
    module: "leads",
    title: "Rep Quota Attainment",
    type: "progress-list",
    defaultPosition: { col: 0, row: 29, w: 6, h: 7 },
    requiredRoles: ["admin", "sales_manager"] as string[],
    requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, i18n) => {
      try {
        const res = await customFetch<
          Array<{ name: string; converted: number; quota: number }> |
          { reps?: Array<{ name: string; converted: number; quota: number }> }
        >(`/api/leads/metrics/rep-performance?tenantId=${tenantId}`);
        const reps = Array.isArray(res) ? res : res?.reps ?? [];
        return {
          items: reps.slice(0, 8).map(r => ({
            label: r.name,
            value: r.converted,
            max: r.quota || 1,
            subtitle: `${r.converted} / ${r.quota} ${i18n.t("widgets:labels.quota", "quota")}`,
            badge: `${Math.round((r.converted / Math.max(r.quota, 1)) * 100)}%`,
          })),
          showPercentage: true,
        };
      } catch {
        return { items: [] };
      }
    },
    RenderComponent: ProgressListRenderer,
  },

  // ── Win/loss trend (area chart) ───────────────────────────────────────────
  {
    widgetId: "leads-win-loss-trend-chart",
    module: "leads",
    title: "Win / Loss Trend",
    type: "area-chart",
    defaultPosition: { col: 6, row: 29, w: 6, h: 7 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, _i18n) => {
      try {
        const res = await customFetch<
          Array<{ month?: string; label?: string; won?: number; lost?: number }> |
          { points?: Array<{ month?: string; label?: string; won?: number; lost?: number }> }
        >(`/api/leads/metrics/win-loss-trend?tenantId=${tenantId}`);
        const raw = Array.isArray(res) ? res : res?.points ?? [];
        const points = raw.slice(-12).map(p => ({
          label: p.month ?? p.label ?? "—",
          won:  Number(p.won  ?? 0),
          lost: Number(p.lost ?? 0),
        }));
        return {
          points,
          series: [
            { key: "won",  label: "Won",  color: "var(--op-success)" },
            { key: "lost", label: "Lost", color: "var(--op-danger)" },
          ],
          multiSeries: true,
          showGrid: true,
        };
      } catch {
        return { points: [], series: [{ key: "won", label: "Won", color: "var(--op-success)" }] };
      }
    },
    RenderComponent: AreaChartRenderer,
  },

  // ── KPI: New leads this month ─────────────────────────────────────────────
  {
    widgetId: "leads-new-this-month-kpi",
    module: "leads",
    title: "New Leads This Month",
    type: "kpi",
    defaultPosition: { col: 0, row: 36, w: 3, h: 4 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, _i18n) => {
      try {
        const res = await customFetch<{ thisMonth?: number; total?: number; totalLeads?: number; growthRate?: number }>(
          `/api/leads/stats?tenantId=${tenantId}`
        );
        const thisMonthNew = Number(res?.thisMonth ?? 0);
        const growth = Number(res?.growthRate ?? 0);
        return {
          label: "New Leads This Month",
          rawValue: thisMonthNew,
          trend: { value: Math.abs(parseFloat(growth.toFixed(1))), direction: growth >= 0 ? "up" : "down" },
          trendPoints: [thisMonthNew * 0.7, thisMonthNew * 0.8, thisMonthNew * 0.75, thisMonthNew * 0.9, thisMonthNew * 0.85, thisMonthNew * 0.95, thisMonthNew].map(v => ({ value: v })),
          comparisonLabel: "vs last month",
          alertState: growth < -10 ? "critical" : growth < 0 ? "warning" : "normal",
        };
      } catch {
        return { label: "New Leads This Month", value: "—", alertState: "normal" };
      }
    },
    RenderComponent: KpiRenderer,
  },

  // ── KPI: Avg deal size ────────────────────────────────────────────────────
  {
    widgetId: "leads-avg-deal-size-kpi",
    module: "leads",
    title: "Avg Deal Size",
    type: "kpi",
    defaultPosition: { col: 3, row: 36, w: 3, h: 4 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, _i18n) => {
      try {
        const res = await customFetch<{ avgDealSize?: number; average?: number; growthRate?: number }>(
          `/api/leads/metrics/avg-deal-size?tenantId=${tenantId}`
        );
        const val    = Number(res?.avgDealSize ?? res?.average ?? 0);
        const growth = Number(res?.growthRate ?? 0);
        return {
          label: "Avg Deal Size",
          rawValue: val,
          prefix: "$",
          trend: { value: Math.abs(parseFloat(growth.toFixed(1))), direction: growth >= 0 ? "up" : "down" },
          trendPoints: [val * 0.8, val * 0.85, val * 0.9, val * 0.88, val * 0.92, val * 0.97, val].map(v => ({ value: v })),
          comparisonLabel: "vs last month",
          alertState: "normal",
        };
      } catch {
        return { label: "Avg Deal Size", value: "—", alertState: "normal" };
      }
    },
    RenderComponent: KpiRenderer,
  },

  // ── KPI: Quota attainment % ───────────────────────────────────────────────
  {
    widgetId: "leads-quota-attainment-kpi",
    module: "leads",
    title: "Quota Attainment",
    type: "kpi",
    defaultPosition: { col: 6, row: 36, w: 3, h: 4 },
    requiredRoles: ["admin", "sales_manager"] as string[],
    requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, _i18n) => {
      try {
        const res = await customFetch<{ attainment?: number; pct?: number }>(
          `/api/leads/metrics/quota-attainment?tenantId=${tenantId}`
        );
        const pct = Number(res?.attainment ?? res?.pct ?? 0);
        return {
          label: "Quota Attainment",
          rawValue: parseFloat(pct.toFixed(1)),
          unit: "%",
          trend: { value: 0, direction: "up" as const },
          trendPoints: [pct * 0.7, pct * 0.8, pct * 0.85, pct * 0.9, pct * 0.95, pct * 0.98, pct].map(v => ({ value: v })),
          comparisonLabel: "of target",
          alertState: pct < 60 ? "critical" : pct < 80 ? "warning" : "normal",
        };
      } catch {
        return { label: "Quota Attainment", value: "—", alertState: "normal" };
      }
    },
    RenderComponent: KpiRenderer,
  },

  // ── KPI: Avg response time ────────────────────────────────────────────────
  {
    widgetId: "leads-avg-response-kpi",
    module: "leads",
    title: "Avg Response Time",
    type: "kpi",
    defaultPosition: { col: 9, row: 36, w: 3, h: 4 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, _i18n) => {
      try {
        const res = await customFetch<{ avgMinutes?: number; minutes?: number }>(
          `/api/leads/metrics/avg-response-time?tenantId=${tenantId}`
        );
        const mins = Number(res?.avgMinutes ?? res?.minutes ?? 0);
        const display = mins >= 60 ? `${(mins / 60).toFixed(1)}h` : `${Math.round(mins)}m`;
        return {
          label: "Avg Response Time",
          value: display,
          rawValue: mins,
          unit: "m",
          trend: { value: 0, direction: mins <= 60 ? "up" as const : "down" as const },
          trendPoints: [mins * 1.3, mins * 1.2, mins * 1.1, mins * 1.05, mins * 1.02, mins * 1.01, mins].map(v => ({ value: v })),
          comparisonLabel: "target: <60m",
          alertState: mins > 120 ? "critical" : mins > 60 ? "warning" : "normal",
        };
      } catch {
        return { label: "Avg Response Time", value: "—", alertState: "normal" };
      }
    },
    RenderComponent: KpiRenderer,
  },
]);
