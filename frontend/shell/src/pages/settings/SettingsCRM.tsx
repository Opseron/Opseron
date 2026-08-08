import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import api from "@shared/lib/apiClient";
import { toast } from "sonner";
import { useTranslation } from "react-i18next";

interface CRMConfig {
  defaultLeadStages: string[];
  defaultOpportunityStages: string[];
  leadScoringEnabled: boolean;
  leadScoreThreshold: number;
  autoAssignLeads: boolean;
  duplicateDetectionEnabled: boolean;
  activityReminderDays: number;
}

const DEFAULT_LEAD_STAGES = ["new", "contacted", "qualified", "proposal", "negotiation", "closed_won", "closed_lost"];
const DEFAULT_OPP_STAGES = ["prospecting", "qualification", "proposal", "negotiation", "closed_won", "closed_lost"];

function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label style={{ display: "flex", alignItems: "center", gap: "0.5rem", cursor: "pointer", fontSize: "0.8125rem", marginBottom: "0.75rem" }}>
      <input type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)} />
      {label}
    </label>
  );
}

function StageList({ stages, onChange }: { stages: string[]; onChange: (s: string[]) => void }) {
  const { t: _t } = useTranslation();
  const [newStage, setNewStage] = useState("");
  const stagesArray = Array.isArray(stages) ? stages : [];

  return (
    <div>
      <div className="op-inline op-inline--wrap op-inline--gap-xs" style={{ marginBottom: "0.5rem" }}>
        {stagesArray.map((s, i) => (
          <span key={i} className="op-badge op-badge--accent op-badge--sm" style={{ display: "inline-flex", alignItems: "center", gap: "0.25rem", padding: "0.2rem 0.5rem", fontSize: "0.75rem", fontWeight: 500 }}>
            {s}
            <button type="button" onClick={() => onChange(stagesArray.filter((_, j) => j !== i))}
              className="op-btn op-btn--ghost op-btn--xs op-btn--icon" aria-label="Remove stage">
              ×
            </button>
          </span>
        ))}
      </div>
      <div className="op-inline op-inline--gap-xs" style={{ alignItems: "center" }}>
        <input className="op-input op-input--sm" style={{ flex: 1 }} value={newStage} onChange={e => setNewStage(e.target.value)}
          placeholder="Add stage…" onKeyDown={e => { if (e.key === "Enter" && newStage.trim()) { onChange([...stagesArray, newStage.trim()]); setNewStage(""); } }} />
        <button type="button" className="op-btn op-btn--primary op-btn--sm" onClick={() => { if (newStage.trim()) { onChange([...stagesArray, newStage.trim()]); setNewStage(""); } }}>
          Add
        </button>
      </div>
    </div>
  );
}

export default function SettingsCRM() {
  const { t } = useTranslation();
  const qc = useQueryClient();

  const { data: configData, isLoading } = useQuery<CRMConfig>({
    queryKey: ["config-settings", "crm"],
    queryFn: () => api.get("/api/config/settings/crm").then(r => r.data.value ?? {}) });

  const config = React.useMemo(() => (configData ?? {}) as CRMConfig, [configData]);

  const [form, setForm] = useState<CRMConfig>({
    defaultLeadStages: Array.isArray(config.defaultLeadStages) ? config.defaultLeadStages : DEFAULT_LEAD_STAGES,
    defaultOpportunityStages: Array.isArray(config.defaultOpportunityStages) ? config.defaultOpportunityStages : DEFAULT_OPP_STAGES,
    leadScoringEnabled: config.leadScoringEnabled ?? true,
    leadScoreThreshold: config.leadScoreThreshold ?? 70,
    autoAssignLeads: config.autoAssignLeads ?? false,
    duplicateDetectionEnabled: config.duplicateDetectionEnabled ?? true,
    activityReminderDays: config.activityReminderDays ?? 7 });

  React.useEffect(() => { if (config) setForm(config); }, [config]);

  const save = useMutation({
    mutationFn: () => api.put("/api/config/settings/crm", { value: form }).then(r => r.data),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["config-settings", "crm"] }); toast.success("CRM settings saved"); },
    onError: () => toast.error("Failed to save CRM settings") });

  if (isLoading) return <div className="op-spinner op-spinner--md" style={{ margin: "4rem auto" }} />;

  return (
    <div>
      <div className="op-section-card">
        <div className="op-section-card__header">
          <h3 className="op-section-card__title">Pipeline Stages</h3>
          <p className="op-section-card__desc">Configure lead and opportunity pipeline stages</p>
        </div>
        <div className="op-section-card__body">
          <div className="op-form-field" style={{ marginBottom: "1.25rem" }}>
            <label className="op-form-field__label">Lead stages</label>
            <StageList stages={form.defaultLeadStages} onChange={s => setForm(f => ({ ...f, defaultLeadStages: s }))} />
          </div>
          <div className="op-form-field">
            <label className="op-form-field__label">Opportunity stages</label>
            <StageList stages={form.defaultOpportunityStages} onChange={s => setForm(f => ({ ...f, defaultOpportunityStages: s }))} />
          </div>
        </div>
      </div>

      <div className="op-section-card">
        <div className="op-section-card__header">
          <h3 className="op-section-card__title">Lead Scoring</h3>
          <p className="op-section-card__desc">Automatic lead scoring configuration</p>
        </div>
        <div className="op-section-card__body">
          <Toggle checked={form.leadScoringEnabled} onChange={v => setForm(f => ({ ...f, leadScoringEnabled: v }))} label="Enable lead scoring" />
          {form.leadScoringEnabled && (
            <div className="op-form-field" style={{ marginTop: "0.5rem" }}>
              <label className="op-form-field__label">Qualified lead score threshold (0–100)</label>
              <input className="op-input op-input--sm" style={{ maxWidth: "10rem" }} type="number" min={0} max={100} value={form.leadScoreThreshold}
                onChange={e => setForm(f => ({ ...f, leadScoreThreshold: parseInt(e.target.value) || 0 }))} />
            </div>
          )}
        </div>
      </div>

      <div className="op-section-card">
        <div className="op-section-card__header">
          <h3 className="op-section-card__title">Automation</h3>
          <p className="op-section-card__desc">Lead assignment and duplicate detection</p>
        </div>
        <div className="op-section-card__body">
          <Toggle checked={form.autoAssignLeads} onChange={v => setForm(f => ({ ...f, autoAssignLeads: v }))} label="Auto-assign new leads to available reps (round-robin)" />
          <Toggle checked={form.duplicateDetectionEnabled} onChange={v => setForm(f => ({ ...f, duplicateDetectionEnabled: v }))} label="Enable duplicate contact/lead detection" />
          <div className="op-form-field" style={{ marginTop: "0.5rem" }}>
            <label className="op-form-field__label">Activity reminder after (days of inactivity)</label>
            <input className="op-input op-input--sm" style={{ maxWidth: "10rem" }} type="number" min={1} value={form.activityReminderDays}
              onChange={e => setForm(f => ({ ...f, activityReminderDays: parseInt(e.target.value) || 7 }))} />
          </div>
        </div>
      </div>

      <div style={{ display: "flex", justifyContent: "flex-end" }}>
        <button className="op-btn op-btn--primary" onClick={() => save.mutate()} disabled={save.isPending}>
          {save.isPending ? t("actions.saving", "Saving…") : t("actions.save", "Save changes")}
        </button>
      </div>
    </div>
  );
}