import React from "react";
import { format } from "date-fns";

export interface StageEntry {
  stage: string;
  label?: string;
  enteredAt?: string | null;
}

interface StageProgressBarProps {
  stages: StageEntry[];
  currentStage: string;
  allStages?: string[];
}

const STAGE_COLORS: Record<string, string> = {
  prospect:      "var(--op-accent)",
  qualification: "var(--op-accent)",
  proposal:      "var(--op-warning)",
  negotiation:   "var(--op-chart-3)",
  closed_won:    "var(--op-success)",
  closed_lost:   "var(--op-danger)",
};

export function StageProgressBar({ stages, currentStage, allStages }: StageProgressBarProps) {
  const pipeline = allStages ?? [
    "prospect", "qualification", "proposal", "negotiation", "closed_won",
  ];

  const stageMap = new Map(stages.map(s => [s.stage, s]));
  const currentIdx = pipeline.indexOf(currentStage);

  return (
    <div className="op-stage-progress">
      {pipeline.map((stage, i) => {
        const entry = stageMap.get(stage);
        const isPast = i < currentIdx;
        const isCurrent = stage === currentStage;
        const color = STAGE_COLORS[stage] ?? "var(--op-accent)";
        const label = entry?.label ?? stage.replace(/_/g, " ").replace(/\b\w/g, c => c.toUpperCase());

        return (
          <div key={stage} className="op-stage-progress__item">
            {/* Connector lines */}
            {i > 0 && (
              <div className="op-stage-progress__connector op-stage-progress__connector--left"
                style={{ background: isPast || isCurrent ? color : "var(--op-gray-200)" }} />
            )}
            {i < pipeline.length - 1 && (
              <div className="op-stage-progress__connector op-stage-progress__connector--right"
                style={{ background: isPast ? color : "var(--op-gray-200)" }} />
            )}

            {/* Circle */}
            <div className="op-stage-progress__circle" style={{
              background: isPast || isCurrent ? color : "var(--op-gray-100)",
              borderColor: isPast || isCurrent ? color : "var(--op-gray-300)",
            }}>
              {isPast && (
                <svg width={12} height={12} viewBox="0 0 24 24" fill="none">
                  <path d="M5 13l4 4L19 7" stroke="var(--op-white)" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              )}
              {isCurrent && (
                <div style={{ width: 8, height: 8, borderRadius: "50%", background: "var(--op-white)" }} />
              )}
            </div>

            {/* Label */}
            <div className="op-stage-progress__label" style={{
              fontWeight: isCurrent ? "var(--op-font-bold)" : "var(--op-font-medium)",
              color: isCurrent ? color : isPast ? "var(--op-text)" : "var(--op-muted)",
            }}>
              {label}
            </div>

            {/* Timestamp */}
            {entry?.enteredAt && (
              <div className="op-stage-progress__timestamp">{format(new Date(entry.enteredAt), "MMM d")}</div>
            )}
          </div>
        );
      })}
    </div>
  );
}