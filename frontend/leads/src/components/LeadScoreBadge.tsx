import React, { useState } from "react";

export interface ScoreBreakdownItem {
  rule: string;
  points: number;
}

interface LeadScoreBadgeProps {
  score?: number | null;
  breakdown?: ScoreBreakdownItem[];
  size?: "sm" | "md";
}

export function LeadScoreBadge({ score, breakdown = [], size = "md" }: LeadScoreBadgeProps) {
  const [showTooltip, setShowTooltip] = useState(false);

  if (score == null) return null;

  const color =
    score >= 70 ? "var(--op-badge-green)"
    : score >= 40 ? "var(--op-badge-amber)"
    : "var(--op-badge-red)";

  const bg =
    score >= 70 ? "var(--op-success-bg)"
    : score >= 40 ? "var(--op-warning-bg)"
    : "var(--op-danger-bg)";

  const border =
    score >= 70 ? "var(--op-success-bg)"
    : score >= 40 ? "var(--op-warning-bg)"
    : "var(--op-danger-bg)";

  const label = score >= 70 ? "Hot" : score >= 40 ? "Warm" : "Cold";

  return (
    <span className="op-score-badge-component" onMouseEnter={() => setShowTooltip(true)} onMouseLeave={() => setShowTooltip(false)}>
      <span className={`op-score-badge-component__label op-score-badge-component__label--${size}`} style={{ background: bg, color, borderColor: border }}>
        SCORE {score}
        {breakdown.length > 0 && <span style={{ fontSize: "0.55rem", opacity: 0.7 }}>▾</span>}
      </span>

      {showTooltip && breakdown.length > 0 && (
        <div className="op-score-badge-component__tooltip">
          <div className="op-score-badge-component__tooltip-title">Score Breakdown — {label}</div>
          <div className="op-score-badge-component__tooltip-list">
            {breakdown.map((item, i) => (
              <div key={i} className="op-score-badge-component__tooltip-item">
                <span className="op-score-badge-component__tooltip-item-name">{item.rule}</span>
                <span className={`op-score-badge-component__tooltip-item-points ${item.points >= 0 ? "op-score-badge-component__tooltip-item-points--positive" : "op-score-badge-component__tooltip-item-points--negative"}`}>
                  {item.points >= 0 ? "+" : ""}{item.points}
                </span>
              </div>
            ))}
          </div>
          <div className="op-score-badge-component__tooltip-summary">
            <span>Total</span>
            <span style={{ color }}>{score}</span>
          </div>
        </div>
      )}
    </span>
  );
}