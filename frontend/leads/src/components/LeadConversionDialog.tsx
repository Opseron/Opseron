import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { X } from "lucide-react";
import { useConvertLead } from "../hooks";

export function LeadConversionDialog({ leadId, companyName, estimatedValue, onClose, onConverted }: {
  leadId: string;
  companyName: string;
  estimatedValue?: string | number | null;
  onClose: () => void;
  onConverted: () => void;
}) {
  const { t } = useTranslation();
  const [form, setForm] = useState({
    opportunityName: `${companyName} - Opportunity`,
    stage: "prospect",
    estimatedValue: String(estimatedValue ?? ""),
    probability: "10",
    closeDate: "",
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const convertLeadMutation = useConvertLead();

  async function handleSubmit(e: React.SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      await convertLeadMutation.mutateAsync({ id: leadId, ...form });
      onConverted();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : t("leads.conversionFailed", "Conversion failed");
      setError(msg);
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <div className="op-backdrop" onClick={onClose} />
      <aside className="op-side-panel" role="dialog" aria-label={t("leads.convertLead", "Convert Lead to Opportunity")}>
        <div className="op-side-panel__header">
          <div className="op-flex-between op-mb-3">
            <h2 style={{ fontSize: 16, fontWeight: 700, margin: 0 }}>{t("leads.convertLead", "Convert Lead to Opportunity")}</h2>
            <button onClick={onClose} aria-label={t("common.close", "Close")} className="op-btn--icon op-btn--ghost">
              <X size={16} />
            </button>
          </div>
        </div>
        <div className="op-side-panel__body">
          {error && <div className="op-alert op-alert--danger op-mb-3">{error}</div>}
          <form id="convert-form" onSubmit={handleSubmit}>
            <div style={{ display: "flex", flexDirection: "column", gap: "var(--op-space-4)" }}>
              <div className="op-form-group">
                <label className="op-form-label">{t("leads.opportunityName", "Opportunity Name")}</label>
                <input className="op-input" value={form.opportunityName}
                  onChange={e => setForm(p => ({ ...p, opportunityName: e.target.value }))} required />
              </div>
              <div className="op-form-group">
                <label className="op-form-label">{t("common.stage", "Stage")}</label>
                <select className="op-input" value={form.stage}
                  onChange={e => setForm(p => ({ ...p, stage: e.target.value }))}>
                  {["prospect", "qualification", "proposal", "negotiation"].map(s => (
                    <option key={s} value={s}>{s.charAt(0).toUpperCase() + s.slice(1)}</option>
                  ))}
                </select>
              </div>
              <div className="op-form-group">
                <label className="op-form-label">{t("leads.probability", "Probability (%)")}</label>
                <input className="op-input" type="number" min={0} max={100}
                  value={form.probability}
                  onChange={e => setForm(p => ({ ...p, probability: e.target.value }))} />
              </div>
              <div className="op-form-group">
                <label className="op-form-label">{t("common.estimatedValue", "Estimated Value")}</label>
                <input className="op-input" type="number" min={0}
                  value={form.estimatedValue}
                  onChange={e => setForm(p => ({ ...p, estimatedValue: e.target.value }))} />
              </div>
              <div className="op-form-group">
                <label className="op-form-label">{t("common.expectedCloseDate", "Expected Close Date")}</label>
                <input className="op-input" type="date"
                  value={form.closeDate}
                  onChange={e => setForm(p => ({ ...p, closeDate: e.target.value }))} />
              </div>
            </div>
          </form>
        </div>
        <div className="op-side-panel__footer">
          <div style={{ display: "flex", gap: "var(--op-space-3)", justifyContent: "flex-end" }}>
            <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={onClose}>{t("common.cancel", "Cancel")}</button>
            <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={loading} form="convert-form">
              {loading ? t("leads.converting", "Converting…") : t("leads.convertToOpportunity", "Convert to Opportunity")}
            </button>
          </div>
        </div>
      </aside>
    </>
  );
}
