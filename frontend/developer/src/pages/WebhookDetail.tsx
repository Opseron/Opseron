import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useParams, useNavigate } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { customFetch } from "@workspace/api-client-react";

interface WebhookData {
  id: string;
  targetUrl: string;
  eventTypes: string[];
  isActive: boolean;
  createdAt: string;
}

interface WebhookDelivery {
  id: string;
  eventType: string;
  httpStatus: number;
  responseBody?: string;
  latencyMs: number;
  isReplay: boolean;
  originalDeliveryId?: string;
  createdAt: string;
  status: string; // "success" | "failed" | "pending"
}

export default function WebhookDetail() {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const qc = useQueryClient();

  const { data: webhook, isLoading: webhookLoading } = useQuery<WebhookData>({
    queryKey: [`developer-webhooks-detail-${id}`],
    queryFn: () => customFetch<WebhookData>(`/api/developer/webhooks/${id}`),
    enabled: !!id,
  });

  const deliveriesKey = [`developer-webhooks-deliveries-${id}`];
  const { data: deliveries, isLoading: deliveriesLoading } = useQuery<WebhookDelivery[]>({
    queryKey: deliveriesKey,
    queryFn: () => customFetch<WebhookDelivery[]>(`/api/developer/webhooks/${id}/deliveries`),
    enabled: !!id,
  });

  const [localDeliveries, setLocalDeliveries] = useState<WebhookDelivery[]>([]);

  const replay = useMutation({
    mutationFn: (deliveryId: string) =>
      customFetch<WebhookDelivery>(`/api/developer/webhooks/${id}/deliveries/${deliveryId}/replay`, {
        method: "POST",
      }),
    onSuccess: (newDelivery) => {
      setLocalDeliveries(prev => [newDelivery, ...prev]);
      qc.invalidateQueries({ queryKey: deliveriesKey });
    },
  });

  const allDeliveries = [...localDeliveries, ...(deliveries ?? [])].slice(0, 100);

  if (webhookLoading) return <div className="op-spinner op-spinner--md" style={{ margin: "4rem auto" }} />;
  if (!webhook) return <div className="op-page"><p className="text-muted">Webhook not found.</p></div>;

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => navigate(-1)} style={{ marginBottom: "var(--op-space-2)" }}>
            ← Back
          </button>
          <h1 className="op-page-title" style={{ wordBreak: "break-all" }}>{webhook.targetUrl}</h1>
          <p className="op-page-subtitle">
            {webhook.eventTypes.join(", ")}
          </p>
        </div>
        <div className="op-header-actions">
          <span className={`op-badge ${webhook.isActive ? "op-badge--success" : "op-badge--danger"}`}>
            {webhook.isActive ? "Active" : "Disabled"}
          </span>
        </div>
      </div>

      <div className="op-section-card__header">
        <h2 className="op-section-card__title">{t("developer.events")}</h2>
      </div>

      {deliveriesLoading ? (
        <div className="op-spinner op-spinner--md" style={{ margin: "2rem auto" }} />
      ) : allDeliveries.length === 0 ? (
        <p className="text-muted" style={{ padding: "var(--op-space-4)" }}>No delivery attempts yet.</p>
      ) : (
        <div className="op-section-card" style={{ overflow: "hidden" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.875rem" }}>
            <thead>
              <tr style={{ borderBottom: "1px solid var(--op-border)", background: "var(--op-surface-raised, var(--op-surface))" }}>
                <th style={{ padding: "var(--op-space-3) var(--op-space-4)", textAlign: "left", fontWeight: 600, color: "var(--op-secondary)" }}>Status</th>
                <th style={{ padding: "var(--op-space-3) var(--op-space-4)", textAlign: "left", fontWeight: 600, color: "var(--op-secondary)" }}>Event Type</th>
                <th style={{ padding: "var(--op-space-3) var(--op-space-4)", textAlign: "left", fontWeight: 600, color: "var(--op-secondary)" }}>HTTP Code</th>
                <th style={{ padding: "var(--op-space-3) var(--op-space-4)", textAlign: "left", fontWeight: 600, color: "var(--op-secondary)" }}>Latency</th>
                <th style={{ padding: "var(--op-space-3) var(--op-space-4)", textAlign: "left", fontWeight: 600, color: "var(--op-secondary)" }}>Timestamp</th>
                <th style={{ padding: "var(--op-space-3) var(--op-space-4)", textAlign: "left", fontWeight: 600, color: "var(--op-secondary)" }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {allDeliveries.map((delivery) => {
                const isSuccess = delivery.status === "success" || (delivery.httpStatus >= 200 && delivery.httpStatus < 300);
                return (
                  <tr key={delivery.id} style={{ borderBottom: "1px solid var(--op-border)" }}>
                    <td style={{ padding: "var(--op-space-3) var(--op-space-4)" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: "var(--op-space-2)" }}>
                        <span className={`op-badge ${isSuccess ? "op-badge--success" : "op-badge--danger"}`}>
                          {isSuccess ? "success" : "failed"}
                        </span>
                        {delivery.isReplay && (
                          <span className="op-badge op-badge--neutral" style={{ fontSize: "0.7rem" }}>replay</span>
                        )}
                      </div>
                    </td>
                    <td style={{ padding: "var(--op-space-3) var(--op-space-4)" }}>{delivery.eventType ?? "—"}</td>
                    <td style={{ padding: "var(--op-space-3) var(--op-space-4)" }}>
                      <span style={{ fontFamily: "monospace", fontWeight: 600, color: isSuccess ? "var(--op-success)" : "var(--op-danger)" }}>
                        {delivery.httpStatus ?? "—"}
                      </span>
                    </td>
                    <td style={{ padding: "var(--op-space-3) var(--op-space-4)" }}>
                      {delivery.latencyMs != null ? `${delivery.latencyMs}ms` : <span className="text-muted">—</span>}
                    </td>
                    <td style={{ padding: "var(--op-space-3) var(--op-space-4)", color: "var(--op-secondary)" }}>
                      {new Date(delivery.createdAt).toLocaleString()}
                    </td>
                    <td style={{ padding: "var(--op-space-3) var(--op-space-4)" }}>
                      <button
                        className="op-btn op-btn--ghost op-btn--sm"
                        onClick={() => replay.mutate(delivery.id)}
                        disabled={replay.isPending}
                      >
                        Replay
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
