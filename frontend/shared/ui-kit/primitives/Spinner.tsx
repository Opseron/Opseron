import React from "react";

interface SpinnerProps {
  size?: "sm" | "md" | "lg";
  color?: string;
}

export function Spinner({ size = "md", color = "var(--op-accent)" }: SpinnerProps) {
  return (
    <span
      className={`op-spinner op-spinner--${size}`}
      style={{ borderTopColor: color }}
    />
  );
}

export function opSpinKeyframes() {
  return `@keyframes op-spin { to { transform: rotate(360deg); } }`;
}
