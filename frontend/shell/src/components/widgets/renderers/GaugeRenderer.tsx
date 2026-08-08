import React, { useMemo } from "react";
import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import { Gauge } from "@mui/x-charts/Gauge";

interface GaugeData {
  value: number;
  max: number;
  label: string;
  unit?: string;
  thresholds?: { value: number; color: string; label: string }[];
  zones?: { from: number; to: number; color: string; label: string }[];
  trend?: { direction: "up" | "down" | "flat"; delta: string };
}

function fmt(v: number): string {
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}M`;
  if (v >= 1_000) return `${(v / 1_000).toFixed(0)}K`;
  return v % 1 === 0 ? v.toString() : v.toFixed(1);
}

function getGaugeColor(pct: number): string {
  if (pct >= 0.9) return "var(--op-success, #2e844a)";
  if (pct >= 0.7) return "var(--op-accent, #0EA5A4)";
  if (pct >= 0.4) return "var(--op-warning, #d96c00)";
  return "var(--op-danger, #ba0517)";
}

export function GaugeRenderer({
  data,
  isLoading }: {
  data: unknown;
  isLoading: boolean;
  error: Error | null;
}) {
  const d = data as GaugeData | undefined;
  const rawPct = d ? Math.min(Math.max(d.value / (d.max || 1), 0), 1) : 0;
  const gaugeColor = useMemo(() => getGaugeColor(rawPct), [rawPct]);

  if (isLoading || !d) {
    return (
      <Box sx={{ display: "flex", alignItems: "center", justifyContent: "center", height: "100%", gap: 1.5 }}>
        <Box sx={{ width: 100, height: 100, borderRadius: "50%", bgcolor: "grey.100" }} />
      </Box>
    );
  }

  const zoneColors = d.zones?.reduce((acc, z) => {
    acc[`& .MuiGauge-referenceArc[data-index="${z.from}-${z.to}"]`] = { fill: z.color };
    return acc;
  }, {} as Record<string, unknown>);

  return (
    <Box sx={{
      display: "flex", flexDirection: "column", alignItems: "center",
      height: "100%", justifyContent: "center", gap: 0.5, px: 1,
    }}>
      <Box sx={{
        width: "100%", maxWidth: "min(180px, 80%)",
        aspectRatio: "1/1", position: "relative",
      }}>
        <Gauge
          value={rawPct * 100}
          startAngle={-110}
          endAngle={110}
          innerRadius="70%"
          outerRadius="90%"
          cornerRadius="50%"
          sx={{
            fontSize: { xs: 16, sm: 20, md: 24 },
            fontWeight: 700,
            "& .MuiGauge-valueArc": {
              fill: gaugeColor,
              filter: `drop-shadow(0 0 4px ${gaugeColor}40)`,
              transition: "fill 0.5s ease",
            },
            "& .MuiGauge-referenceArc": {
              fill: "var(--op-border, #ebebeb)",
            },
            ...zoneColors,
          }}
          text={({ value: _value }) => `${fmt(d.value)}${d.unit ?? ""}`}
        />
      </Box>
      <Typography
        variant="caption"
        sx={{
          fontWeight: 600, fontSize: "0.75rem",
          color: "var(--op-secondary, #514F4D)",
          textAlign: "center", lineHeight: 1.3,
          overflow: "hidden", textOverflow: "ellipsis",
          maxWidth: "90%",
        }}
      >
        {d.label}
      </Typography>
      <Box sx={{ display: "flex", alignItems: "center", gap: 0.5, mt: 0.25 }}>
        <Box sx={{
          width: 48, height: 4, borderRadius: 2,
          background: `linear-gradient(90deg, var(--op-border, #ebebeb) 0%, ${gaugeColor} ${rawPct * 100}%, var(--op-border, #ebebeb) ${rawPct * 100}%)`,
        }} />
        <Typography variant="caption" sx={{
          fontWeight: 700, fontSize: "0.6875rem",
          fontVariantNumeric: "tabular-nums",
          color: gaugeColor,
        }}>
          {(rawPct * 100).toFixed(0)}%
        </Typography>
      </Box>
      {d.trend && (
        <Typography variant="caption" sx={{
          fontWeight: 700, fontSize: "0.6875rem",
          color: d.trend.direction === "up" ? "var(--op-success, #2e844a)"
            : d.trend.direction === "down" ? "var(--op-danger, #ba0517)"
            : "var(--op-muted, #9f9d9b)",
        }}>
          {d.trend.direction === "up" ? "\u2191" : d.trend.direction === "down" ? "\u2193" : "\u2192"} {d.trend.delta}
        </Typography>
      )}
    </Box>
  );
}
