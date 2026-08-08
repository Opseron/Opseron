import React from "react";
import { BarChartRenderer } from "@shared/components/widgets/BarChartWidget";

interface ROIItem { name?: string; campaign?: string; roi?: number; value?: number }

export function CampaignROIWidget({ data, isLoading, error }: { data: unknown; isLoading: boolean; error: Error | null }) {
  const items = (Array.isArray(data) ? data : []) as ROIItem[];
  return (
    <BarChartRenderer
      data={{
        bars: items.map(d => ({
          label: d.name ?? d.campaign ?? "Campaign",
          value: d.roi ?? d.value ?? 0 })),
        color: "var(--op-chart-3)",
        orientation: "horizontal" }}
      isLoading={isLoading}
      error={error}
    />
  );
}
