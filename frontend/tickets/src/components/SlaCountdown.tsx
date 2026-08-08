import React, { useState, useEffect } from "react";

interface SlaCountdownProps {
  deadline: Date | string;
  createdAt: Date | string;
}

function formatRemaining(ms: number): string {
  if (ms <= 0) return "Breached";
  const totalSeconds = Math.floor(ms / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);

  if (days > 0) return `${days}d ${hours}h remaining`;
  if (hours > 0) return `${hours}h ${minutes}m remaining`;
  return `${minutes}m remaining`;
}

/**
 * SlaCountdown — shows remaining time until SLA deadline.
 * - Yellow (warning) when elapsed >= 50%
 * - Red (danger) when elapsed >= 90% or breached
 */
export default function SlaCountdown({ deadline, createdAt }: SlaCountdownProps) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(interval);
  }, []);

  const deadlineMs = new Date(deadline).getTime();
  const createdMs = new Date(createdAt).getTime();
  const totalMs = deadlineMs - createdMs;
  const elapsedMs = now - createdMs;
  const remainingMs = deadlineMs - now;

  const elapsedPct = totalMs > 0 ? (elapsedMs / totalMs) * 100 : 100;
  const isBreached = remainingMs <= 0;
  const isDanger = isBreached || elapsedPct >= 90;
  const isWarning = !isDanger && elapsedPct >= 50;

  const color = isDanger ? "var(--op-danger)" : isWarning ? "var(--op-warning)" : "var(--op-success)";
  const bgColor = isDanger ? "var(--op-danger-bg)" : isWarning ? "var(--op-warning-bg)" : "var(--op-accent-lt)";
  const label = formatRemaining(remainingMs);

  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: "0.375rem",
        padding: "0.25rem 0.625rem",
        borderRadius: 12,
        background: bgColor,
        color,
        fontSize: "0.78rem",
        fontWeight: 600,
        whiteSpace: "nowrap",
      }}
      title={`SLA deadline: ${new Date(deadline).toLocaleString()}`}
    >
      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
          d="M11.99 2C6.47 2 2 6.48 2 12s4.47 10 9.99 10C17.52 22 22 17.52 22 12S17.52 2 11.99 2zM12 20c-4.42 0-8-3.58-8-8s3.58-8 8-8 8 3.58 8 8-3.58 8-8 8zm.5-13H11v6l5.25 3.15.75-1.23-4.5-2.67V7z"
          fill={color}
        />
      </svg>
      {label}
    </span>
  );
}
