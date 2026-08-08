import React from "react";
import { KpiRenderer } from "@shared/components/widgets/KpiRenderer";

export function ActiveProjectsWidget({ data, isLoading, error }: { data: unknown; isLoading: boolean; error: Error | null }) {
  const d = data as { count?: number; total?: number } | unknown[] | null;
  const val = Array.isArray(d) ? d.length : d?.count ?? d?.total ?? 0;
  return <KpiRenderer data={{ label: "Active Projects", value: val, color: "var(--op-accent)" }} isLoading={isLoading} error={error} />;
}
