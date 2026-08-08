/**
 * Reports widgets — elite decision engine.
 * insightSummary + impact drivers + reason on items + contextual actions.
 */
import { registerModuleWidgets } from "../../shell/src/lib/widgetRegistry";
import { InsightRenderer } from "../../shell/src/components/widgets/renderers/InsightRenderer";
import api from "@shared/lib/apiClient";


const ROLES = ["admin", "reports_manager"] as const;
const PERMS = ["reports:read"] as const;
type JsonRow = Record<string, unknown>;

registerModuleWidgets("reports", [

  // ── "Is our reporting pipeline healthy?" ─────────────────────────────────
  {
    widgetId: "reports-pipeline-health",
    module: "reports", title: "Reporting Pipeline Health", type: "insight",
    defaultPosition: { col: 0, row: 0, w: 6, h: 8 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, i18n) => {
      try {
        const [generated, failed, avgTime, freshness] = await Promise.allSettled([
          api.get("/api/reports/stats/generated", { params: { tenantId } }),
          api.get("/api/reports/stats/failed", { params: { tenantId } }),
          api.get("/api/reports/stats/avg-generation-time", { params: { tenantId } }),
          api.get("/api/reports/stats/data-freshness", { params: { tenantId } }),
        ]);

        const gen = generated.status === "fulfilled" ? generated.value.data : {};
        const fail = failed.status === "fulfilled" ? failed.value.data : {};
        const avg = avgTime.status === "fulfilled" ? avgTime.value.data : {};
        const fresh = freshness.status === "fulfilled" ? freshness.value.data : {};

        const genCount = Number((gen as JsonRow)?.count ?? 0);
        const failCount = Number((fail as JsonRow)?.count ?? 0);
        const avgMs = Number((avg as JsonRow)?.avgMs ?? (avg as JsonRow)?.ms ?? 0);
        const staleMins = Number((fresh as JsonRow)?.staleMins ?? (fresh as JsonRow)?.minutes ?? 0);

        const failRate = genCount > 0 ? Math.round((failCount / genCount) * 100) : 0;
        const avgSec = avgMs >= 1000 ? `${(avgMs / 1000).toFixed(1)}s` : `${avgMs}ms`;
        const status = failCount === 0 ? "good" : failCount <= 3 ? "warning" : "critical";

        const insightSummary = failCount === 0
          ? i18n.t("reports.widgets.pipelineHealth.summaryGood", "All {{count}} reports generated successfully. Avg generation time {{avg}}.", { count: genCount, avg: avgSec })
          : i18n.t("reports.widgets.pipelineHealth.summaryWarning", "{{failed}} report{{plural}} failed ({{rate}}% failure rate). {{success}} succeeded.", { failed: failCount, plural: failCount > 1 ? "s" : "", rate: failRate, success: genCount - failCount });

        const failItems: JsonRow[] = [];
        try {
          const failRes = await api.get("/api/reports/failed", { params: { tenantId, limit: 5 } });
          const d = failRes.data;
          const arr: JsonRow[] = Array.isArray(d) ? d as JsonRow[] : (d as JsonRow)?.reports as JsonRow[] ?? [];
          failItems.push(...arr.slice(0, 5));
        } catch { /* ignore */ }

        return {
          question: i18n.t("reports.widgets.pipelineHealth.question", "Is our reporting pipeline healthy?"),
          insightSummary,
          accentColor: "var(--op-accent)",
          confidence: genCount > 10 ? "high" : genCount > 0 ? "medium" : "low",
          dataFreshness: staleMins > 0 ? `Data ${staleMins < 60 ? `${staleMins}m` : `${(staleMins / 60).toFixed(1)}h`} old` : "Updated now",
          metric: {
            value: String(genCount),
            unit: " reports",
            trend: failCount > 0 ? -failRate : 5,
            targetLabel: `${failCount} failed`,
            previousLabel: `Avg: ${avgSec}`,
            status,
            statusLabel: failCount === 0
              ? i18n.t("reports.widgets.pipelineHealth.statusGood", "All healthy")
              : failCount <= 3
                ? i18n.t("reports.widgets.pipelineHealth.statusWarning", "Minor failures")
                : i18n.t("reports.widgets.pipelineHealth.statusCritical", "Pipeline degraded"),
          },
          secondary: {
            label: "Data freshness",
            value: staleMins < 60 ? `${staleMins}m ago` : `${(staleMins / 60).toFixed(1)}h ago`,
            status: staleMins > 120 ? "warning" : "good",
          },
          driversLabel: i18n.t("reports.widgets.pipelineHealth.driversLabel", "Pipeline impact"),
          drivers: [
            { label: "Failed reports", impact: failCount > 0 ? -(failRate * 2) : 5, confidence: "high", detail: `${failCount} failures` },
            { label: "Generation speed", impact: avgMs > 5000 ? -8 : avgMs > 2000 ? -3 : 5, confidence: "medium", detail: `Avg ${avgSec}` },
          ],
          itemsLabel: i18n.t("reports.widgets.pipelineHealth.itemsLabel", "Failed reports — needs retry"),
          itemsLimit: 3,
          items: failItems.map(r => ({
            id: String(r.id ?? ""),
            title: String(r.name ?? r.title ?? "Report"),
            subtitle: String(r.error ?? r.failureReason ?? "Unknown error"),
            reason: r.failedAt
              ? i18n.t("reports.widgets.pipelineHealth.reasonFailed", "Failed {{mins}}min ago", { mins: Math.floor((Date.now() - new Date(String(r.failedAt)).getTime()) / 60000) })
              : i18n.t("reports.widgets.pipelineHealth.reasonFailedRetry", "Failed — needs retry"),
            badgeStatus: "critical" as const,
            href: `/reports/${String(r.id ?? "")}`,
            action: { label: i18n.t("reports.widgets.pipelineHealth.actionRetry", "Retry"), href: `/reports/${String(r.id ?? "")}`, variant: "danger" as const },
          })),
          actions: [
            { label: failCount > 0 ? i18n.t("reports.widgets.pipelineHealth.actionRetryFailed", "Retry {{count}} failed reports", { count: failCount }) : i18n.t("reports.widgets.pipelineHealth.actionViewAll", "View all reports"), href: "/reports", variant: failCount > 0 ? "danger" as const : "secondary" as const },
            { label: i18n.t("reports.widgets.pipelineHealth.actionScheduled", "Scheduled queue"), href: "/reports/scheduled", variant: "primary" as const },
          ],
        };
      } catch {
        return {
          question: i18n.t("reports.widgets.pipelineHealth.question", "Is our reporting pipeline healthy?"),
          insightSummary: i18n.t("reports.widgets.pipelineHealth.unableToLoad", "Unable to load report data."),
          metric: { value: "—", status: "neutral" as const, statusLabel: i18n.t("reports.widgets.pipelineHealth.noData", "No data") },
        };
      }
    },
    RenderComponent: InsightRenderer,
  },

  // ── "Are scheduled reports running on time?" ─────────────────────────────
  {
    widgetId: "reports-schedule-compliance",
    module: "reports", title: "Schedule Compliance", type: "insight",
    defaultPosition: { col: 6, row: 0, w: 6, h: 8 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, i18n) => {
      try {
        const [scheduled, usageByModule] = await Promise.allSettled([
          api.get("/api/reports/scheduled", { params: { tenantId, limit: 20 } }),
          api.get("/api/reports/stats/usage-by-module", { params: { tenantId } }),
        ]);

        const sched = scheduled.status === "fulfilled" ? scheduled.value.data : {};
        const usage = usageByModule.status === "fulfilled" ? usageByModule.value.data : {};

        const schedItems: JsonRow[] = Array.isArray(sched) ? sched as JsonRow[] : (sched as JsonRow)?.reports as JsonRow[] ?? [];
        const schedTotal = Number((sched as JsonRow)?.total ?? schedItems.length);
        const modules: Array<{ module: string; count: number }> = (usage as JsonRow)?.modules as Array<{ module: string; count: number }> ?? [];

        const overdue = schedItems.filter(r => {
          if (!r.nextRun) return false;
          return new Date(String(r.nextRun)).getTime() < Date.now();
        });

        const topModule = modules.sort((a, b) => b.count - a.count)[0];
        const status = overdue.length === 0 ? "good" : overdue.length <= 2 ? "warning" : "critical";

        const insightSummary = overdue.length === 0
          ? i18n.t("reports.widgets.scheduleCompliance.summaryGood", "All {{total}} scheduled reports are running on time.", { total: schedTotal })
          : i18n.t("reports.widgets.scheduleCompliance.summaryWarning", "{{overdue}} scheduled report{{plural}} overdue. {{normal}} running normally.", { overdue: overdue.length, plural: overdue.length > 1 ? "s" : "", normal: schedTotal - overdue.length });

        return {
          question: i18n.t("reports.widgets.scheduleCompliance.question", "Are scheduled reports running on time?"),
          insightSummary,
          accentColor: "var(--op-success)",
          confidence: schedTotal > 5 ? "high" : "medium",
          dataFreshness: "Updated now",
          metric: {
            value: String(schedTotal),
            unit: " scheduled",
            trend: overdue.length > 0 ? -(overdue.length * 20) : 5,
            targetLabel: `${overdue.length} overdue`,
            status,
            statusLabel: overdue.length === 0
              ? i18n.t("reports.widgets.scheduleCompliance.statusGood", "All on time")
              : i18n.t("reports.widgets.scheduleCompliance.statusWarning", "Overdue"),
          },
          secondary: {
            label: "Most active module",
            value: topModule ? `${topModule.module} (${topModule.count})` : "—",
            status: "neutral",
          },
          driversLabel: i18n.t("reports.widgets.scheduleCompliance.driversLabel", "Schedule health"),
          drivers: [
            { label: "Overdue schedules", impact: overdue.length > 0 ? -(overdue.length * 15) : 8, confidence: "high", detail: `${overdue.length} past due` },
            { label: "Report volume", impact: modules.length > 5 ? 5 : 2, confidence: "medium", detail: `${modules.length} modules reporting` },
          ],
          itemsLabel: i18n.t("reports.widgets.scheduleCompliance.itemsLabel", "Overdue scheduled reports"),
          itemsLimit: 3,
          items: overdue.slice(0, 5).map(r => ({
            id: String(r.id ?? ""),
            title: String(r.name ?? r.title ?? "Scheduled Report"),
            subtitle: String(r.frequency ?? "—"),
            reason: r.nextRun
              ? i18n.t("reports.widgets.scheduleCompliance.reasonOverdue", "Was due {{mins}}min ago", { mins: Math.floor((Date.now() - new Date(String(r.nextRun)).getTime()) / 60000) })
              : i18n.t("reports.widgets.scheduleCompliance.reasonOverdueGeneric", "Overdue"),
            badgeStatus: "warning" as const,
            href: `/reports/scheduled/${String(r.id ?? "")}`,
            action: { label: i18n.t("reports.widgets.scheduleCompliance.actionRunNow", "Run now"), href: `/reports/scheduled/${String(r.id ?? "")}`, variant: "primary" as const },
          })),
          actions: [
            { label: overdue.length > 0 ? i18n.t("reports.widgets.scheduleCompliance.actionFixOverdue", "Fix {{count}} overdue schedules", { count: overdue.length }) : i18n.t("reports.widgets.scheduleCompliance.actionManage", "Manage schedules"), href: "/reports/scheduled", variant: "primary" as const },
            { label: i18n.t("reports.widgets.scheduleCompliance.actionViewAll", "View all reports"), href: "/reports", variant: "secondary" as const },
          ],
        };
      } catch {
        return {
          question: i18n.t("reports.widgets.scheduleCompliance.question", "Are scheduled reports running on time?"),
          insightSummary: i18n.t("reports.widgets.scheduleCompliance.unableToLoad", "Unable to load schedule data."),
          metric: { value: "—", status: "neutral" as const, statusLabel: i18n.t("reports.widgets.scheduleCompliance.noData", "No data") },
        };
      }
    },
    RenderComponent: InsightRenderer,
  },

  // ── "Is the executive business healthy?" (Phase 3.5 Exec Command Center) ──
  {
    widgetId: "reports-exec-health",
    module: "reports", title: "Executive Business Health", type: "insight",
    defaultPosition: { col: 0, row: 8, w: 6, h: 8 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, i18n) => {
      try {
        const [kpisRes, insightsRes] = await Promise.allSettled([
          api.get("/api/reports/exec/kpis", { params: { tenantId } }),
          api.get("/api/reports/exec/insights", { params: { tenantId } }),
        ]);

        const kpiData = kpisRes.status === "fulfilled" ? (kpisRes.value.data as JsonRow) : {};
        const insData = insightsRes.status === "fulfilled" ? (insightsRes.value.data as JsonRow) : {};

        const kpis: Array<{ key: string; label: string; value: number | null; unit?: string; trend?: number | null; status?: string }> =
          (kpiData?.kpis as Array<{ key: string; label: string; value: number | null; unit?: string; trend?: number | null; status?: string }>) ?? [];
        const critical = kpis.filter(k => k.status === "critical");
        const warning = kpis.filter(k => k.status === "warning");
        const withData = kpis.filter(k => k.status !== "no_data");
        const insights = (insData?.insights as JsonRow[]) ?? [];

        const status = critical.length > 0 ? "critical" : warning.length > 0 ? "warning" : withData.length > 0 ? "good" : "neutral";
        const statusLabel = critical.length > 0
          ? i18n.t("reports.widgets.execHealth.statusCritical", "{{n}} critical KPI{{plural}}", { n: critical.length, plural: critical.length > 1 ? "s" : "" })
          : warning.length > 0
            ? i18n.t("reports.widgets.execHealth.statusWarning", "{{n}} KPI{{plural}} in warning", { n: warning.length, plural: warning.length > 1 ? "s" : "" })
            : i18n.t("reports.widgets.execHealth.statusGood", "Exec KPIs healthy");

        const insightSummary = withData.length === 0
          ? i18n.t("reports.widgets.execHealth.summaryNoData", "No executive KPI data yet — seed the command center dashboards to get started.")
          : i18n.t("reports.widgets.execHealth.summary", "{{total}} exec KPIs tracked. {{critical}} critical, {{warning}} warning.", { total: withData.length, critical: critical.length, warning: warning.length });

        return {
          question: i18n.t("reports.widgets.execHealth.question", "Is the executive business healthy?"),
          insightSummary,
          accentColor: "var(--op-accent)",
          confidence: withData.length > 5 ? "high" : withData.length > 0 ? "medium" : "low",
          dataFreshness: "Updated on command center load",
          metric: {
            value: String(withData.length),
            unit: " KPIs",
            trend: critical.length > 0 ? -20 : warning.length > 0 ? -8 : 5,
            targetLabel: `${critical.length} critical`,
            status,
            statusLabel,
          },
          secondary: {
            label: "AI insights",
            value: String(insights.length),
            status: insights.some(i => (i as JsonRow)?.status === "open") ? "warning" : "good",
          },
          driversLabel: i18n.t("reports.widgets.execHealth.driversLabel", "KPI impact"),
          drivers: [
            ...critical.slice(0, 3).map(k => ({ label: String(k.label), impact: -25, confidence: "high" as const, detail: "critical" })),
            ...warning.slice(0, 3).map(k => ({ label: String(k.label), impact: -8, confidence: "medium" as const, detail: "warning" })),
          ],
          itemsLabel: i18n.t("reports.widgets.execHealth.itemsLabel", "Watch list"),
          itemsLimit: 3,
          items: [...critical, ...warning].slice(0, 5).map(k => ({
            id: String(k.key),
            title: String(k.label),
            subtitle: `${String(k.value ?? "—")}${k.unit === "currency" ? "" : ` ${String(k.unit ?? "")}`}`,
            reason: String(k.status),
            badgeStatus: (k.status === "critical" ? "critical" : "warning") as "critical" | "warning",
            href: "/reports/exec",
            action: { label: i18n.t("reports.widgets.execHealth.actionOpen", "Open"), href: "/reports/exec", variant: "primary" as const },
          })),
          actions: [
            { label: i18n.t("reports.widgets.execHealth.actionCommandCenter", "Command center"), href: "/reports/exec", variant: critical.length > 0 ? "danger" as const : "primary" as const },
            { label: i18n.t("reports.widgets.execHealth.actionAnalytics", "Analytics"), href: "/reports/analytics", variant: "secondary" as const },
          ],
        };
      } catch {
        return {
          question: i18n.t("reports.widgets.execHealth.question", "Is the executive business healthy?"),
          insightSummary: i18n.t("reports.widgets.execHealth.unableToLoad", "Unable to load executive KPI data."),
          metric: { value: "—", status: "neutral" as const, statusLabel: i18n.t("reports.widgets.execHealth.noData", "No data") },
        };
      }
    },
    RenderComponent: InsightRenderer,
  },
]);
