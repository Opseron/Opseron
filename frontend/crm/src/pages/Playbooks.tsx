import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useCrmPlaybooks, useCreateCrmPlaybook, useUpdateCrmPlaybook, useDeleteCrmPlaybook } from "../hooks";

// ── Types ──────────────────────────────────────────────────────────────────────

interface PlaybookStep {
  sequence: number;
  activityType: string;
  subject: string;
  description?: string;
  dueDaysFromTrigger: number;
  assignToRole?: string;
}

interface Playbook {
  id: string;
  tenantId: string;
  name: string;
  description?: string;
  linkedStage: string;
  isActive: boolean;
  steps: PlaybookStep[];
  createdAt: string;
  updatedAt: string;
}

// ── Constants ──────────────────────────────────────────────────────────────────

const STAGE_VALUES = [
  "prospect",
  "qualification",
  "proposal",
  "negotiation",
  "closed_won",
  "closed_lost",
] as const;

const ACTIVITY_TYPE_VALUES = ["call", "email", "meeting", "task", "note"] as const;

const EMPTY_STEP: PlaybookStep = {
  sequence: 1,
  activityType: "call",
  subject: "",
  description: "",
  dueDaysFromTrigger: 1,
  assignToRole: "",
};

// ── Playbook Form Dialog ───────────────────────────────────────────────────────

interface PlaybookFormProps {
  initial?: Playbook | null;
  onClose: () => void;
  onSave: (data: Omit<Playbook, "id" | "tenantId" | "createdAt" | "updatedAt">) => void;
  isPending: boolean;
}

