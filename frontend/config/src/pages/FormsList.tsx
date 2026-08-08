import { customFetch } from "@workspace/api-client-react";
import { useTranslation } from "react-i18next";
import React, { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import {
  useListForms,
  getListFormsQueryKey,
  useCreateForm,
} from "@workspace/api-client-react";
import type { Form } from "@workspace/api-client-react";
import { DataTable } from "@shared/components/data/DataTable";
import type { Column } from "@shared/components/data/DataTable";
import { Plus, Save, X, Loader2 } from "lucide-react";

const EMPTY_FORM = { name: "" };

export default function FormsList() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { data: forms, isLoading } = useListForms();
  const createForm = useCreateForm({
    mutation: { onSuccess: () => qc.invalidateQueries({ queryKey: getListFormsQueryKey() }) },
  });

  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [publishingId, setPublishingId] = useState<string | null>(null);

  async function handlePublish(formId: string) {
    setPublishingId(formId);
    try {
      await customFetch(`/api/config/forms/${formId}/publish`, {
        method: "POST",
      });
      qc.invalidateQueries({ queryKey: getListFormsQueryKey() });
    } finally {
      setPublishingId(null);
    }
  }

  const columns: Column<Form>[] = [
    {
      key: "name",
      header: "Name",
      render: (v, row) => (
        <button
          className="op-btn op-btn--ghost op-btn--sm"
          onClick={() => navigate(`forms/${row.id}`)}
        >
          {v as string}
        </button>
      ),
    },
    {
      key: "fieldGroups",
      header: "Field Groups",
      width: "120px",
      render: (v) => (v as unknown[])?.length ?? 0,
    },
    {
      key: "status" as keyof Form,
      header: "Status",
      width: "110px",
      render: (v) => {
        const status = (v as string) ?? "draft";
        return (
          <span className={`op-badge ${status === "published" ? "op-badge--success" : "op-badge--neutral"}`}>
            {status}
          </span>
        );
      },
    },
    {
      key: "createdAt",
      header: "Created",
      width: "130px",
      render: (v) => (v ? new Date(v as string).toLocaleDateString() : "—"),
    },
    {
      key: "id",
      header: "",
      width: "100px",
      render: (v, row) => {
        const status = (row as Form & { status?: string }).status ?? "draft";
        if (status === "published") {
          return <span className="op-badge op-badge--success">Published</span>;
        }
        return (
          <button
            className="op-btn op-btn--primary op-btn--sm"
            onClick={() => handlePublish(v as string)}
            disabled={publishingId === (v as string)}
          >
            {publishingId === (v as string) ? (
              <>
                <Loader2 className="w-3 h-3 mr-1 animate-spin" />
                Publishing…
              </>
            ) : (
              "Publish"
            )}
          </button>
        );
      },
    },
  ];

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    createForm.mutate(
      { data: { name: form.name, fieldGroups: [] } },
      { onSuccess: () => { setShowForm(false); setForm(EMPTY_FORM); } },
    );
  }

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">{t('config.forms')}</h1>
          <p className="op-page-subtitle">Create custom forms composed of platform and custom fields</p>
        </div>
        <div className="op-header-actions">
          <button className="op-btn op-btn--primary" onClick={() => setShowForm(!showForm)}>
            <Plus className="w-4 h-4 mr-2" />
            New Form
          </button>
        </div>
      </div>

      <div className="op-section-card__header">
        <h2 className="op-section-card__title">{t('config.forms')}</h2>
      </div>

      {showForm && (
        <form className="op-section-card" onSubmit={handleSubmit} style={{ marginBottom: "var(--op-space-4)" }}>
          <div className="op-form-grid op-form-grid--2">
            <div className="op-form-field">
              <label className="op-form-label">Name</label>
              <input className="op-input" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} required />
            </div>
          </div>
          <div className="op-modal-footer">
            <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={createForm.isPending}>
              {createForm.isPending ? (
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
            <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={() => setShowForm(false)}>
              <X className="w-3 h-3 mr-1" />
              Cancel
            </button>
          </div>
        </form>
      )}

      <DataTable<Form>
        columns={columns}
        data={Array.isArray(forms) ? forms as Form[] : (forms as unknown as { items?: Form[] })?.items ?? []}
        loading={isLoading}
        emptyMessage="No forms found. Create your first form above."
      />
    </div>
  );
}