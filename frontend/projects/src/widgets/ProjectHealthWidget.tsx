import React from "react";
import { DonutRenderer } from "@shared/components/widgets/DonutWidget";

interface HealthItem { status: string; count: number }
const STATUS_COLORS: Record<string, string> = {
  "on-track": "var(--op-success)", "at-risk": "var(--op-warning)", "off-track": "var(--op-danger)", completed: "var(--op-accent)" };

export function ProjectHealthWidget({ data, isLoading, error }: { data: unknown; isLoading: boolean; error: Error | null }) {
  const items = (Array.isArray(data) ? data : []) as HealthItem[];
  const total = items.reduce((s, d) => s + d.count, 0);
  return (
    <DonutRenderer
      data={{
        segments: items.map(d => ({
          label: d.status.replace(/-/g, " ").replace(/\b\w/g, c => c.toUpperCase()),
          value: d.count,
          color: STATUS_COLORS[d.status.toLowerCase()] ?? "var(--op-accent)" })),
        centerLabel: "Projects",
        centerValue: String(total) }}
      isLoading={isLoading}
      error={error}
    />
  );
}
