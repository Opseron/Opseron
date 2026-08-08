import React from "react";
import { KpiRenderer } from "@shared/components/widgets/KpiRenderer";

export function AvgResolutionWidget({ data, isLoading, error }: { data: unknown; isLoading: boolean; error: Error | null }) {
  const d = data as { avgHours?: number; hours?: number; avgMinutes?: number; value?: number } | null;
  const hours = d?.avgHours ?? d?.hours ?? (d?.avgMinutes != null ? d.avgMinutes / 60 : (d?.value ?? 0));
  return <KpiRenderer data={{ label: "Avg Resolution Time", value: `${hours.toFixed(1)}h`, color: "var(--op-accent)" }} isLoading={isLoading} error={error} />;
}
