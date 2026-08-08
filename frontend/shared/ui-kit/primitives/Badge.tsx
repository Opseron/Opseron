import React from "react";

type BadgeColor =
  | "gray" | "blue" | "green" | "yellow" | "red" | "purple" | "teal"
  | "primary" | "success" | "warning" | "danger" | "info"
  | "neutral" | "active" | "pending" | "closed" | "draft" | "open" | "new" | "won" | "lost" | "critical";

interface BadgeProps {
  color?: BadgeColor;
  children: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
  size?: "sm" | "md";
}

const colorClass: Record<BadgeColor, string> = {
  gray: "op-badge--gray",
  blue: "op-badge--blue",
  green: "op-badge--green",
  yellow: "op-badge--yellow",
  red: "op-badge--red",
  purple: "op-badge--purple",
  teal: "op-badge--teal",
  primary: "op-badge--primary",
  success: "op-badge--success",
  warning: "op-badge--warning",
  danger: "op-badge--danger",
  info: "op-badge--info",
  neutral: "op-badge--neutral",
  active: "op-badge--active",
  pending: "op-badge--pending",
  closed: "op-badge--closed",
  draft: "op-badge--draft",
  open: "op-badge--open",
  new: "op-badge--new",
  won: "op-badge--won",
  lost: "op-badge--lost",
  critical: "op-badge--critical",
};

export function Badge({ color = "gray", children, className, style, size = "md" }: BadgeProps) {
  const classes = [
    "op-badge",
    colorClass[color],
    size === "sm" ? "op-badge--sm" : "",
    className,
  ].filter(Boolean).join(" ");

  return (
    <span className={classes} style={style}>
      {children}
    </span>
  );
}
