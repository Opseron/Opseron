import React, { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useListPurchaseRequests, getListPurchaseRequestsQueryKey, useCreatePurchaseRequest, useApprovePurchaseRequest } from "@workspace/api-client-react";
import type { PurchaseRequest } from "@workspace/api-client-react";
import { FileCheck } from "lucide-react";
import { ListPageLayout } from "@shared/components/ListPageLayout";
import { DataTable } from "@shared/components/data/DataTable";
import type { Column } from "@shared/components/data/DataTable";

const STATUS_BADGE: Record<string, string> = { draft: "op-badge--neutral", pending_approval: "op-badge--warning", approved: "op-badge--success", rejected: "op-badge--danger", converted: "op-badge--info" };
const EMPTY_FORM = { justification: "", estimatedCost: "", currency: "USD" };

export default function PurchaseRequestsList() {
  const qc = useQueryClient();
  const { data: requests, isLoading } = useListPurchaseRequests();
  const createRequest = useCreatePurchaseRequest({ mutation: { onSuccess: () => qc.invalidateQueries({ queryKey: getListPurchaseRequestsQueryKey() }) } });
  const approveRequest = useApprovePurchaseRequest({ mutation: { onSuccess: () => qc.invalidateQueries({ queryKey: getListPurchaseRequestsQueryKey() }) } });
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);

  const list: PurchaseRequest[] = Array.isArray(requests) ? requests as PurchaseRequest[] : [];
  const pendingCount = list.filter((r: PurchaseRequest) => r.status === "pending_approval").length;
  const approvedCount = list.filter((r: PurchaseRequest) => r.status === "approved").length;

  const columns: Column<PurchaseRequest>[] = [
    { key: "justification", header: "Justification" },
    { key: "estimatedCost", header: "Est. Cost", width: "120px", render: (v, row) => v ? `${row.currency} ${Number(v).toLocaleString("en-US", { minimumFractionDigits: 2 })}` : "—" },
    { key: "status", header: "Status", width: "140px", render: (v) => { const s = v as string; return <span className={`op-badge ${STATUS_BADGE[s] ?? "op-badge--neutral"}`}>{s.replace(/_/g, " ")}</span>; } },
    { key: "createdAt", header: "Created", width: "110px", render: (v) => v ? new Date(v as string).toLocaleDateString() : "—" },
    { key: "id", header: "Actions", width: "120px", render: (_, row) => row.status === "pending_approval" ? <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => approveRequest.mutate({ id: row.id })} disabled={approveRequest.isPending}>Approve</button> : null },
  ];

  return (
    <ListPageLayout title="Purchase Requests" subtitle="Submit and approve purchase requests before converting to purchase orders" icon={FileCheck} onCreateNew={() => setShowForm(true)} createButtonLabel="New Request" isLoading={isLoading} showEmptyState={list.length === 0 && !showForm} emptyState={{ icon: FileCheck, title: "No purchase requests found", description: "Create your first request above" }}>
      <div className="stats-bar">
        <div className="stats-grid">
          <div className="stat-card"><div><div className="stat-label">Total Requests</div><div className="stat-value">{list.length}</div></div></div>
          <div className="stat-card"><div><div className="stat-label">Pending Approval</div><div className="stat-value">{pendingCount}</div></div></div>
          <div className="stat-card"><div><div className="stat-label">Approved</div><div className="stat-value">{approvedCount}</div></div></div>
        </div>
      </div>
      {showForm && (
        <form onSubmit={(e) => { e.preventDefault(); createRequest.mutate({ data: { ...form, estimatedCost: form.estimatedCost || undefined } }, { onSuccess: () => { setShowForm(false); setForm(EMPTY_FORM); } }); }} className="op-section-card" style={{ borderBottom: "1px solid var(--op-border)", borderRadius: 0 }}>
          <div style={{display:"flex",gap:"var(--op-space-3)",flexWrap:"wrap"}}>
            <div className="op-form-group" style={{ gridColumn: "1 / -1" }}><label className="op-form-label">Justification</label><textarea className="op-input" rows={2} value={form.justification} onChange={e => setForm(f => ({ ...f, justification: e.target.value }))} required /></div>
            <div className="op-form-group"><label className="op-form-label">Estimated Cost</label><input className="op-input" type="number" step="0.01" min="0" value={form.estimatedCost} onChange={e => setForm(f => ({ ...f, estimatedCost: e.target.value }))} /></div>
            <div className="op-form-group"><label className="op-form-label">Currency</label><select className="op-input" value={form.currency} onChange={e => setForm(f => ({ ...f, currency: e.target.value }))}><option value="USD">USD</option><option value="EUR">EUR</option><option value="GBP">GBP</option></select></div>
          </div>
          <div className="op-form-actions">
            <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={createRequest.isPending}>{createRequest.isPending ? "Submitting…" : "Submit"}</button>
            <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={() => setShowForm(false)}>Cancel</button>
          </div>
        </form>
      )}
      <DataTable<PurchaseRequest> columns={columns} data={list} loading={isLoading} emptyMessage="No purchase requests found." />
    </ListPageLayout>
  );
}

