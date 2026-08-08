import React from "react";

export interface CardProps {
  children: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
  padding?: "none" | "sm" | "md" | "lg";
}

const paddingMap: Record<NonNullable<CardProps["padding"]>, string> = {
  none: "0",
  sm:   "var(--space-3)",
  md:   "var(--space-5)",
  lg:   "var(--space-8)" };

export function Card({ children, className = "", style, padding = "md" }: CardProps) {
  return (
    <div
      className={className}
      style={{
        background:   "var(--op-surface)",
        border:       "1px solid var(--op-border)",
        borderRadius: "var(--radius-card)",
        boxShadow:    "var(--op-shadow-card)",
        padding:      paddingMap[padding],
        ...style }}
    >
      {children}
    </div>
  );
}

export default Card;
