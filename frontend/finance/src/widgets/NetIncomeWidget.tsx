import React from "react";

interface PnlPoint { month: string; revenue: number; }

export function NetIncomeWidget({ data, isLoading }: { data: unknown; isLoading: boolean; error: Error | null }) {
  const points = (Array.isArray(data) ? data : []) as PnlPoint[];
  const totalRevenue = points.reduce((s, p) => s + (p.revenue ?? 0), 0);
  const lastMonth = points[points.length - 1];
  const prevMonth = points[points.length - 2];
  const trend = lastMonth && prevMonth && prevMonth.revenue > 0
    ? ((lastMonth.revenue - prevMonth.revenue) / prevMonth.revenue) * 100
    : null;

  const fmt = (n: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n);

  return (
    <div style={{ padding: "16px 20px", background: "#fff", borderRadius: 12, border: "1px solid var(--op-border)", height: "100%", display: "flex", flexDirection: "column", justifyContent: "center" }}>
      <div style={{ fontSize: 11, color: "var(--op-muted)", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: 6 }}>Net Revenue (YTD)</div>
      {isLoading ? (
        <div style={{ height: 40, background: "var(--op-bg)", borderRadius: 6 }} />
      ) : (
        <>
          <div style={{ fontSize: 26, fontWeight: 700, color: "var(--op-text)" }}>{fmt(totalRevenue)}</div>
          {trend !== null && (
            <div style={{ fontSize: 12, marginTop: 4, color: trend >= 0 ? "var(--op-success)" : "var(--op-danger)", fontWeight: 500 }}>
              {trend >= 0 ? "▲" : "▼"} {Math.abs(trend).toFixed(1)}% vs last month
            </div>
          )}
          {lastMonth && (
            <div style={{ fontSize: 11, color: "var(--op-muted)", marginTop: 2 }}>
              Last: {lastMonth.month} — {fmt(lastMonth.revenue)}
            </div>
          )}
        </>
      )}
    </div>
  );
}
