import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { FormField } from "@shared/components/forms/FormField";
import { useCreateTicket, useUsers } from "../hooks";
import { useTicketTemplates } from "@workspace/api-client-react";
import { toast } from "sonner";

interface TicketTemplate {
  id: string;
  name: string;
  title: string;
  description: string;
  priority: string;
  type: string;
  category?: string;
}

const EMPTY_FORM = {
  title: "", description: "", priority: "medium", type: "incident",
  category: "", assignedToId: "", templateId: "",
};

export default function CreateTicket() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const createTicket = useCreateTicket();
  const { data: usersData } = useUsers();
  const users: Record<string, unknown>[] = Array.isArray(usersData) ? usersData as Record<string, unknown>[] : ((usersData as { items?: Record<string, unknown>[]; users?: Record<string, unknown>[] } | undefined)?.items ?? (usersData as { users?: Record<string, unknown>[] } | undefined)?.users ?? (usersData as { data?: Record<string, unknown>[] } | undefined)?.data ?? []);

  const { data: rawTemplates } = useTicketTemplates();
  const templates: TicketTemplate[] = Array.isArray(rawTemplates) ? (rawTemplates as TicketTemplate[]) : [];

  const [form, setForm] = useState(EMPTY_FORM);

  const set = (field: string) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
      setForm(p => ({ ...p, [field]: e.target.value }));

  function applyTemplate(templateId: string) {
    const tmpl = templates.find(t => t.id === templateId);
    if (!tmpl) { setForm(f => ({ ...f, templateId: "" })); return; }
    setForm(f => ({
      ...f,
      templateId,
      title: tmpl.title,
      description: tmpl.description,
      priority: tmpl.priority,
      type: tmpl.type,
      category: tmpl.category ?? "",
    }));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const payload: Record<string, unknown> = {
      title: form.title,
      description: form.description,
      priority: form.priority,
      type: form.type,
    };
    if (form.category.trim()) payload.category = form.category.trim();
    if (form.assignedToId) payload.assignedToId = form.assignedToId;
    try {
      const result = await createTicket.mutateAsync(payload) as { ticket?: { id?: string }; id?: string } | undefined;
      const newId = result?.ticket?.id ?? result?.id;
      navigate(newId ? `/tickets/list/${newId}` : "/tickets/list");
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to create ticket";
      toast.error(msg);
    }
  }

  const PRIORITY_COLORS: Record<string, string> = {
    low: "var(--op-muted)", medium: "var(--op-info)", high: "var(--op-warning)", critical: "var(--op-danger)",
  };

  return (
    <div className="op-page" style={{ maxWidth: "52rem" }}>
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">{t("tickets.create", "New Ticket")}</h1>
          <p className="op-page-subtitle">Fill in the details below to open a new support ticket</p>
        </div>
        <div className="op-header-actions">
          <button className="op-btn op-btn--ghost" onClick={() => navigate("/tickets/list")}>← Back</button>
        </div>
      </div>

      <div className="op-section-card">
        <div className="card-body">
          <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>

            {/* Template picker */}
            {templates.length > 0 && (
              <div className="op-section-card" style={{ padding: "0.75rem 1rem", background: "var(--op-bg)", border: "1px solid var(--op-border)" }}>
                <div style={{ fontSize: "0.8125rem", fontWeight: 600, marginBottom: "0.5rem", color: "var(--op-secondary)" }}>
                  Quick start from template
                </div>
                <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
                  {templates.slice(0, 6).map(tmpl => (
                    <button
                      key={tmpl.id}
                      type="button"
                      onClick={() => applyTemplate(tmpl.id)}
                      className="op-btn op-btn--sm"
                      style={{
                        background: form.templateId === tmpl.id ? "var(--op-accent)" : "var(--op-surface)",
                        color: form.templateId === tmpl.id ? "#fff" : "var(--op-text)",
                        border: `1px solid ${form.templateId === tmpl.id ? "var(--op-accent)" : "var(--op-border)"}`,
                      }}
                    >
                      {tmpl.name}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <FormField label={t("common.title", "Subject")} required>
              <input
                className="op-input"
                value={form.title}
                onChange={set("title")}
                placeholder={t("tickets.subjectPlaceholder", "Brief description of the issue")}
                required
              />
            </FormField>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1rem" }}>
              <FormField label={t("common.priority", "Priority")} required>
                <div style={{ position: "relative" }}>
                  <select className="op-input" value={form.priority} onChange={set("priority")}>
                    {["low","medium","high","critical"].map(p => <option key={p} value={p}>{p.charAt(0).toUpperCase() + p.slice(1)}</option>)}
                  </select>
                  <span style={{
                    position: "absolute", right: "2.5rem", top: "50%", transform: "translateY(-50%)",
                    width: 8, height: 8, borderRadius: "50%",
                    background: PRIORITY_COLORS[form.priority] ?? "var(--op-muted)",
                    pointerEvents: "none",
                  }} />
                </div>
              </FormField>

              <FormField label={t("common.type", "Type")} required>
                <select className="op-input" value={form.type} onChange={set("type")}>
                  {["incident","problem","request","question","task"].map(tp => (
                    <option key={tp} value={tp}>{tp.charAt(0).toUpperCase() + tp.slice(1)}</option>
                  ))}
                </select>
              </FormField>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1rem" }}>
              <FormField label={t("common.category", "Category")}>
                <input
                  className="op-input"
                  value={form.category}
                  onChange={set("category")}
                  placeholder="e.g. Billing, Technical, Account"
                />
              </FormField>

              <FormField label={t("tickets.assignTo", "Assign to")}>
                <select className="op-input" value={form.assignedToId} onChange={set("assignedToId")}>
                  <option value="">Unassigned</option>
                  {users.map(u => (
                    <option key={String(u.id ?? u.userId)} value={String(u.id ?? u.userId)}>
                      {`${u.firstName ?? ""} ${u.lastName ?? ""}`.trim() || String(u.email ?? "Unknown")}
                    </option>
                  ))}
                </select>
              </FormField>
            </div>

            <FormField label={t("common.description", "Description")} required>
              <textarea
                className="op-input"
                rows={7}
                value={form.description}
                onChange={set("description")}
                placeholder={t("tickets.descriptionPlaceholder", "Detailed description of the issue, steps to reproduce, expected vs actual behavior…")}
                required
              />
            </FormField>

            <div style={{ display: "flex", gap: "0.75rem", justifyContent: "flex-end", paddingTop: "0.5rem", borderTop: "1px solid var(--op-border)" }}>
              <button type="button" className="op-btn op-btn--secondary" onClick={() => navigate("/tickets/list")}>
                {t("actions.cancel", "Cancel")}
              </button>
              <button type="submit" className="op-btn op-btn--primary" disabled={createTicket.isPending || !form.title.trim() || !form.description.trim()}>
                {createTicket.isPending ? t("actions.saving", "Creating…") : t("tickets.createTicket", "Create Ticket")}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
