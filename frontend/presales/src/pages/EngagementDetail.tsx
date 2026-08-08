import React, { useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { format, differenceInDays } from "date-fns";
import api from "@shared/lib/apiClient";

// ── Types ─────────────────────────────────────────────────────────────────────

interface Engagement {
  id: string;
  title: string;
  customerName?: string;
  type: string;
  stage: string;
  ownerId: string;
  seId?: string;
  pmId?: string;
  opportunityId?: string;
  estimatedValue?: string;
  scheduledAt?: string;
  rfpDeadline?: string;
  demoNotes?: string;
  outcome?: string;
  competitorInfo?: string;
  createdAt: string;
  updatedAt: string;
}

interface Assessment {
  id: string;
  customerRequirements?: string;
  technicalConstraints?: string;
  recommendedSolution?: string;
  notes?: string;
}

interface BomItem {
  id: string;
  skuCode?: string;
  description?: string;
  quantity: number;
  unitPrice?: string;
}

interface LinkedQuote {
  id: string;
  quoteNumber: string;
  title: string;
  status: string;
  total?: string;
  currency?: string;
}

interface LinkedOpportunity {
  id: string;
  name?: string;
  stage?: string;
  estimatedValue?: string;
  closeProbability?: number;
  companyName?: string;
  closeDate?: string;
}

// ── Hooks ─────────────────────────────────────────────────────────────────────

function useEngagement(id: string) {
  return useQuery<Engagement>({
    queryKey: ["engagement", id],
    queryFn: () => api.get(`/api/presales/engagements/${id}`).then(r => r.data),
    enabled: !!id,
  });
}

function useEngagementAssessment(id: string) {
  return useQuery<Assessment>({
    queryKey: ["engagement-assessment", id],
    queryFn: () => api.get(`/api/presales/engagements/${id}/assessment`).then(r => r.data),
    enabled: !!id,
    retry: false,
  });
}

function useEngagementBom(id: string) {
  return useQuery<BomItem[]>({
    queryKey: ["engagement-bom", id],
    queryFn: () => api.get(`/api/presales/engagements/${id}/bom`).then(r => r.data),
    enabled: !!id,
  });
}

function useLinkedQuotes(id: string) {
  return useQuery<LinkedQuote[]>({
    queryKey: ["engagement-linked-quotes", id],
    queryFn: () => api.get(`/api/presales/engagements/${id}/linked-quotes`).then(r => r.data),
    enabled: !!id,
  });
}

function useLinkedOpportunity(id: string, opportunityId?: string) {
  return useQuery<LinkedOpportunity>({
    queryKey: ["engagement-linked-opportunity", id],
    queryFn: () => api.get(`/api/presales/engagements/${id}/linked-opportunity`).then(r => r.data),
    enabled: !!id && !!opportunityId,
    retry: false,
  });
}

function useApproveEngagement() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.post(`/api/presales/engagements/${id}/approve`).then(r => r.data),
    onSuccess: (_data, id) => {
      qc.invalidateQueries({ queryKey: ["engagement", id] });
      qc.invalidateQueries({ queryKey: ["engagements"] });
      toast.success("Engagement approved");
    },
    onError: () => toast.error("Failed to approve engagement"),
  });
}

function useUpdateEngagement() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...data }: { id: string } & Record<string, unknown>) =>
      api.patch(`/api/presales/engagements/${id}`, data).then(r => r.data),
    onSuccess: (_data, vars) => {
      qc.invalidateQueries({ queryKey: ["engagement", vars.id] });
      qc.invalidateQueries({ queryKey: ["engagements"] });
      toast.success("Engagement updated");
    },
    onError: () => toast.error("Failed to update engagement"),
  });
}

function useSaveAssessment(engagementId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: Record<string, unknown>) =>
      api.post(`/api/presales/engagements/${engagementId}/assessment`, data).then(r => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["engagement-assessment", engagementId] });
      toast.success("Assessment saved");
    },
    onError: () => toast.error("Failed to save assessment"),
  });
}

// ── Stage config ──────────────────────────────────────────────────────────────

const STAGES = ["discovery", "assessment", "proposal", "demo", "negotiation", "won", "lost"] as const;
const TYPES  = ["demo","poc","rfp","workshop","technical_review","pilot"] as const;

const STAGE_COLORS: Record<string, string> = {
  discovery: "op-badge--blue", assessment: "op-badge--yellow", proposal: "op-badge--purple",
  demo: "op-badge--info", negotiation: "op-badge--orange", won: "op-badge--success", lost: "op-badge--danger",
};
const TYPE_COLORS: Record<string, string> = {
  demo: "op-badge--blue", poc: "op-badge--purple", rfp: "op-badge--orange",
  workshop: "op-badge--teal", technical_review: "op-badge--yellow", pilot: "op-badge--info",
};

