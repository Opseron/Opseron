import React from "react";
import { useForm, UseFormReturn, FieldValues, FieldPath, DefaultValues, SubmitHandler } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";

export interface FormFieldProps {
  name: string;
  label: string;
  required?: boolean;
  type?: "text" | "email" | "tel" | "url" | "number" | "date" | "datetime-local" | "select" | "textarea";
  placeholder?: string;
  options?: Array<{ value: string; label: string }>;
  className?: string;
  disabled?: boolean;
}

export interface FormConfig<T extends FieldValues> {
  schema: z.ZodType<T>;
  fields: FormFieldProps[];
  onSubmit: (data: T) => void | Promise<void>;
  submitLabel?: string;
  cancelLabel?: string;
  onCancel?: () => void;
  isLoading?: boolean;
  initialData?: Partial<T>;
}

export function createCrmForm<T extends FieldValues>(config: FormConfig<T>) {
  return function CrmFormComponent({
    defaultValues,
    onSuccess,
    onError,
  }: {
    defaultValues?: Partial<T>;
    onSuccess?: (data: T) => void;
    onError?: (error: Error) => void;
  }) {
    const form = useForm<T>({
      resolver: zodResolver(config.schema as unknown as Parameters<typeof zodResolver>[0]),
      defaultValues: (defaultValues ?? {}) as DefaultValues<T>,
      mode: "onChange",
    });

    const handleSubmit = async (data: T) => {
      try {
        await config.onSubmit(data);
        onSuccess?.(data);
      } catch (error) {
        const err = error instanceof Error ? error : new Error("Submission failed");
        onError?.(err);
        throw err;
      }
    };

    return (
      <form onSubmit={form.handleSubmit(handleSubmit as SubmitHandler<T>)} className="crm-form">
        <div className="crm-form-grid">
          {config.fields.map((field) => (
            <FormField key={field.name} field={field} form={form} />
          ))}
        </div>
        <div className="crm-form-actions">
          <button
            type="submit"
            disabled={config.isLoading || !form.formState.isValid}
            className="op-btn op-btn--primary op-btn--sm"
          >
            {config.isLoading
              ? config.submitLabel ?? "Saving..."
              : config.submitLabel ?? "Save"}
          </button>
          {config.onCancel && (
            <button
              type="button"
              onClick={config.onCancel}
              disabled={config.isLoading}
              className="op-btn op-btn--ghost op-btn--sm"
            >
              {config.cancelLabel ?? "Cancel"}
            </button>
          )}
        </div>
      </form>
    );
  };
}

function FormField<T extends FieldValues>({
  field,
  form,
}: {
  field: FormFieldProps;
  form: UseFormReturn<T, unknown, T>;
}) {
  const {
    register,
    formState: { errors },
  } = form;

  const error = errors[field.name];
  const errorMessage = error?.message as string;

  const inputClass = `form-input ${error ? "form-input--error" : ""}`;

  switch (field.type) {
    case "select":
      return (
        <div className={`form-group ${field.className || ""}`}>
          <label className="op-form-label">
            {field.label}
            {field.required && <span className="form-label-required">*</span>}
          </label>
          <select
            {...register(field.name as FieldPath<T>)}
            className={inputClass}
            disabled={field.disabled}
            required={field.required}
          >
            <option value="">{field.placeholder || "Select..."}</option>
            {field.options?.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
          {errorMessage && <span className="op-form-error">{errorMessage}</span>}
        </div>
      );

    case "textarea":
      return (
        <div className={`form-group ${field.className || ""}`} style={{ gridColumn: "1 / -1" }}>
          <label className="op-form-label">
            {field.label}
            {field.required && <span className="form-label-required">*</span>}
          </label>
          <textarea
            {...register(field.name as FieldPath<T>)}
            className={inputClass}
            disabled={field.disabled}
            rows={4}
            required={field.required}
            placeholder={field.placeholder}
          />
          {errorMessage && <span className="op-form-error">{errorMessage}</span>}
        </div>
      );

    default:
      return (
        <div className={`form-group ${field.className || ""}`}>
          <label className="op-form-label">
            {field.label}
            {field.required && <span className="form-label-required">*</span>}
          </label>
          <input
            {...register(field.name as FieldPath<T>)}
            type={field.type || "text"}
            className={inputClass}
            disabled={field.disabled}
            required={field.required}
            placeholder={field.placeholder}
            step={field.type === "number" ? "0.01" : undefined}
          />
          {errorMessage && <span className="op-form-error">{errorMessage}</span>}
        </div>
      );
  }
}

export function InlineForm<T extends FieldValues>({
  form,
  fields,
}: {
  form: UseFormReturn<T, unknown, T>;
  fields: FormFieldProps[];
}) {
  return (
    <div className="crm-form-grid">
      {fields.map((field) => (
        <FormField key={field.name} field={field} form={form} />
      ))}
    </div>
  );
}
