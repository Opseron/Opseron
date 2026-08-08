import React from "react";

interface KpiData {
  label?: string;
  value?: string | number;
  trend?: { value: number; direction: "up" | "down" };
  trendDirection?: "up" | "down";
  alertState?: "critical" | "warning" | "normal";
  color?: string;
  subtitle?: string;
}

function getValueColor(alertState?: string): string {
  if (alertState === "critical") return "var(--op-danger)";
  if (alertState === "warning")  return "var(--op-warning)";
  return "var(--op-text)";
}

export function KpiRenderer({ data, isLoading, href }: { data: unknown; isLoading: boolean; error: Error | null; href?: string }) {
  const d = (data as KpiData) ?? {};

  if (isLoading) return (
    <div style={{ padding: "18px 20px", height: "100%", display: "flex", flexDirection: "column", gap: 8, justifyContent: "center" }}>
      <div style={{ height: 10, width: "55%", borderRadius: 4, background: "var(--op-gray-100)" }} />
      <div style={{ height: 26, width: "40%", borderRadius: 4, background: "var(--op-gray-100)" }} />
    </div>
  );

  const isUp = d.trend?.direction === "up" || d.trendDirection === "up";
  const trendVal = d.trend?.value;
  const hasTrend = !!(d.trend || d.trendDirection);

  const content = (
    <div style={{
      background: "#fff",
      border: d.alertState === "critical" ? "1px solid rgba(239,68,68,0.25)" : "1px solid var(--op-gray-200)",
      borderRadius: 14, padding: "18px 20px",
      height: "100%", display: "flex", flexDirection: "column", justifyContent: "center", gap: 5,
      boxShadow: "0 1px 4px rgba(0,0,0,0.04)" }}>
      <div style={{ fontSize: 11, fontWeight: 600, color: "var(--op-muted)", textTransform: "uppercase", letterSpacing: "0.06em" }}>
        {d.label ?? "—"}
      </div>
      <div style={{ fontSize: 28, fontWeight: 700, color: getValueColor(d.alertState), lineHeight: 1.1, letterSpacing: "-0.025em" }}>
        {d.value ?? "—"}
      </div>
      {d.subtitle && <div style={{ fontSize: 11, color: "var(--op-muted)" }}>{d.subtitle}</div>}
      {hasTrend && (
        <div style={{
          display: "inline-flex", alignItems: "center", gap: 3, marginTop: 2,
          fontSize: 11, fontWeight: 700,
          color: isUp ? "var(--op-badge-green)" : "var(--op-danger)",
          background: isUp ? "var(--op-badge-green-bg)" : "var(--op-badge-red-bg)",
          padding: "2px 7px", borderRadius: 20, width: "fit-content" }}>
          <svg width="8" height="8" viewBox="0 0 10 10" fill="currentColor">
            {isUp ? <path d="M5 1l4 8H1z"/> : <path d="M5 9L1 1h8z"/>}
          </svg>
          {trendVal !== undefined ? `${trendVal}%` : null}
        </div>
      )}
    </div>
  );

  if (href) {
    return (
      <a href={href} style={{ textDecoration: "none", color: "inherit", display: "block", height: "100%" }}>{content}</a>
    );
  }
  return content;
}