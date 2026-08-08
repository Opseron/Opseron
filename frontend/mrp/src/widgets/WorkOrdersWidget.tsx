import React from "react";
import { KpiRenderer } from "@shared/components/widgets/KpiRenderer";

export function WorkOrdersWidget({ data, isLoading, error }: { data: unknown; isLoading: boolean; error: Error | null }) {
  const d = data as { count?: number } | unknown[] | null;
  const val = Array.isArray(d) ? d.length : (d as { count?: number } | null)?.count ?? 0;
  return <KpiRenderer data={{ label: "Work Orders In Progress", value: val, color: "var(--op-warning)" }} isLoading={isLoading} error={error} />;
}
