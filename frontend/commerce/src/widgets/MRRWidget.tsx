import React from "react";
import { KpiRenderer } from "@shared/components/widgets/KpiRenderer";

export function MRRWidget({ data, isLoading, error }: { data: unknown; isLoading: boolean; error: Error | null }) {
  const d = data as { mrr?: number; currency?: string; growthRate?: number } | null;
  const mrr = d?.mrr ?? 0;
  const growth = d?.growthRate ?? null;
  const fmt = new Intl.NumberFormat("en-US", { style: "currency", currency: d?.currency ?? "USD", notation: "compact", maximumFractionDigits: 1 }).format(mrr);
  return (
    <KpiRenderer
      data={{
        label: "Monthly Recurring Revenue",
        value: fmt,
        ...(growth !== null ? { trend: { value: Math.abs(growth), direction: growth >= 0 ? "up" : "down" } } : {}),
        color: "var(--op-success)" }}
      isLoading={isLoading}
      error={error}
    />
  );
}
