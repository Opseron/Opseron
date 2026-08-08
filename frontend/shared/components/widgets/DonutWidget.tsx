import React from "react";
import { PieChart, Pie, Cell, Tooltip, Legend, ResponsiveContainer } from "recharts";

interface Segment { label: string; value: number; color?: string }
interface DonutWidgetData { segments: Segment[]; centerLabel?: string; centerValue?: string }

const PALETTE = ["var(--op-chart-5)","var(--op-badge-green)","var(--op-chart-5)","var(--op-badge-green-bg)","var(--op-warning)","var(--op-danger)","var(--op-chart-3)","var(--op-accent-dk)"];

export function DonutWidget({ data, isLoading }: { data: unknown; isLoading: boolean; error: Error | null; href?: string }) {
  if (isLoading) return (
    <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div style={{ width: 100, height: 100, borderRadius: "50%", background: "var(--op-gray-100)" }} />
    </div>
  );
  const d = data as DonutWidgetData | undefined;
  const segs = d?.segments ?? [];
  if (!segs.length) return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "100%", color: "var(--op-muted)", fontSize: 13 }}>
      No data
    </div>
  );

  const tip: React.CSSProperties = {
    background: "#fff", border: "1px solid var(--op-gray-200)",
    borderRadius: 10, fontSize: 12, boxShadow: "0 4px 12px rgba(0,0,0,0.08)" };

  return (
    <ResponsiveContainer width="100%" height="100%">
      <PieChart>
        <Pie
          data={segs.map(s => ({ name: s.label, value: s.value, color: s.color }))}
          cx="50%" cy="50%"
          innerRadius="52%" outerRadius="72%"
          paddingAngle={3} dataKey="value" labelLine={false}
          label={d?.centerValue || d?.centerLabel ? ({ cx, cy }: { cx: number; cy: number }) => (
            <g>
              {d?.centerValue && (
                <text x={cx} y={cy - (d?.centerLabel ? 9 : 0)} textAnchor="middle" dominantBaseline="central"
                  style={{ fontSize: 20, fontWeight: 800, fill: "var(--op-text)" }}>
                  {d.centerValue}
                </text>
              )}
              {d?.centerLabel && (
                <text x={cx} y={cy + (d?.centerValue ? 15 : 0)} textAnchor="middle" dominantBaseline="central"
                  style={{ fontSize: 10, fill: "var(--op-muted)" }}>
                  {d.centerLabel}
                </text>
              )}
            </g>
          ) : undefined}
        >
          {segs.map((s, i) => (
            <Cell key={i} fill={s.color ?? PALETTE[i % PALETTE.length]} stroke="none" />
          ))}
        </Pie>
        <Tooltip contentStyle={tip} />
        <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 11, color: "var(--op-secondary)" }} />
      </PieChart>
    </ResponsiveContainer>
  );
}

export const DonutRenderer = DonutWidget;