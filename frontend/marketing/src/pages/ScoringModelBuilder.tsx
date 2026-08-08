import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import api from "@shared/lib/apiClient";
import ScoringModelCard, { type ScoringModel } from "../components/ScoringModelCard";
import ScoreSimulator from "../components/ScoreSimulator";
import { X } from "lucide-react";

// ── Types ─────────────────────────────────────────────────────────────────────

type RuleCategory = "demographic" | "behavioral" | "negative" | "decay";

interface ScoringRule {
  id: string;
  modelId: string;
  ruleCategory: RuleCategory;
  description: string;
  field?: string;
  operator?: string;
  value?: string;
  points: number;
  decayPct?: number;
  isActive: boolean;
}

interface ModelAnalytics {
  distribution: Array<{ bucket: string; count: number }>;
  conversionByBucket: Array<{ bucket: string; rate: number }>;
  topRules: Array<{ ruleId: string; description: string; contribution: number }>;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function Skeleton({ width = "100%", height = 16 }: { width?: string | number; height?: number }) {
  return (
    <div
      className="op-skeleton-bar"
      style={{ width, height, display: "inline-block" }}
    />
  );
}

const CATEGORY_BADGE: Record<RuleCategory, string> = {
  demographic: "op-badge--info",
  behavioral:  "op-badge--success",
  negative:    "op-badge--danger",
  decay:       "op-badge--warning",
};

const CATEGORY_OPTIONS: { value: RuleCategory; label: string }[] = [
  { value: "demographic", label: "Demographic" },
  { value: "behavioral",  label: "Behavioral"  },
  { value: "negative",    label: "Negative"    },
  { value: "decay",       label: "Decay"       },
];

const EMPTY_RULE = {
  ruleCategory: "behavioral" as RuleCategory,
  description: "",
  field: "",
  operator: "equals",
  value: "",
  points: "",
  decayPct: "",
  isActive: true,
};

// ── New Model Dialog ──────────────────────────────────────────────────────────

function NewModelDialog({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (model: ScoringModel) => void;
}) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");

  const create = useMutation({
    mutationFn: () =>
      api
        .post("/api/marketing/scoring-models", { name: name.trim(), description: description.trim() })
        .then((r) => r.data as ScoringModel),
    onSuccess: (model) => {
      toast.success(`Model "${model.name}" created`);
      onCreated(model);
      onClose();
    },
    onError: () => toast.error("Failed to create model"),
  });

