import React from "react";
import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import { BarChart } from "@mui/x-charts/BarChart";
import { useTranslation } from "react-i18next";

interface BarSeries { key: string; label?: string; color?: string }
interface BarItem { label: string; value: number; color?: string }

interface BarChartData {
  items?: Record<string, string | number>[];
  labelKey?: string;
  series?: BarSeries[];
  bars?: BarItem[];
  orientation?: "horizontal" | "vertical";
  horizontal?: boolean;
  stacked?: boolean;
  color?: string;
  multiColor?: boolean;
}

const BLUE = "var(--op-accent, #0EA5A4)";
const PALETTE = ["var(--op-accent, #0EA5A4)", "var(--op-success, #2e844a)", "var(--op-warning, #d96c00)", "var(--op-danger, #ba0517)", "var(--op-info, #0070d2)", "var(--op-chart-6, #6264A7)"];

function fmt(v: number): string {
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}M`;
  if (v >= 1_000) return `${(v / 1_000).toFixed(0)}K`;
  return v.toLocaleString();
}

export function BarChartRenderer({
  data,
  isLoading }: {
  data: unknown;
  isLoading: boolean;
  error: Error | null;
}) {
  const d = data as BarChartData | undefined;
  const { t } = useTranslation("widgets");

  const isHorizontal = d?.orientation === "horizontal" || d?.horizontal === true;
  const labelKey = d?.labelKey ?? "label";

  if (isLoading) {
    return (
      <Box sx={{ display: "flex", alignItems: "flex-end", gap: 0.75, height: "100%", pb: 2.5, px: 1 }}>
        {[55, 80, 40, 70, 45, 65, 50].map((h, i) => (
          <Box key={i} sx={{ flex: 1, borderRadius: "4px 4px 2px 2px", bgcolor: "grey.100", height: `${h}%` }} />
        ))}
      </Box>
    );
  }

  let bars: BarItem[] = [];

  if (d?.bars?.length) {
    bars = d.bars;
  } else if (d?.items?.length) {
    const firstSeries = d.series?.[0];
    if (firstSeries) {
      bars = d.items.map((row) => ({
        label: String(row[labelKey] ?? ""),
        value: Number(row[firstSeries.key] ?? 0),
        color: firstSeries.color,
      }));
    }
  }

  if (!bars.length) {
    return (
      <Box sx={{ display: "flex", alignItems: "center", justifyContent: "center", height: "100%" }}>
        <Typography variant="caption" color="text.secondary">{t("noDataShort", "No data")}</Typography>
      </Box>
    );
  }

  const chartData = bars.map((b) => b.value);
  const labels = bars.map((b) => b.label);
  const colors = d?.multiColor ? bars.map((b, i) => b.color ?? PALETTE[i % PALETTE.length]) : [bars[0]?.color ?? BLUE];

  return (
    <Box sx={{ width: "100%", height: "100%", minHeight: 0 }}>
      {isHorizontal ? (
        <BarChart
          series={[{ data: chartData, color: colors[0], valueFormatter: (v) => fmt(v ?? 0) }]}
          yAxis={[{ scaleType: "band", data: labels, tickLabelStyle: { fontSize: 10, fontWeight: 500 } }]}
          xAxis={[{ tickLabelStyle: { fontSize: 9 } }]}
          layout="horizontal"
          margin={{ left: 80, right: 12, top: 8, bottom: 4 }}
          sx={{
            "& .MuiBarElement-root": {
              rx: 3,
              transition: "opacity 0.2s",
              "&:hover": { opacity: 0.8 },
            },
          }}
          slotProps={{ legend: { hidden: true } as never }}
        />
      ) : (
        <BarChart
          series={[{ data: chartData, color: colors[0], valueFormatter: (v) => fmt(v ?? 0) }]}
          xAxis={[{ scaleType: "band", data: labels, tickLabelStyle: { fontSize: 9, fontWeight: 500, angle: labels.length > 6 ? -45 : 0 }, tickPlacement: "middle" }]}
          yAxis={[{ tickLabelStyle: { fontSize: 9 } }]}
          margin={{ left: 40, right: 12, top: 8, bottom: labels.length > 6 ? 40 : 20 }}
          sx={{
            "& .MuiBarElement-root": {
              rx: 3,
              transition: "opacity 0.2s",
              "&:hover": { opacity: 0.8 },
            },
          }}
          slotProps={{ legend: { hidden: true } as never }}
        />
      )}
    </Box>
  );
}
