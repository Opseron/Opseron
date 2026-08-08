import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useQueryClient, useMutation } from "@tanstack/react-query";
import {
  useListCampaigns,
  getListCampaignsQueryKey,
  useCreateCampaign,
} from "@workspace/api-client-react";
import type { Campaign } from "@workspace/api-client-react";
import { DataTable } from "@shared/components/data/DataTable";
import type { Column } from "@shared/components/data/DataTable";
import { BudgetProgressBar } from "../components/BudgetProgressBar";
import SidePanel from "@shared/components/SidePanel";
import api from "@shared/lib/apiClient";

// ── Approval status badge ─────────────────────────────────────────────────────

const APPROVAL_COLORS: Record<string, { bg: string; color: string; border: string }> = {
  draft:    { bg: "var(--op-bg)", color: "var(--op-muted)", border: "var(--op-border-strong)" },
  review:   { bg: "var(--op-warning-bg)", color: "var(--op-warning)", border: "var(--op-chart-4)" },
  approved: { bg: "var(--op-accent-lt)", color: "var(--op-badge-green)", border: "var(--op-success-bg)" },
  rejected: { bg: "var(--op-danger-bg)", color: "var(--op-badge-red)", border: "var(--op-danger-bg)" },
};

function ApprovalBadge({ status }: { status?: string | null }) {
  if (!status) return null;
  const c = APPROVAL_COLORS[status] ?? APPROVAL_COLORS.draft;
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 4,
        padding: "2px 8px",
        borderRadius: 99,
        fontSize: 11,
        fontWeight: 600,
        background: c.bg,
        color: c.color,
        border: `1px solid ${c.border}`,
        textTransform: "capitalize",
        whiteSpace: "nowrap",
      }}
    >
      {status}
    </span>
  );
}

// ── Calendar toggle icon ──────────────────────────────────────────────────────

function CalendarIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <rect x="3" y="4" width="18" height="18" rx="2" ry="2"/>
      <line x1="16" y1="2" x2="16" y2="6"/>
      <line x1="8" y1="2" x2="8" y2="6"/>
      <line x1="3" y1="10" x2="21" y2="10"/>
    </svg>
  );
}

// ── Extended Campaign type (includes approval_status from API) ────────────────

type CampaignWithApproval = Campaign & {
  approvalStatus?: string | null;
  spent?: string | null;
};

// ── Form defaults ─────────────────────────────────────────────────────────────

const EMPTY_FORM = {
  name: "",
  type: "email" as Campaign["type"],
  startDate: "",
  endDate: "",
  budget: "",
  status: "draft" as Campaign["status"],
};

// ── Main component ────────────────────────────────────────────────────────────

