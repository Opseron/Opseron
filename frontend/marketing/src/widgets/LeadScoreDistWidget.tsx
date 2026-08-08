import React from "react";
import { BarChartRenderer } from "@shared/components/widgets/BarChartWidget";

interface ScoreBucket { range?: string; bucket?: string; count: number }

export function LeadScoreDistWidget({ data, isLoading, error }: { data: unknown; isLoading: boolean; error: Error | null }) {
  const items = (Array.isArray(data) ? data : []) as ScoreBucket[];
  return (
    <BarChartRenderer
      data={{
        bars: items.map(d => ({ label: d.range ?? d.bucket ?? "—", value: d.count })),
        color: "var(--op-accent)",
        multiColor: true }}
      isLoading={isLoading}
      error={error}
    />
  );
}
