import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import api from "@shared/lib/apiClient";
import { toast } from "sonner";
import { useTranslation } from "react-i18next";

interface FinanceConfig {
  fiscalYearStart: string;
  defaultCurrency: string;
  taxRate: number;
  taxName: string;
  invoicePrefix: string;
  paymentTermsDays: number;
  enableMultiCurrency: boolean;
}

const CURRENCIES = ["USD", "EUR", "GBP", "CAD", "AUD", "JPY", "CHF", "INR", "BRL", "MXN"];
const MONTHS = [
  { value: "01", label: "January" }, { value: "02", label: "February" },
  { value: "03", label: "March" },   { value: "04", label: "April" },
  { value: "05", label: "May" },     { value: "06", label: "June" },
  { value: "07", label: "July" },    { value: "08", label: "August" },
  { value: "09", label: "September" },{ value: "10", label: "October" },
  { value: "11", label: "November" },{ value: "12", label: "December" },
];

function Field({ key: _key, label, children }: { key: string; label: string; children: React.ReactNode }) {
  return (
    <div className="op-form-field" style={{ marginBottom: "1rem" }}>
      <label className="op-form-field__label">{label}</label>
      {children}
    </div>
  );
}

export default function SettingsFinance() {
  const { t } = useTranslation();
  const qc = useQueryClient();

  const { data: configData, isLoading } = useQuery<{ value?: FinanceConfig }>({
    queryKey: ["config-settings", "finance"],
    queryFn: () => api.get("/api/config/settings/finance").then(r => r.data ?? {}) });
  
  const config = React.useMemo(() => (configData?.value ?? {}) as FinanceConfig, [configData]);

  const [form, setForm] = useState<FinanceConfig>({
    fiscalYearStart: config.fiscalYearStart ?? "01-01",
    defaultCurrency: config.defaultCurrency ?? "USD",
    taxRate: config.taxRate ?? 0,
    taxName: config.taxName ?? "VAT",
    invoicePrefix: config.invoicePrefix ?? "INV-",
    paymentTermsDays: config.paymentTermsDays ?? 30,
    enableMultiCurrency: config.enableMultiCurrency ?? false });

  React.useEffect(() => { if (config) setForm(config); }, [config]);

  const save = useMutation({
    mutationFn: () => api.put("/api/config/settings/finance", { value: form }).then(r => r.data),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["config-settings", "finance"] }); toast.success("Finance settings saved"); },
    onError: () => toast.error("Failed to save finance settings") });

  if (isLoading) return <div className="op-spinner op-spinner--md" style={{ margin: "4rem auto" }} />;

  return (
    <div>
      <div className="op-section-card">
        <div className="op-section-card__header">
          <h3 className="op-section-card__title">Fiscal Year</h3>
          <p className="op-section-card__desc">Configure your organisation&apos;s fiscal year start</p>
        </div>
        <div className="op-section-card__body">
          <Field key="fiscalYearStart" label="Fiscal year starts in">
            <select className="op-select" value={(form.fiscalYearStart ?? "01-01").slice(0, 2)}
              onChange={e => setForm(f => ({ ...f, fiscalYearStart: `${e.target.value}-01` }))}>
              {MONTHS.map(m => <option key={m.value} value={m.value}>{m.label}</option>)}
            </select>
          </Field>
        </div>
      </div>

      <div className="op-section-card">
        <div className="op-section-card__header">
          <h3 className="op-section-card__title">Currency</h3>
          <p className="op-section-card__desc">Default currency for invoices and reports</p>
        </div>
        <div className="op-section-card__body">
          <div className="op-form-grid op-grid--2">
            <Field key="defaultCurrency" label="Default currency">
              <select className="op-select" value={form.defaultCurrency}
                onChange={e => setForm(f => ({ ...f, defaultCurrency: e.target.value }))}>
                {CURRENCIES.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            </Field>
            <div className="op-form-field">
              <label className="op-form-field__label">Multi-currency</label>
              <label style={{ display: "flex", alignItems: "center", gap: "0.5rem", cursor: "pointer", fontSize: "0.8125rem" }}>
                <input type="checkbox" checked={form.enableMultiCurrency}
                  onChange={e => setForm(f => ({ ...f, enableMultiCurrency: e.target.checked }))} />
                Enable multi-currency support
              </label>
            </div>
          </div>
        </div>
      </div>

      <div className="op-section-card">
        <div className="op-section-card__header">
          <h3 className="op-section-card__title">Tax Settings</h3>
          <p className="op-section-card__desc">Default tax rate applied to invoices</p>
        </div>
        <div className="op-section-card__body">
          <div className="op-form-grid op-grid--2">
            <Field key="taxName" label="Tax name">
              <input className="op-input" value={form.taxName}
                onChange={e => setForm(f => ({ ...f, taxName: e.target.value }))} placeholder="e.g. VAT, GST, Sales Tax" />
            </Field>
            <Field key="taxRate" label="Default tax rate (%)">
              <input className="op-input" type="number" min={0} max={100} step={0.01} value={form.taxRate}
                onChange={e => setForm(f => ({ ...f, taxRate: parseFloat(e.target.value) || 0 }))} />
            </Field>
          </div>
        </div>
      </div>

      <div className="op-section-card">
        <div className="op-section-card__header">
          <h3 className="op-section-card__title">Invoicing</h3>
          <p className="op-section-card__desc">Invoice numbering and payment terms</p>
        </div>
        <div className="op-section-card__body">
          <div className="op-form-grid op-grid--2">
            <Field key="invoicePrefix" label="Invoice number prefix">
              <input className="op-input" value={form.invoicePrefix}
                onChange={e => setForm(f => ({ ...f, invoicePrefix: e.target.value }))} placeholder="e.g. INV-" />
            </Field>
            <Field key="paymentTermsDays" label="Default payment terms (days)">
              <input className="op-input" type="number" min={0} value={form.paymentTermsDays}
                onChange={e => setForm(f => ({ ...f, paymentTermsDays: parseInt(e.target.value) || 0 }))} />
            </Field>
          </div>
        </div>
      </div>

      <div style={{ display: "flex", justifyContent: "flex-end" }}>
        <button className="op-btn op-btn--primary" onClick={() => save.mutate()} disabled={save.isPending}>
          {save.isPending ? t("actions.saving", "Saving…") : t("actions.save", "Save changes")}
        </button>
      </div>
    </div>
  );
}