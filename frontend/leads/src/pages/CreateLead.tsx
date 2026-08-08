import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { FormField } from "@shared/components/forms/FormField";
import { useCreateLead } from "../hooks";

const SOURCES = ["website","referral","partner","event","cold_call","email","social","other"];

const STATUSES = ["new", "draft", "nurturing"];

export default function CreateLead() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const createLead = useCreateLead();
  const [form, setForm] = useState({
    company: "", contactName: "", email: "", phone: "",
    source: "", notes: "", estimatedValue: "", status: "new",
  });  const set = (field: string) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
      setForm(prev => ({ ...prev, [field]: e.target.value }));

  async function handleSubmit(e: React.SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = {
      companyName: form.company,
      contactName: form.contactName,
      contactEmail: form.email || null,
      contactPhone: form.phone || null,
      source: form.source,
      notes: form.notes || null,
      estimatedValue: form.estimatedValue || null,
      status: form.status,
    };
    const result = await createLead.mutateAsync(data) as { lead?: { id?: string }; id?: string } | undefined;
    const leadId = result?.lead?.id ?? result?.id;
    navigate(leadId ? `/leads/list/${leadId}` : "/leads/list");
  }

  return (
    <div className="op-create-lead">
      <div className="op-page op-create-lead__header">
        <div>
          <h1 className="op-page-title">{t("leads.createLead", "New Lead")}</h1>
          <p className="op-page-subtitle">{t("leads.manageLeads", "Add a new inbound lead to the pipeline.")}</p>
        </div>
      </div>
      <div className="op-section-card">
        <div className="op-section-card__body">
          <form onSubmit={handleSubmit} className="op-create-lead__form">
            <div className="op-create-lead__grid">
              <FormField label={t("common.company", "Company name")} required>
                <input className="op-input" value={form.company} onChange={set("company")} placeholder="Acme Inc." required />
              </FormField>
              <FormField label={t("crm.contacts", "Contact name")}>
                <input className="op-input" value={form.contactName} onChange={set("contactName")} placeholder="Jane Smith" />
              </FormField>
              <FormField label={t("common.email", "Email")}>
                <input className="op-input" type="email" value={form.email} onChange={set("email")} placeholder="jane@acme.com" />
              </FormField>
              <FormField label={t("common.phone", "Phone")}>
                <input className="op-input" type="tel" value={form.phone} onChange={set("phone")} placeholder="+1 555 000 0000" />
              </FormField>
              <FormField label={t("leads.source", "Source")} required>
                <select className="op-input" value={form.source} onChange={set("source")} required>
                  <option value="">{t("form.selectPlaceholder", "Select source…")}</option>
                  {SOURCES.map(s => <option key={s} value={s}>{s}</option>)}
                </select>
              </FormField>
              <FormField label={t("leads.status", "Status")}>
                <select className="op-input" value={form.status} onChange={set("status")}>
                  {STATUSES.map(s => <option key={s} value={s}>{s.charAt(0).toUpperCase() + s.slice(1)}</option>)}
                </select>
              </FormField>
              <FormField label={t("common.amount", "Estimated value ($)")}>
                <input className="op-input" type="number" min="0" value={form.estimatedValue} onChange={set("estimatedValue")} placeholder="0" />
              </FormField>
            </div>
            <FormField label={t("common.notes", "Notes")}>
              <textarea className="op-input" rows={4} value={form.notes} onChange={set("notes")} placeholder={t("form.enterValue", "Additional context about this lead…")} />
            </FormField>
            <div className="op-create-lead__actions">
              <button type="button" className="op-btn op-btn--secondary" onClick={() => navigate("/leads/list")}>{t("actions.cancel", "Cancel")}</button>
              <button type="submit" className="op-btn op-btn--primary" disabled={createLead.isPending}>
                {createLead.isPending ? t("actions.saving", "Saving…") : t("leads.newLead", "New Lead")}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}