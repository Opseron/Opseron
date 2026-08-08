/**
 * Projects widgets — decision engine approach.
 *
 *  1. projects-delivery-health  → "Are we delivering projects on time and on budget?"
 *  2. projects-risk-radar       → "Which projects are at risk of failing?"
 *  3. projects-team-capacity    → "Is our team overloaded or underutilized?"
 */
import { registerModuleWidgets } from "../../shell/src/lib/widgetRegistry";
import { InsightRenderer } from "../../shell/src/components/widgets/renderers/InsightRenderer";
import api from "@shared/lib/apiClient";


const ROLES = ["admin", "project_manager"] as const;
const PERMS = ["projects:read"] as const;

type JsonRow = Record<string, unknown>;

registerModuleWidgets("projects", [

  // ── 1. "Are we delivering projects on time and on budget?" ────────────────
  {
    widgetId: "projects-delivery-health",
    module: "projects",
    title: "Delivery Health",
    type: "insight",
    defaultPosition: { col: 0, row: 0, w: 6, h: 7 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, i18n) => {
      try {
        const [status, onTime, budgetUtil, completion] = await Promise.allSettled([
          api.get("/api/projects/stats/status",           { params: { tenantId } }),
          api.get("/api/projects/stats/on-time-delivery", { params: { tenantId } }),
          api.get("/api/projects/stats/budget-utilization",{ params: { tenantId } }),
          api.get("/api/projects/stats/completion",       { params: { tenantId } }),
        ]);

        const st = status.status     === "fulfilled" ? status.value.data     : {};
        const ot = onTime.status     === "fulfilled" ? onTime.value.data     : {};
        const bu = budgetUtil.status === "fulfilled" ? budgetUtil.value.data : {};
        const cp = completion.status === "fulfilled" ? completion.value.data : {};

        const activeCount = Number(st?.byStatus?.active ?? st?.active ?? 0);
        const onTimeRate  = Number(ot?.rate ?? 0);
        const budgetPct   = Number(bu?.rate ?? bu?.utilization ?? 0);
        const compRate    = Number(cp?.rate ?? 0);
        const TARGET_OT   = 80;

        const overallStatus = onTimeRate >= TARGET_OT && budgetPct <= 90 ? "good"
          : onTimeRate >= TARGET_OT * 0.8 ? "warning" : "critical";

        const insightSummary = onTimeRate >= TARGET_OT && budgetPct <= 90
          ? i18n.t("projects.widgets.deliveryHealth.summaryGood", "{{rate}}% of projects are on time with {{budget}}% budget used — delivery is healthy.", { rate: onTimeRate.toFixed(1), budget: budgetPct.toFixed(0) })
          : onTimeRate >= TARGET_OT * 0.8
            ? i18n.t("projects.widgets.deliveryHealth.summaryWarning", "On-time delivery at {{rate}}% is slipping below the {{target}}% target. Budget at {{budget}}%.", { rate: onTimeRate.toFixed(1), target: TARGET_OT, budget: budgetPct.toFixed(0) })
            : i18n.t("projects.widgets.deliveryHealth.summaryCritical", "Only {{rate}}% of projects are on time — {{gap}}% below target. {{count}} active projects.", { rate: onTimeRate.toFixed(1), gap: (TARGET_OT - onTimeRate).toFixed(1), count: activeCount });

        const confidence = activeCount > 20 ? "high" : activeCount > 5 ? "medium" : "low";

        return {
          question: i18n.t("projects.widgets.deliveryHealth.question", "Are we delivering projects on time and on budget?"),
          insightSummary,
          accentColor: "var(--op-accent)",
          confidence,
          dataFreshness: "Updated now",
          metric: {
            value: `${onTimeRate.toFixed(1)}%`,
            unit: " on-time delivery",
            trend: parseFloat((onTimeRate - 75).toFixed(1)),
            targetLabel: `Target: ${TARGET_OT}%`,
            previousLabel: `Budget: ${budgetPct.toFixed(0)}% used`,
            status: overallStatus,
            statusLabel: onTimeRate >= TARGET_OT
              ? i18n.t("projects.widgets.deliveryHealth.statusOnTrack", "On track")
              : onTimeRate >= TARGET_OT * 0.8
                ? i18n.t("projects.widgets.deliveryHealth.statusSlipping", "Slipping")
                : i18n.t("projects.widgets.deliveryHealth.statusBehind", "Behind schedule"),
          },
          secondary: {
            label: i18n.t("projects.widgets.deliveryHealth.taskCompletion", "Task completion rate"),
            value: `${compRate.toFixed(1)}%`,
            status: compRate >= 70 ? "good" : compRate >= 50 ? "warning" : "critical",
          },
          driversLabel: i18n.t("projects.widgets.deliveryHealth.driversLabel", "Delivery factors"),
          drivers: [
            { label: i18n.t("projects.widgets.deliveryHealth.driverOnTime", "On-time delivery"), impact: parseFloat((onTimeRate - 75).toFixed(1)), detail: `${onTimeRate.toFixed(1)}%` },
            { label: i18n.t("projects.widgets.deliveryHealth.driverBudget", "Budget utilization"), impact: budgetPct <= 80 ? 8 : -12, detail: `${budgetPct.toFixed(0)}% used` },
            { label: i18n.t("projects.widgets.deliveryHealth.driverCompletion", "Task completion"), impact: compRate >= 70 ? 10 : -8, detail: `${compRate.toFixed(1)}%` },
          ],
          actions: [
            { label: i18n.t("projects.widgets.deliveryHealth.projectList", "Project list"), href: "/projects/list", variant: "secondary" as const },
            { label: i18n.t("projects.widgets.deliveryHealth.ganttView", "Gantt view"), href: "/projects/gantt-view", variant: "primary" as const },
          ],
        };
      } catch {
        return { question: i18n.t("projects.widgets.deliveryHealth.question", "Are we delivering projects on time and on budget?"), insightSummary: i18n.t("projects.widgets.deliveryHealth.unableToLoad", "Unable to load delivery data."), metric: { value: "—", status: "neutral" as const, statusLabel: i18n.t("common.noData", "No data") } };
      }
    },
    RenderComponent: InsightRenderer,
  },

  // ── 2. "Which projects are at risk of failing?" ───────────────────────────
  {
    widgetId: "projects-risk-radar",
    module: "projects",
    title: "Risk Radar",
    type: "insight",
    defaultPosition: { col: 6, row: 0, w: 6, h: 7 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, i18n) => {
      try {
        const [atRisk, overdueTasks, milestones] = await Promise.allSettled([
          api.get("/api/projects/at-risk",             { params: { tenantId, limit: 5 } }),
          api.get("/api/projects/tasks/overdue",       { params: { tenantId } }),
          api.get("/api/projects/milestones/upcoming", { params: { tenantId, limit: 5 } }),
        ]);

        const ar = atRisk.status     === "fulfilled" ? atRisk.value.data     : [];
        const od = overdueTasks.status === "fulfilled" ? overdueTasks.value.data : [];
        const ms = milestones.status === "fulfilled" ? milestones.value.data : [];

        const atRiskItems: JsonRow[] = Array.isArray(ar) ? ar as JsonRow[] : (ar as Record<string, unknown>)?.projects as JsonRow[] ?? [];
        const overdueCount = Array.isArray(od) ? od.length : Number((od as Record<string, unknown>)?.count ?? 0);
        const msItems: JsonRow[] = Array.isArray(ms) ? ms as JsonRow[] : (ms as Record<string, unknown>)?.milestones as JsonRow[] ?? [];

        const status = atRiskItems.length === 0 && overdueCount === 0 ? "good"
          : atRiskItems.length <= 2 ? "warning" : "critical";

        const insightSummary = atRiskItems.length === 0 && overdueCount === 0
          ? i18n.t("projects.widgets.riskRadar.summaryGood", "No projects at risk — all {{count}} upcoming milestones are on track.", { count: msItems.length })
          : atRiskItems.length <= 2
            ? i18n.t("projects.widgets.riskRadar.summaryWarning", "{{count}} project{{plural}} at risk with {{overdue}} overdue tasks — monitor closely.", { count: atRiskItems.length, plural: atRiskItems.length > 1 ? "s" : "", overdue: overdueCount })
            : i18n.t("projects.widgets.riskRadar.summaryCritical", "{{count}} projects at risk of failing with {{overdue}} overdue tasks — immediate action required.", { count: atRiskItems.length, overdue: overdueCount });

        const confidence = atRiskItems.length > 20 ? "high" : atRiskItems.length > 5 ? "medium" : "low";

        return {
          question: i18n.t("projects.widgets.riskRadar.question", "Which projects are at risk of failing?"),
          insightSummary,
          accentColor: "var(--op-danger)",
          confidence,
          dataFreshness: "Updated now",
          metric: {
            value: String(atRiskItems.length),
            unit: " projects at risk",
            trend: atRiskItems.length > 0 ? -atRiskItems.length * 10 : 5,
            targetLabel: `${overdueCount} overdue tasks`,
            status,
            statusLabel: atRiskItems.length === 0
              ? i18n.t("projects.widgets.riskRadar.statusNoRisk", "No risk detected")
              : atRiskItems.length <= 2
                ? i18n.t("projects.widgets.riskRadar.statusMonitor", "Monitor closely")
                : i18n.t("projects.widgets.riskRadar.statusImmediate", "Immediate action needed"),
          },
          secondary: {
            label: i18n.t("projects.widgets.riskRadar.upcomingMilestones", "Upcoming milestones"),
            value: i18n.t("projects.widgets.riskRadar.thisWeek", "{{count}} this week", { count: msItems.length }),
            status: msItems.length > 3 ? "warning" : "neutral",
          },
          driversLabel: i18n.t("projects.widgets.riskRadar.driversLabel", "Risk factors"),
          drivers: [
            { label: i18n.t("projects.widgets.riskRadar.driverAtRisk", "Projects at risk"), impact: -atRiskItems.length * 15, detail: `${atRiskItems.length} projects` },
            { label: i18n.t("projects.widgets.riskRadar.driverOverdue", "Overdue tasks"), impact: -overdueCount * 5, detail: `${overdueCount} tasks` },
            { label: i18n.t("projects.widgets.riskRadar.driverMilestones", "Upcoming milestones"), impact: msItems.length > 3 ? -8 : 5, detail: `${msItems.length} due soon` },
          ],
          itemsLabel: i18n.t("projects.widgets.riskRadar.itemsLabel", "At-risk projects — act now"),
          itemsLimit: 3,
          items: atRiskItems.slice(0, 5).map(p => ({
            id: String(p.id ?? ""),
            title: String(p.name ?? p.title ?? "Project"),
            subtitle: String(p.riskReason ?? p.status ?? "—"),
            reason: p.riskReason
              ? String(p.riskReason)
              : p.daysOverdue
                ? i18n.t("projects.widgets.riskRadar.daysOverdue", "{{days}}d overdue — at risk", { days: p.daysOverdue })
                : i18n.t("projects.widgets.riskRadar.riskDetected", "Risk detected — review now"),
            badge: i18n.t("projects.widgets.riskRadar.atRiskBadge", "At Risk"),
            badgeStatus: "critical" as const,
            href: `/projects/${String(p.id ?? "")}`,
            action: { label: i18n.t("projects.widgets.riskRadar.review", "Review"), href: `/projects/${String(p.id ?? "")}`, variant: "danger" as const },
          })),
          actions: [
            {
              label: atRiskItems.length > 0
                ? i18n.t("projects.widgets.riskRadar.reviewAtRisk", "Review {{count}} at-risk projects", { count: atRiskItems.length })
                : i18n.t("projects.widgets.riskRadar.allProjects", "All projects"),
              href: "/projects/list",
              variant: atRiskItems.length > 0 ? "danger" as const : "secondary" as const,
            },
            { label: i18n.t("projects.widgets.riskRadar.resourceBoard", "Resource board"), href: "/projects/resource-board", variant: "primary" as const },
          ],
        };
      } catch {
        return { question: i18n.t("projects.widgets.riskRadar.question", "Which projects are at risk of failing?"), insightSummary: i18n.t("projects.widgets.riskRadar.unableToLoad", "Unable to load risk data."), metric: { value: "—", status: "neutral" as const, statusLabel: i18n.t("common.noData", "No data") } };
      }
    },
    RenderComponent: InsightRenderer,
  },

  // ── 3. "Is our team overloaded or underutilized?" ─────────────────────────
  {
    widgetId: "projects-team-capacity",
    module: "projects",
    title: "Team Capacity",
    type: "insight",
    defaultPosition: { col: 0, row: 7, w: 6, h: 7 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, i18n) => {
      try {
        const [teamUtil, resources, hoursTrend] = await Promise.allSettled([
          api.get("/api/projects/stats/team-utilization", { params: { tenantId } }),
          api.get("/api/projects/resources/allocation",   { params: { tenantId, limit: 5 } }),
          api.get("/api/projects/stats/hours-trend",      { params: { tenantId } }),
        ]);

        const tu = teamUtil.status  === "fulfilled" ? teamUtil.value.data  : {};
        const rs = resources.status === "fulfilled" ? resources.value.data : [];
        const ht = hoursTrend.status === "fulfilled" ? hoursTrend.value.data : {};

        const utilRate = Number(tu?.rate ?? 0);
        const rsItems: JsonRow[] = Array.isArray(rs) ? rs as JsonRow[] : (rs as Record<string, unknown>)?.resources as JsonRow[] ?? [];
        const htPts: Array<{ month: string; hours: number }> = Array.isArray(ht) ? ht : ht?.points ?? [];
        const TARGET_UTIL = 75;
        const overloaded = rsItems.filter(r => Number(r.allocation ?? 0) > 90).length;

        const status = utilRate >= TARGET_UTIL && utilRate <= 90 ? "good"
          : utilRate > 90 ? "warning"
          : utilRate < 50 ? "warning" : "neutral";

        const insightSummary = utilRate > 90
          ? i18n.t("projects.widgets.teamCapacity.summaryOverloaded", "Team utilization is {{rate}}% — overloaded. {{count}} team members above 90% allocation.", { rate: utilRate.toFixed(1), count: overloaded })
          : utilRate >= TARGET_UTIL
            ? i18n.t("projects.widgets.teamCapacity.summaryOptimal", "Team utilization is {{rate}}% — optimal. {{count}} resources tracked across active projects.", { rate: utilRate.toFixed(1), count: rsItems.length })
            : i18n.t("projects.widgets.teamCapacity.summaryUnder", "Team is underutilized at {{rate}}% — {{gap}}% below the {{target}}% target.", { rate: utilRate.toFixed(1), gap: (TARGET_UTIL - utilRate).toFixed(1), target: TARGET_UTIL });

        const confidence = rsItems.length > 20 ? "high" : rsItems.length > 5 ? "medium" : "low";

        return {
          question: i18n.t("projects.widgets.teamCapacity.question", "Is our team overloaded or underutilized?"),
          insightSummary,
          accentColor: "var(--op-badge-purple)",
          confidence,
          dataFreshness: "Updated now",
          metric: {
            value: `${utilRate.toFixed(1)}%`,
            unit: " team utilization",
            trend: parseFloat((utilRate - 70).toFixed(1)),
            targetLabel: `Target: ${TARGET_UTIL}–90%`,
            status,
            statusLabel: utilRate > 90
              ? i18n.t("projects.widgets.teamCapacity.statusOverloaded", "Overloaded")
              : utilRate >= TARGET_UTIL
                ? i18n.t("projects.widgets.teamCapacity.statusOptimal", "Optimal")
                : utilRate >= 50
                  ? i18n.t("projects.widgets.teamCapacity.statusUnder", "Underutilized")
                  : i18n.t("projects.widgets.teamCapacity.statusVeryLow", "Very low utilization"),
          },
          secondary: {
            label: i18n.t("projects.widgets.teamCapacity.resourcesTracked", "Resources tracked"),
            value: i18n.t("projects.widgets.teamCapacity.teamMembers", "{{count}} team members", { count: rsItems.length }),
          },
          driversLabel: i18n.t("projects.widgets.teamCapacity.driversLabel", "Capacity factors"),
          drivers: [
            { label: i18n.t("projects.widgets.teamCapacity.driverUtil", "Team utilization"), impact: parseFloat((utilRate - 70).toFixed(1)), detail: `${utilRate.toFixed(1)}%` },
            { label: i18n.t("projects.widgets.teamCapacity.driverAssignments", "Active assignments"), impact: rsItems.length > 5 ? 8 : -5, detail: `${rsItems.length} resources` },
            { label: i18n.t("projects.widgets.teamCapacity.driverHours", "Hours trend"), impact: htPts.length > 1 ? (htPts[htPts.length - 1]?.hours ?? 0) > (htPts[0]?.hours ?? 0) ? 10 : -5 : 0, detail: "vs last period" },
          ],
          trend: htPts.slice(-7).map(d => ({ label: d.month, value: d.hours })),
          itemsLabel: i18n.t("projects.widgets.teamCapacity.itemsLabel", "Resource allocation"),
          itemsLimit: 3,
          items: rsItems.slice(0, 5).map(r => ({
            id: String(r.id ?? r.userId ?? ""),
            title: String(r.name ?? r.userName ?? "Resource"),
            subtitle: String(r.projectName ?? `${Number(r.allocation ?? 0)}% allocated`),
            reason: Number(r.allocation ?? 0) > 90
              ? i18n.t("projects.widgets.teamCapacity.overloaded", "{{pct}}% allocated — overloaded", { pct: Number(r.allocation ?? 0) })
              : i18n.t("projects.widgets.teamCapacity.allocated", "{{pct}}% allocated", { pct: Number(r.allocation ?? 0) }),
            badge: Number(r.allocation ?? 0) > 90
              ? i18n.t("projects.widgets.teamCapacity.overloadedBadge", "Overloaded")
              : i18n.t("projects.widgets.teamCapacity.activeBadge", "Active"),
            badgeStatus: Number(r.allocation ?? 0) > 90 ? "warning" as const : "good" as const,
          })),
          actions: [
            { label: i18n.t("projects.widgets.teamCapacity.resourcePlanning", "Resource planning"), href: "/projects/resources", variant: "primary" as const },
            { label: i18n.t("projects.widgets.teamCapacity.timeTracking", "Time tracking"), href: "/projects/time/log", variant: "secondary" as const },
          ],
        };
      } catch {
        return { question: i18n.t("projects.widgets.teamCapacity.question", "Is our team overloaded or underutilized?"), insightSummary: i18n.t("projects.widgets.teamCapacity.unableToLoad", "Unable to load capacity data."), metric: { value: "—", status: "neutral" as const, statusLabel: i18n.t("common.noData", "No data") } };
      }
    },
    RenderComponent: InsightRenderer,
  },
]);

