import React, { useRef, useState, useEffect } from "react";
import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import { PieChart } from "@mui/x-charts/PieChart";
import { useDrawingArea } from "@mui/x-charts/hooks";
import { styled } from "@mui/material/styles";

interface Segment {
  label: string;
  value: number;
  color?: string;
  [key: string]: unknown;
}

interface DonutWidgetData {
  segments?: Segment[];
  slices?: Segment[];
  centerLabel?: string;
  centerValue?: string;
  showLegend?: boolean;
  innerRadius?: number;
}

const PALETTE = ["var(--op-chart-1, #0F6CBD)", "var(--op-chart-5, #107C41)", "var(--op-info, #0078D4)", "var(--op-danger, #D13438)", "var(--op-chart-2, #FF8C00)", "var(--op-chart-3, #6264A7)", "var(--op-success, #498205)", "var(--op-chart-6, #E3008C)"];

const fmt = (v: number) => {
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}M`;
  if (v >= 1_000) return `${(v / 1_000).toFixed(0)}K`;
  return v.toLocaleString();
};

const StyledText = styled("text")(({ theme }) => ({
  fill: theme.palette.text.primary,
  textAnchor: "middle",
  dominantBaseline: "central",
  fontSize: 20,
  fontWeight: 700,
}));

function PieCenterLabel({ children }: { children: React.ReactNode }) {
  const { width, height, left, top } = useDrawingArea();
  return <StyledText x={left + width / 2} y={top + height / 2}>{children}</StyledText>;
}

export function DonutWidget({ data, isLoading }: { data: unknown; isLoading: boolean; error: Error | null; href?: string }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [chartSize, setChartSize] = useState({ w: 0, h: 0 });

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setChartSize(prev => {
        const w = Math.floor(width);
        const h = Math.floor(height);
        if (prev.w !== w || prev.h !== h) return { w, h };
        return prev;
      });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  if (isLoading) return (
    <Box sx={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center" }}>
      <Box sx={{ width: 100, height: 100, borderRadius: "50%", bgcolor: "grey.100" }} />
    </Box>
  );

  const d = data as DonutWidgetData | undefined;
  const segments: Segment[] = d?.segments ?? d?.slices ?? [];
  const total = segments.reduce((s, seg) => s + seg.value, 0);

  if (!segments.length || total === 0) return (
    <Box sx={{ display: "flex", alignItems: "center", justifyContent: "center", height: "100%" }}>
      <Typography variant="caption" color="text.secondary">No data</Typography>
    </Box>
  );

  const enriched = segments.map((seg, i) => ({
    id: seg.label,
    label: seg.label,
    value: seg.value,
    color: seg.color ?? PALETTE[i % PALETTE.length],
  }));

  return (
    <Box ref={containerRef} sx={{ position: "relative", width: "100%", height: "100%", minHeight: 0 }}>
      {chartSize.w > 0 && chartSize.h > 0 && (
        <PieChart
          width={chartSize.w}
          height={chartSize.h}
          series={[{
            innerRadius: 0,
            outerRadius: Math.min(chartSize.w, chartSize.h) / 2 - 10,
            data: enriched,
            cornerRadius: 3,
            valueFormatter: ({ value }) => fmt(value),
          }]}
          margin={{ top: 4, bottom: 4, left: 4, right: 4 }}
          slots={{ legend: () => null }}
        >
          {d?.centerValue && <PieCenterLabel>{d.centerValue}</PieCenterLabel>}
        </PieChart>
      )}
    </Box>
  );
}

export const DonutRenderer = DonutWidget;
