import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import {
  useListComplianceChecklists,
  getListComplianceChecklistsQueryKey,
  useCreateComplianceChecklist,
} from "@workspace/api-client-react";
import type { ComplianceChecklist } from "@workspace/api-client-react";
import { DataTable } from "@shared/components/data/DataTable";
import type { Column } from "@shared/components/data/DataTable";

const EMPTY_FORM = { title: "", itemDescriptions: "" };

export default function ChecklistsList() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { data: checklists, isLoading } = useListComplianceChecklists();
  const createChecklist = useCreateComplianceChecklist({
    onSuccess: () => qc.invalidateQueries({ queryKey: getListComplianceChecklistsQueryKey() }),
  });

  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);

  const columns: Column<ComplianceChecklist>[] = [
    { key: "title", header: t("compliance.fields.title", "Title") },
    {
      key: "items",
      header: t("compliance.fields.items", "Items"),
      width: "80px",
      render: (v) => (v as unknown[])?.length ?? 0,
    },
    {
      key: "createdAt",
      header: t("compliance.fields.created", "Created"),
      width: "130px",
      render: (v) => v ? new Date(v as string).toLocaleDateString() : t("common.emptyValue", "—"),
    },
  ];

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const items = form.itemDescriptions
      .split("\n")
      .map(s => s.trim())
      .filter(Boolean)
      .map(description => ({ description }));
    createChecklist.mutate(
      { data: { title: form.title, items } },
      { onSuccess: () => { setShowForm(false); setForm(EMPTY_FORM); } },
    );
  }

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">{t('compliance.checklists')}</h1>
          <p className="op-page-subtitle">{t("compliance.checklistsSubtitle", "Track compliance workflow items with due dates and owners")}</p>
        </div>
        <div className="op-header-actions">
          <button className="op-btn op-btn--primary" onClick={() => setShowForm(!showForm)}>+ {t("compliance.newChecklist", "New Checklist")}</button>
        </div>
      </div>

      <div className="op-section-card__header">
        <h2 className="op-section-card__title">{t('compliance.checklists')}</h2>
      </div>

      {showForm && (
        <form className="op-section-card op-section-card__body" onSubmit={handleSubmit}>
          <div style={{display:"flex",gap:"var(--op-space-3)",flexWrap:"wrap"}}>
            <div className="op-form-group">
              <label className="op-form-label">{t("compliance.fields.title", "Title")}</label>
              <input className="op-input" value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))} required />
            </div>
            <div className="op-form-group op-col-full">
              <label className="op-form-label">{t("compliance.itemsPerLine", "Items (one per line)")}</label>
              <textarea
                className="op-input op-textarea"
                rows={4}
                value={form.itemDescriptions}
                onChange={e => setForm(f => ({ ...f, itemDescriptions: e.target.value }))}
                placeholder={t("compliance.checklistPlaceholder", "Review data retention policy\nAudit access logs\nUpdate privacy notice")}
              />
            </div>
          </div>
          <div className="op-form-actions">
            <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={createChecklist.isPending}>
              {createChecklist.isPending ? t("actions.saving", "Saving...") : t('actions.save')}
            </button>
            <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={() => setShowForm(false)}>{t('actions.cancel')}</button>
          </div>
        </form>
      )}

      <DataTable<ComplianceChecklist>
        columns={columns}
        data={Array.isArray(checklists) ? checklists as ComplianceChecklist[] : (checklists as unknown as { items?: ComplianceChecklist[] })?.items ?? []}
        loading={isLoading}
        emptyMessage={t("compliance.emptyChecklists", "No checklists found. Create one above.")}
      />
    </div>
  );
}
