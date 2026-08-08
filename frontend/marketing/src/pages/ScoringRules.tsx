import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import {
  useListScoringRules,
  getListScoringRulesQueryKey,
  useCreateScoringRule,
} from "@workspace/api-client-react";
import type { ScoringRule } from "@workspace/api-client-react";
import { DataTable } from "@shared/components/data/DataTable";
import type { Column } from "@shared/components/data/DataTable";

const EMPTY_FORM = {
  signalType: "demographic" as ScoringRule["signalType"],
  description: "",
  points: "",
  isActive: true,
};

export default function ScoringRules() {
  const { t: _t } = useTranslation();
  const qc = useQueryClient();
  const { data: rules, isLoading } = useListScoringRules();
  const createRule = useCreateScoringRule({
    mutation: { onSuccess: () => qc.invalidateQueries({ queryKey: getListScoringRulesQueryKey() }) },
  });

  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);

  const columns: Column<ScoringRule>[] = [
    { key: "description", header: "Description" },
    {
      key: "signalType",
      header: "Signal",
      width: "130px",
      render: (v) => <span className="op-badge op-badge--neutral">{String(v).replace("_", " ")}</span>,
    },
    {
      key: "points",
      header: "Points",
      width: "80px",
      render: (v) => <strong>{v as number}</strong>,
    },
    {
      key: "isActive",
      header: "Active",
      width: "80px",
      render: (v) => (
        <span className={`op-badge ${v ? "op-badge--success" : "op-badge--neutral"}`}>
          {v ? "Yes" : "No"}
        </span>
      ),
    },
  ];

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    createRule.mutate(
      { data: { ...form, points: Number(form.points), condition: {} } },
      { onSuccess: () => { setShowForm(false); setForm(EMPTY_FORM); } },
    );
  }

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">Scoring Rules</h1>
          <p className="op-page-subtitle">Configure rules that determine lead qualification scores</p>
        </div>
        <div className="op-header-actions">
          <button className="op-btn op-btn--primary" onClick={() => setShowForm(!showForm)}>+ New Rule</button>
        </div>
      </div>

      <div className="op-inline op-inline--justify-between op-inline--align-center" style={{ marginBottom: "var(--op-space-3)" }}>
        <h2 className="op-text-base op-font-semibold" style={{ margin: 0 }}>Lead Scoring Rules</h2>
      </div>

      {showForm && (
        <form className="op-section-card" onSubmit={handleSubmit}>
          <div className="op-form-grid op-form-grid--3" style={{ padding: "var(--op-space-5)" }}>
            <div className="op-form-field">
              <label className="op-form-field__label">Description</label>
              <input className="op-input" value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} required />
            </div>
            <div className="op-form-field">
              <label className="op-form-field__label">Signal Type</label>
              <select className="op-select" value={form.signalType} onChange={e => setForm(f => ({ ...f, signalType: e.target.value as ScoringRule["signalType"] }))}>
                <option value="demographic">Demographic</option>
                <option value="engagement">Engagement</option>
                <option value="behavioral">Behavioral</option>
              </select>
            </div>
            <div className="op-form-field">
              <label className="op-form-field__label">Points</label>
              <input className="op-input" type="number" value={form.points} onChange={e => setForm(f => ({ ...f, points: e.target.value }))} required />
            </div>
          </div>
          <div className="op-form-actions" style={{ padding: "0 var(--op-space-5) var(--op-space-5)" }}>
            <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={createRule.isPending}>
              {createRule.isPending ? "Saving…" : "Save"}
            </button>
            <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={() => setShowForm(false)}>Cancel</button>
          </div>
        </form>
      )}

      <DataTable<ScoringRule>
        columns={columns}
        data={Array.isArray(rules) ? rules as ScoringRule[] : []}
        loading={isLoading}
        emptyMessage="No scoring rules defined. Create your first rule above."
      />
    </div>
  );
}
