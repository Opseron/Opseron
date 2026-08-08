import React from "react";
import { KpiCard } from "./KpiCard";

interface KpiItem {
  label: string;
  value: string | number;
  trend?: "up" | "down" | "neutral";
  trendValue?: string;
  icon?: React.ReactNode;
}

interface KpiStripProps {
  items: KpiItem[];
  columns?: number;
}

export function KpiStrip({ items, columns }: KpiStripProps) {
  return (
    <div
      className="op-kpi-strip"
      style={{ gridTemplateColumns: `repeat(${columns ?? Math.min(items.length, 4)}, 1fr)` }}
    >
      {items.map((item) => (
        <KpiCard key={item.label} {...item} />
      ))}
    </div>
  );
}
