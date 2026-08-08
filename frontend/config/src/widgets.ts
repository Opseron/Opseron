/**
 * Config widgets — elite decision engine.
 * insightSummary + impact drivers + reason on items + contextual actions.
 */
import { registerModuleWidgets } from "../../shell/src/lib/widgetRegistry";
import { InsightRenderer } from "../../shell/src/components/widgets/renderers/InsightRenderer";
import api from "@shared/lib/apiClient";


const ROLES = ["admin"] as const;
const PERMS = ["config:read"] as const;
type JsonRow = Record<string, unknown>;

registerModuleWidgets("config", [

  // ── "Is the platform configured and healthy?" ─────────────────────────────
  {
    widgetId: "config-platform-health",
    module: "config", title: "Platform Health", type: "insight",
    defaultPosition: { col: 0, row: 0, w: 6, h: 8 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, i18n) => {
      try {
        const [modules, users, onboarding, storage] = await Promise.allSettled([
          api.get("/api/config/modules", { params: { tenantId, status: "active" } }),
          api.get("/api/config/users", { params: { tenantId, status: "active", limit: 1 } }),
          api.get("/api/config/onboarding/pending", { params: { tenantId } }),
          api.get("/api/config/storage", { params: { tenantId } }),
        ]);

        const mo = modules.status === "fulfilled" ? modules.value.data : {};
        const us = users.status === "fulfilled" ? users.value.data : {};
        const ob = onboarding.status === "fulfilled" ? onboarding.value.data : {};
        const st = storage.status === "fulfilled" ? storage.value.data : {};

        const moduleCount = Number((mo as JsonRow)?.count ?? (Array.isArray(mo) ? (mo as unknown[]).length : 0));
        const userCount = Number((us as JsonRow)?.total ?? (us as JsonRow)?.count ?? 0);
        const pendingSteps = Number((ob as JsonRow)?.count ?? (Array.isArray(ob) ? (ob as unknown[]).length : 0));
        const usedGb = Number((st as JsonRow)?.usedGb ?? (st as JsonRow)?.used ?? 0);
        const totalGb = Number((st as JsonRow)?.totalGb ?? (st as JsonRow)?.total ?? 100);
        const storagePct = totalGb > 0 ? Math.round((usedGb / totalGb) * 100) : 0;

        const status = pendingSteps === 0 && storagePct < 80 ? "good" : pendingSteps > 0 || storagePct > 80 ? "warning" : "critical";

        const insightSummary = pendingSteps === 0
          ? i18n.t("config.widgets.platformHealth.summaryGood", "Platform fully configured. {{modules}} modules active, {{users}} users enabled. Storage at {{storage}}%.", { modules: moduleCount, users: userCount, storage: storagePct })
          : i18n.t("config.widgets.platformHealth.summaryWarning", "{{steps}} onboarding step{{plural}} pending. Platform setup incomplete.", { steps: pendingSteps, plural: pendingSteps > 1 ? "s" : "" });

        const pendingItems: JsonRow[] = [];
        try {
          const pendRes = await api.get("/api/config/onboarding/pending", { params: { tenantId, limit: 5 } });
          const d = pendRes.data;
          const arr: JsonRow[] = Array.isArray(d) ? d as JsonRow[] : (d as JsonRow)?.steps as JsonRow[] ?? [];
          pendingItems.push(...arr.slice(0, 5));
        } catch { /* ignore */ }

        return {
          question: i18n.t("config.widgets.platformHealth.question", "Is the platform configured and healthy?"),
          insightSummary,
          accentColor: "var(--op-accent)",
          confidence: moduleCount > 0 ? "high" : "low",
          dataFreshness: "Updated now",
          metric: {
            value: String(moduleCount),
            unit: " modules active",
            trend: pendingSteps > 0 ? -10 : 5,
            targetLabel: `${userCount} users enabled`,
            previousLabel: `Storage: ${storagePct}%`,
            status,
            statusLabel: pendingSteps === 0
              ? i18n.t("config.widgets.platformHealth.statusGood", "Fully configured")
              : i18n.t("config.widgets.platformHealth.statusWarning", "Setup incomplete"),
          },
          secondary: {
            label: "Storage used",
            value: `${usedGb.toFixed(1)} GB (${storagePct}%)`,
            status: storagePct > 90 ? "critical" : storagePct > 75 ? "warning" : "good",
          },
          driversLabel: i18n.t("config.widgets.platformHealth.driversLabel", "Platform health factors"),
          drivers: [
            { label: "Pending onboarding", impact: pendingSteps > 0 ? -(pendingSteps * 10) : 8, confidence: "high", detail: `${pendingSteps} steps remaining` },
            { label: "Storage capacity", impact: storagePct > 80 ? -(storagePct - 80) : 5, confidence: "high", detail: `${storagePct}% used` },
          ],
          itemsLabel: i18n.t("config.widgets.platformHealth.itemsLabel", "Pending setup steps"),
          itemsLimit: 3,
          items: pendingItems.map(s => ({
            id: String(s.id ?? ""),
            title: String(s.title ?? s.name ?? "Onboarding step"),
            subtitle: String(s.assignedTo ?? s.owner ?? "—"),
            reason: i18n.t("config.widgets.platformHealth.reasonPending", "Setup incomplete — {{priority}} priority", { priority: String(s.priority ?? "pending") }),
            badgeStatus: String(s.priority ?? "") === "high" ? "warning" as const : "neutral" as const,
            href: `/config/onboarding/${String(s.id ?? "")}`,
            action: { label: i18n.t("config.widgets.platformHealth.actionComplete", "Complete"), href: `/config/onboarding/${String(s.id ?? "")}`, variant: "primary" as const },
          })),
          actions: [
            { label: pendingSteps > 0 ? i18n.t("config.widgets.platformHealth.actionCompleteSteps", "Complete {{count}} setup steps", { count: pendingSteps }) : i18n.t("config.widgets.platformHealth.actionSettings", "Platform settings"), href: "/config", variant: "primary" as const },
            { label: i18n.t("config.widgets.platformHealth.actionUsers", "User management"), href: "/config/users", variant: "secondary" as const },
          ],
        };
      } catch {
        return {
          question: i18n.t("config.widgets.platformHealth.question", "Is the platform configured and healthy?"),
          insightSummary: i18n.t("config.widgets.platformHealth.unableToLoad", "Unable to load config data."),
          metric: { value: "—", status: "neutral" as const, statusLabel: i18n.t("config.widgets.platformHealth.noData", "No data") },
        };
      }
    },
    RenderComponent: InsightRenderer,
  },

  // ── "Are integrations and API keys healthy?" ──────────────────────────────
  {
    widgetId: "config-integration-health",
    module: "config", title: "Integration Health", type: "insight",
    defaultPosition: { col: 6, row: 0, w: 6, h: 8 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, i18n) => {
      try {
        const [apiKeys, integrations, recentChanges] = await Promise.allSettled([
          api.get("/api/config/api-keys", { params: { tenantId, status: "active" } }),
          api.get("/api/config/integrations", { params: { tenantId, status: "active", limit: 10 } }),
          api.get("/api/config/audit-log", { params: { tenantId, limit: 5 } }),
        ]);

        const ak = apiKeys.status === "fulfilled" ? apiKeys.value.data : {};
        const intg = integrations.status === "fulfilled" ? integrations.value.data : {};
        const rc = recentChanges.status === "fulfilled" ? recentChanges.value.data : {};

        const keyCount = Number((ak as JsonRow)?.count ?? (Array.isArray(ak) ? (ak as unknown[]).length : 0));
        const intgItems: JsonRow[] = Array.isArray(intg) ? intg as JsonRow[] : (intg as JsonRow)?.integrations as JsonRow[] ?? [];
        const changeItems: JsonRow[] = Array.isArray(rc) ? rc as JsonRow[] : (rc as JsonRow)?.entries as JsonRow[] ?? [];

        const failedIntg = intgItems.filter(i => String(i.status ?? "") === "error" || String(i.status ?? "") === "failed");
        const status = failedIntg.length === 0 ? "good" : failedIntg.length <= 2 ? "warning" : "critical";

        const insightSummary = failedIntg.length === 0
          ? i18n.t("config.widgets.integrationHealth.summaryGood", "All {{total}} integrations healthy. {{keys}} active API keys.", { total: intgItems.length, keys: keyCount })
          : i18n.t("config.widgets.integrationHealth.summaryWarning", "{{failed}} integration{{plural}} failing. {{healthy}} healthy.", { failed: failedIntg.length, plural: failedIntg.length > 1 ? "s" : "", healthy: intgItems.length - failedIntg.length });

        return {
          question: i18n.t("config.widgets.integrationHealth.question", "Are integrations and API keys healthy?"),
          insightSummary,
          accentColor: "var(--op-success)",
          confidence: intgItems.length > 0 ? "high" : "low",
          dataFreshness: "Updated now",
          metric: {
            value: String(intgItems.length),
            unit: " integrations",
            trend: failedIntg.length > 0 ? -(failedIntg.length * 20) : 5,
            targetLabel: `${failedIntg.length} failing`,
            previousLabel: `${keyCount} API keys`,
            status,
            statusLabel: failedIntg.length === 0
              ? i18n.t("config.widgets.integrationHealth.statusGood", "All healthy")
              : i18n.t("config.widgets.integrationHealth.statusWarning", "Integration errors"),
          },
          secondary: {
            label: "Active API keys",
            value: String(keyCount),
            status: keyCount > 0 ? "good" : "warning",
          },
          driversLabel: i18n.t("config.widgets.integrationHealth.driversLabel", "Integration health"),
          drivers: [
            { label: "Failed integrations", impact: failedIntg.length > 0 ? -(failedIntg.length * 15) : 8, confidence: "high", detail: `${failedIntg.length} errors` },
            { label: "API key coverage", impact: keyCount > 5 ? 5 : keyCount > 0 ? 2 : -3, confidence: "medium", detail: `${keyCount} active keys` },
          ],
          itemsLabel: i18n.t("config.widgets.integrationHealth.itemsLabel", "Recent config changes"),
          itemsLimit: 3,
          items: changeItems.map(e => ({
            id: String(e.id ?? ""),
            title: String(e.action ?? e.description ?? "Config change"),
            subtitle: String(e.changedBy ?? e.user ?? "—"),
            reason: e.createdAt
              ? i18n.t("config.widgets.integrationHealth.reasonChanged", "Changed {{mins}}min ago", { mins: Math.floor((Date.now() - new Date(String(e.createdAt)).getTime()) / 60000) })
              : i18n.t("config.widgets.integrationHealth.reasonRecentChange", "Recent change"),
            badgeStatus: "neutral" as const,
            href: `/config/audit/${String(e.id ?? "")}`,
          })),
          actions: [
            { label: failedIntg.length > 0 ? i18n.t("config.widgets.integrationHealth.actionFixFailing", "Fix {{count}} failing integrations", { count: failedIntg.length }) : i18n.t("config.widgets.integrationHealth.actionManage", "Manage integrations"), href: "/developer/integrations", variant: "primary" as const },
            { label: i18n.t("config.widgets.integrationHealth.actionApiKeys", "API keys"), href: "/developer/api-keys", variant: "secondary" as const },
          ],
        };
      } catch {
        return {
          question: i18n.t("config.widgets.integrationHealth.question", "Are integrations and API keys healthy?"),
          insightSummary: i18n.t("config.widgets.integrationHealth.unableToLoad", "Unable to load integration data."),
          metric: { value: "—", status: "neutral" as const, statusLabel: i18n.t("config.widgets.integrationHealth.noData", "No data") },
        };
      }
    },
    RenderComponent: InsightRenderer,
  },
]);
