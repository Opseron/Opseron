/**
 * Marketing widgets — decision engine approach.
 *
 *  1. marketing-campaign-roi    → "Are our campaigns generating profitable returns?"
 *  2. marketing-lead-quality    → "Are we generating leads that actually convert?"
 *  3. marketing-channel-health  → "Which channels are worth investing in?"
 */
import { registerModuleWidgets } from "../../shell/src/lib/widgetRegistry";
import { InsightRenderer } from "../../shell/src/components/widgets/renderers/InsightRenderer";
import api from "@shared/lib/apiClient";

const ROLES = ["admin", "marketing_manager"] as const;
const PERMS = ["marketing:read"] as const;

const fmt = (n: number, prefix = "") =>
  `${prefix}${n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M` : n >= 1_000 ? `${(n / 1_000).toFixed(1)}K` : n.toLocaleString()}`;

registerModuleWidgets("marketing", [

  // ── 1. "Are our campaigns generating profitable returns?" ─────────────────
  {
    widgetId: "marketing-campaign-roi",
    module: "marketing",
    title: "Campaign ROI",
    type: "insight",
    defaultPosition: { col: 0, row: 0, w: 6, h: 7 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, i18n) => {
      try {
        const [roas, cpa, stats, campaigns] = await Promise.allSettled([
          api.get("/api/marketing/stats/roas",   { params: { tenantId } }),
          api.get("/api/marketing/stats/cpa",    { params: { tenantId } }),
          api.get("/api/marketing/stats",        { params: { tenantId } }),
          api.get("/api/marketing/campaigns/roi",{ params: { tenantId, limit: 5 } }),
        ]);

        const ro = roas.status     === "fulfilled" ? roas.value.data     : {};
        const cp = cpa.status      === "fulfilled" ? cpa.value.data      : {};
        const st = stats.status    === "fulfilled" ? stats.value.data    : {};
        const ca = campaigns.status === "fulfilled" ? campaigns.value.data : {};

        const roasVal = Number(ro?.roas ?? 0);
        const cpaVal  = Number(cp?.cpa ?? 0);
        const active  = Number(st?.active ?? 0);
        const roiCampaigns: Array<{ name: string; roi: number; spend?: number }> = ca?.campaigns ?? [];
        const TARGET_ROAS = 3;

        const status = roasVal >= TARGET_ROAS ? "good" : roasVal >= TARGET_ROAS * 0.7 ? "warning" : "critical";

        const insightSummary = roasVal >= TARGET_ROAS
          ? i18n.t("marketing.widgets.campaignRoi.summaryGood", "ROAS is {{roas}}x — above the {{target}}x target. CPA at {{cpa}} across {{active}} active campaigns.", { roas: roasVal.toFixed(2), target: TARGET_ROAS, cpa: fmt(cpaVal, "$"), active })
          : roasVal >= 1
            ? i18n.t("marketing.widgets.campaignRoi.summaryWarning", "ROAS is {{roas}}x — breaking even but below the {{target}}x target. CPA is {{cpa}}.", { roas: roasVal.toFixed(2), target: TARGET_ROAS, cpa: fmt(cpaVal, "$") })
            : i18n.t("marketing.widgets.campaignRoi.summaryCritical", "ROAS is {{roas}}x — campaigns are losing money. CPA of {{cpa}} exceeds revenue per acquisition.", { roas: roasVal.toFixed(2), cpa: fmt(cpaVal, "$") });

        const confidence = roiCampaigns.length > 20 ? "high" : roiCampaigns.length > 5 ? "medium" : "low";

        return {
          question: i18n.t("marketing.widgets.campaignRoi.question", "Are our campaigns generating profitable returns?"),
          insightSummary,
          accentColor: "var(--op-warning)",
          confidence,
          dataFreshness: "Updated now",
          metric: {
            value: `${roasVal.toFixed(2)}x`,
            unit: " ROAS",
            trend: parseFloat((roasVal - 2.5).toFixed(1)),
            targetLabel: `Target: ${TARGET_ROAS}x`,
            previousLabel: `CPA: ${fmt(cpaVal, "$")}`,
            status,
            statusLabel: roasVal >= TARGET_ROAS
              ? i18n.t("marketing.widgets.campaignRoi.statusGood", "Profitable")
              : roasVal >= 1
                ? i18n.t("marketing.widgets.campaignRoi.statusWarning", "Breaking even")
                : i18n.t("marketing.widgets.campaignRoi.statusCritical", "Losing money"),
          },
          secondary: {
            label: "Active campaigns",
            value: `${active} running`,
            status: active > 0 ? "good" : "warning",
          },
          driversLabel: i18n.t("marketing.widgets.campaignRoi.driversLabel", "Campaign performance"),
          drivers: roiCampaigns.slice(0, 3).map(c => ({
            label: c.name,
            impact: c.roi > 0 ? Math.round(c.roi) : Math.round(c.roi),
            detail: c.spend ? `${fmt(c.spend, "$")} spend` : "—",
          })),
          itemsLabel: i18n.t("marketing.widgets.campaignRoi.itemsLabel", "Top campaigns by ROI"),
          itemsLimit: 3,
          items: roiCampaigns.slice(0, 5).map(c => ({
            id: c.name,
            title: c.name,
            subtitle: c.spend ? `${fmt(c.spend, "$")} spend` : "—",
            reason: c.roi < 0
              ? i18n.t("marketing.widgets.campaignRoi.reasonNegative", "Negative ROI — pause or optimize")
              : c.roi < 20
                ? i18n.t("marketing.widgets.campaignRoi.reasonLow", "Low ROI — review targeting")
                : i18n.t("marketing.widgets.campaignRoi.reasonGood", "{{roi}}% ROI — performing well", { roi: c.roi.toFixed(0) }),
            badge: i18n.t("marketing.widgets.campaignRoi.badge", "{{sign}}{{roi}}% ROI", { sign: c.roi > 0 ? "+" : "", roi: c.roi.toFixed(0) }),
            badgeStatus: c.roi > 50 ? "good" as const : c.roi > 0 ? "neutral" as const : "critical" as const,
            href: "/marketing/campaigns",
          })),
          actions: [
            { label: i18n.t("marketing.widgets.campaignRoi.actionAnalytics", "Campaign analytics"), href: "/marketing/analytics", variant: "primary" as const },
            { label: i18n.t("marketing.widgets.campaignRoi.actionAttribution", "Attribution report"), href: "/marketing/attribution", variant: "secondary" as const },
          ],
        };
      } catch {
        return {
          question: i18n.t("marketing.widgets.campaignRoi.question", "Are our campaigns generating profitable returns?"),
          insightSummary: i18n.t("marketing.widgets.campaignRoi.unableToLoad", "Unable to load campaign data."),
          metric: { value: "—", status: "neutral" as const, statusLabel: i18n.t("marketing.widgets.campaignRoi.noData", "No data") },
        };
      }
    },
    RenderComponent: InsightRenderer,
  },

  // ── 2. "Are we generating leads that actually convert?" ───────────────────
  {
    widgetId: "marketing-lead-quality",
    module: "marketing",
    title: "Lead Quality",
    type: "insight",
    defaultPosition: { col: 6, row: 0, w: 6, h: 7 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, i18n) => {
      try {
        const [leads, mqlSql, emailStats, spendRev] = await Promise.allSettled([
          api.get("/api/marketing/stats/leads",          { params: { tenantId } }),
          api.get("/api/marketing/stats/mql-sql-ratio",  { params: { tenantId } }),
          api.get("/api/marketing/stats/email",          { params: { tenantId } }),
          api.get("/api/marketing/stats/spend-vs-revenue",{ params: { tenantId } }),
        ]);

        const ld = leads.status    === "fulfilled" ? leads.value.data    : {};
        const ms = mqlSql.status   === "fulfilled" ? mqlSql.value.data   : {};
        const em = emailStats.status === "fulfilled" ? emailStats.value.data : {};
        const sr = spendRev.status === "fulfilled" ? spendRev.value.data : {};

        const totalLeads = Number(ld?.total ?? ld?.count ?? 0);
        const qualified  = Number(ld?.qualified ?? 0);
        const ratio      = Number(ms?.ratio ?? 0);
        const openRate   = Number(em?.openRate ?? 0);
        const TARGET_RATIO = 0.3;

        const qualPct = totalLeads > 0 ? Math.round((qualified / totalLeads) * 100) : 0;
        const status = ratio >= TARGET_RATIO ? "good" : ratio >= TARGET_RATIO * 0.6 ? "warning" : "critical";

        const srPts: Array<{ month: string; spend?: number; revenue?: number }> = sr?.months ?? sr?.points ?? [];

        const insightSummary = ratio >= TARGET_RATIO
          ? i18n.t("marketing.widgets.leadQuality.summaryGood", "MQL-to-SQL conversion is {{ratio}}% — above the {{target}}% target. {{total}} total leads with {{qualPct}}% qualified.", { ratio: (ratio * 100).toFixed(0), target: (TARGET_RATIO * 100).toFixed(0), total: totalLeads, qualPct })
          : i18n.t("marketing.widgets.leadQuality.summaryWarning", "Lead quality is declining — MQL-to-SQL at {{ratio}}%, {{gap}}% below target. Email open rate at {{openRate}}%.", { ratio: (ratio * 100).toFixed(0), gap: ((TARGET_RATIO - ratio) * 100).toFixed(0), openRate: openRate.toFixed(1) });

        const confidence = totalLeads > 50 ? "high" : totalLeads > 20 ? "medium" : "low";

        return {
          question: i18n.t("marketing.widgets.leadQuality.question", "Are we generating leads that actually convert?"),
          insightSummary,
          accentColor: "var(--op-danger)",
          confidence,
          dataFreshness: "Updated now",
          metric: {
            value: `${(ratio * 100).toFixed(0)}%`,
            unit: " MQL→SQL",
            trend: parseFloat((ratio - 0.25).toFixed(2)) * 100,
            targetLabel: `Target: ${(TARGET_RATIO * 100).toFixed(0)}%`,
            previousLabel: `${totalLeads} total leads · ${qualPct}% qualified`,
            status,
            statusLabel: ratio >= TARGET_RATIO
              ? i18n.t("marketing.widgets.leadQuality.statusGood", "Good quality")
              : ratio >= TARGET_RATIO * 0.6
                ? i18n.t("marketing.widgets.leadQuality.statusWarning", "Quality declining")
                : i18n.t("marketing.widgets.leadQuality.statusCritical", "Low quality leads"),
          },
          secondary: {
            label: "Email open rate",
            value: `${openRate.toFixed(1)}%`,
            status: openRate >= 20 ? "good" : openRate >= 15 ? "warning" : "critical",
          },
          driversLabel: i18n.t("marketing.widgets.leadQuality.driversLabel", "Lead quality factors"),
          drivers: [
            {
              label: "MQL to SQL conversion",
              impact: parseFloat(((ratio - 0.25) * 100).toFixed(0)),
              detail: `${(ratio * 100).toFixed(0)}%`,
            },
            {
              label: "Email engagement",
              impact: openRate >= 20 ? 8 : -12,
              detail: `${openRate.toFixed(1)}% open rate`,
            },
            {
              label: "Lead qualification rate",
              impact: qualPct >= 30 ? 10 : -8,
              detail: `${qualPct}% qualified`,
            },
          ],
          trend: srPts.slice(-7).map(d => ({ label: d.month, value: Number(d.revenue ?? 0) })),
          actions: [
            { label: i18n.t("marketing.widgets.leadQuality.actionScoring", "Lead scoring"), href: "/marketing/scoring", variant: "primary" as const },
            { label: i18n.t("marketing.widgets.leadQuality.actionEmail", "Email campaigns"), href: "/marketing/email", variant: "secondary" as const },
          ],
        };
      } catch {
        return {
          question: i18n.t("marketing.widgets.leadQuality.question", "Are we generating leads that actually convert?"),
          insightSummary: i18n.t("marketing.widgets.leadQuality.unableToLoad", "Unable to load lead quality data."),
          metric: { value: "—", status: "neutral" as const, statusLabel: i18n.t("marketing.widgets.leadQuality.noData", "No data") },
        };
      }
    },
    RenderComponent: InsightRenderer,
  },

  // ── 3. "Which channels are worth investing in?" ───────────────────────────
  {
    widgetId: "marketing-channel-health",
    module: "marketing",
    title: "Channel Health",
    type: "insight",
    defaultPosition: { col: 0, row: 7, w: 6, h: 7 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, i18n) => {
      try {
        const [channels, activeCampaigns, leadSources] = await Promise.allSettled([
          api.get("/api/marketing/stats/channels",     { params: { tenantId } }),
          api.get("/api/marketing/campaigns",          { params: { tenantId, status: "active", limit: 5 } }),
          api.get("/api/marketing/stats/lead-sources", { params: { tenantId } }),
        ]);

        const ch = channels.status       === "fulfilled" ? channels.value.data       : {};
        const ac = activeCampaigns.status === "fulfilled" ? activeCampaigns.value.data : [];
        const ls = leadSources.status    === "fulfilled" ? leadSources.value.data    : {};

        const chList: Array<{ channel: string; count: number }> = ch?.channels ?? [];
        const acItems: Array<Record<string, unknown>> = Array.isArray(ac) ? ac : ac?.campaigns ?? [];
        const sources: Array<{ source: string; count: number }> = ls?.sources ?? [];

        const totalLeads = chList.reduce((s, c) => s + c.count, 0);
        const topChannel = chList.sort((a, b) => b.count - a.count)[0];
        const topPct = totalLeads > 0 ? Math.round((topChannel?.count ?? 0) / totalLeads * 100) : 0;

        const status = chList.length >= 3 && topPct <= 60 ? "good" : topPct > 60 ? "warning" : "neutral";

        const insightSummary = topPct > 60
          ? i18n.t("marketing.widgets.channelHealth.summaryWarning", "{{pct}}% of leads come from \"{{channel}}\" — over-reliant on one channel. {{count}} channels active.", { pct: topPct, channel: topChannel?.channel, count: chList.length })
          : chList.length >= 3
            ? i18n.t("marketing.widgets.channelHealth.summaryGood", "Lead sources are diversified across {{count}} channels. Top channel \"{{channel}}\" at {{pct}}%.", { count: chList.length, channel: topChannel?.channel, pct: topPct })
            : i18n.t("marketing.widgets.channelHealth.summaryCritical", "Only {{count}} active channels — consider expanding to reduce concentration risk.", { count: chList.length });

        const confidence = totalLeads > 50 ? "high" : totalLeads > 20 ? "medium" : "low";

        return {
          question: i18n.t("marketing.widgets.channelHealth.question", "Which channels are worth investing in?"),
          insightSummary,
          accentColor: "var(--op-accent)",
          confidence,
          dataFreshness: "Updated now",
          metric: {
            value: topChannel?.channel ?? "—",
            unit: " top channel",
            trend: topPct <= 60 ? 5 : -(topPct - 60),
            targetLabel: `${topPct}% of all leads`,
            previousLabel: `${chList.length} active channels`,
            status,
            statusLabel: topPct > 60
              ? i18n.t("marketing.widgets.channelHealth.statusWarning", "Over-reliant on one channel")
              : i18n.t("marketing.widgets.channelHealth.statusGood", "Healthy channel mix"),
          },
          secondary: {
            label: "Active campaigns",
            value: `${acItems.length} running`,
            status: acItems.length > 0 ? "good" : "warning",
          },
          driversLabel: i18n.t("marketing.widgets.channelHealth.driversLabel", "Channel breakdown"),
          drivers: chList.slice(0, 2).map((c, i) => ({
            label: c.channel,
            impact: i === 0 ? 5 : i === 1 ? -3 : 2,
            detail: `${c.count} leads (${totalLeads > 0 ? Math.round(c.count / totalLeads * 100) : 0}%)`,
          })).concat(sources.slice(0, 1).map(s => ({
            label: `Source: ${s.source}`,
            impact: 2,
            detail: `${s.count} leads`,
          }))),
          itemsLabel: i18n.t("marketing.widgets.channelHealth.itemsLabel", "Active campaigns"),
          itemsLimit: 3,
          items: acItems.slice(0, 5).map(c => ({
            id: String(c.id ?? ""),
            title: String(c.name ?? "Campaign"),
            subtitle: `${c.type || "—"} · ${c.channel || "—"}`,
            reason: c.endDate && new Date(String(c.endDate)) < new Date(Date.now() + 7 * 86400000)
              ? i18n.t("marketing.widgets.channelHealth.reasonExpiring", "Ends in {{days}}d — review performance", { days: Math.max(0, Math.floor((new Date(String(c.endDate)).getTime() - Date.now()) / 86400000)) })
              : i18n.t("marketing.widgets.channelHealth.reasonActive", "Status: {{status}}", { status: c.status ?? "active" }),
            badge: String(c.status ?? "active"),
            badgeStatus: "good" as const,
            href: `/marketing/campaigns/${c.id}`,
          })),
          actions: [
            { label: i18n.t("marketing.widgets.channelHealth.actionAttribution", "Attribution report"), href: "/marketing/attribution", variant: "primary" as const },
            { label: i18n.t("marketing.widgets.channelHealth.actionNew", "New campaign"), href: "/marketing/campaigns?new=1", variant: "secondary" as const },
          ],
        };
      } catch {
        return {
          question: i18n.t("marketing.widgets.channelHealth.question", "Which channels are worth investing in?"),
          insightSummary: i18n.t("marketing.widgets.channelHealth.unableToLoad", "Unable to load channel data."),
          metric: { value: "—", status: "neutral" as const, statusLabel: i18n.t("marketing.widgets.channelHealth.noData", "No data") },
        };
      }
    },
    RenderComponent: InsightRenderer,
  },
]);
