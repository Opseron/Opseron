import React from "react";
import { KpiRenderer } from "@shared/components/widgets/KpiRenderer";

export function OpenQuotesWidget({ data, isLoading, error }: { data: unknown; isLoading: boolean; error: Error | null }) {
  const d = data as { count?: number } | null;
  return <KpiRenderer data={{ label: "Open Quotes", value: (d as { count?: number } | null)?.count ?? 0, color: "var(--op-accent)" }} isLoading={isLoading} error={error} />;
}
