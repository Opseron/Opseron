import React from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { formatDistanceToNow } from "date-fns";
import api from "@shared/lib/apiClient";
import { resolveNotificationRoute } from "@shared/lib/resolveNotificationRoute";

type NotificationItem = {
  id: string;
  title: string;
  message?: string;
  type?: string;
  isRead?: boolean;
  createdAt?: string;
  resourceType?: string;
  resourceId?: string;
  routingUrl?: string;
  tags?: string[];
};

// SVG icon by notification type
function NotifIcon({ type, isRead }: { type: string; isRead: boolean }) {
  const t = String(type).toLowerCase();
  const isAlert = t.includes("breach") || t.includes("error") || t.includes("warning");
  const isMention = t.includes("mention");
  const isSystem = t.includes("system") || t.includes("announcement");
  const isTicket = t.includes("ticket");

  const color = isAlert ? "var(--op-danger)" : isMention ? "var(--op-chart-3)" : isSystem ? "var(--op-muted)" : "var(--op-accent)";
  const bg = isRead
    ? "var(--op-bg)"
    : isAlert ? "var(--op-danger-bg)" : isMention ? "var(--op-accent-lt)" : "var(--op-accent-lt)";

  const path = isTicket || isAlert
    ? <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-2h2v2zm0-4h-2V7h2v6z" fill={color}/>
    : isMention
    ? <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10h5v-2h-5c-4.34 0-8-3.66-8-8s3.66-8 8-8 8 3.66 8 8v1.43c0 .79-.71 1.57-1.5 1.57s-1.5-.78-1.5-1.57V12c0-2.76-2.24-5-5-5s-5 2.24-5 5 2.24 5 5 5c1.38 0 2.64-.56 3.54-1.47.65.89 1.77 1.47 2.96 1.47 1.97 0 3.5-1.6 3.5-3.57V12c0-5.52-4.48-10-10-10zm0 13c-1.66 0-3-1.34-3-3s1.34-3 3-3 3 1.34 3 3-1.34 3-3 3z" fill={color}/>
    : isSystem
    ? <path d="M18 16v2H6v-2l2-2V9c0-3.07 1.64-5.64 4.5-6.32V2c0-.83.67-1.5 1.5-1.5s1.5.67 1.5 1.5v.68C18.37 3.36 20 5.94 20 9v5l2 2zm-6 4c1.1 0 2-.9 2-2h-4c0 1.1.9 2 2 2z" fill={color}/>
    : <path d="M20 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2zm0 4l-8 5-8-5V6l8 5 8-5v2z" fill={color}/>;

  return (
    <div className="op-badge-wrap" style={{ background: bg }}>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">{path}</svg>
    </div>
  );
}

function useDebounced<T>(value: T, delay = 300): T {
  const [state, setState] = React.useState(value);
  React.useEffect(() => {
    const id = window.setTimeout(() => setState(value), delay);
    return () => window.clearTimeout(id);
  }, [delay, value]);
  return state;
}

function groupNotifications(items: NotificationItem[]): Array<NotificationItem & { groupCount?: number }> {
  const grouped = new Map<string, NotificationItem[]>();
  for (const n of items) {
    const key = `${n.type ?? ""}:${n.resourceId ?? ""}`;
    const list = grouped.get(key) ?? [];
    list.push(n);
    grouped.set(key, list);
  }
  const result: Array<NotificationItem & { groupCount?: number }> = [];
  for (const [, list] of grouped) {
    const sorted = [...list].sort((a, b) => new Date(b.createdAt ?? 0).getTime() - new Date(a.createdAt ?? 0).getTime());
    const latest = sorted[0]!;
    const withinDay = sorted.filter((n) => {
      const created = new Date(n.createdAt ?? 0).getTime();
      const latestAt = new Date(latest.createdAt ?? 0).getTime();
      return latestAt - created <= 24 * 60 * 60 * 1000;
    });
    if (withinDay.length >= 2) {
      result.push({ ...latest, groupCount: withinDay.length });
    } else {
      result.push(latest);
    }
  }
  return result.sort((a, b) => new Date(b.createdAt ?? 0).getTime() - new Date(a.createdAt ?? 0).getTime());
}

