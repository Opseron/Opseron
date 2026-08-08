import React from "react";

export type BadgeStatus =
  | "critical"
  | "open"
  | "closed"
  | "pending"
  | "active"
  | "draft"
  | "approved"
  | "rejected"
  | "in-progress"
  | "on-hold"
  | "won"
  | "lost"
  | "new"
  | "success"
  | "warning"
  | "danger"
  | "info";

export interface StatusBadgeProps {
  status: BadgeStatus | string;
  size?: "sm" | "md";
}

/** Maps status strings to the badge CSS class defined in components.css */
const STATUS_CLASS_MAP: Record<string, string> = {
  critical:    "op-badge--critical",
  open:        "op-badge--open",
  closed:      "op-badge--closed",
  pending:     "op-badge--pending",
  active:      "op-badge--active",
  draft:       "op-badge--draft",
  approved:    "op-badge--success",
  rejected:    "op-badge--danger",
  "in-progress": "op-badge--info",
  "on-hold":   "op-badge--neutral",
  won:         "op-badge--won",
  lost:        "op-badge--lost",
  new:         "op-badge--new",
  success:     "op-badge--success",
  warning:     "op-badge--warning",
  danger:      "op-badge--danger",
  info:        "op-badge--info" };

const SIZE_STYLE: Record<NonNullable<StatusBadgeProps["size"]>, React.CSSProperties> = {
  sm: { fontSize: "0.6875rem", padding: "0.125rem 0.5rem" },
  md: {} };

export function StatusBadge({ status, size = "md" }: StatusBadgeProps) {
  const colorClass = STATUS_CLASS_MAP[status?.toLowerCase()] ?? "op-badge--neutral";
  return (
    <span
      className={`op-badge ${colorClass}`}
      style={SIZE_STYLE[size]}
    >
      {status}
    </span>
  );
}

export default StatusBadge;