const QUOTE_STATUS_COLORS: Record<string, string> = {
  draft: "op-badge--neutral", pending_approval: "op-badge--warning", approved: "op-badge--success",
  sent: "op-badge--blue", accepted: "op-badge--success", rejected: "op-badge--danger", expired: "op-badge--danger",
};

// ── Stage Timeline ────────────────────────────────────────────────────────────

function StageTimeline({ currentStage }: { currentStage: string }) {
  const activeIdx = STAGES.indexOf(currentStage as typeof STAGES[number]);
  return (
    <div style={{ display:"flex", alignItems:"center", gap:0, marginBottom:"1.5rem", overflowX:"auto", paddingBottom:4 }}>
      {STAGES.map((s, i) => {
        const done    = i < activeIdx;
        const active  = i === activeIdx;
        const isLost  = s === "lost";
        const bg      = active ? (isLost ? "var(--op-danger)" : "var(--op-accent)") : done ? "var(--op-success)" : "var(--op-border)";
        const textCol = active || done ? "var(--op-white)" : "var(--op-muted)";
        return (
          <div key={s} style={{ display:"flex", alignItems:"center", flexShrink:0 }}>
            <div style={{ display:"flex", flexDirection:"column", alignItems:"center", gap:4 }}>
              <div style={{ width:32, height:32, borderRadius:"50%", background:bg, color:textCol, display:"flex", alignItems:"center", justifyContent:"center", fontSize:14, fontWeight:700, border:`2px solid ${bg}`, transition:"all 0.2s" }}>
                {done ? "\u2713" : i + 1}
              </div>
              <span style={{ fontSize:10, fontWeight: active ? 700 : 400, color: active ? "var(--op-accent)" : "var(--op-muted)", whiteSpace:"nowrap" }}>
                {s.charAt(0).toUpperCase()+s.slice(1)}
              </span>
            </div>
            {i < STAGES.length - 1 && (
              <div style={{ width:40, height:2, background: done ? "var(--op-success)" : "var(--op-border)", margin:"0 4px", marginBottom:20, flexShrink:0 }} />
            )}
          </div>
        );
      })}
    </div>
  );
}

// ── Edit Engagement Modal ─────────────────────────────────────────────────────

