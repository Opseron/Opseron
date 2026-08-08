/**
 * FormField – Reusable labeled input wrapper.
 *
 * TODO:
 * - Add support for password toggle (show/hide)
 * - Add character count for textareas
 * - Add async validation support (e.g., check email availability)
 * - Add tooltip on label for complex fields
 */

import React from "react";

interface FormFieldProps {
  label: string;
  required?: boolean;
  error?: string;
  hint?: string;
  children: React.ReactNode;
}

export function FormField({ label, required, error, hint, children }: FormFieldProps) {
  return (
    <div className="op-form-group">
      <label className={`op-form-label ${required ? "form-label-required" : ""}`}>
        {label}
      </label>
      {children}
      {hint && !error && <p className="form-hint">{hint}</p>}
      {error && <p className="op-form-error">{error}</p>}
    </div>
  );
}

export default FormField;
