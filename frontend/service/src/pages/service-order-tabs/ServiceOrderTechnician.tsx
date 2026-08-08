import React from "react";
import { useParams } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { serviceOrdersApi } from "../../api";
import { customFetch } from "@workspace/api-client-react";
import { format, formatDistanceToNow } from "date-fns";
import { toast } from "sonner";

const DISPATCH_EVENT_ICON: Record<string, React.ReactNode> = {
  dispatched:   <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M22 2L11 13M22 2L15 22l-4-9-9-4 20-7z"/></svg>,
  acknowledged: <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>,
  en_route:     <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>,
  arrived:      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>,
  completed:    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>,
};

interface DispatchEvent {
  id: string;
  eventType: string;
  message?: string;
  technicianId?: string;
  dispatchedBy?: string;
  createdAt: string;
}

export default function ServiceOrderTechnician() {
  const { id } = useParams<{ id: string }>();
  const qc = useQueryClient();

  const { data: order, isLoading: orderLoading } = useQuery({
    queryKey: ["service-order", id],
    queryFn: () => serviceOrdersApi.get(id!),
    enabled: !!id,
  });

  const { data: dispatchEvents = [], isLoading: eventsLoading } = useQuery<DispatchEvent[]>({
    queryKey: ["service-dispatch-events", id],
    queryFn: () =>
      customFetch<DispatchEvent[]>(`/api/service/orders/${id}/dispatch-events`).catch(() => []),
    enabled: !!id,
  });

  const dispatchMutation = useMutation({
    mutationFn: () =>
      customFetch(`/api/service/orders/${id}/dispatch`, {
        method: "POST",
        body: JSON.stringify({}),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["service-order", id] });
      qc.invalidateQueries({ queryKey: ["service-dispatch-events", id] });
      toast.success("Order dispatched");
    },
    onError: () => toast.error("Failed to dispatch"),
  });

  if (orderLoading || eventsLoading) return <div className="op-spinner op-spinner--lg op-mx-auto op-my-xl" />;
  if (!order) return <div className="op-alert op-alert--danger">Order not found</div>;

  const o = order as Record<string, unknown>;
  const technicianId = String(o["assignedTechnicianId"] ?? "");

  return (
    <div className="op-stack op-stack--gap-lg">
      {/* Technician info */}
      <div className="op-section-card op-max-w-md">
        <div className="op-section-card__header"><h3 className="op-section-card__title">Assigned Technician</h3></div>
        <div className="op-section-card__body">
          {technicianId ? (
            <div className="op-inline op-inline--align-center op-inline--gap-sm">
              <div className="op-inline op-inline--align-center op-inline--justify-center op-rounded-full op-bg-muted op-text-muted op-font-bold" style={{ width: "2.5rem", height: "2.5rem", fontSize: "var(--op-text-lg)" }}>
                {technicianId.slice(0, 1).toUpperCase()}
              </div>
              <div>
                <div className="op-text-sm op-font-semibold">{technicianId}</div>
                <div className="op-text-xs op-text-muted">Technician ID</div>
              </div>
            </div>
          ) : (
            <p className="op-text-sm op-text-muted">No technician assigned</p>
          )}
        </div>
      </div>

      {/* Dispatch timeline */}
      <div className="op-section-card op-max-w-3xl">
        <div className="op-section-card__header op-inline op-inline--justify-between op-inline--align-center">
          <h3 className="op-section-card__title">Dispatch Timeline ({dispatchEvents.length})</h3>
          <button className="op-btn op-btn--secondary op-btn--sm" onClick={() => dispatchMutation.mutate()} disabled={dispatchMutation.isPending}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="op-mr-xs" aria-hidden="true"><path d="M22 2L11 13M22 2L15 22l-4-9-9-4 20-7z"/></svg>
            Dispatch Now
          </button>
        </div>
        <div className="op-section-card__body">
          {dispatchEvents.length === 0 ? (
            <div className="op-text-center op-text-muted op-py-xl">
              <p className="op-mb-sm">No dispatch events yet</p>
              <button className="op-btn op-btn--primary op-btn--sm" onClick={() => dispatchMutation.mutate()}>
                Dispatch this order
              </button>
            </div>
          ) : (
            <div className="op-relative op-pl-xl">
              <div className="op-absolute op-left-1rem op-top-0 op-bottom-0" style={{ width: "2px", background: "var(--op-border)" }} />
              {dispatchEvents.map((event, i) => (
                <div key={event.id} className="op-relative op-mb-lg" style={{ marginBottom: i < dispatchEvents.length - 1 ? "var(--op-space-5)" : 0 }}>
                  <div className="op-absolute op-left-[-1.75rem] op-top-2 op-inline op-inline--align-center op-inline--justify-center op-rounded-full op-bg-surface op-border-2 op-border-accent op-text-accent" style={{ width: "1.5rem", height: "1.5rem" }}>
                    {DISPATCH_EVENT_ICON[event.eventType] ?? (
                      <svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="12" r="6"/></svg>
                    )}
                  </div>
                  <div>
                    <div className="op-text-sm op-font-semibold op-capitalize">{event.eventType.replace(/_/g, " ")}</div>
                    {event.message && (
                      <p className="op-text-sm op-text-secondary op-mt-xs">{event.message}</p>
                    )}
                    <div className="op-text-xs op-text-muted op-mt-xs">
                      {format(new Date(event.createdAt), "MMM d, yyyy HH:mm")}
                      {" · "}
                      {formatDistanceToNow(new Date(event.createdAt), { addSuffix: true })}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}