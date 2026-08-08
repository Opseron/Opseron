import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Pencil, Trash2, Plus, Search, X, Check, Circle } from "lucide-react";
import { toast } from "sonner";
import {
  customFetch,
  useTicketTemplates,
  useCreateTicketTemplate,
  useUpdateTicketTemplate,
  useDeleteTicketTemplate,
  ticketsKeys,
} from "@workspace/api-client-react";

interface TicketTemplate {
  id: string;
  name: string;
  title: string;
  description: string;
  priority: "low" | "medium" | "high" | "critical";
  type: "incident" | "problem" | "request" | "question" | "task";
  category?: string;
  isActive: boolean;
  createdAt: string;
}

const PRIORITIES = ["low", "medium", "high", "critical"] as const;
const TYPES = ["incident", "problem", "request", "question", "task"] as const;

const PRIORITY_COLORS: Record<string, string> = {
  low: "var(--op-success)", medium: "var(--op-info)", high: "var(--op-warning)", critical: "var(--op-danger)",
};

const emptyForm = {
  name: "", title: "", description: "", priority: "medium" as "low" | "medium" | "high" | "critical",
  type: "incident" as "incident" | "problem" | "request" | "question" | "task", category: "", isActive: true,
};

export default function TicketTemplates() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [form, setForm] = useState(emptyForm);

  const { data: rawTemplates, isLoading } = useTicketTemplates();
  const templates: TicketTemplate[] = Array.isArray(rawTemplates) ? (rawTemplates as TicketTemplate[]) : [];

  const createMutation = useCreateTicketTemplate({
    onSuccess: () => { qc.invalidateQueries({ queryKey: ticketsKeys.templates() }); resetForm(); toast.success(t("ticketTemplates.created", "Template created")); },
    onError: () => toast.error(t("ticketTemplates.createError", "Failed to create template")),
  });

  const updateMutation = useUpdateTicketTemplate({
    onSuccess: () => { qc.invalidateQueries({ queryKey: ticketsKeys.templates() }); resetForm(); toast.success(t("ticketTemplates.updated", "Template updated")); },
    onError: () => toast.error(t("ticketTemplates.updateError", "Failed to update template")),
  });

  const deleteMutation = useDeleteTicketTemplate({
    onSuccess: () => { qc.invalidateQueries({ queryKey: ticketsKeys.templates() }); toast.success(t("ticketTemplates.deleted", "Template deleted")); },
    onError: () => toast.error(t("ticketTemplates.deleteError", "Failed to delete template")),
  });

  const toggleMutation = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      customFetch(`/api/tickets/templates/${id}`, { method: "PATCH", body: JSON.stringify({ isActive }) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ticketsKeys.templates() }),
  });

  const resetForm = () => { setShowForm(false); setEditId(null); setForm(emptyForm); };

  const startEdit = (t: TicketTemplate) => {
    setEditId(t.id);
    setForm({ name: t.name, title: t.title, description: t.description, priority: t.priority, type: t.type, category: t.category ?? "", isActive: t.isActive });
    setShowForm(true);
  };

  const handleSubmit = () => {
    const data = { name: form.name, title: form.title, description: form.description, priority: form.priority, type: form.type, category: form.category || undefined, isActive: form.isActive };
    if (editId) updateMutation.mutate({ id: editId, ...data });
    else createMutation.mutate(data);
  };

  const filtered = search
    ? templates.filter(t => t.name.toLowerCase().includes(search.toLowerCase()))
    : templates;

  const isPending = createMutation.isPending || updateMutation.isPending;

  return (
    <div className="op-page" style={{ maxWidth: "56rem" }}>
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">{t("ticketTemplates.title", "Ticket Templates")}</h1>
          <p className="op-page-subtitle">{t("ticketTemplates.subtitle", "Pre-configured templates for faster ticket creation")}</p>
        </div>
        <div className="op-header-actions">
          <button className="op-btn op-btn--primary" onClick={() => { resetForm(); setShowForm(true); }}>
            <Plus size={14} /> {t("ticketTemplates.newTemplate", "New Template")}
          </button>
        </div>
      </div>

      <div className="op-filter-bar" style={{ marginBottom: "1rem" }}>
        <div style={{ position: "relative", flex: "0 1 20rem" }}>
          <Search size={14} style={{ position: "absolute", left: "0.75rem", top: "50%", transform: "translateY(-50%)", color: "var(--op-muted)" }} />
          <input className="op-input" style={{ paddingLeft: "2rem" }} placeholder={t("ticketTemplates.search", "Search templates...")} value={search} onChange={e => setSearch(e.target.value)} />
          {search && <button onClick={() => setSearch("")} style={{ position: "absolute", right: "0.5rem", top: "50%", transform: "translateY(-50%)", background: "none", border: "none", cursor: "pointer", color: "var(--op-muted)" }}><X size={14} /></button>}
        </div>
      </div>

      {showForm && (
        <div style={{ background: "var(--op-bg)", border: "1px solid var(--op-border)", borderRadius: 8, padding: "1.5rem", marginBottom: "1.5rem" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1rem" }}>
            <h2 style={{ fontSize: "1.1rem", fontWeight: 600 }}>{editId ? t("ticketTemplates.editTemplate", "Edit Template") : t("ticketTemplates.newTemplateForm", "New Template")}</h2>
            <button className="op-btn op-btn--ghost op-btn--sm" onClick={resetForm}><X size={14} /></button>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1rem", marginBottom: "1rem" }}>
            <div className="op-form-group">
              <label className="op-form-label">{t("ticketTemplates.templateName", "Name")} *</label>
              <input className="op-input" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder={t("ticketTemplates.templateNamePlaceholder", "e.g. Bug Report")} style={{ width: "100%" }} />
            </div>
            <div className="op-form-group">
              <label className="op-form-label">{t("ticketTemplates.defaultTitle", "Title")} *</label>
              <input className="op-input" value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))} placeholder={t("ticketTemplates.defaultTitlePlaceholder", "e.g. Unable to access account")} style={{ width: "100%" }} />
            </div>
          </div>

          <div className="op-form-group" style={{ marginBottom: "1rem" }}>
            <label className="op-form-label">{t("ticketTemplates.defaultDescription", "Description")}</label>
            <textarea className="op-input" value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} placeholder={t("ticketTemplates.defaultDescriptionPlaceholder", "Describe the issue in detail...")} rows={3} style={{ width: "100%", resize: "vertical" }} />
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "1rem", marginBottom: "1.5rem" }}>
            <div className="op-form-group">
              <label className="op-form-label">{t("ticketTemplates.defaultPriority", "Priority")}</label>
              <select className="op-input" value={form.priority} onChange={e => setForm(f => ({ ...f, priority: e.target.value as typeof form.priority }))} style={{ width: "100%" }}>
                {PRIORITIES.map(p => <option key={p} value={p}>{p.charAt(0).toUpperCase() + p.slice(1)}</option>)}
              </select>
            </div>
            <div className="op-form-group">
              <label className="op-form-label">{t("ticketTemplates.defaultType", "Type")}</label>
              <select className="op-input" value={form.type} onChange={e => setForm(f => ({ ...f, type: e.target.value as typeof form.type }))} style={{ width: "100%" }}>
                {TYPES.map(tp => <option key={tp} value={tp}>{tp.charAt(0).toUpperCase() + tp.slice(1)}</option>)}
              </select>
            </div>
            <div className="op-form-group">
              <label className="op-form-label">{t("ticketTemplates.category", "Category")}</label>
              <input className="op-input" value={form.category} onChange={e => setForm(f => ({ ...f, category: e.target.value }))} placeholder={t("ticketTemplates.categoryPlaceholder", "e.g. Billing")} style={{ width: "100%" }} />
            </div>
          </div>

          <div className="op-form-group" style={{ marginBottom: "1.5rem" }}>
            <label className="op-form-label" style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
              <input type="checkbox" checked={form.isActive} onChange={e => setForm(f => ({ ...f, isActive: e.target.checked }))} style={{ accentColor: "var(--op-accent)" }} />
              {t("ticketTemplates.active", "Active")}
            </label>
          </div>

          <div style={{ display: "flex", gap: 8 }}>
            <button className="op-btn op-btn--primary" onClick={handleSubmit} disabled={!form.name || !form.title || isPending}>
              {isPending ? t("actions.saving", "Saving...") : editId ? t("ticketTemplates.updateTemplate", "Update Template") : t("ticketTemplates.createTemplate", "Create Template")}
            </button>
            <button className="op-btn op-btn--secondary" onClick={resetForm}>{t("actions.cancel", "Cancel")}</button>
          </div>
        </div>
      )}

      {isLoading ? (
        <div className="op-spinner" style={{ margin: "4rem auto" }} />
      ) : filtered.length === 0 ? (
        <div style={{ textAlign: "center", padding: "4rem", color: "var(--op-muted)" }}>
          <p style={{ fontSize: "1.1rem" }}>{t("ticketTemplates.noTemplatesYet", "No templates yet")}</p>
          <p>{t("ticketTemplates.noTemplatesDesc", "Create reusable templates to speed up ticket creation.")}</p>
        </div>
      ) : (
        <div style={{ overflowX: "auto" }}>
          <table className="op-table" style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead>
              <tr style={{ borderBottom: "2px solid var(--op-border)", fontSize: "0.8125rem", color: "var(--op-muted)", textTransform: "uppercase", letterSpacing: "0.05em" }}>
                <th style={{ textAlign: "left", padding: "0.75rem 0.5rem" }}>{t("ticketTemplates.thName", "Name")}</th>
                <th style={{ textAlign: "left", padding: "0.75rem 0.5rem" }}>{t("ticketTemplates.thTitle", "Title")}</th>
                <th style={{ textAlign: "left", padding: "0.75rem 0.5rem" }}>{t("ticketTemplates.thPriority", "Priority")}</th>
                <th style={{ textAlign: "left", padding: "0.75rem 0.5rem" }}>{t("ticketTemplates.thType", "Type")}</th>
                <th style={{ textAlign: "left", padding: "0.75rem 0.5rem" }}>{t("ticketTemplates.thCategory", "Category")}</th>
                <th style={{ textAlign: "center", padding: "0.75rem 0.5rem" }}>{t("ticketTemplates.thActive", "Active")}</th>
                <th style={{ textAlign: "left", padding: "0.75rem 0.5rem" }}>{t("ticketTemplates.thCreated", "Created")}</th>
                <th style={{ textAlign: "right", padding: "0.75rem 0.5rem" }}>{t("ticketTemplates.thActions", "Actions")}</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map(tmpl => (
                <tr key={tmpl.id} style={{ borderBottom: "1px solid var(--op-border)", opacity: tmpl.isActive ? 1 : 0.55 }}>
                  <td style={{ padding: "0.75rem 0.5rem", fontWeight: 500, fontSize: "0.875rem" }}>{tmpl.name}</td>
                  <td style={{ padding: "0.75rem 0.5rem", fontSize: "0.875rem", color: "var(--op-secondary)" }}>{tmpl.title}</td>
                  <td style={{ padding: "0.75rem 0.5rem" }}>
                    <span style={{ fontSize: "0.75rem", fontWeight: 600, color: PRIORITY_COLORS[tmpl.priority], background: `${PRIORITY_COLORS[tmpl.priority]}15`, padding: "2px 8px", borderRadius: "var(--op-radius-sm)" }}>
                      {tmpl.priority}
                    </span>
                  </td>
                  <td style={{ padding: "0.75rem 0.5rem", fontSize: "0.8125rem", color: "var(--op-secondary)" }}>{tmpl.type}</td>
                  <td style={{ padding: "0.75rem 0.5rem", fontSize: "0.8125rem" }}>
                    {tmpl.category ? <span className="op-badge op-badge--gray" style={{ fontSize: "0.6875rem" }}>{tmpl.category}</span> : <span style={{ color: "var(--op-muted)" }}>—</span>}
                  </td>
                  <td style={{ padding: "0.75rem 0.5rem", textAlign: "center" }}>
                    <button
                      onClick={() => toggleMutation.mutate({ id: tmpl.id, isActive: !tmpl.isActive })}
                      style={{ background: "none", border: "none", cursor: "pointer", fontSize: "1rem", lineHeight: 1 }}
                      aria-label={tmpl.isActive ? "Deactivate" : "Activate"}
                    >
                      {tmpl.isActive
                        ? <span style={{ color: "var(--op-success)", display: "inline-flex" }}><Check size={16} /></span>
                        : <span style={{ color: "var(--op-muted)", display: "inline-flex" }}><Circle size={14} /></span>}
                    </button>
                  </td>
                  <td style={{ padding: "0.75rem 0.5rem", fontSize: "0.8125rem", color: "var(--op-muted)" }}>
                    {new Date(tmpl.createdAt).toLocaleDateString()}
                  </td>
                  <td style={{ padding: "0.75rem 0.5rem", textAlign: "right" }}>
                    <div style={{ display: "flex", gap: "0.25rem", justifyContent: "flex-end" }}>
                      <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => startEdit(tmpl)} aria-label={t("actions.edit", "Edit")}><Pencil size={14} /></button>
                      <button
                        className="op-btn op-btn--sm"
                        style={{ color: "var(--op-danger)", background: "none", border: "1px solid transparent" }}
                        onClick={() => { if (confirm(t("ticketTemplates.deleteConfirm", "Delete this template?"))) deleteMutation.mutate(tmpl.id); }}
                        aria-label={t("actions.delete", "Delete")}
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
    </div>
  );
}
