/**
 * Service widgets — decision engine approach.
 *
 *  1. service-case-load         → "Can our team handle the current case volume?"
 *  2. service-sla-risk          → "Are we at risk of breaching SLA commitments?"
 *  3. service-quality-signal    → "Are customers satisfied with our service?"
 *  4. service-agent-efficiency  → "Is our team resolving cases efficiently?"
 */
import { registerModuleWidgets } from "../../shell/src/lib/widgetRegistry";
import { InsightRenderer } from "../../shell/src/components/widgets/renderers/InsightRenderer";
import api from "@shared/lib/apiClient";


const ROLES = ["admin", "service_manager", "support_agent"] as const;
const PERMS = ["service:read"] as const;

registerModuleWidgets("service", [

  // ── 1. "Can our team handle the current case volume?" ─────────────────────
  {
    widgetId: "service-case-load",
    module: "service",
    title: "Case Load",
    type: "insight",
    defaultPosition: { col: 0, row: 0, w: 6, h: 7 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, i18n) => {
      try {
        const [openCases, byType, escalated] = await Promise.allSettled([
          api.get("/api/service/cases",             { params: { tenantId, status: "open", limit: 1 } }),
          api.get("/api/service/stats/by-type",     { params: { tenantId } }),
          api.get("/api/service/cases/escalated",   { params: { tenantId, limit: 5 } }),
        ]);

        const oc = openCases.status === "fulfilled" ? openCases.value.data : {};
        const bt = byType.status    === "fulfilled" ? byType.value.data    : {};
        const es = escalated.status === "fulfilled" ? escalated.value.data : [];

        const openCount = Number(oc?.total ?? oc?.count ?? (Array.isArray(oc) ? oc.length : 0));
        const types: Array<{ type: string; count: number }> = bt?.types ?? [];
        const escItems: Array<Record<string, unknown>> = Array.isArray(es) ? es : es?.cases ?? [];
        const TARGET = 50;

        const status = openCount <= TARGET ? "good" : openCount <= TARGET * 1.5 ? "warning" : "critical";

        const insightSummary = openCount <= TARGET
          ? i18n.t("service.widgets.caseLoad.summaryGood", "{{count}} open cases — within the {{target}}-case capacity target. {{escalated}}", { count: openCount, target: TARGET, escalated: escItems.length > 0 ? `${escItems.length} escalated need immediate attention.` : "No escalations." })
          : i18n.t("service.widgets.caseLoad.summaryWarning", "Case volume at {{count}} exceeds the {{target}}-case target by {{over}}. {{escalated}} escalated cases require immediate action.", { count: openCount, target: TARGET, over: openCount - TARGET, escalated: escItems.length });

        const confidence = openCount > 50 ? "high" : openCount > 20 ? "medium" : "low";

        return {
          question: i18n.t("service.widgets.caseLoad.question", "Can our team handle the current case volume?"),
          insightSummary,
          accentColor: "var(--op-accent)",
          confidence,
          dataFreshness: "Updated now",
          metric: {
            value: String(openCount),
            unit: " open cases",
            trend: openCount <= TARGET ? 5 : -(openCount - TARGET),
            targetLabel: `Target: <${TARGET} open`,
            status,
            statusLabel: openCount <= TARGET
              ? i18n.t("service.widgets.caseLoad.statusGood", "Within capacity")
              : openCount <= TARGET * 1.5
                ? i18n.t("service.widgets.caseLoad.statusWarning", "High volume")
                : i18n.t("service.widgets.caseLoad.statusCritical", "Overloaded"),
          },
          secondary: {
            label: "Escalated cases needing immediate action",
            value: `${escItems.length} escalated`,
            status: escItems.length > 0 ? "critical" : "good",
          },
          driversLabel: i18n.t("service.widgets.caseLoad.driversLabel", "Case volume by type"),
          drivers: types.slice(0, 3).map(t => ({
            label: t.type,
            impact: t.count > 10 ? -8 : 5,
            detail: `${t.count} cases`,
          })),
          itemsLabel: i18n.t("service.widgets.caseLoad.itemsLabel", "Escalated — needs immediate attention"),
          itemsLimit: 3,
          items: escItems.slice(0, 5).map(c => ({
            id: String(c.id ?? ""),
            title: String(c.title ?? c.subject ?? `CASE-${String(c.id ?? "").slice(0, 6)}`),
            subtitle: String(c.customerName ?? c.customer ?? "—"),
            reason: c.escalatedAt
              ? i18n.t("service.widgets.caseLoad.reasonEscalated", "Escalated {{hours}}h ago", { hours: Math.floor((Date.now() - new Date(String(c.escalatedAt)).getTime()) / 3600000) })
              : i18n.t("service.widgets.caseLoad.reasonEscalatedUnresolved", "Escalated — unresolved"),
            badge: i18n.t("service.widgets.caseLoad.badgeEscalated", "Escalated"),
            badgeStatus: "critical" as const,
            href: `/service/cases/${String(c.id ?? "")}`,
            action: { label: i18n.t("service.widgets.caseLoad.actionAssign", "Assign"), href: `/service/cases/${String(c.id ?? "")}`, variant: "danger" as const },
          })),
          actions: [
            {
              label: escItems.length > 0
                ? i18n.t("service.widgets.caseLoad.actionResolveEscalated", "Resolve {{count}} escalated cases", { count: escItems.length })
                : i18n.t("service.widgets.caseLoad.actionViewAll", "View all cases"),
              href: "/service",
              variant: "primary" as const,
            },
            { label: i18n.t("service.widgets.caseLoad.actionDispatch", "Dispatch board"), href: "/service/dispatch", variant: "secondary" as const },
          ],
        };
      } catch {
        return {
          question: i18n.t("service.widgets.caseLoad.question", "Can our team handle the current case volume?"),
          insightSummary: i18n.t("service.widgets.caseLoad.unableToLoad", "Unable to load case data."),
          metric: { value: "—", status: "neutral" as const, statusLabel: i18n.t("service.widgets.caseLoad.noData", "No data") },
        };
      }
    },
    RenderComponent: InsightRenderer,
  },

  // ── 2. "Are we at risk of breaching SLA commitments?" ─────────────────────
  {
    widgetId: "service-sla-risk",
    module: "service",
    title: "SLA Risk",
    type: "insight",
    defaultPosition: { col: 6, row: 0, w: 6, h: 7 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, i18n) => {
      try {
        const [slaBreach, slaBreached, avgRes] = await Promise.allSettled([
          api.get("/api/service/stats/sla-breach-rate", { params: { tenantId } }),
          api.get("/api/service/cases/sla-breached",    { params: { tenantId, limit: 5 } }),
          api.get("/api/service/stats/avg-resolution-time", { params: { tenantId } }),
        ]);

        const sl = slaBreach.status  === "fulfilled" ? slaBreach.value.data  : {};
        const sb = slaBreached.status === "fulfilled" ? slaBreached.value.data : [];
        const ar = avgRes.status     === "fulfilled" ? avgRes.value.data     : {};

        const breachRate = Number(sl?.rate ?? 0);
        const breachedItems: Array<Record<string, unknown>> = Array.isArray(sb) ? sb : sb?.cases ?? [];
        const hrs = Number(ar?.avgHours ?? ar?.hours ?? 0);
        const TARGET_BREACH = 5;

        const status = breachRate <= TARGET_BREACH ? "good" : breachRate <= TARGET_BREACH * 2 ? "warning" : "critical";

        const insightSummary = breachRate <= TARGET_BREACH
          ? i18n.t("service.widgets.slaRisk.summaryGood", "SLA compliance at {{compliance}}% — breach rate of {{rate}}% is within the {{target}}% target.", { compliance: (100 - breachRate).toFixed(1), rate: breachRate.toFixed(1), target: TARGET_BREACH })
          : i18n.t("service.widgets.slaRisk.summaryWarning", "SLA breach rate is {{rate}}%, {{over}}% above target. {{count}} cases currently in breach.", { rate: breachRate.toFixed(1), over: (breachRate - TARGET_BREACH).toFixed(1), count: breachedItems.length });

        const confidence = breachedItems.length > 20 ? "high" : breachedItems.length > 5 ? "medium" : "low";

        return {
          question: i18n.t("service.widgets.slaRisk.question", "Are we at risk of breaching SLA commitments?"),
          insightSummary,
          accentColor: "var(--op-warning)",
          confidence,
          dataFreshness: "Updated now",
          metric: {
            value: `${breachRate.toFixed(1)}%`,
            unit: " breach rate",
            trend: parseFloat((breachRate - 3).toFixed(1)),
            targetLabel: `Target: <${TARGET_BREACH}%`,
            previousLabel: `Avg resolution: ${hrs >= 24 ? `${(hrs / 24).toFixed(1)}d` : `${hrs.toFixed(1)}h`}`,
            status,
            statusLabel: breachRate <= TARGET_BREACH
              ? i18n.t("service.widgets.slaRisk.statusGood", "SLA compliant")
              : breachRate <= TARGET_BREACH * 2
                ? i18n.t("service.widgets.slaRisk.statusWarning", "Approaching limit")
                : i18n.t("service.widgets.slaRisk.statusCritical", "SLA at risk"),
          },
          secondary: {
            label: "Cases currently in breach",
            value: `${breachedItems.length} cases`,
            status: breachedItems.length > 0 ? "critical" : "good",
          },
          driversLabel: i18n.t("service.widgets.slaRisk.driversLabel", "SLA breach factors"),
          drivers: [
            {
              label: "Avg resolution time",
              impact: hrs <= 8 ? 10 : -15,
              detail: hrs >= 24 ? `${(hrs / 24).toFixed(1)}d` : `${hrs.toFixed(1)}h`,
            },
            {
              label: "Breach rate trend",
              impact: parseFloat((breachRate - 3).toFixed(1)),
              detail: `${breachRate.toFixed(1)}% this period`,
            },
            {
              label: "Active breaches",
              impact: -breachedItems.length * 5,
              detail: `${breachedItems.length} cases`,
            },
          ],
          itemsLabel: i18n.t("service.widgets.slaRisk.itemsLabel", "SLA breached — resolve now"),
          itemsLimit: 3,
          items: breachedItems.slice(0, 5).map(c => ({
            id: String(c.id ?? ""),
            title: String(c.title ?? c.subject ?? `CASE-${String(c.id ?? "").slice(0, 6)}`),
            subtitle: String(c.assigneeName ?? "Unassigned"),
            reason: c.slaBreachedAt
              ? i18n.t("service.widgets.slaRisk.reasonBreached", "SLA breached {{hours}}h ago", { hours: Math.floor((Date.now() - new Date(String(c.slaBreachedAt)).getTime()) / 3600000) })
              : i18n.t("service.widgets.slaRisk.reasonBreachedNow", "SLA breached — resolve now"),
            badge: i18n.t("service.widgets.slaRisk.badgeBreach", "SLA Breach"),
            badgeStatus: "critical" as const,
            href: `/service/cases/${String(c.id ?? "")}`,
            action: { label: i18n.t("service.widgets.slaRisk.actionResolve", "Resolve"), href: `/service/cases/${String(c.id ?? "")}`, variant: "danger" as const },
          })),
          actions: [
            {
              label: breachedItems.length > 0
                ? i18n.t("service.widgets.slaRisk.actionFixBreaches", "Fix {{count}} SLA breaches", { count: breachedItems.length })
                : i18n.t("service.widgets.slaRisk.actionManage", "SLA management"),
              href: "/service/sla",
              variant: "danger" as const,
            },
            { label: i18n.t("service.widgets.slaRisk.actionAllCases", "All cases"), href: "/service", variant: "secondary" as const },
          ],
        };
      } catch {
        return {
          question: i18n.t("service.widgets.slaRisk.question", "Are we at risk of breaching SLA commitments?"),
          insightSummary: i18n.t("service.widgets.slaRisk.unableToLoad", "Unable to load SLA data."),
          metric: { value: "—", status: "neutral" as const, statusLabel: i18n.t("service.widgets.slaRisk.noData", "No data") },
        };
      }
    },
    RenderComponent: InsightRenderer,
  },

  // ── 3. "Are customers satisfied with our service?" ────────────────────────
  {
    widgetId: "service-quality-signal",
    module: "service",
    title: "Customer Satisfaction",
    type: "insight",
    defaultPosition: { col: 0, row: 7, w: 6, h: 7 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, i18n) => {
      try {
        const [csat, fcr, resTrend] = await Promise.allSettled([
          api.get("/api/service/stats/csat",              { params: { tenantId } }),
          api.get("/api/service/stats/fcr",               { params: { tenantId } }),
          api.get("/api/service/stats/resolution-trend",  { params: { tenantId } }),
        ]);

        const cs = csat.status    === "fulfilled" ? csat.value.data    : {};
        const fc = fcr.status     === "fulfilled" ? fcr.value.data     : {};
        const rt = resTrend.status === "fulfilled" ? resTrend.value.data : {};

        const score = Number(cs?.score ?? 0);
        const fcrRate = Number(fc?.rate ?? 0);
        const trendPts: Array<{ month?: string; label?: string; hours?: number; value?: number }> =
          Array.isArray(rt) ? rt : rt?.points ?? [];
        const TARGET_CSAT = 4.0;

        const status = score >= TARGET_CSAT ? "good" : score >= TARGET_CSAT * 0.85 ? "warning" : "critical";

        const insightSummary = score >= TARGET_CSAT
          ? i18n.t("service.widgets.qualitySignal.summaryGood", "CSAT is {{score}}/5 — above the {{target}} target. First contact resolution at {{fcr}}%.", { score: score.toFixed(1), target: TARGET_CSAT, fcr: fcrRate.toFixed(1) })
          : i18n.t("service.widgets.qualitySignal.summaryWarning", "CSAT dropped to {{score}}/5, {{gap}} below target. FCR at {{fcr}}% is contributing to dissatisfaction.", { score: score.toFixed(1), gap: (TARGET_CSAT - score).toFixed(1), fcr: fcrRate.toFixed(1) });

        const confidence = trendPts.length > 20 ? "high" : trendPts.length > 5 ? "medium" : "low";

        return {
          question: i18n.t("service.widgets.qualitySignal.question", "Are customers satisfied with our service?"),
          insightSummary,
          accentColor: "var(--op-success)",
          confidence,
          dataFreshness: "Updated now",
          metric: {
            value: `${score.toFixed(1)}/5`,
            trend: parseFloat((score - 3.8).toFixed(1)),
            targetLabel: `Target: ${TARGET_CSAT}+`,
            previousLabel: `FCR: ${fcrRate.toFixed(1)}%`,
            status,
            statusLabel: score >= TARGET_CSAT
              ? i18n.t("service.widgets.qualitySignal.statusGood", "Above target")
              : score >= TARGET_CSAT * 0.85
                ? i18n.t("service.widgets.qualitySignal.statusWarning", "Below target")
                : i18n.t("service.widgets.qualitySignal.statusCritical", "Poor satisfaction"),
          },
          secondary: {
            label: "First contact resolution rate",
            value: `${fcrRate.toFixed(1)}%`,
            status: fcrRate >= 70 ? "good" : fcrRate >= 50 ? "warning" : "critical",
          },
          driversLabel: i18n.t("service.widgets.qualitySignal.driversLabel", "Satisfaction drivers"),
          drivers: [
            {
              label: "CSAT score",
              impact: parseFloat((score - 3.8).toFixed(1)),
              detail: `${score.toFixed(1)}/5 avg`,
            },
            {
              label: "First contact resolution",
              impact: fcrRate >= 70 ? 8 : -12,
              detail: `${fcrRate.toFixed(1)}%`,
            },
            {
              label: "Resolution time trend",
              impact: trendPts.length > 1 ? (trendPts[trendPts.length - 1]?.value ?? 0) < (trendPts[0]?.value ?? 0) ? 10 : -5 : 0,
              detail: "vs last period",
            },
          ],
          trend: trendPts.slice(-7).map(d => ({ label: d.month || d.label || "—", value: Number(d.hours ?? d.value ?? 0) })),
          actions: [
            { label: i18n.t("service.widgets.qualitySignal.actionFeedback", "View feedback"), href: "/service", variant: "primary" as const },
            { label: i18n.t("service.widgets.qualitySignal.actionTraining", "Agent training"), href: "/service/technicians", variant: "secondary" as const },
          ],
        };
      } catch {
        return {
          question: i18n.t("service.widgets.qualitySignal.question", "Are customers satisfied with our service?"),
          insightSummary: i18n.t("service.widgets.qualitySignal.unableToLoad", "Unable to load satisfaction data."),
          metric: { value: "—", status: "neutral" as const, statusLabel: i18n.t("service.widgets.qualitySignal.noData", "No data") },
        };
      }
    },
    RenderComponent: InsightRenderer,
  },

  // ── 4. "Is our team resolving cases efficiently?" ─────────────────────────
  {
    widgetId: "service-agent-efficiency",
    module: "service",
    title: "Agent Efficiency",
    type: "insight",
    defaultPosition: { col: 6, row: 7, w: 6, h: 7 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, i18n) => {
      try {
        const [agentPerf, avgRes] = await Promise.allSettled([
          api.get("/api/service/stats/agent-performance", { params: { tenantId, limit: 8 } }),
          api.get("/api/service/stats/avg-resolution-time", { params: { tenantId } }),
        ]);

        const ap = agentPerf.status === "fulfilled" ? agentPerf.value.data : {};
        const ar = avgRes.status    === "fulfilled" ? avgRes.value.data    : {};

        const agents: Array<{ name?: string; agentName?: string; resolved?: number; total?: number; rate?: number }> =
          Array.isArray(ap) ? ap : ap?.agents ?? [];
        const hrs = Number(ar?.avgHours ?? ar?.hours ?? 0);
        const TARGET_HRS = 8;

        const topAgent = agents.sort((a, b) => (b.resolved ?? 0) - (a.resolved ?? 0))[0];
        const totalResolved = agents.reduce((s, a) => s + (a.resolved ?? 0), 0);

        const status = hrs <= TARGET_HRS ? "good" : hrs <= TARGET_HRS * 2 ? "warning" : "critical";

        const insightSummary = hrs <= TARGET_HRS
          ? i18n.t("service.widgets.agentEfficiency.summaryGood", "Avg resolution time is {{hrs}}h — within the {{target}}h target. Team resolved {{count}} cases this period.", { hrs: hrs.toFixed(1), target: TARGET_HRS, count: totalResolved })
          : i18n.t("service.widgets.agentEfficiency.summaryWarning", "Avg resolution time is {{hrs}} — {{over}}h over target. {{count}} cases resolved.", { hrs: hrs >= 24 ? `${(hrs / 24).toFixed(1)}d` : `${hrs.toFixed(1)}h`, over: (hrs - TARGET_HRS).toFixed(1), count: totalResolved });

        const confidence = agents.length > 20 ? "high" : agents.length > 5 ? "medium" : "low";

        return {
          question: i18n.t("service.widgets.agentEfficiency.question", "Is our team resolving cases efficiently?"),
          insightSummary,
          accentColor: "var(--op-badge-purple)",
          confidence,
          dataFreshness: "Updated now",
          metric: {
            value: hrs >= 24 ? `${(hrs / 24).toFixed(1)}d` : `${hrs.toFixed(1)}h`,
            unit: " avg resolution",
            trend: parseFloat((hrs - 10).toFixed(1)),
            targetLabel: `Target: <${TARGET_HRS}h`,
            previousLabel: `${totalResolved} cases resolved`,
            status,
            statusLabel: hrs <= TARGET_HRS
              ? i18n.t("service.widgets.agentEfficiency.statusGood", "Efficient")
              : hrs <= TARGET_HRS * 2
                ? i18n.t("service.widgets.agentEfficiency.statusWarning", "Slowing down")
                : i18n.t("service.widgets.agentEfficiency.statusCritical", "Resolution too slow"),
          },
          secondary: {
            label: "Top performer",
            value: topAgent?.agentName ?? topAgent?.name ?? "—",
            status: "good",
          },
          driversLabel: i18n.t("service.widgets.agentEfficiency.driversLabel", "Agent performance"),
          drivers: agents.slice(0, 3).map(a => ({
            label: a.agentName || a.name || "Agent",
            impact: (a.resolved ?? 0) > 10 ? 15 : -5,
            detail: `${a.resolved ?? 0} resolved`,
          })),
          itemsLabel: i18n.t("service.widgets.agentEfficiency.itemsLabel", "Agent leaderboard"),
          itemsLimit: 4,
          items: agents.slice(0, 6).map((a, i) => ({
            id: String(i),
            title: a.agentName || a.name || "Agent",
            subtitle: `${a.resolved ?? 0} resolved`,
            reason: i === 0
              ? i18n.t("service.widgets.agentEfficiency.reasonTop", "Top performer this period")
              : (a.resolved ?? 0) < 3
                ? i18n.t("service.widgets.agentEfficiency.reasonLow", "Low resolution count")
                : i18n.t("service.widgets.agentEfficiency.reasonRank", "Rank #{{rank}}", { rank: i + 1 }),
            badge: `#${i + 1}`,
            badgeStatus: i === 0 ? "good" as const : i < 3 ? "neutral" as const : "warning" as const,
          })),
          actions: [
            { label: i18n.t("service.widgets.agentEfficiency.actionTechnicians", "Technician management"), href: "/service/technicians", variant: "secondary" as const },
          ],
        };
      } catch {
        return {
          question: i18n.t("service.widgets.agentEfficiency.question", "Is our team resolving cases efficiently?"),
          insightSummary: i18n.t("service.widgets.agentEfficiency.unableToLoad", "Unable to load agent data."),
          metric: { value: "—", status: "neutral" as const, statusLabel: i18n.t("service.widgets.agentEfficiency.noData", "No data") },
        };
      }
    },
    RenderComponent: InsightRenderer,
  },
]);
