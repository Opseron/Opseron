import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import {
  useListRiskAssessments,
  getListRiskAssessmentsQueryKey,
  useCreateRiskAssessment,
  useUpdateRiskAssessment,
} from "@workspace/api-client-react";
import type { RiskAssessment } from "@workspace/api-client-react";
import { DataTable } from "@shared/components/data/DataTable";
import type { Column } from "@shared/components/data/DataTable";

const EMPTY_FORM = { title: "", category: "", likelihood: 3, impact: 3, mitigationPlan: "", owner: "" };

type RiskLevel = "low" | "medium" | "high" | "critical";

function getRiskLevel(score: number): RiskLevel {
  if (score >= 20) return "critical";
  if (score >= 12) return "high";
  if (score >= 6) return "medium";
  return "low";
}

function RiskLevelBadge({ riskLevel, score }: { riskLevel?: string; score?: number }) {
  const level: RiskLevel = (riskLevel as RiskLevel) ?? (score != null ? getRiskLevel(score) : "low");

  const colorMap: Record<RiskLevel, { bg: string; color: string }> = {
    low: { bg: "var(--op-success-bg)", color: "var(--op-success)" },
    medium: { bg: "var(--op-warning-bg)", color: "var(--op-warning)" },
    high: { bg: "var(--op-warning-bg)", color: "var(--op-warning)" },
    critical: { bg: "var(--op-danger-bg)", color: "var(--op-danger)" },
  };
  const { bg, color } = colorMap[level];

  return (
    <span
      className="op-badge op-text-xs op-capitalize"
      style={{ background: bg, color }}
    >
      {level}
    </span>
  );
}

