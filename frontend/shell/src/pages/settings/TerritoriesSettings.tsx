import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import api from "@shared/lib/apiClient";
import { toast } from "sonner";

interface Territory {
  id: string;
  name: string;
  description?: string;
  region?: string;
  createdAt: string;
}

export default function TerritoriesSettings() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [form, setForm] = useState({ name: "", description: "", region: "" });
  const [adding, setAdding] = useState(false);

  const { data: territories = [], isLoading } = useQuery<Territory[]>({
    queryKey: ["territories"],
    queryFn: () => api.get("/api/leads/territories").then(r => Array.isArray(r.data) ? r.data : r.data.territories ?? []) });

  const create = useMutation({
    mutationFn: (data: typeof form) => api.post("/api/leads/territories", data).then(r => r.data),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["territories"] }); setAdding(false); setForm({ name: "", description: "", region: "" }); toast.success("Territory created"); },
    onError: () => toast.error("Failed to create territory") });

  const remove = useMutation({
    mutationFn: (id: string) => api.delete(`/api/leads/territories/${id}`),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["territories"] }); toast.success("Territory deleted"); },
    onError: () => toast.error("Failed to delete territory") });

  return (
    <div style={{ display: "grid", gap: "1.25rem" }}>
      <div className="op-section-card">
        <div className="op-section-card__header" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <h3 className="op-section-card__title">Territories</h3>
          <button style={{ height: "1.75rem", background: "var(--op-accent)", color: "#fff", border: "none", borderRadius: "4px", fontSize: "0.75rem", padding: "0 0.75rem", cursor: "pointer", fontWeight: 600, fontFamily: "inherit" }} onClick={() => setAdding(true)}>Add territory</button>
        </div>
        {adding && (
          <div className="op-section-card__body" style={{ borderBottom: "1px solid var(--op-border)", background: "var(--op-bg-muted)" }}>
            <form onSubmit={e => { e.preventDefault(); create.mutate(form); }} style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr auto", gap: "0.75rem", alignItems: "end" }}>
              <div style={{ margin: 0 }}>
                <label className="op-form-label">{t("common.name", "Name")}</label>
                <input className="op-input" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} required placeholder="e.g. EMEA" />
              </div>
              <div className="op-form-group" style={{ margin: 0 }}>
                <label className="op-form-label">Region</label>
                <input className="op-input" value={form.region} onChange={e => setForm(f => ({ ...f, region: e.target.value }))} placeholder="e.g. Europe" />
              </div>
              <div className="op-form-group" style={{ margin: 0 }}>
                <label className="op-form-label">Description</label>
                <input className="op-input" value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} placeholder="Optional" />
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
              <thead><tr><th>{t("common.name", "Name")}</th><th>Region</th><th>Description</th><th>Created</th><th style={{ textAlign: "right" }}>Actions</th></tr></thead>
              <tbody>
                {territories.length === 0 && <tr><td colSpan={5} style={{ textAlign: "center", color: "var(--op-text-muted)", padding: "2rem" }}>No territories yet</td></tr>}
                {territories.map(t => (
                  <tr key={t.id}>
                    <td style={{ fontWeight: 500 }}>{t.name}</td>
                    <td>{t.region ?? "—"}</td>
                    <td style={{ color: "var(--op-text-muted)", fontSize: "0.8125rem" }}>{t.description ?? "—"}</td>
                    <td style={{ color: "var(--op-text-muted)", fontSize: "0.8125rem" }}>{new Date(t.createdAt).toLocaleDateString()}</td>
                    <td style={{ textAlign: "right" }}>
                      <button className="op-btn op-btn--ghost op-btn--sm" style={{ color: "var(--op-danger-500)" }} onClick={() => confirm("Delete this territory?") && remove.mutate(t.id)}>Delete</button>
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

