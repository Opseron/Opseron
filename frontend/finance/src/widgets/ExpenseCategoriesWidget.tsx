import React from "react";

interface ExpenseRow { category?: string; title?: string; totalAmount?: string | number; amount?: string | number; }

const COLORS = ["var(--op-accent)", "var(--op-warning)", "var(--op-success)", "var(--op-chart-3)", "var(--op-danger)"];

export function ExpenseCategoriesWidget({ data, isLoading }: { data: unknown; isLoading: boolean; error: Error | null }) {
  const rows = (Array.isArray(data) ? data : []) as ExpenseRow[];

  const items = rows.length > 0
    ? (() => {
        const mapped = rows.map(r => ({ label: r.category ?? r.title ?? "Other", value: parseFloat(String(r.totalAmount ?? r.amount ?? "0")) })).filter(i => i.value > 0).sort((a, b) => b.value - a.value).slice(0, 5);
        const total = mapped.reduce((s, i) => s + i.value, 0);
        return mapped.map(i => ({ label: i.label, pct: total > 0 ? Math.round(i.value / total * 100) : 0 }));
      })()
    : [];

  if (isLoading) return <div className="op-skeleton" style={{ width: "100%", height: 160, borderRadius: 4 }} />;

  if (items.length === 0) {
    return (
      <div style={{ height: "100%", display: "flex", alignItems: "center", justifyContent: "center", flexDirection: "column", gap: 8, color: "var(--op-muted)" }}>
        <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><circle cx="12" cy="12" r="10"/><path d="M12 8v4l3 3"/></svg>
        <span style={{ fontSize: 13 }}>No expense categories yet</span>
        <span style={{ fontSize: 11, color: "var(--op-gray-400)" }}>Add expense line items with categories</span>
      </div>
    );
  }

  // Build SVG donut arcs — use reduce to avoid mutating outer variable
  const R = 38; const CX = 50; const CY = 50; const SW = 16;
  const arcs = items.reduce<{ d: string; color: string; pct: number; label: string }[]>((acc, item, i) => {
    const angle = (item.pct / 100) * 360;
    const start = acc.reduce((s, _, j) => s + (items[j]!.pct / 100) * 360, -90);
    const end = start + angle;
    const toRad = (d: number) => d * Math.PI / 180;
    const x1 = CX + R * Math.cos(toRad(start));
    const y1 = CY + R * Math.sin(toRad(start));
    const x2 = CX + R * Math.cos(toRad(end));
    const y2 = CY + R * Math.sin(toRad(end));
    const large = angle > 180 ? 1 : 0;
    acc.push({ d: `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${R} ${R} 0 ${large} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`, color: COLORS[i % COLORS.length]!, pct: item.pct, label: item.label });
    return acc;
  }, []);

  return (
    <div style={{ height: "100%", display: "flex", alignItems: "center", gap: 16 }}>
      {/* Donut */}
      <div style={{ flexShrink: 0 }}>
        <svg width="100" height="100" viewBox="0 0 100 100">
          {arcs.map((arc, i) => (
            <path key={i} d={arc.d} fill="none" stroke={arc.color} strokeWidth={SW} strokeLinecap="butt" />
          ))}
          {/* % labels */}
          {arcs.map((arc, i) => {
            if (arc.pct < 9) return null;
            const startA = arcs.slice(0, i).reduce((s, a) => s + (a.pct / 100) * 360, -90);
            const midA = startA + (arc.pct / 100) * 180;
            const toRad = (d: number) => d * Math.PI / 180;
            const lx = CX + R * Math.cos(toRad(midA));
            const ly = CY + R * Math.sin(toRad(midA));
            return <text key={i} x={lx} y={ly} textAnchor="middle" dominantBaseline="middle" fontSize="7" fontWeight="700" fill="#fff">{arc.pct}%</text>;
          })}
        </svg>
      </div>

      {/* Legend */}
      <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 5 }}>
        {arcs.map((arc, i) => (
          <div key={i} style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <span style={{ display: "inline-block", width: 8, height: 8, borderRadius: 1, background: arc.color, flexShrink: 0 }} />
            <span style={{ fontSize: 11, color: "var(--op-secondary)", flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{arc.label}</span>
            <span style={{ fontSize: 11, fontWeight: 700, color: "var(--op-text)" }}>{arc.pct}%</span>
          </div>
        ))}
      </div>
    </div>
  );
}
