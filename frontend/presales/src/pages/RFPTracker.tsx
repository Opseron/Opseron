import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { format, differenceInDays } from "date-fns";
import { customFetch } from "@workspace/api-client-react";

interface RFP {
  id: string;
  title: string;
  customerName?: string;
  stage: string;
  rfpDeadline?: string;
  estimatedValue?: string;
  seId?: string;
  ownerId: string;
  outcome?: string;
  createdAt: string;
}

const STAGE_COLOR: Record<string, string> = {
  discovery:"op-badge--blue", assessment:"op-badge--yellow", proposal:"op-badge--purple",
  demo:"op-badge--info", negotiation:"op-badge--orange", won:"op-badge--success", lost:"op-badge--danger",
};

function deadlineBadge(deadline?: string) {
  if (!deadline) return null;
  const days = differenceInDays(new Date(deadline), new Date());
  if (days < 0)  return <span className="op-badge op-badge--danger">Overdue {Math.abs(days)}d</span>;
  if (days <= 3) return <span className="op-badge op-badge--danger">Due in {days}d</span>;
  if (days <= 7) return <span className="op-badge op-badge--warning">Due in {days}d</span>;
  return <span className="op-badge op-badge--neutral">Due in {days}d</span>;
}

export default function RFPTracker() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [stageFilter, setStageFilter] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({ title:"", customerName:"", rfpDeadline:"", estimatedValue:"" });

  const { data: rfps = [], isLoading } = useQuery<RFP[]>({
    queryKey: ["rfps"],
    queryFn: () => customFetch<RFP[]>("/api/presales/rfps"),
  });

  const create = useMutation({
    mutationFn: (data: Record<string,unknown>) =>
      customFetch<RFP>("/api/presales/engagements", { method: "POST", body: JSON.stringify({ ...data, type:"rfp", stage:"discovery" }) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey:["rfps"] }); toast.success("RFP created"); setShowCreate(false); },
    onError: () => toast.error("Failed to create RFP"),
  });

  const advance = useMutation({
    mutationFn: (id: string) => customFetch<RFP>(`/api/presales/engagements/${id}/advance`, { method: "POST" }),
    onSuccess: () => { qc.invalidateQueries({ queryKey:["rfps"] }); toast.success("Stage advanced"); },
  });

  const filtered = stageFilter ? rfps.filter(r => r.stage === stageFilter) : rfps;

  // Sort by deadline urgency
  const sorted = [...filtered].sort((a,b) => {
    if (!a.rfpDeadline && !b.rfpDeadline) return 0;
    if (!a.rfpDeadline) return 1;
    if (!b.rfpDeadline) return -1;
    return new Date(a.rfpDeadline).getTime() - new Date(b.rfpDeadline).getTime();
  });

  const overdue  = rfps.filter(r => r.rfpDeadline && differenceInDays(new Date(r.rfpDeadline), new Date()) < 0 && !["won","lost"].includes(r.stage)).length;
  const dueSoon  = rfps.filter(r => r.rfpDeadline && differenceInDays(new Date(r.rfpDeadline), new Date()) <= 7 && differenceInDays(new Date(r.rfpDeadline), new Date()) >= 0).length;
  const pipeline = rfps.filter(r => !["won","lost"].includes(r.stage)).reduce((s,r) => s + Number(r.estimatedValue??0), 0);

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">RFP Tracker</h1>
          <p className="op-page-subtitle">Track Request for Proposals — deadlines, stages and response status</p>
        </div>
        <div className="op-header-actions">
          <button className="op-btn op-btn--primary op-btn--sm" onClick={() => setShowCreate(true)}>+ New RFP</button>
        </div>
      </div>

      {/* KPIs */}
      <div className="op-stats-grid op-grid op-grid--4">
        {[
          { label:"Total RFPs",    value: rfps.length,                                                                    color:"var(--op-accent)" },
          { label:"Overdue",       value: overdue,                                                                        color:"var(--op-danger)" },
          { label:"Due This Week", value: dueSoon,                                                                        color:"var(--op-warning)" },
          { label:"Pipeline Value",value: pipeline >= 1_000_000 ? `$${(pipeline/1_000_000).toFixed(1)}M` : pipeline >= 1_000 ? `$${(pipeline/1_000).toFixed(0)}K` : `$${pipeline}`, color:"var(--op-success)" },
        ].map(k => (
          <div key={k.label} className="op-stat-card">
            <div>
              <div className="op-stat-card__label">{k.label}</div>
              <div className="op-stat-card__value" style={{ color:k.color }}>{k.value}</div>
            </div>
          </div>
        ))}
      </div>

      {/* Stage filter */}
      <div style={{ display:"flex", gap:"0.375rem", flexWrap:"wrap", marginBottom:"1rem" }}>
        {["","discovery","assessment","proposal","negotiation","won","lost"].map(s => (
          <button key={s} onClick={() => setStageFilter(s)}
            className={`op-btn op-btn--sm ${stageFilter===s ? "op-btn--primary" : "op-btn--ghost"}`}>
            {s ? s.charAt(0).toUpperCase()+s.slice(1) : "All"}
          </button>
        ))}
      </div>

      {/* Create modal */}
      {showCreate && (
        <div className="op-overlay" onClick={e => { if (e.target===e.currentTarget) setShowCreate(false); }}>
          <div className="op-section-card" style={{ maxWidth:"32rem", width:"100%" }}>
            <div className="op-section-card__header"><h2>New RFP</h2></div>
            <div className="op-section-card__body">
            <form id="new-rfp-form" onSubmit={e => { e.preventDefault(); create.mutate({ ...form }); }}>
              <div className="op-form-field">
                <label className="op-form-field__label">RFP Title *</label>
                <input className="op-input" required value={form.title} onChange={e => setForm(p=>({...p,title:e.target.value}))} placeholder="e.g. Acme Corp ERP RFP 2026" />
              </div>
              <div className="op-form-row">
                <div className="op-form-field" style={{ flex:2 }}>
                  <label className="op-form-field__label">Customer</label>
                  <input className="op-input" value={form.customerName} onChange={e => setForm(p=>({...p,customerName:e.target.value}))} placeholder="Customer name" />
                </div>
                <div className="op-form-field">
                  <label className="op-form-field__label">Est. Value ($)</label>
                  <input className="op-input" type="number" min={0} value={form.estimatedValue} onChange={e => setForm(p=>({...p,estimatedValue:e.target.value}))} placeholder="0" />
                </div>
              </div>
              <div className="op-form-field">
                <label className="op-form-field__label">RFP Deadline *</label>
                <input className="op-input" type="datetime-local" required value={form.rfpDeadline} onChange={e => setForm(p=>({...p,rfpDeadline:e.target.value}))} />
              </div>
            </form>
            </div>
            <div className="op-section-card__footer">
              <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={() => setShowCreate(false)}>Cancel</button>
              <button type="submit" form="new-rfp-form" className="op-btn op-btn--primary op-btn--sm" disabled={create.isPending}>
                {create.isPending ? "Creating…" : "Create RFP"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Table */}
      {isLoading ? (
        <div style={{ display:"flex", flexDirection:"column", gap:"0.5rem" }}>
          {[1,2,3,4].map(i => <div key={i} className="op-skeleton" style={{ height:"3.5rem", borderRadius:6 }} />)}
        </div>
      ) : sorted.length === 0 ? (
        <div className="op-empty-state">
          <div className="op-empty-state__title">No RFPs found</div>
          <div className="op-empty-state__description">Create your first RFP to start tracking.</div>
          <button className="op-btn op-btn--primary op-btn--sm" onClick={() => setShowCreate(true)}>+ New RFP</button>
        </div>
      ) : (
        <div className="op-table-wrapper">
          <table className="op-table">
            <thead>
              <tr>
                <th>RFP Title</th>
                <th>Customer</th>
                <th>Stage</th>
                <th>Deadline</th>
                <th>Urgency</th>
                <th>Est. Value</th>
                <th>SE / Owner</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {sorted.map(rfp => (
                <tr key={rfp.id} style={{ cursor:"pointer" }} onClick={() => navigate(`/presales/engagements/${rfp.id}`)}>
                  <td style={{ fontWeight:600, color:"var(--op-accent)" }}>{rfp.title}</td>
                  <td>{rfp.customerName ?? "—"}</td>
                  <td><span className={`op-badge ${STAGE_COLOR[rfp.stage]??""}`}>{rfp.stage.charAt(0).toUpperCase()+rfp.stage.slice(1)}</span></td>
                  <td style={{ fontSize:12 }}>
                    {rfp.rfpDeadline ? format(new Date(rfp.rfpDeadline),"MMM d, yyyy") : "—"}
                  </td>
                  <td>{deadlineBadge(rfp.rfpDeadline)}</td>
                  <td style={{ fontWeight:600 }}>{rfp.estimatedValue ? `$${Number(rfp.estimatedValue).toLocaleString()}` : "—"}</td>
                  <td style={{ fontSize:12, color:"var(--op-muted)" }}>{rfp.seId ? "SE assigned" : "Owner assigned"}</td>
                  <td>
                    <div style={{ display:"flex", gap:4 }} onClick={e => e.stopPropagation()}>
                      <button className="op-btn op-btn--ghost op-btn--xs" onClick={() => navigate(`/presales/engagements/${rfp.id}`)}>View</button>
                      {!["won","lost"].includes(rfp.stage) && (
                        <button className="op-btn op-btn--secondary op-btn--xs" disabled={advance.isPending}
                          onClick={() => advance.mutate(rfp.id)}>Advance →</button>
                      )}
                    </div>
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

