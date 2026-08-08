import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import api from "@shared/lib/apiClient";
import { toast } from "sonner";

interface ApprovalChain {
  id: string;
  name: string;
  entityType: string;
  steps: Array<{ order: number; approverRole: string; required: boolean }>;
  isActive: boolean;
  createdAt: string;
}

const ENTITY_TYPES = ["quotation", "presales", "project", "purchase"];
const ROLES = ["admin", "manager", "sales", "presales_engineer", "project_manager"];

export default function ApprovalSettings() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [form, setForm] = useState({ name: "", entityType: "quotation", steps: [{ order: 1, approverRole: "manager", required: true }] });
  const [adding, setAdding] = useState(false);

  const { data: chains = [], isLoading } = useQuery<ApprovalChain[]>({
    queryKey: ["approval-chains"],
    queryFn: () => api.get("/api/approvals/chains").then(r => Array.isArray(r.data) ? r.data : r.data.chains ?? []) });

  const create = useMutation({
    mutationFn: (data: typeof form) => api.post("/api/approvals/chains", data).then(r => r.data),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["approval-chains"] }); setAdding(false); setForm({ name: "", entityType: "quotation", steps: [{ order: 1, approverRole: "manager", required: true }] }); toast.success("Approval chain created"); },
    onError: () => toast.error("Failed to create approval chain") });

  const toggle = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) => api.patch(`/api/approvals/chains/${id}`, { isActive }).then(r => r.data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["approval-chains"] }),
    onError: () => toast.error("Failed to update chain") });

  const addStep = () => setForm(f => ({ ...f, steps: [...f.steps, { order: f.steps.length + 1, approverRole: "manager", required: true }] }));
  const removeStep = (i: number) => setForm(f => ({ ...f, steps: f.steps.filter((_, idx) => idx !== i).map((s, idx) => ({ ...s, order: idx + 1 })) }));

  return (
    <div style={{ display: "grid", gap: "1.25rem" }}>
      <div className="op-section-card">
        <div className="op-section-card__header" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <h3 className="op-section-card__title">Approval Chains</h3>
          <button style={{ height: "1.75rem", background: "var(--op-accent)", color: "#fff", border: "none", borderRadius: "4px", fontSize: "0.75rem", padding: "0 0.75rem", cursor: "pointer", fontWeight: 600, fontFamily: "inherit" }} onClick={() => setAdding(!adding)}>Add chain</button>
        </div>
        {adding && (
          <div className="op-section-card__body" style={{ borderBottom: "1px solid var(--op-border)", background: "var(--op-bg-muted)" }}>
            <form onSubmit={e => { e.preventDefault(); create.mutate(form); }} style={{ display: "grid", gap: "1rem" }}>
              <div className="grid-2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.75rem" }}>
                <div style={{ margin: 0 }}>
                  <label className="op-form-label">Chain name</label>
                  <input className="op-input" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} required placeholder="e.g. Quote approval" />
                </div>
                <div className="op-form-group" style={{ margin: 0 }}>
                  <label className="op-form-label">Applies to</label>
                  <select className="op-select" value={form.entityType} onChange={e => setForm(f => ({ ...f, entityType: e.target.value }))}>
                    {ENTITY_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
                  </select>
                </div>
              </div>
              <div>
                <div style={{ fontSize: "0.75rem", fontWeight: 600, color: "var(--op-text-muted)", textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: "0.5rem" }}>Approval steps</div>
                {form.steps.map((step, i) => (
                  <div key={i} style={{ display: "grid", gridTemplateColumns: "2rem 1fr auto auto", gap: "0.5rem", alignItems: "center", marginBottom: "0.5rem" }}>
                    <span style={{ fontSize: "0.75rem", color: "var(--op-text-muted)", textAlign: "center" }}>{step.order}</span>
                    <select className="op-select" value={step.approverRole} onChange={e => setForm(f => ({ ...f, steps: f.steps.map((s, idx) => idx === i ? { ...s, approverRole: e.target.value } : s) }))}>
                      {ROLES.map(r => <option key={r} value={r}>{r.replace(/_/g, " ")}</option>)}
                    </select>
                    <label style={{ display: "flex", alignItems: "center", gap: "0.25rem", fontSize: "0.8125rem", whiteSpace: "nowrap" }}>
                      <input type="checkbox" checked={step.required} onChange={e => setForm(f => ({ ...f, steps: f.steps.map((s, idx) => idx === i ? { ...s, required: e.target.checked } : s) }))} />
                      Required
                    </label>
                    <button type="button" className="op-btn op-btn--ghost op-btn--sm" style={{ color: "var(--op-danger-500)" }} onClick={() => removeStep(i)}>Remove</button>
                  </div>
                ))}
                <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={addStep}>+ Add step</button>
              </div>
              <div style={{ display: "flex", gap: "0.5rem" }}>
                <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={create.isPending}>Save chain</button>
                <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={() => setAdding(false)}>Cancel</button>
              </div>
            </form>
          </div>
        )}
        <div className="op-section-card__body" style={{ padding: 0 }}>
          {isLoading ? <div className="op-spinner" style={{ margin: "2rem auto" }} /> : (
            <table className="op-table">
              <thead><tr><th>{t("common.name", "Name")}</th><th>Entity</th><th>Steps</th><th>{t("common.status", "Status")}</th><th style={{ textAlign: "right" }}>Actions</th></tr></thead>
              <tbody>
                {chains.length === 0 && <tr><td colSpan={5} style={{ textAlign: "center", color: "var(--op-text-muted)", padding: "2rem" }}>No approval chains yet</td></tr>}
                {chains.map(c => (
                  <tr key={c.id}>
                    <td style={{ fontWeight: 500 }}>{c.name}</td>
                    <td><span className="op-badge">{c.entityType}</span></td>
                    <td>{c.steps?.length ?? 0} step{(c.steps?.length ?? 0) !== 1 ? "s" : ""}</td>
                    <td><span className={`op-badge ${c.isActive ? "op-badge-green" : "op-badge-neutral"}`}>{c.isActive ? "Active" : "Inactive"}</span></td>
                    <td style={{ textAlign: "right" }}>
                      <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => toggle.mutate({ id: c.id, isActive: !c.isActive })}>{c.isActive ? "Disable" : "Enable"}</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}

