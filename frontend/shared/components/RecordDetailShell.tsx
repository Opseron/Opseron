import React from "react";
import { NavLink, Link } from "react-router-dom";
import { useTranslation } from "react-i18next";

// ─── Types ────────────────────────────────────────────────────────────────────

export interface BreadcrumbItem {
  label: string;
  href: string;
}

export interface StatusConfig {
  label: string;
  color: "green" | "yellow" | "red" | "blue" | "gray";
}

export interface ActionConfig {
  label: string;
  onClick: () => void;
  variant?: "primary" | "secondary" | "danger";
  icon?: React.ReactNode;
}

export interface TabConfig {
  id: string;
  label: string;
  href: string;
  icon?: React.ReactNode;
  badge?: number;
}

export interface RecordDetailShellProps {
  breadcrumbs: BreadcrumbItem[];
  title: string;
  subtitle?: string;
  status?: StatusConfig;
  actions?: ActionConfig[];
  tabs: TabConfig[];
  children: React.ReactNode;
}

// ─── Status color map ─────────────────────────────────────────────────────────

const STATUS_COLORS: Record<StatusConfig["color"], { bg: string; text: string; border: string }> = {
  green:  { bg: "var(--op-badge-green-bg)", text: "var(--op-badge-green)", border: "var(--op-badge-green-bg)" },
  yellow: { bg: "var(--op-badge-amber-bg)", text: "var(--op-warning)", border: "var(--op-badge-amber-bg)" },
  red:    { bg: "var(--op-badge-red-bg)", text: "var(--op-danger)", border: "var(--op-badge-red-bg)" },
  blue:   { bg: "var(--op-badge-blue-bg)", text: "var(--op-info)", border: "var(--op-badge-blue-bg)" },
  gray:   { bg: "var(--op-gray-50)", text: "var(--op-secondary)", border: "var(--op-gray-200)" } };

// ─── RecordDetailShell ────────────────────────────────────────────────────────

/**
 * Salesforce-style record detail page shell.
 * Renders breadcrumbs, title/subtitle, status badge, action buttons,
 * and a horizontal tab bar. Tab content is rendered via children (React Router Outlet).
 */
export function RecordDetailShell({
  breadcrumbs,
  title,
  subtitle,
  status,
  actions = [],
  tabs,
  children }: RecordDetailShellProps) {
  const { t } = useTranslation();
  const [moduleAutomations, setModuleAutomations] = React.useState<Array<{ id: string; name: string; status: string }>>([]);
  const moduleName = React.useMemo(() => {
    if (typeof window === "undefined") return "";
    const first = window.location.pathname.split("/").filter(Boolean)[0];
    return first ?? "";
  }, []);
  React.useEffect(() => {
    if (!moduleName) return;
    let cancelled = false;
    const run = async () => {
      try {
        const response = await fetch(`/api/workflows?module=${encodeURIComponent(moduleName)}`, { credentials: "include" });
        if (!response.ok) return;
        const json = await response.json();
        const rows = Array.isArray(json) ? json : Array.isArray(json?.items) ? json.items : [];
        const active = rows
          .filter((row: { status?: string }) => row.status === "active")
          .map((row: { id: string; name?: string; status?: string }) => ({ id: row.id, name: row.name ?? row.id, status: row.status ?? "active" }));
        if (!cancelled) setModuleAutomations(active);
      } catch {
        if (!cancelled) setModuleAutomations([]);
      }
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [moduleName]);

  const statusStyle = status ? STATUS_COLORS[status.color] : null;

  return (
    <div className="rds-shell">

      {/* Breadcrumbs */}
      <nav className="rds-breadcrumbs" aria-label={t("recordDetail.breadcrumbAria", "Breadcrumb")}>
        {breadcrumbs.map((crumb, i) => (
          <React.Fragment key={crumb.href}>
            {i > 0 && <span className="rds-breadcrumb-sep">/</span>}
            {i < breadcrumbs.length - 1 ? (
              <Link to={crumb.href} className="rds-breadcrumb-link">{crumb.label}</Link>
            ) : (
              <span className="rds-breadcrumb-current">{crumb.label}</span>
            )}
          </React.Fragment>
        ))}
      </nav>

      {/* Header: title, status, actions */}
      <div className="rds-header">
        <div className="rds-header-inner">
          {/* Title + subtitle */}
          <div className="rds-title-area">
            <div className="rds-title-row">
              <h1 className="rds-title">{title}</h1>
              {status && statusStyle && (
                <span className="rds-status-badge" style={{ background: statusStyle.bg, color: statusStyle.text, border: `1px solid ${statusStyle.border}` }}>
                  {status.label}
                </span>
              )}
            </div>
            {subtitle && <p className="rds-subtitle">{subtitle}</p>}
          </div>

          {/* Actions */}
          {actions.length > 0 && (
            <div className="rds-actions">
              {actions.map((action, i) => {
                const v = action.variant ?? (i === 0 ? "primary" : "secondary");
                return (
                  <button key={i} type="button" onClick={action.onClick} className={`op-btn op-btn--${v} op-btn--sm`} style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                    {action.icon}
                    {action.label}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Tab bar */}
        <nav className="rds-tabs" aria-label={t("recordDetail.tabsAria", "Record tabs")}>
          {tabs.map(tab => (
            <NavLink
              key={tab.id}
              to={tab.href}
              end
              className={({ isActive }) => `rds-tab${isActive ? " rds-tab--active" : ""}`}
            >
              {tab.icon}
              {tab.label}
              {tab.badge !== undefined && tab.badge > 0 && (
                <span className="rds-tab-badge">{tab.badge > 99 ? "99+" : tab.badge}</span>
              )}
            </NavLink>
          ))}
        </nav>
      </div>

      {/* Tab content */}
      <div className="rds-content">
        <section className="rds-automations-section">
          <div className="rds-automations-title">{t("workflows.crossModule.sectionTitle", "Automations")}</div>
          {moduleAutomations.length === 0 ? (
            <div className="rds-automations-empty">{t("workflows.crossModule.empty", "No active automations for this module.")}</div>
          ) : (
            <div className="rds-automations-grid">
              {moduleAutomations.map((workflow) => (
                <div key={workflow.id} className="rds-automation-item">
                  <span className="rds-automation-name">{workflow.name}</span>
                  <span className="rds-automation-status">
                    <span style={{ color: "var(--op-success)" }}>{workflow.status}</span>
                    <Link to={`/workflows/${workflow.id}`} style={{ color: "var(--op-accent)", textDecoration: "none", fontWeight: 600 }}>
                      {t("workflows.open", "Open")}
                    </Link>
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
        {children}
      </div>
    </div>
  );
}

export default RecordDetailShell;
