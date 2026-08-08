import React, { useState } from "react";
import { useParams } from "react-router-dom";
import { format } from "date-fns";
import { useTranslation } from "react-i18next";
import {
  useOpportunity,
  useUpdateOpportunity,
  useOpportunityRiskScore,
  useOpportunityNextAction,
  useOpportunityStageHistory,
} from "../../hooks";
import { DealRiskBadge } from "../../components/DealRiskBadge";
import { NextActionCard } from "../../components/NextActionCard";
import { StageProgressBar } from "../../components/StageProgressBar";
import type { StageEntry } from "../../components/StageProgressBar";
import type { RiskFactor } from "../../components/DealRiskBadge";
import { AlertTriangle } from "lucide-react";

const PIPELINE_STAGES = ["prospect", "qualification", "proposal", "negotiation", "closed_won"];

const STAGE_LABELS: Record<string, string> = {
  prospect:      "Prospect",
  qualification: "Qualification",
  proposal:      "Proposal",
  negotiation:   "Negotiation",
  closed_won:    "Closed Won",
  closed_lost:   "Closed Lost",
};

const STAGE_COLORS: Record<string, string> = {
  prospect:      "var(--op-muted)",
  qualification: "var(--op-accent)",
  proposal:      "var(--op-warning)",
  negotiation:   "var(--op-chart-3)",
  closed_won:    "var(--op-success)",
  closed_lost:   "var(--op-danger)",
};

