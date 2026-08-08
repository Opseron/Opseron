import React from "react";
import { AreaChartRenderer } from "@shared/components/widgets/AreaChartWidget";

interface TrendWeek { week: string; pipeline: number; commit: number }

export function ForecastTrendWidget({ data, isLoading, error }: { data: unknown; isLoading: boolean; error: Error | null }) {
  const weeks = ((data as { trendWeeks?: TrendWeek[] })?.trendWeeks ?? []).slice(-8);
  return (
    <AreaChartRenderer
      data={{
        items: weeks.map(w => ({ label: w.week, Pipeline: w.pipeline, Commit: w.commit })),
        labelKey: "label",
        series: [
          { key: "Pipeline", label: "Pipeline", color: "var(--op-accent)" },
          { key: "Commit",   label: "Commit",   color: "var(--op-warning)" },
        ] }}
      isLoading={isLoading}
      error={error}
    />
  );
}