export default function RiskAssessmentsList() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { data: assessments, isLoading } = useListRiskAssessments();
  const createAssessment = useCreateRiskAssessment({
    onSuccess: () => qc.invalidateQueries({ queryKey: getListRiskAssessmentsQueryKey() }),
  });
  const updateAssessment = useUpdateRiskAssessment({
    mutation: { onSuccess: () => qc.invalidateQueries({ queryKey: getListRiskAssessmentsQueryKey() }) },
  });

  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);

  const columns: Column<RiskAssessment>[] = [
    {
      key: "title",
      header: t("compliance.fields.title", "Title"),
      render: (v, row) => (
        <button
          className="op-btn op-btn--ghost op-btn--sm"
          style={{ fontWeight: 600, textAlign: "left" }}
          onClick={() => navigate(`risk-assessments/${row.id}`)}
        >
          {v as string}
        </button>
      ),
    },
    { key: "category", header: t("compliance.fields.category", "Category"), width: "120px" },
    {
      key: "riskLevel",
      header: t("compliance.fields.riskLevel", "Risk Level"),
      width: "120px",
      render: (v, row) => (
        <RiskLevelBadge
          riskLevel={v as string | undefined}
          score={row.riskScore as number | undefined}
        />
      ),
    },
    {
      key: "riskScore",
      header: t("compliance.fields.score", "Score"),
      width: "80px",
      render: (v) => {
        const score = v as number;
        const cls = score >= 15 ? "op-badge--danger" : score >= 8 ? "op-badge--warning" : "op-badge--success";
        return <span className={`op-badge ${cls}`}>{score}</span>;
      },
    },
    { key: "owner", header: t("compliance.fields.owner", "Owner"), width: "130px" },
    {
      key: "status",
      header: t("common.status", "Status"),
      width: "110px",
      render: (v) => {
        const status = v as string;
        const cls = status === "completed" ? "op-badge--success" : status === "in_progress" ? "op-badge--warning" : "op-badge--neutral";
        return <span className={`op-badge ${cls}`}>{status}</span>;
      },
    },
    {
      key: "id",
      header: t("common.actions", "Actions"),
      width: "120px",
      render: (_, row) =>
        (row.status as string) !== "completed" ? (
          <button
            className="op-btn op-btn--ghost op-btn--sm"
            onClick={() => updateAssessment.mutate({ id: row.id, data: { status: "completed" } })}
          >
            {t("compliance.complete", "Complete")}
          </button>
        ) : null,
    },
  ];

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    createAssessment.mutate(
      {
        data: {
          title: form.title,
          category: form.category,
          likelihood: form.likelihood,
          impact: form.impact,
          mitigationPlan: form.mitigationPlan || undefined,
          owner: form.owner || undefined,
        },
      },
      { onSuccess: () => { setShowForm(false); setForm(EMPTY_FORM); } },
    );
  }

  const list: RiskAssessment[] = Array.isArray(assessments) ? assessments as RiskAssessment[] : (assessments as unknown as { items?: RiskAssessment[] })?.items ?? [];
  const highRiskCount = list.filter((a: RiskAssessment) => Number(a.riskScore) >= 15).length;
  const mediumRiskCount = list.filter((a: RiskAssessment) => Number(a.riskScore) >= 8 && Number(a.riskScore) < 15).length;
  const completedCount = list.filter((a: RiskAssessment) => a.status === "completed").length;

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">{t('compliance.riskAssessments')}</h1>
          <p className="op-page-subtitle">{t("compliance.riskSubtitle", "Identify, track, and mitigate operational and regulatory risks")}</p>
        </div>
        <div className="op-header-actions">
          <button className="op-btn op-btn--primary" onClick={() => setShowForm(!showForm)}>+ {t("compliance.newRiskAssessment", "New Assessment")}</button>
        </div>
      </div>

      <div className="op-stats-grid">
        <div className="op-stat-card">
          <div className="stat-icon" style={{ background: "var(--op-danger-bg)" }}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--op-danger)" strokeWidth="2">
              <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/>
              <line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>
            </svg>
          </div>
          <div><div className="stat-label">{t("compliance.highRisk", "High Risk (>=15)")}</div><div className="stat-value">{highRiskCount}</div></div>
        </div>
        <div className="op-stat-card">
          <div className="stat-icon" style={{ background: "var(--op-warning-bg)" }}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--op-warning)" strokeWidth="2">
              <circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>
            </svg>
          </div>
          <div><div className="stat-label">{t("compliance.mediumRisk", "Medium Risk (8-14)")}</div><div className="stat-value">{mediumRiskCount}</div></div>
        </div>
        <div className="op-stat-card">
          <div className="stat-icon" style={{ background: "var(--op-success-bg)" }}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--op-success)" strokeWidth="2">
              <polyline points="20 6 9 17 4 12"/>
            </svg>
          </div>
          <div><div className="stat-label">{t("compliance.completed", "Completed")}</div><div className="stat-value">{completedCount}</div></div>
        </div>
        <div className="op-stat-card">
          <div className="stat-icon" style={{ background: "var(--op-accent-lt)" }}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--op-accent)" strokeWidth="2">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
              <polyline points="14 2 14 8 20 8"/>
            </svg>
          </div>
          <div><div className="stat-label">{t("common.total", "Total")}</div><div className="stat-value">{list.length}</div></div>
        </div>
      </div>

      <div className="op-section-card__header">
        <h2 className="op-section-card__title">{t('compliance.riskAssessments')}</h2>
      </div>

      {showForm && (
        <form className="op-section-card op-section-card__body" onSubmit={handleSubmit}>
          <div style={{display:"flex",gap:"var(--op-space-3)",flexWrap:"wrap"}}>
            <div className="op-form-group">
              <label className="op-form-label">{t("compliance.fields.title", "Title")}</label>
              <input className="op-input" value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))} required />
            </div>
            <div className="op-form-group">
              <label className="op-form-label">{t("compliance.fields.category", "Category")}</label>
              <input className="op-input" value={form.category} onChange={e => setForm(f => ({ ...f, category: e.target.value }))} required />
            </div>
            <div className="op-form-group">
              <label className="op-form-label">{t("compliance.fields.likelihood", "Likelihood (1-5)")}</label>
              <input className="op-input" type="number" min={1} max={5} value={form.likelihood} onChange={e => setForm(f => ({ ...f, likelihood: Number(e.target.value) }))} required />
            </div>
            <div className="op-form-group">
              <label className="op-form-label">{t("compliance.fields.impact", "Impact (1-5)")}</label>
              <input className="op-input" type="number" min={1} max={5} value={form.impact} onChange={e => setForm(f => ({ ...f, impact: Number(e.target.value) }))} required />
            </div>
            <div className="op-form-group">
              <label className="op-form-label">{t("compliance.fields.mitigationPlan", "Mitigation Plan")}</label>
              <input className="op-input" value={form.mitigationPlan} onChange={e => setForm(f => ({ ...f, mitigationPlan: e.target.value }))} />
            </div>
            <div className="op-form-group">
              <label className="op-form-label">{t("compliance.fields.owner", "Owner")}</label>
              <input className="op-input" value={form.owner} onChange={e => setForm(f => ({ ...f, owner: e.target.value }))} />
            </div>
          </div>
          <div className="op-form-actions">
            <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={createAssessment.isPending}>
              {createAssessment.isPending ? t("actions.saving", "Saving...") : t('actions.save')}
            </button>
            <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={() => setShowForm(false)}>{t('actions.cancel')}</button>
          </div>
        </form>
      )}

      <DataTable<RiskAssessment>
        columns={columns}
        data={list}
        loading={isLoading}
        emptyMessage={t("compliance.emptyRiskAssessments", "No risk assessments found.")}
      />
    </div>
  );
}