function EditEngagementModal({ engagement, onClose }: { engagement: Engagement; onClose: () => void }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [form, setForm] = useState({
    title:          engagement.title,
    customerName:   engagement.customerName ?? "",
    type:           engagement.type ?? "demo",
    stage:          engagement.stage,
    estimatedValue: engagement.estimatedValue ?? "",
    scheduledAt:    engagement.scheduledAt ? engagement.scheduledAt.slice(0,16) : "",
    rfpDeadline:    engagement.rfpDeadline  ? engagement.rfpDeadline.slice(0,16)  : "",
    demoNotes:      engagement.demoNotes ?? "",
    competitorInfo: engagement.competitorInfo ?? "",
    outcome:        engagement.outcome ?? "",
  });

  const update = useMutation({
    mutationFn: (data: Record<string,unknown>) =>
      api.patch(`/api/presales/engagements/${engagement.id}`, data).then(r => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["engagement", engagement.id] });
      qc.invalidateQueries({ queryKey: ["engagements"] });
      toast.success("Engagement updated");
      onClose();
    },
    onError: () => toast.error("Failed to update"),
  });

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const payload: Record<string,unknown> = { ...form };
    if (!form.estimatedValue) delete payload["estimatedValue"];
    if (!form.scheduledAt)    delete payload["scheduledAt"];
    if (!form.rfpDeadline)    delete payload["rfpDeadline"];
    update.mutate(payload);
  }

  return (
    <div className="op-overlay" onClick={e => { if (e.target===e.currentTarget) onClose(); }}>
      <div className="op-section-card" style={{ maxWidth: "40rem" }}>
        <div className="op-section-card__header">
          <h2>Edit Engagement</h2>
        </div>
        <div className="op-section-card__body">
          <form id="edit-engagement-form" onSubmit={handleSubmit}>
            <div className="op-form-row">
              <div className="op-form-field" style={{ flex: 2 }}>
                <label className="op-form-field__label">Title *</label>
                <input className="op-input" required value={form.title} onChange={e => setForm(p => ({ ...p, title: e.target.value }))} />
              </div>
              <div className="op-form-field">
                <label className="op-form-field__label">Type</label>
                <select className="op-select" value={form.type} onChange={e => setForm(p => ({ ...p, type: e.target.value }))}>
                  {TYPES.map(t => <option key={t} value={t}>{t.replace(/_/g, " ").replace(/\b\w/g, c => c.toUpperCase())}</option>)}
                </select>
              </div>
            </div>
            <div className="op-form-row">
              <div className="op-form-field" style={{ flex: 2 }}>
                <label className="op-form-field__label">Customer</label>
                <input className="op-input" value={form.customerName} onChange={e => setForm(p => ({ ...p, customerName: e.target.value }))} />
              </div>
              <div className="op-form-field">
                <label className="op-form-field__label">Stage</label>
                <select className="op-select" value={form.stage} onChange={e => setForm(p => ({ ...p, stage: e.target.value }))}>
                  {STAGES.map(s => <option key={s} value={s}>{s.charAt(0).toUpperCase() + s.slice(1)}</option>)}
                </select>
              </div>
            </div>
            <div className="op-form-row">
              <div className="op-form-field">
                <label className="op-form-field__label">Est. Value ($)</label>
                <input className="op-input" type="number" min={0} value={form.estimatedValue} onChange={e => setForm(p => ({ ...p, estimatedValue: e.target.value }))} placeholder="0" />
              </div>
              <div className="op-form-field">
                <label className="op-form-field__label">{form.type === "rfp" ? t("presales.rfpDeadline") : "Scheduled At"}</label>
                <input className="op-input" type="datetime-local"
                  value={form.type === "rfp" ? form.rfpDeadline : form.scheduledAt}
                  onChange={e => setForm(p => form.type === "rfp" ? { ...p, rfpDeadline: e.target.value } : { ...p, scheduledAt: e.target.value })} />
              </div>
            </div>
            <div className="op-form-field">
              <label className="op-form-field__label">Demo / Meeting Notes</label>
              <textarea className="op-input" rows={3} value={form.demoNotes} onChange={e => setForm(p => ({ ...p, demoNotes: e.target.value }))} placeholder="Key discussion points, customer reactions, follow-ups…" />
            </div>
            <div className="op-form-field">
              <label className="op-form-field__label">Competitor Info</label>
              <textarea className="op-input" rows={2} value={form.competitorInfo} onChange={e => setForm(p => ({ ...p, competitorInfo: e.target.value }))} placeholder="Competing vendors, their strengths/weaknesses…" />
            </div>
            {(form.stage === "won" || form.stage === "lost") && (
              <div className="op-form-field">
                <label className="op-form-field__label">Outcome / Close Reason</label>
                <textarea className="op-input" rows={2} value={form.outcome} onChange={e => setForm(p => ({ ...p, outcome: e.target.value }))} placeholder="Why we won or lost this deal…" />
              </div>
            )}
          </form>
        </div>
        <div className="op-section-card__footer">
          <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={onClose}>Cancel</button>
          <button type="submit" form="edit-engagement-form" className="op-btn op-btn--primary op-btn--sm" disabled={update.isPending}>
            {update.isPending ? "Saving…" : "Save Changes"}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Section: Scope & Effort ───────────────────────────────────────────────────

function ScopeEffortSection({ assessment, engagementId, isLoading }: {
  assessment: Assessment | undefined;
  engagementId: string;
  isLoading: boolean;
}) {
  const save = useSaveAssessment(engagementId);
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({
    customerRequirements: "",
    technicalConstraints: "",
    recommendedSolution: "",
    notes: "",
  });

  React.useEffect(() => {
    if (assessment) {
      setForm({
        customerRequirements: assessment.customerRequirements ?? "",
        technicalConstraints: assessment.technicalConstraints ?? "",
        recommendedSolution: assessment.recommendedSolution ?? "",
        notes: assessment.notes ?? "",
      });
    }
  }, [assessment]);

  if (isLoading) return <div className="op-skeleton" style={{ height: "8rem", borderRadius: 8 }} />;

  return (
    <div className="op-section-card" style={{ marginBottom: "var(--op-space-4)" }}>
      <div className="op-section-card__header" style={{ justifyContent: "space-between" }}>
        <span className="op-section-card__title">Scope & Effort</span>
        {!editing && (
          <button className="op-btn op-btn--secondary" style={{ fontSize: "0.8rem" }} onClick={() => setEditing(true)}>
            {assessment ? "Edit" : "Add Assessment"}
          </button>
        )}
      </div>
      <div className="op-section-card__body">
        {editing ? (
          <form
            onSubmit={async e => {
              e.preventDefault();
              await save.mutateAsync(form);
              setEditing(false);
            }}
            style={{ display: "flex", flexDirection: "column", gap: "0.875rem" }}
          >
            {[
              { key: "customerRequirements", label: "Customer Requirements" },
              { key: "technicalConstraints", label: "Technical Constraints" },
              { key: "recommendedSolution", label: "Recommended Solution" },
              { key: "notes", label: "Notes" },
            ].map(field => (
              <div key={field.key}>
                <label style={{ fontSize: "0.8rem", fontWeight: 600, color: "var(--op-muted)", display: "block", marginBottom: "0.25rem" }}>{field.label}</label>
                <textarea
                  className="op-input"
                  rows={3}
                  value={form[field.key as keyof typeof form]}
                  onChange={e => setForm(p => ({ ...p, [field.key]: e.target.value }))}
                  style={{ resize: "vertical" }}
                />
              </div>
            ))}
            <div style={{ display: "flex", gap: "0.75rem" }}>
              <button type="submit" className="op-btn op-btn--primary" disabled={save.isPending}>
                {save.isPending ? "Saving…" : "Save"}
              </button>
              <button type="button" className="op-btn op-btn--secondary" onClick={() => setEditing(false)}>Cancel</button>
            </div>
          </form>
        ) : assessment ? (
          <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
            {[
              { label: "Customer Requirements", value: assessment.customerRequirements },
              { label: "Technical Constraints", value: assessment.technicalConstraints },
              { label: "Recommended Solution", value: assessment.recommendedSolution },
              { label: "Notes", value: assessment.notes },
            ].filter(f => f.value).map(field => (
              <div key={field.label}>
                <div style={{ fontSize: "0.75rem", fontWeight: 600, color: "var(--op-muted)", textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: "0.25rem" }}>{field.label}</div>
                <div style={{ fontSize: "0.875rem", whiteSpace: "pre-wrap", color: "var(--op-text)" }}>{field.value}</div>
              </div>
            ))}
          </div>
        ) : (
          <p style={{ color: "var(--op-muted)", fontSize: "0.875rem", margin: 0 }}>
            No assessment yet. Click &quot;Add Assessment&quot; to document scope and effort.
          </p>
        )}
      </div>
    </div>
  );
}

// ── Section: BOM ──────────────────────────────────────────────────────────────

function BomSection({ items, isLoading }: { items: BomItem[]; isLoading: boolean }) {
  if (isLoading) return <div className="op-skeleton" style={{ height: "6rem", borderRadius: 8, marginBottom: "var(--op-space-4)" }} />;

  const totalCost = items.reduce((s, i) => s + (parseFloat(i.unitPrice ?? "0") * i.quantity), 0);

  return (
    <div className="op-section-card" style={{ marginBottom: "var(--op-space-4)" }}>
      <div className="op-section-card__header" style={{ justifyContent: "space-between" }}>
        <span className="op-section-card__title">Bill of Materials</span>
        <span style={{ fontSize: "0.8rem", color: "var(--op-muted)" }}>{items.length} items</span>
      </div>
      <div className="op-section-card__body" style={{ padding: 0 }}>
        {items.length === 0 ? (
          <div style={{ padding: "1.5rem", textAlign: "center", color: "var(--op-muted)", fontSize: "0.875rem" }}>
            No BOM items yet.
          </div>
        ) : (
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.875rem" }}>
            <thead>
              <tr style={{ background: "var(--op-bg)" }}>
                {["SKU", "Description", "Qty", "Unit Price", "Total"].map(h => (
                  <th key={h} style={{ padding: "0.5rem 0.75rem", textAlign: h === "SKU" || h === "Description" ? "left" : "right", borderBottom: "1px solid var(--op-border)", fontWeight: 600, fontSize: "0.75rem", color: "var(--op-muted)", textTransform: "uppercase", letterSpacing: "0.04em" }}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {items.map((item, idx) => (
                <tr key={item.id} style={{ borderBottom: idx < items.length - 1 ? "1px solid var(--op-border)" : "none" }}>
                  <td style={{ padding: "0.5rem 0.75rem", color: "var(--op-muted)", fontSize: "0.8rem" }}>{item.skuCode ?? "—"}</td>
                  <td style={{ padding: "0.5rem 0.75rem" }}>{item.description ?? "—"}</td>
                  <td style={{ padding: "0.5rem 0.75rem", textAlign: "right" }}>{item.quantity}</td>
                  <td style={{ padding: "0.5rem 0.75rem", textAlign: "right" }}>{item.unitPrice ? `$${parseFloat(item.unitPrice).toFixed(2)}` : "—"}</td>
                  <td style={{ padding: "0.5rem 0.75rem", textAlign: "right", fontWeight: 600 }}>
                    {item.unitPrice ? `$${(parseFloat(item.unitPrice) * item.quantity).toFixed(2)}` : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      {items.length > 0 && (
        <div style={{ padding: "0.75rem 1rem", borderTop: "1px solid var(--op-border)", display: "flex", justifyContent: "flex-end", gap: "1.5rem", fontSize: "0.875rem" }}>
          <span style={{ color: "var(--op-muted)" }}>Estimated Total</span>
          <span style={{ fontWeight: 700 }}>${totalCost.toFixed(2)}</span>
        </div>
      )}
    </div>
  );
}

// ── Section: Linked Opportunity ───────────────────────────────────────────────

const OPP_STAGE_COLORS: Record<string, string> = {
  prospect: "var(--op-muted)", qualification: "var(--op-accent)", proposal: "var(--op-warning)",
  negotiation: "var(--op-chart-3)", closed_won: "var(--op-success)", closed_lost: "var(--op-danger)",
};

function LinkedOpportunitySection({
  opportunity, isLoading, engagementOpportunityId, navigate, t,
}: {
  opportunity: LinkedOpportunity | undefined;
  isLoading: boolean;
  engagementOpportunityId?: string;
  navigate: ReturnType<typeof useNavigate>;
  t: (key: string) => string;
}) {
  if (!engagementOpportunityId) return null;
  if (isLoading) return <div className="op-skeleton" style={{ height: "5rem", borderRadius: 8, marginBottom: "var(--op-space-4)" }} />;

  const stageColor = opportunity?.stage ? (OPP_STAGE_COLORS[opportunity.stage] ?? "var(--op-muted)") : "var(--op-muted)";

  return (
    <div className="op-section-card" style={{ marginBottom: "var(--op-space-4)" }}>
      <div className="op-section-card__header" style={{ justifyContent: "space-between" }}>
        <span className="op-section-card__title">{t("presales.linkedOpportunity")}</span>
        {opportunity && (
          <button
            className="op-btn op-btn--secondary"
            style={{ fontSize: "0.75rem", padding: "0.25rem 0.625rem" }}
            onClick={() => navigate(`/leads/opportunities/${opportunity.id}`)}
          >
            {t("presales.viewOpportunity")} →
          </button>
        )}
      </div>
      <div className="op-section-card__body">
        {!opportunity ? (
          <p style={{ color: "var(--op-muted)", fontSize: "0.875rem", margin: 0 }}>
            {t("presales.opportunityNotFound")}
          </p>
        ) : (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(9rem, 1fr))", gap: "0.75rem" }}>
            {[
              { label: t("presales.opportunityName"), value: opportunity.name ?? "—" },
              { label: t("presales.account"), value: opportunity.companyName ?? "—" },
              {
                label: t("presales.stage"),
                value: (
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 4, padding: "2px 8px", borderRadius: 999, background: stageColor + "18", color: stageColor, fontSize: "0.75rem", fontWeight: 600 }}>
                    <span style={{ width: 6, height: 6, borderRadius: "50%", background: stageColor }} />
                    {opportunity.stage?.replace(/_/g, " ") ?? "—"}
                  </span>
                ),
              },
              { label: t("presales.dealValue"), value: opportunity.estimatedValue ? `$${Number(opportunity.estimatedValue).toLocaleString()}` : "—" },
              { label: t("presales.probability"), value: opportunity.closeProbability != null ? `${opportunity.closeProbability}%` : "—" },
              { label: t("presales.closeDate"), value: opportunity.closeDate ? format(new Date(opportunity.closeDate), "MMM d, yyyy") : "—" },
            ].map((item, i) => (
              <div key={i} style={{ background: "var(--op-bg)", borderRadius: 6, padding: "0.5rem 0.75rem" }}>
                <div style={{ fontSize: "0.7rem", fontWeight: 600, color: "var(--op-muted)", textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: "0.2rem" }}>{item.label}</div>
                <div style={{ fontWeight: 600, fontSize: "0.85rem" }}>{item.value}</div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ── Section: Linked Quotes ────────────────────────────────────────────────────

function LinkedQuotesSection({ quotes, isLoading }: { quotes: LinkedQuote[]; isLoading: boolean }) {
  const navigate = useNavigate();

  if (isLoading) return <div className="op-skeleton" style={{ height: "5rem", borderRadius: 8, marginBottom: "var(--op-space-4)" }} />;

  return (
    <div className="op-section-card" style={{ marginBottom: "var(--op-space-4)" }}>
      <div className="op-section-card__header" style={{ justifyContent: "space-between" }}>
        <span className="op-section-card__title">Linked Quotes</span>
        <span style={{ fontSize: "0.8rem", color: "var(--op-muted)" }}>{quotes.length} quote{quotes.length !== 1 ? "s" : ""}</span>
      </div>
      <div className="op-section-card__body" style={{ padding: quotes.length === 0 ? "1rem" : 0 }}>
        {quotes.length === 0 ? (
          <p style={{ color: "var(--op-muted)", fontSize: "0.875rem", margin: 0 }}>No linked quotes yet.</p>
        ) : (
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.875rem" }}>
            <thead>
              <tr style={{ background: "var(--op-bg)" }}>
                {["Quote #", "Title", "Status", "Total", ""].map(h => (
                  <th key={h} style={{ padding: "0.5rem 0.75rem", textAlign: "left", borderBottom: "1px solid var(--op-border)", fontWeight: 600, fontSize: "0.75rem", color: "var(--op-muted)", textTransform: "uppercase", letterSpacing: "0.04em" }}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {quotes.map((q, idx) => (
                <tr key={q.id} style={{ borderBottom: idx < quotes.length - 1 ? "1px solid var(--op-border)" : "none" }}>
                  <td style={{ padding: "0.5rem 0.75rem", fontFamily: "monospace", fontSize: "0.8rem" }}>{q.quoteNumber}</td>
                  <td style={{ padding: "0.5rem 0.75rem" }}>{q.title}</td>
                  <td style={{ padding: "0.5rem 0.75rem" }}>
                    <span className={`op-badge ${QUOTE_STATUS_COLORS[q.status] ?? "op-badge--neutral"}`}>
                      {q.status.replace(/_/g, " ")}
                    </span>
                  </td>
                  <td style={{ padding: "0.5rem 0.75rem", fontWeight: 600 }}>
                    {q.total ? `${q.currency ?? "USD"} ${parseFloat(q.total).toFixed(2)}` : "—"}
                  </td>
                  <td style={{ padding: "0.5rem 0.75rem" }}>
                    <button
                      className="op-btn op-btn--secondary"
                      style={{ fontSize: "0.75rem", padding: "0.25rem 0.625rem" }}
                      onClick={() => navigate(`/quotations/list/${q.id}`)}
                    >
                      View
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────────

export default function EngagementDetail() {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const qc = useQueryClient();

  const { data: engagement, isLoading, isError } = useEngagement(id!);
  const { data: assessment, isLoading: assessmentLoading } = useEngagementAssessment(id!);
  const { data: bomItems = [], isLoading: bomLoading } = useEngagementBom(id!);
  const { data: linkedQuotes = [], isLoading: quotesLoading } = useLinkedQuotes(id!);
  const { data: linkedOpportunity, isLoading: oppLoading } = useLinkedOpportunity(id!, engagement?.opportunityId);
  const _approve = useApproveEngagement();
  const _update  = useUpdateEngagement();

  const [showEdit, setShowEdit]       = useState(false);
  const [activeTab, setActiveTab]     = useState<"overview"|"assessment"|"bom"|"quotes">("overview");

  // Advance stage mutation
  const advance = useMutation({
    mutationFn: () => api.post(`/api/presales/engagements/${id}/advance`).then(r => r.data),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["engagement", id] }); toast.success("Stage advanced"); },
    onError: () => toast.error("Failed to advance stage"),
  });

  // Mark lost mutation
  const markLost = useMutation({
    mutationFn: (reason: string) => api.post(`/api/presales/engagements/${id}/lost`, { reason }).then(r => r.data),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["engagement", id] }); toast.success("Marked as lost"); },
    onError: () => toast.error("Failed to mark as lost"),
  });

  // Convert to quote
  const convertToQuote = useMutation({
    mutationFn: () => api.post(`/api/presales/engagements/${id}/convert-to-quote`).then(r => r.data),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["engagement", id] }); toast.success("Converted to quote — marked Won"); },
    onError: () => toast.error("Failed to convert"),
  });

  if (isLoading) return <div className="op-spinner" style={{ margin: "4rem auto" }} />;
  if (isError || !engagement) return <div className="op-alert op-alert--danger">Engagement not found.</div>;

  const isWon      = engagement.stage === "won";
  const isLost     = engagement.stage === "lost";
  const isTerminal = isWon || isLost;
  const _bomTotal   = bomItems.reduce((s, i) => s + (parseFloat(i.unitPrice ?? "0") * i.quantity), 0);

  // Deadline urgency
  const deadline = engagement.rfpDeadline ?? engagement.scheduledAt;
  const daysLeft = deadline ? differenceInDays(new Date(deadline), new Date()) : null;

  const TABS = [
    { key:"overview",   label:"Overview",    count: null },
    { key:"assessment", label:"Assessment",  count: null },
    { key:"bom",        label:"BOM",         count: bomItems.length },
    { key:"quotes",     label:"Quotes",      count: linkedQuotes.length },
  ] as const;

  return (
    <div className="op-page">
      {/* Breadcrumb */}
      <nav className="op-breadcrumb" style={{ marginBottom:8 }}>
        <span className="op-breadcrumb__segment">
          <button className="op-breadcrumb__link" style={{ background:"none", border:"none", padding:0, cursor:"pointer" }} onClick={() => navigate("/presales/engagements")}>{t("presales.engagements")}</button>
        </span>
        <span className="op-breadcrumb__sep">/</span>
        <span className="op-breadcrumb__current">{engagement.title}</span>
      </nav>

      {/* Header */}
      <div style={{ background:"var(--op-surface)", border:"1px solid var(--op-border)", borderRadius:8, padding:"1.25rem 1.5rem", marginBottom:"1rem", boxShadow:"var(--op-shadow-sm)" }}>
        <div style={{ display:"flex", alignItems:"flex-start", justifyContent:"space-between", gap:16, flexWrap:"wrap" }}>
          <div style={{ flex:1, minWidth:0 }}>
            <div style={{ display:"flex", alignItems:"center", gap:8, flexWrap:"wrap", marginBottom:6 }}>
              <span className={`op-badge ${TYPE_COLORS[engagement.type]??""}`}>
                {(engagement.type||"demo").replace(/_/g," ").replace(/\b\w/g,c=>c.toUpperCase())}
              </span>
              <span className={`op-badge ${STAGE_COLORS[engagement.stage]??""}`}>
                {engagement.stage.charAt(0).toUpperCase()+engagement.stage.slice(1)}
              </span>
              {daysLeft !== null && !isTerminal && (
                <span className={`op-badge ${daysLeft < 0 ? "op-badge--danger" : daysLeft <= 3 ? "op-badge--danger" : daysLeft <= 7 ? "op-badge--warning" : "op-badge--neutral"}`}>
                  {daysLeft < 0 ? `${Math.abs(daysLeft)}d overdue` : `${daysLeft}d left`}
                </span>
              )}
            </div>
            <h1 className="op-page-title">{engagement.title}</h1>
            <div style={{ display:"flex", gap:16, marginTop:6, flexWrap:"wrap" }}>
              {engagement.customerName && <span style={{ fontSize:13, color:"var(--op-muted)" }}>{engagement.customerName}</span>}
              {engagement.estimatedValue && <span style={{ fontSize:13, fontWeight:600, color:"var(--op-success)" }}>${Number(engagement.estimatedValue).toLocaleString()}</span>}
              {engagement.scheduledAt && <span style={{ fontSize:13, color:"var(--op-muted)" }}>{format(new Date(engagement.scheduledAt),"MMM d, yyyy HH:mm")}</span>}
              {engagement.rfpDeadline && <span style={{ fontSize:13, color:"var(--op-warning)" }}>RFP: {format(new Date(engagement.rfpDeadline),"MMM d, yyyy")}</span>}
            </div>
          </div>

          <div style={{ display:"flex", gap:8, flexWrap:"wrap", flexShrink:0 }}>
            <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => setShowEdit(true)}>{t("actions.edit")}</button>
            {!isTerminal && (
              <>
                <button className="op-btn op-btn--secondary op-btn--sm" disabled={advance.isPending} onClick={() => advance.mutate()}>
                  {t("presales.advanceStage")} →
                </button>
                <button className="op-btn op-btn--secondary op-btn--sm" style={{ color:"var(--op-danger)", borderColor:"var(--op-danger)" }}
                  onClick={() => { const r = window.prompt(t("presales.lostReasonPrompt")); if (r !== null) markLost.mutate(r); }}>
                  {t("presales.markLost")}
                </button>
                <button className="op-btn op-btn--primary op-btn--sm" disabled={convertToQuote.isPending} onClick={() => convertToQuote.mutate()}>
                  {convertToQuote.isPending ? t("actions.saving") : t("presales.convertToQuote")}
                </button>
              </>
            )}
            <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => navigate(`/presales/engagements/${id}/assessment`)}>Assessment</button>
            <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => navigate(`/presales/engagements/${id}/solution-design`)}>Solution Design</button>
          </div>
        </div>

        {/* Stage Timeline */}
        <div style={{ marginTop:"1.25rem" }}>
          <StageTimeline currentStage={engagement.stage} />
        </div>
      </div>

      {/* Status banners */}
      {isWon && (
        <div className="op-alert op-alert--success" style={{ marginBottom:"1rem" }}>
          <strong>Won</strong> — Engagement converted to quote. {engagement.outcome && `Reason: ${engagement.outcome}`}
        </div>
      )}
      {isLost && (
        <div className="op-alert op-alert--danger" style={{ marginBottom:"1rem" }}>
          <strong>Lost</strong> — {engagement.outcome || "Engagement closed as lost."}
        </div>
      )}

      {/* Tabs */}
      <div className="op-tabs" style={{ marginBottom:"1rem" }}>
        {TABS.map(tab => (
          <button key={tab.key} type="button"
            className={`op-tab ${activeTab===tab.key ? "op-tab--active" : ""}`}
            onClick={() => setActiveTab(tab.key)}>
            {tab.label}
            {tab.count !== null && tab.count > 0 && (
              <span style={{ marginLeft:6, background:"var(--op-accent-lt)", color:"var(--op-accent)", borderRadius:10, padding:"1px 6px", fontSize:11, fontWeight:700 }}>{tab.count}</span>
            )}
          </button>
        ))}
      </div>

      {/* Tab: Overview */}
      {activeTab === "overview" && (
        <div className="op-detail-grid">
          {/* Engagement details */}
          <div className="op-section-card">
            <div className="op-section-card__header"><span className="op-section-card__title">{t("presales.engagementDetails")}</span></div>
            <div className="op-section-card__body">
              <div className="op-detail-grid">
                {[
                  { label:t("common.type"),         value: (engagement.type||"demo").replace(/_/g," ").replace(/\b\w/g,c=>c.toUpperCase()) },
                  { label:t("presales.stage"),        value: engagement.stage.charAt(0).toUpperCase()+engagement.stage.slice(1) },
                  { label:t("presales.customer"),     value: engagement.customerName || "—" },
                  { label:t("presales.estValue"),   value: engagement.estimatedValue ? `$${Number(engagement.estimatedValue).toLocaleString()}` : "—" },
                  { label:t("presales.scheduled"),    value: engagement.scheduledAt ? format(new Date(engagement.scheduledAt),"MMM d, yyyy HH:mm") : "—" },
                  { label:t("presales.rfpDeadline"), value: engagement.rfpDeadline  ? format(new Date(engagement.rfpDeadline),"MMM d, yyyy")    : "—" },
                  { label:t("common.createdAt"),      value: format(new Date(engagement.createdAt),"MMM d, yyyy") },
                  { label:t("common.updatedAt"), value: format(new Date(engagement.updatedAt),"MMM d, yyyy") },
                ].map(f => (
                  <div key={f.label} className="detail-field">
                    <span className="op-detail-grid__label">{f.label}</span>
                    <span className="op-detail-grid__value">{f.value}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Notes & Competitor */}
          <div style={{ display:"flex", flexDirection:"column", gap:16 }}>
            {engagement.demoNotes && (
              <div className="op-section-card">
                <div className="op-section-card__header"><span className="op-section-card__title">Demo / Meeting Notes</span></div>
                <div className="op-section-card__body">
                  <p style={{ fontSize:13, whiteSpace:"pre-wrap", margin:0, color:"var(--op-text)" }}>{engagement.demoNotes}</p>
                </div>
              </div>
            )}
            {engagement.competitorInfo && (
              <div className="op-section-card" style={{ borderLeft:"3px solid var(--op-warning)" }}>
                <div className="op-section-card__header"><span className="op-section-card__title">Competitor Intelligence</span></div>
                <div className="op-section-card__body">
                  <p style={{ fontSize:13, whiteSpace:"pre-wrap", margin:0, color:"var(--op-text)" }}>{engagement.competitorInfo}</p>
                </div>
              </div>
            )}
            {!engagement.demoNotes && !engagement.competitorInfo && (
              <div className="op-section-card">
                <div className="op-section-card__body" style={{ textAlign:"center", color:"var(--op-muted)", padding:"2rem" }}>
                  <div style={{ fontSize:13 }}>No notes yet. Click Edit to add demo notes or competitor info.</div>
                </div>
              </div>
            )}
            {/* Quick actions */}
            <div className="op-section-card">
              <div className="op-section-card__header"><span className="op-section-card__title">Quick Actions</span></div>
              <div className="op-section-card__body" style={{ display:"flex", flexDirection:"column", gap:8 }}>
                <button className="op-btn op-btn--secondary op-btn--sm" style={{ justifyContent:"flex-start" }} onClick={() => navigate(`/presales/engagements/${id}/assessment`)}>
                  Technical Assessment
                </button>
                <button className="op-btn op-btn--secondary op-btn--sm" style={{ justifyContent:"flex-start" }} onClick={() => navigate(`/presales/engagements/${id}/solution-design`)}>
                  Solution Design
                </button>
                <button className="op-btn op-btn--secondary op-btn--sm" style={{ justifyContent:"flex-start" }} onClick={() => navigate(`/presales/${id}/bom`)}>
                  BOM Builder
                </button>
                <button className="op-btn op-btn--secondary op-btn--sm" style={{ justifyContent:"flex-start" }} onClick={() => navigate("/quotations/new")}>
                  Create Quotation
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tab: Assessment */}
      {activeTab === "assessment" && (
        <ScopeEffortSection assessment={assessment} engagementId={id!} isLoading={assessmentLoading} />
      )}

      {/* Tab: BOM */}
      {activeTab === "bom" && (
        <BomSection items={bomItems} isLoading={bomLoading} />
      )}

      {/* Tab: Quotes */}
      {activeTab === "quotes" && (
        <>
          <LinkedOpportunitySection
            opportunity={linkedOpportunity}
            isLoading={oppLoading}
            engagementOpportunityId={engagement.opportunityId}
            navigate={navigate}
            t={t}
          />
          <LinkedQuotesSection quotes={linkedQuotes} isLoading={quotesLoading} />
        </>
      )}

      {showEdit && <EditEngagementModal engagement={engagement} onClose={() => setShowEdit(false)} />}
    </div>
  );
}

