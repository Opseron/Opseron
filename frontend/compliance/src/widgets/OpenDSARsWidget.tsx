import React from "react";
import { KpiRenderer } from "@shared/components/widgets/KpiRenderer";

export function OpenDSARsWidget({ data, isLoading, error }: { data: unknown; isLoading: boolean; error: Error | null }) {
  const d = data as { count?: number } | unknown[] | null;
  const val = Array.isArray(d) ? d.length : (d as { count?: number } | null)?.count ?? 0;
  return <KpiRenderer data={{ label: "Open DSARs", value: val, alertState: val > 0 ? "warning" : "normal" }} isLoading={isLoading} error={error} />;
}
