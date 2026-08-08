/**
 * Presales widgets — decision engine approach.
 *
 *  1. presales-demo-effectiveness → "Are our demos converting to opportunities?"
 *  2. presales-pipeline-health    → "Is our presales pipeline moving forward?"
 *  3. presales-team-capacity      → "Can our SE team handle the current workload?"
 */
import { registerModuleWidgets } from "../../shell/src/lib/widgetRegistry";
import { InsightRenderer } from "../../shell/src/components/widgets/renderers/InsightRenderer";
import api from "@shared/lib/apiClient";


const ROLES = ["admin", "presales_manager", "sales_engineer", "presales_engineer"] as const;
const PERMS = ["presales:read"] as const;

registerModuleWidgets("presales", [

  // ── 1. "Are our demos converting to opportunities?" ───────────────────────
  {
    widgetId: "presales-demo-effectiveness",
    module: "presales",
    title: "Demo Effectiveness",
    type: "insight",
    defaultPosition: { col: 0, row: 0, w: 6, h: 7 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, i18n) => {
      try {
        const [demoToOpp, pocSuccess, techWin, upcomingDemos] = await Promise.allSettled([
          api.get("/api/presales/stats/demo-to-opportunity-rate", { params: { tenantId } }),
          api.get("/api/presales/stats/poc-success-rate",         { params: { tenantId } }),
          api.get("/api/presales/stats/technical-win-rate",       { params: { tenantId } }),
          api.get("/api/presales/demos/upcoming",                 { params: { tenantId, limit: 5 } }),
        ]);

        const dt = demoToOpp.status  === "fulfilled" ? demoToOpp.value.data  : {};
        const ps = pocSuccess.status === "fulfilled" ? pocSuccess.value.data : {};
        const tw = techWin.status    === "fulfilled" ? techWin.value.data    : {};
        const ud = upcomingDemos.status === "fulfilled" ? upcomingDemos.value.data : [];

        const demoRate = Number(dt?.rate ?? 0);
        const pocRate  = Number(ps?.rate ?? 0);
        const techRate = Number(tw?.rate ?? 0);
        const upcomingItems: Array<Record<string, unknown>> = Array.isArray(ud) ? ud : ud?.demos ?? [];
        const TARGET = 60;

        const status = demoRate >= TARGET ? "good" : demoRate >= TARGET * 0.7 ? "warning" : "critical";

        const insightSummary = demoRate >= TARGET
          ? i18n.t("presales.widgets.demoEffectiveness.summaryGood", "Demo-to-opportunity rate is {{rate}}% — above the {{target}}% target. POC success at {{poc}}%.", { rate: demoRate.toFixed(1), target: TARGET, poc: pocRate.toFixed(1) })
          : i18n.t("presales.widgets.demoEffectiveness.summaryWarning", "Demo conversion is {{rate}}%, {{gap}}% below target. {{upcoming}} demos scheduled — prepare thoroughly.", { rate: demoRate.toFixed(1), gap: (TARGET - demoRate).toFixed(1), upcoming: upcomingItems.length });

        const confidence = upcomingItems.length > 20 ? "high" : upcomingItems.length > 5 ? "medium" : "low";

        return {
          question: i18n.t("presales.widgets.demoEffectiveness.question", "Are our demos converting to opportunities?"),
          insightSummary,
          accentColor: "var(--op-accent)",
          confidence,
          dataFreshness: "Updated now",
          metric: {
            value: `${demoRate.toFixed(1)}%`,
            unit: " demo→opp rate",
            trend: parseFloat((demoRate - 55).toFixed(1)),
            targetLabel: `Target: ${TARGET}%`,
            previousLabel: `POC success: ${pocRate.toFixed(1)}%`,
            status,
            statusLabel: demoRate >= TARGET
              ? i18n.t("presales.widgets.demoEffectiveness.statusGood", "Strong conversion")
              : demoRate >= TARGET * 0.7
                ? i18n.t("presales.widgets.demoEffectiveness.statusWarning", "Below target")
                : i18n.t("presales.widgets.demoEffectiveness.statusCritical", "Low conversion"),
          },
          secondary: {
            label: "Technical win rate",
            value: `${techRate.toFixed(1)}%`,
            status: techRate >= 50 ? "good" : "warning",
          },
          driversLabel: i18n.t("presales.widgets.demoEffectiveness.driversLabel", "Conversion drivers"),
          drivers: [
            {
              label: "Demo to opportunity",
              impact: parseFloat((demoRate - 55).toFixed(1)),
              detail: `${demoRate.toFixed(1)}%`,
            },
            {
              label: "POC success rate",
              impact: pocRate >= 60 ? 8 : -10,
              detail: `${pocRate.toFixed(1)}%`,
            },
            {
              label: "Technical win rate",
              impact: techRate >= 50 ? 12 : -8,
              detail: `${techRate.toFixed(1)}%`,
            },
          ],
          itemsLabel: i18n.t("presales.widgets.demoEffectiveness.itemsLabel", "Upcoming demos — prepare now"),
          itemsLimit: 3,
          items: upcomingItems.slice(0, 5).map(d => ({
            id: String(d.id ?? ""),
            title: String(d.title ?? d.name ?? "Demo"),
            subtitle: d.scheduledAt ? new Date(String(d.scheduledAt)).toLocaleString() : "—",
            reason: d.scheduledAt
              ? i18n.t("presales.widgets.demoEffectiveness.reasonScheduled", "Scheduled in {{days}}d — prepare materials", { days: Math.max(0, Math.floor((new Date(String(d.scheduledAt)).getTime() - Date.now()) / 86400000)) })
              : i18n.t("presales.widgets.demoEffectiveness.reasonUpcoming", "Upcoming — preparation needed"),
            badge: String(d.type ?? "demo"),
            badgeStatus: "neutral" as const,
            href: `/presales/demos/${String(d.id ?? "")}`,
            action: { label: i18n.t("presales.widgets.demoEffectiveness.actionPrepare", "Prepare"), href: `/presales/demos/${String(d.id ?? "")}`, variant: "secondary" as const },
          })),
          actions: [
            { label: i18n.t("presales.widgets.demoEffectiveness.actionEngagements", "All engagements"), href: "/presales/engagements", variant: "secondary" as const },
            {
              label: upcomingItems.length > 0
                ? i18n.t("presales.widgets.demoEffectiveness.actionPrepareUpcoming", "Prepare {{count}} upcoming demos", { count: upcomingItems.length })
                : i18n.t("presales.widgets.demoEffectiveness.actionNewEngagement", "New engagement"),
              href: "/presales/new",
              variant: "primary" as const,
            },
          ],
        };
      } catch {
        return {
          question: i18n.t("presales.widgets.demoEffectiveness.question", "Are our demos converting to opportunities?"),
          insightSummary: i18n.t("presales.widgets.demoEffectiveness.unableToLoad", "Unable to load demo data."),
          metric: { value: "—", status: "neutral" as const, statusLabel: i18n.t("presales.widgets.demoEffectiveness.noData", "No data") },
        };
      }
    },
    RenderComponent: InsightRenderer,
  },

  // ── 2. "Is our presales pipeline moving forward?" ─────────────────────────
  {
    widgetId: "presales-pipeline-health",
    module: "presales",
    title: "Presales Pipeline",
    type: "insight",
    defaultPosition: { col: 6, row: 0, w: 6, h: 7 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, i18n) => {
      try {
        const [stats, pipeline, actTrend, pocs] = await Promise.allSettled([
          api.get("/api/presales/stats",                     { headers: { "x-tenant-id": tenantId } }),
          api.get("/api/presales/stats/demo-pipeline",       { params: { tenantId } }),
          api.get("/api/presales/stats/demo-activity-trend", { params: { tenantId } }),
          api.get("/api/presales/pocs",                      { params: { tenantId, limit: 5 } }),
        ]);

        const st = stats.status    === "fulfilled" ? stats.value.data    : {};
        const pl = pipeline.status === "fulfilled" ? pipeline.value.data : {};
        const at = actTrend.status === "fulfilled" ? actTrend.value.data : {};
        const po = pocs.status     === "fulfilled" ? pocs.value.data     : [];

        const active = Number(st?.active ?? 0);
        const stages: Array<{ stage: string; count: number }> = pl?.stages ?? [];
        const trendPts: Array<{ month?: string; label?: string; count?: number; value?: number }> =
          Array.isArray(at) ? at : at?.points ?? [];
        const pocItems: Array<Record<string, unknown>> = Array.isArray(po) ? po : po?.pocs ?? [];

        const wonStage = stages.find(s => s.stage === "won");
        const lostStage = stages.find(s => s.stage === "lost");
        const winRateFromStages = wonStage && lostStage
          ? Math.round((wonStage.count / Math.max(wonStage.count + lostStage.count, 1)) * 100)
          : 0;

        const status = active > 5 ? "good" : active > 0 ? "neutral" : "warning";

        const insightSummary = active > 10
          ? i18n.t("presales.widgets.pipelineHealth.summaryGood", "{{active}} active presales engagements with {{winRate}}% win rate. {{pocs}} POCs in progress.", { active, winRate: winRateFromStages, pocs: pocItems.length })
          : active > 0
            ? i18n.t("presales.widgets.pipelineHealth.summaryNeutral", "{{active}} active engagements — pipeline is moving. {{pocs}} POCs in progress with {{winRate}}% win rate.", { active, pocs: pocItems.length, winRate: winRateFromStages })
            : i18n.t("presales.widgets.pipelineHealth.summaryEmpty", "No active presales engagements — pipeline is empty. Create new engagements to build momentum.");

        const confidence = active > 20 ? "high" : active > 5 ? "medium" : "low";

        return {
          question: i18n.t("presales.widgets.pipelineHealth.question", "Is our presales pipeline moving forward?"),
          insightSummary,
          accentColor: "var(--op-badge-purple)",
          confidence,
          dataFreshness: "Updated now",
          metric: {
            value: String(active),
            unit: " active engagements",
            trend: active > 5 ? 10 : -5,
            targetLabel: `Win rate: ${winRateFromStages}%`,
            status,
            statusLabel: active > 10
              ? i18n.t("presales.widgets.pipelineHealth.statusHigh", "High activity")
              : active > 0
                ? i18n.t("presales.widgets.pipelineHealth.statusActive", "Active")
                : i18n.t("presales.widgets.pipelineHealth.statusEmpty", "No active engagements"),
          },
          secondary: {
            label: "Active POCs in progress",
            value: `${pocItems.length} POCs`,
            status: pocItems.length > 0 ? "good" : "neutral",
          },
          driversLabel: i18n.t("presales.widgets.pipelineHealth.driversLabel", "Pipeline stage distribution"),
          drivers: stages.slice(0, 3).map(s => ({
            label: s.stage,
            impact: s.stage === "won" ? 15 : s.stage === "lost" ? -10 : 5,
            detail: `${s.count} engagements`,
          })),
          trend: trendPts.slice(-7).map(d => ({ label: d.month || d.label || "—", value: Number(d.count ?? d.value ?? 0) })),
          itemsLabel: i18n.t("presales.widgets.pipelineHealth.itemsLabel", "Active POCs"),
          itemsLimit: 3,
          items: pocItems.slice(0, 5).map(p => ({
            id: String(p.id ?? ""),
            title: String(p.name ?? p.title ?? "POC"),
            subtitle: String(p.customerName ?? p.account ?? "—"),
            reason: p.dueDate
              ? i18n.t("presales.widgets.pipelineHealth.reasonDue", "Due in {{days}}d — active POC", { days: Math.max(0, Math.floor((new Date(String(p.dueDate)).getTime() - Date.now()) / 86400000)) })
              : i18n.t("presales.widgets.pipelineHealth.reasonStatus", "Status: {{status}}", { status: p.status ?? "in-progress" }),
            badge: String(p.status ?? "in-progress"),
            badgeStatus: "neutral" as const,
            href: `/presales/pocs/${String(p.id ?? "")}`,
          })),
          actions: [
            { label: i18n.t("presales.widgets.pipelineHealth.actionPipeline", "Pipeline view"), href: "/presales/engagements", variant: "primary" as const },
            { label: i18n.t("presales.widgets.pipelineHealth.actionRfp", "RFP tracker"), href: "/presales/rfp-tracker", variant: "secondary" as const },
          ],
        };
      } catch {
        return {
          question: i18n.t("presales.widgets.pipelineHealth.question", "Is our presales pipeline moving forward?"),
          insightSummary: i18n.t("presales.widgets.pipelineHealth.unableToLoad", "Unable to load pipeline data."),
          metric: { value: "—", status: "neutral" as const, statusLabel: i18n.t("presales.widgets.pipelineHealth.noData", "No data") },
        };
      }
    },
    RenderComponent: InsightRenderer,
  },

  // ── 3. "Can our SE team handle the current workload?" ─────────────────────
  {
    widgetId: "presales-team-capacity",
    module: "presales",
    title: "SE Team Capacity",
    type: "insight",
    defaultPosition: { col: 0, row: 7, w: 6, h: 7 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, i18n) => {
      try {
        const [seWorkload, proposals, rfps] = await Promise.allSettled([
          api.get("/api/presales/se-workload",               { params: { tenantId } }),
          api.get("/api/presales/proposals/stats/sent",      { params: { tenantId } }),
          api.get("/api/presales/rfps",                      { params: { tenantId, limit: 5 } }),
        ]);

        const sw = seWorkload.status === "fulfilled" ? seWorkload.value.data : {};
        const pr = proposals.status  === "fulfilled" ? proposals.value.data  : {};
        const rf = rfps.status       === "fulfilled" ? rfps.value.data       : [];

        const engineers: Array<{ ownerId: string; count: number; utilization: number }> = sw?.engineers ?? [];
        const avgLoad = Number(sw?.avgLoad ?? 0);
        const avgUtil = engineers.length > 0
          ? Math.round(engineers.reduce((s, e) => s + e.utilization, 0) / engineers.length)
          : 0;
        const proposalCount = Number(pr?.count ?? pr?.total ?? 0);
        const rfpItems: Array<Record<string, unknown>> = Array.isArray(rf) ? rf : [];
        const TARGET_UTIL = 80;

        const status = avgUtil <= TARGET_UTIL ? "good" : avgUtil <= 95 ? "warning" : "critical";

        const insightSummary = avgUtil <= TARGET_UTIL
          ? i18n.t("presales.widgets.teamCapacity.summaryGood", "SE team is at {{util}}% utilization — capacity available. {{engineers}} SEs averaging {{load}} engagements each.", { util: avgUtil, engineers: engineers.length, load: avgLoad.toFixed(1) })
          : i18n.t("presales.widgets.teamCapacity.summaryWarning", "SE team is at {{util}}% utilization — near capacity. {{engineers}} SEs with {{rfps}} active RFPs requiring attention.", { util: avgUtil, engineers: engineers.length, rfps: rfpItems.length });

        const confidence = engineers.length > 20 ? "high" : engineers.length > 5 ? "medium" : "low";

        return {
          question: i18n.t("presales.widgets.teamCapacity.question", "Can our SE team handle the current workload?"),
          insightSummary,
          accentColor: "var(--op-warning)",
          confidence,
          dataFreshness: "Updated now",
          metric: {
            value: `${avgUtil}%`,
            unit: " avg utilization",
            trend: avgUtil <= TARGET_UTIL ? 5 : -(avgUtil - TARGET_UTIL),
            targetLabel: `Target: <${TARGET_UTIL}%`,
            previousLabel: `${engineers.length} SEs · avg ${avgLoad.toFixed(1)} engagements each`,
            status,
            statusLabel: avgUtil <= TARGET_UTIL
              ? i18n.t("presales.widgets.teamCapacity.statusGood", "Capacity available")
              : avgUtil <= 95
                ? i18n.t("presales.widgets.teamCapacity.statusWarning", "Near capacity")
                : i18n.t("presales.widgets.teamCapacity.statusCritical", "Overloaded"),
          },
          secondary: {
            label: "Proposals sent this period",
            value: `${proposalCount} proposals`,
            status: proposalCount > 5 ? "good" : "neutral",
          },
          driversLabel: i18n.t("presales.widgets.teamCapacity.driversLabel", "SE workload breakdown"),
          drivers: engineers.slice(0, 3).map(e => ({
            label: `SE ${e.ownerId.slice(0, 8)}`,
            impact: e.utilization > TARGET_UTIL ? -(e.utilization - TARGET_UTIL) : 10,
            detail: `${e.count} engagements · ${e.utilization}% util`,
          })),
          itemsLabel: i18n.t("presales.widgets.teamCapacity.itemsLabel", "Active RFPs requiring SE attention"),
          itemsLimit: 3,
          items: rfpItems.slice(0, 5).map(r => ({
            id: String(r.id ?? ""),
            title: String(r.title ?? "RFP"),
            subtitle: r.rfpDeadline ? `Due: ${new Date(String(r.rfpDeadline)).toLocaleDateString()}` : String(r.customerName ?? "—"),
            reason: r.rfpDeadline && new Date(String(r.rfpDeadline)) < new Date(Date.now() + 7 * 86400000)
              ? i18n.t("presales.widgets.teamCapacity.reasonUrgent", "Due in {{days}}d — urgent", { days: Math.max(0, Math.floor((new Date(String(r.rfpDeadline)).getTime() - Date.now()) / 86400000)) })
              : i18n.t("presales.widgets.teamCapacity.reasonStage", "Stage: {{stage}}", { stage: r.stage ?? "discovery" }),
            badge: String(r.stage ?? "discovery"),
            badgeStatus: r.rfpDeadline && new Date(String(r.rfpDeadline)) < new Date(Date.now() + 7 * 86400000) ? "warning" as const : "neutral" as const,
            href: `/presales/engagements/${String(r.id ?? "")}`,
          })),
          actions: [
            { label: i18n.t("presales.widgets.teamCapacity.actionWorkload", "SE workload"), href: "/presales/se-workload", variant: "primary" as const },
            { label: i18n.t("presales.widgets.teamCapacity.actionAssign", "Assign engagements"), href: "/presales/engagements", variant: "secondary" as const },
          ],
        };
      } catch {
        return {
          question: i18n.t("presales.widgets.teamCapacity.question", "Can our SE team handle the current workload?"),
          insightSummary: i18n.t("presales.widgets.teamCapacity.unableToLoad", "Unable to load SE workload data."),
          metric: { value: "—", status: "neutral" as const, statusLabel: i18n.t("presales.widgets.teamCapacity.noData", "No data") },
        };
      }
    },
    RenderComponent: InsightRenderer,
  },
]);