export default function CampaignsList() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { data: campaigns, isLoading } = useListCampaigns();
  const createCampaign = useCreateCampaign({
    mutation: { onSuccess: () => qc.invalidateQueries({ queryKey: getListCampaignsQueryKey() }) },
  });

  const submitForReview = useMutation({
    mutationFn: ({ id }: { id: string }) =>
      api.patch(`/api/marketing/campaigns/${id}`, { approvalStatus: "review" }).then(r => r.data),
    onSuccess: () => qc.invalidateQueries({ queryKey: getListCampaignsQueryKey() }),
  });

  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [selectedCampaignId, setSelectedCampaignId] = useState<string | null>(null);

  React.useEffect(() => {
    if (searchParams.get("new") !== "1") return;
    setShowForm(true);
    const next = new URLSearchParams(searchParams);
    next.delete("new");
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams]);

  const columns: Column<CampaignWithApproval>[] = [
    {
      key: "name",
      header: t("common.name", "Name"),
      render: (v, row) => (
        <button className="op-btn op-btn--ghost op-btn--sm" style={{ fontWeight: 600 }} onClick={() => setSelectedCampaignId(row.id)}>
          {v as string}
        </button>
      ),
    },
    { key: "type",      header: t("common.type", "Type"),     width: "100px", render: (v) => <span className="op-badge op-badge--neutral">{v as string}</span> },
    { key: "startDate", header: t("common.startDate", "Start"), width: "110px", render: (v) => v ? new Date(v as string).toLocaleDateString() : "—" },
    { key: "endDate",   header: t("common.endDate", "End"),   width: "110px", render: (v) => v ? new Date(v as string).toLocaleDateString() : "—" },
    {
      key: "budget",
      header: t("marketing.budget", "Budget"),
      width: "160px",
      render: (v, row) => {
        const budget = Number(v ?? 0);
        const spent = Number(row.spent ?? 0);
        if (!budget) return <span style={{ color: "var(--op-muted)" }}>—</span>;
        return <BudgetProgressBar budget={budget} spent={spent} compact />;
      },
    },
    { key: "approvalStatus", header: t("marketing.approval", "Approval"), width: "110px", render: (v) => <ApprovalBadge status={v as string | null} /> },
    {
      key: "status",
      header: t("common.status", "Status"),
      width: "100px",
      render: (v) => {
        const s = v as string;
        const cls = s === "active" ? "op-badge--success" : s === "completed" ? "op-badge--info" : "op-badge--neutral";
        return <span className={`op-badge ${cls}`}>{s}</span>;
      },
    },
    {
      key: "id" as keyof CampaignWithApproval,
      header: t("common.actions", "Actions"),
      width: "160px",
      render: (_, row) => (
        <div style={{ display: "flex", gap: "0.5rem" }}>
          {(!row.approvalStatus || row.approvalStatus === "draft") && (
            <button
              className="op-btn op-btn--ghost op-btn--sm"
              disabled={submitForReview.isPending}
              onClick={(e) => {
                e.stopPropagation();
                submitForReview.mutate({ id: row.id });
              }}
            >
              {t("marketing.approval.submitForReview", "Submit for Review")}
            </button>
          )}
        </div>
      ),
    },
  ];

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    createCampaign.mutate(
      { data: { ...form, budget: form.budget || undefined } },
      { onSuccess: () => { setShowForm(false); setForm(EMPTY_FORM); } },
    );
  }

  const list: CampaignWithApproval[] = Array.isArray(campaigns) ? campaigns as CampaignWithApproval[] : [];
  const selectedCampaign = list.find((campaign: CampaignWithApproval) => campaign.id === selectedCampaignId) ?? null;
  const activeCount = list.filter((c: CampaignWithApproval) => c.status === "active").length;
  const totalBudget = list.reduce((s: number, c: CampaignWithApproval) => s + Number(c.budget ?? 0), 0);

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">{t("marketing.campaigns", "Campaigns")}</h1>
          <p className="op-page-subtitle">{t("marketing.campaignsSubtitle", "Manage marketing campaigns and track engagement")}</p>
        </div>
        <div className="op-header-actions">
          <button
            className="op-btn op-btn--ghost op-btn--sm"
            onClick={() => navigate("/marketing/calendar")}
            title="Switch to calendar view"
            style={{ display: "flex", alignItems: "center", gap: 6 }}
          >
            <CalendarIcon />
            {t("marketing.campaignCalendar", "Calendar")}
          </button>
          <button className="op-btn op-btn--primary" onClick={() => setShowForm(!showForm)}>+ {t("marketing.newCampaign", "New Campaign")}</button>
        </div>
      </div>

      <div className="op-stats-grid">
        <div className="op-stat-card">
          <div className="op-stat-card__icon" style={{ background: "var(--op-accent-lt)" }}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--op-accent)" strokeWidth="2">
              <path d="M22 12h-4l-3 9L9 3l-3 9H2"/>
            </svg>
          </div>
          <div>
            <div className="op-stat-card__label">{t("marketing.totalCampaigns", "Total Campaigns")}</div>
            <div className="op-stat-card__value">{list.length}</div>
          </div>
        </div>
        <div className="op-stat-card">
          <div className="op-stat-card__icon" style={{ background: "var(--op-success-bg)" }}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--op-success)" strokeWidth="2">
              <circle cx="12" cy="12" r="10"/>
              <polyline points="12 6 12 12 16 14"/>
            </svg>
          </div>
          <div>
            <div className="op-stat-card__label">{t("status.active", "Active")}</div>
            <div className="op-stat-card__value">{activeCount}</div>
          </div>
        </div>
        <div className="op-stat-card">
          <div className="op-stat-card__icon" style={{ background: "var(--op-warning-bg)" }}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--op-warning)" strokeWidth="2">
              <line x1="12" y1="1" x2="12" y2="23"/>
              <path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>
            </svg>
          </div>
          <div>
            <div className="op-stat-card__label">{t("marketing.totalBudget", "Total Budget")}</div>
            <div className="op-stat-card__value">${totalBudget.toLocaleString("en-US", { minimumFractionDigits: 0 })}</div>
          </div>
        </div>
      </div>

      <div className="op-section__header">
        <h2 className="op-section__title">{t("marketing.allCampaigns", "All Campaigns")}</h2>
      </div>

      {showForm && (
        <form className="op-section-card" onSubmit={handleSubmit}>
          <div className="op-form-grid op-grid--5">
            <div className="op-form-field">
              <label className="op-form-field__label">{t("common.name", "Name")}</label>
              <input className="op-input" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} required />
            </div>
            <div className="op-form-field">
              <label className="op-form-field__label">{t("common.type", "Type")}</label>
              <select className="op-select" value={form.type} onChange={e => setForm(f => ({ ...f, type: e.target.value as Campaign["type"] }))}>
                <option value="email">{t("marketing.email", "Email")}</option>
                <option value="event">{t("marketing.event", "Event")}</option>
                <option value="social">{t("marketing.social", "Social")}</option>
                <option value="paid">{t("marketing.paid", "Paid")}</option>
              </select>
            </div>
            <div className="op-form-field">
              <label className="op-form-field__label">{t("common.startDate", "Start Date")}</label>
              <input className="op-input" type="date" value={form.startDate} onChange={e => setForm(f => ({ ...f, startDate: e.target.value }))} required />
            </div>
            <div className="op-form-field">
              <label className="op-form-field__label">{t("common.endDate", "End Date")}</label>
              <input className="op-input" type="date" value={form.endDate} onChange={e => setForm(f => ({ ...f, endDate: e.target.value }))} />
            </div>
            <div className="op-form-field">
              <label className="op-form-field__label">{t("marketing.budget", "Budget")}</label>
              <input className="op-input" type="number" step="0.01" min="0" value={form.budget} onChange={e => setForm(f => ({ ...f, budget: e.target.value }))} />
            </div>
          </div>
          <div className="op-form-actions op-form-actions--right">
            <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={createCampaign.isPending}>
              {createCampaign.isPending ? t("actions.saving", "Saving…") : t("actions.save", "Save")}
            </button>
            <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={() => setShowForm(false)}>{t("actions.cancel", "Cancel")}</button>
          </div>
        </form>
      )}

      <DataTable<CampaignWithApproval>
        columns={columns}
        data={list}
        loading={isLoading}
        emptyMessage={t("marketing.noCampaignsFound", "No campaigns found. Create your first campaign above.")}
      />
      <SidePanel
        open={!!selectedCampaign}
        onClose={() => setSelectedCampaignId(null)}
        width={720}
        title={selectedCampaign?.name ?? t("marketing.campaigns", "Campaigns")}
      >
        {selectedCampaign && (
          <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
            <a href={`/marketing/campaigns/${selectedCampaign.id}`} style={{ color: "var(--op-accent)" }}>
              {t("marketing.viewFullDetails", "View Full Details")}
            </a>
            <div className="op-stats-grid">
              <div className="op-stat-card"><div className="op-stat-card__label">{t("marketing.kpi.sent", "Sent")}</div><div className="op-stat-card__value">—</div></div>
              <div className="op-stat-card"><div className="op-stat-card__label">{t("marketing.kpi.delivered", "Delivered")}</div><div className="op-stat-card__value">—</div></div>
              <div className="op-stat-card"><div className="op-stat-card__label">{t("marketing.kpi.opened", "Opened")}</div><div className="op-stat-card__value">—</div></div>
              <div className="op-stat-card"><div className="op-stat-card__label">{t("marketing.kpi.clicked", "Clicked")}</div><div className="op-stat-card__value">—</div></div>
              <div className="op-stat-card"><div className="op-stat-card__label">{t("marketing.kpi.converted", "Converted")}</div><div className="op-stat-card__value">—</div></div>
            </div>
            <div className="op-section-card" style={{ padding: "1rem" }}>
              <div style={{ marginBottom: "0.5rem", fontWeight: 600 }}>{t("marketing.budgetUtilization", "Budget Utilization")}</div>
              <BudgetProgressBar budget={Number(selectedCampaign.budget ?? 0)} spent={Number(selectedCampaign.spent ?? 0)} />
            </div>
            <div className="op-grid op-grid--2" style={{ gap: "0.75rem" }}>
              <div><strong>{t("common.status", "Status")}:</strong> {selectedCampaign.status}</div>
              <div><strong>{t("common.startDate", "Start Date")}:</strong> {selectedCampaign.startDate ? new Date(selectedCampaign.startDate).toLocaleDateString() : "—"}</div>
              <div><strong>{t("common.endDate", "End Date")}:</strong> {selectedCampaign.endDate ? new Date(selectedCampaign.endDate).toLocaleDateString() : "—"}</div>
            </div>
          </div>
        )}
      </SidePanel>
    </div>
  );
}
