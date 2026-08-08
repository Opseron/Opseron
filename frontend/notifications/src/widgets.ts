/**
 * Notifications widgets — elite decision engine.
 * insightSummary + impact drivers + reason on items + contextual actions.
 */
import { registerModuleWidgets } from "../../shell/src/lib/widgetRegistry";
import { InsightRenderer } from "../../shell/src/components/widgets/renderers/InsightRenderer";
import api from "@shared/lib/apiClient";


const ROLES = ["admin", "notifications_manager"] as const;
const PERMS = ["notifications:read"] as const;
type JsonRow = Record<string, unknown>;

registerModuleWidgets("notifications", [

  // ── "Are our notifications reaching users?" ───────────────────────────────
  {
    widgetId: "notifications-delivery-health",
    module: "notifications", title: "Delivery Health", type: "insight",
    defaultPosition: { col: 0, row: 0, w: 6, h: 8 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, i18n) => {
      try {
        const [deliveryRate, failed, sentToday, trend] = await Promise.allSettled([
          api.get("/api/notifications/stats/delivery-rate", { params: { tenantId } }),
          api.get("/api/notifications/stats/failed", { params: { tenantId } }),
          api.get("/api/notifications/stats/sent-today", { params: { tenantId } }),
          api.get("/api/notifications/stats/delivery-trend", { params: { tenantId } }),
        ]);

        const dr = deliveryRate.status === "fulfilled" ? deliveryRate.value.data : {};
        const fa = failed.status === "fulfilled" ? failed.value.data : {};
        const st = sentToday.status === "fulfilled" ? sentToday.value.data : {};
        const tr = trend.status === "fulfilled" ? trend.value.data : {};

        const rate = Number((dr as JsonRow)?.rate ?? 0);
        const failCount = Number((fa as JsonRow)?.count ?? 0);
        const sentCount = Number((st as JsonRow)?.count ?? 0);
        const trendPts: Array<{ day?: string; label?: string; rate?: number; value?: number }> =
          Array.isArray(tr) ? tr as Array<{ day?: string; label?: string; rate?: number; value?: number }> : (tr as JsonRow)?.points as Array<{ day?: string; label?: string; rate?: number; value?: number }> ?? [];

        const TARGET = 95;
        const status = rate >= TARGET ? "good" : rate >= 85 ? "warning" : "critical";

        const insightSummary = rate >= TARGET
          ? i18n.t("notifications.widgets.deliveryHealth.summaryGood", "Delivery rate at {{rate}}% — above {{target}}% target. {{sent}} notifications sent today.", { rate: rate.toFixed(1), target: TARGET, sent: sentCount })
          : i18n.t("notifications.widgets.deliveryHealth.summaryWarning", "Delivery rate at {{rate}}%, {{gap}}% below target. {{failed}} failed deliveries.", { rate: rate.toFixed(1), gap: (TARGET - rate).toFixed(1), failed: failCount });

        const failItems: JsonRow[] = [];
        try {
          const failRes = await api.get("/api/notifications/failed", { params: { tenantId, limit: 5 } });
          const d = failRes.data;
          const arr: JsonRow[] = Array.isArray(d) ? d as JsonRow[] : (d as JsonRow)?.notifications as JsonRow[] ?? [];
          failItems.push(...arr.slice(0, 5));
        } catch { /* ignore */ }

        return {
          question: i18n.t("notifications.widgets.deliveryHealth.question", "Are our notifications reaching users?"),
          insightSummary,
          accentColor: "var(--op-accent)",
          confidence: sentCount > 0 ? "high" : "low",
          dataFreshness: "Updated now",
          metric: {
            value: `${rate.toFixed(1)}%`,
            unit: " delivery rate",
            trend: parseFloat((rate - TARGET).toFixed(1)),
            targetLabel: `Target: ${TARGET}%`,
            previousLabel: `${sentCount} sent today`,
            status,
            statusLabel: rate >= TARGET
              ? i18n.t("notifications.widgets.deliveryHealth.statusGood", "Healthy")
              : rate >= 85
                ? i18n.t("notifications.widgets.deliveryHealth.statusWarning", "Degraded")
                : i18n.t("notifications.widgets.deliveryHealth.statusCritical", "Critical"),
          },
          secondary: {
            label: "Failed deliveries",
            value: String(failCount),
            status: failCount > 100 ? "critical" : failCount > 10 ? "warning" : "good",
          },
          driversLabel: i18n.t("notifications.widgets.deliveryHealth.driversLabel", "Delivery impact"),
          drivers: [
            { label: "Failed deliveries", impact: failCount > 0 ? -(failCount / Math.max(sentCount, 1) * 100) : 5, confidence: "high", detail: `${failCount} failures` },
            { label: "Delivery rate trend", impact: rate >= TARGET ? 5 : -8, confidence: "medium", detail: `${rate.toFixed(1)}% current` },
          ],
          trend: trendPts.slice(-7).map(d => ({ label: d.day || d.label || "—", value: Number(d.rate ?? d.value ?? 0) })),
          itemsLabel: i18n.t("notifications.widgets.deliveryHealth.itemsLabel", "Failed deliveries — needs retry"),
          itemsLimit: 3,
          items: failItems.map(n => ({
            id: String(n.id ?? ""),
            title: String(n.subject ?? n.title ?? "Notification"),
            subtitle: String(n.channel ?? n.type ?? "—"),
            reason: String(n.failureReason ?? n.error ?? i18n.t("notifications.widgets.deliveryHealth.reasonFailed", "Delivery failed")),
            badgeStatus: "critical" as const,
            href: `/notifications/${String(n.id ?? "")}`,
            action: { label: i18n.t("notifications.widgets.deliveryHealth.actionRetry", "Retry"), href: `/notifications/${String(n.id ?? "")}`, variant: "danger" as const },
          })),
          actions: [
            { label: failCount > 0 ? i18n.t("notifications.widgets.deliveryHealth.actionRetryFailed", "Retry {{count}} failed deliveries", { count: failCount }) : i18n.t("notifications.widgets.deliveryHealth.actionViewNotifications", "View notifications"), href: "/notifications", variant: failCount > 0 ? "danger" as const : "secondary" as const },
            { label: i18n.t("notifications.widgets.deliveryHealth.actionChannelSettings", "Channel settings"), href: "/notifications/subscriptions", variant: "primary" as const },
          ],
        };
      } catch {
        return {
          question: i18n.t("notifications.widgets.deliveryHealth.question", "Are our notifications reaching users?"),
          insightSummary: i18n.t("notifications.widgets.deliveryHealth.unableToLoad", "Unable to load delivery data."),
          metric: { value: "—", status: "neutral" as const, statusLabel: i18n.t("notifications.widgets.deliveryHealth.noData", "No data") },
        };
      }
    },
    RenderComponent: InsightRenderer,
  },

  // ── "Are users engaging with our notifications?" ──────────────────────────
  {
    widgetId: "notifications-engagement-health",
    module: "notifications", title: "Notification Engagement", type: "insight",
    defaultPosition: { col: 6, row: 0, w: 6, h: 8 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, i18n) => {
      try {
        const [openRate, byChannel, subscriptions] = await Promise.allSettled([
          api.get("/api/notifications/stats/open-rate", { params: { tenantId } }),
          api.get("/api/notifications/stats/by-channel", { params: { tenantId } }),
          api.get("/api/notifications/subscriptions", { params: { tenantId, status: "active", limit: 1 } }),
        ]);

        const or = openRate.status === "fulfilled" ? openRate.value.data : {};
        const bc = byChannel.status === "fulfilled" ? byChannel.value.data : {};
        const sub = subscriptions.status === "fulfilled" ? subscriptions.value.data : {};

        const openRateVal = Number((or as JsonRow)?.rate ?? 0);
        const channels: Array<{ channel: string; count: number }> = (bc as JsonRow)?.channels as Array<{ channel: string; count: number }> ?? [];
        const subCount = Number((sub as JsonRow)?.total ?? (sub as JsonRow)?.count ?? 0);

        const topChannel = channels.sort((a, b) => b.count - a.count)[0];
        const TARGET_OPEN = 25;
        const status = openRateVal >= TARGET_OPEN ? "good" : openRateVal >= 15 ? "warning" : "critical";

        const insightSummary = openRateVal >= TARGET_OPEN
          ? i18n.t("notifications.widgets.engagementHealth.summaryGood", "Open rate at {{rate}}% — above {{target}}% target. {{subs}} active subscriptions.", { rate: openRateVal.toFixed(1), target: TARGET_OPEN, subs: subCount })
          : i18n.t("notifications.widgets.engagementHealth.summaryWarning", "Open rate at {{rate}}%, below {{target}}% target. Review notification relevance.", { rate: openRateVal.toFixed(1), target: TARGET_OPEN });

        return {
          question: i18n.t("notifications.widgets.engagementHealth.question", "Are users engaging with our notifications?"),
          insightSummary,
          accentColor: "var(--op-success)",
          confidence: openRateVal > 0 ? "high" : "low",
          dataFreshness: "Updated now",
          metric: {
            value: `${openRateVal.toFixed(1)}%`,
            unit: " open rate",
            trend: parseFloat((openRateVal - TARGET_OPEN).toFixed(1)),
            targetLabel: `Target: ${TARGET_OPEN}%`,
            previousLabel: `${subCount} subscriptions`,
            status,
            statusLabel: openRateVal >= TARGET_OPEN
              ? i18n.t("notifications.widgets.engagementHealth.statusGood", "Good engagement")
              : i18n.t("notifications.widgets.engagementHealth.statusWarning", "Low engagement"),
          },
          secondary: {
            label: "Top channel",
            value: topChannel ? `${topChannel.channel} (${topChannel.count})` : "—",
            status: "neutral",
          },
          driversLabel: i18n.t("notifications.widgets.engagementHealth.driversLabel", "Engagement drivers"),
          drivers: [
            { label: "Open rate", impact: parseFloat((openRateVal - TARGET_OPEN).toFixed(1)), confidence: "high", detail: `${openRateVal.toFixed(1)}% opens` },
            { label: "Channel diversity", impact: channels.length > 3 ? 5 : channels.length > 1 ? 2 : -3, confidence: "medium", detail: `${channels.length} channels active` },
          ],
          itemsLabel: i18n.t("notifications.widgets.engagementHealth.itemsLabel", "Channel performance"),
          itemsLimit: 4,
          items: channels.slice(0, 5).map((c, i) => ({
            id: c.channel,
            title: c.channel,
            subtitle: `${c.count} notifications`,
            reason: i === 0
              ? i18n.t("notifications.widgets.engagementHealth.reasonTopChannel", "Top performing channel")
              : i18n.t("notifications.widgets.engagementHealth.reasonChannelVolume", "{{pct}}% of volume", { pct: Math.round((c.count / Math.max(channels.reduce((s, ch) => s + ch.count, 0), 1)) * 100) }),
            badgeStatus: i === 0 ? "good" as const : "neutral" as const,
            href: `/notifications?channel=${c.channel}`,
          })),
          actions: [
            { label: i18n.t("notifications.widgets.engagementHealth.actionSettings", "Notification settings"), href: "/notifications/subscriptions", variant: "primary" as const },
            { label: i18n.t("notifications.widgets.engagementHealth.actionViewAll", "View all notifications"), href: "/notifications", variant: "secondary" as const },
          ],
        };
      } catch {
        return {
          question: i18n.t("notifications.widgets.engagementHealth.question", "Are users engaging with our notifications?"),
          insightSummary: i18n.t("notifications.widgets.engagementHealth.unableToLoad", "Unable to load engagement data."),
          metric: { value: "—", status: "neutral" as const, statusLabel: i18n.t("notifications.widgets.engagementHealth.noData", "No data") },
        };
      }
    },
    RenderComponent: InsightRenderer,
  },
]);