function PlaybookForm({ initial, onClose, onSave, isPending }: PlaybookFormProps) {
  const { t } = useTranslation();
  const [name, setName] = useState(initial?.name ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [linkedStage, setLinkedStage] = useState(initial?.linkedStage ?? "prospect");
  const [isActive, setIsActive] = useState(initial?.isActive ?? true);
  const [steps, setSteps] = useState<PlaybookStep[]>(
    initial?.steps?.length ? initial.steps : [],
  );

  const STAGES = [
    { value: "prospect",      label: t("crm.stageProspect", "Prospect") },
    { value: "qualification", label: t("crm.stageQualification", "Qualification") },
    { value: "proposal",      label: t("crm.stageProposal", "Proposal") },
    { value: "negotiation",   label: t("crm.stageNegotiation", "Negotiation") },
    { value: "closed_won",    label: t("crm.stageClosedWon", "Closed Won") },
    { value: "closed_lost",   label: t("crm.stageClosedLost", "Closed Lost") },
  ];

  const ACTIVITY_TYPES = [
    { value: "call",    label: t("crm.activityCall", "Call") },
    { value: "email",   label: t("crm.activityEmail", "Email") },
    { value: "meeting", label: t("crm.activityMeeting", "Meeting") },
    { value: "task",    label: t("crm.activityTask", "Task") },
    { value: "note",    label: t("crm.activityNote", "Note") },
  ];

  function addStep() {
    const nextSeq = steps.length > 0 ? Math.max(...steps.map(s => s.sequence)) + 1 : 1;
    setSteps(s => [...s, { ...EMPTY_STEP, sequence: nextSeq }]);
  }

  function removeStep(idx: number) {
    setSteps(s => s.filter((_, i) => i !== idx).map((step, i) => ({ ...step, sequence: i + 1 })));
  }

  function updateStep(idx: number, patch: Partial<PlaybookStep>) {
    setSteps(s => s.map((step, i) => i === idx ? { ...step, ...patch } : step));
  }

  function moveStep(idx: number, direction: "up" | "down") {
    const newSteps = [...steps];
    const targetIdx = direction === "up" ? idx - 1 : idx + 1;
    if (targetIdx < 0 || targetIdx >= newSteps.length) return;
    [newSteps[idx], newSteps[targetIdx]] = [newSteps[targetIdx]!, newSteps[idx]!];
    setSteps(newSteps.map((step, i) => ({ ...step, sequence: i + 1 })));
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    onSave({
      name: name.trim(),
      description: description.trim() || undefined,
      linkedStage,
      isActive,
      steps: steps.map((s, i) => ({ ...s, sequence: i + 1 })),
    });
  }

  return (
    <div className="op-overlay" onClick={onClose}>
      <div
        className="op-section-card"
        style={{ maxWidth: 680, width: "100%", maxHeight: "90vh", overflowY: "auto" }}
        onClick={e => e.stopPropagation()}
      >
        <div className="op-section-card__header">
          <h2>
            {initial ? t("crm.editPlaybook", "Edit Playbook") : t("crm.newPlaybook", "+ New Playbook")}
          </h2>
          <button className="op-btn op-btn--ghost op-btn--sm" onClick={onClose}>{t("actions.close", "Close")}</button>
        </div>

        <form onSubmit={handleSubmit}>
          {/* Basic fields */}
          <div className="op-grid--2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1rem", marginBottom: "1rem" }}>
            <div className="op-form-field" style={{ gridColumn: "1 / -1" }}>
              <label className="op-form-field__label">{t("crm.playbookName", "Playbook Name")} *</label>
              <input
                className="op-input"
                value={name}
                onChange={e => setName(e.target.value)}
                placeholder={t("crm.playbookNamePlaceholder", "e.g. Enterprise Qualification Playbook")}
                required
              />
            </div>
            <div className="op-form-field">
              <label className="op-form-field__label">{t("crm.linkedStage", "Linked Stage")} *</label>
              <select className="op-select" value={linkedStage} onChange={e => setLinkedStage(e.target.value)}>
                {STAGES.map(s => (
                  <option key={s.value} value={s.value}>{s.label}</option>
                ))}
              </select>
            </div>
            <div className="op-form-field" style={{ display: "flex", alignItems: "center", gap: "0.75rem", paddingTop: "1.5rem" }}>
              <input
                type="checkbox"
                id="isActive"
                checked={isActive}
                onChange={e => setIsActive(e.target.checked)}
                style={{ width: "1rem", height: "1rem", cursor: "pointer" }}
              />
              <label htmlFor="isActive" className="op-form-field__label" style={{ margin: 0, cursor: "pointer" }}>
                {t("crm.activeLabel", "Active (triggers automatically)")}
              </label>
            </div>
            <div className="op-form-field" style={{ gridColumn: "1 / -1" }}>
              <label className="op-form-field__label">{t("common.description", "Description")}</label>
              <textarea
                className="op-input"
                rows={2}
                value={description}
                onChange={e => setDescription(e.target.value)}
                placeholder={t("form.enterValue", "Optional description of this playbook's purpose")}
              />
            </div>
          </div>

          {/* Steps builder */}
          <div style={{ marginBottom: "1.5rem" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.75rem" }}>
              <label className="op-form-field__label" style={{ margin: 0, fontWeight: 600 }}>
                {t("crm.stepsCount", "Steps ({{count}})", { count: steps.length })}
              </label>
              <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={addStep}>
                {t("crm.addStep", "+ Add Step")}
              </button>
            </div>

            {steps.length === 0 && (
              <div style={{
                padding: "1.5rem",
                textAlign: "center",
                border: "1px dashed var(--op-border), var(--op-gray-200))",
                borderRadius: "6px",
                color: "var(--op-muted)",
                fontSize: "0.875rem",
              }}>
                {t("crm.noStepsYet", "No steps yet. Add steps to define the activity sequence.")}
              </div>
            )}

            {steps.map((step, idx) => (
              <div
                key={idx}
                style={{
                  border: "1px solid var(--op-border), var(--op-gray-200))",
                  borderRadius: "6px",
                  padding: "0.875rem",
                  marginBottom: "0.625rem",
                  background: "var(--op-gray-50)",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", marginBottom: "0.75rem" }}>
                  <span style={{ fontSize: "0.75rem", fontWeight: 600, color: "var(--op-muted)" }}>
                    {ACTIVITY_TYPES.find((a) => a.value === step.activityType)?.label ?? step.activityType}
                  </span>
                  <span style={{ fontWeight: 600, fontSize: "0.875rem", color: "var(--op-muted)" }}>
                    {t("crm.stepLabel", "Step {{number}}", { number: idx + 1 })}
                  </span>
                  <div style={{ marginLeft: "auto", display: "flex", gap: "0.25rem" }}>
                    <button
                      type="button"
                      className="op-btn op-btn--ghost op-btn--sm"
                      style={{ padding: "0.125rem 0.375rem", fontSize: "0.75rem" }}
                      onClick={() => moveStep(idx, "up")}
                      disabled={idx === 0}
                      title={t("actions.previous", "Move up")}
                    >↑</button>
                    <button
                      type="button"
                      className="op-btn op-btn--ghost op-btn--sm"
                      style={{ padding: "0.125rem 0.375rem", fontSize: "0.75rem" }}
                      onClick={() => moveStep(idx, "down")}
                      disabled={idx === steps.length - 1}
                      title={t("actions.next", "Move down")}
                    >↓</button>
                    <button
                      type="button"
                      className="op-btn op-btn--ghost op-btn--sm"
                      style={{ padding: "0.125rem 0.375rem", fontSize: "0.75rem", color: "var(--op-danger))" }}
                      onClick={() => removeStep(idx)}
                      title={t("actions.remove", "Remove step")}
                    >{t("actions.remove", "Remove")}</button>
                  </div>
                </div>

                <div className="op-grid--2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.625rem" }}>
                  <div className="op-form-field" style={{ margin: 0 }}>
                    <label className="op-form-field__label" style={{ fontSize: "0.75rem" }}>{t("crm.activityType", "Activity Type")}</label>
                    <select
                      className="op-select"
                      value={step.activityType}
                      onChange={e => updateStep(idx, { activityType: e.target.value })}
                    >
                      {ACTIVITY_TYPES.map(at => (
                        <option key={at.value} value={at.value}>{at.label}</option>
                      ))}
                    </select>
                  </div>
                  <div className="op-form-field" style={{ margin: 0 }}>
                    <label className="op-form-field__label" style={{ fontSize: "0.75rem" }}>{t("crm.dueDaysFromTrigger", "Due Days from Trigger")}</label>
                    <input
                      className="op-input"
                      type="number"
                      min={0}
                      value={step.dueDaysFromTrigger}
                      onChange={e => updateStep(idx, { dueDaysFromTrigger: parseInt(e.target.value) || 0 })}
                    />
                  </div>
                  <div className="op-form-field" style={{ margin: 0, gridColumn: "1 / -1" }}>
                    <label className="op-form-field__label" style={{ fontSize: "0.75rem" }}>{t("crm.stepSubject", "Subject")} *</label>
                    <input
                      className="op-input"
                      value={step.subject}
                      onChange={e => updateStep(idx, { subject: e.target.value })}
                      placeholder={t("crm.stepSubjectPlaceholder", "e.g. Initial discovery call")}
                      required
                    />
                  </div>
                  <div className="op-form-field" style={{ margin: 0, gridColumn: "1 / -1" }}>
                    <label className="op-form-field__label" style={{ fontSize: "0.75rem" }}>{t("crm.stepDescription", "Description")}</label>
                    <input
                      className="op-input"
                      value={step.description ?? ""}
                      onChange={e => updateStep(idx, { description: e.target.value || undefined })}
                      placeholder={t("crm.stepDescriptionPlaceholder", "Optional instructions for this step")}
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="op-form-actions">
            <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={isPending}>
              {isPending ? t("actions.saving", "Saving…") : t("crm.savePlaybook", "Save Playbook")}
            </button>
            <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={onClose}>{t("actions.cancel", "Cancel")}</button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ── Main Page ──────────────────────────────────────────────────────────────────

export default function Playbooks() {
  const { t } = useTranslation();
  const [showForm, setShowForm] = useState(false);
  const [editTarget, setEditTarget] = useState<Playbook | null>(null);

  const { data: rawPlaybooks = [], isLoading } = useCrmPlaybooks();
  const playbooks = rawPlaybooks as Playbook[];

  const createMutation = useCreateCrmPlaybook();
  const updateMutation = useUpdateCrmPlaybook();
  const deleteMutation = useDeleteCrmPlaybook();
  const toggleActiveMutation = useUpdateCrmPlaybook();

  const STAGES = [
    { value: "prospect",      label: t("crm.stageProspect", "Prospect") },
    { value: "qualification", label: t("crm.stageQualification", "Qualification") },
    { value: "proposal",      label: t("crm.stageProposal", "Proposal") },
    { value: "negotiation",   label: t("crm.stageNegotiation", "Negotiation") },
    { value: "closed_won",    label: t("crm.stageClosedWon", "Closed Won") },
    { value: "closed_lost",   label: t("crm.stageClosedLost", "Closed Lost") },
  ];

  const ACTIVITY_TYPES = [
    { value: "call",    label: t("crm.activityCall", "Call") },
    { value: "email",   label: t("crm.activityEmail", "Email") },
    { value: "meeting", label: t("crm.activityMeeting", "Meeting") },
    { value: "task",    label: t("crm.activityTask", "Task") },
    { value: "note",    label: t("crm.activityNote", "Note") },
  ];

  function handleSave(data: Omit<Playbook, "id" | "tenantId" | "createdAt" | "updatedAt">) {
    if (editTarget) {
      updateMutation.mutate({ id: editTarget.id, ...data });
    } else {
      createMutation.mutate(data);
    }
  }

  const isSaving = createMutation.isPending || updateMutation.isPending;
  const activeCount = playbooks.filter(p => p.isActive).length;

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">{t("crm.playbooks", "Playbooks")}</h1>
          <p className="op-page-subtitle">
            {t("crm.playbookSubtitle", "Define structured activity sequences that auto-assign when an opportunity reaches a stage")}
          </p>
        </div>
        <div className="op-header-actions">
          <button
            className="op-btn op-btn--primary"
            onClick={() => { setEditTarget(null); setShowForm(true); }}
          >
            {t("crm.newPlaybook", "+ New Playbook")}
          </button>
        </div>
      </div>

      {/* Stats */}
      <div className="op-stats-grid">
        <div className="op-stat-card">
          <div className="stat-icon" style={{ background: "var(--op-accent-lt)" }}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--op-accent)" strokeWidth="2">
              <path d="M9 11l3 3L22 4"/>
              <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>
            </svg>
          </div>
          <div>
            <div className="op-stat-card__label">{t("crm.totalPlaybooks", "Total Playbooks")}</div>
            <div className="op-stat-card__value">{playbooks.length}</div>
          </div>
        </div>
        <div className="op-stat-card">
          <div className="stat-icon" style={{ background: "var(--op-success-bg)" }}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--op-success)" strokeWidth="2">
              <circle cx="12" cy="12" r="10"/>
              <polyline points="12 6 12 12 16 14"/>
            </svg>
          </div>
          <div>
            <div className="op-stat-card__label">{t("crm.activePlaybooks", "Active")}</div>
            <div className="op-stat-card__value">{activeCount}</div>
          </div>
        </div>
        <div className="op-stat-card">
          <div className="stat-icon" style={{ background: "var(--op-warning-bg)" }}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--op-badge-amber)" strokeWidth="2">
              <line x1="8" y1="6" x2="21" y2="6"/>
              <line x1="8" y1="12" x2="21" y2="12"/>
              <line x1="8" y1="18" x2="21" y2="18"/>
              <line x1="3" y1="6" x2="3.01" y2="6"/>
              <line x1="3" y1="12" x2="3.01" y2="12"/>
              <line x1="3" y1="18" x2="3.01" y2="18"/>
            </svg>
          </div>
          <div>
            <div className="op-stat-card__label">{t("crm.totalSteps", "Total Steps")}</div>
            <div className="op-stat-card__value">{playbooks.reduce((s, p) => s + p.steps.length, 0)}</div>
          </div>
        </div>
      </div>

      {/* Table */}
      {isLoading ? (
        <div className="op-spinner" style={{ margin: "4rem auto" }} />
      ) : playbooks.length === 0 ? (
        <div className="op-empty-state">
          <p>{t("crm.noPlaybooks", "No playbooks yet. Create your first playbook to start guiding your sales team.")}</p>
        </div>
      ) : (
        <table className="op-table">
          <thead>
            <tr>
              <th>{t("common.name", "Name")}</th>
              <th>{t("crm.linkedStage", "Linked Stage")}</th>
              <th>{t("crm.totalSteps", "Steps")}</th>
              <th>{t("common.status", "Status")}</th>
              <th>{t("common.createdAt", "Created")}</th>
              <th style={{ width: "180px" }}>{t("table.actions", "Actions")}</th>
            </tr>
          </thead>
          <tbody>
            {playbooks.map(playbook => (
              <tr key={playbook.id}>
                <td>
                  <div>
                    <strong>{playbook.name}</strong>
                    {playbook.description && (
                      <div style={{ fontSize: "0.8125rem", color: "var(--op-muted)", marginTop: "0.125rem" }}>
                        {playbook.description}
                      </div>
                    )}
                  </div>
                </td>
                <td>
                  <span className="op-badge" style={{ textTransform: "capitalize" }}>
                    {STAGES.find(s => s.value === playbook.linkedStage)?.label ?? playbook.linkedStage}
                  </span>
                </td>
                <td>
                  {playbook.steps.length === 0 ? (
                    <span className="op-badge">{t("crm.noSteps", "No steps")}</span>
                  ) : (
                    <div style={{ display: "flex", gap: "0.25rem", flexWrap: "wrap" }}>
                      {playbook.steps.slice(0, 4).map((step, i) => (
                        <span key={i} title={step.subject} style={{ fontSize: "0.7rem", fontWeight: 600, color: "var(--op-muted)" }}>
                          {ACTIVITY_TYPES.find((a) => a.value === step.activityType)?.label ?? step.activityType}
                        </span>
                      ))}
                      {playbook.steps.length > 4 && (
                        <span style={{ fontSize: "0.75rem", color: "var(--op-muted)" }}>
                          {t("crm.moreSteps", "+{{count}} more", { count: playbook.steps.length - 4 })}
                        </span>
                      )}
                      <span style={{ fontSize: "0.75rem", color: "var(--op-muted)", marginLeft: "0.25rem" }}>
                        ({playbook.steps.length})
                      </span>
                    </div>
                  )}
                </td>
                <td>
                  <button
                    className={`op-badge ${playbook.isActive ? "op-badge--success" : "op-badge--neutral"}`}
                    style={{ cursor: "pointer", border: "none", background: "none" }}
                    onClick={() => toggleActiveMutation.mutate({ id: playbook.id, isActive: !playbook.isActive })}
                    disabled={toggleActiveMutation.isPending}
                    title={playbook.isActive ? t("crm.clickToDeactivate", "Click to deactivate") : t("crm.clickToActivate", "Click to activate")}
                  >
                    {playbook.isActive ? t("crm.activeStatus", "Active") : t("crm.inactiveStatus", "Inactive")}
                  </button>
                </td>
                <td className="text-muted">{new Date(playbook.createdAt).toLocaleDateString()}</td>
                <td>
                  <div style={{ display: "flex", gap: "0.5rem" }}>
                    <button
                      className="op-btn op-btn--ghost op-btn--sm"
                      onClick={() => { setEditTarget(playbook); setShowForm(true); }}
                    >
                      {t("actions.edit", "Edit")}
                    </button>
                    <button
                      className="op-btn op-btn--ghost op-btn--sm"
                      style={{ color: "var(--op-danger), #c00)" }}
                      onClick={() => {
                        if (confirm(`${t("common.confirmDelete", "Delete")} "${playbook.name}"?`)) {
                          deleteMutation.mutate(playbook.id);
                        }
                      }}
                      disabled={deleteMutation.isPending}
                    >
                      {t("actions.delete", "Delete")}
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {showForm && (
        <PlaybookForm
          initial={editTarget}
          onClose={() => { setShowForm(false); setEditTarget(null); }}
          onSave={handleSave}
          isPending={isSaving}
        />
      )}
    </div>
  );
}

// Suppress unused variable warnings for constant arrays used only in JSX
void (STAGE_VALUES satisfies readonly string[]);
void (ACTIVITY_TYPE_VALUES satisfies readonly string[]);

