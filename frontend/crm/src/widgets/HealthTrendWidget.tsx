import React from "react";
import { AreaChartRenderer } from "@shared/components/widgets/AreaChartWidget";

interface HealthPoint { score: number; computedAt: string }

export function HealthTrendWidget({ data, isLoading, error }: { data: unknown; isLoading: boolean; error: Error | null }) {
  const points = (Array.isArray(data) ? data : []) as HealthPoint[];
  return (
    <AreaChartRenderer
      data={{
        points: points.map(p => ({
          label: new Date(p.computedAt).toLocaleDateString("en-US", { month: "short", day: "numeric" }),
          value: p.score })),
        color: "var(--op-success)",
        title: "Health Score" }}
      isLoading={isLoading}
      error={error}
    />
  );
}
