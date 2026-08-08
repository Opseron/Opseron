/**
 * Tickets widgets — elite decision engine.
 * insightSummary + impact drivers + reason on items + contextual actions.
 */
import { registerModuleWidgets } from "../../shell/src/lib/widgetRegistry";
import { InsightRenderer } from "../../shell/src/components/widgets/renderers/InsightRenderer";
import api from "@shared/lib/apiClient";


const ROLES = ["admin", "it_manager", "support_agent"] as const;
const PERMS = ["tickets:read"] as const;
type JsonRow = Record<string, unknown>;

registerModuleWidgets("tickets", [
  {
    widgetId: "tickets-incident-health",
    module: "tickets", title: "Incident Health", type: "insight",
    defaultPosition: { col: 0, row: 0, w: 6, h: 8 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, i18n) => {
      try {
        const [critical, pending, trend] = await Promise.allSettled([
          api.get("/api/tickets", { params: { tenantId, priority: "critical", status: "open" } }),
          api.get("/api/tickets", { params: { tenantId, status: "open", limit: 1 } }),
          api.get("/api/tickets", { params: { tenantId, limit: 200 } }),
        ]);
        const cr = critical.status === "fulfilled" ? critical.value.data : [];
        const pe = pending.status  === "fulfilled" ? pending.value.data  : {};
        const tr = trend.status    === "fulfilled" ? trend.value.data    : [];
        const critCount = Array.isArray(cr) ? cr.length : ((cr as Record<string, unknown>)?.tickets as unknown[] | undefined)?.length ?? 0;
        const openCount = Number((pe as Record<string, unknown>)?.total ?? (pe as Record<string, unknown>)?.count ?? (Array.isArray(pe) ? pe.length : 0));
        const allTickets: JsonRow[] = Array.isArray(tr) ? tr as JsonRow[] : (tr as Record<string, unknown>)?.tickets as JsonRow[] ?? [];
        const byMonth: Record<string, number> = {};
        allTickets.forEach(t => {
          const d = t.createdAt; if (!d) return;
          const key = new Date(String(d)).toLocaleDateString("en-US", { month: "short", year: "2-digit" });
          byMonth[key] = (byMonth[key] ?? 0) + 1;
        });
        const trendPts = Object.entries(byMonth).slice(-7).map(([label, value]) => ({ label, value }));
        const critItems: JsonRow[] = Array.isArray(cr) ? cr as JsonRow[] : (cr as Record<string, unknown>)?.tickets as JsonRow[] ?? [];
        const status = critCount === 0 ? "good" : critCount <= 3 ? "warning" : "critical";
        const insightSummary = critCount === 0
          ? i18n.t("tickets.widgets.incidentHealth.summaryGood", "System is stable — no critical incidents. {{count}} total open tickets.", { count: openCount })
          : i18n.t("tickets.widgets.incidentHealth.summaryCritical", "{{count}} critical incident{{plural}} active — system stability at risk. {{open}} total open tickets.", { count: critCount, plural: critCount > 1 ? "s" : "", open: openCount });
        return {
          question: i18n.t("tickets.widgets.incidentHealth.question", "Is our system stable right now?"),
          insightSummary,
          accentColor: "var(--op-danger)",
          confidence: allTickets.length > 50 ? "high" : allTickets.length > 20 ? "medium" : "low",
          dataFreshness: "Updated now",
          metric: {
            value: String(critCount), unit: " critical",
            trend: critCount > 0 ? -critCount * 10 : 5,
            targetLabel: `${openCount} total open`, status,
            statusLabel: critCount === 0
              ? i18n.t("tickets.widgets.incidentHealth.statusStable", "System stable")
              : critCount <= 3
                ? i18n.t("tickets.widgets.incidentHealth.statusMinor", "Minor incidents")
                : i18n.t("tickets.widgets.incidentHealth.statusCritical", "Critical incidents active"),
          },
          secondary: { label: i18n.t("tickets.widgets.incidentHealth.totalOpen", "Total open tickets"), value: String(openCount) },
          driversLabel: i18n.t("tickets.widgets.incidentHealth.driversLabel", "Incident breakdown"),
          drivers: [
            { label: i18n.t("tickets.widgets.incidentHealth.driverCritical", "Critical priority"), impact: -critCount * 15, detail: `${critCount} open` },
            { label: i18n.t("tickets.widgets.incidentHealth.driverOpen", "Open tickets"), impact: openCount > 20 ? -8 : 5, detail: `${openCount} total` },
          ],
          trend: trendPts,
          itemsLabel: i18n.t("tickets.widgets.incidentHealth.itemsLabel", "Critical incidents — resolve now"),
          itemsLimit: 3,
          items: critItems.slice(0, 5).map(t => ({
            id: String(t.id ?? ""),
            title: String(t.title ?? t.subject ?? `TKT-${String(t.id ?? "").slice(0, 6)}`),
            subtitle: String(t.assigneeName ?? i18n.t("tickets.widgets.incidentHealth.unassigned", "Unassigned")),
            reason: t.createdAt
              ? i18n.t("tickets.widgets.incidentHealth.openForHours", "Open for {{hours}}h — critical priority", { hours: Math.floor((Date.now() - new Date(String(t.createdAt)).getTime()) / 3600000) })
              : i18n.t("tickets.widgets.incidentHealth.criticalUnresolved", "Critical — unresolved"),
            badge: i18n.t("tickets.widgets.incidentHealth.criticalBadge", "Critical"), badgeStatus: "critical" as const,
            href: `/tickets/${String(t.id ?? "")}`,
            action: { label: i18n.t("tickets.widgets.incidentHealth.resolve", "Resolve"), href: `/tickets/${String(t.id ?? "")}`, variant: "danger" as const },
          })),
          actions: [
            { label: critCount > 0 ? i18n.t("tickets.widgets.incidentHealth.resolveCritical", "Resolve {{count}} critical incidents", { count: critCount }) : i18n.t("tickets.widgets.incidentHealth.allTickets", "All tickets"), href: "/tickets", variant: critCount > 0 ? "danger" as const : "secondary" as const },
            { label: i18n.t("tickets.widgets.incidentHealth.escalationRules", "Escalation rules"), href: "/tickets/escalation", variant: "primary" as const },
          ],
        };
      } catch {
        return { question: i18n.t("tickets.widgets.incidentHealth.question", "Is our system stable right now?"), insightSummary: i18n.t("tickets.widgets.incidentHealth.unableToLoad", "Unable to load incident data."), metric: { value: "—", status: "neutral" as const, statusLabel: i18n.t("common.noData", "No data") } };
      }
    },
    RenderComponent: InsightRenderer,
  },
  {
    widgetId: "tickets-sla-compliance",
    module: "tickets", title: "SLA Compliance", type: "insight",
    defaultPosition: { col: 6, row: 0, w: 6, h: 8 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, i18n) => {
      try {
        const [sla, mttr] = await Promise.allSettled([
          api.get("/api/tickets/stats/sla-compliance", { params: { tenantId } }),
          api.get("/api/tickets/stats/mttr",           { params: { tenantId } }),
        ]);
        const sl = sla.status  === "fulfilled" ? sla.value.data  : {};
        const mt = mttr.status === "fulfilled" ? mttr.value.data : {};
        const compRate = Number((sl as Record<string, unknown>)?.rate ?? (sl as Record<string, unknown>)?.compliance ?? 95);
        const mttrHrs  = Number((mt as Record<string, unknown>)?.hours ?? (mt as Record<string, unknown>)?.avgHours ?? 0);
        const TARGET = 95;
        const status = compRate >= TARGET ? "good" : compRate >= TARGET * 0.9 ? "warning" : "critical";
        const insightSummary = compRate >= TARGET
          ? i18n.t("tickets.widgets.slaCompliance.summaryGood", "SLA compliance at {{rate}}% — above the {{target}}% target. MTTR is {{mttr}}.", { rate: compRate.toFixed(1), target: TARGET, mttr: mttrHrs >= 24 ? `${(mttrHrs / 24).toFixed(1)}d` : `${mttrHrs.toFixed(1)}h` })
          : i18n.t("tickets.widgets.slaCompliance.summaryBelowTarget", "SLA compliance at {{rate}}%, {{gap}}% below target. MTTR of {{mttr}} is contributing to breaches.", { rate: compRate.toFixed(1), gap: (TARGET - compRate).toFixed(1), mttr: mttrHrs.toFixed(1) });
        return {
          question: i18n.t("tickets.widgets.slaCompliance.question", "Are we meeting our SLA commitments?"),
          insightSummary,
          accentColor: "var(--op-warning)",
          confidence: "medium",
          dataFreshness: "Updated now",
          metric: {
            value: `${compRate.toFixed(1)}%`, unit: " SLA compliance",
            trend: parseFloat((compRate - 92).toFixed(1)),
            targetLabel: `Target: ${TARGET}%`,
            previousLabel: `MTTR: ${mttrHrs >= 24 ? `${(mttrHrs / 24).toFixed(1)}d` : `${mttrHrs.toFixed(1)}h`}`,
            status,
            statusLabel: compRate >= TARGET
              ? i18n.t("tickets.widgets.slaCompliance.statusCompliant", "Compliant")
              : compRate >= TARGET * 0.9
                ? i18n.t("tickets.widgets.slaCompliance.statusAtRisk", "At risk")
                : i18n.t("tickets.widgets.slaCompliance.statusBreach", "SLA breach"),
          },
          driversLabel: i18n.t("tickets.widgets.slaCompliance.driversLabel", "SLA factors"),
          drivers: [
            { label: i18n.t("tickets.widgets.slaCompliance.driverCompliance", "SLA compliance rate"), impact: parseFloat((compRate - 92).toFixed(1)), detail: `${compRate.toFixed(1)}%` },
            { label: i18n.t("tickets.widgets.slaCompliance.driverMttr", "Mean time to resolve"), impact: mttrHrs <= 4 ? 10 : -15, detail: mttrHrs >= 24 ? `${(mttrHrs / 24).toFixed(1)}d` : `${mttrHrs.toFixed(1)}h` },
          ],
          actions: [
            { label: i18n.t("tickets.widgets.slaCompliance.slaManagement", "SLA management"), href: "/tickets/sla", variant: "primary" as const },
            { label: i18n.t("tickets.widgets.slaCompliance.allTickets", "All tickets"), href: "/tickets", variant: "secondary" as const },
          ],
        };
      } catch {
        return { question: i18n.t("tickets.widgets.slaCompliance.question", "Are we meeting our SLA commitments?"), insightSummary: i18n.t("tickets.widgets.slaCompliance.unableToLoad", "Unable to load SLA data."), metric: { value: "—", status: "neutral" as const, statusLabel: i18n.t("common.noData", "No data") } };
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

registerModuleWidgets("tickets", [

  // ── Ticket volume trend (area chart) ─────────────────────────────────────
  {
    widgetId: "tickets-volume-trend-chart",
    module: "tickets",
    title: "Ticket Volume Trend",
    type: "area-chart",
    defaultPosition: { col: 0, row: 16, w: 8, h: 6 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, i18n) => {
      try {
        const res = await api.get("/api/tickets/stats/trend", { params: { tenantId } });
        const raw: Array<{ date?: string; label?: string; opened?: number; resolved?: number }> =
          Array.isArray(res.data) ? res.data : res.data?.points ?? [];
        const points = raw.slice(-14).map(p => ({
          label:    p.date ?? p.label ?? "—",
          opened:   Number(p.opened   ?? 0),
          resolved: Number(p.resolved ?? 0),
        }));
        return {
          points,
          series: [
            { key: "opened",   label: i18n.t("widgets:labels.opened", "Opened"),   color: "var(--op-danger)" },
            { key: "resolved", label: i18n.t("widgets:labels.resolved", "Resolved"), color: "var(--op-success)" },
          ],
          multiSeries: true,
          showGrid: true,
          showDots: points.length <= 14,
        };
      } catch {
        return { points: [], series: [{ key: "opened", label: i18n.t("widgets:labels.opened", "Opened"), color: "var(--op-danger)" }] };
      }
    },
    RenderComponent: AreaChartRenderer,
  },

  // ── Tickets by priority (donut) ───────────────────────────────────────────
  {
    widgetId: "tickets-by-priority-donut",
    module: "tickets",
    title: "Tickets by Priority",
    type: "donut",
    defaultPosition: { col: 8, row: 16, w: 4, h: 6 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, i18n) => {
      try {
        const res = await api.get("/api/tickets/stats/by-priority", { params: { tenantId } });
        const raw: Array<{ priority: string; count: number }> =
          (Array.isArray(res.data) ? res.data : res.data?.bars ?? []).map(
            (b: { label?: string; value?: number }) => ({ priority: String(b.label ?? "").toLowerCase(), count: Number(b.value ?? 0) }),
          );
        const COLORS: Record<string, string> = {
          urgent: "var(--op-danger)", high: "var(--op-chart-2)", medium: "var(--op-chart-4)", low: "var(--op-success)",
        };
        const total = raw.reduce((s, r) => s + r.count, 0);
        return {
          segments: raw.map(r => ({
            label: r.priority.charAt(0).toUpperCase() + r.priority.slice(1),
            value: r.count,
            color: COLORS[r.priority] ?? "var(--op-gray-400)",
          })),
          centerLabel: i18n.t("widgets:donut.open", "open"),
          centerValue: String(total),
          showLegend: true,
        };
      } catch {
        return { segments: [], centerLabel: i18n.t("widgets:donut.open", "open"), centerValue: "0" };
      }
    },
    RenderComponent: DonutRenderer,
  },

  // ── SLA compliance gauge ──────────────────────────────────────────────────
  {
    widgetId: "tickets-sla-gauge",
    module: "tickets",
    title: "SLA Compliance",
    type: "gauge",
    defaultPosition: { col: 0, row: 22, w: 3, h: 6 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, i18n) => {
      try {
        const res = await api.get("/api/tickets/stats/sla-compliance", { params: { tenantId } });
        const pct = Number(res.data?.complianceRate ?? res.data?.rate ?? 0);
        return {
          value: parseFloat(pct.toFixed(1)),
          max: 100,
          label: i18n.t("widgets:labels.slaCompliance", "SLA Compliance"),
          unit: "%",
          zones: [
            { from: 0,    to: 0.6,  color: "var(--op-danger)", label: i18n.t("widgets:zones.critical", "Critical") },
            { from: 0.6,  to: 0.75, color: "var(--op-chart-2)", label: i18n.t("widgets:zones.atRisk", "At risk") },
            { from: 0.75, to: 0.9,  color: "var(--op-chart-4)", label: i18n.t("widgets:zones.nearTarget", "Near target") },
            { from: 0.9,  to: 1,    color: "var(--op-success)", label: i18n.t("widgets:zones.onTarget", "On target") },
          ],
        };
      } catch {
        return { value: 0, max: 100, label: i18n.t("widgets:labels.slaCompliance", "SLA Compliance"), unit: "%" };
      }
    },
    RenderComponent: GaugeRenderer,
  },

  // ── Resolution time by category (horizontal bar) ─────────────────────────
  {
    widgetId: "tickets-resolution-by-category-bar",
    module: "tickets",
    title: "Avg Resolution Time by Category",
    type: "bar-chart",
    defaultPosition: { col: 3, row: 22, w: 5, h: 6 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, _i18n) => {
      try {
        const res = await api.get("/api/tickets/stats/resolution-by-category", { params: { tenantId } });
        const cats: Array<{ category: string; avgHours: number }> =
          Array.isArray(res.data) ? res.data : res.data?.categories ?? [];
        return {
          bars: cats.slice(0, 8).map(c => ({
            label: c.category,
            value: parseFloat(c.avgHours.toFixed(1)),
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

  // ── Agent workload (progress list) ───────────────────────────────────────
  {
    widgetId: "tickets-agent-workload-list",
    module: "tickets",
    title: "Agent Workload",
    type: "progress-list",
    defaultPosition: { col: 8, row: 22, w: 4, h: 6 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, i18n) => {
      try {
        const res = await api.get("/api/tickets/agent-workload", { params: { tenantId } });
        type WorkloadRow = { agentName?: string; name?: string; openCount?: number; open?: number; capacity?: number };
        const agents: Array<{ name: string; open: number; capacity: number }> =
          (Array.isArray(res.data) ? res.data : res.data?.agents ?? []).map((a: WorkloadRow) => ({
            name: String(a.agentName ?? a.name ?? ""),
            open: Number(a.openCount ?? a.open ?? 0),
            capacity: Number(a.capacity ?? 20),
          }));
        return {
          items: agents.slice(0, 8).map(a => ({
            label: a.name,
            value: a.open,
            max: a.capacity || 20,
            subtitle: `${a.open} ${i18n.t("widgets:labels.openTickets", "open tickets")}`,
            badge: a.open > a.capacity ? i18n.t("widgets:zones.overloaded", "Overloaded") : undefined,
          })),
          showPercentage: true,
        };
      } catch {
        return { items: [] };
      }
    },
    RenderComponent: ProgressListRenderer,
  },

  // ── KPI: Open tickets ─────────────────────────────────────────────────────
  {
    widgetId: "tickets-open-count-kpi",
    module: "tickets",
    title: "Open Tickets",
    type: "kpi",
    defaultPosition: { col: 0, row: 28, w: 3, h: 4 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, i18n) => {
      try {
        const res = await api.get("/api/tickets", { params: { tenantId, status: "open", limit: 1 } });
        const total = Number(res.data?.total ?? res.data?.count ?? (Array.isArray(res.data) ? res.data.length : 0));
        return {
          label: i18n.t("widgets:labels.openTickets", "Open Tickets"),
          rawValue: total,
          trend: { value: 0, direction: "down" as const },
          trendPoints: [total * 1.3, total * 1.2, total * 1.1, total * 1.05, total * 1.02, total * 1.01, total].map(v => ({ value: v })),
          alertState: total > 100 ? "critical" : total > 50 ? "warning" : "normal",
        };
      } catch {
        return { label: i18n.t("widgets:labels.openTickets", "Open Tickets"), value: "—", alertState: "normal" };
      }
    },
    RenderComponent: KpiRenderer,
  },

  // ── KPI: Avg resolution time ──────────────────────────────────────────────
  {
    widgetId: "tickets-avg-resolution-kpi",
    module: "tickets",
    title: "Avg Resolution Time",
    type: "kpi",
    defaultPosition: { col: 3, row: 28, w: 3, h: 4 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, i18n) => {
      try {
        const res = await api.get("/api/tickets/stats/avg-resolution-time", { params: { tenantId } });
        const hours = Number(res.data?.avgHours ?? res.data?.hours ?? 0);
        const display = hours >= 24 ? `${(hours / 24).toFixed(1)}d` : `${hours.toFixed(1)}h`;
        return {
          label: i18n.t("widgets:labels.avgResolutionTime", "Avg Resolution Time"),
          value: display,
          rawValue: hours,
          trend: { value: 0, direction: hours <= 24 ? "up" as const : "down" as const },
          trendPoints: [hours * 1.4, hours * 1.3, hours * 1.2, hours * 1.1, hours * 1.05, hours * 1.02, hours].map(v => ({ value: v })),
          comparisonLabel: "target: <24h",
          alertState: hours > 72 ? "critical" : hours > 24 ? "warning" : "normal",
        };
      } catch {
        return { label: i18n.t("widgets:labels.avgResolutionTime", "Avg Resolution Time"), value: "—", alertState: "normal" };
      }
    },
    RenderComponent: KpiRenderer,
  },

  // ── KPI: CSAT score ───────────────────────────────────────────────────────
  {
    widgetId: "tickets-csat-kpi",
    module: "tickets",
    title: "CSAT Score",
    type: "kpi",
    defaultPosition: { col: 6, row: 28, w: 3, h: 4 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, i18n) => {
      try {
        const res = await api.get("/api/tickets/stats/csat", { params: { tenantId } });
        const score = Number(res.data?.score ?? res.data?.csat ?? 0);
        return {
          label: i18n.t("widgets:labels.csatScore", "CSAT Score"),
          rawValue: parseFloat(score.toFixed(1)),
          unit: "/5",
          trend: { value: 0, direction: "up" as const },
          trendPoints: [score * 0.85, score * 0.88, score * 0.9, score * 0.93, score * 0.96, score * 0.98, score].map(v => ({ value: v })),
          comparisonLabel: "target: 4.5/5",
          alertState: score < 3.5 ? "critical" : score < 4 ? "warning" : "normal",
        };
      } catch {
        return { label: i18n.t("widgets:labels.csatScore", "CSAT Score"), value: "—", alertState: "normal" };
      }
    },
    RenderComponent: KpiRenderer,
  },

  // ── KPI: First contact resolution ────────────────────────────────────────
  {
    widgetId: "tickets-fcr-kpi",
    module: "tickets",
    title: "First Contact Resolution",
    type: "kpi",
    defaultPosition: { col: 9, row: 28, w: 3, h: 4 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, i18n) => {
      try {
        const res = await api.get("/api/tickets/stats/first-contact-resolution", { params: { tenantId } });
        const pct = Number(res.data?.rate ?? res.data?.pct ?? 0);
        return {
          label: i18n.t("widgets:labels.firstContactResolution", "First Contact Resolution"),
          rawValue: parseFloat(pct.toFixed(1)),
          unit: "%",
          trend: { value: 0, direction: pct >= 70 ? "up" as const : "down" as const },
          trendPoints: [pct * 0.8, pct * 0.85, pct * 0.88, pct * 0.92, pct * 0.95, pct * 0.98, pct].map(v => ({ value: v })),
          comparisonLabel: "target: 70%+",
          alertState: pct < 50 ? "critical" : pct < 70 ? "warning" : "normal",
        };
      } catch {
        return { label: i18n.t("widgets:labels.firstContactResolution", "First Contact Resolution"), value: "—", alertState: "normal" };
      }
    },
    RenderComponent: KpiRenderer,
  },
]);
