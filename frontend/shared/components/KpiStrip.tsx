import React from "react";
import { ModuleKpiCard } from "./ModuleKpiCard.js";

// ─── Types ────────────────────────────────────────────────────────────────────

export interface KpiMetric {
  label: string;
  value: string | number;
  trend?: {
    value: number;
    direction: "up" | "down";
    isPositive: boolean;
  };
  sparkline?: number[];
  color?: string;
}

export interface KpiStripProps {
  metrics: KpiMetric[];
  isLoading?: boolean;
}

// ─── KpiStrip ─────────────────────────────────────────────────────────────────

/**
 * Renders 4–6 metric cards in a responsive horizontal strip.
 * Wraps the existing ModuleKpiCard component.
 */
export function KpiStrip({ metrics, isLoading = false }: KpiStripProps) {
  const visible = metrics.slice(0, 6);
  const count = Math.min(visible.length || 4, 6);

  return (
    <div
      aria-label="Key performance indicators"
      style={{
        display: "grid",
        gridTemplateColumns: `repeat(${count}, 1fr)`,
        gap: 14,
        fontFamily: '"Inter","Salesforce Sans",system-ui,sans-serif' }}
    >
      {isLoading && visible.length === 0
        ? Array.from({ length: 4 }).map((_, i) => (
            <ModuleKpiCard key={i} label="" value="" isLoading />
          ))
        : visible.map((metric, i) => (
            <ModuleKpiCard
              key={i}
              label={metric.label}
              value={metric.value}
              trend={
                metric.trend
                  ? { value: metric.trend.value, direction: metric.trend.direction }
                  : undefined
              }
              color={metric.color}
              isLoading={isLoading && !metric.value}
            />
          ))}

      {/* Responsive overrides via inline style tag */}
      <style>{`
        @media (max-width: 1280px) {
          [data-kpi-strip] { grid-template-columns: repeat(3, 1fr) !important; }
        }
        @media (max-width: 1023px) {
          [data-kpi-strip] { grid-template-columns: repeat(2, 1fr) !important; }
        }
        @media (max-width: 639px) {
          [data-kpi-strip] { grid-template-columns: 1fr !important; }
        }
      `}</style>
    </div>
  );
}

export default KpiStrip;
