import React from "react";

interface ListItem {
  id: string; title: string; subtitle?: string;
  badge?: string; badgeColor?: string; timestamp?: string; href?: string;
}
interface ListWidgetData { items: ListItem[] }

const AVATAR_COLORS = ["var(--op-chart-5)", "var(--op-badge-green)", "var(--op-warning)", "var(--op-chart-3)", "var(--op-accent-dk)", "var(--op-danger)", "var(--op-chart-2)"];

export function ListWidget({ data, isLoading }: { data: unknown; isLoading: boolean; error: Error | null; href?: string }) {
  if (isLoading) return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      {Array.from({ length: 5 }).map((_, i) => (
        <div key={i} style={{ display: "flex", gap: 10, alignItems: "center" }}>
          <div style={{ width: 34, height: 34, borderRadius: "50%", background: "var(--op-gray-100)", flexShrink: 0 }} />
          <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 5 }}>
            <div style={{ width: "68%", height: 11, borderRadius: 4, background: "var(--op-gray-100)" }} />
            <div style={{ width: "42%", height: 9, borderRadius: 4, background: "var(--op-gray-100)" }} />
          </div>
        </div>
      ))}
    </div>
  );

  const d = data as ListWidgetData | undefined;
  const items = d?.items ?? [];

  if (!items.length) return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "100%", color: "var(--op-muted)", fontSize: 13 }}>
      Nothing to show
    </div>
  );

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 0, overflowY: "auto", height: "100%" }}>
      {items.map((item, i) => {
        const avatarColor = AVATAR_COLORS[i % AVATAR_COLORS.length];
        return (
          <div
            key={item.id ?? i}
            style={{
              display: "flex", alignItems: "center", gap: 10,
              padding: "9px 4px",
              borderBottom: i < items.length - 1 ? "1px solid var(--op-gray-100)" : "none",
              cursor: item.href ? "pointer" : "default",
              borderRadius: 8,
              transition: "background 0.15s" }}
            onMouseEnter={e => { if (item.href) (e.currentTarget as HTMLDivElement).style.background = "var(--op-gray-100)"; }}
            onMouseLeave={e => { if (item.href) (e.currentTarget as HTMLDivElement).style.background = ""; }}
            onClick={() => { if (item.href) window.location.href = item.href; }}
          >
            {/* Avatar */}
            <div style={{
              width: 32, height: 32, borderRadius: "50%", flexShrink: 0,
              background: `${avatarColor}18`,
              display: "flex", alignItems: "center", justifyContent: "center",
              fontSize: 12, fontWeight: 700, color: avatarColor }}>
              {item.title.charAt(0).toUpperCase()}
            </div>

            {/* Content */}
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 13, fontWeight: 600, color: "var(--op-text)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {item.title}
              </div>
              {item.subtitle && (
                <div style={{ fontSize: 11, color: "var(--op-muted)", marginTop: 1 }}>{item.subtitle}</div>
              )}
            </div>

            {/* Badge */}
            {item.badge && (
              <span style={{
                fontSize: 10, fontWeight: 700, padding: "2px 8px", borderRadius: 20,
                background: item.badgeColor ? `${item.badgeColor}18` : "var(--op-badge-green-bg)",
                color: item.badgeColor ?? "var(--op-chart-5)",
                flexShrink: 0, whiteSpace: "nowrap" }}>
                {item.badge}
              </span>
            )}

            {/* Timestamp */}
            {item.timestamp && (
              <span style={{ fontSize: 10, color: "var(--op-muted)", flexShrink: 0 }}>{item.timestamp}</span>
            )}
          </div>
        );
      })}
    </div>
  );
}

export const ListRenderer = ListWidget;