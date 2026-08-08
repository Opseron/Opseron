import React, { useState } from "react";
import { formatDistanceToNow, format } from "date-fns";
import { useTranslation } from "react-i18next";

export type ActivityType = "call" | "email" | "meeting" | "task" | "note" | "demo" | "stage_change" | "comment";
export type ActivityOutcome = "reached" | "voicemail" | "no_answer" | "completed" | "cancelled" | "rescheduled";

export interface ActivityItem {
  id: string;
  type: ActivityType;
  title?: string;
  description?: string;
  content?: string;
  authorName?: string;
  author?: string;
  outcome?: ActivityOutcome | null;
  outcomeNotes?: string | null;
  createdAt: string;
  dueDate?: string | null;
  isOverdue?: boolean;
}

interface ActivityTimelineProps {
  items: ActivityItem[];
  isLoading?: boolean;
  onLogOutcome?: (activityId: string, outcome: ActivityOutcome, notes: string) => void;
  onAddComment?: (text: string) => void;
  isAddingComment?: boolean;
}

const TYPE_ICONS: Record<ActivityType, string> = {
  call: "CLL",
  email: "EML",
  meeting: "MTG",
  task: "TSK",
  note: "NTE",
  demo: "DEM",
  stage_change: "→",
  comment: "CMT",
};

const TYPE_COLORS: Record<ActivityType, string> = {
  call: "var(--op-accent)",
  email: "var(--op-badge-purple)",
  meeting: "var(--op-success)",
  task: "var(--op-warning)",
  note: "var(--op-muted)",
  demo: "var(--op-danger)",
  stage_change: "var(--op-accent)",
  comment: "var(--op-secondary)",
};

const OUTCOME_LABELS: Record<ActivityOutcome, string> = {
  reached: "Reached",
  voicemail: "Left Voicemail",
  no_answer: "No Answer",
  completed: "Completed",
  cancelled: "Cancelled",
  rescheduled: "Rescheduled",
};

const OUTCOME_COLORS: Record<ActivityOutcome, string> = {
  reached: "var(--op-success)",
  voicemail: "var(--op-warning)",
  no_answer: "var(--op-danger)",
  completed: "var(--op-success)",
  cancelled: "var(--op-danger)",
  rescheduled: "var(--op-warning)",
};

function OutcomeDialog({
  activityId,
  activityType,
  onSave,
  onClose,
}: {
  activityId: string;
  activityType: ActivityType;
  onSave: (id: string, outcome: ActivityOutcome, notes: string) => void;
  onClose: () => void;
}) {
  const [outcome, setOutcome] = useState<ActivityOutcome>("completed");
  const [notes, setNotes] = useState("");

  const outcomeOptions: ActivityOutcome[] =
    activityType === "call"
      ? ["reached", "voicemail", "no_answer", "rescheduled"]
      : activityType === "meeting" || activityType === "demo"
      ? ["completed", "cancelled", "rescheduled"]
      : ["completed", "cancelled"];

  return (
    <div className="op-backdrop" onClick={onClose}>
      <div className="op-modal" onClick={e => e.stopPropagation()}>
        <div className="op-text-lg op-font-bold op-mb-4">Log Outcome</div>
        <div className="op-form-group op-mb-3">
          <label className="op-form-label">Outcome</label>
          <select className="op-input" value={outcome} onChange={e => setOutcome(e.target.value as ActivityOutcome)}>
            {outcomeOptions.map(o => (
              <option key={o} value={o}>{OUTCOME_LABELS[o]}</option>
            ))}
          </select>
        </div>
        <div className="op-form-group op-mb-4">
          <label className="op-form-label">Notes (optional)</label>
          <textarea className="op-input" rows={2} value={notes}
            onChange={e => setNotes(e.target.value)}
            placeholder="Add any notes about this activity…" />
        </div>
        <div className="op-flex-gap-2" style={{ justifyContent: "flex-end" }}>
          <button className="op-btn op-btn--ghost op-btn--sm" onClick={onClose}>Cancel</button>
          <button className="op-btn op-btn--primary op-btn--sm" onClick={() => { onSave(activityId, outcome, notes); onClose(); }}>
            Save Outcome
          </button>
        </div>
      </div>
    </div>
  );
}

function SkeletonItem() {
  return (
    <div className="op-flex-gap-3 op-py-3">
      <div className="op-w-8 op-h-8 op-rounded-full op-bg-elevated op-flex-shrink-0" />
      <div className="op-flex-1">
        <div className="op-skeleton-bar op-skeleton-bar--h4" style={{ width: "40%" }} />
        <div className="op-skeleton-bar op-skeleton-bar--h4 op-mt-1" style={{ width: "70%" }} />
      </div>
    </div>
  );
}

