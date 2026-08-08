import React from "react";
import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import { LineChart } from "@mui/x-charts/LineChart";

interface AreaChartWidgetData {
  points?: Array<{ label: string; value: number }>;
  items?: Record<string, string | number>[];
  labelKey?: string;
  series?: Array<{ key: string; label?: string; color?: string }>;
  color?: string;
  title?: string;
}

const BLUE = "var(--op-chart-1, #0F6CBD)";
const fmt = (v: number) => {
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}M`;
  if (v >= 1_000) return `${(v / 1_000).toFixed(0)}K`;
  return v.toLocaleString();
};

export function AreaChartWidget({ data, isLoading }: { data: unknown; isLoading: boolean; error: Error | null; href?: string }) {
  if (isLoading) return (
    <Box sx={{ width: "100%", height: "100%", bgcolor: "grey.100", borderRadius: 1, opacity: 0.6 }} />
  );

  const d = data as AreaChartWidgetData | undefined;
  const labelKey = d?.labelKey ?? "label";
  let chartData: Record<string, string | number>[] = [];
  let series: Array<{ key: string; label?: string; color?: string }> = [];

  if (d?.points?.length) {
    chartData = d.points.map(p => ({ [labelKey]: p.label, value: p.value }));
    series = [{ key: "value", label: d.title ?? "Value", color: d.color ?? BLUE }];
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
    showMark: false,
    valueFormatter: (v: number | null) => fmt(v ?? 0),
  }));

  const labels = chartData.map(r => String(r[labelKey] ?? ""));

  return (
    <Box sx={{ width: "100%", height: "100%" }}>
      <LineChart
        series={muiSeries}
        xAxis={[{ scaleType: "band", data: labels, tickLabelStyle: { fontSize: 10 } }]}
        yAxis={[{ tickLabelStyle: { fontSize: 10 } }]}
        margin={{ left: 36, right: 8, top: 4, bottom: 16 }}

      />
    </Box>
  );
}

export const AreaChartRenderer = AreaChartWidget;
