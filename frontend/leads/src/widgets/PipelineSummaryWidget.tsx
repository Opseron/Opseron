import React from "react";
import { ProgressListRenderer } from "@shared/components/widgets/ProgressListWidget";

interface StageItem { stage: string; count: number; value?: number }

const STAGE_COLORS = ["var(--op-accent)", "var(--op-accent)", "var(--op-success)", "var(--op-warning)", "var(--op-danger)", "var(--op-chart-3)"];

export function PipelineSummaryWidget({ data, isLoading, error }: { data: unknown; isLoading: boolean; error: Error | null }) {
  const raw = (Array.isArray(data) ? data : []) as StageItem[];
  const max = raw.length > 0 ? Math.max(...raw.map(d => d.count), 1) : 1;
  return (
    <ProgressListRenderer
      data={{
        items: raw.map((d, i) => ({
          label: d.stage,
          value: d.count,
          max,
          displayValue: `${d.count}`,
          color: STAGE_COLORS[i % STAGE_COLORS.length] })) }}
      isLoading={isLoading}
      error={error}
    />
  );
}