  return (
    <div className="op-overlay" role="dialog" aria-modal="true" aria-labelledby="new-model-title">
      <div className="op-section-card" style={{ maxWidth: 440, width: "100%" }}>
        <div className="op-section-card__header">
          <h2 id="new-model-title" className="op-section-card__title">New Scoring Model</h2>
          <button className="op-btn op-btn--ghost op-btn--icon op-btn--sm" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (name.trim()) create.mutate();
          }}
        >
          <div className="op-section-card__body op-flex-col" style={{ gap: "var(--op-space-4)" }}>
            <div className="op-form-field">
              <label className="op-form-field__label" htmlFor="model-name">Name <span className="op-form-field__req">*</span></label>
              <input
                id="model-name"
                className="op-input"
                placeholder="e.g. Enterprise Model"
                value={name}
                onChange={(e) => setName(e.target.value)}
                autoFocus
                required
              />
            </div>
            <div className="op-form-field">
              <label className="op-form-field__label" htmlFor="model-desc">Description</label>
              <textarea
                id="model-desc"
                className="op-input"
                rows={2}
                placeholder="Optional description…"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                style={{ resize: "vertical" }}
              />
            </div>
          </div>
          <div className="op-section-card__footer">
            <button type="button" className="op-btn op-btn--secondary" onClick={onClose}>Cancel</button>
            <button type="submit" className="op-btn op-btn--primary" disabled={create.isPending || !name.trim()}>
              {create.isPending ? "Creating…" : "Create Model"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ── Rule Row (inline edit) ────────────────────────────────────────────────────

function RuleRow({
  rule,
  modelId,
  onUpdated,
  onDeleted,
}: {
  rule: ScoringRule;
  modelId: string;
  onUpdated: () => void;
  onDeleted: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({
    ruleCategory: rule.ruleCategory,
    description: rule.description,
    field: rule.field ?? "",
    operator: rule.operator ?? "equals",
    value: rule.value ?? "",
    points: String(rule.points),
    decayPct: String(rule.decayPct ?? ""),
    isActive: rule.isActive,
  });

  const update = useMutation({
    mutationFn: () =>
      api
        .patch(`/api/marketing/scoring-models/${modelId}/rules/${rule.id}`, {
          ruleCategory: form.ruleCategory,
          description: form.description,
          field: form.field || undefined,
          operator: form.operator || undefined,
          value: form.value || undefined,
          points: form.ruleCategory === "decay" ? 0 : Number(form.points),
          decayPct: form.ruleCategory === "decay" ? Number(form.decayPct) : undefined,
          isActive: form.isActive,
        })
        .then((r) => r.data),
    onSuccess: () => {
      toast.success("Rule updated");
      setEditing(false);
      onUpdated();
    },
    onError: () => toast.error("Failed to update rule"),
  });

  const del = useMutation({
    mutationFn: () =>
      api.delete(`/api/marketing/scoring-models/${modelId}/rules/${rule.id}`).then((r) => r.data),
    onSuccess: () => {
      toast.success("Rule deleted");
      onDeleted();
    },
    onError: () => toast.error("Failed to delete rule"),
  });

  if (editing) {
    return (
      <tr style={{ background: "var(--op-accent-lt, var(--op-badge-blue-bg))" }}>
        <td style={{ padding: "8px 10px" }}>
          <select
            className="op-input"
            style={{ fontSize: 12 }}
            value={form.ruleCategory}
            onChange={(e) => setForm((f) => ({ ...f, ruleCategory: e.target.value as RuleCategory }))}
          >
            {CATEGORY_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
        </td>
        <td style={{ padding: "8px 10px" }}>
          <input
            className="op-input"
            style={{ fontSize: 12 }}
            value={form.description}
            onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
            placeholder="Description"
          />
        </td>
        <td style={{ padding: "8px 10px" }}>
          <input
            className="op-input"
            style={{ fontSize: 12 }}
            value={form.field}
            onChange={(e) => setForm((f) => ({ ...f, field: e.target.value }))}
            placeholder="field"
          />
        </td>
        <td style={{ padding: "8px 10px" }}>
          <select
            className="op-input"
            style={{ fontSize: 12 }}
            value={form.operator}
            onChange={(e) => setForm((f) => ({ ...f, operator: e.target.value }))}
          >
            <option value="equals">equals</option>
            <option value="contains">contains</option>
            <option value="gt">greater than</option>
            <option value="lt">less than</option>
            <option value="gte">≥</option>
            <option value="lte">≤</option>
          </select>
        </td>
        <td style={{ padding: "8px 10px" }}>
          <input
            className="op-input"
            style={{ fontSize: 12 }}
            value={form.value}
            onChange={(e) => setForm((f) => ({ ...f, value: e.target.value }))}
            placeholder="value"
          />
        </td>
        <td style={{ padding: "8px 10px" }}>
          {form.ruleCategory === "decay" ? (
            <input
              className="op-input"
              style={{ fontSize: 12, width: 70 }}
              type="number"
              value={form.decayPct}
              onChange={(e) => setForm((f) => ({ ...f, decayPct: e.target.value }))}
              placeholder="% / wk"
            />
          ) : (
            <input
              className="op-input"
              style={{ fontSize: 12, width: 70 }}
              type="number"
              value={form.points}
              onChange={(e) => setForm((f) => ({ ...f, points: e.target.value }))}
            />
          )}
        </td>
        <td style={{ padding: "8px 10px" }}>
          <div style={{ display: "flex", gap: 6 }}>
            <button
              className="op-btn op-btn--primary op-btn--sm"
              onClick={() => update.mutate()}
              disabled={update.isPending}
            >
              {update.isPending ? "…" : "Save"}
            </button>
            <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => setEditing(false)}>Cancel</button>
          </div>
        </td>
      </tr>
    );
  }

  return (
    <tr style={{ borderBottom: "1px solid var(--op-border)" }}>
      <td style={{ padding: "10px 12px" }}>
        <span className={`op-badge ${CATEGORY_BADGE[rule.ruleCategory]}`} style={{ fontSize: 11 }}>
          {rule.ruleCategory}
        </span>
      </td>
      <td style={{ padding: "10px 12px", fontWeight: 500, fontSize: 13 }}>{rule.description}</td>
      <td style={{ padding: "10px 12px", fontSize: 12, color: "var(--op-muted)" }}>{rule.field ?? "—"}</td>
      <td style={{ padding: "10px 12px", fontSize: 12, color: "var(--op-muted)" }}>{rule.operator ?? "—"}</td>
      <td style={{ padding: "10px 12px", fontSize: 12, color: "var(--op-muted)" }}>{rule.value ?? "—"}</td>
      <td style={{ padding: "10px 12px", fontWeight: 700, fontSize: 13 }}>
        {rule.ruleCategory === "decay" ? (
          <span style={{ color: "var(--op-warning)" }}>−{rule.decayPct ?? 0}%/wk</span>
        ) : (
          <span style={{ color: rule.points >= 0 ? "var(--op-success)" : "var(--op-danger)" }}>
            {rule.points >= 0 ? "+" : ""}{rule.points}
          </span>
        )}
      </td>
      <td style={{ padding: "10px 12px" }}>
          <div className="op-inline" style={{ gap: "var(--op-space-1)" }}>
          <button
            className="op-btn op-btn--ghost op-btn--icon op-btn--sm"
            title="Edit rule"
            onClick={() => setEditing(true)}
          >
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
              <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
            </svg>
          </button>
          <button
            className="op-btn op-btn--ghost op-btn--icon op-btn--sm"
            title="Delete rule"
            onClick={() => del.mutate()}
            disabled={del.isPending}
          >
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="var(--op-danger)" strokeWidth="2">
              <polyline points="3 6 5 6 21 6" />
              <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
              <path d="M10 11v6M14 11v6" />
              <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
            </svg>
          </button>
        </div>
      </td>
    </tr>
  );
}

// ── Add Rule Form ─────────────────────────────────────────────────────────────

function AddRuleForm({
  modelId,
  onAdded,
  onCancel,
}: {
  modelId: string;
  onAdded: () => void;
  onCancel: () => void;
}) {
  const [form, setForm] = useState(EMPTY_RULE);

  const add = useMutation({
    mutationFn: () =>
      api
        .post(`/api/marketing/scoring-models/${modelId}/rules`, {
          ruleCategory: form.ruleCategory,
          description: form.description,
          field: form.field || undefined,
          operator: form.operator || undefined,
          value: form.value || undefined,
          points: form.ruleCategory === "decay" ? 0 : Number(form.points),
          decayPct: form.ruleCategory === "decay" ? Number(form.decayPct) : undefined,
          isActive: form.isActive,
        })
        .then((r) => r.data),
    onSuccess: () => {
      toast.success("Rule added");
      setForm(EMPTY_RULE);
      onAdded();
    },
    onError: () => toast.error("Failed to add rule"),
  });

  return (
    <tr style={{ background: "var(--op-accent-lt, var(--op-badge-blue-bg))" }}>
      <td style={{ padding: "8px 10px" }}>
        <select
          className="op-input"
          style={{ fontSize: 12 }}
          value={form.ruleCategory}
          onChange={(e) => setForm((f) => ({ ...f, ruleCategory: e.target.value as RuleCategory }))}
        >
          {CATEGORY_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>
      </td>
      <td style={{ padding: "8px 10px" }}>
        <input
          className="op-input"
          style={{ fontSize: 12 }}
          value={form.description}
          onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
          placeholder="Description *"
          autoFocus
        />
      </td>
      <td style={{ padding: "8px 10px" }}>
        <input
          className="op-input"
          style={{ fontSize: 12 }}
          value={form.field}
          onChange={(e) => setForm((f) => ({ ...f, field: e.target.value }))}
          placeholder="field"
        />
      </td>
      <td style={{ padding: "8px 10px" }}>
        <select
          className="op-input"
          style={{ fontSize: 12 }}
          value={form.operator}
          onChange={(e) => setForm((f) => ({ ...f, operator: e.target.value }))}
        >
          <option value="equals">equals</option>
          <option value="contains">contains</option>
          <option value="gt">greater than</option>
          <option value="lt">less than</option>
          <option value="gte">≥</option>
          <option value="lte">≤</option>
        </select>
      </td>
      <td style={{ padding: "8px 10px" }}>
        <input
          className="op-input"
          style={{ fontSize: 12 }}
          value={form.value}
          onChange={(e) => setForm((f) => ({ ...f, value: e.target.value }))}
          placeholder="value"
        />
      </td>
      <td style={{ padding: "8px 10px" }}>
        {form.ruleCategory === "decay" ? (
          <input
            className="op-input"
            style={{ fontSize: 12, width: 70 }}
            type="number"
            value={form.decayPct}
            onChange={(e) => setForm((f) => ({ ...f, decayPct: e.target.value }))}
            placeholder="% / wk"
          />
        ) : (
          <input
            className="op-input"
            style={{ fontSize: 12, width: 70 }}
            type="number"
            value={form.points}
            onChange={(e) => setForm((f) => ({ ...f, points: e.target.value }))}
            placeholder="pts"
          />
        )}
      </td>
      <td style={{ padding: "8px 10px" }}>
        <div style={{ display: "flex", gap: 6 }}>
          <button
            className="op-btn op-btn--primary op-btn--sm"
            onClick={() => { if (form.description.trim()) add.mutate(); }}
            disabled={add.isPending || !form.description.trim()}
          >
            {add.isPending ? "…" : "Add"}
          </button>
          <button className="op-btn op-btn--ghost op-btn--sm" onClick={onCancel}>Cancel</button>
        </div>
      </td>
    </tr>
  );
}

// ── Analytics Panel ───────────────────────────────────────────────────────────

function AnalyticsPanel({ modelId }: { modelId: string }) {
  const { data, isLoading } = useQuery<ModelAnalytics>({
    queryKey: ["scoring-model-analytics", modelId],
    queryFn: () =>
      api.get(`/api/marketing/scoring-models/${modelId}/analytics`).then((r) => r.data),
    staleTime: 60_000,
  });

  if (isLoading) {
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} height={14} />)}
      </div>
    );
  }

  if (!data) return null;

  const maxDist = Math.max(...(Array.isArray(data.distribution) ? data.distribution.map((d) => d.count) : [1]));

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      {/* Score distribution */}
      {data.distribution?.length > 0 && (
        <div>
          <div style={{ fontSize: 12, fontWeight: 700, color: "var(--op-muted)", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: 10 }}>
            Score Distribution
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {data.distribution.map((d) => (
              <div key={d.bucket}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, marginBottom: 3 }}>
                  <span style={{ color: "var(--op-muted)" }}>{d.bucket}</span>
                  <span style={{ fontWeight: 600 }}>{d.count.toLocaleString()}</span>
                </div>
                <div style={{ height: 8, background: "var(--op-border)", borderRadius: 4, overflow: "hidden" }}>
                  <div
                    style={{
                      height: "100%",
                      width: `${(d.count / maxDist) * 100}%`,
                      background: "var(--op-accent)",
                      borderRadius: 4,
                      transition: "width 0.4s ease",
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Conversion by bucket */}
      {data.conversionByBucket?.length > 0 && (
        <div>
          <div style={{ fontSize: 12, fontWeight: 700, color: "var(--op-muted)", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: 10 }}>
            Conversion Rate by Bucket
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {data.conversionByBucket.map((b) => (
              <div key={b.bucket} style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}>
                <span style={{ color: "var(--op-muted)" }}>{b.bucket}</span>
                <span style={{ fontWeight: 700, color: "var(--op-success)" }}>
                  {(b.rate * 100).toFixed(1)}%
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Top rules */}
      {data.topRules?.length > 0 && (
        <div>
          <div style={{ fontSize: 12, fontWeight: 700, color: "var(--op-muted)", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: 10 }}>
            Top Contributing Rules
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {data.topRules.slice(0, 5).map((r, i) => (
              <div key={r.ruleId} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12 }}>
                <span style={{ color: "var(--op-muted)", width: 16, textAlign: "right", flexShrink: 0 }}>
                  {i + 1}.
                </span>
                <span style={{ flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {r.description}
                </span>
                <span style={{ fontWeight: 700, color: "var(--op-accent)", flexShrink: 0 }}>
                  {r.contribution.toFixed(1)}%
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// ── Right Panel ───────────────────────────────────────────────────────────────

type RightTab = "rules" | "simulate" | "analytics";

function RightPanel({ model }: { model: ScoringModel }) {
  const qc = useQueryClient();
  const [tab, setTab] = useState<RightTab>("rules");
  const [showAddRule, setShowAddRule] = useState(false);

  const rulesKey = ["scoring-model-rules", model.id];

  const { data: rules, isLoading: rulesLoading } = useQuery<ScoringRule[]>({
    queryKey: rulesKey,
    queryFn: () =>
      api.get(`/api/marketing/scoring-models/${model.id}/rules`).then((r) => r.data),
    staleTime: 30_000,
  });

  function invalidateRules() {
    qc.invalidateQueries({ queryKey: rulesKey });
    qc.invalidateQueries({ queryKey: ["scoring-models"] });
  }

  const tabs: { id: RightTab; label: string }[] = [
    { id: "rules",     label: "Rules"     },
    { id: "simulate",  label: "Simulate"  },
    { id: "analytics", label: "Analytics" },
  ];

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 0, height: "100%" }}>
      {/* Model header */}
      <div style={{ padding: "16px 20px", borderBottom: "1px solid var(--op-border)" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <h2 style={{ fontSize: 16, fontWeight: 700, margin: 0 }}>{model.name}</h2>
          {model.isDefault && <span className="op-badge op-badge--info">Default</span>}
        </div>
        {model.description && (
          <p style={{ fontSize: 12, color: "var(--op-muted)", marginTop: 4 }}>{model.description}</p>
        )}
      </div>

      {/* Tabs */}
      <div style={{ display: "flex", gap: 0, borderBottom: "1px solid var(--op-border)", padding: "0 20px" }}>
        {tabs.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            style={{
              padding: "10px 16px",
              fontSize: 13,
              fontWeight: tab === t.id ? 700 : 500,
              color: tab === t.id ? "var(--op-accent)" : "var(--op-muted)",
              background: "none",
              border: "none",
              borderBottom: tab === t.id ? "2px solid var(--op-accent)" : "2px solid transparent",
              cursor: "pointer",
              marginBottom: -1,
            }}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Tab content */}
      <div style={{ flex: 1, overflow: "auto", padding: 20 }}>
        {tab === "rules" && (
          <div>
            <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 12 }}>
              <button
                className="op-btn op-btn--primary op-btn--sm"
                onClick={() => setShowAddRule(true)}
                disabled={showAddRule}
              >
                + Add Rule
              </button>
            </div>

            {rulesLoading ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} height={40} />)}
              </div>
            ) : (
              <div style={{ overflowX: "auto" }}>
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
                  <thead>
                    <tr style={{ borderBottom: "2px solid var(--op-border)" }}>
                      {["Category", "Description", "Field", "Operator", "Value", "Points / Decay", ""].map((h) => (
                        <th
                          key={h}
                          style={{
                            textAlign: "left",
                            padding: "8px 12px",
                            color: "var(--op-muted)",
                            fontWeight: 600,
                            fontSize: 11,
                            textTransform: "uppercase",
                            letterSpacing: "0.05em",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {showAddRule && (
                      <AddRuleForm
                        modelId={model.id}
                        onAdded={() => { invalidateRules(); setShowAddRule(false); }}
                        onCancel={() => setShowAddRule(false)}
                      />
                    )}
                    {(rules ?? []).map((rule) => (
                      <RuleRow
                        key={rule.id}
                        rule={rule}
                        modelId={model.id}
                        onUpdated={invalidateRules}
                        onDeleted={invalidateRules}
                      />
                    ))}
                    {!rulesLoading && (rules ?? []).length === 0 && !showAddRule && (
                      <tr>
                        <td colSpan={7} style={{ padding: "48px 24px", textAlign: "center" }}>
                          <div className="op-empty-state">
                            <div className="op-empty-state__icon">
                              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="var(--op-accent)" strokeWidth="1.5">
                                <path d="M9 11l3 3L22 4" />
                                <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
                              </svg>
                            </div>
                            <div className="op-empty-state__title">No rules yet</div>
                            <div className="op-empty-state__description">
                              Add your first scoring rule to start qualifying leads.
                            </div>
                            <button
                              className="op-btn op-btn--primary op-btn--sm"
                              style={{ marginTop: "var(--op-space-3)" }}
                              onClick={() => setShowAddRule(true)}
                            >
                              + Add Rule
                            </button>
                          </div>
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {tab === "simulate" && (
          <ScoreSimulator modelId={model.id} />
        )}

        {tab === "analytics" && (
          <AnalyticsPanel modelId={model.id} />
        )}
      </div>
    </div>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────────

export default function ScoringModelBuilder() {
  const { t: _t } = useTranslation();
  const qc = useQueryClient();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showNewModel, setShowNewModel] = useState(false);

  const modelsKey = ["scoring-models"];

  const { data: models, isLoading, isError, refetch } = useQuery<ScoringModel[]>({
    queryKey: modelsKey,
    queryFn: () =>
      api.get("/api/marketing/scoring-models").then((r) => {
        const list = r.data as ScoringModel[];
        // Auto-select first model if none selected
        if (list.length > 0 && !selectedId) {
          setSelectedId(list[0].id);
        }
        return list;
      }),
    staleTime: 30_000,
  });

  const setDefault = useMutation({
    mutationFn: (model: ScoringModel) =>
      api.patch(`/api/marketing/scoring-models/${model.id}`, { isDefault: true }).then((r) => r.data),
    onSuccess: (_, model) => {
      toast.success(`"${model.name}" set as default`);
      qc.invalidateQueries({ queryKey: modelsKey });
    },
    onError: () => toast.error("Failed to update default model"),
  });

  const duplicate = useMutation({
    mutationFn: (model: ScoringModel) =>
      api
        .post(`/api/marketing/scoring-models`, {
          name: `${model.name} (Copy)`,
          description: model.description,
        })
        .then((r) => r.data as ScoringModel),
    onSuccess: (newModel) => {
      toast.success(`Model duplicated as "${newModel.name}"`);
      qc.invalidateQueries({ queryKey: modelsKey });
      setSelectedId(newModel.id);
    },
    onError: () => toast.error("Failed to duplicate model"),
  });

  const del = useMutation({
    mutationFn: (model: ScoringModel) =>
      api.delete(`/api/marketing/scoring-models/${model.id}`).then((r) => r.data),
    onSuccess: (_, model) => {
      toast.success(`"${model.name}" deleted`);
      qc.invalidateQueries({ queryKey: modelsKey });
      if (selectedId === model.id) setSelectedId(null);
    },
    onError: () => toast.error("Failed to delete model"),
  });

  const selectedModel = models?.find((m) => m.id === selectedId) ?? null;

  return (
    <div className="op-page" style={{ padding: 0, height: "100%", display: "flex", flexDirection: "column" }}>
      {/* Page header */}
      <div className="op-page-header" style={{ padding: "16px 24px", borderBottom: "1px solid var(--op-border)", flexShrink: 0 }}>
        <div>
          <h1 className="op-page-title">Scoring Model Builder</h1>
          <p className="op-page-subtitle">
            Define multiple scoring models per tenant with demographic, behavioral, and decay rules.
          </p>
        </div>
        <div className="op-header-actions">
          <button className="op-btn op-btn--primary" onClick={() => setShowNewModel(true)}>
            + New Model
          </button>
        </div>
      </div>

      {/* Two-panel layout */}
      <div style={{ display: "flex", flex: 1, overflow: "hidden" }}>
        {/* Left panel — model list */}
        <div
          style={{
            width: 280,
            flexShrink: 0,
            borderRight: "1px solid var(--op-border)",
            overflowY: "auto",
            padding: 16,
            display: "flex",
            flexDirection: "column",
            gap: 10,
          }}
        >
          <div style={{ fontSize: 11, fontWeight: 700, color: "var(--op-muted)", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: 4 }}>
            Models ({models?.length ?? 0})
          </div>

          {isLoading ? (
            Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="op-section-card" style={{ padding: 14 }}>
                <Skeleton width="70%" height={14} />
                <div style={{ marginTop: 8 }}><Skeleton width="50%" height={10} /></div>
              </div>
            ))
          ) : isError ? (
            <div style={{ textAlign: "center", padding: "24px 0" }}>
              <p style={{ fontSize: 12, color: "var(--op-danger)", marginBottom: 8 }}>Failed to load models</p>
              <button className="op-btn op-btn--secondary op-btn--sm" onClick={() => refetch()}>Retry</button>
            </div>
          ) : (models ?? []).length === 0 ? (
            <div className="op-empty-state" style={{ padding: "32px 8px" }}>
              <div className="op-empty-state__icon">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="var(--op-accent)" strokeWidth="1.5">
                  <path d="M12 20h9" />
                  <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
                </svg>
              </div>
              <div className="op-empty-state__title">No models yet</div>
              <div className="op-empty-state__description">Create your first scoring model.</div>
              <button
                className="op-btn op-btn--primary op-btn--sm"
                style={{ marginTop: 10 }}
                onClick={() => setShowNewModel(true)}
              >
                + New Model
              </button>
            </div>
          ) : (
            (models ?? []).map((model) => (
              <ScoringModelCard
                key={model.id}
                model={model}
                isSelected={model.id === selectedId}
                onSelect={(m) => setSelectedId(m.id)}
                onSetDefault={(m) => setDefault.mutate(m)}
                onDuplicate={(m) => duplicate.mutate(m)}
                onDelete={(m) => del.mutate(m)}
              />
            ))
          )}
        </div>

        {/* Right panel — rule editor + simulate */}
        <div style={{ flex: 1, overflow: "hidden", display: "flex", flexDirection: "column" }}>
          {selectedModel ? (
            <RightPanel model={selectedModel} />
          ) : (
            <div
              style={{
                flex: 1,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <div className="op-empty-state">
                <div className="op-empty-state__icon">
                  <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="var(--op-accent)" strokeWidth="1.5">
                    <path d="M9 11l3 3L22 4" />
                    <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
                  </svg>
                </div>
                <div className="op-empty-state__title">Select a model</div>
                <div className="op-empty-state__description">
                  Choose a scoring model from the left panel to edit its rules.
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* New model dialog */}
      {showNewModel && (
        <NewModelDialog
          onClose={() => setShowNewModel(false)}
          onCreated={(model) => {
            qc.invalidateQueries({ queryKey: modelsKey });
            setSelectedId(model.id);
          }}
        />
      )}
    </div>
  );
}