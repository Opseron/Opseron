import React from "react";
import { useParams } from "react-router-dom";
import { format } from "date-fns";
import api from "@shared/lib/apiClient";

const HR_BASE = "/api/hr";

interface PerformanceReview {
  id: string;
  reviewPeriod: string;
  overallRating?: number | null;
  status: string;
  comments?: string | null;
  reviewerCount: number;
  assignmentCount: number;
  periodStart?: string | null;
  periodEnd?: string | null;
  createdAt: string;
}

interface Goal {
  id: string;
  title: string;
  category?: string | null;
  description?: string | null;
  metric?: string | null;
  targetValue?: string | null;
  currentValue?: string | null;
  status: string;
  dueDate?: string | null;
}

const REVIEW_STATUS_BADGE: Record<string, string> = {
  draft: "op-badge--neutral",
  submitted: "op-badge--info",
  acknowledged: "op-badge--success",
};

const GOAL_STATUS_BADGE: Record<string, string> = {
  open: "op-badge--neutral",
  in_progress: "op-badge--info",
  achieved: "op-badge--success",
  missed: "op-badge--danger",
  cancelled: "op-badge--neutral",
};

function ratingLabel(rating: number | null | undefined): string {
  if (rating === null || rating === undefined) return "Unrated";
  return `${rating} / 5`;
}

function ratingBadge(rating: number | null | undefined): string {
  if (rating === null || rating === undefined) return "op-badge--neutral";
  if (rating >= 4) return "op-badge--success";
  if (rating === 3) return "op-badge--info";
  return "op-badge--danger";
}

function fmtDate(value: string | null | undefined): string | null {
  if (!value) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return format(d, "MMM d, yyyy");
}

export default function EmployeePerformance() {
  const { id } = useParams<{ id: string }>();
  const [reviews, setReviews] = React.useState<PerformanceReview[]>([]);
  const [goals, setGoals] = React.useState<Goal[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState(false);

  React.useEffect(() => {
    if (!id) return;
    setLoading(true);
    Promise.all([
      api.get(`${HR_BASE}/employees/${id}/performance-reviews`).then(r => r.data),
      api.get(`${HR_BASE}/goals`, { params: { employeeId: id } }).then(r => r.data),
    ])
      .then(([reviewData, goalData]) => {
        setReviews(Array.isArray(reviewData) ? reviewData : []);
        setGoals(Array.isArray(goalData) ? goalData : []);
        setError(false);
      })
      .catch(() => setError(true))
      .finally(() => setLoading(false));
  }, [id]);

  if (loading) return <div className="op-spinner" style={{ margin: "2rem auto" }} />;
  if (error) return <div className="op-alert op-alert--danger">Failed to load performance data.</div>;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "var(--op-space-5)" }}>
      {/* Reviews */}
      <div className="op-section-card">
        <div className="op-section-card__header"><span className="op-section-card__title">Performance Reviews</span></div>
        <div className="op-section-card__body">
          {reviews.length === 0 ? (
            <div style={{ textAlign: "center", padding: "var(--op-space-8)", color: "var(--op-muted)" }}>
              No performance reviews found.
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: "var(--op-space-3)" }}>
              {reviews.map(review => {
                const periodLabel = [fmtDate(review.periodStart), fmtDate(review.periodEnd)]
                  .filter(Boolean)
                  .join(" → ");
                return (
                  <div key={review.id} className="op-section-card" style={{ padding: "var(--op-space-4)" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: "var(--op-space-2)", flexWrap: "wrap" }}>
                          <span style={{ fontWeight: 600 }}>{review.reviewPeriod}</span>
                          <span className={`op-badge ${REVIEW_STATUS_BADGE[review.status] ?? "op-badge--neutral"}`}>
                            {review.status.replace(/_/g, " ")}
                          </span>
                        </div>
                        <div style={{ fontSize: "var(--op-text-sm)", color: "var(--op-secondary)", marginTop: "var(--op-space-1)" }}>
                          {fmtDate(review.createdAt) ?? "—"}
                          {periodLabel && ` · ${periodLabel}`}
                          {(review.reviewerCount > 0 || review.assignmentCount > 0) && (
                            <span> · {review.reviewerCount} reviewer{review.reviewerCount !== 1 ? "s" : ""} ({review.assignmentCount} assignments)</span>
                          )}
                        </div>
                        {review.comments && (
                          <div style={{ fontSize: "var(--op-text-sm)", color: "var(--op-muted)", marginTop: "var(--op-space-2)", fontStyle: "italic" }}>
                            &quot;{review.comments}&quot;
                          </div>
                        )}
                      </div>
                      <span className={`op-badge ${ratingBadge(review.overallRating)}`}>
                        {ratingLabel(review.overallRating)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Goals */}
      <div className="op-section-card">
        <div className="op-section-card__header"><span className="op-section-card__title">Goals</span></div>
        <div className="op-section-card__body">
          {goals.length === 0 ? (
            <div style={{ textAlign: "center", padding: "var(--op-space-8)", color: "var(--op-muted)" }}>
              No goals found.
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: "var(--op-space-3)" }}>
              {goals.map(goal => {
                const progress = goal.targetValue && goal.currentValue
                  ? `${goal.currentValue} / ${goal.targetValue}${goal.metric ? ` ${goal.metric}` : ""}`
                  : null;
                return (
                  <div key={goal.id} className="op-section-card" style={{ padding: "var(--op-space-4)" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: "var(--op-space-2)", flexWrap: "wrap" }}>
                          <span style={{ fontWeight: 600 }}>{goal.title}</span>
                          {goal.category && (
                            <span className="op-badge op-badge--neutral" style={{ textTransform: "capitalize" }}>
                              {goal.category.replace(/_/g, " ")}
                            </span>
                          )}
                          <span className={`op-badge ${GOAL_STATUS_BADGE[goal.status] ?? "op-badge--neutral"}`}>
                            {goal.status.replace(/_/g, " ")}
                          </span>
                        </div>
                        {goal.description && (
                          <div style={{ fontSize: "var(--op-text-sm)", color: "var(--op-muted)", marginTop: "var(--op-space-1)" }}>
                            {goal.description}
                          </div>
                        )}
                        <div style={{ fontSize: "var(--op-text-xs)", color: "var(--op-secondary)", marginTop: "var(--op-space-1)" }}>
                          {progress && <span>{progress}</span>}
                          {progress && goal.dueDate && <span> · </span>}
                          {goal.dueDate && <span>Due {fmtDate(goal.dueDate)}</span>}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
