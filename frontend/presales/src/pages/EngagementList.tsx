import React, { useState } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { format } from "date-fns";
import { customFetch } from "@workspace/api-client-react";

interface Engagement {
  id: string;
  title: string;
  customerName?: string;
  type: string;
  stage: string;
  ownerId: string;
  seId?: string;
  pmId?: string;
  estimatedValue?: string;
  scheduledAt?: string;
  rfpDeadline?: string;
  outcome?: string;
  createdAt: string;
  updatedAt: string;
}

const STAGES = ["discovery","assessment","proposal","demo","negotiation","won","lost"] as const;
const TYPES  = ["demo","poc","rfp","workshop","technical_review","pilot"] as const;

const STAGE_COLOR: Record<string, string> = {
  discovery: "op-badge--blue", assessment: "op-badge--yellow", proposal: "op-badge--purple",
  demo: "op-badge--info", negotiation: "op-badge--orange", won: "op-badge--success", lost: "op-badge--danger",
};
const TYPE_COLOR: Record<string, string> = {
  demo: "op-badge--blue", poc: "op-badge--purple", rfp: "op-badge--orange",
  workshop: "op-badge--teal", technical_review: "op-badge--yellow", pilot: "op-badge--info",
};

const fmt = (n: number) =>
  n >= 1_000_000 ? `$${(n/1_000_000).toFixed(1)}M` : n >= 1_000 ? `$${(n/1_000).toFixed(0)}K` : `$${n}`;

