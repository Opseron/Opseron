/**
 * WidgetError — Error state with retry action.
 */
import React from "react";
import { useTranslation } from "react-i18next";

interface WidgetErrorProps {
  message?: string;
  onRetry: () => void;
}

export function WidgetError({ message, onRetry }: WidgetErrorProps) {
  const { t } = useTranslation();
  const truncated =
    message && message.length > 100 ? message.slice(0, 100) + "…" : message;

  return (
    <div
      role="alert"
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: 10,
        padding: 16,
        height: "100%",
        textAlign: "center" }}
    >
      {/* Error icon */}
      <div style={{
        width: 40, height: 40, borderRadius: "50%",
        background: "var(--op-danger-bg)",
        display: "flex", alignItems: "center", justifyContent: "center" }}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--op-danger)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
          <line x1="12" y1="9" x2="12" y2="13" />
          <line x1="12" y1="17" x2="12.01" y2="17" />
        </svg>
      </div>

      {truncated && (
        <p style={{
          fontSize: 11,
          color: "var(--op-muted, var(--op-muted))",
          margin: 0,
          maxWidth: 180,
          lineHeight: 1.5 }}>
          {truncated}
        </p>
      )}

      <button
        type="button"
        onClick={onRetry}
        style={{
          fontSize: 11, fontWeight: 600,
          color: "var(--op-accent)",
          background: "transparent",
          border: "1px solid var(--op-accent)",
          borderRadius: 6,
          padding: "5px 14px",
          cursor: "pointer",
          transition: "background 0.15s" }}
        onMouseEnter={(e) => { (e.currentTarget as HTMLButtonElement).style.background = "var(--op-info-bg)"; }}
        onMouseLeave={(e) => { (e.currentTarget as HTMLButtonElement).style.background = "transparent"; }}
      >
        {t("actions.retry", "Retry")}
      </button>
    </div>
  );
}