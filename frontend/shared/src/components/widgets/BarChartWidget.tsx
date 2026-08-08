import React from "react";
import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import { BarChart } from "@mui/x-charts/BarChart";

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

const BLUE = "var(--op-chart-1, #0F6CBD)";
const fmt = (v: number) => {
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}M`;
  if (v >= 1_000) return `${(v / 1_000).toFixed(0)}K`;
  return v.toLocaleString();
};

export function BarChartWidget({ data, isLoading }: { data: unknown; isLoading: boolean; error: Error | null; href?: string }) {
  if (isLoading) return (
    <Box sx={{ display: "flex", alignItems: "flex-end", gap: 0.75, height: "100%", px: 0.5, pb: 3 }}>
      {[55, 80, 40, 70, 45, 65, 58].map((h, i) => (
        <Box key={i} sx={{ flex: 1, borderRadius: "4px 4px 0 0", bgcolor: "grey.100", height: `${h}%` }} />
      ))}
    </Box>
  );

  const d = data as BarChartWidgetData | undefined;
  const labelKey = d?.labelKey ?? "label";
  const isH = d?.orientation === "horizontal";
  let chartData: Record<string, string | number>[] = [];
  let series: Array<{ key: string; label?: string; color?: string }> = [];

  if (d?.bars?.length) {
    chartData = d.bars.map(b => ({ [labelKey]: b.label, value: b.value }));
    series = [{ key: "value", label: "Value", color: d.color ?? BLUE }];
  } else if (d?.items?.length) {
    chartData = d.items;
    series = d.series ?? Object.keys(d.items[0] ?? {}).filter(k => k !== labelKey).map((k, i) => ({ key: k, color: [BLUE, "var(--op-chart-5, #107C41)", "var(--op-info, #0078D4)"][i % 3] }));
  }

  if (!chartData.length) return (
    <Box sx={{ display: "flex", alignItems: "center", justifyContent: "center", height: "100%" }}>
      <Typography variant="caption" color="text.secondary">No data</Typography>
    </Box>
  );

  const muiSeries = series.map(s => ({
    data: chartData.map(r => Number(r[s.key] ?? 0)),
    label: s.label ?? s.key,
    color: s.color ?? BLUE,
    valueFormatter: (v: number | null) => fmt(v ?? 0),
  }));

  const labels = chartData.map(r => String(r[labelKey] ?? ""));

  return (
    <Box sx={{ width: "100%", height: "100%" }}>
      {isH ? (
        <BarChart
          series={muiSeries}
          yAxis={[{ scaleType: "band", data: labels, tickLabelStyle: { fontSize: 10 } }]}
          xAxis={[{ tickLabelStyle: { fontSize: 10 } }]}
          layout="horizontal"
          margin={{ left: 80, right: 8, top: 4, bottom: 4 }}

          sx={{ "& .MuiBarElement-root": { rx: 2 } }}
        />
      ) : (
        <BarChart
          series={muiSeries}
          xAxis={[{ scaleType: "band", data: labels, tickLabelStyle: { fontSize: 10 } }]}
          yAxis={[{ tickLabelStyle: { fontSize: 10 } }]}
          margin={{ left: 36, right: 8, top: 4, bottom: 16 }}

          sx={{ "& .MuiBarElement-root": { rx: 2 } }}
        />
      )}
    </Box>
  );
}

export const BarChartRenderer = BarChartWidget;
