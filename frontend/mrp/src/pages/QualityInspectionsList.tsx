import { customFetch } from "@workspace/api-client-react";
import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { ClipboardCheck } from "lucide-react";
import { ListPageLayout } from "@shared/components/ListPageLayout";
import { DataTable } from "@shared/components/data/DataTable";
import type { Column } from "@shared/components/data/DataTable";

interface QualityInspection {
  [key: string]: unknown;
  id: string;
  workOrderId?: string;
  productSkuId: string;
  inspectorId: string;
  sampleSize: number;
  passQuantity: number;
  failQuantity: number;
  outcome: "pass" | "fail" | "conditional_pass";
  notes?: string;
  inspectedAt: string;
  defects?: Array<{ id: string }>;
}

const OUTCOME_BADGE: Record<string, string> = { pass: "op-badge--success", fail: "op-badge--danger", conditional_pass: "op-badge--warning" };

interface QualityMetrics {
  totalInspections: number;
  passedInspections: number;
  failedInspections: number;
  defectRate: number;
  defectsBySeverity: { low: number; medium: number; high: number; critical: number };
  openNcrCount: number;
  openCapaCount: number;
  avgTimeToCloseNcrDays: number;
  from: string;
  to: string;
}

// Backend parses from/to as local YYYY-MM-DD — build a local-date window.
function isoLocalDate(offsetDays: number): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  d.setHours(0, 0, 0, 0);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

async function fetchQualityMetrics(): Promise<QualityMetrics | null> {
  const params = new URLSearchParams({ from: isoLocalDate(-30), to: isoLocalDate(1) });
  const res = await customFetch<QualityMetrics | { error?: string }>(`/api/mrp/quality-metrics?${params.toString()}`);
  if (!res || typeof res !== "object" || !("totalInspections" in res)) return null;
  return res;
}

