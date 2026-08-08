import { customFetch } from "@workspace/api-client-react";
import { useTranslation } from "react-i18next";
import React, { useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Loader2, Save } from "lucide-react";

type FieldDataType = "text" | "number" | "boolean" | "date" | "select" | "multi_select" | "url" | "email" | "relation" | "formula";

interface FieldDef {
  fieldName: string;
  label: string;
  dataType: FieldDataType;
  isRequired: boolean;
  selectOptions: string[];
  formula?: string;
  isDeleted?: boolean;
}

interface FieldsSchema {
  fields: FieldDef[];
}

interface CustomObjectSchema {
  id: string;
  objectName: string;
  pluralLabel: string;
  fieldsSchema: FieldsSchema;
  createdAt: string;
}

const DATA_TYPES: FieldDataType[] = ["text", "number", "boolean", "date", "select", "multi_select", "url", "email", "relation", "formula"];

const EMPTY_FIELD: Omit<FieldDef, "fieldName" | "label"> = {
  dataType: "text",
  isRequired: false,
  selectOptions: [],
  formula: "",
};

async function fetchSchema(objectName: string): Promise<CustomObjectSchema> {
  return customFetch(`/api/config/custom-objects/${objectName}`);
}

async function patchSchema(objectName: string, fields: FieldDef[]): Promise<CustomObjectSchema> {
  return customFetch(`/api/config/custom-objects/${objectName}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fields }),
  });
}

interface FieldRowProps {
  field: FieldDef;
  onEdit: (field: FieldDef) => void;
}

function FieldRow({ field, onEdit }: FieldRowProps) {
  return (
    <tr>
      <td style={{ fontFamily: "monospace", fontSize: "0.875rem" }}>{field.fieldName}</td>
      <td>{field.label}</td>
      <td>
        <span className="op-badge op-badge--neutral">{field.dataType}</span>
      </td>
      <td>
        {field.isRequired ? (
          <span className="op-badge op-badge--warning">Required</span>
        ) : (
          <span className="op-badge op-badge--neutral">Optional</span>
        )}
      </td>
      <td>
        {(field.dataType === "select" || field.dataType === "multi_select") && field.selectOptions.length > 0
          ? field.selectOptions.join(", ")
          : "—"}
      </td>
      <td>
        <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => onEdit(field)}>Edit</button>
      </td>
    </tr>
  );
}

interface FieldEditorProps {
  initial: FieldDef | null;
  onSave: (field: FieldDef) => void;
  onCancel: () => void;
  isSaving: boolean;
}

function FieldEditor({ initial, onSave, onCancel, isSaving }: FieldEditorProps) {
  const [field, setField] = useState<FieldDef>(
    initial ?? { fieldName: "", label: "", ...EMPTY_FIELD },
  );
  const [optionsInput, setOptionsInput] = useState(initial?.selectOptions.join(", ") ?? "");
  const isNew = !initial;

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const selectOptions = field.dataType === "select" || field.dataType === "multi_select"
      ? optionsInput.split(",").map(s => s.trim()).filter(Boolean)
      : [];
    onSave({ ...field, selectOptions });
  }

  return (
    <form className="op-section-card" onSubmit={handleSubmit} style={{ marginTop: "var(--op-space-4)" }}>
      <h3 className="op-section-card__title" style={{ marginBottom: "var(--op-space-4)" }}>
        {isNew ? "Add Field" : `Edit Field: ${initial?.fieldName}`}
      </h3>
      <div className="op-form-grid op-form-grid--4">
        <div className="op-form-field">
          <label className="op-form-label">Field Name (API key)</label>
          <input
            className="op-input"
            value={field.fieldName}
            onChange={e => setField(f => ({ ...f, fieldName: e.target.value }))}
            placeholder="my_field"
            pattern="[a-z_][a-z0-9_]*"
            title="Lowercase letters, numbers, underscores only"
            disabled={!isNew}
            required
          />
        </div>
        <div className="op-form-field">
          <label className="op-form-label">Label</label>
          <input
            className="op-input"
            value={field.label}
            onChange={e => setField(f => ({ ...f, label: e.target.value }))}
            placeholder="My Field"
            required
          />
        </div>
        <div className="op-form-field">
          <label className="op-form-label">Type</label>
          <select
            className="op-input"
            value={field.dataType}
            onChange={e => setField(f => ({ ...f, dataType: e.target.value as FieldDataType }))}
          >
            {DATA_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
          </select>
        </div>
        <div className="op-form-field op-form-field--checkbox">
          <input
            type="checkbox"
            id="field-required"
            checked={field.isRequired}
            onChange={e => setField(f => ({ ...f, isRequired: e.target.checked }))}
          />
          <label htmlFor="field-required" className="op-form-label" style={{ margin: 0 }}>Required</label>
        </div>
      </div>
      {field.dataType === "select" && (
        <div className="op-form-field" style={{ marginTop: "var(--op-space-3)" }}>
          <label className="op-form-label">Options (comma-separated)</label>
          <input
            className="op-input"
            value={optionsInput}
            onChange={e => setOptionsInput(e.target.value)}
            placeholder="Option A, Option B, Option C"
          />
        </div>
      )}
      {field.dataType === "multi_select" && (
        <div className="op-form-field" style={{ marginTop: "var(--op-space-3)" }}>
          <label className="op-form-label">Options (comma-separated)</label>
          <input
            className="op-input"
            value={optionsInput}
            onChange={e => setOptionsInput(e.target.value)}
            placeholder="Option A, Option B, Option C"
          />
        </div>
      )}
      {field.dataType === "formula" && (
        <div className="op-form-field" style={{ marginTop: "var(--op-space-3)" }}>
          <label className="op-form-label">Formula expression</label>
          <input
            className="op-input"
            value={field.formula ?? ""}
            onChange={e => setField(f => ({ ...f, formula: e.target.value }))}
            placeholder={'SUM({related.amount}) or {price} * {qty}'}
          />
        </div>
      )}
      <div className="op-modal-footer">
        <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={isSaving}>
          {isSaving ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : <>Save Field</>}
        </button>
        <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}

export default function CustomObjectDetail() {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const qc = useQueryClient();

  // The route uses :id but the API uses objectName — we fetch by objectName from the list
  // The id param here is actually the schema id; we need to find the objectName first
  const { data: schema, isLoading, error } = useQuery({
    queryKey: [`/api/config/custom-objects-detail`, id],
    queryFn: async () => {
      // First get all schemas to find the one with this id
      const listRes = await customFetch("/api/config/custom-objects");
      const all: CustomObjectSchema[] = Array.isArray(listRes) ? listRes as CustomObjectSchema[] : (listRes as unknown as { items?: CustomObjectSchema[] })?.items ?? [];
      const found = all.find((s: CustomObjectSchema) => s.id === id);
      if (!found) throw new Error("Schema not found");
      // Now fetch full detail by objectName
      return fetchSchema(found.objectName);
    },
    enabled: !!id,
  });

  const [editingField, setEditingField] = useState<FieldDef | null | "new">(null);
  const [isSaving, setIsSaving] = useState(false);

  const activeFields = schema?.fieldsSchema?.fields?.filter(f => !f.isDeleted) ?? [];

  async function handleSaveField(updated: FieldDef) {
    if (!schema) return;
    setIsSaving(true);
    try {
      const existing = schema.fieldsSchema?.fields ?? [];
      let next: FieldDef[];
      if (editingField === "new") {
        next = [...existing, updated];
      } else {
        next = existing.map(f => f.fieldName === updated.fieldName ? updated : f);
      }
      await patchSchema(schema.objectName, next);
      qc.invalidateQueries({ queryKey: [`/api/config/custom-objects-detail`, id] });
      setEditingField(null);
    } finally {
      setIsSaving(false);
    }
  }

  if (isLoading) return <div className="op-spinner" style={{ margin: "4rem auto" }} />;
  if (error || !schema) return (
    <div className="op-page">
      <p className="op-text-danger">Failed to load custom object.</p>
      <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => navigate(-1)}>
        <ArrowLeft className="w-4 h-4 mr-1" /> Back
      </button>
    </div>
  );

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => navigate(-1)} style={{ marginBottom: "var(--op-space-2)" }}>
            <ArrowLeft className="w-4 h-4 mr-1" /> Custom Objects
          </button>
          <h1 className="op-page-title">{schema.pluralLabel}</h1>
          <p className="op-page-subtitle" style={{ fontFamily: "monospace" }}>{schema.objectName}</p>
        </div>
        <div className="op-header-actions">
          <button className="op-btn op-btn--primary" onClick={() => setEditingField("new")}>
            <Save className="w-4 h-4 mr-1" />
            {t('actions.add')} Field
          </button>
        </div>
      </div>

      <div className="op-section-card" style={{ overflow: "hidden", padding: 0 }}>
        <div style={{ overflowX: "auto" }}>
          <table className="op-data-table" style={{ width: "100%" }}>
            <thead>
              <tr>
                <th>Field Name</th>
                <th>Label</th>
                <th>Type</th>
                <th>Required</th>
                <th>Options</th>
                <th style={{ width: 80 }} />
              </tr>
            </thead>
            <tbody>
              {activeFields.length === 0 ? (
                <tr>
                  <td colSpan={6} className="op-text-muted" style={{ textAlign: "center", padding: "var(--op-space-8)" }}>
                    No fields defined. Add your first field above.
                  </td>
                </tr>
              ) : (
                activeFields.map(field => (
                  <FieldRow
                    key={field.fieldName}
                    field={field}
                    onEdit={f => setEditingField(f)}
                  />
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {editingField !== null && (
        <FieldEditor
          initial={editingField === "new" ? null : editingField}
          onSave={handleSaveField}
          onCancel={() => setEditingField(null)}
          isSaving={isSaving}
        />
      )}
    </div>
  );
}