import React, { useState, useCallback } from "react";

export interface InsightCardAction {
  label: string;
  onClick: () => void;
  primary?: boolean;
}

export interface InsightCardProps {
  title?: string;
  children: React.ReactNode;
  actions?: InsightCardAction[];
  confidence?: number;
  dismissKey?: string;
  onDismiss?: () => void;
  icon?: string;
}

const DISMISSED_PREFIX = "op:insight:dismissed:";

function isDismissed(key: string): boolean {
  try { return localStorage.getItem(`${DISMISSED_PREFIX}${key}`) === "true"; }
  catch { return false; }
}

function markDismissed(key: string): void {
  try { localStorage.setItem(`${DISMISSED_PREFIX}${key}`, "true"); }
  catch { /* localStorage unavailable */ }
}

export function InsightCard({
  title = "AI Insight",
  children,
  actions,
  confidence,
  dismissKey,
  onDismiss,
  icon,
}: InsightCardProps) {
  const [dismissed, setDismissed] = useState(() => dismissKey ? isDismissed(dismissKey) : false);

  const handleDismiss = useCallback(() => {
    if (dismissKey) markDismissed(dismissKey);
    setDismissed(true);
    onDismiss?.();
  }, [dismissKey, onDismiss]);

  if (dismissed) return null;

  const cardStyle: React.CSSProperties = {
    padding: "var(--op-space-3) var(--op-space-4)",
    background: "var(--op-accent-lt)",
    border: "1px solid var(--op-accent)",
    borderLeft: `3px solid var(--op-accent)`,
    borderRadius: "var(--op-radius-md)",
    display: "flex",
    flexDirection: "column",
    gap: "var(--op-space-2)",
  };

  const headerStyle: React.CSSProperties = {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
  };

  const titleStyle: React.CSSProperties = {
    display: "flex",
    alignItems: "center",
    gap: "var(--op-space-1)",
    fontWeight: 600,
    fontSize: "var(--op-text-sm)",
    color: "var(--op-accent)",
  };

  const bodyStyle: React.CSSProperties = {
    fontSize: "var(--op-text-sm)",
    color: "var(--op-text-primary)",
    lineHeight: 1.5,
  };

  const actionsStyle: React.CSSProperties = {
    display: "flex",
    gap: "var(--op-space-1)",
    flexWrap: "wrap",
  };

  const actionBtnStyle: React.CSSProperties = {
    padding: "var(--op-space-1) var(--op-space-2)",
    fontSize: "var(--op-text-xs)",
    fontWeight: 500,
    borderRadius: 4,
    cursor: "pointer",
    border: "1px solid var(--op-border)",
    background: "var(--op-surface)",
    color: "var(--op-text-primary)",
  };

  const primaryActionStyle: React.CSSProperties = {
    ...actionBtnStyle,
    background: "var(--op-accent)",
    color: "#fff",
    border: "none",
  };

  return (
    <div style={cardStyle} role="status" aria-live="polite">
      <div style={headerStyle}>
        <div style={titleStyle}>
          {icon && <span>{icon}</span>}
          <span>{title}</span>
          {confidence !== undefined && (
            <span style={{ fontSize: "var(--op-text-xs)", opacity: 0.6, fontWeight: 400 }}>
              {Math.round(confidence * 100)}% confidence
            </span>
          )}
        </div>
        {dismissKey && (
          <button
            onClick={handleDismiss}
            aria-label="Dismiss insight"
            style={{ background: "none", border: "none", cursor: "pointer", fontSize: "var(--op-text-sm)", color: "var(--op-text-tertiary)", padding: 2 }}
          >
            &times;
          </button>
        )}
      </div>
      <div style={bodyStyle}>{children}</div>
      {actions && actions.length > 0 && (
        <div style={actionsStyle}>
          {actions.map((action, i) => (
            <button
              key={i}
              onClick={action.onClick}
              style={action.primary ? primaryActionStyle : actionBtnStyle}
            >
              {action.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
