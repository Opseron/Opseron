import React from "react";

interface InlineProps {
  children: React.ReactNode;
  gap?: "xs" | "sm" | "md" | "lg" | "xl";
  align?: "start" | "center" | "end" | "stretch";
  wrap?: boolean;
  style?: React.CSSProperties;
}

const gapMap = {
  xs: "var(--op-space-1)",
  sm: "var(--op-space-2)",
  md: "var(--op-space-4)",
  lg: "var(--op-space-6)",
  xl: "var(--op-space-8)",
};

export function Inline({ children, gap = "sm", align = "center", wrap = true, style }: InlineProps) {
  return (
    <div
      className={`op-inline op-inline--${wrap ? "wrap" : "nowrap"} op-inline--align-${align}`}
      style={{ gap: gapMap[gap], ...style }}
    >
      {children}
    </div>
  );
}
