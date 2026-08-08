import React from "react";
import { useTranslation } from "react-i18next";
import { useParams, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import api from "@shared/lib/apiClient";

interface DsarServiceResponse {
  id: string;
  serviceName: string;
  status: "pending" | "responded" | "timed_out";
  respondedAt?: string;
}

interface DsarRequestDetail {
  id: string;
  subjectName: string;
  subjectEmail: string;
  requestType: string;
  status: string;
  createdAt: string;
  downloadedAt?: string;
}

async function fetchDsarRequest(id: string): Promise<DsarRequestDetail> {
  const res = await api.get(`/api/compliance/dsar-requests/${id}`);
  return res.data;
}

async function fetchServiceResponses(id: string): Promise<DsarServiceResponse[]> {
  try {
    const res = await api.get(`/api/compliance/dsar-requests/${id}/service-responses`);
    return res.data;
  } catch {
    return [];
  }
}

function ServiceStatusIcon({ status }: { status: string }) {
  const { t } = useTranslation();
  if (status === "responded") {
    return (
      <span className="op-stat-value--success op-font-semibold">
        {t("compliance.status.responded", "Responded")}
      </span>
    );
  }
  if (status === "timed_out") {
    return (
      <span className="op-stat-value--danger op-font-semibold">
        {t("compliance.status.timedOut", "Timed Out")}
      </span>
    );
  }
  return (
    <span className="op-stat-value--warning op-font-semibold">
      {t("compliance.status.pending", "Pending")}
    </span>
  );
}

export default function DsarDetail() {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const requestQuery = useQuery({
    queryKey: ["compliance", "dsar-requests", id],
    queryFn: () => fetchDsarRequest(id!),
    enabled: !!id,
  });

  const responsesQuery = useQuery({
    queryKey: ["compliance", "dsar-requests", id, "service-responses"],
    queryFn: () => fetchServiceResponses(id!),
    enabled: !!id,
  });

  const request = requestQuery.data;
  const responses = responsesQuery.data ?? [];

  async function handleDownload() {
    try {
      const res = await api.get(`/api/compliance/dsar-requests/${id}/download`, { responseType: "blob" });
      const url = URL.createObjectURL(res.data as Blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `dsar-export-${id}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      alert("Download failed. The export package may not be ready.");
    }
  }

  if (requestQuery.isLoading) {
    return <div className="op-spinner--md op-mx-auto op-mt-8" />;
  }

  if (requestQuery.isError || !request) {
    return (
      <div className="op-page">
        <div className="op-alert op-alert--danger">Failed to load DSAR request.</div>
        <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => navigate(-1)}>← Back</button>
      </div>
    );
  }

  const respondedCount = responses.filter(r => r.status === "responded").length;
  const timedOutCount = responses.filter(r => r.status === "timed_out").length;
  const pendingCount = responses.filter(r => r.status === "pending").length;

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <button className="op-btn op-btn--ghost op-btn--sm op-mb-2" onClick={() => navigate(-1)}>
            ← Back to DSAR Requests
          </button>
          <h1 className="op-page-title">{t('compliance.dsarDetail')}</h1>
          <p className="op-page-subtitle op-font-mono">{request.id}</p>
        </div>
        {request.status === "completed" && (
          <div className="op-header-actions">
            <button className="op-btn op-btn--primary" onClick={handleDownload}>
              Download Export Package
            </button>
          </div>
        )}
      </div>

      <div className="op-card op-card--pad-md op-mb-4">
        <div style={{display:"flex",gap:"var(--op-space-3)",flexWrap:"wrap"}}>
          <div className="op-form-group">
            <span className="op-form-label">Subject</span>
            <span>{request.subjectName}</span>
          </div>
          <div className="op-form-group">
            <span className="op-form-label">Email</span>
            <span>{request.subjectEmail}</span>
          </div>
          <div className="op-form-group">
            <span className="op-form-label">Request Type</span>
            <span className="op-badge op-badge--neutral">{request.requestType}</span>
          </div>
          <div className="op-form-group">
            <span className="op-form-label">Status</span>
            <span className={`op-badge ${
              request.status === "completed" ? "op-badge--success" :
              request.status === "partially_failed" ? "op-badge--danger" :
              request.status === "in_progress" ? "op-badge--warning" : "op-badge--neutral"
            }`}>
              {request.status.replace("_", " ")}
            </span>
          </div>
          <div className="op-form-group">
            <span className="op-form-label">Created</span>
            <span>{new Date(request.createdAt).toLocaleString()}</span>
          </div>
        </div>
      </div>

      <div className="op-section-card__header">
        <h2 className="op-section-card__title">Service Response Progress</h2>
      </div>

      <div className="op-stats-grid op-mb-4">
        <div className="op-stat-card">
          <div className="stat-label">Responded</div>
          <div className="stat-value op-stat-value--success">{respondedCount}</div>
        </div>
        <div className="op-stat-card">
          <div className="stat-label">Pending</div>
          <div className="stat-value op-stat-value--warning">{pendingCount}</div>
        </div>
        <div className="op-stat-card">
          <div className="stat-label">Timed Out</div>
          <div className="stat-value op-stat-value--danger">{timedOutCount}</div>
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
        <div className="op-table-wrapper">
          <table className="op-table">
            <thead>
              <tr>
                <th>Service</th>
                <th>Status</th>
                <th>Responded At</th>
              </tr>
            </thead>
            <tbody>
              {responses.map((r) => (
                <tr key={r.id}>
                  <td>{r.serviceName}</td>
                  <td>
                    <ServiceStatusIcon status={r.status} />
                  </td>
                  <td>
                    {r.respondedAt
                      ? new Date(r.respondedAt).toLocaleString()
                      : <span className="op-text-muted">—</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
