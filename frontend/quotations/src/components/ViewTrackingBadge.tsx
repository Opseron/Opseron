import React from "react";
import { useQuery } from "@tanstack/react-query";
import api from "@shared/lib/apiClient";

interface ViewEvent {
  viewedAt: string;
  ipCountry?: string;
  duration?: number;
}

interface ViewTrackingBadgeProps {
  quoteId: string;
  /** Pre-loaded viewedAt from quotation data (first_viewed_at) */
  viewedAt?: string | null;
  /** Pre-loaded view count (optional — will fetch if not provided) */
  viewCount?: number;
}

function fetchViewEvents(quoteId: string): Promise<ViewEvent[]> {
  return api.get(`/api/quotations/${quoteId}/view-events`).then(r => r.data);
}

export default function ViewTrackingBadge({ quoteId, viewedAt, viewCount }: ViewTrackingBadgeProps) {
  const { data: events } = useQuery<ViewEvent[]>({
    queryKey: ["quote-view-events", quoteId],
    queryFn: () => fetchViewEvents(quoteId),
    // Only fetch if we don't have pre-loaded data
    enabled: viewCount === undefined,
  });

  const count = viewCount ?? events?.length ?? 0;
  const lastViewed = viewedAt ?? events?.[events.length - 1]?.viewedAt;

  if (count === 0) {
    return (
      <span
        title="Not yet viewed by customer"
        style={{
          display: "inline-flex", alignItems: "center", gap: "0.3rem",
          fontSize: "0.75rem", color: "var(--op-muted)",
          background: "var(--op-bg)",
          border: "1px solid var(--op-border)",
          borderRadius: "999px",
          padding: "0.2rem 0.6rem",
        }}
      >
        Not viewed
      </span>
    );
  }

  return (
    <span
      title={lastViewed ? `Last viewed: ${new Date(lastViewed).toLocaleString()}` : undefined}
      style={{
        display: "inline-flex", alignItems: "center", gap: "0.3rem",
        fontSize: "0.75rem", color: "var(--op-success, var(--op-badge-green))",
        background: "var(--op-success-50, var(--op-success-bg))",
        border: "1px solid var(--op-success-200, var(--op-success-bg))",
        borderRadius: "999px",
        padding: "0.2rem 0.6rem",
        cursor: "default",
      }}
    >
      Viewed {count} {count === 1 ? "time" : "times"}
      {lastViewed && (
        <span style={{ color: "var(--op-muted)", marginLeft: "0.25rem" }}>
          · {new Date(lastViewed).toLocaleDateString()}
        </span>
      )}
    </span>
  );
}