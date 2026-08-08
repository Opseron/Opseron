import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { customFetch } from "@workspace/api-client-react";

interface ScoringRule {
  id: string;
  name: string;
  signalType: "demographic" | "engagement" | "behavioral";
  condition: Record<string, unknown>;
  points: number;
  isActive: boolean;
}

interface LeadScore {
  leadId: string;
  score: number;
  qualificationThreshold: number;
  isQualified: boolean;
  computedAt: string;
  breakdown?: { ruleId: string; ruleName: string; matched: boolean; points: number }[];
}

const SIGNAL_BADGE: Record<string, string> = {
  demographic: "op-badge--info",
  engagement: "op-badge--success",
  behavioral: "op-badge--warning",
};

function ScoreGauge({ score, threshold }: { score: number; threshold: number }) {
  const pct = Math.min((score / Math.max(threshold, 100)) * 100, 100);
  const color = score >= threshold ? "var(--op-success)" : score >= threshold * 0.6 ? "var(--op-warning)" : "var(--op-accent)";

  return (
    <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
      <div
        style={{
          width: 56,
          height: 56,
          borderRadius: "50%",
          background: `conic-gradient(${color} ${pct * 3.6}deg, var(--op-gray-100) 0deg)`,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          position: "relative",
        }}
      >
        <div
          style={{
            width: 44,
            height: 44,
            borderRadius: "50%",
            background: "var(--op-surface)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontWeight: 700,
            fontSize: 14,
            color,
          }}
        >
          {score}
        </div>
      </div>
      <div>
        <div style={{ fontSize: 12, color: "var(--op-muted)" }}>
          Threshold: {threshold}
        </div>
        {score >= threshold && (
          <span className="op-badge op-badge--success" style={{ fontSize: 10 }}>Qualified</span>
        )}
      </div>
    </div>
  );
}

