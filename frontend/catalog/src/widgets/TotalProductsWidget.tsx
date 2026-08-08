import React from "react";
import { KpiRenderer } from "@shared/components/widgets/KpiRenderer";

export function TotalProductsWidget({ data, isLoading, error }: { data: unknown; isLoading: boolean; error: Error | null }) {
  const d = data as { count?: number; total?: number } | null;
  const val = d?.count ?? d?.total ?? 0;
  return <KpiRenderer data={{ label: "Total Products", value: val.toLocaleString(), color: "var(--op-accent)" }} isLoading={isLoading} error={error} />;
}
