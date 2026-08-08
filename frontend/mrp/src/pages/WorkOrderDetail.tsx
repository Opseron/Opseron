import { customFetch } from "@workspace/api-client-react";
import { useTranslation } from "react-i18next";
import React, { useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { DataTable } from "@shared/components/data/DataTable";
import type { Column } from "@shared/components/data/DataTable";

interface WorkOrder {
  [key: string]: unknown;
  id: string;
  productSkuId: string;
  bomId: string;
  plannedQuantity: number;
  actualQuantity?: number;
  status: string;
  scheduledStart: string;
  scheduledEnd: string;
  workCenter?: string;
  actualStart?: string;
  actualEnd?: string;
  releasedAt?: string;
  completedAt?: string;
  pausedAt?: string;
  blockReason?: string;
  batchNumber?: string;
  priority?: number;
}

interface MaterialLine {
  componentSkuId: string;
  requiredQuantity: number;
  issuedQuantity: number;
  remainingQuantity: number;
  unit: string;
}

interface MaterialIssueLine {
  componentSkuId: string;
  requestedQuantity: number;
  issuedQuantity: number;
  shortage: boolean;
}

interface WoOutput {
  id: string;
  work_order_id: string;
  sku_id: string;
  quantity: string;
  lot_number: string | null;
  serial_numbers: string[] | null;
  quality_status: string | null;
  produced_at: string | null;
}

interface StatusHistoryEntry {
  id: string;
  fromStatus: string | null;
  toStatus: string;
  changedById: string;
  notes: string | null;
  changedAt: string;
}

const STATUS_BADGE: Record<string, string> = {
  draft: "op-badge--neutral",
  planned: "op-badge--neutral",
  approved: "op-badge--info",
  released: "op-badge--info",
  in_progress: "op-badge--warning",
  paused: "op-badge--secondary",
  blocked: "op-badge--danger",
  completed: "op-badge--success",
  closed: "op-badge--success",
  cancelled: "op-badge--danger",
};

interface Transition {
  to: string;
  label: string;
  kind?: "prompt-reason" | "prompt-qty";
}

// Mirrors the backend state machine (ALLOWED_TRANSITIONS in work-orders.ts).
const TRANSITIONS: Record<string, Transition[]> = {
  draft: [{ to: "approved", label: "Approve" }, { to: "cancelled", label: "Cancel" }],
  planned: [{ to: "approved", label: "Approve" }, { to: "released", label: "Release" }, { to: "cancelled", label: "Cancel" }],
  approved: [{ to: "released", label: "Release" }, { to: "cancelled", label: "Cancel" }],
  released: [{ to: "in_progress", label: "Start" }, { to: "cancelled", label: "Cancel" }],
  in_progress: [{ to: "paused", label: "Pause" }, { to: "blocked", label: "Block", kind: "prompt-reason" }, { to: "completed", label: "Complete", kind: "prompt-qty" }],
  paused: [{ to: "in_progress", label: "Resume" }, { to: "blocked", label: "Block", kind: "prompt-reason" }, { to: "cancelled", label: "Cancel" }],
  blocked: [{ to: "unblock", label: "Unblock" }, { to: "cancelled", label: "Cancel" }],
  completed: [{ to: "closed", label: "Close" }],
  closed: [],
  cancelled: [],
};

const api = {
  getWorkOrder: (id: string): Promise<WorkOrder> =>
    customFetch<WorkOrder>(`/api/mrp/work-orders/${id}`),
  transition: (id: string, to: string, extra?: { actualQuantity?: number; reason?: string }): Promise<WorkOrder> =>
    customFetch<WorkOrder>(`/api/mrp/work-orders/${id}/transitions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ to, ...extra }),
    }),
  unblock: (id: string): Promise<WorkOrder> =>
    customFetch<WorkOrder>(`/api/mrp/work-orders/${id}/unblock`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    }),
  getMaterials: (id: string): Promise<{ items: MaterialLine[]; short: boolean }> =>
    customFetch<{ items: MaterialLine[]; short: boolean }>(`/api/mrp/work-orders/${id}/materials`),
  issueMaterials: (id: string, items: Array<{ componentSkuId: string; quantity: number; warehouseLocation?: string }>): Promise<{ items: MaterialIssueLine[] }> =>
    customFetch<{ items: MaterialIssueLine[] }>(`/api/mrp/work-orders/${id}/materials/issue`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ items }),
    }),
  backflushMaterials: (id: string): Promise<{ items: MaterialIssueLine[] }> =>
    customFetch<{ items: MaterialIssueLine[] }>(`/api/mrp/work-orders/${id}/materials/backflush`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    }),
  getOutputs: (id: string): Promise<WoOutput[]> =>
    customFetch<WoOutput[]>(`/api/mrp/work-orders/${id}/outputs`),
  recordOutput: (id: string, payload: { quantity: number; batchNumber?: string; serialNumber?: string; warehouseLocation?: string; qualityStatus?: string }): Promise<{ created: WoOutput }> =>
    customFetch<{ created: WoOutput }>(`/api/mrp/work-orders/${id}/outputs`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
  getStatusHistory: (id: string): Promise<StatusHistoryEntry[]> =>
    customFetch<StatusHistoryEntry[]>(`/api/mrp/work-orders/${id}/status-history`),
};

export default function WorkOrderDetail() {
  const { t: _t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const qc = useQueryClient();

  const [transitionError, setTransitionError] = useState<string | null>(null);
  const [pendingTransition, setPendingTransition] = useState<string | null>(null);
  const [actualQty, setActualQty] = useState("");
  const [issueError, setIssueError] = useState<string | null>(null);
  const [outputForm, setOutputForm] = useState({ quantity: "", batchNumber: "", serialNumber: "", qualityStatus: "pending", warehouseLocation: "main" });
  const [outputError, setOutputError] = useState<string | null>(null);

  const woQuery = useQuery({
    queryKey: ["mrp", "work-orders", id],
    queryFn: () => api.getWorkOrder(id!),
    enabled: !!id,
  });

  const materialsQuery = useQuery({
    queryKey: ["mrp", "work-orders", id, "materials"],
    queryFn: () => api.getMaterials(id!),
    enabled: !!id,
  });

  const outputsQuery = useQuery({
    queryKey: ["mrp", "work-orders", id, "outputs"],
    queryFn: () => api.getOutputs(id!),
    enabled: !!id,
  });

  const historyQuery = useQuery({
    queryKey: ["mrp", "work-orders", id, "status-history"],
    queryFn: () => api.getStatusHistory(id!),
    enabled: !!id,
  });

  function invalidateAll() {
    qc.invalidateQueries({ queryKey: ["mrp", "work-orders", id] });
  }

  const transitionMutation = useMutation({
    mutationFn: ({ to, reason, qty }: { to: string; reason?: string; qty?: number }) =>
      to === "unblock"
        ? api.unblock(id!)
        : api.transition(id!, to, {
            ...(reason ? { reason } : {}),
            ...(qty !== undefined ? { actualQuantity: qty } : {}),
          }),
    onSuccess: () => {
      setTransitionError(null);
      setPendingTransition(null);
      setActualQty("");
      invalidateAll();
    },
    onError: (err: Error) => setTransitionError(err.message),
  });

  const issueMutation = useMutation({
    mutationFn: () => {
      const lines = materialsQuery.data?.items.filter((m) => m.remainingQuantity > 0) ?? [];
      return api.issueMaterials(id!, lines.map((m) => ({ componentSkuId: m.componentSkuId, quantity: m.remainingQuantity })));
    },
    onSuccess: () => { setIssueError(null); qc.invalidateQueries({ queryKey: ["mrp", "work-orders", id, "materials"] }); },
    onError: (err: Error) => setIssueError(err.message),
  });

  const backflushMutation = useMutation({
    mutationFn: () => api.backflushMaterials(id!),
    onSuccess: () => { setIssueError(null); qc.invalidateQueries({ queryKey: ["mrp", "work-orders", id, "materials"] }); },
    onError: (err: Error) => setIssueError(err.message),
  });

  const outputMutation = useMutation({
    mutationFn: () => {
      const quantity = Number(outputForm.quantity);
      return api.recordOutput(id!, {
        quantity,
        ...(outputForm.batchNumber ? { batchNumber: outputForm.batchNumber } : {}),
        ...(outputForm.serialNumber ? { serialNumber: outputForm.serialNumber } : {}),
        ...(outputForm.warehouseLocation ? { warehouseLocation: outputForm.warehouseLocation } : {}),
        qualityStatus: outputForm.qualityStatus,
      });
    },
    onSuccess: () => {
      setOutputError(null);
      setOutputForm({ quantity: "", batchNumber: "", serialNumber: "", qualityStatus: "pending", warehouseLocation: "main" });
      qc.invalidateQueries({ queryKey: ["mrp", "work-orders", id, "outputs"] });
      qc.invalidateQueries({ queryKey: ["mrp", "work-orders", id, "materials"] });
    },
    onError: (err: Error) => setOutputError(err.message),
  });

  function handleTransition(t: Transition) {
    if (t.to === "completed") {
      setPendingTransition("completed");
      return;
    }
    let extra: { reason?: string } | undefined;
    if (t.kind === "prompt-reason") {
      const reason = window.prompt("Block reason:", "");
      if (reason === null) return;
      if (!reason.trim()) {
        setTransitionError("A block reason is required.");
        return;
      }
      extra = { reason: reason.trim() };
    } else if (!confirm(`Transition work order to "${t.label}"?`)) {
      return;
    }
    transitionMutation.mutate({ to: t.to, ...extra });
  }

  function confirmComplete() {
    const qty = parseInt(actualQty, 10);
    if (isNaN(qty) || qty < 0) return;
    transitionMutation.mutate({ to: "completed", qty });
  }

  if (woQuery.isLoading) {
    return (
      <div className="op-page">
        <div className="op-spinner" style={{ margin: "4rem auto" }} />
      </div>
    );
  }

  if (woQuery.isError || !woQuery.data) {
    return (
      <div className="op-page">
        <div className="op-alert op-alert--danger" role="alert">
          Failed to load work order.{" "}
          <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => navigate(-1)}>
            Go back
          </button>
        </div>
      </div>
    );
  }

  const wo = woQuery.data;
  const transitions = TRANSITIONS[wo.status] ?? [];
  const materialLines = materialsQuery.data?.items ?? [];
  const hasShortages = materialsQuery.data?.short ?? false;
  const canIssue = wo.status === "released" || wo.status === "in_progress";
  const canOutput = wo.status === "in_progress" || wo.status === "completed";

  const materialColumns: Column<MaterialLine>[] = [
    { key: "componentSkuId", header: "Component SKU", render: (v) => <span className="op-text-xs op-font-mono">{v as string}</span> },
    { key: "requiredQuantity", header: "Required", width: "110px", render: (v, row) => `${Number(v).toLocaleString()} ${row.unit}` },
    { key: "issuedQuantity", header: "Issued", width: "110px", render: (v, row) => `${Number(v).toLocaleString()} ${row.unit}` },
    {
      key: "remainingQuantity",
      header: "Remaining",
      width: "130px",
      render: (v, row) => {
        const remaining = Number(v);
        return remaining > 0
          ? <span className="op-badge op-badge--warning">{remaining.toLocaleString()} {row.unit}</span>
          : <span className="op-badge op-badge--success">Fully issued</span>;
      },
    },
  ];

  const outputColumns: Column<WoOutput>[] = [
    { key: "sku_id", header: "SKU", render: (v) => <span className="op-text-xs op-font-mono">{v as string}</span> },
    { key: "quantity", header: "Qty", width: "90px", render: (v) => Number(v).toLocaleString() },
    { key: "lot_number", header: "Lot", width: "130px", render: (v) => v ? <span className="op-text-xs op-font-mono">{v as string}</span> : <span className="op-text-muted">—</span> },
    { key: "quality_status", header: "Quality", width: "110px", render: (v) => <span className="op-badge op-badge--neutral">{(v as string)?.replace(/_/g, " ") ?? "pending"}</span> },
    { key: "produced_at", header: "Produced", width: "160px", render: (v) => v ? new Date(v as string).toLocaleString() : "—" },
  ];

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <button className="op-btn op-btn--ghost op-btn--sm op-mb-sm" onClick={() => navigate(-1)}>
            ← Back
          </button>
          <h1 className="op-page-title">Work Order</h1>
          <p className="op-page-subtitle op-font-mono">{wo.id}</p>
        </div>
        <div className="op-header-actions op-inline op-inline--gap-sm">
          {transitions.map((t) => (
            <button
              key={t.to}
              className={`op-btn ${t.to === "cancelled" ? "op-btn--ghost" : "op-btn--primary"} op-btn--sm`}
              onClick={() => handleTransition(t)}
              disabled={transitionMutation.isPending}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {transitionError && (
        <div className="op-alert op-alert--danger" role="alert" style={{ marginBottom: "1rem" }}>
          {transitionError}
        </div>
      )}

      {/* Complete modal */}
      {pendingTransition === "completed" && (
        <div className="op-overlay">
          <div className="op-card" style={{ maxWidth: "360px", width: "90vw", margin: "auto" }}>
            <div className="op-card op-card--pad-md">
              <h3 className="op-section__title" style={{ marginBottom: "1rem" }}>Complete Work Order</h3>
              <div className="op-form-field">
                <label className="op-form-field__label" htmlFor="actual-qty">Actual Quantity Produced</label>
                <input
                  id="actual-qty"
                  className="op-input"
                  type="number"
                  min="0"
                  value={actualQty}
                  onChange={(e) => setActualQty(e.target.value)}
                  autoFocus
                />
              </div>
              <div className="op-form-actions op-form-actions--right">
                <button
                  className="op-btn op-btn--primary op-btn--sm"
                  onClick={confirmComplete}
                  disabled={transitionMutation.isPending || !actualQty}
                >
                  {transitionMutation.isPending ? "Saving…" : "Confirm"}
                </button>
                <button
                  className="op-btn op-btn--ghost op-btn--sm"
                  onClick={() => setPendingTransition(null)}
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="op-card op-card--pad-md" style={{ marginBottom: "1.5rem" }}>
        <div className="op-grid op-grid--2 op-grid--3 op-grid--4 op-grid--5">
          <div>
            <div className="op-form-field__label">Product SKU</div>
            <div className="op-text-sm op-font-mono">{wo.productSkuId}</div>
          </div>
          <div>
            <div className="op-form-field__label">Status</div>
            <div>
              <span className={`op-badge ${STATUS_BADGE[wo.status] ?? "op-badge--neutral"}`}>
                {wo.status.replace(/_/g, " ")}
              </span>
            </div>
          </div>
          <div>
            <div className="op-form-field__label">Planned Qty</div>
            <div>{wo.plannedQuantity.toLocaleString()}</div>
          </div>
          {wo.actualQuantity !== undefined && (
            <div>
              <div className="op-form-field__label">Actual Qty</div>
              <div>{wo.actualQuantity.toLocaleString()}</div>
            </div>
          )}
          <div>
            <div className="op-form-field__label">Scheduled Start</div>
            <div>{new Date(wo.scheduledStart).toLocaleDateString()}</div>
          </div>
          <div>
            <div className="op-form-field__label">Scheduled End</div>
            <div>{new Date(wo.scheduledEnd).toLocaleDateString()}</div>
          </div>
          {wo.workCenter && (
            <div>
              <div className="op-form-field__label">Work Center</div>
              <div>{wo.workCenter}</div>
            </div>
          )}
          {wo.releasedAt && (
            <div>
              <div className="op-form-field__label">Released</div>
              <div>{new Date(wo.releasedAt).toLocaleString()}</div>
            </div>
          )}
          {wo.actualStart && (
            <div>
              <div className="op-form-field__label">Started</div>
              <div>{new Date(wo.actualStart).toLocaleString()}</div>
            </div>
          )}
          {wo.blockReason && (
            <div className="op-col-span-full">
              <div className="op-form-field__label">Block Reason</div>
              <div className="op-alert op-alert--danger" style={{ margin: 0 }}>{wo.blockReason}</div>
            </div>
          )}
        </div>
      </div>

      {/* Materials */}
      <div className="op-section__header" style={{ marginBottom: "0.75rem" }}>
        <div className="op-inline op-inline--justify-between op-inline--align-center">
          <h2 className="op-section__title op-inline op-inline--gap-sm">
            Materials
            {hasShortages && <span className="op-badge op-badge--warning op-badge--sm">shortage</span>}
          </h2>
          {canIssue && (
            <div className="op-inline op-inline--gap-sm">
              <button className="op-btn op-btn--secondary op-btn--sm" disabled={issueMutation.isPending || backflushMutation.isPending} onClick={() => { if (confirm("Issue all remaining materials for this work order?")) issueMutation.mutate(); }}>
                {issueMutation.isPending ? "Issuing…" : "Issue Remaining"}
              </button>
              <button className="op-btn op-btn--ghost op-btn--sm" disabled={issueMutation.isPending || backflushMutation.isPending} onClick={() => { if (confirm("Backflush materials for the planned quantity?")) backflushMutation.mutate(); }}>
                {backflushMutation.isPending ? "Backflushing…" : "Backflush"}
              </button>
            </div>
          )}
        </div>
      </div>

      {issueError && (
        <div className="op-alert op-alert--danger" role="alert" style={{ marginBottom: "0.75rem" }}>
          {issueError}
        </div>
      )}

      <DataTable<MaterialLine>
        columns={materialColumns}
        data={materialLines}
        loading={materialsQuery.isLoading}
        emptyMessage="No BOM materials found for this work order."
      />

      {/* Outputs */}
      <div className="op-section__header" style={{ marginTop: "2rem", marginBottom: "0.75rem" }}>
        <h2 className="op-section__title">Production Outputs</h2>
      </div>

      {canOutput && (
        <form
          className="op-card op-card--pad-md op-form"
          style={{ marginBottom: "1rem" }}
          onSubmit={(e) => {
            e.preventDefault();
            const quantity = Number(outputForm.quantity);
            if (!quantity || quantity <= 0) {
              setOutputError("A positive quantity is required.");
              return;
            }
            setOutputError(null);
            outputMutation.mutate();
          }}
        >
          <div className="op-form-grid op-grid--3 op-grid--5">
            <div className="op-form-field">
              <label className="op-form-field__label" htmlFor="out-qty">Quantity</label>
              <input id="out-qty" className="op-input" type="number" min="1" value={outputForm.quantity} onChange={(e) => setOutputForm((f) => ({ ...f, quantity: e.target.value }))} required />
            </div>
            <div className="op-form-field">
              <label className="op-form-field__label" htmlFor="out-lot">Batch / Lot</label>
              <input id="out-lot" className="op-input" value={outputForm.batchNumber} onChange={(e) => setOutputForm((f) => ({ ...f, batchNumber: e.target.value }))} placeholder="optional" />
            </div>
            <div className="op-form-field">
              <label className="op-form-field__label" htmlFor="out-serial">Serial No.</label>
              <input id="out-serial" className="op-input" value={outputForm.serialNumber} onChange={(e) => setOutputForm((f) => ({ ...f, serialNumber: e.target.value }))} placeholder="optional" />
            </div>
            <div className="op-form-field">
              <label className="op-form-field__label" htmlFor="out-quality">Quality Status</label>
              <select id="out-quality" className="op-select" value={outputForm.qualityStatus} onChange={(e) => setOutputForm((f) => ({ ...f, qualityStatus: e.target.value }))}>
                <option value="pending">Pending</option>
                <option value="passed">Passed</option>
                <option value="failed">Failed</option>
                <option value="quarantined">Quarantined</option>
              </select>
            </div>
            <div className="op-form-field">
              <label className="op-form-field__label" htmlFor="out-loc">Location</label>
              <input id="out-loc" className="op-input" value={outputForm.warehouseLocation} onChange={(e) => setOutputForm((f) => ({ ...f, warehouseLocation: e.target.value }))} />
            </div>
          </div>
          {outputError && <div className="op-alert op-alert--danger" style={{ marginTop: "0.75rem" }}>{outputError}</div>}
          <div className="op-form-actions op-form-actions--right">
            <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={outputMutation.isPending}>
              {outputMutation.isPending ? "Recording…" : "Record Output"}
            </button>
          </div>
        </form>
      )}

      <DataTable<WoOutput>
        columns={outputColumns}
        data={outputsQuery.data ?? []}
        loading={outputsQuery.isLoading}
        emptyMessage="No production outputs recorded for this work order."
      />

      {/* Status history */}
      <div className="op-section__header" style={{ marginTop: "2rem", marginBottom: "0.75rem" }}>
        <h2 className="op-section__title">Status History</h2>
      </div>

      <div className="op-card op-card--pad-md">
        {historyQuery.isLoading ? (
          <div className="op-spinner op-spinner--sm" />
        ) : (historyQuery.data ?? []).length === 0 ? (
          <p className="op-text-sm op-text-muted" style={{ margin: 0 }}>No status changes recorded yet.</p>
        ) : (
          <ol className="op-stack op-stack--gap-sm">
            {(historyQuery.data ?? []).map((h) => (
              <li key={h.id} className="op-inline op-inline--gap-sm op-inline--align-center">
                <span className="op-text-xs op-text-muted">{new Date(h.changedAt).toLocaleString()}</span>
                <span className="op-badge op-badge--neutral">{h.fromStatus?.replace(/_/g, " ") ?? "—"}</span>
                <span className="op-text-muted">→</span>
                <span className={`op-badge ${STATUS_BADGE[h.toStatus] ?? "op-badge--neutral"}`}>{h.toStatus.replace(/_/g, " ")}</span>
                {h.notes && <span className="op-text-xs op-text-muted">({h.notes})</span>}
              </li>
            ))}
          </ol>
        )}
      </div>
    </div>
  );
}
