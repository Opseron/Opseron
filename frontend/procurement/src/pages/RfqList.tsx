import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { customFetch } from "@workspace/api-client-react";
import { FileQuestion, AlertTriangle } from "lucide-react";
import { ListPageLayout } from "@shared/components/ListPageLayout";

interface RfqVendor { id: string; vendorId: string; sentAt: string | null; quotedPrice: string | null; currency: string; leadTimeDays: number | null; respondedAt: string | null; notes: string | null; }
interface Rfq { id: string; rfqNumber: string; title: string; description: string | null; responseDeadline: string | null; status: "draft" | "sent" | "closed" | "awarded" | "cancelled"; awardedVendorId: string | null; createdAt: string; vendors?: RfqVendor[]; }

const STATUS_BADGE: Record<string, string> = { draft: "op-badge--neutral", sent: "op-badge--info", closed: "op-badge--warning", awarded: "op-badge--success", cancelled: "op-badge--danger" };

function VendorResponsesPanel({ rfq, onClose }: { rfq: Rfq; onClose: () => void }) {
  const vendors = rfq.vendors ?? [];
  const responded = vendors.filter(v => v.respondedAt !== null);
  return (
    <div className="op-overlay" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="op-card" style={{ maxWidth: "44rem", width: "100%", margin: "2rem auto" }}>
        <div className="op-card__header" style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", padding: "var(--op-space-4)" }}>
          <div><h2>{rfq.rfqNumber} — Vendor Responses</h2><p style={{ margin: "4px 0 0", color: "var(--op-muted)", fontSize: 13 }}>{rfq.title}</p></div>
          <button onClick={onClose} className="op-btn op-btn--ghost op-btn--sm" style={{ fontSize: 18 }}>×</button>
        </div>
        <div className="op-card__body" style={{ padding: "0 var(--op-space-4) var(--op-space-4)" }}>
        <div className="op-stats-grid op-grid op-grid--3" style={{ marginBottom: "1rem" }}>
          <div className="op-stat-card op-card op-card--pad-md"><div><div className="op-stat-card__label">Vendors Invited</div><div className="op-stat-card__value">{vendors.length}</div></div></div>
          <div className="op-stat-card op-card op-card--pad-md"><div><div className="op-stat-card__label">Responded</div><div className="op-stat-card__value">{responded.length}</div></div></div>
          <div className="op-stat-card op-card op-card--pad-md"><div><div className="op-stat-card__label">Response Rate</div><div className="op-stat-card__value">{vendors.length > 0 ? Math.round((responded.length / vendors.length) * 100) : 0}%</div></div></div>
        </div>
        {vendors.length === 0 ? <div className="op-empty-state" style={{ padding: "2rem" }}>No vendors invited to this RFQ yet.</div> : (
          <div className="op-table-wrapper">
          <table className="op-table">
            <thead><tr><th style={{ textAlign: "left" }}>Vendor ID</th><th style={{ textAlign: "right" }}>Quoted Price</th><th style={{ textAlign: "center" }}>Lead Time</th><th style={{ textAlign: "center" }}>Status</th><th style={{ textAlign: "left" }}>Responded</th></tr></thead>
            <tbody>{vendors.map(v => (
              <tr key={v.id}>
                <td className="op-text-muted op-text-xs" style={{ fontFamily: "monospace" }}>{v.vendorId.slice(0, 8)}…</td>
                <td style={{ textAlign: "right" }}>{v.quotedPrice ? `${v.currency} ${Number(v.quotedPrice).toLocaleString("en-US", { minimumFractionDigits: 2 })}` : <span className="op-text-muted op-text-xs">—</span>}</td>
                <td style={{ textAlign: "center" }}>{v.leadTimeDays != null ? `${v.leadTimeDays}d` : <span className="op-text-muted op-text-xs">—</span>}</td>
                <td style={{ textAlign: "center" }}>{v.respondedAt ? <span className="op-badge op-badge--success">Responded</span> : v.sentAt ? <span className="op-badge op-badge--warning">Awaiting</span> : <span className="op-badge op-badge--neutral">Not Sent</span>}</td>
                <td className="op-text-muted op-text-xs">{v.respondedAt ? new Date(v.respondedAt).toLocaleDateString() : "—"}</td>
              </tr>
            ))}</tbody>
          </table>
          </div>
        )}
        </div>
      </div>
    </div>
  );
}

