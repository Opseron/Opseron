import React from "react";

export interface FormFieldProps {
  label?: string;
  error?: string;
  helper?: string;
  required?: boolean;
  children: React.ReactNode;
}

export function FormField({ label, error, helper, required, children }: FormFieldProps) {
  return (
    <div className="op-form-field">
      {label && (
        <label className="op-form-field__label">
          {label}
          {required && <span className="op-form-field__req">*</span>}
        </label>
      )}
      {children}
      {error && <span className="op-form-field__err">{error}</span>}
      {helper && !error && <span className="op-form-field__help">{helper}</span>}
    </div>
  );
}

export interface FormSectionProps {
  title?: string;
  description?: string;
  children: React.ReactNode;
}

export function FormSection({ title, description, children }: FormSectionProps) {
  return (
    <div className="op-form-section">
      {title && <h3 className="op-form-section__title">{title}</h3>}
      {description && <p className="op-form-section__desc">{description}</p>}
      <div className="op-form-section__body">{children}</div>
    </div>
  );
}

export interface FormActionsProps {
  children: React.ReactNode;
  align?: "left" | "right" | "center";
}

export function FormActions({ children, align = "right" }: FormActionsProps) {
  return (
    <div className={`op-form-actions op-form-actions--${align}`}>
      {children}
    </div>
  );
}

export interface FormGridProps {
  columns?: 1 | 2 | 3 | 4;
  children: React.ReactNode;
}

export function FormGrid({ columns = 2, children }: FormGridProps) {
  return (
    <div className={`op-form-grid op-grid--${columns}`}>
      {children}
    </div>
  );
}
