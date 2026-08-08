import React, { useState } from "react";

export interface EngagementBreakdown {
  emailOpens?: number;
  emailClicks?: number;
  meetingsAttended?: number;
  activityRecency?: number; // days since last activity
}

interface EngagementScoreBadgeProps {
  score: number;
  showBreakdown?: boolean;
  breakdown?: EngagementBreakdown;
}

function scoreColor(score: number): { bg: string; color: string; label: string } {
  if (score >= 70) return { bg: "var(--op-success-50, var(--op-success-bg))", color: "var(--op-success-700, var(--op-badge-green))", label: "High" };
  if (score >= 40) return { bg: "var(--op-warning-bg)", color: "var(--op-badge-amber)", label: "Medium" };
  return { bg: "var(--op-danger-50, var(--op-danger-bg))", color: "var(--op-danger-700, var(--op-badge-red))", label: "Low" };
}

export function EngagementScoreBadge({ score, showBreakdown = false, breakdown }: EngagementScoreBadgeProps) {
  const [tooltipVisible, setTooltipVisible] = useState(false);
  const { bg, color, label } = scoreColor(score);
  const hasBreakdown = showBreakdown && breakdown;

  return (
    <div
      style={{ position: "relative", display: "inline-flex" }}
      onMouseEnter={() => hasBreakdown && setTooltipVisible(true)}
      onMouseLeave={() => setTooltipVisible(false)}
    >
      <span style={{
        display: "inline-flex", alignItems: "center", gap: 6,
        padding: "3px 10px", borderRadius: "9999px",
        background: bg, color,
        fontSize: "0.8rem", fontWeight: 700,
        cursor: hasBreakdown ? "help" : "default",
        border: `1px solid ${color}30`,
        userSelect: "none",
      }}>
        <span style={{
          width: 8, height: 8, borderRadius: "50%",
          background: color, flexShrink: 0,
        }} />
        {score}
        <span style={{ fontSize: "0.7rem", fontWeight: 500, opacity: 0.8 }}>{label}</span>
      </span>

      {hasBreakdown && tooltipVisible && (
        <div style={{
          position: "absolute", bottom: "calc(100% + 6px)", left: "50%",
          transform: "translateX(-50%)",
          background: "var(--op-surface, #fff)",
          border: "1px solid var(--op-border, var(--op-gray-200))",
          borderRadius: 8, padding: "0.75rem",
          boxShadow: "0 4px 12px rgba(0,0,0,0.12)",
          zIndex: 50, minWidth: 180,
          pointerEvents: "none",
        }}>
          <div style={{ fontSize: "0.75rem", fontWeight: 700, marginBottom: 8, color: "var(--op-text, var(--op-text))" }}>
            Engagement Breakdown
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            {breakdown!.emailOpens != null && (
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.75rem" }}>
                <span style={{ color: "var(--op-text-muted, var(--op-muted))" }}>Email Opens</span>
                <span style={{ fontWeight: 600 }}>{breakdown!.emailOpens}</span>
              </div>
            )}
            {breakdown!.emailClicks != null && (
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.75rem" }}>
                <span style={{ color: "var(--op-text-muted, var(--op-muted))" }}>Email Clicks</span>
                <span style={{ fontWeight: 600 }}>{breakdown!.emailClicks}</span>
              </div>
            )}
            {breakdown!.meetingsAttended != null && (
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.75rem" }}>
                <span style={{ color: "var(--op-text-muted, var(--op-muted))" }}>Meetings</span>
                <span style={{ fontWeight: 600 }}>{breakdown!.meetingsAttended}</span>
              </div>
            )}
            {breakdown!.activityRecency != null && (
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.75rem" }}>
                <span style={{ color: "var(--op-text-muted, var(--op-muted))" }}>Last Activity</span>
                <span style={{ fontWeight: 600 }}>
                  {breakdown!.activityRecency === 0 ? "Today" : `${breakdown!.activityRecency}d ago`}
                </span>
              </div>
            )}
          </div>
          {/* Arrow */}
          <div style={{
            position: "absolute", bottom: -5, left: "50%", transform: "translateX(-50%) rotate(45deg)",
            width: 8, height: 8,
            background: "var(--op-surface, #fff)",
            border: "1px solid var(--op-border, var(--op-gray-200))",
            borderTop: "none", borderLeft: "none",
          }} />
        </div>
      )}
    </div>
  );
}
