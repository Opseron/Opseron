import React from "react";
import { KpiRenderer } from "@shared/components/widgets/KpiRenderer";

export function ActiveCampaignsWidget({ data, isLoading, error }: { data: unknown; isLoading: boolean; error: Error | null }) {
  const d = data as { count?: number } | unknown[] | null;
  const val = Array.isArray(d) ? d.length : (d as { count?: number } | null)?.count ?? 0;
  return <KpiRenderer data={{ label: "Active Campaigns", value: val, color: "var(--op-chart-3)" }} isLoading={isLoading} error={error} />;
}
