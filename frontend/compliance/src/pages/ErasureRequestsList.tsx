import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCreateErasureRequest } from "@workspace/api-client-react";
import api from "@shared/lib/apiClient";

interface ErasureServiceResponse {
  id: string;
  serviceName: string;
  status: string;
  attemptCount: number;
  confirmedAt?: string;
  lastError?: string;
}

interface ErasureRequest {
  id: string;
  subjectEmail: string;
  reason: string;
  status: string;
  createdAt: string;
}

async function fetchErasureRequests(): Promise<ErasureRequest[]> {
  const res = await api.get("/api/compliance/erasure-requests");
  return res.data;
}

async function fetchErasureServiceResponses(id: string): Promise<ErasureServiceResponse[]> {
  try {
    const res = await api.get(`/api/compliance/erasure-requests/${id}/service-responses`);
    return res.data;
  } catch {
    return [];
  }
}

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, string> = {
    pending: "op-badge--neutral",
    in_progress: "op-badge--warning",
    completed: "op-badge--success",
    partially_failed: "op-badge--danger",
    failed: "op-badge--danger",
  };
  const cls = map[status] ?? "op-badge--neutral";
  return <span className={`op-badge ${cls}`}>{status.replace(/_/g, " ")}</span>;
}

function ServiceStatusBadge({ status }: { status: string }) {
  const map: Record<string, string> = {
    pending: "op-badge--neutral",
    confirmed: "op-badge--success",
    failed: "op-badge--danger",
    retrying: "op-badge--warning",
  };
  const cls = map[status] ?? "op-badge--neutral";
  return <span className={`op-badge op-text-xs ${cls}`}>{status}</span>;
}

