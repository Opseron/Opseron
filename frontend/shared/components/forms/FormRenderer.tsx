/**
 * FormRenderer — Shared dynamic form component.
 *
 * Fetches a form definition from the Config_Service (`GET /api/config/forms/:formId`),
 * optionally pre-populates values from `GET /api/config/custom-field-values/:entityType/:entityId`,
 * renders all field groups and fields, validates before submit, and surfaces server-side
 * field errors inline.
 *
 * Requirements: 10.1, 10.2, 10.3, 10.4, 10.5, 10.6
 */

import React, { useCallback, useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";

// ---------------------------------------------------------------------------
// Types matching the Config_Service API
// ---------------------------------------------------------------------------

export interface CustomField {
  id: string;
  fieldName: string;
  label: string;
  dataType: "text" | "number" | "date" | "boolean" | "select" | "multi_select";
  isRequired: boolean;
  selectOptions?: string[];
  sortOrder: number;
}

export interface FieldGroupMember {
  id: string;
  customFieldId: string;
  sortOrder: number;
  /** Resolved field definition — populated by FormRenderer after fetching */
  field?: CustomField;
}

export interface FieldGroup {
  id: string;
  name: string;
  sortOrder: number;
  members: FieldGroupMember[];
}

export interface FormDefinition {
  id: string;
  name: string;
  description?: string;
  entityType?: string;
  status: "draft" | "published";
  fieldGroups: FieldGroup[];
}

export interface FieldValue {
  customFieldId: string;
  value: unknown;
}

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

export interface FormRendererProps {
  formId: string;
  entityId?: string;
  onSubmit: (values: Record<string, unknown>) => Promise<void>;
  readOnly?: boolean;
}

// ---------------------------------------------------------------------------
// API helpers
// ---------------------------------------------------------------------------

async function fetchFormDefinition(formId: string): Promise<FormDefinition> {
  const res = await fetch(`/api/config/forms/${formId}`, {
    headers: { "Content-Type": "application/json" } });
  if (!res.ok) throw new Error(`Failed to fetch form definition: ${res.status}`);
  return res.json();
}

async function fetchFieldValues(entityType: string, entityId: string): Promise<FieldValue[]> {
  const res = await fetch(`/api/config/custom-field-values/${entityType}/${entityId}`, {
    headers: { "Content-Type": "application/json" } });
  if (!res.ok) throw new Error(`Failed to fetch field values: ${res.status}`);
  return res.json();
}

// ---------------------------------------------------------------------------
// Field-level validation
// ---------------------------------------------------------------------------

function validateField(field: CustomField, value: unknown): string | null {
  if (field.isRequired && (value === null || value === undefined || value === "")) {
    return `${field.label} is required`;
  }
  if (value === null || value === undefined || value === "") return null;

  switch (field.dataType) {
    case "number":
      if (typeof value !== "number" && isNaN(Number(value))) return `${field.label} must be a number`;
      break;
    case "date":
      if (typeof value === "string" && isNaN(Date.parse(value))) return `${field.label} must be a valid date`;
      break;
    case "boolean":
      if (typeof value !== "boolean" && value !== "true" && value !== "false")
        return `${field.label} must be true or false`;
      break;
    case "select":
      if (field.selectOptions?.length && !field.selectOptions.includes(value as string))
        return `${field.label} must be one of: ${field.selectOptions.join(", ")}`;
      break;
    default:
      break;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Individual field input renderer
// ---------------------------------------------------------------------------

interface FieldInputProps {
  field: CustomField;
  value: unknown;
  error?: string;
  serverError?: string;
  readOnly: boolean;
  onChange: (fieldName: string, value: unknown) => void;
}

function FieldInput({ field, value, error, serverError, readOnly, onChange }: FieldInputProps) {
  const displayError = error || serverError;
  const inputId = `form-field-${field.fieldName}`;

  const baseInputClass = `op-input${displayError ? " op-input-error" : ""}`;

  function handleChange(e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) {
    const raw = e.target.value;
    if (field.dataType === "number") {
      onChange(field.fieldName, raw === "" ? "" : Number(raw));
    } else if (field.dataType === "boolean") {
      onChange(field.fieldName, (e.target as HTMLInputElement).checked);
    } else {
      onChange(field.fieldName, raw);
    }
  }

  function handleMultiSelectChange(e: React.ChangeEvent<HTMLSelectElement>) {
    const selected = Array.from(e.target.selectedOptions).map((o) => o.value);
    onChange(field.fieldName, selected);
  }

  let input: React.ReactNode;

  if (field.dataType === "boolean") {
    input = (
      <input
        id={inputId}
        type="checkbox"
        className="form-checkbox"
        checked={!!value}
        disabled={readOnly}
        onChange={handleChange}
        aria-describedby={displayError ? `${inputId}-error` : undefined}
      />
    );
  } else if (field.dataType === "select" && field.selectOptions?.length) {
    input = (
      <select
        id={inputId}
        className={baseInputClass}
        value={(value as string) ?? ""}
        disabled={readOnly}
        onChange={handleChange}
        aria-required={field.isRequired}
        aria-describedby={displayError ? `${inputId}-error` : undefined}
      >
        <option value="">— Select —</option>
        {field.selectOptions.map((opt) => (
          <option key={opt} value={opt}>{opt}</option>
        ))}
      </select>
    );
  } else if (field.dataType === "multi_select" && field.selectOptions?.length) {
    input = (
      <select
        id={inputId}
        className={baseInputClass}
        multiple
        value={(value as string[]) ?? []}
        disabled={readOnly}
        onChange={handleMultiSelectChange}
        aria-required={field.isRequired}
        aria-describedby={displayError ? `${inputId}-error` : undefined}
        style={{ minHeight: "6rem" }}
      >
        {field.selectOptions.map((opt) => (
          <option key={opt} value={opt}>{opt}</option>
        ))}
      </select>
    );
  } else if (field.dataType === "date") {
    input = (
      <input
        id={inputId}
        type="date"
        className={baseInputClass}
        value={(value as string) ?? ""}
        disabled={readOnly}
        onChange={handleChange}
        aria-required={field.isRequired}
        aria-describedby={displayError ? `${inputId}-error` : undefined}
      />
    );
  } else if (field.dataType === "number") {
    input = (
      <input
        id={inputId}
        type="number"
        className={baseInputClass}
        value={value === undefined || value === null ? "" : String(value)}
        disabled={readOnly}
        onChange={handleChange}
        aria-required={field.isRequired}
        aria-describedby={displayError ? `${inputId}-error` : undefined}
      />
    );
  } else {
    // text (default)
    input = (
      <input
        id={inputId}
        type="text"
        className={baseInputClass}
        value={(value as string) ?? ""}
        disabled={readOnly}
        onChange={handleChange}
        aria-required={field.isRequired}
        aria-describedby={displayError ? `${inputId}-error` : undefined}
      />
    );
  }

  return (
    <div className="op-form-group">
      <label
        htmlFor={field.dataType !== "boolean" ? inputId : undefined}
        className={`op-form-label${field.isRequired ? " form-label-required" : ""}`}
      >
        {field.dataType === "boolean" && (
          <span style={{ marginRight: "0.5rem" }}>{input}</span>
        )}
        {field.label}
        {field.isRequired && <span aria-hidden="true" style={{ color: "var(--op-danger)", marginLeft: "0.2rem" }}>*</span>}
      </label>
      {field.dataType !== "boolean" && input}
      {displayError && (
        <p id={`${inputId}-error`} className="op-form-error" role="alert">
          {displayError}
        </p>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main FormRenderer component
// ---------------------------------------------------------------------------

export function FormRenderer({ formId, entityId, onSubmit, readOnly = false }: FormRendererProps) {
  const [values, setValues] = useState<Record<string, unknown>>({});
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [serverErrors, setServerErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Fetch form definition
  const formQuery = useQuery<FormDefinition, Error>({
    queryKey: ["config", "forms", formId],
    queryFn: () => fetchFormDefinition(formId),
    staleTime: 60_000 });

  const form = formQuery.data;

  // Collect all fields from all groups (flattened, resolved)
  const allFields: CustomField[] = React.useMemo(() => {
    if (!form) return [];
    return form.fieldGroups
      .slice()
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .flatMap((g) =>
        g.members
          .slice()
          .sort((a, b) => a.sortOrder - b.sortOrder)
          .map((m) => m.field)
          .filter((f): f is CustomField => !!f),
      );
  }, [form]);

  // Fetch existing values when entityId is provided
  const valuesQuery = useQuery<FieldValue[], Error>({
    queryKey: ["config", "custom-field-values", form?.entityType, entityId],
    queryFn: () => fetchFieldValues(form!.entityType!, entityId!),
    enabled: !!form?.entityType && !!entityId,
    staleTime: 30_000 });

  // Pre-populate values once field values are loaded
  useEffect(() => {
    if (!valuesQuery.data || !allFields.length) return;
    const populated: Record<string, unknown> = {};
    for (const fv of valuesQuery.data) {
      const field = allFields.find((f) => f.id === fv.customFieldId);
      if (field) populated[field.fieldName] = fv.value;
    }
    setValues((prev) => ({ ...populated, ...prev }));
  }, [valuesQuery.data, allFields]);

  const handleChange = useCallback((fieldName: string, value: unknown) => {
    setValues((prev) => ({ ...prev, [fieldName]: value }));
    // Clear errors on change
    setFieldErrors((prev) => { const n = { ...prev }; delete n[fieldName]; return n; });
    setServerErrors((prev) => { const n = { ...prev }; delete n[fieldName]; return n; });
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitError(null);
    setServerErrors({});

    // Client-side validation
    const errors: Record<string, string> = {};
    for (const field of allFields) {
      const err = validateField(field, values[field.fieldName]);
      if (err) errors[field.fieldName] = err;
    }
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }
    setFieldErrors({});

    setSubmitting(true);
    try {
      await onSubmit(values);
    } catch (err: unknown) {
      // Surface server-side field errors if the error carries them
      if (err && typeof err === "object" && "fieldErrors" in err) {
        setServerErrors(err.fieldErrors as Record<string, string>);
      } else if (err instanceof Error) {
        setSubmitError(err.message);
      } else {
        setSubmitError("Submission failed. Please try again.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  // ---------------------------------------------------------------------------
  // Render states
  // ---------------------------------------------------------------------------

  if (formQuery.isLoading || (!!entityId && valuesQuery.isLoading)) {
    return <div className="op-spinner" style={{ margin: "2rem auto" }} aria-label="Loading form…" />;
  }

  if (formQuery.isError) {
    return (
      <div className="op-alert op-alert--danger" role="alert">
        Failed to load form: {formQuery.error.message}
      </div>
    );
  }

  if (!form) return null;

  const sortedGroups = form.fieldGroups.slice().sort((a, b) => a.sortOrder - b.sortOrder);

  return (
    <form onSubmit={handleSubmit} noValidate aria-label={form.name}>
      {submitError && (
        <div className="op-alert op-alert--danger" role="alert" style={{ marginBottom: "1rem" }}>
          {submitError}
        </div>
      )}

      {sortedGroups.map((group) => {
        const sortedMembers = group.members.slice().sort((a, b) => a.sortOrder - b.sortOrder);
        const fieldsInGroup = sortedMembers
          .map((m) => m.field)
          .filter((f): f is CustomField => !!f);

        if (!fieldsInGroup.length) return null;

        return (
          <fieldset
            key={group.id}
            style={{
              border: "1px solid var(--op-border)",
              borderRadius: "var(--radius-md, 6px)",
              padding: "1rem 1.25rem",
              marginBottom: "1.25rem" }}
          >
            <legend
              style={{
                fontWeight: 600,
                fontSize: "0.9rem",
                padding: "0 0.4rem",
                color: "var(--op-text-secondary, #555)" }}
            >
              {group.name}
            </legend>

            {fieldsInGroup.map((field) => (
              <FieldInput
                key={field.id}
                field={field}
                value={values[field.fieldName]}
                error={fieldErrors[field.fieldName]}
                serverError={serverErrors[field.fieldName]}
                readOnly={readOnly}
                onChange={handleChange}
              />
            ))}
          </fieldset>
        );
      })}

      {!readOnly && (
        <div style={{ display: "flex", justifyContent: "flex-end", marginTop: "0.5rem" }}>
          <button
            type="submit"
            className="op-btn op-btn--primary"
            disabled={submitting}
            aria-busy={submitting}
          >
            {submitting ? "Saving…" : "Save"}
          </button>
        </div>
      )}
    </form>
  );
}

export default FormRenderer;

