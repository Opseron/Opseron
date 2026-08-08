import React from "react";
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from "recharts";

interface AreaChartWidgetData {
  points?: Array<{ label: string; value: number }>;
  items?: Record<string, string | number>[];
  labelKey?: string;
  series?: Array<{ key: string; label?: string; color?: string }>;
  color?: string;
  title?: string;
}

const PALETTE = ["var(--op-chart-5)", "var(--op-badge-green)", "var(--op-chart-5)", "var(--op-warning)", "var(--op-chart-3)"];

export function AreaChartWidget({ data, isLoading }: { data: unknown; isLoading: boolean; error: Error | null; href?: string }) {
  if (isLoading) return (
    <div style={{ width: "100%", height: "100%", background: "var(--op-gray-100)", borderRadius: 8, opacity: 0.6 }} />
  );

  const d = data as AreaChartWidgetData | undefined;
  const labelKey = d?.labelKey ?? "label";
  let chartData: Record<string, string | number>[] = [];
  let series: Array<{ key: string; label?: string; color?: string }> = [];

  if (d?.points?.length) {
    chartData = d.points.map(p => ({ [labelKey]: p.label, value: p.value }));
    series = [{ key: "value", label: d.title ?? "Value", color: d.color ?? PALETTE[0] }];
  } else if (d?.items?.length) {
    chartData = d.items;
    series = d.series ?? Object.keys(d.items[0] ?? {})
      .filter(k => k !== labelKey)
      .map((k, i) => ({ key: k, label: k, color: PALETTE[i % PALETTE.length] }));
  }

  if (!chartData.length) return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "100%", color: "var(--op-muted)", fontSize: 13 }}>
      No data
    </div>
  );

  const isSingle = series.length === 1;
  const tip: React.CSSProperties = {
    background: "#fff", border: "1px solid var(--op-gray-200)",
    borderRadius: 10, fontSize: 12, boxShadow: "0 4px 12px rgba(0,0,0,0.08)" };
  const ax = { fontSize: 11, fill: "var(--op-muted)" };

  return (
    <ResponsiveContainer width="100%" height="100%">
      <AreaChart data={chartData} margin={{ top: 4, right: 8, left: 0, bottom: 4 }}>
        <defs>
          {series.map((s, i) => {
            const c = s.color ?? PALETTE[i % PALETTE.length];
            return (
              <linearGradient key={s.key} id={`ag-${s.key}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%"  stopColor={c} stopOpacity={0.2} />
                <stop offset="95%" stopColor={c} stopOpacity={0.02} />
              </linearGradient>
            );
          })}
        </defs>
        <CartesianGrid strokeDasharray="3 3" stroke="var(--op-gray-100)" vertical={false} />
        <XAxis dataKey={labelKey} tick={ax} axisLine={false} tickLine={false} />
        <YAxis tick={ax} axisLine={false} tickLine={false} />
        <Tooltip contentStyle={tip} cursor={{ stroke: "var(--op-chart-5)", strokeWidth: 1, strokeDasharray: "4 4" }} />
        {!isSingle && <Legend wrapperStyle={{ fontSize: 11 }} />}
        {series.map((s, i) => {
          const c = s.color ?? PALETTE[i % PALETTE.length];
          return (
            <Area
              key={s.key} type="monotone" dataKey={s.key} name={s.label ?? s.key}
              stroke={c} strokeWidth={2.5}
              fill={`url(#ag-${s.key})`}
              dot={false}
              activeDot={{ r: 5, fill: c, stroke: "#fff", strokeWidth: 2 }}
            />
          );
        })}
      </AreaChart>
    </ResponsiveContainer>
  );
}

export const AreaChartRenderer = AreaChartWidget;