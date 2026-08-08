import React from "react";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell, Legend } from "recharts";

interface BarItem { label: string; value: number; color?: string }
interface BarChartWidgetData {
  bars?: BarItem[];
  items?: Record<string, string | number>[];
  labelKey?: string;
  series?: Array<{ key: string; label?: string; color?: string }>;
  color?: string;
  multiColor?: boolean;
  orientation?: "horizontal" | "vertical";
  stacked?: boolean;
}

const PALETTE = ["var(--op-chart-5)","var(--op-badge-green)","var(--op-chart-5)","var(--op-warning)","var(--op-danger)","var(--op-chart-3)","var(--op-accent-dk)","var(--op-chart-2)"];

export function BarChartWidget({ data, isLoading }: { data: unknown; isLoading: boolean; error: Error | null; href?: string }) {
  if (isLoading) return (
    <div style={{ display: "flex", alignItems: "flex-end", gap: 6, height: "100%", padding: "0 4px 24px" }}>
      {[55, 80, 40, 70, 45, 65, 58].map((h, i) => (
        <div key={i} style={{ flex: 1, borderRadius: "6px 6px 0 0", background: "var(--op-gray-100)", height: `${h}%` }} />
      ))}
    </div>
  );

  const d = data as BarChartWidgetData | undefined;
  const labelKey = d?.labelKey ?? "label";
  const isH = d?.orientation === "horizontal";
  let chartData: Record<string, string | number>[] = [];
  let series: Array<{ key: string; label?: string; color?: string }> = [];

  if (d?.bars?.length) {
    chartData = d.bars.map(b => ({ [labelKey]: b.label, value: b.value, _color: b.color ?? "" }));
    series = [{ key: "value", label: "Value", color: d.color ?? PALETTE[0] }];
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
  const multi = d?.multiColor ?? false;
  const tip: React.CSSProperties = {
    background: "#fff", border: "1px solid var(--op-gray-200)",
    borderRadius: 10, fontSize: 12, boxShadow: "0 4px 12px rgba(0,0,0,0.08)" };
  const ax = { fontSize: 11, fill: "var(--op-muted)" };

  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart
        data={chartData}
        layout={isH ? "vertical" : "horizontal"}
        margin={{ top: 4, right: 8, left: isH ? 80 : 0, bottom: 4 }}
      >
        <CartesianGrid strokeDasharray="3 3" stroke="var(--op-gray-100)" vertical={!isH} horizontal={isH} />
        {isH ? (
          <>
            <XAxis type="number" tick={ax} axisLine={false} tickLine={false} />
            <YAxis type="category" dataKey={labelKey} tick={ax} axisLine={false} tickLine={false} width={76} />
          </>
        ) : (
          <>
            <XAxis dataKey={labelKey} tick={ax} axisLine={false} tickLine={false} />
            <YAxis tick={ax} axisLine={false} tickLine={false} />
          </>
        )}
        <Tooltip contentStyle={tip} cursor={{ fill: "rgba(34,197,94,0.06)" }} />
        {!isSingle && <Legend wrapperStyle={{ fontSize: 11 }} />}
        {series.map((s, si) => (
          <Bar
            key={s.key} dataKey={s.key} name={s.label ?? s.key}
            fill={s.color ?? PALETTE[si % PALETTE.length]}
            stackId={d?.stacked ? "stack" : undefined}
            radius={d?.stacked ? undefined : [5, 5, 0, 0]}
            maxBarSize={44}
          >
            {isSingle && chartData.map((row, ci) => (
              <Cell key={ci} fill={(row["_color"] as string) || (multi ? PALETTE[ci % PALETTE.length] : s.color ?? PALETTE[0])} />
            ))}
          </Bar>
        ))}
      </BarChart>
    </ResponsiveContainer>
  );
}

export const BarChartRenderer = BarChartWidget;