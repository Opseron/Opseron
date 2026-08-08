import React from "react";
import { format, isPast, isToday } from "date-fns";
import { useTranslation } from "react-i18next";

interface NextActionCardProps {
  action?: string | null;
  reason?: string | null;
  dueDate?: string | null;
  isLoading?: boolean;
}

export function NextActionCard({ action, reason, dueDate, isLoading }: NextActionCardProps) {
  const { t } = useTranslation();

  if (isLoading) {
    return (
      <div className="op-next-action-card op-next-action-card--loading">
        <div className="op-skeleton-bar op-skeleton-bar--h4 op-mb-2" style={{ width: "40%" }} />
        <div className="op-skeleton-bar op-skeleton-bar--h4 op-mb-1_5" style={{ width: "80%" }} />
        <div className="op-skeleton-bar op-skeleton-bar--h4" style={{ width: "60%" }} />
      </div>
    );
  }

  if (!action) {
    return (
      <div className="op-next-action-card op-next-action-card--done">
        <div style={{ fontSize: "1.5rem", marginBottom: "var(--op-space-1)" }}>{t("status.done", "Done")}</div>
        {t("leads.nextAction.noPending", "No pending actions — deal is on track")}
      </div>
    );
  }

  const due = dueDate ? new Date(dueDate) : null;
  const isOverdue = due && isPast(due) && !isToday(due);
  const isDueToday = due && isToday(due);

  const urgencyColor = isOverdue
    ? "var(--op-badge-red)"
    : isDueToday
    ? "var(--op-badge-amber)"
    : "var(--op-accent)";

  const urgencyBg = isOverdue
    ? "var(--op-danger-bg)"
    : isDueToday
    ? "var(--op-warning-bg)"
    : "var(--op-info-bg)";

  const urgencyBorder = isOverdue
    ? "var(--op-danger-bg)"
    : isDueToday
    ? "var(--op-warning-bg)"
    : "var(--op-info-bg)";

  return (
    <div className="op-next-action-card" style={{ borderColor: urgencyBorder, background: urgencyBg }}>
      <div className="op-next-action-card__header">
        <span className="op-next-action-card__icon" style={{ fontSize: "1rem" }}>ACT</span>
        <span className="op-next-action-card__title" style={{ color: urgencyColor }}>
          {t("leads.nextAction.title", "Next Best Action")}
        </span>
      </div>

      <div className="op-next-action-card__action">{action}</div>

      {reason && (
        <div className="op-next-action-card__reason">{reason}</div>
      )}

      {due && (
        <div className="op-next-action-card__due" style={{ color: urgencyColor }}>
          <svg width={12} height={12} viewBox="0 0 24 24" fill="none" style={{ color: urgencyColor }}>
            <path d="M20 3h-1V1h-2v2H7V1H5v2H4c-1.1 0-2 .9-2 2v16c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm0 18H4V8h16v13z" fill="currentColor" />
          </svg>
          {isOverdue
            ? `${t("common.overdue", "Overdue")} · `
            : isDueToday
            ? `${t("common.dueToday", "Due today")} · `
            : `${t("common.due", "Due")} `}
          {format(due, "MMM d, yyyy")}
        </div>
      )}
    </div>
  );
}