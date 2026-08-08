import React from "react";
import { useParams } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { serviceOrdersApi } from "../../api";
import { format, formatDistanceToNow } from "date-fns";
import { toast } from "sonner";

export default function ServiceOrderSLA() {
  const { id } = useParams<{ id: string }>();
  const qc = useQueryClient();

  const [resolutionText, setResolutionText] = React.useState("");

  const { data: order, isLoading } = useQuery({
    queryKey: ["service-order", id],
    queryFn: () => serviceOrdersApi.get(id!),
    enabled: !!id,
  });

  React.useEffect(() => {
    if (order) {
      const o = order as Record<string, unknown>;
      setResolutionText(String(o["resolution"] ?? ""));
    }
  }, [order]);

  const updateMutation = useMutation({
    mutationFn: (data: Record<string, unknown>) => serviceOrdersApi.update(id!, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["service-order", id] });
      toast.success("Order updated");
    },
    onError: () => toast.error("Failed to update order"),
  });

  const [nowMs] = React.useState(() => Date.now());
  if (isLoading) return <div className="op-spinner op-spinner--lg op-mx-auto op-my-xl" />;
  if (!order) return <div className="op-alert op-alert--danger">Order not found</div>;
  const o = order as Record<string, unknown>;
  const status = String(o["status"] ?? "draft");
  const isActive = !["completed", "cancelled"].includes(status);

  const slaDue = o["slaDeadlineAt"] ? new Date(String(o["slaDeadlineAt"])) : null;
  const slaBreached = slaDue && slaDue < new Date() && isActive;
  const slaWarning = slaDue && !slaBreached && (slaDue.getTime() - nowMs < 2 * 3600 * 1000);

  return (
    <div className="op-stack op-stack--gap-lg op-max-w-3xl">
      {/* SLA Status Card */}
      <div className="op-section-card">
        <div className="op-section-card__header"><h3 className="op-section-card__title">SLA Status</h3></div>
        <div className="op-section-card__body op-stack op-stack--gap-md">
          {slaDue ? (
            <>
              <div className="op-rounded-md op-p-md op-border op-border-light" style={{
                background: slaBreached ? "var(--op-danger-bg)" : slaWarning ? "var(--op-warning-bg)" : "var(--op-success-bg)",
              }}>
                <div className="op-inline op-inline--align-center op-inline--gap-sm op-mb-sm">
                  <span className="op-text-sm op-font-semibold" style={{
                    color: slaBreached ? "var(--op-danger)" : slaWarning ? "var(--op-warning)" : "var(--op-success)",
                  }}>
                    {slaBreached ? "SLA breached" : slaWarning ? "SLA warning" : "SLA on track"}
                  </span>
                </div>
                <div className="op-text-sm op-text-secondary">
                  <strong>Deadline:</strong> {format(slaDue, "MMMM d, yyyy 'at' HH:mm")}
                </div>
                <div className="op-text-sm op-text-muted op-mt-xs">
                  {slaBreached
                    ? `Overdue by ${formatDistanceToNow(slaDue)}`
                    : isActive
                    ? `${formatDistanceToNow(slaDue, { addSuffix: true })}`
                    : "Order is closed"}
                </div>
              </div>

              <div className="op-stack op-stack--gap-sm">
                <div className="op-inline op-inline--justify-between op-text-sm">
                  <span className="op-text-muted">SLA Deadline</span>
                  <span className="op-font-medium">{format(slaDue, "PPp")}</span>
                </div>
                <div className="op-inline op-inline--justify-between op-text-sm">
                  <span className="op-text-muted">Breach Status</span>
                  <span className="op-font-medium">
                    {slaBreached ? (
                      <span className="op-badge op-badge--red">Breached</span>
                    ) : (
                      <span className="op-badge op-badge--green">Within SLA</span>
                    )}
                  </span>
                </div>
                <div className="op-inline op-inline--justify-between op-text-sm">
                  <span className="op-text-muted">Order Status</span>
                  <span className="op-font-medium">{status.replace(/_/g, " ")}</span>
                </div>
              </div>
            </>
          ) : (
            <p className="op-text-sm op-text-muted">No SLA deadline set for this order.</p>
          )}
        </div>
      </div>

      {/* Resolution Notes */}
      <div className="op-section-card">
        <div className="op-section-card__header"><h3 className="op-section-card__title">Resolution Notes</h3></div>
        <div className="op-section-card__body op-stack op-stack--gap-md">
          <textarea
            className="op-input"
            rows={8}
            value={resolutionText}
            onChange={e => setResolutionText(e.target.value)}
            placeholder="Describe what was done to resolve this service order — parts replaced, work performed, findings, recommendations…"
          />
          <div className="op-inline op-inline--gap-sm">
            <button className="op-btn op-btn--primary" disabled={updateMutation.isPending}
              onClick={() => updateMutation.mutate({ resolution: resolutionText })}>
              {updateMutation.isPending ? "Saving…" : "Save Resolution"}
            </button>
            {isActive && (
              <button className="op-btn op-btn--secondary" disabled={updateMutation.isPending}
                onClick={() => updateMutation.mutate({ resolution: resolutionText, status: "completed" })}>
                Save & Mark Completed
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}