import { customFetch } from "@workspace/api-client-react";
import { useTranslation } from "react-i18next";
import React, { useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { DataTable } from "@shared/components/data/DataTable";
import type { Column } from "@shared/components/data/DataTable";

interface Capa {
  id: string;
  capaNumber: string;
  title: string;
  status: string;
  category: string | null;
}

interface Ncr {
  id: string;
  ncrNumber: string;
  productSkuId: string;
  source: string | null;
  sourceId: string | null;
  description: string;
  severity: string;
  status: string;
  rootCause: string | null;
  disposition: string | null;
  actionRequired: string | null;
  createdById: string;
  createdAt: string;
  updatedAt: string;
  capas?: Capa[];
}

const SEVERITY_BADGE: Record<string, string> = {
  low: "op-badge--neutral",
  medium: "op-badge--info",
  high: "op-badge--warning",
  critical: "op-badge--danger",
};

const STATUS_BADGE: Record<string, string> = {
  open: "op-badge--warning",
  investigating: "op-badge--info",
  approved: "op-badge--success",
  rejected: "op-badge--danger",
  closed: "op-badge--neutral",
};

const NCR_TRANSITIONS: Record<string, Array<{ to: string; label: string }>> = {
  open: [{ to: "investigating", label: "Investigate" }],
  investigating: [
    { to: "approved", label: "Approve" },
    { to: "rejected", label: "Reject" },
  ],
  approved: [{ to: "closed", label: "Close" }],
  rejected: [{ to: "closed", label: "Close" }],
  closed: [],
};

const api = {
  get: (id: string): Promise<Ncr> => customFetch<Ncr>(`/api/mrp/ncrs/${id}`),
  transition: (id: string, status: string): Promise<Ncr> =>
    customFetch<Ncr>(`/api/mrp/ncrs/${id}/status`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    }),
  remove: (id: string): Promise<void> => customFetch<void>(`/api/mrp/ncrs/${id}`, { method: "DELETE" }),
};

function Field({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <div className="op-form-field__label">{label}</div>
      <div className="op-text-sm">{value}</div>
    </div>
  );
}

export default function NcrDetail() {
  const { t: _t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [actionError, setActionError] = useState<string | null>(null);

  const detailQuery = useQuery({
    queryKey: ["mrp", "ncrs", id],
    queryFn: () => api.get(id!),
    enabled: !!id,
  });

  const transitionMut = useMutation({
    mutationFn: ({ to }: { to: string }) => api.transition(id!, to),
    onSuccess: () => { setActionError(null); qc.invalidateQueries({ queryKey: ["mrp", "ncrs", id] }); },
    onError: (e: Error) => setActionError(e.message),
  });

  const deleteMut = useMutation({
    mutationFn: () => api.remove(id!),
    onSuccess: () => navigate("/mrp/ncrs", { replace: true }),
    onError: (e: Error) => setActionError(e.message),
  });

  const capaColumns: Column<Capa>[] = [
    { key: "capaNumber", header: "CAPA #", width: "170px", render: (v) => <span className="op-text-xs op-font-mono">{v as string}</span> },
    { key: "title", header: "Title" },
    { key: "category", header: "Category", width: "120px", render: (v) => (v as string) || "—" },
    { key: "status", header: "Status", width: "130px", render: (v) => <span className={`op-badge ${STATUS_BADGE[v as string] ?? "op-badge--neutral"}`}>{String(v ?? "").replace(/_/g, " ")}</span> },
  ];

  if (detailQuery.isLoading) {
    return (
      <div className="op-page">
        <div className="op-spinner" style={{ margin: "4rem auto" }} />
      </div>
    );
  }

  if (detailQuery.isError || !detailQuery.data) {
    return (
      <div className="op-page">
        <div className="op-alert op-alert--danger" role="alert">
          Failed to load NCR.{" "}
          <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => navigate(-1)}>Go back</button>
        </div>
      </div>
    );
  }

  const ncr = detailQuery.data;
  const transitions = NCR_TRANSITIONS[ncr.status] ?? [];

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <button className="op-btn op-btn--ghost op-btn--sm op-mb-sm" onClick={() => navigate(-1)}>← Back</button>
          <h1 className="op-page-title op-font-mono">{ncr.ncrNumber}</h1>
          <p className="op-page-subtitle">{ncr.description}</p>
        </div>
        <div className="op-header-actions op-inline op-inline--gap-sm">
          {transitions.map((tr) => (
            <button
              key={tr.to}
              className={`op-btn op-btn--sm ${tr.to === "rejected" ? "op-btn--danger" : "op-btn--primary"}`}
              disabled={transitionMut.isPending}
              onClick={() => { if (confirm(`Move NCR to "${tr.label}"?`)) transitionMut.mutate({ to: tr.to }); }}
            >
              {tr.label}
            </button>
          ))}
          {ncr.status === "open" && (
            <button
              className="op-btn op-btn--ghost op-btn--sm op-text-danger"
              disabled={deleteMut.isPending}
              onClick={() => { if (confirm(`Delete NCR ${ncr.ncrNumber}?`)) deleteMut.mutate(); }}
            >
              Delete
            </button>
          )}
        </div>
      </div>

      {actionError && (
        <div className="op-alert op-alert--danger" role="alert" style={{ marginBottom: "1rem" }}>{actionError}</div>
      )}

      <div className="op-card op-card--pad-md" style={{ marginBottom: "1.5rem" }}>
        <div className="op-grid op-grid--2 op-grid--3 op-grid--4">
          <Field label="Status" value={<span className={`op-badge ${STATUS_BADGE[ncr.status] ?? "op-badge--neutral"}`}>{ncr.status.replace(/_/g, " ")}</span>} />
          <Field label="Severity" value={<span className={`op-badge ${SEVERITY_BADGE[ncr.severity] ?? "op-badge--neutral"}`}>{ncr.severity}</span>} />
          <Field label="Product SKU" value={<span className="op-font-mono">{ncr.productSkuId}</span>} />
          <Field label="Source" value={ncr.source ?? "—"} />
          <Field label="Created" value={new Date(ncr.createdAt).toLocaleString()} />
          <Field label="Updated" value={new Date(ncr.updatedAt).toLocaleString()} />
          <Field label="Created By" value={<span className="op-font-mono">{ncr.createdById}</span>} />
          {ncr.sourceId && <Field label="Source Record" value={<span className="op-font-mono">{ncr.sourceId}</span>} />}
          {ncr.rootCause && <Field label="Root Cause" value={ncr.rootCause} />}
          {ncr.disposition && <Field label="Disposition" value={ncr.disposition} />}
          {ncr.actionRequired && <Field label="Action Required" value={ncr.actionRequired} />}
        </div>
      </div>

      <div className="op-section__header" style={{ marginBottom: "0.75rem" }}>
        <h2 className="op-section__title">Linked CAPAs</h2>
      </div>
      <DataTable<Capa>
        columns={capaColumns}
        data={ncr.capas ?? []}
        loading={false}
        emptyMessage="No corrective actions linked to this NCR."
      />
      {(ncr.capas ?? []).length > 0 && (
        <div style={{ marginTop: "0.75rem" }}>
          <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => navigate("/mrp/capa")}>View all CAPAs →</button>
        </div>
      )}
    </div>
  );
}
