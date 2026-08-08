import React from "react";
import { BarChartRenderer } from "@shared/components/widgets/BarChartWidget";

interface PriorityBar { label: string; value: number; color: string }
interface PriorityItem { priority: string; count: number }

const PRIORITY_COLORS: Record<string, string> = {
  critical: "var(--op-danger)", high: "var(--op-warning)", medium: "var(--op-accent)", low: "var(--op-success)" };

export function TicketsByPriorityWidget({ data, isLoading, error }: { data: unknown; isLoading: boolean; error: Error | null }) {
  const bars = (data as { bars?: PriorityBar[] } | undefined)?.bars;
  const list: Array<{ label: string; value: number; color: string }> = Array.isArray(bars)
    ? bars.map(b => ({ label: b.label, value: b.value, color: b.color }))
    : (Array.isArray(data) ? (data as PriorityItem[]).map(p => ({
        label: p.priority.charAt(0).toUpperCase() + p.priority.slice(1),
        value: p.count,
        color: PRIORITY_COLORS[p.priority.toLowerCase()] ?? "var(--op-accent)",
      })) : []);
  return (
    <BarChartRenderer
      data={{ bars: list, multiColor: true }}
      isLoading={isLoading}
      error={error}
    />
  );
}
