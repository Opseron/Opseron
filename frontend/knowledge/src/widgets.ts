/**
 * Knowledge widgets — elite decision engine.
 * insightSummary + impact drivers + reason on items + contextual actions.
 */
import { registerModuleWidgets } from "../../shell/src/lib/widgetRegistry";
import { InsightRenderer } from "../../shell/src/components/widgets/renderers/InsightRenderer";
import api from "@shared/lib/apiClient";


const ROLES = ["admin", "knowledge_manager", "support_agent"] as const;
const PERMS = ["knowledge:read"] as const;
type JsonRow = Record<string, unknown>;

registerModuleWidgets("knowledge", [

  // ── "Is our knowledge base helping customers self-serve?" ─────────────────
  {
    widgetId: "knowledge-deflection-health",
    module: "knowledge", title: "Self-Service Effectiveness", type: "insight",
    defaultPosition: { col: 0, row: 0, w: 6, h: 8 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, i18n) => {
      try {
        const [deflection, helpfulness, stale, total] = await Promise.allSettled([
          api.get("/api/knowledge/stats/deflection-rate", { params: { tenantId } }),
          api.get("/api/knowledge/stats/avg-helpfulness", { params: { tenantId } }),
          api.get("/api/knowledge/articles/stale", { params: { tenantId, limit: 1 } }),
          api.get("/api/knowledge/articles", { params: { tenantId, limit: 1 } }),
        ]);

        const def = deflection.status === "fulfilled" ? deflection.value.data : {};
        const help = helpfulness.status === "fulfilled" ? helpfulness.value.data : {};
        const st = stale.status === "fulfilled" ? stale.value.data : {};
        const tot = total.status === "fulfilled" ? total.value.data : {};

        const deflRate = Number((def as JsonRow)?.rate ?? 0);
        const helpScore = Number((help as JsonRow)?.score ?? 0);
        const staleCount = Number((st as JsonRow)?.total ?? (st as JsonRow)?.count ?? 0);
        const totalCount = Number((tot as JsonRow)?.total ?? (tot as JsonRow)?.count ?? 0);

        const TARGET_DEFLECTION = 40;
        const status = deflRate >= TARGET_DEFLECTION ? "good" : deflRate >= 25 ? "warning" : "critical";

        const insightSummary = deflRate >= TARGET_DEFLECTION
          ? i18n.t("knowledge.widgets.deflectionHealth.summaryGood", "{{rate}}% of support tickets deflected by knowledge base. Helpfulness score {{score}}/5.", { rate: deflRate.toFixed(1), score: helpScore.toFixed(1) })
          : i18n.t("knowledge.widgets.deflectionHealth.summaryWarning", "Only {{rate}}% deflection rate — below {{target}}% target. {{stale}} stale articles reducing effectiveness.", { rate: deflRate.toFixed(1), target: TARGET_DEFLECTION, stale: staleCount });

        const staleItems: JsonRow[] = [];
        try {
          const staleRes = await api.get("/api/knowledge/articles/stale", { params: { tenantId, limit: 5 } });
          const d = staleRes.data;
          const arr: JsonRow[] = Array.isArray(d) ? d as JsonRow[] : (d as JsonRow)?.articles as JsonRow[] ?? [];
          staleItems.push(...arr.slice(0, 5));
        } catch { /* ignore */ }

        return {
          question: i18n.t("knowledge.widgets.deflectionHealth.question", "Is our knowledge base helping customers self-serve?"),
          insightSummary,
          accentColor: "var(--op-accent)",
          confidence: totalCount > 20 ? "high" : "medium",
          dataFreshness: "Updated now",
          metric: {
            value: `${deflRate.toFixed(1)}%`,
            unit: " deflection",
            trend: parseFloat((deflRate - TARGET_DEFLECTION).toFixed(1)),
            targetLabel: `Target: ${TARGET_DEFLECTION}%`,
            previousLabel: `${totalCount} total articles`,
            status,
            statusLabel: deflRate >= TARGET_DEFLECTION
              ? i18n.t("knowledge.widgets.deflectionHealth.statusGood", "Effective")
              : deflRate >= 25
                ? i18n.t("knowledge.widgets.deflectionHealth.statusWarning", "Below target")
                : i18n.t("knowledge.widgets.deflectionHealth.statusCritical", "Low deflection"),
          },
          secondary: {
            label: "Avg helpfulness score",
            value: `${helpScore.toFixed(1)}/5`,
            status: helpScore >= 4 ? "good" : helpScore >= 3 ? "warning" : "critical",
          },
          driversLabel: i18n.t("knowledge.widgets.deflectionHealth.driversLabel", "Deflection impact"),
          drivers: [
            { label: "Stale articles", impact: staleCount > 10 ? -(staleCount * 2) : 5, confidence: "high", detail: `${staleCount} outdated` },
            { label: "Helpfulness score", impact: helpScore >= 4 ? 8 : helpScore >= 3 ? 2 : -5, confidence: "high", detail: `${helpScore.toFixed(1)}/5 avg` },
          ],
          itemsLabel: i18n.t("knowledge.widgets.deflectionHealth.itemsLabel", "Stale articles — update to improve deflection"),
          itemsLimit: 3,
          items: staleItems.map(a => ({
            id: String(a.id ?? ""),
            title: String(a.title ?? "Article"),
            subtitle: String(a.category ?? "—"),
            reason: a.lastUpdated
              ? i18n.t("knowledge.widgets.deflectionHealth.reasonStale", "Not updated in {{days}}d", { days: Math.floor((Date.now() - new Date(String(a.lastUpdated)).getTime()) / 86400000) })
              : i18n.t("knowledge.widgets.deflectionHealth.reasonStaleContent", "Stale content"),
            badgeStatus: "warning" as const,
            href: `/knowledge/articles/${String(a.id ?? "")}`,
            action: { label: i18n.t("knowledge.widgets.deflectionHealth.actionUpdate", "Update"), href: `/knowledge/articles/${String(a.id ?? "")}/edit`, variant: "primary" as const },
          })),
          actions: [
            { label: staleCount > 0 ? i18n.t("knowledge.widgets.deflectionHealth.actionUpdateStale", "Update {{count}} stale articles", { count: staleCount }) : i18n.t("knowledge.widgets.deflectionHealth.actionViewKB", "View knowledge base"), href: "/knowledge/articles", variant: "primary" as const },
            { label: i18n.t("knowledge.widgets.deflectionHealth.actionAnalytics", "View analytics"), href: "/knowledge/stats", variant: "secondary" as const },
          ],
        };
      } catch {
        return {
          question: i18n.t("knowledge.widgets.deflectionHealth.question", "Is our knowledge base helping customers self-serve?"),
          insightSummary: i18n.t("knowledge.widgets.deflectionHealth.unableToLoad", "Unable to load knowledge data."),
          metric: { value: "—", status: "neutral" as const, statusLabel: i18n.t("knowledge.widgets.deflectionHealth.noData", "No data") },
        };
      }
    },
    RenderComponent: InsightRenderer,
  },

  // ── "What content is most valuable?" ─────────────────────────────────────
  {
    widgetId: "knowledge-content-value",
    module: "knowledge", title: "Content Value", type: "insight",
    defaultPosition: { col: 6, row: 0, w: 6, h: 8 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, i18n) => {
      try {
        const [mostViewed, viewsTrend, published] = await Promise.allSettled([
          api.get("/api/knowledge/articles/most-viewed", { params: { tenantId, limit: 5 } }),
          api.get("/api/knowledge/stats/views-trend", { params: { tenantId } }),
          api.get("/api/knowledge/stats/published-this-month", { params: { tenantId } }),
        ]);

        const mv = mostViewed.status === "fulfilled" ? mostViewed.value.data : {};
        const vt = viewsTrend.status === "fulfilled" ? viewsTrend.value.data : {};
        const pub = published.status === "fulfilled" ? published.value.data : {};

        const topItems: JsonRow[] = Array.isArray(mv) ? mv as JsonRow[] : (mv as JsonRow)?.articles as JsonRow[] ?? [];
        const trendPts: Array<{ month?: string; label?: string; views?: number; value?: number }> =
          Array.isArray(vt) ? vt as Array<{ month?: string; label?: string; views?: number; value?: number }> : (vt as JsonRow)?.points as Array<{ month?: string; label?: string; views?: number; value?: number }> ?? [];
        const pubCount = Number((pub as JsonRow)?.count ?? 0);

        const totalViews = topItems.reduce((s, a) => s + Number(a.views ?? 0), 0);
        const topArticle = topItems[0];

        const status = totalViews > 1000 ? "good" : totalViews > 200 ? "neutral" : "warning";

        const insightSummary = totalViews > 1000
          ? i18n.t("knowledge.widgets.contentValue.summaryGood", "Top articles driving {{views}} views. {{count}} new articles published this month.", { views: totalViews.toLocaleString(), count: pubCount })
          : i18n.t("knowledge.widgets.contentValue.summaryNeutral", "Knowledge base getting {{views}} views. {{count}} articles published this month.", { views: totalViews.toLocaleString(), count: pubCount });

        return {
          question: i18n.t("knowledge.widgets.contentValue.question", "What content is most valuable?"),
          insightSummary,
          accentColor: "var(--op-badge-purple)",
          confidence: topItems.length > 0 ? "high" : "low",
          dataFreshness: "Updated now",
          metric: {
            value: totalViews.toLocaleString(),
            unit: " views",
            trend: pubCount > 5 ? 8 : 2,
            targetLabel: `${topItems.length} top articles`,
            previousLabel: `${pubCount} published this month`,
            status,
            statusLabel: totalViews > 1000
              ? i18n.t("knowledge.widgets.contentValue.statusGood", "High engagement")
              : i18n.t("knowledge.widgets.contentValue.statusNeutral", "Growing"),
          },
          secondary: {
            label: "Top article",
            value: topArticle ? String(topArticle.title ?? "—").slice(0, 30) : "—",
            status: "neutral",
          },
          driversLabel: i18n.t("knowledge.widgets.contentValue.driversLabel", "Content performance"),
          drivers: [
            { label: "Top article views", impact: topArticle ? (Number(topArticle.views ?? 0) > 500 ? 8 : 3) : 0, confidence: "high", detail: topArticle ? `${Number(topArticle.views ?? 0)} views` : "No data" },
            { label: "New content velocity", impact: pubCount > 5 ? 5 : pubCount > 0 ? 2 : -3, confidence: "medium", detail: `${pubCount} this month` },
          ],
          trend: trendPts.slice(-7).map(d => ({ label: d.month || d.label || "—", value: Number(d.views ?? d.value ?? 0) })),
          itemsLabel: i18n.t("knowledge.widgets.contentValue.itemsLabel", "Most viewed articles"),
          itemsLimit: 3,
          items: topItems.map(a => ({
            id: String(a.id ?? ""),
            title: String(a.title ?? "Article"),
            subtitle: String(a.category ?? "—"),
            reason: i18n.t("knowledge.widgets.contentValue.reasonViews", "{{views}} views — high value content", { views: Number(a.views ?? 0).toLocaleString() }),
            badgeStatus: "good" as const,
            href: `/knowledge/articles/${String(a.id ?? "")}`,
          })),
          actions: [
            { label: i18n.t("knowledge.widgets.contentValue.actionViewAll", "View all articles"), href: "/knowledge/articles", variant: "primary" as const },
            { label: i18n.t("knowledge.widgets.contentValue.actionCreate", "Create article"), href: "/knowledge/new", variant: "secondary" as const },
          ],
        };
      } catch {
        return {
          question: i18n.t("knowledge.widgets.contentValue.question", "What content is most valuable?"),
          insightSummary: i18n.t("knowledge.widgets.contentValue.unableToLoad", "Unable to load content data."),
          metric: { value: "—", status: "neutral" as const, statusLabel: i18n.t("knowledge.widgets.contentValue.noData", "No data") },
        };
      }
    },
    RenderComponent: InsightRenderer,
  },
]);