// ── Chart / visual widgets ────────────────────────────────────────────────────
import { AreaChartRenderer } from "../../shell/src/components/widgets/renderers/AreaChartRenderer";
import { BarChartRenderer } from "../../shell/src/components/widgets/renderers/BarChartRenderer";
import { DonutRenderer } from "../../shell/src/components/widgets/renderers/DonutRenderer";
import { GaugeRenderer } from "../../shell/src/components/widgets/renderers/GaugeRenderer";
import { KpiRenderer } from "../../shell/src/components/widgets/renderers/KpiRenderer";
import { ProgressListRenderer } from "../../shell/src/components/widgets/renderers/ProgressListRenderer";
import { FunnelRenderer } from "../../shell/src/components/widgets/renderers/FunnelRenderer";

registerModuleWidgets("projects", [

  // ── Project status distribution (donut) ───────────────────────────────────
  {
    widgetId: "projects-status-donut",
    module: "projects",
    title: "Project Status Distribution",
    type: "donut",
    defaultPosition: { col: 0, row: 14, w: 4, h: 6 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, i18n) => {
      try {
        const res = await api.get("/api/projects/stats/by-status", { params: { tenantId } });
        const raw: Array<{ status: string; count: number }> =
          Array.isArray(res.data) ? res.data : res.data?.statuses ?? [];
        const COLORS: Record<string, string> = {
          "on-track": "var(--op-success)", "at-risk": "var(--op-chart-2)", "delayed": "var(--op-danger)",
          "completed": "var(--op-accent)", "on-hold": "var(--op-gray-400)",
        };
        const total = raw.reduce((s, r) => s + r.count, 0);
        return {
          segments: raw.map(r => ({
            label: r.status.replace(/-/g, " ").replace(/\b\w/g, c => c.toUpperCase()),
            value: r.count,
            color: COLORS[r.status] ?? "var(--op-gray-400)",
          })),
          centerLabel: i18n.t("widgets:donut.projects", "projects"),
          centerValue: String(total),
          showLegend: true,
        };
      } catch {
        return { segments: [], centerLabel: i18n.t("widgets:donut.projects", "projects"), centerValue: "0" };
      }
    },
    RenderComponent: DonutRenderer,
  },

  // ── Budget utilization by project (progress list) ─────────────────────────
  {
    widgetId: "projects-budget-utilization-list",
    module: "projects",
    title: "Budget Utilization",
    type: "progress-list",
    defaultPosition: { col: 4, row: 14, w: 5, h: 6 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, i18n) => {
      try {
        const res = await api.get("/api/projects/stats/budget-utilization", { params: { tenantId } });
        const projects: Array<{ name: string; spent: number; budget: number }> =
          Array.isArray(res.data) ? res.data : res.data?.projects ?? [];
        return {
          items: projects.slice(0, 8).map(p => ({
            label: p.name,
            value: p.spent,
            max: p.budget || 1,
            subtitle: `$${(p.spent / 1000).toFixed(0)}K / $${(p.budget / 1000).toFixed(0)}K`,
            badge: p.spent > p.budget ? i18n.t("widgets:labels.overBudget", "Over budget") : undefined,
          })),
          showPercentage: true,
        };
      } catch {
        return { items: [] };
      }
    },
    RenderComponent: ProgressListRenderer,
  },

  // ── Resource utilization gauge ────────────────────────────────────────────
  {
    widgetId: "projects-resource-gauge",
    module: "projects",
    title: "Team Utilization",
    type: "gauge",
    defaultPosition: { col: 9, row: 14, w: 3, h: 6 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, i18n) => {
      try {
        const res = await api.get("/api/projects/stats/resource-utilization", { params: { tenantId } });
        const pct = Number(res.data?.utilization ?? res.data?.pct ?? 0);
        return {
          value: parseFloat(pct.toFixed(1)),
          max: 100,
          label: i18n.t("widgets:labels.teamUtilization", "Team Utilization"),
          unit: "%",
          zones: [
            { from: 0,    to: 0.4,  color: "var(--op-gray-400)", label: i18n.t("widgets:zones.underutilized", "Underutilized") },
            { from: 0.4,  to: 0.7,  color: "var(--op-success)", label: i18n.t("widgets:zones.healthy", "Healthy") },
            { from: 0.7,  to: 0.9,  color: "var(--op-chart-4)", label: i18n.t("widgets:zones.highLoad", "High load") },
            { from: 0.9,  to: 1,    color: "var(--op-danger)", label: i18n.t("widgets:zones.overloaded", "Overloaded") },
          ],
        };
      } catch {
        return { value: 0, max: 100, label: i18n.t("widgets:labels.teamUtilization", "Team Utilization"), unit: "%" };
      }
    },
    RenderComponent: GaugeRenderer,
  },

  // ── Task completion trend (area chart) ────────────────────────────────────
  {
    widgetId: "projects-task-completion-chart",
    module: "projects",
    title: "Task Completion Trend",
    type: "area-chart",
    defaultPosition: { col: 0, row: 20, w: 8, h: 6 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, i18n) => {
      try {
        const res = await api.get("/api/projects/stats/task-trend", { params: { tenantId } });
        const raw: Array<{ week?: string; label?: string; completed?: number; created?: number }> =
          Array.isArray(res.data) ? res.data : res.data?.points ?? [];
        const points = raw.slice(-12).map(p => ({
          label:     p.week ?? p.label ?? "—",
          completed: Number(p.completed ?? 0),
          created:   Number(p.created   ?? 0),
        }));
        return {
          points,
          series: [
            { key: "completed", label: i18n.t("widgets:labels.completed", "Completed"), color: "var(--op-success)" },
            { key: "created",   label: i18n.t("widgets:labels.created", "Created"),   color: "var(--op-accent)" },
          ],
          multiSeries: true,
          showGrid: true,
        };
      } catch {
        return { points: [], series: [{ key: "completed", label: i18n.t("widgets:labels.completed", "Completed"), color: "var(--op-success)" }] };
      }
    },
    RenderComponent: AreaChartRenderer,
  },

  // ── Milestone completion funnel ───────────────────────────────────────────
  {
    widgetId: "projects-milestone-funnel",
    module: "projects",
    title: "Milestone Progress",
    type: "funnel",
    defaultPosition: { col: 8, row: 20, w: 4, h: 6 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, _i18n) => {
      try {
        const res = await api.get("/api/projects/stats/milestone-summary", { params: { tenantId } });
        const raw: Array<{ stage: string; count: number }> =
          Array.isArray(res.data) ? res.data : res.data?.stages ?? [];
        const ORDER = ["planned", "in-progress", "review", "completed"];
        const COLORS = ["var(--op-accent)", "var(--op-chart-2)", "var(--op-chart-4)", "var(--op-success)"];
        const steps = ORDER
          .map((s, i) => {
            const found = raw.find(r => r.stage === s);
            return found ? { label: s.replace(/-/g, " ").replace(/\b\w/g, c => c.toUpperCase()), value: found.count, color: COLORS[i] } : null;
          })
          .filter(Boolean) as Array<{ label: string; value: number; color: string }>;
        return { steps, showConversionRate: true };
      } catch {
        return { steps: [] };
      }
    },
    RenderComponent: FunnelRenderer,
  },

  // ── Hours logged by team member (horizontal bar) ──────────────────────────
  {
    widgetId: "projects-hours-by-member-bar",
    module: "projects",
    title: "Hours Logged by Member",
    type: "bar-chart",
    defaultPosition: { col: 0, row: 26, w: 6, h: 6 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, _i18n) => {
      try {
        const res = await api.get("/api/projects/stats/hours-by-member", { params: { tenantId } });
        const members: Array<{ name: string; hours: number }> =
          Array.isArray(res.data) ? res.data : res.data?.members ?? [];
        return {
          bars: members.slice(0, 10).map(m => ({
            label: m.name,
            value: m.hours,
          })),
          orientation: "horizontal",
          multiColor: true,
        };
      } catch {
        return { bars: [], orientation: "horizontal" };
      }
    },
    RenderComponent: BarChartRenderer,
  },

  // ── KPI: Active projects ──────────────────────────────────────────────────
  {
    widgetId: "projects-active-kpi",
    module: "projects",
    title: "Active Projects",
    type: "kpi",
    defaultPosition: { col: 6, row: 26, w: 3, h: 3 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, i18n) => {
      try {
        const res = await api.get("/api/projects/stats", { params: { tenantId } });
        const active = Number(res.data?.active ?? res.data?.total ?? 0);
        const onTrack = Number(res.data?.onTrack ?? 0);
        return {
          label: i18n.t("widgets:labels.activeProjects", "Active Projects"),
          rawValue: active,
          trend: { value: 0, direction: "up" as const },
          trendPoints: [active * 0.7, active * 0.8, active * 0.85, active * 0.9, active * 0.95, active * 0.98, active].map(v => ({ value: v })),
          comparisonLabel: `${onTrack} on track`,
          alertState: "normal",
        };
      } catch {
        return { label: i18n.t("widgets:labels.activeProjects", "Active Projects"), value: "—", alertState: "normal" };
      }
    },
    RenderComponent: KpiRenderer,
  },

  // ── KPI: On-time delivery rate ────────────────────────────────────────────
  {
    widgetId: "projects-on-time-kpi",
    module: "projects",
    title: "On-Time Delivery",
    type: "kpi",
    defaultPosition: { col: 9, row: 26, w: 3, h: 3 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, i18n) => {
      try {
        const res = await api.get("/api/projects/stats/on-time-delivery", { params: { tenantId } });
        const pct = Number(res.data?.rate ?? res.data?.pct ?? 0);
        return {
          label: i18n.t("widgets:labels.onTimeDelivery", "On-Time Delivery"),
          rawValue: parseFloat(pct.toFixed(1)),
          unit: "%",
          trend: { value: 0, direction: pct >= 80 ? "up" as const : "down" as const },
          trendPoints: [pct * 0.8, pct * 0.85, pct * 0.88, pct * 0.92, pct * 0.95, pct * 0.98, pct].map(v => ({ value: v })),
          comparisonLabel: "target: 80%+",
          alertState: pct < 60 ? "critical" : pct < 80 ? "warning" : "normal",
        };
      } catch {
        return { label: i18n.t("widgets:labels.onTimeDelivery", "On-Time Delivery"), value: "—", alertState: "normal" };
      }
    },
    RenderComponent: KpiRenderer,
  },
]);