function CreateEngagementModal({ onClose, prefill }: { onClose: () => void; prefill?: Record<string, string> }) {
  const qc = useQueryClient();
  const { t: _t } = useTranslation();
  const [form, setForm] = useState({
    title: prefill?.title ?? "",
    customerName: prefill?.customerName ?? "",
    type: "demo",
    stage: "discovery",
    estimatedValue: prefill?.estimatedValue ?? "",
    scheduledAt: "",
    rfpDeadline: "",
    opportunityId: prefill?.opportunityId ?? "",
  });

  const create = useMutation({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<Engagement>("/api/presales/engagements", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["engagements"] }); toast.success("Engagement created"); onClose(); },
    onError: () => toast.error("Failed to create engagement"),
  });

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const payload: Record<string, unknown> = { ...form };
    if (!form.estimatedValue) delete payload["estimatedValue"];
    if (!form.scheduledAt)    delete payload["scheduledAt"];
    if (!form.rfpDeadline)    delete payload["rfpDeadline"];
    create.mutate(payload);
  }

  return (
    <div className="op-overlay" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="op-section-card" style={{ maxWidth:"36rem", width:"100%" }}>
        <div className="op-section-card__header"><h2>New Engagement</h2></div>
        <div className="op-section-card__body">
        <form id="new-engagement-form" onSubmit={handleSubmit} className="op-section-card">
          <div className="op-form-row">
            <div className="op-form-field" style={{ flex:2 }}>
              <label className="op-form-field__label">Title *</label>
              <input className="op-input" required value={form.title} onChange={e => setForm(p=>({...p,title:e.target.value}))} placeholder="e.g. Acme Corp ERP Evaluation" />
            </div>
            <div className="op-form-field">
              <label className="op-form-field__label">Type</label>
              <select className="op-select" value={form.type} onChange={e => setForm(p=>({...p,type:e.target.value}))}>
                {TYPES.map(t => <option key={t} value={t}>{t.replace(/_/g," ").replace(/\b\w/g,c=>c.toUpperCase())}</option>)}
              </select>
            </div>
          </div>
          <div className="op-form-row">
            <div className="op-form-field" style={{ flex:2 }}>
              <label className="op-form-field__label">Customer Name</label>
              <input className="op-input" value={form.customerName} onChange={e => setForm(p=>({...p,customerName:e.target.value}))} placeholder="e.g. Acme Corp" />
            </div>
            <div className="op-form-field">
              <label className="op-form-field__label">Stage</label>
              <select className="op-select" value={form.stage} onChange={e => setForm(p=>({...p,stage:e.target.value}))}>
                {STAGES.map(s => <option key={s} value={s}>{s.charAt(0).toUpperCase()+s.slice(1)}</option>)}
              </select>
            </div>
          </div>
          <div className="op-form-row">
            <div className="op-form-field">
              <label className="op-form-field__label">Estimated Value ($)</label>
              <input className="op-input" type="number" min={0} value={form.estimatedValue} onChange={e => setForm(p=>({...p,estimatedValue:e.target.value}))} placeholder="0" />
            </div>
            <div className="op-form-field">
              <label className="op-form-field__label">{form.type === "rfp" ? "RFP Deadline" : "Scheduled At"}</label>
              <input className="op-input" type="datetime-local"
                value={form.type === "rfp" ? form.rfpDeadline : form.scheduledAt}
                onChange={e => setForm(p => form.type === "rfp" ? {...p,rfpDeadline:e.target.value} : {...p,scheduledAt:e.target.value})} />
            </div>
          </div>
        </form>
        </div>
        <div className="op-section-card__footer">
          <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={onClose}>Cancel</button>
          <button type="submit" form="new-engagement-form" className="op-btn op-btn--primary op-btn--sm" disabled={create.isPending}>
            {create.isPending ? "Creating…" : "Create Engagement"}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function EngagementList() {
  const navigate = useNavigate();
  const location = useLocation();
  const { t: _t } = useTranslation();
  const params = new URLSearchParams(location.search);
  const prefill = params.has("opportunityId") ? {
    opportunityId: params.get("opportunityId") ?? "",
    title:         params.get("title") ?? "",
    customerName:  params.get("customerName") ?? "",
    estimatedValue: params.get("estimatedValue") ?? "",
  } : undefined;

  const [stageFilter, setStageFilter] = useState("");
  const [typeFilter, setTypeFilter]   = useState("");
  const [search, setSearch]           = useState("");
  const [showCreate, setShowCreate]   = useState(!!prefill);

  const { data: engagements = [], isLoading } = useQuery<Engagement[]>({
    queryKey: ["engagements"],
    queryFn: () => customFetch<Engagement[]>("/api/presales/engagements"),
  });

  const qc = useQueryClient();
  const advance = useMutation({
    mutationFn: (id: string) => customFetch<Engagement>(`/api/presales/engagements/${id}/advance`, { method: "POST" }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["engagements"] }); toast.success("Stage advanced"); },
    onError: () => toast.error("Failed to advance stage"),
  });

  const filtered = engagements.filter(e => {
    if (stageFilter && e.stage !== stageFilter) return false;
    if (typeFilter  && e.type  !== typeFilter)  return false;
    if (search && !e.title.toLowerCase().includes(search.toLowerCase()) &&
        !(e.customerName ?? "").toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });

  const stageCounts = STAGES.reduce<Record<string,number>>((a,s) => { a[s]=engagements.filter(e=>e.stage===s).length; return a; }, {});
  const typeCounts  = TYPES.reduce<Record<string,number>>((a,t)  => { a[t]=engagements.filter(e=>e.type===t).length;  return a; }, {});

  // Pipeline value
  const pipelineValue = engagements
    .filter(e => !["won","lost"].includes(e.stage))
    .reduce((s,e) => s + Number(e.estimatedValue ?? 0), 0);

  return (
    <div className="op-page">
      {/* Header */}
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">Engagements</h1>
          <p className="op-page-subtitle">Track demos, POCs, RFPs and workshops from discovery to close</p>
        </div>
        <div className="op-header-actions">
          <button className="op-btn op-btn--primary op-btn--sm" onClick={() => setShowCreate(true)}>+ New Engagement</button>
        </div>
      </div>

      {/* Pipeline KPIs */}
      <div className="op-stats-grid op-grid op-grid--4">
        {[
          { label:"Total",    value: engagements.length,                                          color:"var(--op-accent)" },
          { label:"Active",   value: engagements.filter(e=>!["won","lost"].includes(e.stage)).length, color:"var(--op-warning)" },
          { label:"Won",      value: engagements.filter(e=>e.stage==="won").length,               color:"var(--op-success)" },
          { label:"Pipeline", value: fmt(pipelineValue),                                          color:"var(--op-chart-3)" },
        ].map(k => (
          <div key={k.label} className="op-stat-card">
            <div>
              <div className="op-stat-card__label">{k.label}</div>
              <div className="op-stat-card__value" style={{ color: k.color }}>{k.value}</div>
            </div>
          </div>
        ))}
      </div>

      {/* Filters */}
      <div className="op-search-wrap">
        <div className="op-search-icon">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/></svg>
        </div>
        <input className="op-search-input" placeholder="Search title or customer…"
          value={search} onChange={e => setSearch(e.target.value)} />

        <div style={{ display:"flex", gap:"0.375rem", flexWrap:"wrap" }}>
          <button onClick={()=>setStageFilter("")}
            className={`op-btn op-btn--sm ${!stageFilter ? "op-btn--primary" : "op-btn--ghost"}`}>
            All Stages
          </button>
          {STAGES.map(s => (
            <button key={s} onClick={()=>setStageFilter(stageFilter===s?"":s)}
              className={`op-btn op-btn--sm ${stageFilter===s ? "op-btn--primary" : "op-btn--ghost"}`}>
              {s.charAt(0).toUpperCase()+s.slice(1)} ({stageCounts[s]??0})
            </button>
          ))}
        </div>

        <div style={{ display:"flex", gap:"0.375rem", flexWrap:"wrap" }}>
          <button onClick={()=>setTypeFilter("")}
            className={`op-btn op-btn--sm ${!typeFilter ? "op-btn--secondary" : "op-btn--ghost"}`}>
            All Types
          </button>
          {TYPES.filter(t => (typeCounts[t]??0) > 0).map(t => (
            <button key={t} onClick={()=>setTypeFilter(typeFilter===t?"":t)}
              className={`op-btn op-btn--sm ${typeFilter===t ? "op-btn--secondary" : "op-btn--ghost"}`}>
              {t.replace(/_/g," ").replace(/\b\w/g,c=>c.toUpperCase())} ({typeCounts[t]??0})
            </button>
          ))}
        </div>
      </div>

      {/* Table */}
      {isLoading ? (
        <div style={{ display:"flex", flexDirection:"column", gap:"0.5rem" }}>
          {[1,2,3,4,5].map(i => <div key={i} className="op-skeleton" style={{ height:"3.5rem", borderRadius:6 }} />)}
        </div>
      ) : filtered.length === 0 ? (
        <div className="op-empty-state">
          <div className="op-empty-state__icon">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>
          </div>
          <div className="op-empty-state__title">No engagements found</div>
          <div className="op-empty-state__description">
            {stageFilter || typeFilter || search ? "Try adjusting your filters." : "Create your first presales engagement."}
          </div>
          <button className="op-btn op-btn--primary op-btn--sm" onClick={() => setShowCreate(true)}>+ New Engagement</button>
        </div>
      ) : (
        <div className="op-table-wrapper">
          <table className="op-table">
            <thead>
              <tr>
                <th>Title</th>
                <th>Customer</th>
                <th>Type</th>
                <th>Stage</th>
                <th>Est. Value</th>
                <th>Scheduled</th>
                <th>SE / Owner</th>
                <th>Created</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map(eng => (
                <tr key={eng.id} onClick={() => navigate(`/presales/engagements/${eng.id}`)}>
                  <td style={{ fontWeight:600, color:"var(--op-accent)" }}>{eng.title}</td>
                  <td>{eng.customerName ?? "—"}</td>
                  <td><span className={`op-badge ${TYPE_COLOR[eng.type]??""}`}>{eng.type.replace(/_/g," ").replace(/\b\w/g,c=>c.toUpperCase())}</span></td>
                  <td><span className={`op-badge ${STAGE_COLOR[eng.stage]??""}`}>{eng.stage.charAt(0).toUpperCase()+eng.stage.slice(1)}</span></td>
                  <td style={{ fontWeight:600 }}>{eng.estimatedValue ? fmt(Number(eng.estimatedValue)) : "—"}</td>
                  <td style={{ fontSize:12, color:"var(--op-muted)" }}>
                    {eng.scheduledAt ? format(new Date(eng.scheduledAt),"MMM d, HH:mm") :
                     eng.rfpDeadline ? <span style={{ color:"var(--op-danger)" }}>RFP: {format(new Date(eng.rfpDeadline),"MMM d")}</span> : "—"}
                  </td>
                  <td style={{ fontSize:12, color:"var(--op-muted)" }}>{eng.seId ? "SE assigned" : "Owner assigned"}</td>
                  <td style={{ fontSize:12, color:"var(--op-muted)" }}>{format(new Date(eng.createdAt),"MMM d, yyyy")}</td>
                  <td>
                    <div style={{ display:"flex", gap:4 }} onClick={e => e.stopPropagation()}>
                      <button className="op-btn op-btn--ghost op-btn--xs"
                        onClick={() => navigate(`/presales/engagements/${eng.id}`)}>View</button>
                      {!["won","lost"].includes(eng.stage) && (
                        <button className="op-btn op-btn--secondary op-btn--xs"
                          disabled={advance.isPending}
                          onClick={() => advance.mutate(eng.id)}>Advance →</button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {showCreate && <CreateEngagementModal onClose={() => setShowCreate(false)} prefill={prefill} />}
    </div>
  );
}

