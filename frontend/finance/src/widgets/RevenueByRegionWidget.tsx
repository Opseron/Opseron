import React from "react";

interface RegionPoint {
  region: string;
  na?: number;
  emea?: number;
  apac?: number;
  latam?: number;
  total?: number;
  amount?: number;
}

const SEG_COLORS = ["var(--op-accent)", "var(--op-warning)", "var(--op-success)", "var(--op-chart-3)"];
const SEG_LABELS = ["NA", "EMEA", "APAC", "LATAM"];

export function RevenueByRegionWidget({ data, isLoading }: { data: unknown; isLoading: boolean; error: Error | null }) {
  const raw = (Array.isArray(data) ? data : []) as RegionPoint[];

  const items = raw.map(r => ({
    region: r.region,
    segs: [r.na ?? 0, r.emea ?? 0, r.apac ?? 0, r.latam ?? 0],
    total: (r.na ?? 0) + (r.emea ?? 0) + (r.apac ?? 0) + (r.latam ?? 0) || r.total || r.amount || 0 }));

  const maxTotal = Math.max(...items.map(i => i.total), 1);
  const BAR_H = 110;

  if (isLoading) return <div className="op-skeleton" style={{ width: "100%", height: BAR_H + 60, borderRadius: 4 }} />;

  if (items.length === 0) {
    return (
      <div style={{ height: "100%", display: "flex", alignItems: "center", justifyContent: "center", flexDirection: "column", gap: 8, color: "var(--op-muted)" }}>
        <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M3 3v18h18"/><path d="M7 16l4-4 4 4 4-4"/></svg>
        <span style={{ fontSize: 13 }}>No regional revenue data yet</span>
        <span style={{ fontSize: 11, color: "var(--op-gray-400)" }}>Create customer invoices to see data</span>
      </div>
    );
  }

  return (
    <div style={{ height: "100%", display: "flex", flexDirection: "column", gap: 8 }}>
      <div style={{ display: "flex", gap: 4, alignItems: "flex-end", flex: 1 }}>
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", height: BAR_H, paddingBottom: 2, flexShrink: 0, width: 28 }}>
          {[maxTotal, maxTotal * 0.5, 0].map(v => (
            <span key={v} style={{ fontSize: 9, color: "var(--op-muted)", lineHeight: 1, textAlign: "right", display: "block" }}>
              {v >= 1000 ? `${(v / 1000).toFixed(0)}K` : v.toFixed(0)}
            </span>
          ))}
        </div>
        <div style={{ flex: 1, display: "flex", gap: 10, alignItems: "flex-end", height: BAR_H }}>
          {items.map(item => (
            <div key={item.region} style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: 3 }}>
              <span style={{ fontSize: 9, fontWeight: 700, color: "var(--op-secondary)" }}>
                {item.total >= 1000 ? `${(item.total / 1000).toFixed(0)}K` : item.total.toLocaleString()}
              </span>
              <div style={{ width: "100%", height: Math.max(4, (item.total / maxTotal) * (BAR_H - 18)), display: "flex", flexDirection: "column-reverse", borderRadius: "2px 2px 0 0", overflow: "hidden" }}>
                {item.segs.some(s => s > 0) ? item.segs.map((seg, si) => (
                  <div key={si} title={`${SEG_LABELS[si]}: ${seg.toLocaleString()}`}
                    style={{ width: "100%", height: item.total > 0 ? `${(seg / item.total) * 100}%` : 0, background: SEG_COLORS[si], minHeight: seg > 0 ? 2 : 0 }} />
                )) : (
                  <div style={{ width: "100%", height: "100%", background: SEG_COLORS[0] }} />
                )}
              </div>
              <span style={{ fontSize: 10, color: "var(--op-secondary)", fontWeight: 600 }}>{item.region}</span>
            </div>
          ))}
        </div>
      </div>
      <div style={{ textAlign: "center", fontSize: 10, color: "var(--op-muted)", paddingLeft: 32 }}>Region</div>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", paddingLeft: 32 }}>
        {SEG_LABELS.map((lbl, i) => (
          <span key={lbl} style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 11, color: "var(--op-secondary)" }}>
            <span style={{ display: "inline-block", width: 8, height: 8, borderRadius: 1, background: SEG_COLORS[i] }} />
            {lbl}
          </span>
        ))}
      </div>
    </div>
  );
}