async function fetchInspections(): Promise<QualityInspection[]> {
  const res = await customFetch<QualityInspection[] | { items?: QualityInspection[] }>("/api/mrp/quality-inspections");
  return Array.isArray(res) ? res : res?.items ?? [];
}
async function createInspection(payload: { workOrderId?: string; productSkuId: string; inspectorId: string; sampleSize: number; passQuantity: number; failQuantity: number; outcome: string; notes?: string }): Promise<QualityInspection> {
  return customFetch<QualityInspection>("/api/mrp/quality-inspections", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
}

const EMPTY_FORM = { workOrderId: "", productSkuId: "", inspectorId: "", sampleSize: "1", passQuantity: "0", failQuantity: "0", outcome: "", notes: "" };

export default function QualityInspectionsList() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const { data: inspections, isLoading } = useQuery({ queryKey: ["mrp", "quality-inspections"], queryFn: fetchInspections });
  const { data: metrics } = useQuery({ queryKey: ["mrp", "quality-metrics"], queryFn: fetchQualityMetrics, retry: false });
  const createMutation = useMutation({ mutationFn: createInspection, onSuccess: () => { qc.invalidateQueries({ queryKey: ["mrp", "quality-inspections"] }); setShowForm(false); setForm(EMPTY_FORM); setFormError(null); }, onError: (err: Error) => setFormError(err.message) });

  const list = Array.isArray(inspections) ? inspections : [];
  const passCount = list.filter(i => i.outcome === "pass").length;
  const failCount = list.filter(i => i.outcome === "fail").length;

  const columns: Column<QualityInspection>[] = [
    { key: "workOrderId", header: "Work Order", render: (v) => v ? <span className="op-text-xs op-font-mono op-text-muted">{(v as string).slice(0, 8)}…</span> : <span className="op-text-muted">—</span> },
    { key: "inspectedAt", header: "Inspection Date", width: "150px", render: (v) => new Date(v as string).toLocaleDateString() },
    { key: "outcome", header: "Outcome", width: "140px", render: (v) => <span className={`op-badge ${OUTCOME_BADGE[v as string] ?? "op-badge--neutral"}`}>{String(v ?? "").replace(/_/g, " ")}</span> },
    { key: "failQuantity", header: "Defects", width: "90px", render: (v) => { const count = v as number; return count > 0 ? <span className="op-badge op-badge--danger">{count}</span> : <span className="op-badge op-badge--success">0</span>; } },
    { key: "id", header: "Actions", width: "100px", render: (_, row) => <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => navigate(`quality-inspections/${row.id}`)}>View</button> },
  ];

  return (
    <ListPageLayout title="Quality Inspections" subtitle="Record and review production quality inspections" icon={ClipboardCheck} onCreateNew={() => setShowForm(true)} createButtonLabel="New Inspection" isLoading={isLoading} showEmptyState={list.length === 0 && !showForm} emptyState={{ icon: ClipboardCheck, title: "No inspections found", description: "Create your first inspection above" }}>
      {metrics && (
        <div className="op-stats-grid op-grid op-grid--3 op-grid--4 op-grid--5" style={{ marginBottom: "1rem" }}>
          <div className="op-stat-card op-card op-card--pad-md">
            <div className="op-stat-card__label">Defect Rate (30d)</div>
            <div className="op-stat-card__value">{metrics.defectRate}%</div>
          </div>
          <div className="op-stat-card op-card op-card--pad-md">
            <div className="op-stat-card__label">Inspections (30d)</div>
            <div className="op-stat-card__value">{metrics.totalInspections}</div>
          </div>
          <div className="op-stat-card op-card op-card--pad-md">
            <div className="op-stat-card__label">Passed / Failed</div>
            <div className="op-stat-card__value op-inline op-inline--align-baseline op-inline--gap-xs">
              {metrics.passedInspections}
              <span className="op-text-base op-text-muted">/</span>
              {metrics.failedInspections}
            </div>
          </div>
          <div className="op-stat-card op-card op-card--pad-md">
            <div className="op-stat-card__label">Open NCRs</div>
            <div className="op-stat-card__value">{metrics.openNcrCount}</div>
          </div>
          <div className="op-stat-card op-card op-card--pad-md">
            <div className="op-stat-card__label">Open CAPAs</div>
            <div className="op-stat-card__value">{metrics.openCapaCount}</div>
          </div>
        </div>
      )}
      <div className="op-stats-grid op-grid op-grid--3">
        <div className="op-stat-card op-card op-card--pad-md"><div className="op-stat-card__label">Total Inspections</div><div className="op-stat-card__value">{list.length}</div></div>
        <div className="op-stat-card op-card op-card--pad-md"><div className="op-stat-card__label">Passed</div><div className="op-stat-card__value">{passCount}</div></div>
        <div className="op-stat-card op-card op-card--pad-md"><div className="op-stat-card__label">Failed</div><div className="op-stat-card__value">{failCount}</div></div>
      </div>
      {showForm && (
        <form onSubmit={(e) => { e.preventDefault(); if (!form.outcome) { setFormError("Please select an outcome."); return; } setFormError(null); createMutation.mutate({ workOrderId: form.workOrderId || undefined, productSkuId: form.productSkuId, inspectorId: form.inspectorId, sampleSize: parseInt(form.sampleSize, 10), passQuantity: parseInt(form.passQuantity, 10), failQuantity: parseInt(form.failQuantity, 10), outcome: form.outcome, notes: form.notes || undefined }); }} className="op-card op-card--pad-md op-form">
          <div className="op-form-grid op-grid--3">
            <div className="op-form-field"><label className="op-form-field__label">Work Order ID (optional)</label><input className="op-input" placeholder="UUID" value={form.workOrderId} onChange={(e) => setForm((f) => ({ ...f, workOrderId: e.target.value }))} /></div>
            <div className="op-form-field"><label className="op-form-field__label">Product SKU ID</label><input className="op-input" placeholder="UUID" value={form.productSkuId} onChange={(e) => setForm((f) => ({ ...f, productSkuId: e.target.value }))} required /></div>
            <div className="op-form-field"><label className="op-form-field__label">Inspector ID</label><input className="op-input" placeholder="UUID" value={form.inspectorId} onChange={(e) => setForm((f) => ({ ...f, inspectorId: e.target.value }))} required /></div>
            <div className="op-form-field"><label className="op-form-field__label">Outcome</label><select className="op-select" value={form.outcome} onChange={(e) => setForm((f) => ({ ...f, outcome: e.target.value }))} required><option value="">Select outcome…</option><option value="pass">Pass</option><option value="fail">Fail</option><option value="conditional_pass">Conditional Pass</option></select></div>
            <div className="op-form-field"><label className="op-form-field__label">Sample Size</label><input className="op-input" type="number" min="1" value={form.sampleSize} onChange={(e) => setForm((f) => ({ ...f, sampleSize: e.target.value }))} required /></div>
            <div className="op-form-field"><label className="op-form-field__label">Pass Quantity</label><input className="op-input" type="number" min="0" value={form.passQuantity} onChange={(e) => setForm((f) => ({ ...f, passQuantity: e.target.value }))} /></div>
            <div className="op-form-field"><label className="op-form-field__label">Fail Quantity</label><input className="op-input" type="number" min="0" value={form.failQuantity} onChange={(e) => setForm((f) => ({ ...f, failQuantity: e.target.value }))} /></div>
            <div className="op-form-field" style={{ gridColumn: "1 / -1" }}><label className="op-form-field__label">Notes</label><textarea className="op-input" rows={2} value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} /></div>
          </div>
          {formError && <div className="op-alert op-alert--danger" style={{ marginTop: "0.75rem" }}>{formError}</div>}
          <div className="op-form-actions op-form-actions--right" style={{ marginTop: "1rem" }}>
            <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={createMutation.isPending}>{createMutation.isPending ? "Saving…" : "Save"}</button>
            <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={() => setShowForm(false)}>Cancel</button>
          </div>
        </form>
      )}
      <DataTable<QualityInspection> columns={columns} data={list} loading={isLoading} emptyMessage="No quality inspections found." />
    </ListPageLayout>
  );
}