export default function OpportunityOverview() {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const idSafe = id ?? "";

  const { data: opp, isLoading } = useOpportunity(idSafe);
  const updateOpportunity = useUpdateOpportunity();
  const { data: riskData, isLoading: riskLoading } = useOpportunityRiskScore(idSafe);
  const { data: nextActionData, isLoading: nextActionLoading } = useOpportunityNextAction(idSafe);
  const { data: stageHistoryRaw, isLoading: stageHistoryLoading } = useOpportunityStageHistory(idSafe);

  const [editing, setEditing] = useState(false);
  const [editForm, setEditForm] = useState<Record<string, string>>({});

  if (isLoading) {
    return (
      <div className="op-flex-center" style={{ height: "var(--op-space-32)" }}>
        <div className="op-spinner op-spinner--lg" />
      </div>
    );
  }

  if (!opp) return <div className="op-alert op-alert--danger">Opportunity not found</div>;

  const oppRec = opp as Record<string, unknown>;
  const stage = String(oppRec.stage ?? "prospect");
  const stageLabel = STAGE_LABELS[stage] ?? stage;
  const stageColor = STAGE_COLORS[stage] ?? "var(--op-muted)";
  const amount = oppRec.estimatedValue != null ? Number(oppRec.estimatedValue) : null;
  const probability = oppRec.closeProbability != null
    ? Number(oppRec.closeProbability)
    : (oppRec.probability != null ? Number(oppRec.probability) : null);
  const closeDate = oppRec.closeDate ? new Date(String(oppRec.closeDate)) : null;
  const isOverdue = closeDate && closeDate < new Date() && !["closed_won", "closed_lost"].includes(stage);

  const riskAny = riskData as Record<string, unknown> | undefined;
  const nextAny = nextActionData as Record<string, unknown> | undefined;
  const riskScore = riskAny?.score as number | undefined;
  const riskFactors: RiskFactor[] = Array.isArray(riskAny?.factors) ? (riskAny?.factors as RiskFactor[]) : [];
  const nextAction = nextAny?.action as string | undefined;
  const nextReason = nextAny?.reason as string | undefined;
  const nextDueDate = nextAny?.dueDate as string | undefined;

  const stageHistory: StageEntry[] = Array.isArray(stageHistoryRaw)
    ? stageHistoryRaw.map((s: Record<string, unknown>) => ({
        stage: String(s.stage ?? ""),
        label: STAGE_LABELS[String(s.stage ?? "")] ?? String(s.stage ?? ""),
        enteredAt: (s.enteredAt ?? s.changedAt) as string | null,
      }))
    : [];

  function startEdit() {
    setEditForm({
      name: String(oppRec.name ?? ""),
      companyName: String(oppRec.companyName ?? oppRec.accountName ?? ""),
      estimatedValue: String(oppRec.estimatedValue ?? ""),
      closeProbability: String(oppRec.closeProbability ?? oppRec.probability ?? ""),
      closeDate: oppRec.closeDate ? String(oppRec.closeDate).slice(0, 10) : "",
      description: String(oppRec.description ?? ""),
    });
    setEditing(true);
  }

  async function handleSave() {
    await updateOpportunity.mutateAsync({ id: idSafe, ...editForm });
    setEditing(false);
  }

  return (
    <div className="op-grid--2 op-gap-5">
      {/* Left: main info */}
      <div className="op-flex-col op-gap-4">
        {/* Opportunity info card */}
        <div className="op-section-card">
          <div className="op-section-card__header">
            <span className="op-section-card__title">Opportunity Information</span>
            {!editing && <button className="op-btn op-btn--ghost op-btn--sm" onClick={startEdit}>Edit</button>}
          </div>
          <div className="op-section-card__body">
            {editing ? (
              <div className="op-form-grid--2">
                {[
                  { key: "name",            label: "Opportunity Name" },
                  { key: "companyName",      label: "Account / Company" },
                  { key: "estimatedValue",   label: "Deal Value", type: "number" },
                  { key: "closeProbability", label: "Probability (%)", type: "number" },
                  { key: "closeDate",        label: "Close Date", type: "date" },
                ].map(f => (
                  <div key={f.key} className="op-form-group">
                    <label className="op-form-label">{f.label}</label>
                    <input className="op-input" type={f.type ?? "text"}
                      value={editForm[f.key] ?? ""}
                      onChange={e => setEditForm(p => ({ ...p, [f.key]: e.target.value }))} />
                  </div>
                ))}
                <div className="op-form-group" style={{ gridColumn: "1 / -1" }}>
                  <label className="op-form-label">Description</label>
                  <textarea className="op-input" rows={3}
                    value={editForm.description ?? ""}
                    onChange={e => setEditForm(p => ({ ...p, description: e.target.value }))} />
                </div>
                <div style={{ gridColumn: "1 / -1", display: "flex", gap: "var(--op-space-3)", justifyContent: "flex-end" }}>
                  <button className="op-btn op-btn--ghost" onClick={() => setEditing(false)}>Cancel</button>
                  <button className="op-btn op-btn--primary" onClick={handleSave} disabled={updateOpportunity.isPending}>
                    {updateOpportunity.isPending ? "Saving…" : "Save Changes"}
                  </button>
                </div>
              </div>
            ) : (
              <div className="op-detail-grid">
                {(
                  [
                    ["Opportunity Name", oppRec.name],
                    ["Account",          oppRec.companyName ?? oppRec.accountName],
                    ["Stage",            stageLabel],
                    ["Deal Value",       amount != null ? `$${amount.toLocaleString()}` : null],
                    ["Probability",      probability != null ? `${probability}%` : null],
                    ["Close Date",       closeDate ? format(closeDate, "PPP") : null],
                    ["Owner",            oppRec.ownerName ?? oppRec.ownerId],
                    ["Source",           oppRec.source ? String(oppRec.source).replace(/_/g, " ") : null],
                    ["Forecast Category", oppRec.forecastCategory ? String(oppRec.forecastCategory).replace(/_/g, " ") : null],
                    ["Created",          oppRec.createdAt ? format(new Date(String(oppRec.createdAt)), "PPP") : null],
                  ] as Array<[string, unknown]>
                ).map(([label, value]) => (
                  <div key={String(label)} className="op-detail-field">
                    <span className="op-detail-grid__label">{label}</span>
                    <span className={`op-detail-grid__value ${!value ? "op-detail-value--empty" : ""}`}>
                      {value ? String(value) : "—"}
                    </span>
                  </div>
                ))}
                {Boolean(oppRec.description) && (
                  <div className="op-detail-field" style={{ gridColumn: "1 / -1" }}>
                    <span className="op-detail-grid__label">Description</span>
                    <span className="op-detail-grid__value" style={{ whiteSpace: "pre-wrap" }}>{String(oppRec.description)}</span>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Stage progress */}
        <div className="op-section-card">
          <div className="op-section-card__header"><span className="op-section-card__title">Stage History</span></div>
          <div className="op-section-card__body">
            {stageHistoryLoading ? (
              <div className="op-skeleton-bar op-skeleton-bar--h8" />
            ) : (
              <StageProgressBar
                stages={stageHistory}
                currentStage={stage}
                allStages={PIPELINE_STAGES}
              />
            )}
          </div>
        </div>
      </div>

      {/* Right: sidebar */}
      <div className="op-flex-col op-gap-4">
        {/* Risk score panel */}
        <div className="op-section-card">
          <div className="op-section-card__header"><span className="op-section-card__title">Deal Risk</span></div>
          <div className="op-section-card__body">
            {riskLoading ? (
              <div className="op-skeleton-bar op-skeleton-bar--h8" />
            ) : (
              <div className="op-flex-col op-gap-3">
                <DealRiskBadge score={riskScore} factors={riskFactors} />
                {riskFactors.length > 0 && (
                  <div className="op-flex-col op-gap-1_5">
                    {riskFactors.map((f, i) => (
                      <div key={i} className="op-flex-between" style={{ fontSize: "var(--op-text-sm)" }}>
                        <span className="op-text-primary">{f.name}</span>
                        <span className="op-text-2xs op-font-semibold op-text-tertiary op-capitalize">{f.impact}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Next action panel */}
        <div className="op-section-card">
          <div className="op-section-card__header"><span className="op-section-card__title">Next Action</span></div>
          <div className="op-section-card__body">
            <NextActionCard
              action={nextAction}
              reason={nextReason}
              dueDate={nextDueDate}
              isLoading={nextActionLoading}
            />
          </div>
        </div>

        {/* Key info */}
        <div className="op-section-card">
          <div className="op-section-card__header"><span className="op-section-card__title">Key Info</span></div>
          <div className="op-section-card__body op-flex-col op-gap-3">
            {[
              {
                label: "Stage",
                value: (
                  <span className="op-flex-gap-1 op-items-center op-px-2 op-py-0_5 op-rounded-full"
                    style={{ background: stageColor + "18", color: stageColor, fontSize: "0.75rem", fontWeight: 600 }}>
                    <span style={{ width: 6, height: 6, borderRadius: "50%", background: stageColor }} />
                    {stageLabel}
                  </span>
                ),
              },
              { label: "Deal Value",  value: amount != null ? `$${amount.toLocaleString()}` : "—" },
              { label: "Probability", value: probability != null ? `${probability}%` : "—" },
              {
                label: "Close Date",
                value: closeDate
                  ? <span style={{ color: isOverdue ? "var(--op-danger)" : undefined, display: "inline-flex", alignItems: "center", gap: 4 }}>{format(closeDate, "MMM d, yyyy")}{isOverdue ? <AlertTriangle size={12} /> : null}</span>
                  : "—",
              },
              { label: "Owner", value: String(oppRec.ownerName ?? oppRec.ownerId ?? "—") },
            ].map(({ label, value }) => (
              <div key={label}>
                <div className="op-detail-grid__label">{label}</div>
                <div className="op-detail-grid__value op-mt-0_5">{value}</div>
              </div>
            ))}
          </div>
        </div>

        {/* Stage actions */}
        {!["closed_won", "closed_lost"].includes(stage) && (
          <div className="op-section-card">
            <div className="op-section-card__header"><span className="op-section-card__title">Move Stage</span></div>
            <div className="op-section-card__body op-flex-col op-gap-2">
              {PIPELINE_STAGES.filter(s => s !== stage).map(s => (
                <button key={s} className="op-btn op-btn--ghost op-w-full" style={{ justifyContent: "flex-start", fontSize: "var(--op-text-sm)" }}
                  onClick={() => updateOpportunity.mutate({ id: idSafe, stage: s })}
                  disabled={updateOpportunity.isPending}>
                  → {STAGE_LABELS[s]}
                </button>
              ))}
              <button className="op-btn op-w-full" style={{
                justifyContent: "flex-start", fontSize: "var(--op-text-sm)",
                background: "var(--op-danger-lt)", color: "var(--op-danger)", border: "1px solid var(--op-danger-lt)"
              }}
              onClick={() => updateOpportunity.mutate({ id: idSafe, stage: "closed_lost" })}
              disabled={updateOpportunity.isPending}>
                {t("leads.markLost", "Mark Lost")}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}