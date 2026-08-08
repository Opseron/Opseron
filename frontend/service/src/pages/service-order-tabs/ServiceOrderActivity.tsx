import React from "react";
import { useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { customFetch } from "@workspace/api-client-react";
import { format, formatDistanceToNow } from "date-fns";

interface DispatchEvent {
  id: string;
  eventType: string;
  message?: string;
  technicianId?: string;
  dispatchedBy?: string;
  createdAt: string;
}

const EVENT_BADGE_VARIANTS: Record<string, string> = {
  dispatched:   "purple",
  acknowledged: "green",
  en_route:     "accent",
  arrived:      "yellow",
  completed:    "success",
};

export default function ServiceOrderActivity() {
  const { id } = useParams<{ id: string }>();

  const { data: dispatchEvents = [], isLoading } = useQuery<DispatchEvent[]>({
    queryKey: ["service-dispatch-events", id],
    queryFn: () =>
      customFetch<DispatchEvent[]>(`/api/service/orders/${id}/dispatch-events`).catch(() => []),
    enabled: !!id,
  });

  if (isLoading) return <div className="op-spinner op-spinner--md op-mx-auto op-my-xl" />;

  return (
    <div className="op-max-w-3xl">
      <div className="op-section-card">
        <div className="op-section-card__header op-inline op-inline--justify-between op-inline--align-center">
          <h3 className="op-section-card__title">Activity Feed</h3>
          <span className="op-text-sm op-text-muted">
            {dispatchEvents.length} event{dispatchEvents.length !== 1 ? "s" : ""}
          </span>
        </div>
        <div className="op-section-card__body">
          {dispatchEvents.length === 0 ? (
            <div className="op-text-center op-text-muted op-py-xl">
              No activity recorded yet
            </div>
          ) : (
            <div className="op-stack op-stack--gap-md">
              {[...dispatchEvents].reverse().map(event => {
                const variant = EVENT_BADGE_VARIANTS[event.eventType] ?? "gray";
                return (
                  <div key={event.id} className="op-inline op-inline--gap-sm op-inline--align-start">
                    <div className="op-inline op-inline--align-center op-inline--justify-center op-rounded-full op-flex-shrink-0" style={{ width: "2rem", height: "2rem", background: `var(--op-badge-${variant}-bg, var(--op-${variant}-bg))`, border: `2px solid var(--op-badge-${variant}-border, var(--op-${variant}-border))`, fontSize: "var(--op-text-xs)", fontWeight: 700, color: `var(--op-badge-${variant}, var(--op-${variant}))` }}>
                      {event.eventType.slice(0, 1).toUpperCase()}
                    </div>
                    <div className="op-flex-1 op-min-w-0">
                      <div className="op-inline op-inline--justify-between op-inline--align-baseline op-inline--gap-sm">
                        <span className="op-text-sm op-font-semibold op-capitalize">
                          {event.eventType.replace(/_/g, " ")}
                        </span>
                        <span className="op-text-xs op-text-muted op-flex-shrink-0">
                          {formatDistanceToNow(new Date(event.createdAt), { addSuffix: true })}
                        </span>
                      </div>
                      {event.message && (
                        <p className="op-text-sm op-text-secondary op-mt-xs">{event.message}</p>
                      )}
                      <div className="op-text-xs op-text-muted op-mt-xs">
                        {format(new Date(event.createdAt), "MMM d, yyyy HH:mm")}
                        {event.dispatchedBy && ` · by ${event.dispatchedBy}`}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}