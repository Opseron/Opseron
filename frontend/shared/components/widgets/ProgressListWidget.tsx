import React from "react";

interface ProgressItem { label: string; value: number; max?: number; displayValue?: string; color?: string }
interface ProgressListWidgetData { items: ProgressItem[] }

const COLORS = ["var(--op-chart-5)", "var(--op-badge-green)", "var(--op-chart-5)", "var(--op-warning)", "var(--op-danger)", "var(--op-chart-3)", "var(--op-accent-dk)"];

export function ProgressListWidget({ data, isLoading }: { data: unknown; isLoading: boolean; error: Error | null; href?: string }) {
  if (isLoading) return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12, padding: "4px 0" }}>
      {Array.from({ length: 5 }).map((_, i) => (
        <div key={i} style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <div style={{ width: `${50 + (i % 3) * 15}%`, height: 10, borderRadius: 4, background: "var(--op-gray-100)" }} />
          <div style={{ width: "100%", height: 7, borderRadius: 9999, background: "var(--op-gray-100)" }} />
        </div>
      ))}
    </div>
  );

  const d = data as ProgressListWidgetData | undefined;
  const items = d?.items ?? [];

  if (!items.length) return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "100%", color: "var(--op-muted)", fontSize: 13 }}>
      No data
    </div>
  );

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12, height: "100%", overflowY: "auto", padding: "2px 0" }}>
      {items.map((item, i) => {
        const max = item.max ?? 100;
        const pct = Math.min(Math.max((item.value / max) * 100, 0), 100);
        const barColor = item.color ?? COLORS[i % COLORS.length];
        const display = item.displayValue ?? `${Math.round(pct)}%`;
        return (
          <div key={i}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
              <span style={{
                fontSize: 12, fontWeight: 500, color: "var(--op-secondary)",
                overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: "72%" }}>
                {item.label}
              </span>
              <span style={{ fontSize: 11, fontWeight: 700, color: barColor, flexShrink: 0 }}>
                {display}
              </span>
            </div>
            <div style={{ width: "100%", height: 7, borderRadius: 9999, background: "var(--op-gray-100)", overflow: "hidden" }}>
              <div style={{
                width: `${pct}%`, height: "100%", borderRadius: 9999,
                background: `linear-gradient(90deg, ${barColor} 0%, ${barColor}cc 100%)`,
                transition: "width 0.7s cubic-bezier(0.4,0,0.2,1)",
                boxShadow: `0 0 6px ${barColor}55` }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export const ProgressListRenderer = ProgressListWidget;