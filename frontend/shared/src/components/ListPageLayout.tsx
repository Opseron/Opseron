import React, { ReactNode } from "react";
import { Search, Plus, Inbox } from "lucide-react";
import { useTranslation } from "react-i18next";

export interface ListPageLayoutProps<T extends string = string> {
  title: string;
  subtitle?: string;
  icon?: React.FC<{ size?: number; color?: string }>;
  onCreateNew?: () => void;
  createButtonLabel?: string;
  createButtonDisabled?: boolean;
  /** Extra action nodes rendered left of the create button */
  additionalActions?: ReactNode;
  /** Bulk-action toolbar — shown above the table when non-null/false */
  actions?: ReactNode;
  searchValue?: string;
  onSearchChange?: (value: string) => void;
  searchPlaceholder?: string;
  tabs?: Array<{ key: T; label: string; count?: number }>;
  activeTab?: T;
  onTabChange?: (tab: T) => void;
  children: ReactNode;
  isLoading?: boolean;
  emptyState?: {
    icon?: React.FC<{ size?: number; color?: string; strokeWidth?: number }>;
    title: string;
    description: string;
    actions?: ReactNode;
  };
  showEmptyState?: boolean;
}

export function ListPageLayout<T extends string = string>({
  title, subtitle, icon: Icon, onCreateNew, createButtonLabel,
  createButtonDisabled = false, additionalActions, actions, searchValue, onSearchChange,
  searchPlaceholder, tabs, activeTab, onTabChange, children,
  isLoading = false, emptyState, showEmptyState = false,
}: ListPageLayoutProps<T>) {
  const { t } = useTranslation();
  return (
    <div className="op-page">

      {/* ── Page header ─────────────────────────────────────────────────── */}
      <div className="op-page-header">
        <div className="op-page-header-left">
          <div className="op-title-row">
            {Icon && <Icon size={18} color="var(--op-accent)" />}
            <h1 className="op-page-title">{title}</h1>
          </div>
          {subtitle && <p className="op-page-subtitle">{subtitle}</p>}
        </div>

        <div className="op-header-actions">
          {additionalActions}
          {onCreateNew && (
            <button
              onClick={onCreateNew}
              disabled={createButtonDisabled}
              className="op-btn op-btn--primary op-btn--sm"
              aria-label={createButtonLabel}
            >
              <Plus size={14} strokeWidth={2.5} />
              <span>{createButtonLabel ?? t("listPageLayout.new", "New")}</span>
            </button>
          )}
        </div>
      </div>

      {/* ── Tabs ────────────────────────────────────────────────────────── */}
      {tabs && tabs.length > 0 && (
        <div className="op-tabs">
          {tabs.map((tab) => (
            <button
              key={String(tab.key)}
              onClick={() => onTabChange?.(tab.key)}
              className={`op-tab${activeTab === tab.key ? " op-tab--active" : ""}`}
            >
              {tab.label}
              {tab.count !== undefined && (
                <span className="op-tab-count">{tab.count}</span>
              )}
            </button>
          ))}
        </div>
      )}

      {/* ── Content card ────────────────────────────────────────────────── */}
      <div className="op-section-card">

        {/* Toolbar: search + bulk actions */}
        {(onSearchChange || actions) && (
          <div className="op-toolbar">
            {onSearchChange && (
              <div className="op-search-wrap">
                <Search size={13} strokeWidth={2} className="op-search-icon" />
                <input
                  className="op-search-input"
                  placeholder={searchPlaceholder ?? t("listPageLayout.searchPlaceholder", "Search\u2026")}
                  value={searchValue}
                  onChange={(e) => onSearchChange(e.target.value)}
                />
              </div>
            )}
            {actions && <div className="op-bulk-actions">{actions}</div>}
          </div>
        )}

        {/* Body */}
        {isLoading ? (
          <div className="op-loading">
            <span className="op-spinner" />
          </div>
        ) : showEmptyState && emptyState ? (
          <div className="op-empty">
            <div className="op-empty-icon">
              {emptyState.icon
                ? <emptyState.icon size={26} strokeWidth={1.5} color="var(--op-accent)" />
                : <Inbox size={26} color="var(--op-accent)" />
              }
            </div>
            <div className="op-empty-title">{emptyState.title}</div>
            <div className="op-empty-desc">{emptyState.description}</div>
            {emptyState.actions && <div className="op-empty-actions">{emptyState.actions}</div>}
          </div>
        ) : (
          <div className="op-content">{children}</div>
        )}
      </div>
    </div>
  );
}