function ExpandableRow({ request }: { request: ErasureRequest }) {
  const navigate = useNavigate();
  const [expanded, setExpanded] = useState(false);

  const responsesQuery = useQuery({
    queryKey: ["compliance", "erasure-requests", request.id, "service-responses"],
    queryFn: () => fetchErasureServiceResponses(request.id),
    enabled: expanded,
  });

  return (
    <>
      <tr className="op-table__row" style={{ borderBottom: expanded ? "none" : "1px solid var(--op-border)" }}>
        <td>
          <button
            className="op-btn op-btn--ghost op-btn--sm op-font-mono op-text-xs"
            onClick={() => navigate(`erasure-requests/${request.id}`)}
          >
            {request.subjectEmail}
          </button>
        </td>
        <td>{request.subjectEmail}</td>
        <td>
          <StatusBadge status={request.status} />
        </td>
        <td>
          {new Date(request.createdAt).toLocaleDateString()}
        </td>
        <td>
          <button
            className="op-btn op-btn--ghost op-btn--sm"
            onClick={() => setExpanded(!expanded)}
            aria-expanded={expanded}
          >
            {expanded ? "▲ Hide" : "▼ Details"}
          </button>
        </td>
      </tr>
      {expanded && (
        <tr style={{ borderBottom: "1px solid var(--op-border)" }}>
          <td colSpan={5} style={{ padding: "0 1rem 0.75rem 2rem", background: "var(--op-gray-50)" }}>
            {responsesQuery.isLoading ? (
              <span className="op-text-muted">Loading service responses…</span>
            ) : (responsesQuery.data ?? []).length === 0 ? (
              <span className="op-text-muted">No service responses yet.</span>
            ) : (
              <div className="op-inline op-inline--wrap op-gap-3" style={{ paddingTop: "0.5rem" }}>
                {(responsesQuery.data ?? []).map((r) => (
                  <div
                    key={r.id}
                    className="op-stack op-gap-1"
                    style={{
                      padding: "0.5rem 0.75rem",
                      border: "1px solid var(--op-border-strong)",
                      borderRadius: "6px",
                      background: "var(--op-surface)",
                      minWidth: "140px",
                    }}
                  >
                    <span style={{ fontWeight: 600, fontSize: "0.8rem" }}>{r.serviceName}</span>
                    <ServiceStatusBadge status={r.status} />
                    {r.attemptCount > 1 && (
                      <span className="op-text-xs op-text-muted">
                        Attempts: {r.attemptCount}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </td>
        </tr>
      )}
    </>
  );
}

const EMPTY_FORM = { subjectIdentifier: "" };

export default function ErasureRequestsList() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const createErasure = useCreateErasureRequest({
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["compliance", "erasure-requests"] });
      setShowForm(false);
      setForm(EMPTY_FORM);
      setErrors({});
      setConfirmed(false);
    },
  });

  const { data: requests, isLoading } = useQuery({
    queryKey: ["compliance", "erasure-requests"],
    queryFn: fetchErasureRequests,
  });

  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [errors, setErrors] = useState<Partial<typeof EMPTY_FORM>>({});
  const [confirmed, setConfirmed] = useState(false);
  const [confirmError, setConfirmError] = useState("");

  function validate() {
    const errs: Partial<typeof EMPTY_FORM> = {};
    if (!form.subjectIdentifier.trim()) errs.subjectIdentifier = "Subject identifier is required";
    setErrors(errs);
    return Object.keys(errs).length === 0;
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!validate()) return;
    if (!confirmed) {
      setConfirmError("You must confirm before submitting an erasure request.");
      return;
    }
    setConfirmError("");
    createErasure.mutate({
      data: { subjectEmail: form.subjectIdentifier, subjectId: form.subjectIdentifier, reason: "Erasure request" },
    });
  }

  const list = requests ?? [];

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">{t('compliance.erasure')}</h1>
          <p className="op-page-subtitle">Right to erasure (GDPR Art. 17) — permanently remove personal data</p>
        </div>
        <div className="op-header-actions">
          <button className="op-btn op-btn--primary" onClick={() => setShowForm(!showForm)}>
            + New Erasure Request
          </button>
        </div>
      </div>

      {showForm && (
        <form className="op-section-card op-section-card__body" onSubmit={handleSubmit} noValidate>
          <div style={{display:"flex",gap:"var(--op-space-3)",flexWrap:"wrap"}}>
            <div className="op-form-group">
              <label className="op-form-label">Subject Identifier *</label>
              <input
                className={`op-input${errors.subjectIdentifier ? " op-input--error" : ""}`}
                placeholder="Email or unique identifier"
                value={form.subjectIdentifier}
                onChange={e => setForm(f => ({ ...f, subjectIdentifier: e.target.value }))}
              />
              {errors.subjectIdentifier && (
                <span className="op-form-error">{errors.subjectIdentifier}</span>
              )}
            </div>
          </div>
          <div className="form-group op-mt-3">
<label className="op-inline op-inline--align-center op-gap-2" style={{ cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={confirmed}
                onChange={e => { setConfirmed(e.target.checked); setConfirmError(""); }}
              />
              <span>
                I confirm that this erasure request is legitimate and understand that this action
                will permanently delete the subject&apos;s personal data across all services.
              </span>
            </label>
            {confirmError && <span className="op-form-error">{confirmError}</span>}
          </div>
          <div className="op-form-actions">
            <button
              type="submit"
              className="op-btn op-btn--primary op-btn--sm"
              disabled={createErasure.isPending}
            >
              {createErasure.isPending ? "Submitting…" : t('actions.submit')}
            </button>
            <button
              type="button"
              className="op-btn op-btn--ghost op-btn--sm"
              onClick={() => { setShowForm(false); setErrors({}); setConfirmed(false); setConfirmError(""); }}
            >
              {t('actions.cancel')}
            </button>
          </div>
        </form>
      )}

      <div className="op-section-card__header">
        <h2 className="op-section-card__title">{t('compliance.erasure')}</h2>
      </div>

      {isLoading ? (
        <div className="op-spinner--md op-mx-auto op-mt-4" />
      ) : list.length === 0 ? (
        <p className="op-text-muted">No erasure requests found.</p>
      ) : (
        <div className="op-table-wrapper">
          <table className="op-table">
            <thead>
              <tr>
                <th>ID</th>
                <th>Subject</th>
                <th>Status</th>
                <th>Created</th>
                <th>Services</th>
              </tr>
            </thead>
            <tbody>
              {list.map((req) => (
                <ExpandableRow key={req.id} request={req} />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
