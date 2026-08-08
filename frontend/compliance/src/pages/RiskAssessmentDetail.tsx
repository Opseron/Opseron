import React, { useState, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { useParams, useNavigate } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import api from "@shared/lib/apiClient";

type RiskLevel = "low" | "medium" | "high" | "critical";

interface RiskAssessmentRecord {
  id: string;
  title: string;
  description?: string;
  category: string;
  riskLevel?: RiskLevel;
  likelihood: number;
  impact: number;
  riskScore: number;
  mitigationPlan?: string;
  owner?: string;
  status: string;
  createdAt: string;
  updatedAt?: string;
}

interface EditForm {
  title: string;
  description: string;
  riskLevel: RiskLevel | "";
  likelihood: number;
  impact: number;
  mitigationPlan: string;
}

async function fetchRiskAssessment(id: string): Promise<RiskAssessmentRecord> {
  const res = await api.get(`/api/compliance/risk-assessments/${id}`);
  return res.data;
}

async function updateRiskAssessment(id: string, data: Partial<EditForm>): Promise<RiskAssessmentRecord> {
  const res = await api.put(`/api/compliance/risk-assessments/${id}`, data);
  return res.data;
}

function RiskMatrix({ likelihood, impact }: { likelihood: number; impact: number }) {
  const cellColor = (l: number, i: number): string => {
    const score = l * i;
    if (score >= 20) return "var(--op-danger-bg)";
    if (score >= 12) return "var(--op-warning-bg)";
    if (score >= 6) return "var(--op-warning-bg)";
    return "var(--op-success-bg)";
  };

  const cellBorder = (l: number, i: number): string => {
    if (l === likelihood && i === impact) return "2px solid var(--op-accent-dk)";
    return "1px solid var(--op-gray-200)";
  };

  return (
    <div>
      <div className="op-inline op-inline--align-center op-gap-2 op-mb-2">
        <span className="op-text-sm op-font-semibold">Risk Matrix</span>
        <span className="op-text-xs op-text-muted">
          (highlighted cell = current position)
        </span>
      </div>
      <div className="op-inline" style={{ gap: 0 }}>
        <div className="op-flex-col op-items-center op-justify-center" style={{ width: "24px", marginRight: "4px" }}>
          <span className="op-text-xs op-text-muted" style={{ writingMode: "vertical-rl", transform: "rotate(180deg)" }}>
            Likelihood →
          </span>
        </div>
        <div>
          {[5, 4, 3, 2, 1].map((l) => (
            <div key={l} className="op-inline">
              <div className="op-flex-col op-items-center op-justify-center op-text-xs" style={{ width: "20px", flexShrink: 0 }}>
                {l}
              </div>
              {[1, 2, 3, 4, 5].map((i) => (
                <div
                  key={i}
                  title={`Likelihood ${l}, Impact ${i} — Score ${l * i}`}
                  className="op-flex-col op-items-center op-justify-center"
                  style={{
                    width: "44px",
                    height: "44px",
                    background: cellColor(l, i),
                    border: cellBorder(l, i),
                    fontSize: "0.75rem",
                    fontWeight: l === likelihood && i === impact ? 700 : 400,
                    color: l === likelihood && i === impact ? "var(--op-accent)" : "var(--op-secondary)",
                    cursor: "default",
                    boxSizing: "border-box",
                  }}
                >
                  {l * i}
                </div>
              ))}
            </div>
          ))}
          <div className="op-inline" style={{ marginLeft: "20px" }}>
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="op-text-center op-text-xs op-text-muted" style={{ width: "44px", paddingTop: "4px" }}>
                {i}
              </div>
            ))}
          </div>
          <div className="op-text-center op-text-xs op-text-muted" style={{ marginTop: "2px" }}>
            Impact →
          </div>
        </div>
      </div>
    </div>
  );
}

const RISK_LEVEL_COLORS: Record<RiskLevel, { bg: string; color: string }> = {
  low: { bg: "var(--op-success-bg)", color: "var(--op-success)" },
  medium: { bg: "var(--op-warning-bg)", color: "var(--op-warning)" },
  high: { bg: "var(--op-warning-bg)", color: "var(--op-warning)" },
  critical: { bg: "var(--op-danger-bg)", color: "var(--op-danger)" },
};

