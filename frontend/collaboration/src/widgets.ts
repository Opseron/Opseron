/**
 * Collaboration widgets — elite decision engine.
 * insightSummary + impact drivers + reason on items + contextual actions.
 */
import { registerModuleWidgets } from "../../shell/src/lib/widgetRegistry";
import { InsightRenderer } from "../../shell/src/components/widgets/renderers/InsightRenderer";
import api from "@shared/lib/apiClient";


const ROLES = ["admin", "collaboration_manager"] as const;
const PERMS = ["collaboration:read"] as const;
type JsonRow = Record<string, unknown>;

registerModuleWidgets("collaboration", [

  // ── "Is the team actively collaborating?" ─────────────────────────────────
  {
    widgetId: "collaboration-engagement-health",
    module: "collaboration", title: "Team Engagement", type: "insight",
    defaultPosition: { col: 0, row: 0, w: 6, h: 8 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, i18n) => {
      try {
        const [rooms, messages, activeUsers, unread] = await Promise.allSettled([
          api.get("/api/collaboration/rooms", { params: { tenantId, status: "active", limit: 1 } }),
          api.get("/api/collaboration/stats/messages-today", { params: { tenantId } }),
          api.get("/api/collaboration/stats/active-users", { params: { tenantId } }),
          api.get("/api/collaboration/stats/unread-mentions", { params: { tenantId } }),
        ]);

        const r = rooms.status === "fulfilled" ? rooms.value.data : {};
        const m = messages.status === "fulfilled" ? messages.value.data : {};
        const au = activeUsers.status === "fulfilled" ? activeUsers.value.data : {};
        const un = unread.status === "fulfilled" ? unread.value.data : {};

        const roomCount = Number((r as JsonRow)?.total ?? (r as JsonRow)?.count ?? 0);
        const msgCount = Number((m as JsonRow)?.count ?? 0);
        const activeCount = Number((au as JsonRow)?.count ?? 0);
        const unreadCount = Number((un as JsonRow)?.count ?? 0);

        const status = activeCount > 10 ? "good" : activeCount > 5 ? "warning" : "critical";

        const insightSummary = activeCount > 10
          ? i18n.t("collaboration.widgets.engagementHealth.summaryGood", "{{active}} users active today across {{rooms}} rooms. {{messages}} messages sent.", { active: activeCount, rooms: roomCount, messages: msgCount })
          : activeCount > 0
            ? i18n.t("collaboration.widgets.engagementHealth.summaryLow", "Only {{active}} users active today. {{unread}} unread mentions need attention.", { active: activeCount, unread: unreadCount })
            : i18n.t("collaboration.widgets.engagementHealth.summaryEmpty", "No active users today. Team engagement is low.");

        const unreadItems: JsonRow[] = [];
        try {
          const threadRes = await api.get("/api/collaboration/threads/unread", { params: { tenantId, limit: 5 } });
          const d = threadRes.data;
          const arr: JsonRow[] = Array.isArray(d) ? d as JsonRow[] : (d as JsonRow)?.threads as JsonRow[] ?? [];
          unreadItems.push(...arr.slice(0, 5));
        } catch { /* ignore */ }

        return {
          question: i18n.t("collaboration.widgets.engagementHealth.question", "Is the team actively collaborating?"),
          insightSummary,
          accentColor: "var(--op-accent)",
          confidence: activeCount > 0 ? "high" : "low",
          dataFreshness: "Updated now",
          metric: {
            value: String(activeCount),
            unit: " active users",
            trend: activeCount > 10 ? 8 : -5,
            targetLabel: `${roomCount} active rooms`,
            previousLabel: `${msgCount} messages today`,
            status,
            statusLabel: activeCount > 10
              ? i18n.t("collaboration.widgets.engagementHealth.statusGood", "High engagement")
              : activeCount > 5
                ? i18n.t("collaboration.widgets.engagementHealth.statusWarning", "Moderate")
                : i18n.t("collaboration.widgets.engagementHealth.statusCritical", "Low engagement"),
          },
          secondary: {
            label: "Unread mentions",
            value: String(unreadCount),
            status: unreadCount > 50 ? "warning" : "neutral",
          },
          driversLabel: i18n.t("collaboration.widgets.engagementHealth.driversLabel", "Engagement drivers"),
          drivers: [
            { label: "Active users today", impact: activeCount > 10 ? 8 : activeCount > 5 ? 3 : -5, confidence: "high", detail: `${activeCount} users` },
            { label: "Message volume", impact: msgCount > 100 ? 5 : msgCount > 50 ? 2 : -3, confidence: "medium", detail: `${msgCount} messages` },
          ],
          itemsLabel: i18n.t("collaboration.widgets.engagementHealth.itemsLabel", "Unread threads needing response"),
          itemsLimit: 3,
          items: unreadItems.map(t => ({
            id: String(t.id ?? ""),
            title: String(t.subject ?? t.title ?? "Thread"),
            subtitle: String(t.roomName ?? t.room ?? "—"),
            reason: i18n.t("collaboration.widgets.engagementHealth.reasonUnread", "{{count}} unread — needs response", { count: Number(t.unreadCount ?? 0) }),
            badgeStatus: Number(t.unreadCount ?? 0) > 5 ? "warning" as const : "neutral" as const,
            href: `/collaboration/threads/${String(t.id ?? "")}`,
            action: { label: i18n.t("collaboration.widgets.engagementHealth.actionReply", "Reply"), href: `/collaboration/threads/${String(t.id ?? "")}`, variant: "primary" as const },
          })),
          actions: [
            { label: unreadCount > 0 ? i18n.t("collaboration.widgets.engagementHealth.actionClearUnread", "Clear {{count}} unread mentions", { count: unreadCount }) : i18n.t("collaboration.widgets.engagementHealth.actionOpenRooms", "Open rooms"), href: "/collaboration", variant: "primary" as const },
            { label: i18n.t("collaboration.widgets.engagementHealth.actionViewRooms", "View all rooms"), href: "/collaboration/rooms", variant: "secondary" as const },
          ],
        };
      } catch {
        return {
          question: i18n.t("collaboration.widgets.engagementHealth.question", "Is the team actively collaborating?"),
          insightSummary: i18n.t("collaboration.widgets.engagementHealth.unableToLoad", "Unable to load collaboration data."),
          metric: { value: "—", status: "neutral" as const, statusLabel: i18n.t("collaboration.widgets.engagementHealth.noData", "No data") },
        };
      }
    },
    RenderComponent: InsightRenderer,
  },

  // ── "Are files being shared and used?" ────────────────────────────────────
  {
    widgetId: "collaboration-file-activity",
    module: "collaboration", title: "File Activity", type: "insight",
    defaultPosition: { col: 6, row: 0, w: 6, h: 8 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, i18n) => {
      try {
        const [filesShared, recentFiles, trend] = await Promise.allSettled([
          api.get("/api/collaboration/stats/files-shared", { params: { tenantId } }),
          api.get("/api/collaboration/files/recent", { params: { tenantId, limit: 5 } }),
          api.get("/api/collaboration/stats/message-trend", { params: { tenantId } }),
        ]);

        const fs = filesShared.status === "fulfilled" ? filesShared.value.data : {};
        const rf = recentFiles.status === "fulfilled" ? recentFiles.value.data : {};
        const tr = trend.status === "fulfilled" ? trend.value.data : {};

        const fileCount = Number((fs as JsonRow)?.count ?? 0);
        const recentItems: JsonRow[] = Array.isArray(rf) ? rf as JsonRow[] : (rf as JsonRow)?.files as JsonRow[] ?? [];
        const trendPts: Array<{ day?: string; label?: string; count?: number; value?: number }> =
          Array.isArray(tr) ? tr as Array<{ day?: string; label?: string; count?: number; value?: number }> : (tr as JsonRow)?.points as Array<{ day?: string; label?: string; count?: number; value?: number }> ?? [];

        const status = fileCount > 20 ? "good" : fileCount > 5 ? "neutral" : "warning";

        const insightSummary = fileCount > 20
          ? i18n.t("collaboration.widgets.fileActivity.summaryGood", "{{count}} files shared this period. Team is actively exchanging documents.", { count: fileCount })
          : fileCount > 0
            ? i18n.t("collaboration.widgets.fileActivity.summaryModerate", "{{count}} files shared — moderate activity. Consider encouraging more document sharing.", { count: fileCount })
            : i18n.t("collaboration.widgets.fileActivity.summaryEmpty", "No files shared recently. Team may be using external tools.");

        return {
          question: i18n.t("collaboration.widgets.fileActivity.question", "Are files being shared and used?"),
          insightSummary,
          accentColor: "var(--op-badge-purple)",
          confidence: fileCount > 0 ? "medium" : "low",
          dataFreshness: "Updated now",
          metric: {
            value: String(fileCount),
            unit: " files shared",
            trend: fileCount > 20 ? 5 : -3,
            targetLabel: `${recentItems.length} recent uploads`,
            status,
            statusLabel: fileCount > 20
              ? i18n.t("collaboration.widgets.fileActivity.statusGood", "Active sharing")
              : fileCount > 5
                ? i18n.t("collaboration.widgets.fileActivity.statusNeutral", "Moderate")
                : i18n.t("collaboration.widgets.fileActivity.statusWarning", "Low activity"),
          },
          driversLabel: i18n.t("collaboration.widgets.fileActivity.driversLabel", "File activity drivers"),
          drivers: [
            { label: "Files shared", impact: fileCount > 20 ? 8 : fileCount > 5 ? 3 : -5, confidence: "high", detail: `${fileCount} total` },
            { label: "Collaboration trend", impact: trendPts.length > 0 ? 3 : -2, confidence: "low", detail: `${trendPts.length} data points` },
          ],
          trend: trendPts.slice(-7).map(d => ({ label: d.day || d.label || "—", value: Number(d.count ?? d.value ?? 0) })),
          itemsLabel: i18n.t("collaboration.widgets.fileActivity.itemsLabel", "Recently shared files"),
          itemsLimit: 3,
          items: recentItems.map(f => ({
            id: String(f.id ?? ""),
            title: String(f.name ?? f.filename ?? "File"),
            subtitle: String(f.sharedBy ?? f.uploadedBy ?? "—"),
            reason: i18n.t("collaboration.widgets.fileActivity.reasonShared", "Shared {{when}}", { when: f.sharedAt ? `${Math.floor((Date.now() - new Date(String(f.sharedAt)).getTime()) / 3600000)}h ago` : "recently" }),
            badgeStatus: "neutral" as const,
            href: `/collaboration/files/${String(f.id ?? "")}`,
          })),
          actions: [
            { label: i18n.t("collaboration.widgets.fileActivity.actionViewFiles", "View all files"), href: "/collaboration/files", variant: "primary" as const },
            { label: i18n.t("collaboration.widgets.fileActivity.actionOpenRooms", "Open rooms"), href: "/collaboration/rooms", variant: "secondary" as const },
          ],
        };
      } catch {
        return {
          question: i18n.t("collaboration.widgets.fileActivity.question", "Are files being shared and used?"),
          insightSummary: i18n.t("collaboration.widgets.fileActivity.unableToLoad", "Unable to load file activity data."),
          metric: { value: "—", status: "neutral" as const, statusLabel: i18n.t("collaboration.widgets.fileActivity.noData", "No data") },
        };
      }
    },
    RenderComponent: InsightRenderer,
  },
]);
