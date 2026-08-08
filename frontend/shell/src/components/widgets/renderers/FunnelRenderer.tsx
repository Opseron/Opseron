import React from "react";
import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import { useTranslation } from "react-i18next";

interface FunnelStep {
  label: string;
  value: number;
  color?: string;
}

interface FunnelData {
  steps?: FunnelStep[];
  stages?: { stage: string; count: number; color?: string }[];
  orientation?: "vertical" | "horizontal";
  showConversionRate?: boolean;
}

function fmt(v: number): string {
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}M`;
  if (v >= 1_000) return `${(v / 1_000).toFixed(0)}K`;
  return v.toLocaleString();
}

const STAGE_COLORS = [
  "var(--op-accent-lt, #b8f2f1)",
  "var(--op-info-lt, #a8d4f5)",
  "var(--op-success-lt, #b8d9b8)",
  "var(--op-warning-lt, #f9d6a8)",
  "var(--op-danger-lt, #f4b4b4)",
];

export function FunnelRenderer({
  data,
  isLoading }: {
  data: unknown;
  isLoading: boolean;
  error: Error | null;
}) {
  const d = data as FunnelData | undefined;
  const { t } = useTranslation("widgets");
  const showConv = d?.showConversionRate !== false;

  if (isLoading) {
    return (
      <Box sx={{ display: "flex", flexDirection: "column", gap: 1, height: "100%", justifyContent: "center", px: 2 }}>
        {[100, 82, 65, 48, 32].map((w, i) => (
          <Box key={i} sx={{ height: 36, width: `${w}%`, mx: "auto", borderRadius: 1, bgcolor: "grey.100" }} />
        ))}
      </Box>
    );
  }

  const rawSteps: FunnelStep[] = d?.steps ??
    (Array.isArray(d?.stages) ? d.stages.map((s) => ({ label: s.stage, value: s.count, color: s.color })) : []);

  if (!rawSteps.length) {
    return (
      <Box sx={{ display: "flex", alignItems: "center", justifyContent: "center", height: "100%" }}>
        <Typography variant="caption" color="text.secondary">{t("noPipelineData", "No pipeline data")}</Typography>
      </Box>
    );
  }

  const maxVal = Math.max(...rawSteps.map((s) => s.value), 1);

  return (
    <Box sx={{
      display: "flex", flexDirection: "column",
      height: "100%", gap: 0.5,
      justifyContent: "center", px: 1,
    }}>
      {rawSteps.map((step, i) => {
        const pct = step.value / maxVal;
        const convRate = i > 0 && rawSteps[i - 1]!.value > 0
          ? ((step.value / rawSteps[i - 1]!.value) * 100).toFixed(0)
          : null;
        const barColor = step.color ?? STAGE_COLORS[i % STAGE_COLORS.length];
        const textColor = ["var(--op-accent, #0EA5A4)", "var(--op-info, #0070d2)"].includes(barColor) ? "#fff" : "var(--op-text, #1a1a1a)";

        return (
          <Box key={i} sx={{ display: "flex", flexDirection: "column", gap: 0.25 }}>
            {showConv && convRate !== null && (
              <Box sx={{ display: "flex", alignItems: "center", gap: 0.5, pl: `calc(8px + ${(1 - pct) * 25}%)` }}>
                <Typography variant="caption" sx={{
                  fontSize: "0.625rem", fontWeight: 600,
                  color: "var(--op-success, #2e844a)",
                }}>
                  {convRate}%
                </Typography>
                <Box sx={{ width: 0, height: 0, borderLeft: "4px solid transparent", borderRight: "4px solid transparent", borderBottom: "4px solid var(--op-success, #2e844a)", transform: "rotate(0deg)" }} />
              </Box>
            )}
            <Box
              sx={{
                width: `${Math.max(pct * 100, 6)}%`,
                mx: "auto",
                height: 34,
                borderRadius: 1,
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                px: 1.25,
                background: `linear-gradient(135deg, ${barColor} 0%, ${barColor}dd 100%)`,
                boxShadow: `0 1px 3px ${barColor}40`,
                transition: "transform 0.15s, box-shadow 0.15s",
                "&:hover": {
                  transform: "scaleX(1.01)",
                  boxShadow: `0 2px 6px ${barColor}60`,
                },
              }}
            >
              <Typography variant="body2" sx={{
                fontWeight: 600, fontSize: "0.75rem",
                color: textColor,
                overflow: "hidden", textOverflow: "ellipsis",
                whiteSpace: "nowrap", flex: 1, mr: 1,
              }}>
                {step.label}
              </Typography>
              <Box sx={{ display: "flex", gap: 0.5, flexShrink: 0 }}>
                <Typography variant="body2" sx={{
                  fontWeight: 700, fontSize: "0.75rem",
                  color: textColor,
                  fontVariantNumeric: "tabular-nums",
                }}>
                  {fmt(step.value)}
                </Typography>
                {pct < 1 && (
                  <Typography variant="caption" sx={{
                    fontSize: "0.625rem", fontWeight: 500,
                    color: textColor,
                    opacity: 0.75,
                  }}>
                    ({(pct * 100).toFixed(0)}%)
                  </Typography>
                )}
              </Box>
            </Box>
          </Box>
        );
      })}
    </Box>
  );
}
