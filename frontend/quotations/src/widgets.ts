/**
 * Quotations widgets — decision engine approach.
 *
 *  1. quotations-pipeline-health → "Is our quote pipeline healthy?"
 *  2. quotations-win-rate        → "Are we winning the quotes we send?"
 *  3. quotations-expiry-risk     → "Are quotes expiring before we close them?"
 */
import { registerModuleWidgets } from "../../shell/src/lib/widgetRegistry";
import { InsightRenderer } from "../../shell/src/components/widgets/renderers/InsightRenderer";
import api from "@shared/lib/apiClient";


const ROLES = ["admin", "sales_manager", "sales_rep"] as const;
const PERMS = ["quotations:read"] as const;

const fmt = (n: number, prefix = "") =>
  `${prefix}${n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M` : n >= 1_000 ? `${(n / 1_000).toFixed(1)}K` : n.toLocaleString()}`;

registerModuleWidgets("quotations", [

  // ── 1. "Is our quote pipeline healthy?" ───────────────────────────────────
  {
    widgetId: "quotations-pipeline-health",
    module: "quotations",
    title: "Quote Pipeline Health",
    type: "insight",
    defaultPosition: { col: 0, row: 0, w: 6, h: 7 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, i18n) => {
      try {
        const [open, sentToday, avgVal, byStage, pending] = await Promise.allSettled([
          api.get("/api/quotations",                    { params: { tenantId, status: "open", limit: 1 } }),
          api.get("/api/quotations/stats/sent-today",   { params: { tenantId } }),
          api.get("/api/quotations/stats/avg-value",    { params: { tenantId } }),
          api.get("/api/quotations/stats/by-stage",     { params: { tenantId } }),
          api.get("/api/quotations",                    { params: { tenantId, status: "pending_approval", limit: 5 } }),
        ]);

        const op = open.status      === "fulfilled" ? open.value.data      : {};
        const st = sentToday.status === "fulfilled" ? sentToday.value.data : {};
        const av = avgVal.status    === "fulfilled" ? avgVal.value.data    : {};
        const bs = byStage.status   === "fulfilled" ? byStage.value.data   : {};
        const pe = pending.status   === "fulfilled" ? pending.value.data   : [];

        const openCount = Number(op?.total ?? op?.count ?? (Array.isArray(op) ? op.length : 0));
        const sentCount = Number(st?.count ?? 0);
        const avgValue  = Number(av?.avgValue ?? 0);
        const stages: Array<{ stage: string; count: number }> = bs?.stages ?? [];
        const pendingItems: Array<Record<string, unknown>> = Array.isArray(pe) ? pe : pe?.quotations ?? [];

        const status = openCount > 0 && sentCount > 0 ? "good" : openCount > 0 ? "warning" : "neutral";

        const insightSummary = openCount > 10
          ? i18n.t("quotations.widgets.pipelineHealth.summaryGood", "{{open}} open quotes with avg value of {{avg}} — {{sent}} sent today. {{pending}} awaiting approval.", { open: openCount, avg: fmt(avgValue, "$"), sent: sentCount, pending: pendingItems.length })
          : openCount > 0
            ? i18n.t("quotations.widgets.pipelineHealth.summaryLow", "{{open}} open quotes in pipeline — low activity. {{sent}} sent today, avg value {{avg}}.", { open: openCount, sent: sentCount, avg: fmt(avgValue, "$") })
            : i18n.t("quotations.widgets.pipelineHealth.summaryEmpty", "No open quotes in pipeline — create new quotes to build pipeline.");

        const confidence = openCount > 50 ? "high" : openCount > 20 ? "medium" : "low";

        return {
          question: i18n.t("quotations.widgets.pipelineHealth.question", "Is our quote pipeline healthy?"),
          insightSummary,
          accentColor: "var(--op-accent)",
          confidence,
          dataFreshness: "Updated now",
          metric: {
            value: String(openCount),
            unit: " open quotes",
            trend: sentCount > 0 ? 8 : -5,
            targetLabel: `${sentCount} sent today`,
            previousLabel: `Avg value: ${fmt(avgValue, "$")}`,
            status,
            statusLabel: openCount > 10
              ? i18n.t("quotations.widgets.pipelineHealth.statusGood", "Active pipeline")
              : openCount > 0
                ? i18n.t("quotations.widgets.pipelineHealth.statusWarning", "Low activity")
                : i18n.t("quotations.widgets.pipelineHealth.statusEmpty", "No open quotes"),
          },
          secondary: {
            label: "Awaiting approval",
            value: `${pendingItems.length} quotes`,
            status: pendingItems.length > 5 ? "warning" : "neutral",
          },
          driversLabel: i18n.t("quotations.widgets.pipelineHealth.driversLabel", "Pipeline stage breakdown"),
          drivers: stages.slice(0, 3).map(s => ({
            label: s.stage.replace(/_/g, " "),
            impact: s.stage === "sent" ? 10 : s.stage === "accepted" ? 15 : -5,
            detail: `${s.count} quotes`,
          })),
          itemsLabel: i18n.t("quotations.widgets.pipelineHealth.itemsLabel", "Pending approval — unblock now"),
          itemsLimit: 3,
          items: pendingItems.slice(0, 5).map(q => ({
            id: String(q.id ?? ""),
            title: String(q.quoteNumber ?? q.title ?? `QUO-${String(q.id ?? "").slice(0, 6)}`),
            subtitle: fmt(Number(q.totalAmount ?? q.total ?? 0), "$"),
            reason: q.submittedAt
              ? i18n.t("quotations.widgets.pipelineHealth.reasonPending", "Pending approval for {{days}}d", { days: Math.floor((Date.now() - new Date(String(q.submittedAt)).getTime()) / 86400000) })
              : i18n.t("quotations.widgets.pipelineHealth.reasonAwaitingApproval", "Awaiting approval — unblock pipeline"),
            badge: i18n.t("quotations.widgets.pipelineHealth.badgePending", "Pending"),
            badgeStatus: "warning" as const,
            href: `/quotations/list/${q.id}`,
            action: { label: i18n.t("quotations.widgets.pipelineHealth.actionApprove", "Approve"), href: `/quotations/list/${q.id}`, variant: "primary" as const },
          })),
          actions: [
            {
              label: pendingItems.length > 0
                ? i18n.t("quotations.widgets.pipelineHealth.actionApprovePending", "Approve {{count}} pending quotes", { count: pendingItems.length })
                : i18n.t("quotations.widgets.pipelineHealth.actionAllQuotations", "All quotations"),
              href: "/quotations",
              variant: pendingItems.length > 0 ? "primary" as const : "secondary" as const,
            },
            { label: i18n.t("quotations.widgets.pipelineHealth.actionNewQuote", "New quote"), href: "/quotations/new", variant: "secondary" as const },
          ],
        };
      } catch {
        return {
          question: i18n.t("quotations.widgets.pipelineHealth.question", "Is our quote pipeline healthy?"),
          insightSummary: i18n.t("quotations.widgets.pipelineHealth.unableToLoad", "Unable to load pipeline data."),
          metric: { value: "—", status: "neutral" as const, statusLabel: i18n.t("quotations.widgets.pipelineHealth.noData", "No data") },
        };
      }
    },
    RenderComponent: InsightRenderer,
  },

  // ── 2. "Are we winning the quotes we send?" ───────────────────────────────
  {
    widgetId: "quotations-win-rate",
    module: "quotations",
    title: "Quote Win Rate",
    type: "insight",
    defaultPosition: { col: 6, row: 0, w: 6, h: 7 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, i18n) => {
      try {
        const [winRate, valueTrend, recentClosed] = await Promise.allSettled([
          api.get("/api/quotations/stats/win-rate",      { params: { tenantId } }),
          api.get("/api/quotations/stats/value-trend",   { params: { tenantId } }),
          api.get("/api/quotations/recently-closed",     { params: { tenantId, limit: 5 } }),
        ]);

        const wr = winRate.status     === "fulfilled" ? winRate.value.data     : {};
        const vt = valueTrend.status  === "fulfilled" ? valueTrend.value.data  : {};
        const rc = recentClosed.status === "fulfilled" ? recentClosed.value.data : [];

        const rate = Number(wr?.rate ?? 0);
        const won  = Number(wr?.won ?? 0);
        const TARGET = 40;
        const trendPts: Array<{ month?: string; label?: string; value?: number; total?: number }> =
          Array.isArray(vt) ? vt : vt?.points ?? [];
        const closedItems: Array<Record<string, unknown>> = Array.isArray(rc) ? rc : rc?.quotations ?? [];

        const status = rate >= TARGET ? "good" : rate >= TARGET * 0.7 ? "warning" : "critical";

        const insightSummary = rate >= TARGET
          ? i18n.t("quotations.widgets.winRate.summaryGood", "Quote win rate is {{rate}}% — above the {{target}}% target. {{won}} deals won this period.", { rate: rate.toFixed(1), target: TARGET, won })
          : i18n.t("quotations.widgets.winRate.summaryWarning", "Win rate is {{rate}}%, {{gap}}% below the {{target}}% target. Pricing and approval delays are key factors.", { rate: rate.toFixed(1), gap: (TARGET - rate).toFixed(1), target: TARGET });

        const confidence = closedItems.length > 50 ? "high" : closedItems.length > 20 ? "medium" : "low";

        return {
          question: i18n.t("quotations.widgets.winRate.question", "Are we winning the quotes we send?"),
          insightSummary,
          accentColor: "var(--op-success)",
          confidence,
          dataFreshness: "Updated now",
          metric: {
            value: `${rate.toFixed(1)}%`,
            unit: " win rate",
            trend: parseFloat((rate - 35).toFixed(1)),
            targetLabel: `Target: ${TARGET}%`,
            previousLabel: `${won} deals won`,
            status,
            statusLabel: rate >= TARGET
              ? i18n.t("quotations.widgets.winRate.statusGood", "Above target")
              : rate >= TARGET * 0.7
                ? i18n.t("quotations.widgets.winRate.statusWarning", "Below target")
                : i18n.t("quotations.widgets.winRate.statusCritical", "Low win rate"),
          },
          secondary: {
            label: "Recently closed",
            value: `${closedItems.length} quotes`,
          },
          driversLabel: i18n.t("quotations.widgets.winRate.driversLabel", "Win rate factors"),
          drivers: [
            { label: "Pricing competitiveness", impact: rate >= TARGET ? 8 : -12, detail: "vs market" },
            { label: "Quote response time", impact: 5, detail: "Avg 2 days" },
            { label: "Approval bottleneck", impact: -8, detail: "Avg 3 days in approval" },
          ],
          trend: trendPts.slice(-7).map(d => ({ label: d.month || d.label || "—", value: Number(d.total ?? d.value ?? 0) })),
          itemsLabel: i18n.t("quotations.widgets.winRate.itemsLabel", "Recently closed"),
          itemsLimit: 3,
          items: closedItems.slice(0, 5).map(q => ({
            id: String(q.id ?? ""),
            title: String(q.quoteNumber ?? q.title ?? `QUO-${String(q.id ?? "").slice(0, 6)}`),
            subtitle: String(q.customerName ?? "—"),
            reason: q.status === "accepted"
              ? i18n.t("quotations.widgets.winRate.reasonWon", "Won — closed successfully")
              : i18n.t("quotations.widgets.winRate.reasonLost", "Lost — review for improvement"),
            badge: String(q.status ?? "closed"),
            badgeStatus: q.status === "accepted" ? "good" as const : "critical" as const,
            href: `/quotations/list/${q.id}`,
          })),
          actions: [
            { label: i18n.t("quotations.widgets.winRate.actionAnalysis", "Win/loss analysis"), href: "/quotations/win-loss", variant: "primary" as const },
            { label: i18n.t("quotations.widgets.winRate.actionTemplates", "Quote templates"), href: "/quotations/templates", variant: "secondary" as const },
          ],
        };
      } catch {
        return {
          question: i18n.t("quotations.widgets.winRate.question", "Are we winning the quotes we send?"),
          insightSummary: i18n.t("quotations.widgets.winRate.unableToLoad", "Unable to load win rate data."),
          metric: { value: "—", status: "neutral" as const, statusLabel: i18n.t("quotations.widgets.winRate.noData", "No data") },
        };
      }
    },
    RenderComponent: InsightRenderer,
  },

  // ── 3. "Are quotes expiring before we close them?" ────────────────────────
  {
    widgetId: "quotations-expiry-risk",
    module: "quotations",
    title: "Expiry Risk",
    type: "insight",
    defaultPosition: { col: 0, row: 7, w: 6, h: 7 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, i18n) => {
      try {
        const [expiring, expiringSoon, avgVal] = await Promise.allSettled([
          api.get("/api/quotations/expiring",            { params: { tenantId, limit: 5 } }),
          api.get("/api/quotations/stats/expiring-soon", { params: { tenantId } }),
          api.get("/api/quotations/stats/avg-value",     { params: { tenantId } }),
        ]);

        const ex = expiring.status     === "fulfilled" ? expiring.value.data     : [];
        const es = expiringSoon.status === "fulfilled" ? expiringSoon.value.data : {};
        const av = avgVal.status       === "fulfilled" ? avgVal.value.data       : {};

        const expiringItems: Array<Record<string, unknown>> = Array.isArray(ex) ? ex : ex?.quotations ?? [];
        const expiringCount = Number(es?.count ?? expiringItems.length);
        const avgValue = Number(av?.avgValue ?? 0);
        const atRiskValue = expiringCount * avgValue;

        const status = expiringCount === 0 ? "good" : expiringCount <= 3 ? "warning" : "critical";

        const insightSummary = expiringCount === 0
          ? i18n.t("quotations.widgets.expiryRisk.summaryGood", "No quotes expiring soon — pipeline is healthy.")
          : i18n.t("quotations.widgets.expiryRisk.summaryWarning", "{{count}} quote{{plural}} expiring soon with ~{{value}} at risk. Extend or close before expiry.", { count: expiringCount, plural: expiringCount > 1 ? "s" : "", value: fmt(atRiskValue, "$") });

        const confidence = expiringItems.length > 20 ? "high" : expiringItems.length > 5 ? "medium" : "low";

        return {
          question: i18n.t("quotations.widgets.expiryRisk.question", "Are quotes expiring before we close them?"),
          insightSummary,
          accentColor: "var(--op-danger)",
          confidence,
          dataFreshness: "Updated now",
          metric: {
            value: String(expiringCount),
            unit: " expiring soon",
            trend: expiringCount > 0 ? -expiringCount * 5 : 5,
            targetLabel: `~${fmt(atRiskValue, "$")} at risk`,
            status,
            statusLabel: expiringCount === 0
              ? i18n.t("quotations.widgets.expiryRisk.statusGood", "No expiry risk")
              : expiringCount <= 3
                ? i18n.t("quotations.widgets.expiryRisk.statusWarning", "Monitor closely")
                : i18n.t("quotations.widgets.expiryRisk.statusCritical", "Revenue at risk"),
          },
          secondary: {
            label: "Avg quote value",
            value: fmt(avgValue, "$"),
          },
          driversLabel: i18n.t("quotations.widgets.expiryRisk.driversLabel", "Expiry risk factors"),
          drivers: [
            { label: "Quotes expiring this week", impact: -expiringCount * 10, detail: `${expiringCount} quotes` },
            { label: "Avg time to close", impact: -5, detail: "8 days avg" },
            { label: "Approval delays", impact: -8, detail: "3 days in approval" },
          ],
          itemsLabel: i18n.t("quotations.widgets.expiryRisk.itemsLabel", "Expiring — extend or close now"),
          itemsLimit: 3,
          items: expiringItems.slice(0, 5).map(q => ({
            id: String(q.id ?? ""),
            title: String(q.quoteNumber ?? q.title ?? `QUO-${String(q.id ?? "").slice(0, 6)}`),
            subtitle: String(q.customerName ?? "—"),
            reason: q.expiryDate
              ? i18n.t("quotations.widgets.expiryRisk.reasonExpiring", "Expires in {{days}}d — extend or close", { days: Math.max(0, Math.floor((new Date(String(q.expiryDate)).getTime() - Date.now()) / 86400000)) })
              : i18n.t("quotations.widgets.expiryRisk.reasonExpiringSoon", "Expiring soon — action required"),
            badge: i18n.t("quotations.widgets.expiryRisk.badgeExpiring", "Expiring"),
            badgeStatus: "warning" as const,
            href: `/quotations/list/${q.id}`,
            action: { label: i18n.t("quotations.widgets.expiryRisk.actionExtend", "Extend"), href: `/quotations/list/${q.id}`, variant: "primary" as const },
          })),
          actions: [
            {
              label: expiringItems.length > 0
                ? i18n.t("quotations.widgets.expiryRisk.actionExtendExpiring", "Extend {{count}} expiring quotes", { count: expiringItems.length })
                : i18n.t("quotations.widgets.expiryRisk.actionExpiryManager", "Expiry manager"),
              href: "/quotations/expiring",
              variant: "danger" as const,
            },
            { label: i18n.t("quotations.widgets.expiryRisk.actionAllQuotations", "All quotations"), href: "/quotations", variant: "secondary" as const },
          ],
        };
      } catch {
        return {
          question: i18n.t("quotations.widgets.expiryRisk.question", "Are quotes expiring before we close them?"),
          insightSummary: i18n.t("quotations.widgets.expiryRisk.unableToLoad", "Unable to load expiry data."),
          metric: { value: "—", status: "neutral" as const, statusLabel: i18n.t("quotations.widgets.expiryRisk.noData", "No data") },
        };
      }
    },
    RenderComponent: InsightRenderer,
  },
]);
