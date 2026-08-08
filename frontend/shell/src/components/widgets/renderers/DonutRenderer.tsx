import React from "react";
import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import { PieChart } from "@mui/x-charts/PieChart";
import { useDrawingArea } from "@mui/x-charts/hooks";
import { styled } from "@mui/material/styles";
import { useTranslation } from "react-i18next";

interface Segment {
  label: string;
  value: number;
  color?: string;
}

interface DonutData {
  segments?: Segment[];
  slices?: Segment[];
  centerLabel?: string;
  centerValue?: string;
  showLegend?: boolean;
  innerRadius?: number;
}

const PALETTE = ["var(--op-accent, #0EA5A4)", "var(--op-success, #2e844a)", "var(--op-info, #0070d2)", "var(--op-warning, #d96c00)", "var(--op-danger, #ba0517)", "var(--op-chart-6, #6264A7)", "var(--op-badge-green, #2e844a)", "var(--op-badge-amber, #d96c00)"];

function fmt(v: number): string {
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}M`;
  if (v >= 1_000) return `${(v / 1_000).toFixed(0)}K`;
  return v.toLocaleString();
}

const StyledText = styled("text")(() => ({
  fill: "var(--op-text, #1a1a1a)",
  textAnchor: "middle",
  dominantBaseline: "central",
  fontSize: 22,
  fontWeight: 700,
}));

function PieCenterLabel({ children }: { children: React.ReactNode }) {
  const { width, height, left, top } = useDrawingArea();
  return (
    <StyledText x={left + width / 2} y={top + height / 2}>
      {children}
    </StyledText>
  );
}

export function DonutRenderer({
  data,
  isLoading }: {
  data: unknown;
  isLoading: boolean;
  error: Error | null;
}) {
  const d = data as DonutData | undefined;
  const { t } = useTranslation("widgets");

  if (isLoading) {
    return (
      <Box sx={{ display: "flex", alignItems: "center", justifyContent: "center", height: "100%", gap: 1.5 }}>
        <Box sx={{ width: 120, height: 120, borderRadius: "50%", bgcolor: "grey.100" }} />
        <Box sx={{ display: "flex", flexDirection: "column", gap: 0.75 }}>
          {[70, 55, 65, 45].map((w, i) => (
            <Box key={i} sx={{ width: w, height: 10, borderRadius: 0.5, bgcolor: "grey.100" }} />
          ))}
        </Box>
      </Box>
    );
  }

  const segments: Segment[] = d?.segments ?? d?.slices ?? [];
  const total = segments.reduce((s, seg) => s + seg.value, 0);

  if (!segments.length || total === 0) {
    return (
      <Box sx={{ display: "flex", alignItems: "center", justifyContent: "center", height: "100%" }}>
        <Typography variant="caption" color="text.secondary">{t("noDataShort", "No data")}</Typography>
      </Box>
    );
  }

  const enriched = segments.map((seg, i) => ({
    id: seg.label,
    label: seg.label,
    value: seg.value,
    color: seg.color ?? PALETTE[i % PALETTE.length],
  }));

  const showLegend = d?.showLegend !== false;
  const innerR = d?.innerRadius ?? 40;

  return (
    <Box sx={{
      display: "flex", alignItems: "center", height: "100%",
      gap: 1.5, minHeight: 0, px: 1,
      flexDirection: { xs: "column", sm: "row" },
    }}>
      <Box sx={{
        flexShrink: 0,
        width: { xs: "60%", sm: "40%" },
        maxWidth: { xs: 140, sm: 180 },
        aspectRatio: "1/1",
        position: "relative",
      }}>
        <PieChart
          series={[{
            innerRadius: innerR,
            outerRadius: 80,
            data: enriched,
            cornerRadius: 4,
            paddingAngle: 2,
            valueFormatter: ({ value }) => fmt(value),
          }]}
          margin={{ top: 4, bottom: 4, left: 4, right: 4 }}
          slots={{ legend: () => null }}
          sx={{
            "& .MuiPieArc-root": {
              transition: "opacity 0.2s, transform 0.2s",
              "&:hover": { opacity: 0.8, transform: "scale(1.02)" },
            },
          }}
        >
          <PieCenterLabel>{d?.centerValue ?? `${((total / total) * 100).toFixed(0)}%`}</PieCenterLabel>
        </PieChart>
      </Box>

      {showLegend && (
        <Box sx={{
          flex: 1, display: "flex", flexDirection: "column",
          gap: 0.375, overflow: "hidden", minWidth: 0,
          maxHeight: "100%",
        }}>
          {enriched.slice(0, 8).map((seg) => {
            const pct = total > 0 ? ((seg.value / total) * 100).toFixed(1) : "0";
            return (
              <Box key={seg.id} sx={{
                display: "flex", alignItems: "center", gap: 0.5,
                py: 0.25, px: 0.5, borderRadius: 0.5,
                "&:hover": { bgcolor: "action.hover" },
              }}>
                <Box sx={{
                  width: 8, height: 8, borderRadius: "50%",
                  bgcolor: seg.color, flexShrink: 0,
                }} />
                <Typography variant="caption" sx={{
                  flex: 1, overflow: "hidden",
                  textOverflow: "ellipsis", whiteSpace: "nowrap",
                  fontWeight: 500, fontSize: "0.6875rem",
                }}>
                  {seg.label}
                </Typography>
                <Box sx={{ display: "flex", gap: 0.5, flexShrink: 0 }}>
                  <Typography variant="caption" sx={{
                    fontWeight: 700, fontSize: "0.6875rem",
                    fontVariantNumeric: "tabular-nums",
                  }}>
                    {pct}%
                  </Typography>
                  <Typography variant="caption" sx={{
                    fontSize: "0.625rem",
                    color: "var(--op-muted, #9f9d9b)",
                    fontVariantNumeric: "tabular-nums",
                  }}>
                    {fmt(seg.value)}
                  </Typography>
                </Box>
              </Box>
            );
          })}
          {enriched.length > 8 && (
            <Typography variant="caption" sx={{
              fontSize: "0.625rem", color: "var(--op-muted)",
              textAlign: "center", mt: 0.25,
            }}>
              {t("insight.more", "+{{count}} more", { count: enriched.length - 8 })}
            </Typography>
          )}
        </Box>
      )}
    </Box>
  );
}
