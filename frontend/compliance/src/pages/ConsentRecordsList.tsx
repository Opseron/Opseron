import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import {
  useListConsentRecords,
  getListConsentRecordsQueryKey,
  useCreateConsentRecord,
} from "@workspace/api-client-react";
import type { ConsentRecord } from "@workspace/api-client-react";
import { DataTable } from "@shared/components/data/DataTable";
import type { Column } from "@shared/components/data/DataTable";

const EMPTY_FORM = { userId: "", purpose: "", consentGiven: true };

export default function ConsentRecordsList() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { data: records, isLoading } = useListConsentRecords();
  const createRecord = useCreateConsentRecord({
    onSuccess: () => qc.invalidateQueries({ queryKey: getListConsentRecordsQueryKey() }),
  });

  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);

  const columns: Column<ConsentRecord>[] = [
    { key: "userId", header: t("compliance.fields.userId", "User ID") },
    { key: "purpose", header: t("compliance.fields.purpose", "Purpose") },
{
        key: "consentGiven",
        header: t("compliance.fields.consent", "Consent"),
        width: "100px",
        render: (v) => (
          <span className={`op-badge ${v ? "op-badge--success" : "op-badge--danger"}`}>
            {v ? t("compliance.consentGiven", "Given") : t("compliance.consentWithdrawn", "Withdrawn")}
          </span>
        ),
      },
{
        key: "consentAt",
        header: t("compliance.fields.date", "Date"),
        width: "130px",
        render: (v) => v ? new Date(v as string).toLocaleDateString() : <span className="op-text-muted">{t("common.emptyValue", "—")}</span>,
      },
  ];

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    createRecord.mutate(
      { data: { userId: form.userId, purpose: form.purpose, consentGiven: form.consentGiven, consentAt: new Date().toISOString() } },
      { onSuccess: () => { setShowForm(false); setForm(EMPTY_FORM); } },
    );
  }

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">{t('compliance.consentRecords')}</h1>
          <p className="op-page-subtitle">{t("compliance.consentSubtitle", "Track user consent per data processing purpose")}</p>
        </div>
        <div className="op-header-actions">
          <button className="op-btn op-btn--primary" onClick={() => setShowForm(!showForm)}>+ {t("compliance.newConsentRecord", "New Record")}</button>
        </div>
      </div>

      <div className="op-section-card__header">
        <h2 className="op-section-card__title">{t('compliance.consentRecords')}</h2>
      </div>

      {showForm && (
        <form className="op-section-card op-section-card__body" onSubmit={handleSubmit}>
          <div style={{display:"flex",gap:"var(--op-space-3)",flexWrap:"wrap"}}>
            <div className="op-form-group">
              <label className="op-form-label">{t("compliance.fields.userId", "User ID")}</label>
              <input className="op-input" value={form.userId} onChange={e => setForm(f => ({ ...f, userId: e.target.value }))} required />
            </div>
            <div className="op-form-group">
              <label className="op-form-label">{t("compliance.fields.purpose", "Purpose")}</label>
              <input className="op-input" value={form.purpose} onChange={e => setForm(f => ({ ...f, purpose: e.target.value }))} required />
            </div>
            <div className="op-form-group">
              <label className="op-form-label">{t("compliance.fields.consent", "Consent")}</label>
              <select className="op-select" value={form.consentGiven ? "yes" : "no"} onChange={e => setForm(f => ({ ...f, consentGiven: e.target.value === "yes" }))}>
                <option value="yes">{t("compliance.consentGiven", "Given")}</option>
                <option value="no">{t("compliance.consentWithdrawn", "Withdrawn")}</option>
              </select>
            </div>
          </div>
          <div className="op-form-actions">
            <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={createRecord.isPending}>
              {createRecord.isPending ? t("actions.saving", "Saving...") : t('actions.save')}
            </button>
            <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={() => setShowForm(false)}>{t('actions.cancel')}</button>
          </div>
        </form>
      )}

      <DataTable<ConsentRecord>
        columns={columns}
        data={Array.isArray(records) ? records as ConsentRecord[] : (records as unknown as { items?: ConsentRecord[] })?.items ?? []}
        loading={isLoading}
        emptyMessage={t("compliance.emptyConsentRecords", "No consent records found.")}
      />
    </div>
  );
}
