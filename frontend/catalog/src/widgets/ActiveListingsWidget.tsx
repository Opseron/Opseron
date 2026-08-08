import React from "react";
import { KpiRenderer } from "@shared/components/widgets/KpiRenderer";

export function ActiveListingsWidget({ data, isLoading, error }: { data: unknown; isLoading: boolean; error: Error | null }) {
  const d = data as { count?: number; active?: number } | null;
  const val = d?.count ?? d?.active ?? 0;
  return <KpiRenderer data={{ label: "Active Listings", value: val.toLocaleString(), color: "var(--op-success)" }} isLoading={isLoading} error={error} />;
}
