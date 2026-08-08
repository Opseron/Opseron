import React from "react";
import { Link } from "react-router-dom";

export interface PageBreadcrumbItem {
  label: string;
  /** Omit on the current page (renders as plain text). */
  to?: string;
}

interface PageHeaderProps {
  title: string;
  subtitle?: string;
  /** Salesforce / SAP-style object path above the title */
  breadcrumbs?: PageBreadcrumbItem[];
  actions?: React.ReactNode;
}

export function PageHeader({ title, subtitle, breadcrumbs, actions }: PageHeaderProps) {
  return (
    <div className="op-page-header">
      <div className="op-page-header-left">
        {breadcrumbs && breadcrumbs.length > 0 && (
          <nav className="op-breadcrumb" aria-label="Breadcrumb">
            {breadcrumbs.map((crumb, i) => (
              <span key={`${crumb.label}-${i}`} className="op-breadcrumb__segment">
                {i > 0 && <span className="op-breadcrumb__sep" aria-hidden>/</span>}
                {crumb.to ? (
                  <Link to={crumb.to} className="op-breadcrumb__link">
                    {crumb.label}
                  </Link>
                ) : (
                  <span className="op-breadcrumb__current">{crumb.label}</span>
                )}
              </span>
            ))}
          </nav>
        )}
        <h1 className="op-page-title">{title}</h1>
        {subtitle && <p className="op-page-subtitle">{subtitle}</p>}
      </div>
      {actions && <div className="op-header-actions">{actions}</div>}
    </div>
  );
}
