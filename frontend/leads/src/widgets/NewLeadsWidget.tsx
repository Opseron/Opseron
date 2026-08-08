import React from "react";
import { KpiRenderer } from "@shared/components/widgets/KpiRenderer";

export function NewLeadsWidget({ data, isLoading, error }: { data: unknown; isLoading: boolean; error: Error | null }) {
  const d = data as { count?: number; total?: number; growthRate?: number } | null;
  const count = d?.count ?? d?.total ?? 0;
  const growth = d?.growthRate ?? null;
  return (
    <KpiRenderer
      data={{
        label: "New Leads This Month",
        value: count.toLocaleString(),
        ...(growth !== null ? { trend: { value: Math.abs(growth), direction: growth >= 0 ? "up" : "down" } } : {}),
        color: "var(--op-accent)" }}
      isLoading={isLoading}
      error={error}
    />
  );
}
