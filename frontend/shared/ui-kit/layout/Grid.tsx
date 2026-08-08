import React from "react";

interface GridProps {
  children: React.ReactNode;
  columns?: number;
  gap?: "sm" | "md" | "lg";
  style?: React.CSSProperties;
}

const gapMap = {
  sm: "var(--op-space-2)",
  md: "var(--op-space-4)",
  lg: "var(--op-space-6)",
};

export function Grid({ children, columns = 2, gap = "md", style }: GridProps) {
  return (
    <div
      className={`op-grid op-grid--${columns}`}
      style={{ gap: gapMap[gap], ...style }}
    >
      {children}
    </div>
  );
}
