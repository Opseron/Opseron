import React from "react";
import { useTranslation } from "react-i18next";
import { useParams, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import api from "@shared/lib/apiClient";

interface ErasureServiceResponse {
  id: string;
  serviceName: string;
  status: "pending" | "confirmed" | "failed" | "retrying";
  attemptCount: number;
  confirmedAt?: string;
  lastError?: string;
}

interface ErasureRequestDetail {
  id: string;
  subjectEmail: string;
  reason: string;
  status: string;
  createdAt: string;
}

async function fetchErasureRequest(id: string): Promise<ErasureRequestDetail> {
  const res = await api.get(`/api/compliance/erasure-requests/${id}`);
  return res.data;
}

async function fetchServiceResponses(id: string): Promise<ErasureServiceResponse[]> {
  try {
    const res = await api.get(`/api/compliance/erasure-requests/${id}/service-responses`);
    return res.data;
  } catch {
    return [];
  }
}

function ServiceStatusIndicator({ response }: { response: ErasureServiceResponse }) {
  const { t } = useTranslation();
  const colorMap: Record<string, string> = {
    confirmed: "var(--op-success)",
    failed: "var(--op-danger)",
    retrying: "var(--op-warning)",
    pending: "var(--op-muted)",
  };
  const color = colorMap[response.status] ?? "var(--op-muted)";
  const labelMap: Record<string, string> = {
    confirmed: t("compliance.status.confirmed", "Confirmed"),
    failed: t("compliance.status.failed", "Failed"),
    retrying: t("compliance.status.retrying", "Retrying"),
    pending: t("compliance.status.pending", "Pending"),
  };
  const label = labelMap[response.status] ?? response.status;

  return (
    <div
      className="op-stack op-gap-1 op-p-3 op-rounded-lg op-border-2 op-min-w-[160px]"
      style={{ borderColor: color, background: "var(--op-surface)" }}
    >
      <div className="op-inline op-inline--align-center op-gap-2">
        <span className="op-font-semibold op-text-sm" style={{ color, fontSize: "0.8rem" }}>{label}</span>
        <span className="op-font-semibold" style={{ fontSize: "0.85rem" }}>{response.serviceName}</span>
      </div>
      <span className="op-text-xs op-font-semibold op-uppercase" style={{ color }}>
        {response.status}
      </span>
      {response.attemptCount > 1 && (
        <span className="op-text-xs op-text-muted">
          Attempts: {response.attemptCount}/3
        </span>
      )}
      {response.confirmedAt && (
        <span className="op-text-xs op-text-muted">
          {new Date(response.confirmedAt).toLocaleTimeString()}
        </span>
      )}
      {response.lastError && (
        <span className="op-text-xs op-text-danger" title={response.lastError}>
          Error: {response.lastError.slice(0, 40)}{response.lastError.length > 40 ? "…" : ""}
        </span>
      )}
    </div>
  );
}

export default function ErasureDetail() {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const requestQuery = useQuery({
    queryKey: ["compliance", "erasure-requests", id],
    queryFn: () => fetchErasureRequest(id!),
    enabled: !!id,
  });

  const responsesQuery = useQuery({
    queryKey: ["compliance", "erasure-requests", id, "service-responses"],
    queryFn: () => fetchServiceResponses(id!),
    enabled: !!id,
    refetchInterval: 5000,
  });

  const request = requestQuery.data;
  const responses = responsesQuery.data ?? [];

  const confirmedCount = responses.filter(r => r.status === "confirmed").length;
  const failedCount = responses.filter(r => r.status === "failed").length;
  const pendingCount = responses.filter(r => r.status === "pending" || r.status === "retrying").length;

  if (requestQuery.isLoading) {
    return <div className="op-spinner--md op-mx-auto op-mt-8" />;
  }

  if (requestQuery.isError || !request) {
    return (
      <div className="op-page">
        <div className="op-alert op-alert--danger">Failed to load erasure request.</div>
        <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => navigate(-1)}>← Back</button>
      </div>
    );
  }

  const isInProgress = request.status === "in_progress" || request.status === "pending";

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <button className="op-btn op-btn--ghost op-btn--sm op-mb-2" onClick={() => navigate(-1)}>
            ← Back to Erasure Requests
          </button>
          <h1 className="op-page-title">{t('compliance.erasureDetail')}</h1>
          <p className="op-page-subtitle op-font-mono">{request.id}</p>
        </div>
        {isInProgress && (
          <div className="op-inline op-inline--align-center op-gap-2 op-stat-value--warning">
            <span className="op-text-sm">⟳ Polling every 5s</span>
          </div>
        )}
      </div>

      <div className="op-card op-card--pad-md op-mb-4">
        <div style={{display:"flex",gap:"var(--op-space-3)",flexWrap:"wrap"}}>
          <div className="op-form-group">
            <span className="op-form-label">Subject</span>
            <span>{request.subjectEmail}</span>
          </div>
          <div className="op-form-group">
            <span className="op-form-label">Reason</span>
            <span>{request.reason}</span>
          </div>
          <div className="op-form-group">
            <span className="op-form-label">Status</span>
            <span className={`op-badge ${
              request.status === "completed" ? "op-badge--success" :
              request.status === "partially_failed" ? "op-badge--danger" :
              request.status === "in_progress" ? "op-badge--warning" : "op-badge--neutral"
            }`}>
              {request.status.replace(/_/g, " ")}
            </span>
          </div>
          <div className="op-form-group">
            <span className="op-form-label">Created</span>
            <span>{new Date(request.createdAt).toLocaleString()}</span>
          </div>
        </div>
      </div>

      <div className="op-section-card__header">
        <h2 className="op-section-card__title">Per-Service Erasure Status</h2>
      </div>

      <div className="op-stats-grid op-mb-4">
        <div className="op-stat-card">
          <div className="stat-label">Confirmed</div>
          <div className="stat-value op-stat-value--success">{confirmedCount}</div>
        </div>
        <div className="op-stat-card">
          <div className="stat-label">In Progress</div>
          <div className="stat-value op-stat-value--warning">{pendingCount}</div>
        </div>
        <div className="op-stat-card">
          <div className="stat-label">Failed</div>
          <div className="stat-value op-stat-value--danger">{failedCount}</div>
        </div>
        <div className="op-stat-card">
          <div className="stat-label">Total Services</div>
          <div className="stat-value">{responses.length}</div>
        </div>
      </div>

      {responsesQuery.isLoading ? (
        <div className="op-spinner--md op-mx-auto op-mt-4" />
      ) : responses.length === 0 ? (
        <p className="op-text-muted">No service responses recorded yet.</p>
      ) : (
        <div className="op-inline op-inline--wrap op-gap-4">
          {responses.map((r) => (
            <ServiceStatusIndicator key={r.id} response={r} />
          ))}
        </div>
      )}
    </div>
  );
}
