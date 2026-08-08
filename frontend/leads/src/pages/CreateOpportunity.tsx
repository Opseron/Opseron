import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { FormField } from "@shared/components/forms/FormField";
import { useCreateOpportunity } from "../hooks";

const STAGES = ["prospect", "qualification", "proposal", "negotiation", "closed_won", "closed_lost"];
const CURRENCIES = ["USD", "EUR", "MAD", "GBP", "CAD", "AED"];

export default function CreateOpportunity() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const createOpportunity = useCreateOpportunity();
  const [form, setForm] = useState({
    name: "", companyName: "", stage: "prospect", currency: "USD",
    estimatedValue: "", closeDate: "", description: "",
  });
  const set = (field: string) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
      setForm(prev => ({ ...prev, [field]: e.target.value }));

  async function handleSubmit(e: React.SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = {
      name: form.name,
      companyName: form.companyName,
      stage: form.stage,
      currency: form.currency,
      estimatedValue: form.estimatedValue || undefined,
      closeDate: form.closeDate ? new Date(form.closeDate).toISOString() : undefined,
      description: form.description || undefined,
    };
    const result = await createOpportunity.mutateAsync(data) as { opportunity?: { id?: string }; id?: string } | undefined;
    const oppId = result?.opportunity?.id ?? result?.id;
    navigate(oppId ? `/leads/opportunities/${oppId}` : "/leads/opportunities");
  }

  return (
    <div className="op-create-lead">
      <div className="op-page op-create-lead__header">
        <div>
          <h1 className="op-page-title">{t("leads.newOpportunity", "New Opportunity")}</h1>
          <p className="op-page-subtitle">{t("leads.manageOpportunities", "Add a new opportunity to the pipeline.")}</p>
        </div>
      </div>
      <div className="op-section-card">
        <div className="op-section-card__body">
          <form onSubmit={handleSubmit} className="op-create-lead__form">
            <div className="op-create-lead__grid">
              <FormField label={t("leads.table.name", "Name")} required>
                <input className="op-input" value={form.name} onChange={set("name")} placeholder="Acme Expansion Deal" required />
              </FormField>
              <FormField label={t("leads.table.company", "Company")} required>
                <input className="op-input" value={form.companyName} onChange={set("companyName")} placeholder="Acme Inc." required />
              </FormField>
              <FormField label={t("leads.table.stage", "Stage")}>
                <select className="op-input" value={form.stage} onChange={set("stage")}>
                  {STAGES.map(s => <option key={s} value={s}>{s.charAt(0).toUpperCase() + s.slice(1)}</option>)}
                </select>
              </FormField>
              <FormField label={t("common.currency", "Currency")}>
                <select className="op-input" value={form.currency} onChange={set("currency")}>
                  {CURRENCIES.map(c => <option key={c} value={c}>{c}</option>)}
                </select>
              </FormField>
              <FormField label={t("leads.table.value", "Value")}>
                <input className="op-input" type="number" min="0" value={form.estimatedValue} onChange={set("estimatedValue")} placeholder="0" />
              </FormField>
              <FormField label={t("leads.table.closeDate", "Close Date")}>
                <input className="op-input" type="date" value={form.closeDate} onChange={set("closeDate")} />
              </FormField>
            </div>
            <FormField label={t("common.description", "Description")}>
              <textarea className="op-input" rows={4} value={form.description} onChange={set("description")} placeholder={t("form.enterValue", "Additional context about this opportunity…")} />
            </FormField>
            <div className="op-create-lead__actions">
              <button type="button" className="op-btn op-btn--secondary" onClick={() => navigate("/leads/opportunities")}>{t("actions.cancel", "Cancel")}</button>
              <button type="submit" className="op-btn op-btn--primary" disabled={createOpportunity.isPending}>
                {createOpportunity.isPending ? t("actions.saving", "Saving…") : t("leads.newOpportunity", "New Opportunity")}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
