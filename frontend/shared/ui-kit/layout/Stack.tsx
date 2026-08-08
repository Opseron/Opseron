import React from "react";

interface StackProps {
  children: React.ReactNode;
  gap?: "xs" | "sm" | "md" | "lg" | "xl";
  style?: React.CSSProperties;
}

const gapMap = {
  xs: "var(--op-space-1)",
  sm: "var(--op-space-2)",
  md: "var(--op-space-4)",
  lg: "var(--op-space-6)",
  xl: "var(--op-space-8)",
};

export function Stack({ children, gap = "md", style }: StackProps) {
  return (
    <div className="op-stack" style={{ gap: gapMap[gap], ...style }}>
      {children}
    </div>
  );
}
