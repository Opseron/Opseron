import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useParams, useNavigate } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { customFetch } from "@workspace/api-client-react";

interface RateLimitConfig {
  requestsPerMinute: number;
}

interface UsageData {
  requestCount: number;
  windowStart?: string;
  windowEnd?: string;
  requestsPerMinute: number;
}

interface ApiKeyData {
  id: string;
  name: string;
  description?: string;
  scopes: string[];
  expiresAt?: string;
  isRevoked: boolean;
  createdAt: string;
}

export default function ApiKeyDetail() {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const qc = useQueryClient();

  const { data: apiKey, isLoading: keyLoading } = useQuery<ApiKeyData>({
    queryKey: [`developer-api-keys-detail-${id}`],
    queryFn: () => customFetch<ApiKeyData>(`/api/developer/api-keys/${id}`),
    enabled: !!id,
  });

  const { data: rateLimit, isLoading: rateLimitLoading } = useQuery<RateLimitConfig>({
    queryKey: [`developer-api-keys-rate-limit-${id}`],
    queryFn: () => customFetch<RateLimitConfig>(`/api/developer/api-keys/${id}/rate-limit`),
    enabled: !!id,
  });

  const { data: usage } = useQuery<UsageData>({
    queryKey: [`developer-api-keys-usage-${id}`],
    queryFn: () => customFetch<UsageData>(`/api/developer/api-keys/${id}/usage`),
    enabled: !!id,
    refetchInterval: 15_000,
  });

  const [editingLimit, setEditingLimit] = useState(false);
  const [limitValue, setLimitValue] = useState(60);

  const updateLimit = useMutation({
    mutationFn: (rpm: number) =>
      customFetch<RateLimitConfig>(`/api/developer/api-keys/${id}/rate-limit`, {
        method: "PUT",
        body: JSON.stringify({ requestsPerMinute: rpm }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: [`developer-api-keys-rate-limit-${id}`] });
      setEditingLimit(false);
    },
  });

  if (keyLoading) return <div className="op-spinner op-spinner--md" style={{ margin: "4rem auto" }} />;
  if (!apiKey) return <div className="op-page"><p className="text-muted">API key not found.</p></div>;

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => navigate(-1)} style={{ marginBottom: "var(--op-space-2)" }}>
            ← Back
          </button>
          <h1 className="op-page-title">{apiKey.name}</h1>
          {apiKey.description && <p className="op-page-subtitle">{apiKey.description}</p>}
        </div>
        <div className="op-header-actions">
          <span className={`op-badge ${apiKey.isRevoked ? "op-badge--danger" : "op-badge--success"}`}>
            {apiKey.isRevoked ? "Revoked" : "Active"}
          </span>
        </div>
      </div>

      {/* Scopes */}
      <div className="op-section-card" style={{ padding: "var(--op-space-4)", marginBottom: "var(--op-space-4)" }}>
        <div className="op-section-card__header">
          <h2 className="op-section-card__title">{t("developer.scopes")}</h2>
        </div>
        {apiKey.scopes.length === 0 ? (
          <p className="text-muted">No scopes assigned.</p>
        ) : (
          <div style={{ display: "flex", gap: "var(--op-space-2)", flexWrap: "wrap", marginTop: "var(--op-space-2)" }}>
            {apiKey.scopes.map(scope => (
              <span key={scope} className="op-badge op-badge--neutral" style={{ fontSize: "0.875rem", padding: "0.25rem 0.625rem" }}>
                {scope}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Rate Limit */}
      <div className="op-section-card" style={{ padding: "var(--op-space-4)", marginBottom: "var(--op-space-4)" }}>
        <div className="op-section-card__header" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <h2 className="op-section-card__title">{t("developer.rateLimit")}</h2>
          {!editingLimit && (
            <button
              className="op-btn op-btn--ghost op-btn--sm"
              onClick={() => { setLimitValue(rateLimit?.requestsPerMinute ?? 60); setEditingLimit(true); }}
            >
              Edit
            </button>
          )}
        </div>

        {rateLimitLoading ? (
          <div className="op-spinner op-spinner--md" style={{ width: 20, height: 20 }} />
        ) : editingLimit ? (
          <div style={{ display: "flex", alignItems: "center", gap: "var(--op-space-3)", marginTop: "var(--op-space-2)" }}>
            <div className="op-form-group" style={{ margin: 0 }}>
              <label className="op-form-label">Requests per minute</label>
              <input
                className="op-input"
                type="number"
                min={1}
                value={limitValue}
                onChange={e => setLimitValue(Number(e.target.value))}
                style={{ width: 120 }}
              />
            </div>
            <div style={{ display: "flex", gap: "var(--op-space-2)", alignSelf: "flex-end" }}>
              <button
                className="op-btn op-btn--primary op-btn--sm"
                onClick={() => updateLimit.mutate(limitValue)}
                disabled={updateLimit.isPending}
              >
                {updateLimit.isPending ? "Saving…" : "Save"}
              </button>
              <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => setEditingLimit(false)}>Cancel</button>
            </div>
          </div>
        ) : (
          <div style={{ marginTop: "var(--op-space-2)" }}>
            <span style={{ fontSize: "1.5rem", fontWeight: 600 }}>{rateLimit?.requestsPerMinute ?? "—"}</span>
            <span className="text-muted" style={{ marginLeft: "var(--op-space-2)", fontSize: "0.875rem" }}>requests / minute</span>
          </div>
        )}

        {usage !== undefined && (
          <div style={{ marginTop: "var(--op-space-3)", paddingTop: "var(--op-space-3)", borderTop: "1px solid var(--op-border)" }}>
            <p style={{ fontSize: "0.875rem", color: "var(--op-secondary)" }}>
              Current window usage:{" "}
              <strong>{usage.requestCount ?? 0}</strong> requests
              {usage.windowEnd && (
                <span className="text-muted"> · resets {new Date(usage.windowEnd).toLocaleTimeString()}</span>
              )}
            </p>
          </div>
        )}
      </div>

      {/* Metadata */}
      <div className="op-section-card" style={{ padding: "var(--op-space-4)" }}>
        <div className="op-section-card__header">
          <h2 className="op-section-card__title">Details</h2>
        </div>
        <dl style={{ display: "grid", gridTemplateColumns: "max-content 1fr", gap: "var(--op-space-2) var(--op-space-4)", marginTop: "var(--op-space-2)", fontSize: "0.875rem" }}>
          <dt className="text-muted">Created</dt>
          <dd>{new Date(apiKey.createdAt).toLocaleString()}</dd>
          <dt className="text-muted">Expires</dt>
          <dd>{apiKey.expiresAt ? new Date(apiKey.expiresAt).toLocaleString() : "Never"}</dd>
        </dl>
      </div>
    </div>
  );
}
