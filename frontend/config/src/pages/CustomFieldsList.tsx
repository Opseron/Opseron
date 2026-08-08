import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import {
  useListCustomFields,
  getListCustomFieldsQueryKey,
  useCreateCustomField,
} from "@workspace/api-client-react";
import type { CustomField, CreateCustomFieldRequestDataType } from "@workspace/api-client-react";
import { DataTable } from "@shared/components/data/DataTable";
import type { Column } from "@shared/components/data/DataTable";
import { Plus, Save, X, Loader2 } from "lucide-react";

const EMPTY_FORM = { fieldName: "", entityType: "", dataType: "text" as CreateCustomFieldRequestDataType, required: false, label: "" };

export default function CustomFieldsList() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { data: fields, isLoading } = useListCustomFields("");
  const createField = useCreateCustomField({
    onSuccess: () => qc.invalidateQueries({ queryKey: getListCustomFieldsQueryKey() }),
  });

  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);

  const columns: Column<CustomField>[] = [
    { key: "fieldName", header: t("config.fieldName", "Field Name") },
    { key: "entityType", header: t("config.entity", "Entity"), width: "130px" },
    { key: "dataType", header: t("common.type", "Type"), width: "100px" },
    {
      key: "required",
      header: t("config.required", "Required"),
      width: "90px",
      render: (v) => (
        <span className={`op-badge ${v ? "op-badge--warning" : "op-badge--neutral"}`}>
          {v ? t("common.yes", "Yes") : t("common.no", "No")}
        </span>
      ),
    },
    {
      key: "createdAt",
      header: t("common.createdAt", "Created"),
      width: "130px",
      render: (v) => (v ? new Date(v as string).toLocaleDateString() : "—"),
    },
  ];

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    createField.mutate(
      { data: { fieldName: form.fieldName, entityType: form.entityType, dataType: form.dataType, required: form.required, label: form.label } },
      { onSuccess: () => { setShowForm(false); setForm(EMPTY_FORM); } },
    );
  }

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">{t('config.customFields', 'Custom Fields')}</h1>
          <p className="op-page-subtitle">{t("config.customFieldsSubtitle", "Define tenant-specific metadata fields for any platform entity")}</p>
        </div>
        <div className="op-header-actions">
          <button className="op-btn op-btn--primary" onClick={() => setShowForm(!showForm)}>
            <Plus className="w-4 h-4 mr-2" />
            {t("config.newField", "New Field")}
          </button>
        </div>
      </div>

      <div className="op-section-card__header">
        <h2 className="op-section-card__title">{t('config.customFields', 'Custom Fields')}</h2>
      </div>

      {showForm && (
        <form className="op-section-card" onSubmit={handleSubmit} style={{ marginBottom: "var(--op-space-4)" }}>
          <div className="op-form-grid op-form-grid--4">
            <div className="op-form-field">
              <label className="op-form-label">{t("config.fieldNameApi", "Field Name (API key)")}</label>
              <input className="op-input" value={form.fieldName} onChange={e => setForm(f => ({ ...f, fieldName: e.target.value }))} placeholder={t("config.fieldNamePlaceholder", "my_custom_field")} required />
            </div>
            <div className="op-form-field">
              <label className="op-form-label">{t("common.label", "Label")} *</label>
              <input className="op-input" value={form.label} onChange={e => setForm(f => ({ ...f, label: e.target.value }))} placeholder="My Custom Field" required />
            </div>
            <div className="op-form-field">
              <label className="op-form-label">{t("config.entityType", "Entity Type")}</label>
              <select className="op-input" value={form.entityType} onChange={e => setForm(f => ({ ...f, entityType: e.target.value }))} required>
                <option value="">{t("actions.select", "Select…")}</option>
                <option value="lead">{t("entities.lead", "Lead")}</option>
                <option value="contact">{t("entities.contact", "Contact")}</option>
                <option value="account">{t("entities.account", "Account")}</option>
                <option value="opportunity">{t("entities.opportunity", "Opportunity")}</option>
                <option value="order">{t("entities.order", "Order")}</option>
                <option value="ticket">{t("entities.ticket", "Ticket")}</option>
              </select>
            </div>
            <div className="op-form-field">
              <label className="op-form-label">{t("config.dataType", "Data Type")}</label>
              <select className="op-input" value={form.dataType} onChange={e => setForm(f => ({ ...f, dataType: e.target.value as CreateCustomFieldRequestDataType }))}>
                <option value="text">{t("common.text", "Text")}</option>
                <option value="number">{t("common.number", "Number")}</option>
                <option value="date">{t("common.date", "Date")}</option>
                <option value="boolean">{t("common.boolean", "Boolean")}</option>
                <option value="select">{t("common.select", "Select")}</option>
                <option value="multi_select">{t("common.multiSelect", "Multi-Select")}</option>
              </select>
            </div>
            <div className="op-form-field op-form-field--checkbox">
              <input type="checkbox" id="required" checked={form.required} onChange={e => setForm(f => ({ ...f, required: e.target.checked }))} />
              <label htmlFor="required" className="op-form-label" style={{ margin: 0 }}>{t("config.required", "Required")}</label>
            </div>
          </div>
          <div className="op-modal-footer">
            <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={createField.isPending}>
              {createField.isPending ? (
                <>
                  <Loader2 className="w-3 h-3 mr-1 animate-spin" />
                  Saving…
                </>
              ) : (
                <>
                  <Save className="w-3 h-3 mr-1" />
                  Save
                </>
              )}
            </button>
            <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={() => { setShowForm(false); setForm(EMPTY_FORM); }}>
              <X className="w-3 h-3 mr-1" />
              Cancel
            </button>
          </div>
        </form>
      )}

      <DataTable<CustomField>
        columns={columns}
        data={Array.isArray(fields) ? fields as CustomField[] : (fields as unknown as { items?: CustomField[] })?.items ?? []}
        loading={isLoading}
        emptyMessage="No custom fields defined."
      />
    </div>
  );
}