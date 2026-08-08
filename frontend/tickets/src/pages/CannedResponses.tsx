import React, { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Pencil, Trash2, Plus, Search, X, Eye, Check, Circle } from "lucide-react";
import { toast } from "sonner";
import {
  customFetch,
  useTicketCannedResponses,
  useCreateTicketCannedResponse,
  useUpdateTicketCannedResponse,
  useDeleteTicketCannedResponse,
  ticketsKeys,
} from "@workspace/api-client-react";

interface CannedResponse {
  id: string;
  name: string;
  shortcut: string;
  content: string;
  category?: string;
  isActive: boolean;
  createdAt: string;
  updatedAt?: string;
}

const EMPTY_FORM = { name: "", shortcut: "", content: "", category: "", isActive: true };

const CATEGORIES = ["General", "Billing", "Technical", "Account", "Onboarding", "Escalation"];

export default function CannedResponses() {
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [filterCategory, setFilterCategory] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [previewItem, setPreviewItem] = useState<CannedResponse | null>(null);

  const { data: rawResponses, isLoading } = useTicketCannedResponses();
  const responses: CannedResponse[] = Array.isArray(rawResponses) ? (rawResponses as CannedResponse[]) : [];

  const createMutation = useCreateTicketCannedResponse({
    onSuccess: () => { qc.invalidateQueries({ queryKey: ticketsKeys.cannedResponses() }); resetForm(); toast.success("Canned response created"); },
    onError: () => toast.error("Failed to create canned response"),
  });

  const updateMutation = useUpdateTicketCannedResponse({
    onSuccess: () => { qc.invalidateQueries({ queryKey: ticketsKeys.cannedResponses() }); resetForm(); toast.success("Updated"); },
    onError: () => toast.error("Failed to update"),
  });

  const deleteMutation = useDeleteTicketCannedResponse({
    onSuccess: () => { qc.invalidateQueries({ queryKey: ticketsKeys.cannedResponses() }); toast.success("Deleted"); },
    onError: () => toast.error("Failed to delete"),
  });

  const toggleMutation = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      customFetch(`/api/tickets/canned-responses/${id}`, { method: "PATCH", body: JSON.stringify({ isActive }) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ticketsKeys.cannedResponses() }),
  });

  function resetForm() { setShowForm(false); setEditId(null); setForm(EMPTY_FORM); }

  function startEdit(r: CannedResponse) {
    setEditId(r.id);
    setForm({ name: r.name, shortcut: r.shortcut, content: r.content, category: r.category ?? "", isActive: r.isActive });
    setShowForm(true);
  }

  function handleSubmit() {
    const data = { name: form.name, shortcut: form.shortcut, content: form.content, category: form.category || undefined, isActive: form.isActive };
    if (editId) updateMutation.mutate({ id: editId, ...data });
    else createMutation.mutate(data);
  }

  let filtered = responses;
  if (search) {
    const q = search.toLowerCase();
    filtered = filtered.filter(r =>
      (r.name ?? "").toLowerCase().includes(q) || (r.shortcut ?? "").toLowerCase().includes(q)
    );
  }
  if (filterCategory) filtered = filtered.filter(r => r.category === filterCategory);

  const isPending = createMutation.isPending || updateMutation.isPending;

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">Canned Responses</h1>
          <p className="op-page-subtitle">Reusable reply templates for faster, consistent support</p>
        </div>
        <div className="op-header-actions">
          <button className="op-btn op-btn--primary" onClick={() => { resetForm(); setShowForm(true); }}>
            <Plus size={14} /> New Response
          </button>
        </div>
      </div>

      {showForm && (
        <div style={{ background: "var(--op-bg)", border: "1px solid var(--op-border)", borderRadius: 8, padding: "1.5rem", marginBottom: "1.5rem" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1rem" }}>
            <h2 style={{ fontSize: "1.1rem", fontWeight: 600 }}>{editId ? "Edit Canned Response" : "New Canned Response"}</h2>
            <button className="op-btn op-btn--ghost op-btn--sm" onClick={resetForm}><X size={14} /></button>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "1rem", marginBottom: "1rem" }}>
            <div className="op-form-group">
              <label className="op-form-label">Name *</label>
              <input className="op-input" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="e.g. Welcome message" style={{ width: "100%" }} />
            </div>
            <div className="op-form-group">
              <label className="op-form-label">Shortcut *</label>
              <div style={{ position: "relative" }}>
                <span style={{ position: "absolute", left: "0.75rem", top: "50%", transform: "translateY(-50%)", color: "var(--op-muted)", fontSize: "0.8125rem" }}>/</span>
                <input className="op-input" style={{ paddingLeft: "1.5rem", width: "100%" }} value={form.shortcut}
                  onChange={e => setForm(f => ({ ...f, shortcut: e.target.value.replace(/\s/g, "_").toLowerCase() }))}
                  placeholder="welcome" />
              </div>
            </div>
            <div className="op-form-group">
              <label className="op-form-label">Category</label>
              <select className="op-input" value={form.category} onChange={e => setForm(f => ({ ...f, category: e.target.value }))} style={{ width: "100%" }}>
                <option value="">No category</option>
                {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
          </div>

          <div className="op-form-group" style={{ marginBottom: "1rem" }}>
            <label className="op-form-label">Content *</label>
            <textarea className="op-input" rows={5} value={form.content}
              onChange={e => setForm(f => ({ ...f, content: e.target.value }))}
              placeholder="Write the response content here. Use {{customer_name}}, {{ticket_number}}, {{agent_name}} as placeholders."
              style={{ width: "100%", resize: "vertical" }} />
            <div style={{ fontSize: "0.6875rem", color: "var(--op-muted)", marginTop: "0.25rem" }}>
              Available variables: <code>{"{{customer_name}}"}</code> <code>{"{{ticket_number}}"}</code> <code>{"{{agent_name}}"}</code>
            </div>
          </div>

          <div className="op-form-group" style={{ marginBottom: "1.5rem" }}>
            <label className="op-form-label" style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
              <input type="checkbox" checked={form.isActive} onChange={e => setForm(f => ({ ...f, isActive: e.target.checked }))} style={{ accentColor: "var(--op-accent)" }} />
              Active
            </label>
          </div>

          <div style={{ display: "flex", gap: "0.75rem" }}>
            <button className="op-btn op-btn--primary" onClick={handleSubmit} disabled={!form.name || !form.shortcut || !form.content || isPending}>
              {isPending ? "Saving\u2026" : editId ? "Update" : "Create"}
            </button>
            <button className="op-btn op-btn--secondary" onClick={resetForm}>Cancel</button>
          </div>
        </div>
      )}

      <div className="op-filter-bar" style={{ marginBottom: "1rem" }}>
        <div style={{ position: "relative", flex: "0 1 20rem" }}>
          <Search size={14} style={{ position: "absolute", left: "0.75rem", top: "50%", transform: "translateY(-50%)", color: "var(--op-muted)" }} />
          <input className="op-input" style={{ paddingLeft: "2rem", width: "100%" }} placeholder="Search by name or shortcut\u2026"
            value={search} onChange={e => setSearch(e.target.value)} />
          {search && <button onClick={() => setSearch("")} style={{ position: "absolute", right: "0.5rem", top: "50%", transform: "translateY(-50%)", background: "none", border: "none", cursor: "pointer", color: "var(--op-muted)" }}><X size={14} /></button>}
        </div>
        <select className="op-input" style={{ width: "10rem" }} value={filterCategory} onChange={e => setFilterCategory(e.target.value)}>
          <option value="">All Categories</option>
          {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
        </select>
        {(search || filterCategory) && (
          <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => { setSearch(""); setFilterCategory(""); }}>Clear</button>
        )}
      </div>

      {isLoading ? (
        <div className="op-spinner" style={{ margin: "4rem auto" }} />
      ) : filtered.length === 0 ? (
        <div style={{ textAlign: "center", padding: "4rem", color: "var(--op-muted)" }}>
          <p style={{ fontSize: "1.1rem" }}>{responses.length === 0 ? "No canned responses yet" : "No responses match your filters"}</p>
          <p>Create reusable reply templates to speed up your support workflow.</p>
        </div>
      ) : (
        <div style={{ overflowX: "auto" }}>
          <table className="op-table" style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead>
              <tr style={{ borderBottom: "2px solid var(--op-border)", fontSize: "0.8125rem", color: "var(--op-muted)", textTransform: "uppercase", letterSpacing: "0.05em" }}>
                <th style={{ textAlign: "left", padding: "0.75rem 0.5rem" }}>Name</th>
                <th style={{ textAlign: "left", padding: "0.75rem 0.5rem" }}>Shortcut</th>
                <th style={{ textAlign: "left", padding: "0.75rem 0.5rem" }}>Category</th>
                <th style={{ textAlign: "center", padding: "0.75rem 0.5rem" }}>Active</th>
                <th style={{ textAlign: "left", padding: "0.75rem 0.5rem" }}>Updated</th>
                <th style={{ textAlign: "right", padding: "0.75rem 0.5rem" }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map(r => (
                <tr key={r.id} style={{ borderBottom: "1px solid var(--op-border)", opacity: r.isActive ? 1 : 0.55 }}>
                  <td style={{ padding: "0.75rem 0.5rem", fontWeight: 500, fontSize: "0.875rem" }}>{r.name}</td>
                  <td style={{ padding: "0.75rem 0.5rem" }}>
                    <code style={{ fontSize: "0.75rem", background: "var(--op-bg)", padding: "2px 6px", borderRadius: "var(--op-radius-sm)", color: "var(--op-accent)" }}>/{r.shortcut}</code>
                  </td>
                  <td style={{ padding: "0.75rem 0.5rem", fontSize: "0.8125rem" }}>
                    {r.category ? <span className="op-badge op-badge--gray" style={{ fontSize: "0.6875rem" }}>{r.category}</span> : <span style={{ color: "var(--op-muted)" }}>—</span>}
                  </td>
                  <td style={{ padding: "0.75rem 0.5rem", textAlign: "center" }}>
                    <button
                      onClick={() => toggleMutation.mutate({ id: r.id, isActive: !r.isActive })}
                      style={{ background: "none", border: "none", cursor: "pointer", fontSize: "1rem", lineHeight: 1 }}
                      aria-label={r.isActive ? "Deactivate" : "Activate"}
                    >
                      {r.isActive ? <span style={{ color: "var(--op-success)", display: "inline-flex" }}><Check size={16} /></span> : <span style={{ color: "var(--op-muted)", display: "inline-flex" }}><Circle size={14} /></span>}
                    </button>
                  </td>
                  <td style={{ padding: "0.75rem 0.5rem", fontSize: "0.8125rem", color: "var(--op-muted)" }}>
                    {new Date(r.updatedAt ?? r.createdAt).toLocaleDateString()}
                  </td>
                  <td style={{ padding: "0.75rem 0.5rem", textAlign: "right" }}>
                    <div style={{ display: "flex", gap: "0.25rem", justifyContent: "flex-end" }}>
                      <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => setPreviewItem(r)} aria-label="Preview"><Eye size={14} /></button>
                      <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => startEdit(r)} aria-label="Edit"><Pencil size={14} /></button>
                      <button
                        className="op-btn op-btn--sm"
                        style={{ color: "var(--op-danger)", background: "none", border: "1px solid transparent" }}
                        onClick={() => { if (confirm("Delete this canned response?")) deleteMutation.mutate(r.id); }}
                        aria-label="Delete"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {previewItem && (
        <div style={{ position: "fixed", inset: 0, zIndex: 1000, display: "flex", alignItems: "center", justifyContent: "center", background: "rgba(0,0,0,0.4)" }} onClick={() => setPreviewItem(null)}>
          <div className="op-card" style={{ maxWidth: "40rem", width: "90%", maxHeight: "80vh", overflow: "auto" }} onClick={e => e.stopPropagation()}>
            <div className="op-card__header" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div>
                <span style={{ fontWeight: 600, fontSize: "0.9375rem" }}>{previewItem.name}</span>
                <code style={{ marginLeft: "0.5rem", fontSize: "0.75rem", background: "var(--op-bg)", padding: "2px 6px", borderRadius: "var(--op-radius-sm)", color: "var(--op-accent)" }}>/{previewItem.shortcut}</code>
              </div>
              <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => setPreviewItem(null)}><X size={14} /></button>
            </div>
            <div className="op-card__body">
              <div style={{ whiteSpace: "pre-wrap", fontSize: "0.875rem", lineHeight: 1.6, color: "var(--op-text)" }}>
                {previewItem.content}
              </div>
              {previewItem.category && (
                <div style={{ marginTop: "1rem", paddingTop: "0.75rem", borderTop: "1px solid var(--op-border)", fontSize: "0.8125rem", color: "var(--op-muted)" }}>
                  Category: <span className="op-badge op-badge--gray" style={{ fontSize: "0.6875rem" }}>{previewItem.category}</span>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
