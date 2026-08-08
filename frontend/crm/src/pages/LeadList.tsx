import React, { useState, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { PrimaryButton } from "../components/PrimaryButton";
import { useNavigate } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { toast } from "sonner";
import { customFetch } from "@workspace/api-client-react";
import SidePanel from "@shared/components/SidePanel";
import { useAuth } from "@shared/contexts/AuthContext";
import { Menu, LayoutGrid } from "lucide-react";

/* ─── Types ──────────────────────────────────────────────────────────────── */
interface Lead {
  id: string;
  companyName: string;
  contactName: string;
  contactEmail?: string | null;
  contactPhone?: string | null;
  jobTitle?: string | null;
  status: string;
  source?: string | null;
  estimatedValue?: string | number | null;
  currency?: string;
  score?: number | null;
  ownerId?: string;
  assignedToUserId?: string | null;
  createdAt: string;
  updatedAt?: string;
}

/* ─── Constants ──────────────────────────────────────────────────────────── */
const STATUS_CONFIG: Record<string, { label: string; color: string; bg: string }> = {
  new:         { label: "New",         color: "var(--op-info)", bg: "var(--op-accent-lt)" },
  contacted:   { label: "Contacted",   color: "var(--op-warning)", bg: "var(--op-warning-bg)" },
  qualified:   { label: "Qualified",   color: "var(--op-success)", bg: "var(--op-accent-lt)" },
  unqualified: { label: "Unqualified", color: "var(--op-danger)", bg: "var(--op-danger-bg)" },
  converted:   { label: "Converted",   color: "var(--op-chart-3)", bg: "var(--op-accent-lt)" },
};

const SOURCE_ICONS: Record<string, string> = {
  website: "WEB", referral: "REF", partner: "PRT", event: "EVT",
  cold_call: "CLL", email: "EML", social: "SOC", other: "•",
};

const STATUSES = Object.keys(STATUS_CONFIG);
const SOURCES = ["website", "referral", "partner", "event", "cold_call", "email", "social", "other"];

/* ─── Score Badge ────────────────────────────────────────────────────────── */
function ScoreBadge({ score }: { score?: number | null }) {
  if (score == null) return <span className="op-text-xs op-text-muted">—</span>;
  const color = score >= 70 ? "var(--op-success)" : score >= 40 ? "var(--op-warning)" : "var(--op-danger)";
  const bg = score >= 70 ? "var(--op-success-bg)" : score >= 40 ? "var(--op-warning-bg)" : "var(--op-danger-bg)";
  return (
    <span className="op-badge op-badge--sm" style={{ background: bg, color, borderColor: color + "44" }}>
      {score >= 70 ? "HIGH" : score >= 40 ? "MED" : "LOW"} {score}
    </span>
  );
}

/* ─── Status Badge ───────────────────────────────────────────────────────── */
function StatusBadge({ status }: { status: string }) {
  const cfg = STATUS_CONFIG[status] ?? { label: status, color: "var(--op-muted)", bg: "var(--op-bg)" };
  return (
    <span className="op-badge op-badge--sm" style={{ background: cfg.bg, color: cfg.color }}>
      {cfg.label}
    </span>
  );
}

/* ─── Grade Badge ────────────────────────────────────────────────────────── */
function GradeBadge({ grade }: { grade?: string }) {
  if (!grade) return null;
  const colors: Record<string, { color: string; bg: string }> = {
    A: { color: "var(--op-success)", bg: "var(--op-accent-lt)" },
    B: { color: "var(--op-info)", bg: "var(--op-accent-lt)" },
    C: { color: "var(--op-warning)", bg: "var(--op-warning-bg)" },
    D: { color: "var(--op-danger)", bg: "var(--op-danger-bg)" },
  };
  const cfg = colors[grade] ?? { color: "var(--op-muted)", bg: "var(--op-bg)" };
  return (
    <span className="op-badge op-badge--sm" style={{ background: cfg.bg, color: cfg.color, borderColor: cfg.color + "44" }}>
      Grade {grade}
    </span>
  );
}

/* ─── AI Qualification Result ────────────────────────────────────────────── */
interface QualificationResult {
  grade?: string;
  isQualified?: boolean;
  bantScore?: { budget: number; authority: number; need: number; timeline: number; total: number };
  reasoning?: string;
  recommendedNextStep?: string;
}

/* ─── Bant Score Mini Bar ───────────────────────────────────────────────── */
function BantBar({ label, value, max = 25 }: { label: string; value: number; max?: number }) {
  const pct = Math.min(100, (value / max) * 100);
  const color = pct >= 80 ? "var(--op-success)" : pct >= 50 ? "var(--op-warning)" : "var(--op-danger)";
  return (
    <div>
      <div className="op-inline op-inline--justify-between op-text-xs op-text-muted op-font-semibold" style={{ marginBottom: 2 }}>
        <span>{label}</span>
        <span className="op-font-semibold op-text-base">{value}/{max}</span>
      </div>
      <div className="op-rounded-sm" style={{ height: 4, background: "var(--op-border)", overflow: "hidden" }}>
        <div style={{ height: "100%", width: `${pct}%`, background: color, borderRadius: 2, transition: "width 0.3s" }} />
      </div>
    </div>
  );
}

/* ─── Info Field ───────────────────────────────────────────────────────── */
function InfoField({ label, value, sub }: { label: string; value: React.ReactNode; sub?: React.ReactNode }) {
  return (
    <div>
      <div className="op-text-xs op-text-muted op-font-semibold op-uppercase op-tracking-wide" style={{ marginBottom: 2 }}>{label}</div>
      <div className="op-text-sm op-font-medium">{value}</div>
      {sub && <div className="op-text-xs op-text-muted" style={{ marginTop: 1 }}>{sub}</div>}
    </div>
  );
}

/* ─── Side Panel ───────────────────────────────────────────────────────── */
function LeadSidePanel({ leadId, onClose }: { leadId: string | null; onClose: () => void }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { user } = useAuth();

  const { data: lead, isLoading, refetch } = useQuery<Lead>({
    queryKey: ["lead", leadId],
    queryFn: () => customFetch<Lead>(`/api/leads/${leadId}`),
    enabled: !!leadId,
  });

  const qualifyMutation = useMutation({
    mutationFn: () =>
      customFetch<{ success: boolean; result: QualificationResult }>(`/api/copilot/crm/qualify`, {
        method: "POST",
        body: JSON.stringify({ leadId, tenantId: user?.tenantId, userId: user?.id }),
      }),
    onSuccess: () => {
      toast.success(t("crm.leads.qualifiedWithAI", "Lead qualified with AI"));
      void refetch();
    },
    onError: () => toast.error(t("crm.leads.failedQualify", "Failed to qualify lead")),
  });

  const [, setShowQualification] = useState(false);

  if (!leadId) return null;

  return (
    <SidePanel
      open={!!leadId}
      onClose={onClose}
      width={720}
      title={lead ? `${lead.companyName}` : t("common.loading", "Loading…")}
    >
      {lead ? (
        <div className="op-stack op-gap-md op-pb-xl">
          {/* Header badges */}
          <div className="op-inline op-inline--justify-between op-inline--align-center">
            <div className="op-inline op-gap-sm op-inline--align-center op-inline--wrap">
              <StatusBadge status={lead.status} />
              <ScoreBadge score={lead.score} />
            </div>
            <button
              className="op-btn op-btn--ghost op-btn--xs"
              onClick={() => navigate(`/leads/list/${leadId}`)}
            >
              {t("crm.leads.fullPage", "Full Page →")}
            </button>
          </div>

          {/* Key info grid */}
          <div className="op-grid--2">
            <InfoField label={t("common.contact", "Contact")} value={lead.contactName} sub={lead.jobTitle ?? undefined} />
            <InfoField label={t("common.source", "Source")} value={lead.source ? String(lead.source).replace(/_/g, " ") : "—"} />
            {lead.contactPhone && <InfoField label={t("common.phone", "Phone")} value={lead.contactPhone} />}
            {lead.contactEmail && <InfoField label={t("common.email", "Email")} value={lead.contactEmail} />}
            {lead.estimatedValue != null && (
              <InfoField label={t("common.estimatedValue", "Est. Value")} value={`$${Number(lead.estimatedValue).toLocaleString()}`} />
            )}
            <InfoField label={t("common.created", "Created")} value={format(new Date(lead.createdAt), "MMM d, yyyy")} />
          </div>

          {/* AI Qualification Panel */}
          <div className="op-section op-section__body" style={{ background: "var(--op-bg)", borderRadius: "var(--op-radius-xl)" }}>
            <div className="op-inline op-inline--justify-between op-inline--align-center op-mb-md">
              <div>
                <div className="op-inline op-inline--align-center op-gap-xs op-font-bold op-text-sm">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--op-info)" strokeWidth="2"><circle cx="12" cy="12" r="10"/><path d="M12 8v4l3 3"/></svg>
                  {t("crm.leads.aiQualification", "AI Qualification")}
                </div>
                <div className="op-text-xs op-text-muted">{t("crm.leads.bantAnalysis", "BANT analysis powered by AI")}</div>
              </div>
              <button
                className="op-btn op-btn--primary op-btn--sm"
                onClick={() => { setShowQualification(true); qualifyMutation.mutate(); }}
                disabled={qualifyMutation.isPending}
              >
                {qualifyMutation.isPending ? "…" : t("crm.leads.qualify", "Qualify")}
              </button>
            </div>

            {qualifyMutation.data?.result ? (
              <div className="op-stack op-gap-sm">
                <div className="op-inline op-inline--justify-between op-inline--align-center">
                  <GradeBadge grade={qualifyMutation.data.result.grade} />
                  <span className="op-badge op-badge--sm" style={{
                    background: qualifyMutation.data.result.isQualified ? "var(--op-accent-lt)" : "var(--op-danger-bg)",
                    color: qualifyMutation.data.result.isQualified ? "var(--op-success)" : "var(--op-danger)",
                    borderColor: qualifyMutation.data.result.isQualified ? "var(--op-success)" : "var(--op-danger)",
                  }}>
                    {qualifyMutation.data.result.isQualified ? t("crm.leads.qualified", "Qualified") : t("crm.leads.notQualified", "Not Qualified")}
                  </span>
                </div>
                {qualifyMutation.data.result.bantScore && (
                  <div className="op-grid--2">
                    <BantBar label={t("crm.leads.budget", "Budget")} value={qualifyMutation.data.result.bantScore.budget} />
                    <BantBar label={t("crm.leads.authority", "Authority")} value={qualifyMutation.data.result.bantScore.authority} />
                    <BantBar label={t("crm.leads.need", "Need")} value={qualifyMutation.data.result.bantScore.need} />
                    <BantBar label={t("crm.leads.timeline", "Timeline")} value={qualifyMutation.data.result.bantScore.timeline} />
                  </div>
                )}
                {qualifyMutation.data.result.reasoning && (
                  <div className="op-section-card op-section-card__body op-text-xs op-text-muted" style={{ lineHeight: 1.5 }}>
                    {qualifyMutation.data.result.reasoning}
                  </div>
                )}
                {qualifyMutation.data.result.recommendedNextStep && (
                  <div className="op-text-xs op-text-info op-font-semibold">→ {qualifyMutation.data.result.recommendedNextStep}</div>
                )}
              </div>
            ) : qualifyMutation.isPending ? (
              <div className="op-stack op-gap-sm">
                {[1, 2, 3].map(i => (
                  <div key={i} className="op-skeleton" style={{ height: i === 1 ? 32 : 16, opacity: 1 - i * 0.2 }} />
                ))}
              </div>
            ) : (
              <div className="op-text-sm op-text-muted op-text-center op-py-sm">{t("crm.leads.clickQualify", "Click \"Qualify\" to run AI BANT analysis")}</div>
            )}
          </div>

          {/* Suggested Action */}
          {qualifyMutation.data?.result?.recommendedNextStep && (
            <div className="op-inline op-gap-sm">
              {qualifyMutation.data.result.isQualified ? (
                <button
                  className="op-btn op-btn--primary op-btn--sm"
                  style={{ flex: 1 }}
                  onClick={() => navigate(`/leads/list/${leadId}`)}
                >
                  {t("crm.leads.convertToOpportunity", "Convert to Opportunity")}
                </button>
              ) : (
                <button
                  className="op-btn op-btn--sm"
                  style={{ flex: 1 }}
                  onClick={() => navigate(`/leads/list/${leadId}`)}
                >
                  {t("crm.leads.openNurture", "Open & Nurture")}
                </button>
              )}
            </div>
          )}

          {/* Open Full Page */}
          <div className="op-inline op-gap-sm">
            <button
              className="op-btn op-btn--ghost op-btn--sm"
              style={{ flex: 1 }}
              onClick={() => navigate(`/leads/list/${leadId}`)}
            >
              {t("crm.leads.openFullLeadPage", "Open Full Lead Page")}
            </button>
          </div>
        </div>
      ) : (
        <div className="op-text-muted op-text-center op-py-lg">
          {isLoading ? t("common.loading", "Loading…") : t("crm.leads.notFound", "Lead not found")}
        </div>
      )}
    </SidePanel>
  );
}

