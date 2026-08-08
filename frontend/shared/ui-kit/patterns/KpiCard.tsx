import React from "react";
import { TrendingUp, TrendingDown, Minus } from "lucide-react";

interface KpiCardProps {
  label: string;
  value: string | number;
  trend?: "up" | "down" | "neutral";
  trendValue?: string;
  icon?: React.ReactNode;
  style?: React.CSSProperties;
}

export function KpiCard({ label, value, trend, trendValue, icon, style }: KpiCardProps) {
  const trendIcons = {
    up: <TrendingUp size={14} />,
    down: <TrendingDown size={14} />,
    neutral: <Minus size={14} />,
  };

  return (
    <div className="op-kpi" style={style}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <span className="op-kpi__label">{label}</span>
        {icon && <span style={{ color: "var(--op-muted)" }}>{icon}</span>}
      </div>
      <div style={{ display: "flex", alignItems: "baseline", gap: "var(--op-space-2)" }}>
        <span className="op-kpi__value">{value}</span>
        {trend && trendValue && (
          <span className={`op-kpi__trend op-kpi__trend--${trend}`}>
            {trendIcons[trend]}
            {trendValue}
          </span>
        )}
      </div>
    </div>
  );
}
