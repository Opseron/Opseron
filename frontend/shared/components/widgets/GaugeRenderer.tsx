import React from "react";

interface GaugeData { value: number; max: number; label: string; unit?: string }

function getColor(pct: number): string {
  if (pct >= 0.75) return "var(--op-chart-5)";
  if (pct >= 0.4)  return "var(--op-warning)";
  return "var(--op-danger)";
}

function getStatusLabel(pct: number): string {
  if (pct >= 0.75) return "On Track";
  if (pct >= 0.4)  return "Moderate";
  return "Critical";
}

export function GaugeRenderer({ data, isLoading }: { data: unknown; isLoading: boolean; error: Error | null; href?: string }) {
  if (isLoading) return (
    <div style={{ padding: "14px 16px", height: "100%", display: "flex", flexDirection: "column", gap: 10, justifyContent: "center" }}>
      <div style={{ height: 12, borderRadius: 4, background: "var(--op-gray-100)" }} />
      <div style={{ height: 8, borderRadius: 4, background: "var(--op-gray-100)", width: "70%" }} />
    </div>
  );

  const d = data as GaugeData | null;
  if (!d) return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "100%", color: "var(--op-muted)", fontSize: 13 }}>
      No data
    </div>
  );

  const pct = Math.min(Math.max(d.value / d.max, 0), 1);
  const c = getColor(pct);
  const unit = d.unit ?? "";
  const statusLabel = getStatusLabel(pct);

  return (
    <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", height: "100%", padding: "0 4px", gap: 12 }}>
      {/* Label + values */}
      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 8 }}>
        <span style={{ fontSize: 13, fontWeight: 600, color: "var(--op-text)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {d.label}
        </span>
        <span style={{ fontSize: 12, fontWeight: 600, color: "var(--op-muted)", whiteSpace: "nowrap" }}>
          {d.value}{unit} / {d.max}{unit}
        </span>
      </div>

      {/* Progress bar */}
      <div style={{ width: "100%", height: 10, background: "var(--op-gray-100)", borderRadius: 9999, overflow: "hidden" }}>
        <div style={{
          height: "100%", width: `${pct * 100}%`,
          background: `linear-gradient(90deg, ${c} 0%, ${c}cc 100%)`,
          borderRadius: 9999,
          transition: "width 0.7s cubic-bezier(0.4,0,0.2,1)",
          boxShadow: `0 0 8px ${c}55` }} />
      </div>

      {/* Status badge */}
      <div>
        <span style={{
          display: "inline-flex", alignItems: "center", gap: 5,
          fontSize: 11, fontWeight: 600, color: c,
          background: `${c}18`,
          border: `1px solid ${c}33`,
          padding: "3px 10px", borderRadius: 9999 }}>
          <span style={{ width: 5, height: 5, borderRadius: "50%", background: c, display: "inline-block" }} />
          {statusLabel}
        </span>
      </div>
    </div>
  );
}