export default function RiskAssessmentDetail() {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const qc = useQueryClient();

  const { data: assessment, isLoading, isError } = useQuery({
    queryKey: ["compliance", "risk-assessments", id],
    queryFn: () => fetchRiskAssessment(id!),
    enabled: !!id,
  });

  const [editForm, setEditForm] = useState<EditForm>({
    title: "",
    description: "",
    riskLevel: "",
    likelihood: 3,
    impact: 3,
    mitigationPlan: "",
  });
  const [formErrors, setFormErrors] = useState<Partial<Record<keyof EditForm, string>>>({});

  useEffect(() => {
    if (!assessment) return;
    const form = {
      title: assessment.title ?? "",
      description: assessment.description ?? "",
      riskLevel: (assessment.riskLevel as RiskLevel) ?? "",
      likelihood: assessment.likelihood ?? 3,
      impact: assessment.impact ?? 3,
      mitigationPlan: assessment.mitigationPlan ?? "",
    };
    Promise.resolve().then(() => setEditForm(form));
  }, [assessment]);

  const updateMutation = useMutation({
    mutationFn: (data: Partial<EditForm>) => updateRiskAssessment(id!, data),
    onSuccess: (updated) => {
      qc.setQueryData(["compliance", "risk-assessments", id], updated);
      qc.invalidateQueries({ queryKey: ["compliance", "risk-assessments"] });
    },
  });

  function validate(): boolean {
    const errs: Partial<Record<keyof EditForm, string>> = {};
    if (!editForm.title.trim()) errs.title = "Title is required";
    if (!editForm.riskLevel) errs.riskLevel = "Risk level is required";
    if (editForm.likelihood < 1 || editForm.likelihood > 5) errs.likelihood = "Must be 1–5";
    if (editForm.impact < 1 || editForm.impact > 5) errs.impact = "Must be 1–5";
    setFormErrors(errs);
    return Object.keys(errs).length === 0;
  }

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!validate()) return;
    updateMutation.mutate({
      title: editForm.title,
      description: editForm.description || undefined,
      riskLevel: editForm.riskLevel || undefined,
      likelihood: editForm.likelihood,
      impact: editForm.impact,
      mitigationPlan: editForm.mitigationPlan || undefined,
    } as Partial<EditForm>);
  }

  if (isLoading) {
    return <div className="op-spinner--md op-mx-auto op-mt-8" />;
  }

  if (isError || !assessment) {
    return (
      <div className="op-page">
        <div className="op-alert op-alert--danger">Failed to load risk assessment.</div>
        <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => navigate(-1)}>← Back</button>
      </div>
    );
  }

  const riskLevel = assessment.riskLevel as RiskLevel | undefined;
  const riskColors = riskLevel ? RISK_LEVEL_COLORS[riskLevel] : RISK_LEVEL_COLORS.low;

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <button className="op-btn op-btn--ghost op-btn--sm op-mb-2" onClick={() => navigate(-1)}>
            ← Back to Risk Assessments
          </button>
          <h1 className="op-page-title">{assessment.title}</h1>
          <div className="op-inline op-inline--align-center op-gap-2 op-mt-1">
            {riskLevel && (
              <span className="op-badge" style={{ background: riskColors.bg, color: riskColors.color }}>
                {riskLevel}
              </span>
            )}
            <span className={`op-badge ${
              assessment.status === "completed" ? "op-badge--success" :
              assessment.status === "in_progress" ? "op-badge--warning" : "op-badge--neutral"
            }`}>
              {assessment.status}
            </span>
          </div>
        </div>
      </div>

      <div className="op-grid op-grid--2 op-gap-4 op-mb-4">
        <div className="op-card op-card--pad-md">
          <RiskMatrix likelihood={assessment.likelihood ?? 3} impact={assessment.impact ?? 3} />
          <div className="op-inline op-gap-4 op-mt-3">
            <div>
              <span className="op-form-label">Likelihood</span>
              <div className="op-kpi__value">{assessment.likelihood ?? "—"}</div>
            </div>
            <div>
              <span className="op-form-label">Impact</span>
              <div className="op-kpi__value">{assessment.impact ?? "—"}</div>
            </div>
            <div>
              <span className="op-form-label">Score</span>
              <div className="op-kpi__value">{assessment.riskScore ?? "—"}</div>
            </div>
          </div>
        </div>

        <div className="op-card op-card--pad-md">
          <div className="op-stack op-gap-3">
            <div>
              <span className="op-form-label">Category</span>
              <div>{assessment.category}</div>
            </div>
            {assessment.description && (
              <div>
                <span className="op-form-label">Description</span>
                <div>{assessment.description}</div>
              </div>
            )}
            {assessment.mitigationPlan && (
              <div>
                <span className="op-form-label">Mitigation Plan</span>
                <div>{assessment.mitigationPlan}</div>
              </div>
            )}
            {assessment.owner && (
              <div>
                <span className="op-form-label">Owner</span>
                <div>{assessment.owner}</div>
              </div>
            )}
            <div>
              <span className="op-form-label">Created</span>
              <div>{new Date(assessment.createdAt).toLocaleString()}</div>
            </div>
          </div>
        </div>
      </div>

      <div className="op-section-card__header">
        <h2 className="op-section-card__title">{t('compliance.riskDetail')}</h2>
      </div>

      <form className="op-section-card op-section-card__body" onSubmit={handleSave} noValidate>
        {updateMutation.isSuccess && (
          <div className="op-alert op-alert--success op-mb-4">Assessment updated successfully.</div>
        )}
        {updateMutation.isError && (
          <div className="op-alert op-alert--danger op-mb-4">Failed to update assessment. Please try again.</div>
        )}

        <div style={{display:"flex",gap:"var(--op-space-3)",flexWrap:"wrap"}}>
          <div className="op-form-group">
            <label className="op-form-label">Title *</label>
            <input
              className={`op-input${formErrors.title ? " op-input--error" : ""}`}
              value={editForm.title}
              onChange={e => setEditForm(f => ({ ...f, title: e.target.value }))}
            />
            {formErrors.title && <span className="op-form-error">{formErrors.title}</span>}
          </div>
          <div className="op-form-group">
            <label className="op-form-label">Risk Level *</label>
            <select
              className={`op-select${formErrors.riskLevel ? " op-input--error" : ""}`}
              value={editForm.riskLevel}
              onChange={e => setEditForm(f => ({ ...f, riskLevel: e.target.value as RiskLevel | "" }))}
            >
              <option value="">Select risk level…</option>
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
              <option value="critical">Critical</option>
            </select>
            {formErrors.riskLevel && <span className="op-form-error">{formErrors.riskLevel}</span>}
          </div>
          <div className="op-form-group">
            <label className="op-form-label">Likelihood (1–5)</label>
            <input
              className={`op-input${formErrors.likelihood ? " op-input--error" : ""}`}
              type="number"
              min={1}
              max={5}
              value={editForm.likelihood}
              onChange={e => setEditForm(f => ({ ...f, likelihood: Number(e.target.value) }))}
            />
            {formErrors.likelihood && <span className="op-form-error">{formErrors.likelihood}</span>}
          </div>
          <div className="op-form-group">
            <label className="op-form-label">Impact (1–5)</label>
            <input
              className={`op-input${formErrors.impact ? " op-input--error" : ""}`}
              type="number"
              min={1}
              max={5}
              value={editForm.impact}
              onChange={e => setEditForm(f => ({ ...f, impact: Number(e.target.value) }))}
            />
            {formErrors.impact && <span className="op-form-error">{formErrors.impact}</span>}
          </div>
        </div>
        <div style={{display:"flex",gap:"var(--op-space-3)",flexWrap:"wrap"}}>
          <div className="op-form-group op-flex-1">
            <label className="op-form-label">Description</label>
            <textarea
              className="op-input op-textarea"
              rows={3}
              value={editForm.description}
              onChange={e => setEditForm(f => ({ ...f, description: e.target.value }))}
            />
          </div>
          <div className="op-form-group op-flex-1">
            <label className="op-form-label">Mitigation Plan</label>
            <textarea
              className="op-input op-textarea"
              rows={3}
              value={editForm.mitigationPlan}
              onChange={e => setEditForm(f => ({ ...f, mitigationPlan: e.target.value }))}
            />
          </div>
        </div>
        <div className="op-form-actions">
          <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={updateMutation.isPending}>
            {updateMutation.isPending ? "Saving…" : t('actions.save')}
          </button>
        </div>
      </form>
    </div>
  );
}
