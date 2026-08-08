import React from "react";
import { useTranslation } from "react-i18next";
import { DonutRenderer } from "@shared/components/widgets/DonutWidget";

interface StageItem { stage: string; count: number; value?: number }
const COLORS = ["var(--op-accent)", "var(--op-accent)", "var(--op-success)", "var(--op-warning)", "var(--op-danger)", "var(--op-chart-3)"];

export function OpportunitiesByStageWidget({ data, isLoading, error }: { data: unknown; isLoading: boolean; error: Error | null }) {
  const { t } = useTranslation("widgets");
  const items = (Array.isArray(data) ? data : []) as StageItem[];
  const total = items.reduce((s, d) => s + d.count, 0);
  return (
    <DonutRenderer
      data={{
        segments: items.map((d, i) => ({ label: d.stage, value: d.count, color: COLORS[i % COLORS.length] })),
        centerLabel: t("widgets:donut.opportunities"),
        centerValue: String(total) }}
      isLoading={isLoading}
      error={error}
    />
  );
}
