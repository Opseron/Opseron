import { customFetch } from "@workspace/api-client-react";
import { useTranslation } from "react-i18next";
import React, { useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { DataTable } from "@shared/components/data/DataTable";
import type { Column } from "@shared/components/data/DataTable";

interface Defect {
  [key: string]: unknown;
  id: string;
  description?: string;
  severity: string;
  status: string;
  defectType: string;
  createdAt?: string;
}

interface QualityInspection {
  [key: string]: unknown;
  id: string;
  workOrderId?: string;
  productSkuId: string;
  inspectorId: string;
  sampleSize: number;
  passQuantity: number;
  failQuantity: number;
  outcome: string;
  notes?: string;
  inspectedAt: string;
  defects: Defect[];
}

const SEVERITY_BADGE: Record<string, string> = {
  minor: "op-badge--neutral",
  low: "op-badge--neutral",
  major: "op-badge--warning",
  high: "op-badge--warning",
  critical: "op-badge--danger",
};

const OUTCOME_BADGE: Record<string, string> = {
  pass: "op-badge--success",
  fail: "op-badge--danger",
  conditional_pass: "op-badge--warning",
};

async function fetchInspection(id: string): Promise<QualityInspection> {
  return customFetch<QualityInspection>(`/api/mrp/quality-inspections/${id}`);
}

async function addDefect(
  inspectionId: string,
  payload: { description: string; severity: string },
): Promise<Defect> {
  return customFetch<Defect>(`/api/mrp/quality-inspections/${inspectionId}/defects`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

const EMPTY_DEFECT = { description: "", severity: "" };

export default function QualityInspectionDetail() {
  const { t: _t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const qc = useQueryClient();

  const [showDefectForm, setShowDefectForm] = useState(false);
  const [defectForm, setDefectForm] = useState(EMPTY_DEFECT);
  const [defectError, setDefectError] = useState<string | null>(null);

  const inspectionQuery = useQuery({
    queryKey: ["mrp", "quality-inspections", id],
    queryFn: () => fetchInspection(id!),
    enabled: !!id,
  });

  const addDefectMutation = useMutation({
    mutationFn: (data: typeof EMPTY_DEFECT) => addDefect(id!, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["mrp", "quality-inspections", id] });
      setShowDefectForm(false);
      setDefectForm(EMPTY_DEFECT);
      setDefectError(null);
    },
    onError: (err: Error) => setDefectError(err.message),
  });

  function handleDefectSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!defectForm.severity) {
      setDefectError("Please select a severity.");
      return;
    }
    if (!defectForm.description.trim()) {
      setDefectError("Description is required.");
      return;
    }
    setDefectError(null);
    addDefectMutation.mutate(defectForm);
  }

  // Map internal severity values to display labels
  function displaySeverity(severity: string): string {
    const map: Record<string, string> = {
      low: "minor", medium: "major", high: "major", critical: "critical",
    };
    return map[severity] ?? severity;
  }

  const defectColumns: Column<Defect>[] = [
    {
      key: "description",
      header: "Description",
      render: (v) => (v as string) || <span className="op-text-muted">—</span>,
    },
    {
      key: "severity",
      header: "Severity",
      width: "110px",
      render: (v) => {
        const display = displaySeverity(v as string);
        return (
          <span className={`op-badge ${SEVERITY_BADGE[display] ?? SEVERITY_BADGE[v as string] ?? "op-badge--neutral"}`}>
            {display}
          </span>
        );
      },
    },
    {
      key: "status",
      header: "Status",
      width: "110px",
      render: (v) => (
        <span className="op-badge op-badge--neutral">{(v as string).replace(/_/g, " ")}</span>
      ),
    },
  ];

  if (inspectionQuery.isLoading) {
    return (
      <div className="op-page">
        <div className="op-spinner op-spinner--lg op-mx-auto op-my-4xl" />
      </div>
    );
  }

  if (inspectionQuery.isError || !inspectionQuery.data) {
    return (
      <div className="op-page">
        <div className="op-alert op-alert--danger" role="alert">
          Failed to load inspection.{" "}
          <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => navigate(-1)}>
            Go back
          </button>
        </div>
      </div>
    );
  }

  const inspection = inspectionQuery.data;

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <button className="op-btn op-btn--ghost op-btn--sm op-mb-sm" onClick={() => navigate(-1)}>
            ← Back
          </button>
          <h1 className="op-page-title">Quality Inspection</h1>
          <p className="op-page-subtitle">
            {new Date(inspection.inspectedAt).toLocaleDateString()}
          </p>
        </div>
      </div>

      <div className="op-card op-card--pad-md op-mb-lg">
        <div className="op-grid op-grid--2 op-grid--3 op-grid--4 op-grid--5">
          <div>
            <div className="op-form-field__label">Outcome</div>
            <div>
              <span className={`op-badge ${OUTCOME_BADGE[inspection.outcome] ?? "op-badge--neutral"}`}>
                {inspection.outcome.replace(/_/g, " ")}
              </span>
            </div>
          </div>
          <div>
            <div className="op-form-field__label">Sample Size</div>
            <div>{inspection.sampleSize}</div>
          </div>
          <div>
            <div className="op-form-field__label">Pass / Fail</div>
            <div className="op-inline op-inline--gap-sm">
              <span className="op-badge op-badge--success">{inspection.passQuantity}</span>
              <span className="op-text-muted">/</span>
              <span className="op-badge op-badge--danger">{inspection.failQuantity}</span>
            </div>
          </div>
          <div>
            <div className="op-form-field__label">Product SKU</div>
            <div className="op-text-sm op-font-mono">{inspection.productSkuId}</div>
          </div>
          {inspection.workOrderId && (
            <div>
              <div className="op-form-field__label">Work Order</div>
              <div className="op-text-sm op-font-mono">{inspection.workOrderId.slice(0, 8)}…</div>
            </div>
          )}
          {inspection.notes && (
            <div className="op-col-span-full">
              <div className="op-form-field__label">Notes</div>
              <div>{inspection.notes}</div>
            </div>
          )}
        </div>
      </div>

      <div className="op-section__header">
        <h2 className="op-section__title op-inline op-inline--gap-sm">
          Defects ({inspection.defects.length})
          <button className="op-btn op-btn--primary op-btn--sm" onClick={() => setShowDefectForm(!showDefectForm)}>
            + Add Defect
          </button>
        </h2>
      </div>

      {showDefectForm && (
        <form className="op-card op-card--pad-md op-form" onSubmit={handleDefectSubmit}>
          <div className="op-form-grid op-grid--2">
            <div className="op-form-field op-col-span-full">
              <label className="op-form-field__label" htmlFor="defect-desc">Description</label>
              <textarea
                id="defect-desc"
                className="op-input"
                rows={2}
                value={defectForm.description}
                onChange={(e) => setDefectForm((f) => ({ ...f, description: e.target.value }))}
                required
              />
            </div>
            <div className="op-form-field">
              <label className="op-form-field__label" htmlFor="defect-severity">Severity</label>
              <select
                id="defect-severity"
                className="op-select"
                value={defectForm.severity}
                onChange={(e) => setDefectForm((f) => ({ ...f, severity: e.target.value }))}
                required
              >
                <option value="">Select severity…</option>
                <option value="minor">Minor</option>
                <option value="major">Major</option>
                <option value="critical">Critical</option>
              </select>
            </div>
          </div>
          {defectError && (
            <div className="op-alert op-alert--danger op-mb-md">
              {defectError}
            </div>
          )}
          <div className="op-form-actions op-form-actions--right">
            <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={addDefectMutation.isPending}>
              {addDefectMutation.isPending ? "Adding…" : "Add Defect"}
            </button>
            <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={() => setShowDefectForm(false)}>
              Cancel
            </button>
          </div>
        </form>
      )}

      <DataTable<Defect>
        columns={defectColumns}
        data={inspection.defects}
        loading={false}
        emptyMessage="No defects recorded for this inspection."
      />
    </div>
  );
}