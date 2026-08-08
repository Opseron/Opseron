import React from "react";

interface DataStaleBannerProps {
  isStale: boolean;
  onRefresh: () => void;
  isRefreshing?: boolean;
  message?: string;
}

/**
 * Renders a non-blocking banner when data is stale (>30s old).
 * Satisfies R4.4 — "Data may be out of sync" indicator.
 */
export function DataStaleBanner({
  isStale,
  onRefresh,
  isRefreshing = false,
  message = "Data may be out of sync" }: DataStaleBannerProps) {
  if (!isStale) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: "0.75rem",
        padding: "0.5rem 1rem",
        background: "var(--op-badge-amber-bg)",
        border: "1px solid var(--op-badge-amber-bg)",
        borderRadius: 6,
        marginBottom: "0.75rem",
        fontSize: "0.875rem",
        color: "var(--op-secondary)" }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
          <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
          <line x1="12" y1="9" x2="12" y2="13" />
          <line x1="12" y1="17" x2="12.01" y2="17" />
        </svg>
        <span>{message}</span>
      </div>
      <button
        onClick={onRefresh}
        disabled={isRefreshing}
        aria-label="Refresh data"
        style={{
          padding: "0.25rem 0.75rem",
          border: "1px solid var(--op-warning)",
          borderRadius: 4,
          background: isRefreshing ? "var(--op-badge-amber-bg)" : "#fff",
          color: "var(--op-secondary)",
          cursor: isRefreshing ? "not-allowed" : "pointer",
          fontSize: "0.8rem",
          fontWeight: 600,
          whiteSpace: "nowrap",
          opacity: isRefreshing ? 0.7 : 1 }}
      >
        {isRefreshing ? "Refreshing…" : "Refresh"}
      </button>
    </div>
  );
}

export default DataStaleBanner;