import React from "react";

interface TrendPoint { month: string; revenue?: number; netIncome?: number; amount?: number; projected?: number; key?: string; expenses?: number; }

export function NetIncomeTrendWidget({ data, isLoading }: { data: unknown; isLoading: boolean; error: Error | null }) {
  const raw = (Array.isArray(data) ? data : []) as TrendPoint[];
  const pts = raw.map(p => ({
    month: p.month,
    actual: p.netIncome ?? (p.revenue !== undefined && p.expenses !== undefined ? p.revenue - p.expenses : p.revenue ?? p.amount ?? 0),
    proj: p.projected ?? null }));

  const allVals = pts.flatMap(p => [p.actual, p.proj ?? 0]).filter(Boolean);
  const maxV = Math.max(...allVals, 1);
  const H = 120;
  const n = pts.length;
  const xStep = n > 1 ? 100 / (n - 1) : 50;

  function toY(v: number) { return H - (v / maxV) * (H - 8) - 4; }

  const actualD = pts.map((p, i) => `${i === 0 ? "M" : "L"} ${(i * xStep).toFixed(1)}% ${toY(p.actual).toFixed(1)}`).join(" ");
  const projD   = pts.filter(p => p.proj !== null).map((p, i) => `${i === 0 ? "M" : "L"} ${(i * xStep).toFixed(1)}% ${toY(p.proj!).toFixed(1)}`).join(" ");

  const yTicks = [maxV, maxV * 0.5, 0].map(v => ({
    v,
    label: v >= 1_000_000 ? `${(v/1_000_000).toFixed(1)}M` : v >= 1_000 ? `${(v/1_000).toFixed(0)}K` : v > 0 ? v.toFixed(0) : "$0" }));

  if (isLoading) return <div className="op-skeleton" style={{ width: "100%", height: H + 50, borderRadius: 4 }} />;

  if (pts.length === 0) {
    return (
      <div style={{ height: "100%", display: "flex", alignItems: "center", justifyContent: "center", flexDirection: "column", gap: 8, color: "var(--op-muted)" }}>
        <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>
        <span style={{ fontSize: 13 }}>No income trend data yet</span>
        <span style={{ fontSize: 11, color: "var(--op-gray-400)" }}>Post invoices to see monthly trends</span>
      </div>
    );
  }

  return (
    <div style={{ height: "100%", display: "flex", flexDirection: "column", gap: 6 }}>
      <div style={{ display: "flex", gap: 4, flex: 1 }}>
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", height: H, flexShrink: 0, width: 30 }}>
          {yTicks.map(t => (
            <span key={t.label} style={{ fontSize: 9, color: "var(--op-muted)", lineHeight: 1, textAlign: "right", display: "block" }}>{t.label}</span>
          ))}
        </div>
        <div style={{ flex: 1, position: "relative", height: H }}>
          <svg width="100%" height={H} viewBox={`0 0 100 ${H}`} preserveAspectRatio="none" style={{ overflow: "visible" }}>
            {[0, 0.5, 1].map(t => (
              <line key={t} x1="0" y1={toY(maxV * t)} x2="100" y2={toY(maxV * t)}
                stroke="var(--op-border-light)" strokeWidth="0.5" vectorEffect="non-scaling-stroke" />
            ))}
            {projD && <path d={projD} fill="none" stroke="var(--op-accent)" strokeWidth="1.5"
              strokeDasharray="3 2" vectorEffect="non-scaling-stroke" opacity="0.45" />}
            <path d={actualD} fill="none" stroke="var(--op-accent)" strokeWidth="2" vectorEffect="non-scaling-stroke" />
          </svg>
        </div>
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", paddingLeft: 34 }}>
        {pts.map(p => <span key={p.month} style={{ fontSize: 9, color: "var(--op-muted)" }}>{p.month}</span>)}
      </div>
      <div style={{ display: "flex", gap: 12, paddingLeft: 34 }}>
        <span style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 11, color: "var(--op-secondary)" }}>
          <svg width="14" height="3"><line x1="0" y1="1.5" x2="14" y2="1.5" stroke="var(--op-accent)" strokeWidth="2" /></svg>
          Net Income
        </span>
        {projD && (
          <span style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 11, color: "var(--op-secondary)" }}>
            <svg width="14" height="3"><line x1="0" y1="1.5" x2="14" y2="1.5" stroke="var(--op-accent)" strokeWidth="1.5" strokeDasharray="3 2" opacity="0.5" /></svg>
            Projected
          </span>
        )}
      </div>
    </div>
  );
}
