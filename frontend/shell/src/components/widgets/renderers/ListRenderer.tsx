/**
 * ListRenderer — Enterprise data list widget.
 *
 * Features:
 * - Avatar/icon with initials fallback
 * - Status badges with semantic colors
 * - Timestamp formatting
 * - Clickable rows with hover state
 * - Search/filter bar (when items > 5)
 * - Pagination for large lists
 * - Accessible: role="list"
 */
import React, { useState, useMemo } from "react";
import { useTranslation } from "react-i18next";

interface ListItem {
  id?: string | number;
  title?: string;
  name?: string;
  subtitle?: string;
  description?: string;
  badge?: string;
  status?: string;
  avatar?: string;
  icon?: string;
  timestamp?: string;
  date?: string;
  amount?: string | number;
  href?: string;
  meta?: string;
  priority?: "high" | "medium" | "low" | "critical";
}

interface ListData {
  items?: ListItem[];
  rows?: ListItem[];
  showSearch?: boolean;
  showTimestamp?: boolean;
  compact?: boolean;
  emptyMessage?: string;
}

const STATUS_COLORS: Record<string, { bg: string; text: string }> = {
  // Positive
  active:       { bg: "var(--op-success-bg)", text: "var(--op-badge-green)" },
  open:         { bg: "var(--op-success-bg)", text: "var(--op-badge-green)" },
  completed:    { bg: "var(--op-success-bg)", text: "var(--op-badge-green)" },
  won:          { bg: "var(--op-success-bg)", text: "var(--op-badge-green)" },
  success:      { bg: "var(--op-success-bg)", text: "var(--op-badge-green)" },
  approved:     { bg: "var(--op-success-bg)", text: "var(--op-badge-green)" },
  sent:         { bg: "var(--op-info-bg)", text: "var(--op-badge-blue)" },
  // Neutral
  pending:      { bg: "var(--op-badge-amber-bg)", text: "var(--op-badge-amber)" },
  draft:        { bg: "var(--op-gray-100)", text: "var(--op-gray-500)" },
  "in-progress":{ bg: "var(--op-info-bg)", text: "var(--op-badge-blue)" },
  in_progress:  { bg: "var(--op-info-bg)", text: "var(--op-badge-blue)" },
  scheduled:    { bg: "var(--op-info-bg)", text: "var(--op-badge-blue)" },
  upcoming:     { bg: "var(--op-info-bg)", text: "var(--op-badge-blue)" },
  demo:         { bg: "var(--op-accent-lt)", text: "var(--op-badge-purple)" },
  // Negative
  overdue:      { bg: "var(--op-danger-bg)", text: "var(--op-badge-red)" },
  escalated:    { bg: "var(--op-danger-bg)", text: "var(--op-badge-red)" },
  "sla-breach": { bg: "var(--op-danger-bg)", text: "var(--op-badge-red)" },
  sla_breach:   { bg: "var(--op-danger-bg)", text: "var(--op-badge-red)" },
  critical:     { bg: "var(--op-danger-bg)", text: "var(--op-badge-red)" },
  rejected:     { bg: "var(--op-danger-bg)", text: "var(--op-badge-red)" },
  lost:         { bg: "var(--op-danger-bg)", text: "var(--op-badge-red)" },
  cancelled:    { bg: "var(--op-danger-bg)", text: "var(--op-badge-red)" },
  // Warning
  warning:      { bg: "var(--op-badge-amber-bg)", text: "var(--op-badge-amber)" },
  expiring:     { bg: "var(--op-badge-amber-bg)", text: "var(--op-badge-amber)" },
  "at-risk":    { bg: "var(--op-badge-amber-bg)", text: "var(--op-badge-amber)" },
  at_risk:      { bg: "var(--op-badge-amber-bg)", text: "var(--op-badge-amber)" },
  shortage:     { bg: "var(--op-badge-amber-bg)", text: "var(--op-badge-amber)" } };

function getBadgeStyle(badge: string): { bg: string; text: string } {
  const key = badge.toLowerCase().replace(/\s+/g, "-");
  return STATUS_COLORS[key] ?? { bg: "var(--op-gray-100)", text: "var(--op-gray-500)" };
}

function getInitials(name: string): string {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("");
}

function getAvatarColor(name: string): string {
  const colors = ["var(--op-accent)", "var(--op-success)", "var(--op-chart-2)", "var(--op-chart-3)", "var(--op-chart-6)", "var(--op-chart-7)"];
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = name.charCodeAt(i) + ((hash << 5) - hash);
  return colors[Math.abs(hash) % colors.length] ?? "var(--op-accent)";
}

type TFunc = ReturnType<typeof useTranslation>["t"];

