import React from "react";
import { BarChartRenderer } from "@shared/components/widgets/BarChartWidget";

interface StageValue { stage: string; label?: string; value: number; count?: number; color?: string }

const STAGE_COLORS: Record<string, string> = {
  new: "var(--op-accent)", contacted: "var(--op-accent)", qualified: "var(--op-success)",
  proposal: "var(--op-chart-3)", negotiation: "var(--op-warning)", closed_won: "var(--op-success)", closed_lost: "var(--op-danger)" };

export function PipelineStageValueWidget({ data, isLoading, error }: { data: unknown; isLoading: boolean; error: Error | null }) {
  const items = (Array.isArray(data) ? data : []) as StageValue[];
  return (
    <BarChartRenderer
      data={{
        bars: items.map(d => ({
          label: d.label ?? d.stage,
          value: d.value,
          color: d.color ?? STAGE_COLORS[d.stage] ?? "var(--op-accent)" })),
        multiColor: true }}
      isLoading={isLoading}
      error={error}
    />
  );
}
