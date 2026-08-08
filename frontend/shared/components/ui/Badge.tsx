import React from "react";

type BadgeColor =
  | "blue"
  | "green"
  | "yellow"
  | "orange"
  | "red"
  | "gray"
  | "purple"
  | "teal"
  | "primary"
  | "success"
  | "warning"
  | "danger"
  | "info"
  | "neutral"
  | "active"
  | "pending"
  | "closed"
  | "draft"
  | "open"
  | "new"
  | "won"
  | "lost"
  | "critical";

interface BadgeProps {
  color?: BadgeColor;
  children: React.ReactNode;
  className?: string;
}

export function Badge({ color = "gray", children, className = "" }: BadgeProps) {
  return (
    <span className={`op-badge op-badge--${color} ${className}`.trim().replace(/\s+/g, " ")}>
      {children}
    </span>
  );
}
