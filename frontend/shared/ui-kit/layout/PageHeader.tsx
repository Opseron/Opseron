import React from "react";

interface Breadcrumb {
  label: string;
  href?: string;
}

interface PageHeaderProps {
  title: string;
  subtitle?: string;
  breadcrumbs?: Breadcrumb[];
  actions?: React.ReactNode;
  onBack?: () => void;
}

export function PageHeader({ title, subtitle, breadcrumbs, actions, onBack }: PageHeaderProps) {
  return (
    <div className="op-page-header">
      {breadcrumbs && breadcrumbs.length > 0 && (
        <nav className="op-page-header__crumbs" aria-label="Breadcrumbs">
          {breadcrumbs.map((crumb, i) => (
            <React.Fragment key={crumb.label}>
              {i > 0 && <span className="op-page-header__sep">/</span>}
              {crumb.href ? (
                <a href={crumb.href} className="op-page-header__crumb-link">{crumb.label}</a>
              ) : (
                <span className="op-page-header__crumb-current">{crumb.label}</span>
              )}
            </React.Fragment>
          ))}
        </nav>
      )}
      <div className="op-page-header__row">
        <div className="op-page-header__left">
          {onBack && (
            <button type="button" onClick={onBack} className="op-page-header__back" aria-label="Go back">
              <svg width="14" height="14" viewBox="0 0 16 16" fill="none">
                <path d="M10 3L5 8l5 5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
              </svg>
            </button>
          )}
          <div>
            <h1 className="op-page-header__title">{title}</h1>
            {subtitle && <p className="op-page-header__sub">{subtitle}</p>}
          </div>
        </div>
        {actions && <div className="op-page-header__actions">{actions}</div>}
      </div>
    </div>
  );
}
