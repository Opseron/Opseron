import React, { useState } from "react";

export interface RiskFactor {
  name: string;
  impact: "high" | "medium" | "low" | string;
}

interface DealRiskBadgeProps {
  score?: number | null;
  factors?: RiskFactor[];
  size?: "sm" | "md";
}

export function DealRiskBadge({ score, factors = [], size = "md" }: DealRiskBadgeProps) {
  const [showTooltip, setShowTooltip] = useState(false);

  if (score == null) return null;

  const isHigh = score >= 70;
  const isMed  = score >= 40;

  const color  = isHigh ? "var(--op-badge-red)"  : isMed ? "var(--op-badge-amber)" : "var(--op-badge-green)";
  const bg     = isHigh ? "var(--op-danger-bg)"   : isMed ? "var(--op-warning-bg)"  : "var(--op-success-bg)";
  const border = isHigh ? "var(--op-danger-bg)"  : isMed ? "var(--op-warning-bg)" : "var(--op-success-bg)";
  const label  = isHigh ? "High Risk" : isMed ? "Medium Risk" : "Low Risk";
  const icon   = isHigh ? "HIGH" : isMed ? "MED" : "LOW";

  return (
    <span className="op-risk-badge" onMouseEnter={() => setShowTooltip(true)} onMouseLeave={() => setShowTooltip(false)}>
      <span className={`op-risk-badge__label op-risk-badge__label--${size}`} style={{ background: bg, color, borderColor: border }}>
        {icon} {score}
        <span style={{ fontWeight: 400, fontSize: size === "sm" ? "0.55rem" : "0.6rem" }}>{label}</span>
        {factors.length > 0 && <span style={{ fontSize: "0.55rem", opacity: 0.7 }}>▾</span>}
      </span>

      {showTooltip && factors.length > 0 && (
        <div className="op-risk-badge__tooltip">
          <div className="op-risk-badge__tooltip-title">Risk Factors</div>
          <div className="op-risk-badge__tooltip-list">
            {factors.map((f, i) => (
              <div key={i} className="op-risk-badge__tooltip-item">
                <span className="op-risk-badge__tooltip-item-name">{f.name}</span>
                <span className="op-risk-badge__tooltip-item-impact"
                  style={{
                    background: (IMPACT_COLORS[f.impact] ?? "var(--op-muted)") + "18",
                    color: IMPACT_COLORS[f.impact] ?? "var(--op-muted)",
                  }}>
                  {f.impact}
                </span>
              </div>
            ))}
          </div>
          <div className="op-risk-badge__tooltip-summary">
            <span>Risk Score</span>
            <span style={{ color }}>{score}/100</span>
          </div>
        </div>
      )}
    </span>
  );
}

const IMPACT_COLORS: Record<string, string> = {
  high:   "var(--op-danger)",
  medium: "var(--op-warning)",
  low:    "var(--op-success)",
};