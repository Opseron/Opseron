import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { customFetch } from "@workspace/api-client-react";

interface SLAOrder {
  id: string;
  orderNumber: string;
  title: string;
  customerName?: string;
  priority: string;
  status: string;
  slaDeadlineAt?: string;
  slaStatus: "ok" | "warning" | "breached";
  hoursRemaining: number | null;
  breached: boolean;
  warning: boolean;
}

const PRIORITY_COLORS: Record<string, string> = {
  low: "var(--op-muted)",
  medium: "var(--op-info)",
  high: "var(--op-warning)",
  critical: "var(--op-danger)",
};

function formatHours(hours: number | null): string {
  if (hours == null) return "—";
  if (hours < 0) return `${Math.abs(Math.round(hours))}h overdue`;
  if (hours < 1) return `${Math.round(hours * 60)}m left`;
  return `${Math.round(hours)}h left`;
}

export default function SLATracking() {
  const { t } = useTranslation();
  const navigate = useNavigate();

  const { data = [], isLoading, isError, refetch } = useQuery<SLAOrder[]>({
    queryKey: ["service", "sla-status"],
    queryFn: () => customFetch<SLAOrder[]>("/api/service/orders/sla-status"),
    refetchInterval: 60_000,
  });

  const breached = data.filter(o => o.slaStatus === "breached");
  const warning  = data.filter(o => o.slaStatus === "warning");
  const onTrack  = data.filter(o => o.slaStatus === "ok");

  const SLA_BADGE: Record<string, { label: string; color: string }> = {
    ok:       { label: t("service.onTrack", "On Track"),  color: "green" },
    warning:  { label: t("service.warning", "Warning"),   color: "yellow" },
    breached: { label: t("service.breached", "Breached"),  color: "red" },
  };

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">{t("service.slaTracking", "SLA Tracking")}</h1>
          <p className="op-page-subtitle">{t("service.slaSubtitle", "Monitor service order SLA deadlines and breach status")}</p>
        </div>
        <div className="op-header-actions">
          <button className="op-btn op-btn--ghost" onClick={() => navigate("/service")}>{t("service.serviceOrders", "← Service Orders")}</button>
        </div>
      </div>

      {/* Summary strip */}
      <div className="op-grid op-grid--3 op-gap-md op-mb-lg">
        {[
          { label: t("service.breached", "Breached"), count: breached.length, color: "var(--op-danger)" },
          { label: t("service.warningWithin2h", "Warning (≤2h)"), count: warning.length, color: "var(--op-warning)" },
          { label: t("service.onTrack", "On Track"), count: onTrack.length, color: "var(--op-success)" },
        ].map(s => (
          <div key={s.label} className="op-section-card op-section-card--pad-md">
            <div className="op-text-2xl op-font-bold" style={{ color: s.color }}>{s.count}</div>
            <div className="op-text-sm op-text-muted op-mt-xs">{s.label}</div>
          </div>
        ))}
      </div>

      {isLoading && (
        <div className="op-section-card">
          <div className="op-section-card__body op-stack op-stack--gap-sm">
            {[...Array(5)].map((_, i) => (
              <div key={i} className="op-skeleton-bar" style={{ height: "3.5rem", borderRadius: "var(--op-radius-md)" }} />
            ))}
          </div>
        </div>
      )}

      {isError && (
        <div className="op-section-card">
          <div className="op-section-card__body op-text-center op-py-xl">
            <p className="op-text-danger op-mb-sm">{t("service.failedToLoadSla", "Failed to load SLA data")}</p>
            <button className="op-btn op-btn--secondary" onClick={() => refetch()}>{t("actions.retry", "Retry")}</button>
          </div>
        </div>
      )}

      {!isLoading && !isError && data.length === 0 && (
        <div className="op-section-card">
          <div className="op-section-card__body op-text-center op-py-xl op-text-muted">
            No open service orders with SLA deadlines
          </div>
        </div>
      )}

      {!isLoading && !isError && data.length > 0 && (
        <div className="op-section-card">
          <div className="op-section-card__header op-inline op-inline--justify-between op-inline--align-center">
            <span className="op-font-semibold">Open Orders with SLA Deadlines</span>
            <span className="op-text-sm op-text-muted">{data.length} orders</span>
          </div>
          <div className="op-overflow-x-auto">
            <table className="op-table">
              <thead>
                <tr>
                  <th>Order</th>
                  <th>Customer</th>
                  <th>Priority</th>
                  <th>Status</th>
                  <th>SLA Deadline</th>
                  <th>Time Remaining</th>
                  <th>SLA Status</th>
                </tr>
              </thead>
              <tbody>
                {[...breached, ...warning, ...onTrack].map(order => {
                  const badge = SLA_BADGE[order.slaStatus] ?? SLA_BADGE["ok"];
                  return (
                    <tr
                      key={order.id}
                      className="op-table-tr--clickable"
                      onClick={() => navigate(`/service/${order.id}`)}
                    >
                      <td>
                        <span className="op-font-mono op-text-xs">{order.orderNumber}</span>
                        <div className="op-text-sm op-font-medium op-mt-xs">{order.title}</div>
                      </td>
                      <td className="op-text-sm op-text-secondary">{order.customerName ?? "—"}</td>
                      <td>
                        <span className="op-text-sm op-font-semibold op-capitalize" style={{ color: PRIORITY_COLORS[order.priority] ?? "inherit" }}>
                          {order.priority}
                        </span>
                      </td>
                      <td>
                        <span className="op-badge op-badge--gray op-badge--sm op-capitalize">{order.status.replace("_", " ")}</span>
                      </td>
                      <td className="op-text-sm op-text-secondary">
                        {order.slaDeadlineAt ? new Date(order.slaDeadlineAt).toLocaleString() : "—"}
                      </td>
                      <td className="op-text-sm op-font-semibold" style={{
                        color: order.breached
                          ? "var(--op-danger)"
                          : order.warning
                          ? "var(--op-warning)"
                          : "var(--op-success)",
                      }}>
                        {formatHours(order.hoursRemaining)}
                      </td>
                      <td>
                        <span className={`op-badge op-badge--${badge.color} op-badge--sm`}>
                          {badge.label}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}