/* ─── Skeleton Row ───────────────────────────────────────────────────────── */
function SkeletonRow() {
  return (
    <tr>
      {[1, 2, 3, 4, 5, 6].map(i => (
        <td key={i} className="op-px-lg op-py-md">
          <div className="op-skeleton" style={{ height: 14, width: i === 1 ? "80%" : "60%" }} />
        </td>
      ))}
    </tr>
  );
}

/* ─── Kanban Card ────────────────────────────────────────────────────────── */
function KanbanCard({ lead, onClick, onStatusChange }: {
  lead: Lead;
  onClick: () => void;
  onStatusChange: (id: string, status: string) => void;
}) {
  const selectStyle: React.CSSProperties = {
    padding: "1px 4px", borderRadius: "var(--op-radius-sm)",
    border: "1px solid var(--op-border)", background: "var(--op-surface)",
    color: "var(--op-text)", fontSize: "0.65rem", cursor: "pointer",
  };
  return (
    <div
      onClick={onClick}
      className="op-card op-card--pad-sm op-card--hover op-stack op-gap-xs"
      style={{ minWidth: 200 }}
    >
      <div className="op-font-semibold op-text-sm op-text-text" style={{ lineHeight: 1.3 }}>
        {lead.companyName}
      </div>
      <div className="op-text-xs op-text-muted">
        {lead.contactName}{lead.jobTitle ? ` · ${lead.jobTitle}` : ""}
      </div>
      <div className="op-inline op-inline--justify-between op-inline--align-center" style={{ marginTop: 2 }}>
        <ScoreBadge score={lead.score} />
        {lead.estimatedValue != null && (
          <span className="op-text-xs op-font-bold op-text-success">${Number(lead.estimatedValue).toLocaleString()}</span>
        )}
      </div>
      {lead.source && (
        <div className="op-text-xs op-text-muted">
          {SOURCE_ICONS[lead.source] ?? "•"} {lead.source.replace(/_/g, " ")}
        </div>
      )}
      <div className="op-inline op-inline--justify-between op-inline--align-center" style={{ marginTop: 2 }}>
        <span className="op-text-xs op-text-muted">{format(new Date(lead.createdAt), "MMM d")}</span>
        <select
          style={selectStyle}
          value={lead.status}
          onClick={e => e.stopPropagation()}
          onChange={e => { e.stopPropagation(); onStatusChange(lead.id, e.target.value); }}
          aria-label="Change status"
        >
          {STATUSES.map(s => <option key={s} value={s}>{STATUS_CONFIG[s]?.label ?? s}</option>)}
        </select>
      </div>
    </div>
  );
}

