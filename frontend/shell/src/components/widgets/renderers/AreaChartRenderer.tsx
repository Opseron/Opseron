import React from "react";
import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import { LineChart } from "@mui/x-charts/LineChart";
import { useTranslation } from "react-i18next";

interface DataPoint {
  label?: string;
  month?: string;
  week?: string;
  date?: string;
  value?: number;
  [key: string]: unknown;
}

interface SeriesDef {
  key: string;
  label?: string;
  color?: string;
}

interface AreaChartData {
  points?: DataPoint[];
  data?: DataPoint[];
  items?: DataPoint[];
  series?: SeriesDef[];
  color?: string;
  multiSeries?: boolean;
  showGrid?: boolean;
  showDots?: boolean;
  yMin?: number;
  yMax?: number;
}

const BLUE = "var(--op-chart-1, #0F6CBD)";

function fmt(v: number): string {
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}M`;
  if (v >= 1_000) return `${(v / 1_000).toFixed(0)}K`;
  return v.toLocaleString();
}

export function AreaChartRenderer({
  data,
  isLoading }: {
  data: unknown;
  isLoading: boolean;
  error: Error | null;
}) {
  const d = data as AreaChartData | undefined;
  const { t } = useTranslation("widgets");

  const rawPoints: DataPoint[] = d?.items ?? d?.points ?? d?.data ?? [];
  const series: SeriesDef[] = d?.series ?? [{ key: "value", color: d?.color ?? BLUE }];

  if (isLoading) {
    return (
      <Box sx={{ height: "100%", display: "flex", flexDirection: "column", gap: 0.75 }}>
        <Box sx={{ flex: 1, borderRadius: 1, bgcolor: "grey.100" }} />
      </Box>
    );
  }

  if (!rawPoints.length) {
    return (
      <Box sx={{ display: "flex", alignItems: "center", justifyContent: "center", height: "100%" }}>
        <Typography variant="caption" color="text.secondary">{t("noData", "No data available")}</Typography>
      </Box>
    );
  }

  const chartSeries = series.map((s) => ({
    data: rawPoints.map((p) => Number(p[s.key] ?? 0)),
    label: s.label ?? s.key,
    color: s.color ?? BLUE,
    showMark: d?.showDots ?? rawPoints.length <= 12,
    valueFormatter: (v: number | null) => fmt(v ?? 0),
  }));

  const xLabels = rawPoints.map((p) => String(p.label ?? p.month ?? p.week ?? p.date ?? ""));

  return (
    <Box sx={{ width: "100%", height: "100%" }}>
      <LineChart
        series={chartSeries}
        xAxis={[{ scaleType: "band", data: xLabels, tickLabelStyle: { fontSize: 10 } }]}
        yAxis={[{ tickLabelStyle: { fontSize: 10 } }]}
        margin={{ left: 36, right: 8, top: 4, bottom: 16 }}

      />
    </Box>
  );
}
