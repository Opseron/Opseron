import React from "react";
import { useParams } from "react-router-dom";
import { useOpportunityActivities, useOpportunityStageHistory, useUpdateActivityOutcome, useEntityComments, useAddComment } from "../../hooks";
import { ActivityTimeline } from "../../components/ActivityTimeline";
import type { ActivityItem, ActivityOutcome } from "../../components/ActivityTimeline";
import { format } from "date-fns";

const STAGE_LABELS: Record<string, string> = {
  prospect:      "Prospect",
  qualification: "Qualification",
  proposal:      "Proposal",
  negotiation:   "Negotiation",
  closed_won:    "Closed Won",
  closed_lost:   "Closed Lost",
};

const STAGE_COLORS: Record<string, string> = {
  prospect:      "var(--op-muted)",
  qualification: "var(--op-accent)",
  proposal:      "var(--op-warning)",
  negotiation:   "var(--op-chart-3)",
  closed_won:    "var(--op-success)",
  closed_lost:   "var(--op-danger)",
};

export default function OpportunityActivities() {
  const { id } = useParams<{ id: string }>();
  const idSafe = id ?? "";

  const { data: activitiesRaw = [], isLoading: activitiesLoading } = useOpportunityActivities(idSafe);
  const { data: stageHistoryRaw = [] } = useOpportunityStageHistory(idSafe);
  const { data: commentsData } = useEntityComments("opportunity", idSafe);
  const addComment = useAddComment("opportunity", idSafe);
  const updateOutcome = useUpdateActivityOutcome();

  const activities = Array.isArray(activitiesRaw) ? activitiesRaw : [];
  const stageHistory = Array.isArray(stageHistoryRaw) ? stageHistoryRaw : [];
  const commentsAny = commentsData as
    | Record<string, unknown>[]
    | { comments?: Record<string, unknown>[]; data?: Record<string, unknown>[]; items?: Record<string, unknown>[] }
    | undefined;
  const comments: Record<string, unknown>[] = Array.isArray(commentsAny)
    ? commentsAny
    : (commentsAny?.items ?? commentsAny?.comments ?? commentsAny?.data ?? []);

  // If activities endpoint returns data, show full timeline; otherwise fall back to stage history
  const hasActivities = activities.length > 0;

  const timelineItems: ActivityItem[] = [
    ...activities.map((a: Record<string, unknown>, i: number) => ({
      id: String(a.id ?? `activity-${i}`),
      type: (a.type ?? "note") as ActivityItem["type"],
      title: a.title as string | undefined,
      description: a.description as string | undefined,
      authorName: (a.authorName ?? a.createdByName) as string | undefined,
      outcome: a.outcome as ActivityItem["outcome"],
      outcomeNotes: a.outcomeNotes as string | undefined,
      createdAt: String(a.createdAt ?? a.date ?? ""),
      dueDate: a.dueDate as string | undefined,
      isOverdue: a.isOverdue as boolean | undefined,
    })),
    ...comments.map((c: Record<string, unknown>, i: number) => ({
      id: String(c.id ?? `comment-${i}`),
      type: "comment" as const,
      content: String(c.content ?? ""),
      authorName: String(c.authorName ?? c.author ?? "User"),
      createdAt: String(c.createdAt ?? ""),
    })),
  ].sort((a, b) => {
    const da = a.createdAt ? new Date(a.createdAt).getTime() : 0;
    const db = b.createdAt ? new Date(b.createdAt).getTime() : 0;
    return db - da;
  });

  function handleLogOutcome(activityId: string, outcome: ActivityOutcome, notes: string) {
    updateOutcome.mutate({ activityId, outcome, notes });
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-4)" }}>
      <div className="op-section-card">
        <div className="op-section-card__header">
          <span className="op-section-card__title">Activity Timeline</span>
        </div>
        <div className="op-section-card__body">
          <ActivityTimeline
            items={timelineItems}
            isLoading={activitiesLoading}
            onLogOutcome={handleLogOutcome}
            onAddComment={(text) => addComment.mutateAsync(text)}
            isAddingComment={addComment.isPending}
          />
        </div>
      </div>

      {/* Stage history fallback / supplemental panel */}
      {!hasActivities && stageHistory.length > 0 && (
        <div className="op-section-card">
          <div className="op-section-card__header">
            <span className="op-section-card__title">Stage History</span>
          </div>
          <div className="op-section-card__body">
            <div style={{ position: "relative" }}>
              <div style={{ position: "absolute", left: 15, top: 0, bottom: 0, width: 2, background: "var(--op-border)" }} />
              <div style={{ display: "flex", flexDirection: "column", gap: 0 }}>
                {stageHistory.map((entry: Record<string, unknown>, i: number) => {
                  const stage = String(entry.stage ?? "");
                  const color = STAGE_COLORS[stage] ?? "var(--op-muted)";
                  const label = STAGE_LABELS[stage] ?? stage.replace(/_/g, " ");
                  const changedAtRaw = entry.enteredAt ?? entry.changedAt;
                  const changedAt = changedAtRaw ? String(changedAtRaw) : "";

                  return (
                    <div key={i} style={{ display: "flex", gap: "var(--space-3)", padding: "var(--space-3) 0", position: "relative" }}>
                      <div style={{
                        width: 32, height: 32, borderRadius: "50%",
                        background: color + "18", border: `2px solid ${color}44`,
                        display: "flex", alignItems: "center", justifyContent: "center",
                        fontSize: "0.85rem", flexShrink: 0, zIndex: 1, position: "relative",
                      }}>
                        →
                      </div>
                      <div style={{ flex: 1, paddingTop: 4 }}>
                        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                          <span style={{
                            display: "inline-flex", alignItems: "center", gap: 4,
                            padding: "2px 8px", borderRadius: "var(--radius-full)",
                            background: color + "18", color,
                            fontSize: "0.75rem", fontWeight: 600,
                          }}>
                            <span style={{ width: 6, height: 6, borderRadius: "50%", background: color }} />
                            {label}
                          </span>
                          {Boolean(changedAt) && (
                            <span style={{ fontSize: "0.7rem", color: "var(--op-muted)" }}>
                              {format(new Date(changedAt), "MMM d, yyyy")}
                            </span>
                          )}
                        </div>
                        {Boolean(entry.changedBy) && (
                          <div style={{ fontSize: "0.75rem", color: "var(--op-muted)", marginTop: 2 }}>
                            by {String(entry.changedBy)}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