function makeFormatDate(t: TFunc) {
  return function formatDate(ts: string): string {
    try {
      const d = new Date(ts);
      const now = new Date();
      const diff = now.getTime() - d.getTime();
      if (diff < 60_000)         return t("justNow",    { defaultValue: "just now" });
      if (diff < 3_600_000)      return t("minutesAgo", { defaultValue: "{{count}}m ago", count: Math.floor(diff / 60_000) });
      if (diff < 86_400_000)     return t("hoursAgo",   { defaultValue: "{{count}}h ago", count: Math.floor(diff / 3_600_000) });
      if (diff < 7 * 86_400_000) return t("daysAgo",    { defaultValue: "{{count}}d ago", count: Math.floor(diff / 86_400_000) });
      return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
    } catch {
      return ts;
    }
  };
}

function fmt(v: number): string {
  if (v >= 1_000_000) return `$${(v / 1_000_000).toFixed(1)}M`;
  if (v >= 1_000) return `$${(v / 1_000).toFixed(0)}K`;
  return `$${v.toLocaleString()}`;
}

export function ListRenderer({
  data,
  isLoading }: {
  data: unknown;
  isLoading: boolean;
  error: Error | null;
}) {
  const { t } = useTranslation("widgets");
  const formatDate = makeFormatDate(t);
  const d = data as ListData | undefined;
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const PAGE_SIZE = 6;

  const rawItems = useMemo<ListItem[]>(() => d?.items ?? d?.rows ?? [], [d?.items, d?.rows]);
  const compact = d?.compact ?? rawItems.length > 5;

  const filtered = useMemo(() => {
    if (!search) return rawItems;
    const q = search.toLowerCase();
    return rawItems.filter(
      (item) =>
        (item.title ?? item.name ?? "").toLowerCase().includes(q) ||
        (item.subtitle ?? item.description ?? "").toLowerCase().includes(q) ||
        (item.badge ?? item.status ?? "").toLowerCase().includes(q)
    );
  }, [rawItems, search]);

  const totalPages = Math.ceil(filtered.length / PAGE_SIZE);
  const pageItems = filtered.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);

  if (isLoading) {
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 8, height: "100%" }}>
        {[1, 2, 3, 4].map((i) => (
          <div key={i} style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div style={{ width: 32, height: 32, borderRadius: "50%", background: "var(--op-gray-100)", flexShrink: 0 }} />
            <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 4 }}>
              <div style={{ height: 10, width: "60%", borderRadius: 4, background: "var(--op-gray-100)" }} />
              <div style={{ height: 8, width: "40%", borderRadius: 4, background: "var(--op-gray-100)" }} />
            </div>
            <div style={{ width: 50, height: 18, borderRadius: 999, background: "var(--op-gray-100)" }} />
          </div>
        ))}
      </div>
    );
  }

  if (!rawItems.length) {
    return (
      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "100%", color: "var(--op-muted, var(--op-gray-400))", fontSize: 12 }}>
        {d?.emptyMessage ?? t("noItems", "No items to display")}
      </div>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", gap: 4 }}>
      {/* Search bar — only when many items */}
      {(d?.showSearch || rawItems.length > 5) && (
        <div style={{ position: "relative", marginBottom: 4 }}>
          <svg
            width="12" height="12" viewBox="0 0 24 24" fill="none"
            stroke="var(--op-gray-400)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
            style={{ position: "absolute", left: 8, top: "50%", transform: "translateY(-50%)" }}
            aria-hidden
          >
            <circle cx="11" cy="11" r="8" /><path d="m21 21-4.35-4.35" />
          </svg>
          <input
            type="search"
            placeholder={t("filterPlaceholder", "Filter...")}
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(0); }}
            style={{
              width: "100%", boxSizing: "border-box",
              paddingLeft: 26, paddingRight: 8, paddingTop: 5, paddingBottom: 5,
              fontSize: 11, border: "1px solid var(--op-border, var(--op-gray-200))",
              borderRadius: 6, background: "var(--op-surface, #fff)",
              color: "var(--op-text, var(--op-secondary))", outline: "none" }}
          />
        </div>
      )}

      {/* Items */}
      <div
        role="list"
        style={{ flex: 1, display: "flex", flexDirection: "column", gap: compact ? 2 : 4, overflow: "hidden" }}
      >
        {pageItems.map((item, i) => {
          const name = item.title ?? item.name ?? "—";
          const sub = item.subtitle ?? item.description ?? "";
          const badge = item.badge ?? item.status ?? "";
          const ts = item.timestamp ?? item.date ?? "";
          const badgeStyle = badge ? getBadgeStyle(badge) : null;
          const avatarColor = getAvatarColor(name);
          const initials = getInitials(name);
          const amountNum = typeof item.amount === "number" ? item.amount : parseFloat(String(item.amount ?? ""));

          const rowContent = (
            <div
              role="listitem"
              key={item.id ?? i}
              style={{
                display: "flex", alignItems: "center", gap: 8,
                padding: compact ? "4px 6px" : "6px 8px",
                borderRadius: 8,
                cursor: item.href ? "pointer" : "default",
                transition: "background 0.1s" }}
              onMouseEnter={(e) => { (e.currentTarget as HTMLDivElement).style.background = "var(--op-bg, var(--op-bg))"; }}
              onMouseLeave={(e) => { (e.currentTarget as HTMLDivElement).style.background = "transparent"; }}
            >
              {/* Avatar */}
              {item.avatar ? (
                <img
                  src={item.avatar} alt={name}
                  style={{ width: compact ? 28 : 32, height: compact ? 28 : 32, borderRadius: "50%", objectFit: "cover", flexShrink: 0 }}
                />
              ) : item.icon ? (
                <div style={{
                  width: compact ? 28 : 32, height: compact ? 28 : 32, borderRadius: 8,
                  background: "var(--op-bg, var(--op-gray-100))",
                  display: "flex", alignItems: "center", justifyContent: "center",
                  fontSize: 14, flexShrink: 0 }}>
                  {item.icon}
                </div>
              ) : (
                <div style={{
                  width: compact ? 28 : 32, height: compact ? 28 : 32, borderRadius: "50%",
                  background: avatarColor, color: "white",
                  display: "flex", alignItems: "center", justifyContent: "center",
                  fontSize: compact ? 10 : 11, fontWeight: 700, flexShrink: 0 }}>
                  {initials || "?"}
                </div>
              )}

              {/* Content */}
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{
                  fontSize: compact ? 11 : 12, fontWeight: 600,
                  color: "var(--op-text, var(--op-text))",
                  overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {name}
                </div>
                {sub && (
                  <div style={{
                    fontSize: 10, color: "var(--op-muted, var(--op-muted))",
                    overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {sub}
                  </div>
                )}
              </div>

              {/* Right side: amount or timestamp */}
              <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 2, flexShrink: 0 }}>
                {!isNaN(amountNum) && amountNum > 0 && (
                  <span style={{ fontSize: 11, fontWeight: 700, color: "var(--op-text, var(--op-text))" }}>
                    {fmt(amountNum)}
                  </span>
                )}
                {ts && (
                  <span style={{ fontSize: 9, color: "var(--op-muted, var(--op-gray-400))" }}>
                    {formatDate(ts)}
                  </span>
                )}
                {badgeStyle && badge && (
                  <span style={{
                    fontSize: 9, fontWeight: 700,
                    color: badgeStyle.text, background: badgeStyle.bg,
                    padding: "2px 6px", borderRadius: 999,
                    whiteSpace: "nowrap" }}>
                    {badge.replace(/_/g, " ")}
                  </span>
                )}
              </div>
            </div>
          );

          return item.href ? (
            <a key={item.id ?? i} href={item.href} style={{ textDecoration: "none", display: "block" }}>
              {rowContent}
            </a>
          ) : rowContent;
        })}
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", paddingTop: 4, borderTop: "1px solid var(--op-border, var(--op-gray-100))" }}>
          <span style={{ fontSize: 10, color: "var(--op-muted, var(--op-gray-400))" }}>
            {t("list.ofTotal", "{{from}}–{{to}} of {{total}}", {
              from: page * PAGE_SIZE + 1,
              to: Math.min((page + 1) * PAGE_SIZE, filtered.length),
              total: filtered.length })}
          </span>
          <div style={{ display: "flex", gap: 4 }}>
            <button
              type="button"
              disabled={page === 0}
              onClick={() => setPage((p) => p - 1)}
              style={{
                fontSize: 10, padding: "2px 8px", borderRadius: 4,
                border: "1px solid var(--op-border, var(--op-gray-200))",
                background: "transparent", cursor: page === 0 ? "not-allowed" : "pointer",
                opacity: page === 0 ? 0.4 : 1, color: "var(--op-text, var(--op-secondary))" }}
            >
              ‹
            </button>
            <button
              type="button"
              disabled={page >= totalPages - 1}
              onClick={() => setPage((p) => p + 1)}
              style={{
                fontSize: 10, padding: "2px 8px", borderRadius: 4,
                border: "1px solid var(--op-border, var(--op-gray-200))",
                background: "transparent", cursor: page >= totalPages - 1 ? "not-allowed" : "pointer",
                opacity: page >= totalPages - 1 ? 0.4 : 1, color: "var(--op-text, var(--op-secondary))" }}
            >
              ›
            </button>
          </div>
        </div>
      )}
    </div>
  );
}