function ScoreSimulator({ rules }: { rules: ScoringRule[] }) {
  const [leadId, setLeadId] = useState("");
  const [result, setResult] = useState<LeadScore | null>(null);
  const [loading, setLoading] = useState(false);

  async function simulate() {
    if (!leadId.trim()) return;
    setLoading(true);
    try {
      const data = await customFetch<LeadScore>(
        `/api/leads/lead-scores/compute/${leadId}`,
        { method: "POST" }
      );
      setResult(data as LeadScore);
    } catch {
      setResult(null);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="op-section-card" style={{ padding: "20px 24px", marginBottom: 20 }}>
      <h2 style={{ margin: "0 0 12px", fontSize: 15, fontWeight: 600 }}>Score Simulator</h2>
      <p style={{ margin: "0 0 12px", fontSize: 13, color: "var(--op-muted)" }}>
        Enter a Lead ID to compute their score against the current {rules.filter((r) => r.isActive).length} active rules.
      </p>
      <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
        <input
          className="op-input"
          placeholder="Lead UUID…"
          value={leadId}
          onChange={(e) => setLeadId(e.target.value)}
          style={{ maxWidth: 320 }}
        />
        <button
          className="op-btn op-btn--primary op-btn--sm"
          onClick={simulate}
          disabled={!leadId.trim() || loading}
        >
          {loading ? "Computing…" : "Compute Score"}
        </button>
      </div>

      {result && (
        <div style={{ marginTop: 16 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 16, marginBottom: 12 }}>
            <ScoreGauge score={result.score} threshold={result.qualificationThreshold} />
            <div>
              <div style={{ fontWeight: 600, fontSize: 16 }}>Score: {result.score}</div>
              <div style={{ fontSize: 13, color: "var(--op-muted)" }}>
                Computed: {new Date(result.computedAt).toLocaleString()}
              </div>
            </div>
          </div>

          {result.breakdown && result.breakdown.length > 0 && (
            <table className="op-data-table" style={{ width: "100%", fontSize: 13 }}>
              <thead>
                <tr>
                  <th>Rule</th>
                  <th style={{ width: 80 }}>Matched</th>
                  <th style={{ width: 80, textAlign: "right" }}>Points</th>
                </tr>
              </thead>
              <tbody>
                {result.breakdown.map((b) => (
                  <tr key={b.ruleId} style={{ opacity: b.matched ? 1 : 0.5 }}>
                    <td>{b.ruleName}</td>
                    <td>
                      {b.matched ? (
                        <span className="op-badge op-badge--success" style={{ fontSize: 10 }}>Yes</span>
                      ) : (
                        <span className="op-badge op-badge--neutral" style={{ fontSize: 10 }}>No</span>
                      )}
                    </td>
                    <td style={{ textAlign: "right", fontWeight: b.matched ? 600 : 400, color: b.matched ? "var(--op-badge-green)" : undefined }}>
                      {b.matched ? `+${b.points}` : "0"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </div>
  );
}

function RuleForm({
  initial,
  onSave,
  onCancel,
  isPending,
}: {
  initial?: Partial<ScoringRule>;
  onSave: (data: Omit<ScoringRule, "id">) => void;
  onCancel: () => void;
  isPending: boolean;
}) {
  const [form, setForm] = useState({
    name: initial?.name ?? "",
    signalType: (initial?.signalType ?? "demographic") as ScoringRule["signalType"],
    conditionField: (initial?.condition as Record<string, string> | undefined)?.field ?? "",
    conditionOperator: (initial?.condition as Record<string, string> | undefined)?.operator ?? "eq",
    conditionValue: String((initial?.condition as Record<string, unknown> | undefined)?.value ?? ""),
    points: initial?.points ?? 5,
    isActive: initial?.isActive ?? true,
  });

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    onSave({
      name: form.name,
      signalType: form.signalType,
      condition: {
        field: form.conditionField,
        operator: form.conditionOperator,
        value: form.conditionValue,
      },
      points: form.points,
      isActive: form.isActive,
    });
  }

  return (
    <form className="op-section-card" onSubmit={handleSubmit}>
      <div style={{display:"flex",gap:"var(--op-space-3)",flexWrap:"wrap"}}>
        <div className="op-form-group" style={{ flex: 2 }}>
          <label className="op-form-label">Rule Name</label>
          <input
            className="op-input"
            value={form.name}
            onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
            placeholder="e.g. Enterprise Company Size"
            required
          />
        </div>
        <div className="op-form-group">
          <label className="op-form-label">Signal Type</label>
          <select
            className="op-input"
            value={form.signalType}
            onChange={(e) => setForm((f) => ({ ...f, signalType: e.target.value as ScoringRule["signalType"] }))}
          >
            <option value="demographic">Demographic</option>
            <option value="engagement">Engagement</option>
            <option value="behavioral">Behavioral</option>
          </select>
        </div>
      </div>
      <div style={{display:"flex",gap:"var(--op-space-3)",flexWrap:"wrap"}}>
        <div className="op-form-group">
          <label className="op-form-label">Field</label>
          <input
            className="op-input"
            value={form.conditionField}
            onChange={(e) => setForm((f) => ({ ...f, conditionField: e.target.value }))}
            placeholder="e.g. industry, companySize, source"
            required
          />
        </div>
        <div className="op-form-group">
          <label className="op-form-label">Operator</label>
          <select
            className="op-input"
            value={form.conditionOperator}
            onChange={(e) => setForm((f) => ({ ...f, conditionOperator: e.target.value }))}
          >
            <option value="eq">equals</option>
            <option value="neq">not equals</option>
            <option value="gt">greater than</option>
            <option value="lt">less than</option>
            <option value="contains">contains</option>
            <option value="in">in list</option>
          </select>
        </div>
        <div className="op-form-group">
          <label className="op-form-label">Value</label>
          <input
            className="op-input"
            value={form.conditionValue}
            onChange={(e) => setForm((f) => ({ ...f, conditionValue: e.target.value }))}
            placeholder="e.g. enterprise"
            required
          />
        </div>
        <div className="op-form-group">
          <label className="op-form-label">Points</label>
          <input
            className="op-input"
            type="number"
            value={form.points}
            onChange={(e) => setForm((f) => ({ ...f, points: parseInt(e.target.value) }))}
            required
          />
        </div>
        <div className="op-form-group" style={{ display: "flex", alignItems: "center", gap: 8, paddingTop: 24 }}>
          <input
            type="checkbox"
            id="isActive"
            checked={form.isActive}
            onChange={(e) => setForm((f) => ({ ...f, isActive: e.target.checked }))}
          />
          <label htmlFor="isActive" className="op-form-label" style={{ margin: 0 }}>Active</label>
        </div>
      </div>
      <div className="op-form-actions">
        <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={isPending}>
          {isPending ? "Saving…" : "Save Rule"}
        </button>
        <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}

export default function LeadScoring() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [editingRule, setEditingRule] = useState<ScoringRule | null>(null);

  const { data: rulesData, isLoading } = useQuery({
    queryKey: ["scoring-rules"],
    queryFn: () => customFetch<ScoringRule[]>("/api/leads/scoring-rules"),
  });

  const rules = Array.isArray(rulesData) ? rulesData as ScoringRule[] : [];

  const createRule = useMutation({
    mutationFn: (data: Omit<ScoringRule, "id">) =>
      customFetch("/api/leads/scoring-rules", {
        method: "POST",
        body: JSON.stringify(data),
        headers: { "Content-Type": "application/json" },
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["scoring-rules"] });
      setShowForm(false);
    },
  });

  const activeCount = rules.filter((r) => r.isActive).length;
  const totalPoints = rules.filter((r) => r.isActive).reduce((s, r) => s + r.points, 0);
  const byType = {
    demographic: rules.filter((r) => r.signalType === "demographic").length,
    engagement: rules.filter((r) => r.signalType === "engagement").length,
    behavioral: rules.filter((r) => r.signalType === "behavioral").length,
  };

  return (
    <div className="op-page">
      {/* Header */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "1rem 1.25rem", background: "var(--op-white)", border: "1px solid var(--op-border)", borderRadius: "4px", boxShadow: "0 1px 2px rgba(0,0,0,0.05)", marginBottom: "1rem" }}>
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <h1 style={{ fontSize: "1.125rem", fontWeight: 700, color: "var(--op-text)", margin: 0 }}>{t("leads.scoring", "Lead Scoring")}</h1>
          </div>
          <p style={{ fontSize: "0.8125rem", color: "var(--op-muted)", margin: "0.125rem 0 0" }}>
            Define scoring rules to automatically qualify leads based on demographics and behavior
          </p>
        </div>
        <button
          style={{ height: "2rem", background: "var(--op-accent)", color: "var(--op-white)", border: "none", borderRadius: "4px", fontSize: "0.8125rem", padding: "0 1rem", cursor: "pointer", fontWeight: 600, fontFamily: "inherit" }}
          onClick={() => { setShowForm(!showForm); setEditingRule(null); }}
        >
          + New Rule
        </button>
      </div>

      {/* Stats */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: "0.75rem", marginBottom: "1rem" }}>
        <div style={{ padding: "0.75rem", background: "var(--op-bg)", borderRadius: "4px", borderLeft: "3px solid var(--op-accent-dk)" }}>
          <div style={{ fontSize: "0.75rem", color: "var(--op-muted)", marginBottom: "0.25rem" }}>Active Rules</div>
          <div style={{ fontSize: "1.5rem", fontWeight: 700, color: "var(--op-text)" }}>{activeCount}</div>
          <div style={{ fontSize: "0.6875rem", color: "var(--op-muted)" }}>of {rules.length} total</div>
        </div>
        <div style={{ padding: "0.75rem", background: "var(--op-bg)", borderRadius: "4px", borderLeft: "3px solid var(--op-badge-green)" }}>
          <div style={{ fontSize: "0.75rem", color: "var(--op-muted)", marginBottom: "0.25rem" }}>Max Score</div>
          <div style={{ fontSize: "1.5rem", fontWeight: 700, color: "var(--op-text)" }}>{totalPoints}</div>
          <div style={{ fontSize: "0.6875rem", color: "var(--op-muted)" }}>points possible</div>
        </div>
        <div style={{ padding: "0.75rem", background: "var(--op-bg)", borderRadius: "4px", borderLeft: "3px solid var(--op-chart-3)" }}>
          <div style={{ fontSize: "0.75rem", color: "var(--op-muted)", marginBottom: "0.25rem" }}>By Type</div>
          <div style={{ display: "flex", gap: 6, marginTop: 4, flexWrap: "wrap" }}>
            <span className="op-badge op-badge--info" style={{ fontSize: 11 }}>{byType.demographic} demo</span>
            <span className="op-badge op-badge--success" style={{ fontSize: 11 }}>{byType.engagement} engage</span>
            <span className="op-badge op-badge--warning" style={{ fontSize: 11 }}>{byType.behavioral} behav</span>
          </div>
        </div>
      </div>

      {/* Score Simulator */}
      <ScoreSimulator rules={rules} />

      {/* Rule form */}
      {showForm && !editingRule && (
        <RuleForm
          onSave={(data) => createRule.mutate(data)}
          onCancel={() => setShowForm(false)}
          isPending={createRule.isPending}
        />
      )}

      {/* Rules table */}
      <div className="op-section-card__header">
        <h2 className="op-section-card__title">Scoring Rules</h2>
      </div>

      {isLoading ? (
        <div className="op-spinner op-spinner--md" style={{ margin: "4rem auto" }} />
      ) : rules.length === 0 ? (
        <div
          style={{
            padding: "3rem",
            textAlign: "center",
            color: "var(--op-muted)",
            background: "var(--op-bg)",
            borderRadius: 10,
          }}
        >
          <div style={{ fontSize: 16, fontWeight: 600, marginBottom: 6 }}>No scoring rules yet</div>
          <div style={{ fontSize: 14 }}>Create rules to automatically score leads based on their attributes</div>
        </div>
      ) : (
        <table className="op-data-table" style={{ width: "100%" }}>
          <thead>
            <tr>
              <th>Rule Name</th>
              <th>Signal Type</th>
              <th>Condition</th>
              <th style={{ textAlign: "right" }}>Points</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {rules.map((rule) => {
              const cond = (rule.condition ?? {}) as Record<string, string>;
              return (
                <tr key={rule.id} style={{ opacity: rule.isActive ? 1 : 0.5 }}>
                  <td style={{ fontWeight: 500 }}>{rule.name}</td>
                  <td>
                    <span className={`op-badge ${SIGNAL_BADGE[rule.signalType] ?? "op-badge--neutral"}`} style={{ fontSize: 11 }}>
                      {rule.signalType}
                    </span>
                  </td>
                  <td style={{ fontSize: 13, fontFamily: "monospace" }}>
                    <code style={{ background: "var(--op-gray-100)", padding: "2px 6px", borderRadius: 4, fontSize: 12 }}>
                      {cond.field} {cond.operator} &quot;{cond.value}&quot;
                    </code>
                  </td>
                  <td style={{ textAlign: "right", fontWeight: 700, color: rule.points > 0 ? "var(--op-badge-green)" : "var(--op-badge-red)" }}>
                    {rule.points > 0 ? `+${rule.points}` : rule.points}
                  </td>
                  <td>
                    <span className={`op-badge ${rule.isActive ? "op-badge--success" : "op-badge--neutral"}`} style={{ fontSize: 11 }}>
                      {rule.isActive ? "Active" : "Inactive"}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </div>
  );
}