export function ActivityTimeline({
  items,
  isLoading,
  onLogOutcome,
  onAddComment,
  isAddingComment,
}: ActivityTimelineProps) {
  const { t } = useTranslation();
  const [comment, setComment] = useState("");
  const [outcomeDialog, setOutcomeDialog] = useState<{ id: string; type: ActivityType } | null>(null);

  function handleComment(e: React.FormEvent) {
    e.preventDefault();
    if (!comment.trim() || !onAddComment) return;
    onAddComment(comment.trim());
    setComment("");
  }

  return (
    <div>
      {/* Add comment form */}
      {onAddComment && (
        <form onSubmit={handleComment} className="op-mb-5">
          <textarea
            className="op-input op-mb-2"
            rows={2}
            placeholder="Add a comment or note…"
            value={comment}
            onChange={e => setComment(e.target.value)}
          />
          <div className="op-flex-between" style={{ justifyContent: "flex-end" }}>
            <button
              type="submit"
              className="op-btn op-btn--primary op-btn--sm"
              disabled={isAddingComment || !comment.trim()}
            >
              {isAddingComment ? "Posting…" : "Post Comment"}
            </button>
          </div>
        </form>
      )}

      {/* Timeline */}
      {isLoading ? (
        <div className="op-skeleton-stack">
          {[1, 2, 3].map(i => <SkeletonItem key={i} />)}
        </div>
      ) : items.length === 0 ? (
        <div className="op-empty-state">
          <div className="op-empty-state__icon">
            <div style={{ fontSize: "2rem" }}>ACT</div>
          </div>
          <div className="op-empty-state__title">{t("common.noActivityYet", "No activity yet")}</div>
          <div className="op-empty-state__hint">{t("leads.activityAppearHere", "Calls, emails, meetings, and notes will appear here.")}</div>
        </div>
      ) : (
        <div className="op-activity-timeline">
          {items.map((item, idx) => {
            const color = TYPE_COLORS[item.type] ?? "var(--op-muted)";
            const icon = TYPE_ICONS[item.type] ?? "•";
            const author = item.authorName ?? item.author ?? "System";
            const hasOutcomeAction = onLogOutcome && !item.outcome &&
              ["call", "meeting", "demo", "task"].includes(item.type);

            return (
              <div key={item.id ?? idx} className="op-activity-item" style={{ "--op-activity-color": color } as React.CSSProperties}>
                <div className="op-activity-item__icon" style={{ background: color + "18", borderColor: color + "44" }}>
                  {icon}
                </div>
                <div className="op-activity-item__content">
                  <div className="op-flex-between op-gap-2">
                    <div>
                      <span className="op-font-semibold op-text-sm op-text-primary">{author}</span>
                      {item.title && (
                        <span className="op-text-sm op-text-tertiary op-ml-1">— {item.title}</span>
                      )}
                    </div>
                    <div className="op-flex-gap-2 op-flex-shrink-0">
                      {item.outcome && (
                        <span className="op-badge op-badge--outline" style={{
                          background: (OUTCOME_COLORS[item.outcome] ?? "var(--op-muted)") + "18",
                          color: OUTCOME_COLORS[item.outcome] ?? "var(--op-muted)",
                          borderColor: (OUTCOME_COLORS[item.outcome] ?? "var(--op-muted)") + "44",
                          fontSize: "0.65rem",
                          padding: "1px 6px",
                        }}>
                          {OUTCOME_LABELS[item.outcome]}
                        </span>
                      )}
                      {hasOutcomeAction && (
                        <button
                          className="op-btn op-btn--ghost op-btn--sm"
                          style={{ fontSize: "0.7rem", padding: "2px 8px" }}
                          onClick={() => setOutcomeDialog({ id: item.id, type: item.type })}
                        >
                          Log Outcome
                        </button>
                      )}
                      <span className="op-text-2xs op-text-tertiary op-whitespace-nowrap">
                        {item.createdAt
                          ? formatDistanceToNow(new Date(item.createdAt), { addSuffix: true })
                          : ""}
                      </span>
                    </div>
                  </div>

                  {(item.description ?? item.content) && (
                    <p className="op-text-sm op-text-secondary op-mt-1 op-leading-relaxed">
                      {item.description ?? item.content}
                    </p>
                  )}

                  {item.outcomeNotes && (
                    <p className="op-text-xs op-text-tertiary op-mt-1 op-italic">
                      {item.outcomeNotes}
                    </p>
                  )}

                  {item.dueDate && (
                    <p className="op-text-2xs op-mt-1" style={{ color: item.isOverdue ? "var(--op-badge-red)" : "var(--op-muted)" }}>
                      {item.isOverdue ? "Overdue · " : "Due: "}
                      {format(new Date(item.dueDate), "MMM d, yyyy")}
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Outcome dialog */}
      {outcomeDialog && onLogOutcome && (
        <OutcomeDialog
          activityId={outcomeDialog.id}
          activityType={outcomeDialog.type}
          onSave={onLogOutcome}
          onClose={() => setOutcomeDialog(null)}
        />
      )}
    </div>
  );
}