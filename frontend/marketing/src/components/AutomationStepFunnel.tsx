import React from "react";

export interface FunnelStep {
  step: string;
  count: number;
}

interface Props {
  steps: FunnelStep[];
}

export default function AutomationStepFunnel({ steps }: Props) {
  if (!steps || steps.length === 0) {
    return (
      <div className="op-empty-state" style={{ padding: "32px 0" }}>
        <div className="op-empty-state__icon">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="var(--op-accent)" strokeWidth="1.5">
            <path d="M22 3H2l8 9.46V19l4 2v-8.54L22 3z" />
          </svg>
        </div>
        <div className="op-empty-state__title">No funnel data</div>
        <div className="op-empty-state__description">No step data available for this workflow.</div>
      </div>
    );
  }

  const maxCount = steps[0]?.count ?? 1;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      {steps.map((s, i) => {
        const pct = maxCount > 0 ? Math.round((s.count / maxCount) * 100) : 0;
        const dropOff = i > 0 && steps[i - 1].count > 0
          ? Math.round(((steps[i - 1].count - s.count) / steps[i - 1].count) * 100)
          : null;

        return (
          <div key={i}>
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 5, fontSize: 13 }}>
              <span style={{ fontWeight: 600, color: "var(--op-text)", maxWidth: "55%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {s.step}
              </span>
              <span style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 12 }}>
                {dropOff !== null && (
                  <span style={{ color: "var(--op-danger, var(--op-danger))", fontSize: 11 }}>
                    ↓ {dropOff}% drop-off
                  </span>
                )}
                <span style={{ fontWeight: 700, color: "var(--op-text)" }}>
                  {s.count.toLocaleString()}
                </span>
                <span style={{ color: "var(--op-muted)", minWidth: 36, textAlign: "right" }}>
                  {pct}%
                </span>
              </span>
            </div>
            <div style={{ height: 12, background: "var(--op-border)", borderRadius: 6, overflow: "hidden" }}>
              <div
                style={{
                  height: "100%",
                  width: `${pct}%`,
                  background: i === 0
                    ? "var(--op-accent, var(--op-accent))"
                    : `hsl(${210 - i * 15}, ${70 - i * 5}%, ${45 + i * 3}%)`,
                  borderRadius: 6,
                  transition: "width 0.5s ease",
                }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}