import React from "react";
import { KpiRenderer } from "@shared/components/widgets/KpiRenderer";

export function AvgQuoteValueWidget({ data, isLoading, error }: { data: unknown; isLoading: boolean; error: Error | null }) {
  const d = data as { avg?: number; value?: number } | null;
  const val = d?.avg ?? d?.value ?? 0;
  const fmt = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 1 }).format(val);
  return <KpiRenderer data={{ label: "Avg Quote Value", value: fmt, color: "var(--op-success)" }} isLoading={isLoading} error={error} />;
}