export default function RfqList() {
  const qc = useQueryClient();
  const [selectedRfq, setSelectedRfq] = useState<Rfq | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const { data: rfqs = [], isLoading } = useQuery<Rfq[]>({ queryKey: ["/api/procurement/rfqs"], queryFn: () => customFetch<Rfq[]>("/api/procurement/rfqs") });
  const sendRfq = useMutation({ mutationFn: (id: string) => customFetch<unknown>(`/api/procurement/rfqs/${id}/send`, { method: "POST" }), onSuccess: () => qc.invalidateQueries({ queryKey: ["/api/procurement/rfqs"] }) });

  const filtered = statusFilter === "all" ? rfqs : rfqs.filter(r => r.status === statusFilter);
  const sentCount = rfqs.filter(r => r.status === "sent").length;
  const awardedCount = rfqs.filter(r => r.status === "awarded").length;
  const draftCount = rfqs.filter(r => r.status === "draft").length;
  const isOverdue = (rfq: Rfq) => rfq.responseDeadline && rfq.status === "sent" && new Date(rfq.responseDeadline) < new Date();

  return (
    <ListPageLayout title="Request for Quotations" subtitle="Manage RFQs and track vendor responses" icon={FileQuestion} isLoading={isLoading} showEmptyState={filtered.length === 0} emptyState={{ icon: FileQuestion, title: "No RFQs found", description: "No RFQs match your filters" }}>
      <div className="op-stats-grid op-grid op-grid--4">
        <div className="op-stat-card op-card op-card--pad-md"><div><div className="op-stat-card__label">Total RFQs</div><div className="op-stat-card__value">{rfqs.length}</div></div></div>
        <div className="op-stat-card op-card op-card--pad-md"><div><div className="op-stat-card__label">Drafts</div><div className="op-stat-card__value">{draftCount}</div></div></div>
        <div className="op-stat-card op-card op-card--pad-md"><div><div className="op-stat-card__label">Sent / Awaiting</div><div className="op-stat-card__value">{sentCount}</div></div></div>
        <div className="op-stat-card op-card op-card--pad-md"><div><div className="op-stat-card__label">Awarded</div><div className="op-stat-card__value">{awardedCount}</div></div></div>
      </div>
      <div className="op-filter-bar" style={{ padding: "0.75rem 1rem", borderBottom: "1px solid var(--op-border)" }}>
        {["all", "draft", "sent", "closed", "awarded", "cancelled"].map(s => (
          <button key={s} className={`op-btn op-btn--sm ${statusFilter === s ? "op-btn--primary" : "op-btn--secondary"}`} onClick={() => setStatusFilter(s)}>{s === "all" ? "All" : s.charAt(0).toUpperCase() + s.slice(1)}</button>
        ))}
      </div>
      <div className="op-table-wrapper">
        <table className="op-table">
          <thead><tr><th style={{ textAlign: "left" }}>RFQ #</th><th style={{ textAlign: "left" }}>Title</th><th style={{ textAlign: "center" }}>Status</th><th style={{ textAlign: "center" }}>Deadline</th><th style={{ textAlign: "center" }}>Vendors</th><th style={{ textAlign: "center" }}>Actions</th></tr></thead>
          <tbody>{filtered.map(rfq => { const overdue = isOverdue(rfq); const vendorCount = rfq.vendors?.length ?? 0; const respondedCount = rfq.vendors?.filter(v => v.respondedAt).length ?? 0; return (
            <tr key={rfq.id}>
              <td style={{ fontWeight: 500 }}>{rfq.rfqNumber}</td>
              <td>{rfq.title}</td>
              <td style={{ textAlign: "center" }}><span className={`op-badge ${STATUS_BADGE[rfq.status] ?? "op-badge--neutral"}`}>{rfq.status}</span></td>
              <td style={{ textAlign: "center" }}>{rfq.responseDeadline ? <span style={{ color: overdue ? "var(--op-danger)" : "inherit", fontWeight: overdue ? 600 : 400, display: "inline-flex", alignItems: "center", gap: 4 }}>{new Date(rfq.responseDeadline).toLocaleDateString()}{overdue ? <AlertTriangle size={11} /> : null}</span> : "—"}</td>
              <td style={{ textAlign: "center" }}>{vendorCount > 0 ? <span className="op-text-muted op-text-xs" style={{ display: "inline" }}><span style={{ color: "var(--op-success)", fontWeight: 600 }}>{respondedCount}</span><span style={{ color: "var(--op-muted)" }}>/{vendorCount}</span></span> : <span className="op-text-muted op-text-xs">—</span>}</td>
              <td style={{ textAlign: "center" }}><div className="op-header-actions" style={{ justifyContent: "center" }}>{rfq.status === "draft" && <button className="op-btn op-btn--sm op-btn--secondary" onClick={() => sendRfq.mutate(rfq.id)} disabled={sendRfq.isPending}>Send</button>}<button className="op-btn op-btn--sm op-btn--ghost" onClick={() => setSelectedRfq(rfq)}>Responses</button></div></td>
            </tr>
          ); })}</tbody>
        </table>
      </div>
      {selectedRfq && <VendorResponsesPanel rfq={selectedRfq} onClose={() => setSelectedRfq(null)} />}
    </ListPageLayout>
  );
}
