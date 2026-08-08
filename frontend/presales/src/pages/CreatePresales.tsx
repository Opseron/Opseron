import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { FormField } from "@shared/components/forms/FormField";
import { useCreatePresale } from "../hooks";

export default function CreatePresales() {
  const { t: _t } = useTranslation();
  const navigate = useNavigate();
  const createPresale = useCreatePresale();
  const [form, setForm] = useState({
    title: "", customerName: "", description: "", expectedCloseDate: "",
  });

  const set = (field: string) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setForm(prev => ({ ...prev, [field]: e.target.value }));

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const result = await createPresale.mutateAsync(form) as { presale?: { id?: string }; id?: string } | undefined;
    const presaleId = result?.presale?.id ?? result?.id;
    navigate(presaleId ? `/presales/${presaleId}` : "/presales");
  }

  return (
    <div className="op-page" style={{ maxWidth: "48rem" }}>
      <div className="op-page-header"><h1 className="op-page-title">New Presales Request</h1></div>
      <div className="op-section-card">
        <div className="card-body">
          <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: "var(--op-space-5)" }}>
            <FormField label="Request title" required>
              <input className="op-input" value={form.title} onChange={set("title")} placeholder="e.g. Network refresh for Acme Corp" required />
            </FormField>
            <div className="grid-2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "var(--op-space-4)" }}>
              <FormField label="Customer name" required>
                <input className="op-input" value={form.customerName} onChange={set("customerName")} placeholder="Acme Corp" required />
              </FormField>
              <FormField label="Expected close date">
                <input className="op-input" type="date" value={form.expectedCloseDate} onChange={set("expectedCloseDate")} />
              </FormField>
            </div>
            <FormField label="Technical requirements">
              <textarea className="op-input" rows={5} value={form.description} onChange={set("description")} placeholder="Describe the technical requirements…" />
            </FormField>
            <div style={{ display: "flex", gap: "var(--op-space-3)", justifyContent: "flex-end" }}>
              <button type="button" className="op-btn op-btn--secondary" onClick={() => navigate("/presales")}>Cancel</button>
              <button type="submit" className="op-btn op-btn--primary" disabled={createPresale.isPending}>
                {createPresale.isPending ? "Creating…" : "Create request"}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}

