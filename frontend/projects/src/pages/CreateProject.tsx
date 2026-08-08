import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { FormField } from "@shared/components/forms/FormField";
import { useCreateProject } from "../hooks";

export default function CreateProject() {
  const { t: _t } = useTranslation();
  const navigate = useNavigate();
  const createProject = useCreateProject();
  const [form, setForm] = useState({ name: "", customerName: "", description: "", startDate: "", endDate: "" });

  const set = (field: string) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setForm(p => ({ ...p, [field]: e.target.value }));

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const result = await createProject.mutateAsync(form) as Record<string, unknown>;
    const id = (result?.project as Record<string, unknown> | undefined)?.id ?? result?.id;
    navigate(`/projects/list/${id}/overview`);
  }

  return (
    <div className="op-page" style={{ maxWidth: "48rem" }}>
      <div className="op-page-header"><h1 className="op-page-title">New Project</h1></div>
      <div className="op-section-card">
        <div className="op-section-card__body">
          <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: "var(--op-space-5)" }}>
            <FormField label="Project name" required>
              <input className="op-input" value={form.name} onChange={set("name")} placeholder="e.g. Data Center Migration – Acme" required />
            </FormField>
            <FormField label="Customer / Account" required>
              <input className="op-input" value={form.customerName} onChange={set("customerName")} placeholder="Acme Corp" required />
            </FormField>
            <div className="grid-2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "var(--op-space-4)" }}>
              <FormField label="Start date"><input className="op-input" type="date" value={form.startDate} onChange={set("startDate")} /></FormField>
              <FormField label="Target end date"><input className="op-input" type="date" value={form.endDate} onChange={set("endDate")} /></FormField>
            </div>
            <FormField label="Description">
              <textarea className="op-input" rows={4} value={form.description} onChange={set("description")} placeholder="Project scope, objectives, deliverables…" />
            </FormField>
            <div style={{ display: "flex", gap: "var(--op-space-3)", justifyContent: "flex-end" }}>
              <button type="button" className="op-btn op-btn--secondary" onClick={() => navigate("/projects/list")}>Cancel</button>
              <button type="submit" className="op-btn op-btn--primary" disabled={createProject.isPending}>
                {createProject.isPending ? "Creating…" : "Create project"}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
