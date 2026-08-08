import React from "react";

interface SkeletonProps {
  width?: string | number;
  height?: string | number;
  borderRadius?: string;
  style?: React.CSSProperties;
}

export function Skeleton({ width = "100%", height = "1rem", borderRadius = "var(--op-radius-md)", style }: SkeletonProps) {
  return (
    <div
      className="op-skeleton"
      style={{ width, height, borderRadius, ...style }}
    />
  );
}

export function opShimmerKeyframes() {
  return `@keyframes op-shimmer { 0% { background-position: 200% 0; } 100% { background-position: -200% 0; } }`;
}