export default function NotificationCenter() {
  const { t } = useTranslation("notifications");
  const navigate = useNavigate();
  const [search, setSearch] = React.useState("");
  const [type, setType] = React.useState("");
  const [isRead, setIsRead] = React.useState<"" | "true" | "false">("");
  const [from, setFrom] = React.useState("");
  const [to, setTo] = React.useState("");
  const [rows, setRows] = React.useState<NotificationItem[]>([]);
  const [page, setPage] = React.useState(1);
  const [hasMore, setHasMore] = React.useState(true);
  const [loading, setLoading] = React.useState(false);
  const debouncedSearch = useDebounced(search, 300);
  const listRef = React.useRef<HTMLDivElement | null>(null);

  const load = React.useCallback(async (nextPage: number, reset = false) => {
    setLoading(true);
    try {
      const params: Record<string, string> = { page: String(nextPage), pageSize: "20" };
      if (debouncedSearch) params.search = debouncedSearch;
      if (type) params.type = type;
      if (isRead) params.isRead = isRead;
      if (from) params.from = from;
      if (to) params.to = to;
      const { data } = await api.get("/api/notifications", { params });
      const incoming: NotificationItem[] = Array.isArray(data?.notifications) ? data.notifications : [];
      setRows((prev) => (reset ? incoming : [...prev, ...incoming]));
      const total = Number(data?.total ?? 0);
      const loaded = (reset ? 0 : rows.length) + incoming.length;
      setHasMore(loaded < total && incoming.length > 0);
      setPage(nextPage);
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, from, isRead, rows.length, to, type]);

  React.useEffect(() => {
    void load(1, true);
  }, [load]);

  React.useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    const onScroll = () => {
      if (!hasMore || loading) return;
      if (el.scrollHeight - el.scrollTop - el.clientHeight < 200) {
        void load(page + 1);
      }
    };
    el.addEventListener("scroll", onScroll);
    return () => el.removeEventListener("scroll", onScroll);
  }, [hasMore, load, loading, page]);

  const groupedRows = React.useMemo(() => groupNotifications(rows), [rows]);
  const unreadCount = rows.filter((n) => !n.isRead).length;
  const typeOptions = React.useMemo(() => Array.from(new Set(rows.map((n) => String(n.type ?? "")).filter(Boolean))), [rows]);

  const handleClick = async (notif: NotificationItem) => {
    if (!notif.isRead) {
      try { await api.put(`/api/notifications/${notif.id}/read`); } catch { /* noop */ }
    }
    const url = resolveNotificationRoute(notif);
    if (url) {
      navigate(url);
    } else {
      window.dispatchEvent(new CustomEvent("opseron:toast", { detail: { type: "info", message: t("noRouteAvailable", "No route available for this notification") } }));
    }
  };

  return (
    <div className="op-page-container">
      {/* Page header */}
      <div className="op-page-header">
        <div className="op-page-header__left">
          <div className="op-page-header__icon" style={{ background: "var(--op-accent-lt)" }}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M18 16v2H6v-2l2-2V9c0-3.07 1.64-5.64 4.5-6.32V2c0-.83.67-1.5 1.5-1.5s1.5.67 1.5 1.5v.68C18.37 3.36 20 5.94 20 9v5l2 2zm-6 4c1.1 0 2-.9 2-2h-4c0 1.1.9 2 2 2z" fill="var(--op-accent)"/>
            </svg>
          </div>
          <div>
            <h1 className="op-page-header__title">{t("title", "Notifications")}</h1>
            <p className="op-page-header__sub">
              {unreadCount > 0 ? t("unreadCount", "{{count}} unread notification(s)", { count: unreadCount }) : t("allCaughtUp", "All caught up")}
            </p>
          </div>
        </div>
        <div className="op-page-header__actions">
          {unreadCount > 0 && (
            <button
              className="op-btn op-btn--secondary op-btn--sm"
              onClick={async () => {
                await api.patch("/api/notifications/read-all");
                setRows((prev) => prev.map((n) => ({ ...n, isRead: true })));
              }}
              disabled={loading}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z" fill="currentColor"/>
              </svg>
              {t("markAllRead", "Mark all as read")}
            </button>
          )}
        </div>
      </div>

      <div className="op-filter-bar">
        <input
          className="op-input"
          placeholder={t("searchPlaceholder", "Search notifications…")}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select className="op-select" value={type} onChange={(e) => setType(e.target.value)} aria-label={t("filterByType", "Filter by type")}>
          <option value="">{t("filterAll", "All")}</option>
          {typeOptions.map((opt) => <option key={opt} value={opt}>{t(`type.${opt}`, opt)}</option>)}
        </select>
        <select className="op-select" value={isRead} onChange={(e) => setIsRead(e.target.value as "" | "true" | "false")}>
          <option value="">{t("filterAll", "All")}</option>
          <option value="false">{t("filterUnread", "Unread")}</option>
          <option value="true">{t("filterRead", "Read")}</option>
        </select>
        <input className="op-input" type="date" aria-label={t("dateFrom", "Date from")} value={from} onChange={(e) => setFrom(e.target.value)} />
        <input className="op-input" type="date" aria-label={t("dateTo", "Date to")} value={to} onChange={(e) => setTo(e.target.value)} />
      </div>

      {loading && rows.length === 0 ? (
        <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
          {[1, 2, 3, 4].map(i => (
            <div key={i} className="op-skeleton-card">
              <div className="op-skeleton-bar" style={{ width: 40, height: 40, borderRadius: 10, flexShrink: 0 }} />
              <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 8 }}>
                <div className="op-skeleton-bar" style={{ height: 13, width: "60%" }} />
                <div className="op-skeleton-bar" style={{ height: 11, width: "40%" }} />
              </div>
            </div>
          ))}
        </div>
      ) : groupedRows.length === 0 ? (
        <div className="op-empty-state">
          <div className="op-empty-state__icon">
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M18 16v2H6v-2l2-2V9c0-3.07 1.64-5.64 4.5-6.32V2c0-.83.67-1.5 1.5-1.5s1.5.67 1.5 1.5v.68C18.37 3.36 20 5.94 20 9v5l2 2zm-6 4c1.1 0 2-.9 2-2h-4c0 1.1.9 2 2 2z" fill="var(--op-accent)"/>
            </svg>
          </div>
          <p className="op-empty-state__title">{t("allCaughtUp", "All caught up")}</p>
          <p className="op-empty-state__description">
            {t("empty", "No new notifications.")}
          </p>
        </div>
      ) : (
        <div ref={listRef} className="op-notification-list">
          {groupedRows.map((notif) => (
            <div
              key={String(notif.id)}
              onClick={() => handleClick(notif)}
              className={`op-notification-card ${!notif.isRead ? "op-notification-card--unread" : "op-notification-card--read"}`}
            >
              <NotifIcon type={String(notif.type ?? "")} isRead={!!notif.isRead} />

              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ alignItems: "flex-start" }}>
                  <p style={{
                    margin: 0,
                    fontWeight: (notif.isRead as boolean) ? 400 : 600,
                    fontSize: "0.875rem",
                    color: "var(--op-text)",
                    lineHeight: 1.4,
                  }}>
                    {notif.groupCount && notif.groupCount > 1
                      ? t("grouped", "{{count}} notifications about {{type}} - {{resourceName}}", {
                        count: notif.groupCount,
                        type: t(`type.${String(notif.type ?? "")}`, String(notif.type ?? "")),
                        resourceName: String(notif.title ?? ""),
                      })
                      : String(notif.title ?? notif.message ?? "")}
                  </p>
                  {!notif.isRead && (
                    <button
                      onClick={async (e) => {
                        e.stopPropagation();
                        await api.put(`/api/notifications/${notif.id}/read`);
                        setRows((prev) => prev.map((n) => (n.id === notif.id ? { ...n, isRead: true } : n)));
                      }}
                      aria-label={t("markAsRead", "Mark as read")}
                      title={t("markAsRead", "Mark as read")}
                      className="op-notification-card__dismiss"
                    >
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none">
                        <path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z" fill="currentColor"/>
                      </svg>
                    </button>
                  )}
                </div>

                {!!notif.message && (
                  <p className="op-page-subtitle" style={{ marginTop: "0.25rem" }}>
                    {String(notif.message).length > 120 ? `${String(notif.message).slice(0, 117)}...` : String(notif.message)}
                  </p>
                )}
                {!!notif.tags?.length && (
                  <div className="op-filter-bar" style={{ marginTop: 4 }}>
                    {notif.tags.map((tag) => (
                      <span
                        key={tag}
                        aria-label={t("tagBadge", `Tag: ${tag}`)}
                        className="op-badge op-badge--info"
                      >
                        #{tag}
                      </span>
                    ))}
                  </div>
                )}

                <div className="op-filter-bar" style={{ marginTop: "0.375rem" }}>
                  {!notif.isRead && <span className="op-notification-dot" />}
                  <span className="op-page-subtitle" style={{ fontSize: "0.75rem" }}>
                    {notif.createdAt ? formatDistanceToNow(new Date(String(notif.createdAt)), { addSuffix: true }) : ""}
                  </span>
                  {notif.type != null && (
                    <>
                      <span style={{ color: "var(--op-border)" }}>·</span>
                      <span className="op-page-subtitle" style={{ fontSize: "0.75rem", textTransform: "capitalize" }}>
                        {t(`type.${String(notif.type ?? "")}`, String(notif.type ?? "").replace(/_/g, " "))}
                      </span>
                    </>
                  )}
                </div>
              </div>

              {/* chevron */}
              {resolveNotificationRoute(notif) && (
                <div className="op-notification-card__chevron">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <path d="M9 18l6-6-6-6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                  </svg>
                </div>
              )}
            </div>
          ))}
          {loading && <div className="op-notification-loading" style={{ padding: 8 }}>{t("actions.loading", "Loading...")}</div>}
        </div>
      )}
    </div>
  );
}