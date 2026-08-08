import React from "react";
import { KpiRenderer } from "@shared/components/widgets/KpiRenderer";

export function OpenPOsWidget({ data, isLoading, error }: { data: unknown; isLoading: boolean; error: Error | null }) {
  const d = data as { count?: number } | unknown[] | null;
  const val = Array.isArray(d) ? d.length : (d as { count?: number } | null)?.count ?? 0;
  return <KpiRenderer data={{ label: "Open Purchase Orders", value: val, color: "var(--op-accent)" }} isLoading={isLoading} error={error} />;
}
