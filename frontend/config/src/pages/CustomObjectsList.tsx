import { customFetch } from "@workspace/api-client-react";
import { useTranslation } from "react-i18next";
import React, { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import {
  useListCustomObjectSchemas,
  getListCustomObjectSchemasQueryKey,
  useCreateCustomObjectSchema,
} from "@workspace/api-client-react";
import type { CustomObjectSchema } from "@workspace/api-client-react";
import { DataTable } from "@shared/components/data/DataTable";
import type { Column } from "@shared/components/data/DataTable";
import { Trash2, X, AlertCircle, Loader2, Plus, Save } from "lucide-react";

const EMPTY_SCHEMA_FORM = { objectName: "", pluralLabel: "" };

interface NewObjectField {
  fieldName: string;
  label: string;
  dataType: "text";
  isRequired: boolean;
  selectOptions: string[];
  defaultValue: null;
}

// The API requires at least one field (zod min(1)) — always ship a default
// required "name" field so a bare create never fails schema validation.
const DEFAULT_FIELDS: NewObjectField[] = [
  { fieldName: "name", label: "Name", dataType: "text", isRequired: true, selectOptions: [], defaultValue: null },
];

interface DeleteDialogProps {
  schema: CustomObjectSchema;
  recordCount: number;
  onConfirm: () => void;
  onCancel: () => void;
  isDeleting: boolean;
}

function DeleteDialog({ schema, recordCount, onConfirm, onCancel, isDeleting }: DeleteDialogProps) {
  return (
    <div className="op-modal-overlay" role="dialog" aria-modal="true" aria-labelledby="delete-dialog-title">
      <div className="op-modal op-modal--sm">
        <div className="op-modal-header">
          <h3 id="delete-dialog-title" className="op-modal-title">Delete Custom Object</h3>
          <button className="op-modal-close" onClick={onCancel}>
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="op-modal-body">
          <p style={{ marginBottom: "var(--op-space-3)" }}>
            Are you sure you want to delete <strong>{schema.objectName}</strong>?
          </p>
          {recordCount > 0 ? (
            <div className="op-alert op-alert--danger" style={{ marginBottom: "var(--op-space-4)" }}>
              <AlertCircle className="w-4 h-4 mr-2" />
              Cannot delete: this object type has <strong>{recordCount}</strong> existing record{recordCount !== 1 ? "s" : ""}.
              Remove all records before deleting the object type.
            </div>
          ) : (
            <p className="op-text-muted" style={{ marginBottom: "var(--op-space-4)" }}>
              This action cannot be undone.
            </p>
          )}
        </div>
        <div className="op-modal-footer">
          {recordCount === 0 && (
            <button className="op-btn op-btn--danger op-btn--sm" onClick={onConfirm} disabled={isDeleting}>
              {isDeleting ? (
                <>
                  <Loader2 className="w-3 h-3 mr-1 animate-spin" />
                  Deleting…
                </>
              ) : (
                <>
                  <Trash2 className="w-3 h-3 mr-1" />
                  Delete
                </>
              )}
            </button>
          )}
          <button className="op-btn op-btn--ghost op-btn--sm" onClick={onCancel}>
            <X className="w-3 h-3 mr-1" />
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}

export default function CustomObjectsList() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { data: schemas, isLoading } = useListCustomObjectSchemas();
  const createSchema = useCreateCustomObjectSchema({
    onSuccess: () => void qc.invalidateQueries({ queryKey: getListCustomObjectSchemasQueryKey() }),
  });

  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(EMPTY_SCHEMA_FORM);
  const [fields, setFields] = useState<NewObjectField[]>(DEFAULT_FIELDS);
  const [deleteTarget, setDeleteTarget] = useState<{ schema: CustomObjectSchema; recordCount: number } | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  async function handleDeleteClick(schema: CustomObjectSchema) {
    // Fetch record count before showing dialog
    try {
      const data = await customFetch(`/api/config/custom-objects/${schema.objectName}/records`);
      const records = Array.isArray(data) ? data : (data as unknown as { items?: unknown[] })?.items ?? [];
      setDeleteTarget({ schema, recordCount: Array.isArray(records) ? records.length : 0 });
    } catch {
      setDeleteTarget({ schema, recordCount: 0 });
    }
  }

  async function handleDeleteConfirm() {
    if (!deleteTarget) return;
    setIsDeleting(true);
    try {
      await customFetch(`/api/config/custom-objects/${deleteTarget.schema.id}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirm: true }),
      });
      void qc.invalidateQueries({ queryKey: getListCustomObjectSchemasQueryKey() });
      setDeleteTarget(null);
    } finally {
      setIsDeleting(false);
    }
  }

  const columns: Column<CustomObjectSchema>[] = [
    {
      key: "objectName",
      header: "API Name",
      render: (v, row) => (
        <button className="op-btn op-btn--ghost op-btn--sm op-btn--link" onClick={() => navigate(`custom-objects/${row.id}`)}>
          {v as string}
        </button>
      ),
    },
    { key: "pluralLabel", header: "Label" },
    {
      key: "fields",
      header: "Fields",
      width: "80px",
      render: (v) => (v as unknown[])?.length ?? 0,
    },
    {
      key: "createdAt",
      header: "Created",
      width: "130px",
      render: (v) => v ? new Date(v as string).toLocaleDateString() : "—",
    },
    {
      key: "id",
      header: "",
      width: "80px",
      render: (_, row) => (
        <button className="op-btn op-btn--ghost op-btn--sm op-btn--destructive" onClick={() => handleDeleteClick(row)}>
          <Trash2 className="w-3 h-3 mr-1" />
          Delete
        </button>
      ),
    },
  ];

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    createSchema.mutate(
      { data: { objectName: form.objectName, pluralLabel: form.pluralLabel, fields } },
      { onSuccess: () => { setShowForm(false); setForm(EMPTY_SCHEMA_FORM); setFields(DEFAULT_FIELDS); } },
    );
  }

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">{t('config.customObjects')}</h1>
          <p className="op-page-subtitle">Define custom data schemas and manage their records</p>
        </div>
        <div className="op-header-actions">
          <button className="op-btn op-btn--primary" onClick={() => setShowForm(!showForm)}>
            <Plus className="w-4 h-4 mr-2" />
            New Object
          </button>
        </div>
      </div>

      {showForm && (
        <form className="op-section-card" onSubmit={handleSubmit} style={{ marginBottom: "var(--op-space-4)" }}>
          <div className="op-form-grid op-form-grid--2">
            <div className="op-form-field">
              <label className="op-form-label">API Name</label>
              <input
                className="op-input"
                value={form.objectName}
                onChange={e => setForm(f => ({ ...f, objectName: e.target.value }))}
                placeholder="my_custom_object"
                pattern="^[a-z_][a-z0-9_]*$"
                title="snake_case only (lowercase letters, digits, underscores)"
                required
              />
            </div>
            <div className="op-form-field">
              <label className="op-form-label">Plural Label</label>
              <input
                className="op-input"
                value={form.pluralLabel}
                onChange={e => setForm(f => ({ ...f, pluralLabel: e.target.value }))}
                placeholder="My Custom Objects"
                required
              />
            </div>
          </div>
          <div className="op-modal-footer">
            <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={createSchema.isPending || fields.length < 1}>
              {createSchema.isPending ? (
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
            <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={() => { setShowForm(false); setForm(EMPTY_SCHEMA_FORM); setFields(DEFAULT_FIELDS); }}>
              <X className="w-3 h-3 mr-1" />
              Cancel
            </button>
          </div>
        </form>
      )}

      <DataTable<CustomObjectSchema>
        columns={columns}
        data={Array.isArray(schemas) ? schemas as CustomObjectSchema[] : (schemas as unknown as { items?: CustomObjectSchema[] })?.items ?? []}
        loading={isLoading}
        emptyMessage="No custom objects defined."
      />

      {deleteTarget && (
        <DeleteDialog
          schema={deleteTarget.schema}
          recordCount={deleteTarget.recordCount}
          onConfirm={handleDeleteConfirm}
          onCancel={() => setDeleteTarget(null)}
          isDeleting={isDeleting}
        />
      )}
    </div>
  );
}