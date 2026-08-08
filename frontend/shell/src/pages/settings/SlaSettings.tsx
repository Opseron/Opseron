import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import api from "@shared/lib/apiClient";
import { toast } from "sonner";

interface SlaPolicy {
  id: string;
  name: string;
  priority: string;
  responseTimeHours: number;
  resolutionTimeHours: number;
  isActive: boolean;
}

const PRIORITIES = ["critical", "high", "medium", "low"];

export default function SlaSettings() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [form, setForm] = useState({ name: "", priority: "medium", responseTimeHours: 4, resolutionTimeHours: 24 });
  const [adding, setAdding] = useState(false);

  const { data: policies = [], isLoading } = useQuery<SlaPolicy[]>({
    queryKey: ["sla-policies"],
    queryFn: () => api.get("/api/tickets/sla-policies").then(r => Array.isArray(r.data) ? r.data : r.data.policies ?? []) });

  const create = useMutation({
    mutationFn: (data: typeof form) => api.post("/api/tickets/sla-policies", data).then(r => r.data),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["sla-policies"] }); setAdding(false); setForm({ name: "", priority: "medium", responseTimeHours: 4, resolutionTimeHours: 24 }); toast.success("SLA policy created"); },
    onError: () => toast.error("Failed to create SLA policy") });

  const toggle = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) => api.patch(`/api/tickets/sla-policies/${id}`, { isActive }).then(r => r.data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["sla-policies"] }),
    onError: () => toast.error("Failed to update policy") });

  const remove = useMutation({
    mutationFn: (id: string) => api.delete(`/api/tickets/sla-policies/${id}`),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["sla-policies"] }); toast.success("Policy deleted"); },
    onError: () => toast.error("Failed to delete policy") });

  return (
    <div style={{ display: "grid", gap: "1.25rem" }}>
      <div className="op-section-card">
        <div className="op-section-card__header" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <h3 className="op-section-card__title">SLA Policies</h3>
          <button style={{ height: "1.75rem", background: "var(--op-accent)", color: "#fff", border: "none", borderRadius: "4px", fontSize: "0.75rem", padding: "0 0.75rem", cursor: "pointer", fontWeight: 600, fontFamily: "inherit" }} onClick={() => setAdding(true)}>Add policy</button>
        </div>
        {adding && (
          <div className="op-section-card__body" style={{ borderBottom: "1px solid var(--op-border)", background: "var(--op-bg-muted)" }}>
            <form onSubmit={e => { e.preventDefault(); create.mutate(form); }} style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr auto", gap: "0.75rem", alignItems: "end" }}>
              <div style={{ margin: 0 }}>
                <label className="op-form-label">{t("common.name", "Name")}</label>
                <input className="op-input" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} required placeholder="e.g. Standard" />
              </div>
              <div className="op-form-group" style={{ margin: 0 }}>
                <label className="op-form-label">{t("common.priority", "Priority")}</label>
                <select className="op-select" value={form.priority} onChange={e => setForm(f => ({ ...f, priority: e.target.value }))}>
                  {PRIORITIES.map(p => <option key={p} value={p}>{p}</option>)}
                </select>
              </div>
              <div className="op-form-group" style={{ margin: 0 }}>
                <label className="op-form-label">Response (hrs)</label>
                <input className="op-input" type="number" min={1} value={form.responseTimeHours} onChange={e => setForm(f => ({ ...f, responseTimeHours: +e.target.value }))} />
              </div>
              <div className="op-form-group" style={{ margin: 0 }}>
                <label className="op-form-label">Resolution (hrs)</label>
                <input className="op-input" type="number" min={1} value={form.resolutionTimeHours} onChange={e => setForm(f => ({ ...f, resolutionTimeHours: +e.target.value }))} />
              </div>
              <div style={{ display: "flex", gap: "0.5rem" }}>
                <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={create.isPending}>Save</button>
                <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={() => setAdding(false)}>Cancel</button>
              </div>
            </form>
          </div>
        )}
        <div className="op-section-card__body" style={{ padding: 0 }}>
          {isLoading ? <div className="op-spinner" style={{ margin: "2rem auto" }} /> : (
            <table className="op-table">
              <thead><tr><th>{t("common.name", "Name")}</th><th>{t("common.priority", "Priority")}</th><th>Response</th><th>Resolution</th><th>{t("common.status", "Status")}</th><th style={{ textAlign: "right" }}>Actions</th></tr></thead>
              <tbody>
                {policies.length === 0 && <tr><td colSpan={6} style={{ textAlign: "center", color: "var(--op-text-muted)", padding: "2rem" }}>No SLA policies yet</td></tr>}
                {policies.map(p => (
                  <tr key={p.id}>
                    <td style={{ fontWeight: 500 }}>{p.name}</td>
                    <td><span className="op-badge">{p.priority}</span></td>
                    <td>{p.responseTimeHours}h</td>
                    <td>{p.resolutionTimeHours}h</td>
                    <td>
                      <span className={`op-badge ${p.isActive ? "op-badge-green" : "op-badge-neutral"}`}>{p.isActive ? "Active" : "Inactive"}</span>
                    </td>
                    <td style={{ textAlign: "right" }}>
                      <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => toggle.mutate({ id: p.id, isActive: !p.isActive })}>{p.isActive ? "Disable" : "Enable"}</button>
                      <button className="op-btn op-btn--ghost op-btn--sm" style={{ color: "var(--op-danger-500)" }} onClick={() => confirm("Delete this policy?") && remove.mutate(p.id)}>Delete</button>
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

