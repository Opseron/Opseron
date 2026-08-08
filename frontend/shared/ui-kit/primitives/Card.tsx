import React from "react";

export interface CardProps {
  children: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
  padding?: "none" | "sm" | "md" | "lg";
  hover?: boolean;
}

const paddingClass: Record<string, string> = {
  none: "op-card--pad-none",
  sm: "op-card--pad-sm",
  md: "op-card--pad-md",
  lg: "op-card--pad-lg",
};

export function Card({ children, className, style, padding = "md", hover = false }: CardProps) {
  const classes = [
    "op-card",
    paddingClass[padding],
    hover ? "op-card--hover" : "",
    className,
  ].filter(Boolean).join(" ");

  return (
    <div className={classes} style={style}>
      {children}
    </div>
  );
}
