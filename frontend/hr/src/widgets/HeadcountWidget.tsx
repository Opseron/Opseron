import React from "react";
import { BarChartRenderer } from "@shared/components/widgets/BarChartWidget";

interface DeptItem { department: string; count: number }

export function HeadcountWidget({ data, isLoading, error }: { data: unknown; isLoading: boolean; error: Error | null }) {
  const items = (Array.isArray(data) ? data : []) as DeptItem[];
  return (
    <BarChartRenderer
      data={{
        bars: items.map(d => ({ label: d.department, value: d.count })),
        color: "var(--op-accent)",
        multiColor: true }}
      isLoading={isLoading}
      error={error}
    />
  );
}
