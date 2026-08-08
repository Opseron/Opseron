import React from "react";
import { KpiRenderer } from "@shared/components/widgets/KpiRenderer";

export function ExpiringQuotesWidget({ data, isLoading, error }: { data: unknown; isLoading: boolean; error: Error | null }) {
  const d = data as { count?: number } | null;
  const val = (d as { count?: number } | null)?.count ?? 0;
  return <KpiRenderer data={{ label: "Expiring Soon", value: val, alertState: val > 0 ? "warning" : "normal" }} isLoading={isLoading} error={error} />;
}
