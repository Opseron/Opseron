/**
 * Developer widgets — decision engine approach.
 *
 *  1. developer-api-health  → "Is our API healthy and performing well?"
 *  2. developer-integration-risk → "Are any integrations at risk of failing?"
 */
import { registerModuleWidgets } from "../../shell/src/lib/widgetRegistry";
import { InsightRenderer } from "../../shell/src/components/widgets/renderers/InsightRenderer";
import api from "@shared/lib/apiClient";


const ROLES = ["admin", "developer"] as const;
const PERMS = ["developer:read"] as const;

const fmt = (n: number, prefix = "") =>
  `${prefix}${n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M` : n >= 1_000 ? `${(n / 1_000).toFixed(1)}K` : n.toLocaleString()}`;

registerModuleWidgets("developer", [

  {
    widgetId: "developer-api-health",
    module: "developer",
    title: "API Health",
    type: "insight",
    defaultPosition: { col: 0, row: 0, w: 6, h: 7 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, i18n) => {
      try {
        const [apiCalls, errorRate, latency, callTrend] = await Promise.allSettled([
          api.get("/api/developer/stats/api-calls",        { params: { tenantId, period: "24h" } }),
          api.get("/api/developer/stats/error-rate",       { params: { tenantId } }),
          api.get("/api/developer/stats/latency",          { params: { tenantId } }),
          api.get("/api/developer/stats/call-volume-trend",{ params: { tenantId } }),
        ]);

        const ac = apiCalls.status  === "fulfilled" ? apiCalls.value.data  : {};
        const er = errorRate.status === "fulfilled" ? errorRate.value.data : {};
        const lt = latency.status   === "fulfilled" ? latency.value.data   : {};
        const ct = callTrend.status === "fulfilled" ? callTrend.value.data : {};

        const calls    = Number(ac?.count ?? 0);
        const errRate  = Number(er?.rate ?? er?.errorRate ?? 0);
        const latMs    = Number(lt?.avgMs ?? lt?.latency ?? lt?.ms ?? 0);
        const trendPts: Array<{ month?: string; label?: string; count?: number; value?: number }> =
          Array.isArray(ct) ? ct : ct?.points ?? [];
        const TARGET_ERR = 1;

        const status = errRate <= TARGET_ERR && latMs <= 500 ? "good"
          : errRate <= TARGET_ERR * 3 ? "warning" : "critical";

        const insightSummary = errRate <= TARGET_ERR && latMs <= 500
          ? i18n.t("developer.widgets.apiHealth.summaryGood", "API is healthy — {{calls}} calls/24h with {{errRate}}% error rate and {{latMs}}ms avg latency.", { calls: fmt(calls), errRate: errRate.toFixed(2), latMs: latMs.toFixed(0) })
          : errRate > TARGET_ERR
            ? i18n.t("developer.widgets.apiHealth.summaryErrorRate", "API error rate is {{errRate}}% — {{over}}% above the {{target}}% target. {{calls}} calls in last 24h.", { errRate: errRate.toFixed(2), over: (errRate - TARGET_ERR).toFixed(2), target: TARGET_ERR, calls: fmt(calls) })
            : i18n.t("developer.widgets.apiHealth.summaryLatency", "API latency is {{latMs}}ms — above the 500ms threshold. Error rate at {{errRate}}%.", { latMs: latMs.toFixed(0), errRate: errRate.toFixed(2) });

        const confidence = calls > 1000 ? "high" : calls > 100 ? "medium" : "low";

        return {
          question: i18n.t("developer.widgets.apiHealth.question", "Is our API healthy and performing well?"),
          insightSummary,
          accentColor: "var(--op-badge-purple)",
          confidence,
          dataFreshness: "Updated now",
          metric: {
            value: fmt(calls),
            unit: " calls/24h",
            trend: calls > 0 ? 5 : -5,
            targetLabel: `Error rate: ${errRate.toFixed(2)}%`,
            previousLabel: `Avg latency: ${latMs >= 1000 ? `${(latMs / 1000).toFixed(2)}s` : `${latMs.toFixed(0)}ms`}`,
            status,
            statusLabel: errRate <= TARGET_ERR
              ? i18n.t("developer.widgets.apiHealth.statusGood", "Healthy")
              : errRate <= TARGET_ERR * 3
                ? i18n.t("developer.widgets.apiHealth.statusWarning", "Degraded")
                : i18n.t("developer.widgets.apiHealth.statusCritical", "High error rate"),
          },
          secondary: {
            label: "Avg latency",
            value: latMs >= 1000 ? `${(latMs / 1000).toFixed(2)}s` : `${latMs.toFixed(0)}ms`,
            status: latMs <= 500 ? "good" : latMs <= 2000 ? "warning" : "critical",
          },
          driversLabel: i18n.t("developer.widgets.apiHealth.driversLabel", "API health factors"),
          drivers: [
            {
              label: "Error rate",
              impact: -(errRate * 10),
              detail: `${errRate.toFixed(2)}% (target: <${TARGET_ERR}%)`,
            },
            {
              label: "Response latency",
              impact: latMs <= 500 ? 10 : -15,
              detail: `${latMs.toFixed(0)}ms`,
            },
            {
              label: "Call volume",
              impact: calls > 1000 ? 8 : -5,
              detail: fmt(calls),
            },
          ],
          trend: trendPts.slice(-7).map(d => ({ label: d.month || d.label || "—", value: Number(d.count ?? d.value ?? 0) })),
          actions: [
            { label: i18n.t("developer.widgets.apiHealth.actionDashboard", "API dashboard"), href: "/developer", variant: "primary" as const },
            { label: i18n.t("developer.widgets.apiHealth.actionErrors", "Error logs"), href: "/developer/errors", variant: "secondary" as const },
          ],
        };
      } catch {
        return {
          question: i18n.t("developer.widgets.apiHealth.question", "Is our API healthy and performing well?"),
          insightSummary: i18n.t("developer.widgets.apiHealth.unableToLoad", "Unable to load API health data."),
          metric: { value: "—", status: "neutral" as const, statusLabel: i18n.t("developer.widgets.apiHealth.noData", "No data") },
        };
      }
    },
    RenderComponent: InsightRenderer,
  },

  {
    widgetId: "developer-integration-risk",
    module: "developer",
    title: "Integration Risk",
    type: "insight",
    defaultPosition: { col: 6, row: 0, w: 6, h: 7 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, i18n) => {
      try {
        const [webhooks, apiKeys, errors] = await Promise.allSettled([
          api.get("/api/developer/webhooks",      { params: { tenantId, status: "active" } }),
          api.get("/api/developer/api-keys",      { params: { tenantId, status: "active", limit: 8 } }),
          api.get("/api/developer/errors/recent", { params: { tenantId, limit: 5 } }),
        ]);

        const wh = webhooks.status === "fulfilled" ? webhooks.value.data : [];
        const ak = apiKeys.status  === "fulfilled" ? apiKeys.value.data  : [];
        const er = errors.status   === "fulfilled" ? errors.value.data   : [];

        const whCount = Number(wh?.count ?? (Array.isArray(wh) ? wh.length : 0));
        const akCount = Number(ak?.count ?? (Array.isArray(ak) ? ak.length : 0));
        const errItems: Array<Record<string, unknown>> = Array.isArray(er) ? er : er?.errors ?? [];

        const status = errItems.length === 0 ? "good" : errItems.length <= 3 ? "warning" : "critical";

        const insightSummary = errItems.length === 0
          ? i18n.t("developer.widgets.integrationRisk.summaryGood", "All integrations healthy — {{webhooks}} webhooks and {{keys}} API keys active with no recent errors.", { webhooks: whCount, keys: akCount })
          : i18n.t("developer.widgets.integrationRisk.summaryWarning", "{{errors}} recent integration error{{plural}} detected across {{webhooks}} webhooks and {{keys}} API keys.", { errors: errItems.length, plural: errItems.length > 1 ? "s" : "", webhooks: whCount, keys: akCount });

        const confidence = whCount > 20 ? "high" : whCount > 5 ? "medium" : "low";

        return {
          question: i18n.t("developer.widgets.integrationRisk.question", "Are any integrations at risk of failing?"),
          insightSummary,
          accentColor: "var(--op-accent)",
          confidence,
          dataFreshness: "Updated now",
          metric: {
            value: String(errItems.length),
            unit: " recent errors",
            trend: errItems.length > 0 ? -errItems.length * 8 : 5,
            targetLabel: `${whCount} webhooks · ${akCount} API keys`,
            status,
            statusLabel: errItems.length === 0
              ? i18n.t("developer.widgets.integrationRisk.statusGood", "All integrations healthy")
              : errItems.length <= 3
                ? i18n.t("developer.widgets.integrationRisk.statusWarning", "Minor errors")
                : i18n.t("developer.widgets.integrationRisk.statusCritical", "Integration failures"),
          },
          driversLabel: i18n.t("developer.widgets.integrationRisk.driversLabel", "Integration status"),
          drivers: [
            {
              label: "Webhook failures",
              impact: -errItems.length * 10,
              detail: `${errItems.length} recent`,
            },
            {
              label: "Active webhooks",
              impact: whCount > 0 ? 8 : -5,
              detail: `${whCount} configured`,
            },
            {
              label: "Active API keys",
              impact: akCount > 0 ? 5 : -8,
              detail: `${akCount} keys`,
            },
          ],
          itemsLabel: i18n.t("developer.widgets.integrationRisk.itemsLabel", "Recent errors"),
          itemsLimit: 3,
          items: errItems.slice(0, 5).map(e => ({
            id: String(e.id ?? ""),
            title: String(e.endpoint ?? e.path ?? "Unknown endpoint"),
            subtitle: String(e.message ?? e.error ?? "—"),
            reason: e.statusCode
              ? i18n.t("developer.widgets.integrationRisk.reasonError", "HTTP {{code}} — {{when}}", { code: e.statusCode, when: e.occurredAt ? `${Math.floor((Date.now() - new Date(String(e.occurredAt)).getTime()) / 60000)}min ago` : "recent" })
              : i18n.t("developer.widgets.integrationRisk.reasonIntegrationError", "Integration error"),
            badge: String(e.statusCode ?? e.status ?? "500"),
            badgeStatus: "critical" as const,
            href: `/developer/errors/${e.id}`,
          })),
          actions: [
            {
              label: errItems.length > 0
                ? i18n.t("developer.widgets.integrationRisk.actionFixErrors", "Fix {{count}} integration errors", { count: errItems.length })
                : i18n.t("developer.widgets.integrationRisk.actionWebhooks", "Webhooks"),
              href: "/developer/webhooks",
              variant: "primary" as const,
            },
            { label: i18n.t("developer.widgets.integrationRisk.actionApiKeys", "API keys"), href: "/developer/api-keys", variant: "secondary" as const },
          ],
        };
      } catch {
        return {
          question: i18n.t("developer.widgets.integrationRisk.question", "Are any integrations at risk of failing?"),
          insightSummary: i18n.t("developer.widgets.integrationRisk.unableToLoad", "Unable to load integration data."),
          metric: { value: "—", status: "neutral" as const, statusLabel: i18n.t("developer.widgets.integrationRisk.noData", "No data") },
        };
      }
    },
    RenderComponent: InsightRenderer,
  },
]);
