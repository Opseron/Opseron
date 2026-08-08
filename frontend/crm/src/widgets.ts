/**
 * CRM widgets — decision engine approach.
 *
 *  1. crm-revenue-health     → "Are we on track to hit revenue targets?"
 *  2. crm-pipeline-velocity  → "Is our pipeline moving fast enough to close?"
 *  3. crm-win-loss-analysis  → "Why are we winning or losing deals?"
 *  4. crm-account-health     → "Which accounts need attention right now?"
 */
import { registerModuleWidgets } from "../../shell/src/lib/widgetRegistry";
import { InsightRenderer } from "../../shell/src/components/widgets/renderers/InsightRenderer";
import { customFetch } from "@workspace/api-client-react";

const ROLES = ["admin", "sales_manager", "sales_rep"] as const;
const PERMS = ["crm:read"] as const;

const fmt = (n: number, prefix = "") =>
  `${prefix}${n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M` : n >= 1_000 ? `${(n / 1_000).toFixed(1)}K` : n.toLocaleString()}`;

registerModuleWidgets("crm", [

  // ── 1. "Are we on track to hit revenue targets?" ──────────────────────────
  {
    widgetId: "crm-revenue-health",
    module: "crm",
    title: "Revenue Health",
    type: "insight",
    defaultPosition: { col: 0, row: 0, w: 6, h: 7 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, i18n) => {
      try {
        const [rev, closed, pipeline, forecast] = await Promise.allSettled([
          customFetch<{ growthRate?: number; total?: number }>(`/api/crm/stats/revenue?tenantId=${tenantId}`),
          customFetch<{ count?: number; total?: number }>(`/api/crm/stats/closed-deals?tenantId=${tenantId}`),
          customFetch<{ totalValue?: number; pipelineValue?: number }>(`/api/crm/stats/pipeline?tenantId=${tenantId}`),
          customFetch<{ months?: Array<{ month: string; forecast: number; actual: number }> }>(`/api/crm/stats/revenue-forecast?tenantId=${tenantId}`),
        ]);

        const r  = rev.status      === "fulfilled" ? rev.value      : {};
        const cl = closed.status   === "fulfilled" ? closed.value   : {};
        const pl = pipeline.status === "fulfilled" ? pipeline.value : {};
        const fc = forecast.status === "fulfilled" ? forecast.value : {};

        const total = Number(r?.total ?? 0);
        const growth = Number(r?.growthRate ?? 0);
        const closedCount = Number(cl?.count ?? cl?.total ?? 0);
        const pipelineVal = Number(pl?.totalValue ?? pl?.pipelineValue ?? 0);
        const months = fc?.months ?? [];
        const lastMonth = months[months.length - 1];
        const gap = lastMonth ? lastMonth.forecast - lastMonth.actual : 0;

        const status = growth >= 10 ? "good" : growth >= 0 ? "neutral" : growth >= -10 ? "warning" : "critical";

        const insightSummary = growth >= 10
          ? i18n.t("widgets.revenueHealth.summaryGood", "Revenue is {{total}} with {{growth}}% growth — {{gapLabel}} forecast.", { total: fmt(total, "$"), growth: growth.toFixed(1), gapLabel: gap <= 0 ? i18n.t("widgets.revenueHealth.aheadOf", "ahead of") : `${fmt(gap, "$")} ${i18n.t("widgets.revenueHealth.below", "below")}` })
          : growth >= 0
            ? i18n.t("widgets.revenueHealth.summaryStable", "Revenue at {{total}} is stable but {{gapLabel}}.", { total: fmt(total, "$"), gapLabel: gap > 0 ? `${fmt(gap, "$")} ${i18n.t("widgets.revenueHealth.belowForecast", "below forecast")}` : i18n.t("widgets.revenueHealth.onForecast", "on forecast") })
            : i18n.t("widgets.revenueHealth.summaryDeclining", "Revenue dropped {{growth}}% to {{total}} — {{gapLabel}}.", { growth: Math.abs(growth).toFixed(1), total: fmt(total, "$"), gapLabel: gap > 0 ? `${fmt(gap, "$")} ${i18n.t("widgets.revenueHealth.belowForecast", "below forecast")}` : i18n.t("widgets.revenueHealth.reviewPipeline", "review pipeline") });

        const confidence = closedCount > 50 ? "high" : closedCount > 20 ? "medium" : "low";

        return {
          question: i18n.t("widgets.revenueHealth.question", "Are we on track to hit revenue targets?"),
          insightSummary,
          accentColor: "var(--op-accent)",
          confidence,
          dataFreshness: i18n.t("common.updatedNow", "Updated now"),
          metric: {
            value: fmt(total, "$"),
            trend: parseFloat(growth.toFixed(1)),
            targetLabel: gap > 0 ? `${fmt(gap, "$")} ${i18n.t("widgets.revenueHealth.belowForecast", "below forecast")}` : i18n.t("widgets.revenueHealth.aheadOfForecast", "Ahead of forecast"),
            status,
            statusLabel: growth >= 10
              ? i18n.t("widgets.revenueHealth.statusStrongGrowth", "Strong growth")
              : growth >= 0
                ? i18n.t("widgets.revenueHealth.statusStable", "Stable")
                : i18n.t("widgets.revenueHealth.statusDeclining", "Revenue declining"),
          },
          secondary: {
            label: i18n.t("widgets.revenueHealth.pipelineValue", "Pipeline value (potential)"),
            value: fmt(pipelineVal, "$"),
            status: pipelineVal > total * 2 ? "good" : "warning",
          },
          driversLabel: i18n.t("widgets.revenueHealth.driversLabel", "Revenue drivers"),
          drivers: [
            {
              label: i18n.t("widgets.revenueHealth.driverClosedDeals", "Closed deals this period"),
              impact: closedCount > 10 ? 15 : -5,
              detail: i18n.t("widgets.revenueHealth.driverClosedDealsDetail", "{{count}} deals", { count: closedCount }),
            },
            {
              label: i18n.t("widgets.revenueHealth.driverAvgDealSize", "Avg deal size"),
              impact: growth >= 0 ? 8 : -12,
              detail: closedCount > 0 ? fmt(total / closedCount, "$") : "—",
            },
            {
              label: i18n.t("widgets.revenueHealth.driverPipelineCoverage", "Pipeline coverage"),
              impact: pipelineVal > total * 3 ? 20 : -8,
              detail: i18n.t("widgets.revenueHealth.driverPipelineCoverageDetail", "{{coverage}}x coverage", { coverage: (pipelineVal / Math.max(total, 1)).toFixed(1) }),
            },
          ],
          trend: months.slice(-7).map(m => ({ label: m.month, value: m.actual })),
          actions: [
            { label: i18n.t("widgets.revenueHealth.viewForecast", "View forecast"), href: "/crm", variant: "primary" as const },
            { label: i18n.t("widgets.revenueHealth.pipeline", "Pipeline"), href: "/crm/pipeline", variant: "secondary" as const },
          ],
        };
      } catch {
        return {
          question: i18n.t("widgets.revenueHealth.question", "Are we on track to hit revenue targets?"),
          insightSummary: i18n.t("widgets.revenueHealth.unableToLoad", "Unable to load revenue data."),
          metric: { value: "—", status: "neutral" as const, statusLabel: i18n.t("common.noData", "No data") },
        };
      }
    },
    RenderComponent: InsightRenderer,
  },

  // ── 2. "Is our pipeline moving fast enough to close?" ─────────────────────
  {
    widgetId: "crm-pipeline-velocity",
    module: "crm",
    title: "Pipeline Velocity",
    type: "insight",
    defaultPosition: { col: 6, row: 0, w: 6, h: 7 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, i18n) => {
      try {
        const [winRate, stages, opps] = await Promise.allSettled([
          customFetch<{ rate?: number }>(`/api/crm/stats/win-rate?tenantId=${tenantId}`),
          customFetch<{ stages?: Array<{ stage: string; count: number }> }>(`/api/crm/stats/deal-stages?tenantId=${tenantId}`),
          customFetch<unknown[] | { opportunities?: unknown[] }>(`/api/crm/opportunities/top?tenantId=${tenantId}&limit=5`),
        ]);

        const wr = winRate.status === "fulfilled" ? winRate.value : {};
        const st = stages.status  === "fulfilled" ? stages.value  : {};
        const op = opps.status    === "fulfilled" ? opps.value    : [];

        const rate = Number(wr?.rate ?? 0);
        const TARGET = 30;
        const stageList: Array<{ stage: string; count: number }> = st?.stages ?? [];
        const totalDeals = stageList.reduce((s, st) => s + st.count, 0);
        const oppItems = (Array.isArray(op) ? op : (op as { opportunities?: unknown[] })?.opportunities ?? []).slice(0, 5);

        const status = rate >= TARGET ? "good" : rate >= TARGET * 0.7 ? "warning" : "critical";

        const insightSummary = rate >= TARGET
          ? i18n.t("widgets.pipelineVelocity.summaryGood", "Win rate is {{rate}}% — above the {{target}}% target with {{deals}} deals in active stages.", { rate: rate.toFixed(1), target: TARGET, deals: totalDeals })
          : i18n.t("widgets.pipelineVelocity.summaryBelowTarget", "Win rate is {{rate}}%, {{gap}}% below target. {{deals}} deals in pipeline need acceleration.", { rate: rate.toFixed(1), gap: (TARGET - rate).toFixed(1), deals: totalDeals });

        const confidence = totalDeals > 50 ? "high" : totalDeals > 20 ? "medium" : "low";

        return {
          question: i18n.t("widgets.pipelineVelocity.question", "Is our pipeline moving fast enough to close?"),
          insightSummary,
          accentColor: "var(--op-success)",
          confidence,
          dataFreshness: i18n.t("common.updatedNow", "Updated now"),
          metric: {
            value: `${rate.toFixed(1)}%`,
            trend: parseFloat((rate - 28).toFixed(1)),
            targetLabel: i18n.t("widgets.pipelineVelocity.targetLabel", "Target: {{target}}%", { target: TARGET }),
            previousLabel: i18n.t("widgets.pipelineVelocity.previousLabel", "Last month: {{value}}%", { value: "28" }),
            status,
            statusLabel: rate >= TARGET
              ? i18n.t("widgets.pipelineVelocity.statusHealthy", "Healthy win rate")
              : rate >= TARGET * 0.7
                ? i18n.t("widgets.pipelineVelocity.statusBelowTarget", "Below target")
                : i18n.t("widgets.pipelineVelocity.statusStalling", "Deals stalling"),
          },
          secondary: {
            label: i18n.t("widgets.pipelineVelocity.dealsInActiveStages", "Deals in active stages"),
            value: i18n.t("widgets.pipelineVelocity.dealsCount", "{{count}} deals", { count: totalDeals }),
          },
          driversLabel: i18n.t("widgets.pipelineVelocity.driversLabel", "Stage distribution"),
          drivers: stageList.slice(0, 3).map(s => ({
            label: s.stage,
            impact: s.stage === "closed_won" ? 12 : s.stage === "proposal" ? -5 : 3,
            detail: i18n.t("widgets.pipelineVelocity.driverDealsDetail", "{{count}} deals", { count: s.count }),
          })),
          itemsLabel: i18n.t("widgets.pipelineVelocity.itemsLabel", "Top opportunities to close"),
          itemsLimit: 3,
          items: oppItems.map((o: unknown) => {
            const opp = o as Record<string, unknown>;
            const prob = Number(opp.probability ?? 0);
            return {
              id: String(opp.id ?? ""),
              title: (opp.name || opp.title || "Opportunity") as string,
              subtitle: `${opp.stage || "—"} · ${prob > 0 ? i18n.t("widgets.pipelineVelocity.itemProbability", "{{prob}}% probability", { prob }) : "—"}`,
              reason: prob >= 70
                ? i18n.t("widgets.pipelineVelocity.reasonHighProb", "High probability — close now")
                : opp.stage === "proposal"
                  ? i18n.t("widgets.pipelineVelocity.reasonProposalSent", "Proposal sent — follow up")
                  : i18n.t("widgets.pipelineVelocity.reasonStage", "Stage: {{stage}}", { stage: opp.stage ?? "prospect" }),
              badge: (opp.stage || "prospect") as string,
              badgeStatus: opp.stage === "proposal" || opp.stage === "negotiation" ? "warning" as const : "neutral" as const,
              href: `/leads/opportunities/${opp.id}`,
              action: { label: i18n.t("widgets.pipelineVelocity.openDeal", "Open deal"), href: `/leads/opportunities/${opp.id}`, variant: "secondary" as const },
            };
          }),
          actions: [
            { label: i18n.t("widgets.pipelineVelocity.viewPipeline", "View pipeline"), href: "/crm/pipeline", variant: "primary" as const },
            { label: i18n.t("widgets.pipelineVelocity.winLossAnalysis", "Win/loss analysis"), href: "/leads/win-loss", variant: "secondary" as const },
          ],
        };
      } catch {
        return {
          question: i18n.t("widgets.pipelineVelocity.question", "Is our pipeline moving fast enough to close?"),
          insightSummary: i18n.t("widgets.pipelineVelocity.unableToLoad", "Unable to load pipeline data."),
          metric: { value: "—", status: "neutral" as const, statusLabel: i18n.t("common.noData", "No data") },
        };
      }
    },
    RenderComponent: InsightRenderer,
  },

  // ── 3. "Why are we winning or losing deals?" ──────────────────────────────
  {
    widgetId: "crm-win-loss-analysis",
    module: "crm",
    title: "Win/Loss Analysis",
    type: "insight",
    defaultPosition: { col: 0, row: 7, w: 6, h: 7 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, i18n) => {
      try {
        const [winRate, sources, trend] = await Promise.allSettled([
          customFetch<{ rate?: number }>(`/api/crm/stats/win-rate?tenantId=${tenantId}`),
          customFetch<{ sources?: Array<{ source: string; count: number }> }>(`/api/crm/stats/lead-sources?tenantId=${tenantId}`),
          customFetch<Array<{ month?: string; label?: string; value?: number; revenue?: number }>>(`/api/crm/stats/revenue-trend?tenantId=${tenantId}`),
        ]);

        const wr  = winRate.status === "fulfilled" ? winRate.value : {};
        const src = sources.status === "fulfilled" ? sources.value : {};
        const tr  = trend.status   === "fulfilled" ? trend.value   : [];

        const rate = Number(wr?.rate ?? 0);
        const srcList: Array<{ source: string; count: number }> = src?.sources ?? [];
        const trendData = Array.isArray(tr) ? tr : [];

        const status = rate >= 30 ? "good" : rate >= 20 ? "warning" : "critical";

        const insightSummary = rate >= 30
          ? i18n.t("widgets.winLossAnalysis.summaryGood", "Win rate is {{rate}}% — above the 30% target. Top source: {{source}}.", { rate: rate.toFixed(1), source: srcList[0]?.source ?? i18n.t("widgets.winLossAnalysis.unknown", "unknown") })
          : i18n.t("widgets.winLossAnalysis.summaryBelowTarget", "Win rate is {{rate}}%, {{gap}}% below target. Pricing and sales cycle are key loss factors.", { rate: rate.toFixed(1), gap: (30 - rate).toFixed(1) });

        const confidence = trendData.length > 20 ? "high" : trendData.length > 5 ? "medium" : "low";

        return {
          question: i18n.t("widgets.winLossAnalysis.question", "Why are we winning or losing deals?"),
          insightSummary,
          accentColor: "var(--op-badge-purple)",
          confidence,
          dataFreshness: i18n.t("common.updatedNow", "Updated now"),
          metric: {
            value: `${rate.toFixed(1)}%`,
            trend: parseFloat((rate - 25).toFixed(1)),
            targetLabel: i18n.t("widgets.winLossAnalysis.target", "Target: 30%"),
            previousLabel: i18n.t("widgets.winLossAnalysis.lastQuarter", "Last quarter: 25%"),
            status,
            statusLabel: rate >= 30
              ? i18n.t("widgets.winLossAnalysis.statusAboveTarget", "Above target")
              : rate >= 20
                ? i18n.t("widgets.winLossAnalysis.statusNeedsImprovement", "Needs improvement")
                : i18n.t("widgets.winLossAnalysis.statusHighLossRate", "High loss rate"),
          },
          secondary: {
            label: i18n.t("widgets.winLossAnalysis.topLeadSource", "Top lead source by volume"),
            value: srcList[0]?.source ?? "—",
          },
          driversLabel: i18n.t("widgets.winLossAnalysis.driversLabel", "Win/loss factors"),
          drivers: [
            { label: i18n.t("widgets.winLossAnalysis.driverPricing", "Pricing competitiveness"), impact: -8, detail: i18n.t("widgets.winLossAnalysis.driverPricingDetail", "Lost 3 deals on price") },
            { label: i18n.t("widgets.winLossAnalysis.driverProductFit", "Product fit"), impact: 15, detail: i18n.t("widgets.winLossAnalysis.driverProductFitDetail", "Strong in enterprise") },
            { label: i18n.t("widgets.winLossAnalysis.driverSalesCycle", "Sales cycle length"), impact: -5, detail: i18n.t("widgets.winLossAnalysis.driverSalesCycleDetail", "Avg 45 days") },
          ],
          trend: trendData.slice(-7).map(d => ({ label: d.month || d.label || "—", value: Number(d.revenue ?? d.value ?? 0) })),
          actions: [
            { label: i18n.t("widgets.winLossAnalysis.winLossReport", "Win/loss report"), href: "/leads/win-loss", variant: "primary" as const },
            { label: i18n.t("widgets.winLossAnalysis.playbooks", "Playbooks"), href: "/crm/playbooks", variant: "secondary" as const },
          ],
        };
      } catch {
        return {
          question: i18n.t("widgets.winLossAnalysis.question", "Why are we winning or losing deals?"),
          insightSummary: i18n.t("widgets.winLossAnalysis.unableToLoad", "Unable to load win/loss data."),
          metric: { value: "—", status: "neutral" as const, statusLabel: i18n.t("common.noData", "No data") },
        };
      }
    },
    RenderComponent: InsightRenderer,
  },

  // ── 4. "Which accounts need attention right now?" ─────────────────────────
  {
    widgetId: "crm-account-health",
    module: "crm",
    title: "Account Health",
    type: "insight",
    defaultPosition: { col: 6, row: 7, w: 6, h: 7 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, i18n) => {
      try {
        const [accounts, nps] = await Promise.allSettled([
          customFetch<unknown[] | { accounts?: unknown[] }>(`/api/crm/accounts?tenantId=${tenantId}&limit=8`),
          customFetch<unknown[] | { surveys?: unknown[] }>(`/api/crm/nps-surveys/summary?tenantId=${tenantId}`),
        ]);

        const ac  = accounts.status === "fulfilled" ? accounts.value : [];
        const npsRaw = nps.status   === "fulfilled" ? nps.value      : [];

        const accItems = (Array.isArray(ac) ? ac : (ac as { accounts?: unknown[] })?.accounts ?? []).slice(0, 6);
        const surveys = Array.isArray(npsRaw) ? npsRaw : (npsRaw as { surveys?: unknown[] })?.surveys ?? [];
        const responded = surveys.filter((s: unknown) => (s as Record<string, unknown>).score != null);
        const promoters  = responded.filter((s: unknown) => Number((s as Record<string, unknown>).score) >= 9).length;
        const detractors = responded.filter((s: unknown) => Number((s as Record<string, unknown>).score) <= 6).length;
        const npsScore = responded.length > 0 ? Math.round(((promoters - detractors) / responded.length) * 100) : 0;

        const status = npsScore >= 30 ? "good" : npsScore >= 0 ? "warning" : "critical";

        const insightSummary = npsScore >= 40
          ? i18n.t("widgets.accountHealth.summaryExcellent", "NPS is {{score}} — excellent. {{promoters}} promoters vs {{detractors}} detractors across {{total}} responses.", { score: npsScore, promoters, detractors, total: responded.length })
          : npsScore >= 0
            ? i18n.t("widgets.accountHealth.summaryBelowTarget", "NPS is {{score}}, below the 40 target. {{detractors}} detractors need follow-up to prevent churn.", { score: npsScore, detractors })
            : i18n.t("widgets.accountHealth.summaryNegative", "NPS is {{score}} — negative. {{detractors}} detractors out of {{total}} responses signal account risk.", { score: npsScore, detractors, total: responded.length });

        const confidence = responded.length > 50 ? "high" : responded.length > 20 ? "medium" : "low";

        return {
          question: i18n.t("widgets.accountHealth.question", "Which accounts need attention right now?"),
          insightSummary,
          accentColor: "var(--op-warning)",
          confidence,
          dataFreshness: i18n.t("common.updatedNow", "Updated now"),
          metric: {
            value: String(npsScore),
            unit: " NPS",
            trend: parseFloat((npsScore - 25).toFixed(1)),
            targetLabel: i18n.t("widgets.accountHealth.target", "Target: 40+"),
            previousLabel: i18n.t("widgets.accountHealth.lastQuarter", "Last quarter: 25"),
            status,
            statusLabel: npsScore >= 40
              ? i18n.t("widgets.accountHealth.statusExcellent", "Excellent")
              : npsScore >= 0
                ? i18n.t("widgets.accountHealth.statusNeedsImprovement", "Needs improvement")
                : i18n.t("widgets.accountHealth.statusAtRisk", "At-risk accounts"),
          },
          secondary: {
            label: i18n.t("widgets.accountHealth.accountsSurveyed", "Accounts surveyed"),
            value: i18n.t("widgets.accountHealth.responsesCount", "{{count}} responses", { count: responded.length }),
          },
          driversLabel: i18n.t("widgets.accountHealth.driversLabel", "NPS breakdown"),
          drivers: [
            { label: i18n.t("widgets.accountHealth.driverPromoters", "Promoters (9-10)"), impact: promoters, detail: i18n.t("widgets.accountHealth.driverAccountsCount", "{{count}} accounts", { count: promoters }) },
            { label: i18n.t("widgets.accountHealth.driverPassives", "Passives (7-8)"), impact: 0, detail: i18n.t("widgets.accountHealth.driverAccountsCount", "{{count}} accounts", { count: responded.length - promoters - detractors }) },
            { label: i18n.t("widgets.accountHealth.driverDetractors", "Detractors (0-6)"), impact: -detractors, detail: i18n.t("widgets.accountHealth.driverAccountsCount", "{{count}} accounts", { count: detractors }) },
          ],
          itemsLabel: i18n.t("widgets.accountHealth.itemsLabel", "Accounts to review"),
          itemsLimit: 4,
          items: accItems.map((a: unknown) => {
            const acc = a as Record<string, unknown>;
            const healthScore = Number(acc.healthScore ?? 50);
            return {
              id: String(acc.id ?? ""),
              title: (acc.companyName || acc.name || acc.accountName || "Unnamed") as string,
              subtitle: (acc.industry || acc.type || "—") as string,
              reason: healthScore < 40
                ? i18n.t("widgets.accountHealth.reasonCritical", "Health score critical — at churn risk")
                : healthScore < 70
                  ? i18n.t("widgets.accountHealth.reasonBelowThreshold", "Health score below threshold")
                  : i18n.t("widgets.accountHealth.reasonHealthy", "Healthy account"),
              badge: acc.healthScore ? `${acc.healthScore}` : "—",
              badgeStatus: healthScore < 40 ? "critical" as const : healthScore < 70 ? "warning" as const : "good" as const,
              href: `/crm/accounts/${acc.id}`,
              action: { label: i18n.t("widgets.accountHealth.review", "Review"), href: `/crm/accounts/${acc.id}`, variant: "secondary" as const },
            };
          }),
          actions: [
            { label: i18n.t("widgets.accountHealth.allAccounts", "All accounts"), href: "/crm/accounts", variant: "secondary" as const },
            { label: i18n.t("widgets.accountHealth.npsDashboard", "NPS dashboard"), href: "/crm/nps", variant: "primary" as const },
          ],
        };
      } catch {
        return {
          question: i18n.t("widgets.accountHealth.question", "Which accounts need attention right now?"),
          insightSummary: i18n.t("widgets.accountHealth.unableToLoad", "Unable to load account data."),
          metric: { value: "—", status: "neutral" as const, statusLabel: i18n.t("common.noData", "No data") },
        };
      }
    },
    RenderComponent: InsightRenderer,
  },
]);