/* ─── Kanban Board ───────────────────────────────────────────────────────── */
function KanbanBoard({ leads, onCardClick, onStatusChange }: {
  leads: Lead[];
  onCardClick: (id: string) => void;
  onStatusChange: (id: string, status: string) => void;
}) {
  const { t } = useTranslation();
  const columns = STATUSES.map(status => ({
    status,
    cfg: STATUS_CONFIG[status]!,
    leads: leads.filter(l => l.status === status),
  }));

  return (
    <div className="op-grid op-overflow-x-auto op-pb-sm" style={{ gridTemplateColumns: `repeat(${STATUSES.length}, minmax(200px, 1fr))` }}>
      {columns.map(col => (
        <div key={col.status} className="op-stack op-gap-sm" style={{ minWidth: 200 }}>
          {/* Column header */}
          <div className="op-inline op-inline--align-center op-inline--justify-between op-px-sm op-py-xs op-rounded-md" style={{ background: col.cfg.bg, border: `1px solid ${col.cfg.color}33` }}>
            <span className="op-text-xs op-font-bold op-uppercase op-tracking-wide" style={{ color: col.cfg.color }}>
              {col.cfg.label}
            </span>
            <span className="op-badge op-badge--sm" style={{ background: col.cfg.color + "22", color: col.cfg.color }}>
              {col.leads.length}
            </span>
          </div>
          {/* Cards */}
          <div className="op-stack op-gap-sm" style={{ minHeight: 80 }}>
            {col.leads.length === 0 ? (
              <div className="op-section-card op-rounded-md op-text-center op-text-xs op-text-muted op-py-md" style={{ border: "1px dashed var(--op-border)" }}>
                {t("crm.leads.noLeads", "No leads")}
              </div>
            ) : col.leads.map(lead => (
              <KanbanCard
                key={lead.id}
                lead={lead}
                onClick={() => onCardClick(lead.id)}
                onStatusChange={onStatusChange}
              />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

/* ─── Main Page ──────────────────────────────────────────────────────────── */
export default function LeadList() {
  const { t } = useTranslation();
  const qc = useQueryClient();

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [sourceFilter, setSourceFilter] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [selectedLeadId, setSelectedLeadId] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<"table" | "kanban">("table");
  const [form, setForm] = useState({
    companyName: "", contactName: "", contactEmail: "",
    contactPhone: "", jobTitle: "", source: "website", estimatedValue: "",
  });

  const { data: leadsRaw = [], isLoading } = useQuery<Lead[] | { items?: Lead[] }>({
    queryKey: ["leads"],
    queryFn: () => customFetch<Lead[] | { items?: Lead[] }>("/api/leads"),
    staleTime: 30_000,
  });

  const leads: Lead[] = useMemo(
    () => Array.isArray(leadsRaw)
      ? leadsRaw
      : ((leadsRaw as { items?: Lead[] }).items ?? []),
    [leadsRaw],
  );

  const createLead = useMutation({
    mutationFn: (data: typeof form) => customFetch<Lead>("/api/leads", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["leads"] });
      setShowForm(false);
      setForm({ companyName: "", contactName: "", contactEmail: "", contactPhone: "", jobTitle: "", source: "website", estimatedValue: "" });
      toast.success("Lead created");
    },
    onError: () => toast.error("Failed to create lead"),
  });

  const updateStatus = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      customFetch<Lead>(`/api/leads/${id}`, { method: "PATCH", body: JSON.stringify({ status }) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["leads"] }),
    onError: () => toast.error("Failed to update status"),
  });

  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    return leads.filter(l => {
      if (statusFilter && l.status !== statusFilter) return false;
      if (sourceFilter && l.source !== sourceFilter) return false;
      if (q && !(l.companyName ?? "").toLowerCase().includes(q) && !(l.contactName ?? "").toLowerCase().includes(q) && !(l.contactEmail ?? "").toLowerCase().includes(q)) return false;
      return true;
    });
  }, [leads, search, statusFilter, sourceFilter]);

  // Stats
  const total = leads.length;
  const qualified = leads.filter(l => l.status === "qualified").length;
  const converted = leads.filter(l => l.status === "converted").length;
  const avgScore = leads.length > 0
    ? Math.round(leads.filter(l => l.score != null).reduce((s, l) => s + (l.score ?? 0), 0) / (leads.filter(l => l.score != null).length || 1))
    : null;

return (
    <div className="op-page">
      {/* Header */}
      <div className="op-page-header__row">
        <div>
          <h1 className="op-page-header__title">{t("crm.leads.title", "Leads")}</h1>
          <p className="op-page-header__sub">{t("crm.leads.subtitle", "Manage and qualify incoming leads")}</p>
        </div>
        <div className="op-inline op-gap-sm op-inline--align-center">
          {/* View toggle */}
          <div className="op-inline op-rounded-md op-border op-overflow-hidden">
            {(["table", "kanban"] as const).map(mode => (
              <button
                key={mode}
                onClick={() => setViewMode(mode)}
                className={`op-btn op-btn--sm ${viewMode === mode ? "op-btn--primary" : "op-btn--ghost"}`}
                style={{ borderRadius: 0, borderRight: mode !== "kanban" ? "1px solid var(--op-border)" : undefined }}
                aria-pressed={viewMode === mode}
              >
                {mode === "table"
                  ? <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}><Menu size={12} />{t("crm.leads.table", "Table")}</span>
                  : <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}><LayoutGrid size={12} />{t("crm.leads.kanban", "Kanban")}</span>}
              </button>
            ))}
          </div>
          <PrimaryButton onClick={() => setShowForm(v => !v)}>+ {t("crm.leads.newLead", "New Lead")}</PrimaryButton>
        </div>
      </div>

      {/* Stats */}
      <div className="op-grid--4">
        {[
          { label: t("crm.leads.totalLeads", "Total Leads"), value: total, color: "var(--op-info)" },
          { label: t("crm.leads.qualified", "Qualified"), value: qualified, color: "var(--op-success)" },
          { label: t("crm.leads.converted", "Converted"), value: converted, color: "var(--op-chart-3)" },
          { label: t("crm.leads.avgScore", "Avg Score"), value: avgScore != null ? avgScore : "—", color: "var(--op-warning)" },
        ].map(s => (
          <div key={s.label} className="op-stat-card op-stat-card__body op-text-center">
            <div className="op-stat-card__label">{s.label}</div>
            <div className="op-stat-card__value" style={{ color: s.color }}>{s.value}</div>
          </div>
        ))}
      </div>

      {/* Create form */}
      {showForm && (
        <form
          onSubmit={e => { e.preventDefault(); createLead.mutate(form); }}
          className="op-section-card op-section-card__body op-form-grid op-grid--3"
        >
          {[
            { key: "companyName", label: t("common.company", "Company") + " *", required: true },
            { key: "contactName", label: t("common.contact", "Contact") + " *", required: true },
            { key: "contactEmail", label: t("common.email", "Email"), required: false },
            { key: "contactPhone", label: t("common.phone", "Phone"), required: false },
            { key: "jobTitle", label: t("common.jobTitle", "Job Title"), required: false },
            { key: "estimatedValue", label: t("common.estimatedValue", "Est. Value"), required: false },
          ].map(f => (
            <div key={f.key} className="op-form-field">
              <label className="op-form-field__label">{f.label}</label>
              <input
                className="op-input"
                value={(form as Record<string, string>)[f.key]}
                onChange={e => setForm(v => ({ ...v, [f.key]: e.target.value }))}
                required={f.required}
              />
            </div>
          ))}
          <div className="op-form-field">
            <label className="op-form-field__label">{t("common.source", "Source")}</label>
            <select className="op-select" value={form.source} onChange={e => setForm(v => ({ ...v, source: e.target.value }))}>
              {SOURCES.map(s => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
          <div className="op-form-actions op-form-actions--right" style={{ gridColumn: "1 / -1" }}>
            <PrimaryButton type="submit" disabled={createLead.isPending}>
              {createLead.isPending ? t("common.saving", "Saving…") : t("crm.leads.saveLead", "Save Lead")}
            </PrimaryButton>
            <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={() => setShowForm(false)}>
              {t("common.cancel", "Cancel")}
            </button>
          </div>
        </form>
      )}

      {/* Filters */}
      <div className="op-filter-bar">
        <input
          className="op-input"
          style={{ flex: "1 1 200px" }}
          placeholder={t("crm.leads.searchPlaceholder", "Search company, contact, email…")}
          value={search}
          onChange={e => { setSearch(e.target.value); }}
        />
        <select className="op-select" value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
          <option value="">{t("crm.leads.allStatuses", "All Statuses")}</option>
          {STATUSES.map(s => <option key={s} value={s}>{STATUS_CONFIG[s]?.label ?? s}</option>)}
        </select>
        <select className="op-select" value={sourceFilter} onChange={e => setSourceFilter(e.target.value)}>
          <option value="">{t("crm.leads.allSources", "All Sources")}</option>
          {SOURCES.map(s => <option key={s} value={s}>{s}</option>)}
        </select>
        {(search || statusFilter || sourceFilter) && (
          <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => { setSearch(""); setStatusFilter(""); setSourceFilter(""); }}>
            {t("common.clear", "Clear")}
          </button>
        )}
        <span className="op-text-xs op-text-muted op-self-center op-ml-auto">{t("crm.leads.leadCount", "{{count}} lead", { count: filtered.length })}{filtered.length !== 1 ? "s" : ""}</span>
      </div>

      {/* Table / Kanban */}
      {viewMode === "kanban" ? (
        <KanbanBoard
          leads={filtered}
          onCardClick={id => setSelectedLeadId(id)}
          onStatusChange={(id, status) => updateStatus.mutate({ id, status })}
        />
      ) : (
      <div className="op-table-wrapper">
        <table className="op-table">
          <thead>
            <tr>
              {[
                t("crm.leads.companyContact", "Company / Contact"),
                t("common.source", "Source"),
                t("common.status", "Status"),
                t("common.score", "Score"),
                t("common.value", "Value"),
                t("common.created", "Created"),
                t("common.actions", "Actions"),
              ].map(h => (
                <th key={h} className="op-table-th--sortable">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {isLoading
              ? Array.from({ length: 5 }).map((_, i) => <SkeletonRow key={i} />)
              : filtered.length === 0
                ? (
                  <tr>
                    <td colSpan={7} className="op-text-center op-text-muted op-text-sm op-py-xl">{t("crm.leads.noLeadsFound", "No leads found")}</td>
                  </tr>
                )
                : filtered.map(lead => (
                  <tr
                    key={lead.id}
                    className="op-table-tr--clickable"
                    onClick={() => setSelectedLeadId(lead.id)}
                  >
                    <td className="op-px-lg op-py-md">
                      <div className="op-font-semibold op-text-sm op-text-text">{lead.companyName}</div>
                      <div className="op-text-xs op-text-muted">
                        {lead.contactName}
                        {lead.jobTitle && <span> · {lead.jobTitle}</span>}
                      </div>
                      {lead.contactEmail && <div className="op-text-xs op-text-muted">{lead.contactEmail}</div>}
                    </td>
                    <td className="op-px-lg op-py-md op-text-xs op-text-muted">
                      {lead.source ? <span>{SOURCE_ICONS[lead.source] ?? "•"} {lead.source}</span> : "—"}
                    </td>
                    <td className="op-px-lg op-py-md"><StatusBadge status={lead.status} /></td>
                    <td className="op-px-lg op-py-md"><ScoreBadge score={lead.score} /></td>
                    <td className="op-px-lg op-py-md op-text-sm op-font-semibold op-text-text">
                      {lead.estimatedValue != null ? Number(lead.estimatedValue).toLocaleString() : "—"}
                    </td>
                    <td className="op-px-lg op-py-md op-text-xs op-text-muted op-whitespace-nowrap">
                      {format(new Date(lead.createdAt), "MMM d, yyyy")}
                    </td>
                    <td className="op-px-lg op-py-md" onClick={e => e.stopPropagation()}>
                      <select
                        className="op-select op-select--sm"
                        value={lead.status}
                        onChange={e => updateStatus.mutate({ id: lead.id, status: e.target.value })}
                        aria-label="Change status"
                      >
                        {STATUSES.map(s => <option key={s} value={s}>{STATUS_CONFIG[s]?.label ?? s}</option>)}
                      </select>
                    </td>
                  </tr>
                ))
            }
          </tbody>
        </table>
      </div>
      )}

      {/* Lead SidePanel — opens on row click */}
      <LeadSidePanel
        leadId={selectedLeadId}
        onClose={() => setSelectedLeadId(null)}
      />
    </div>
  );
}

