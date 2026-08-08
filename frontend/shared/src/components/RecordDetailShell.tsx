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
    <div className="rds-shell" style={{ display: "flex", flexDirection: "column", minHeight: "100%", background: "var(--op-gray-100)", fontFamily: '"Inter","Salesforce Sans",system-ui,sans-serif' }}>

      {/* Breadcrumbs */}
      <nav aria-label={t("recordDetail.breadcrumbAria", "Breadcrumb")} style={{ padding: "10px 24px 0", display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
        {breadcrumbs.map((crumb, i) => (
          <React.Fragment key={crumb.href}>
            {i > 0 && <span style={{ color: "var(--op-gray-400)", fontSize: 12 }}>/</span>}
            {i < breadcrumbs.length - 1 ? (
              <Link
                to={crumb.href}
                style={{ fontSize: 12, color: "var(--op-muted)", textDecoration: "none", fontWeight: 500 }}
                onMouseEnter={e => { (e.currentTarget as HTMLAnchorElement).style.color = "var(--op-text)"; }}
                onMouseLeave={e => { (e.currentTarget as HTMLAnchorElement).style.color = "var(--op-muted)"; }}
              >
                {crumb.label}
              </Link>
            ) : (
              <span style={{ fontSize: 12, color: "var(--op-text)", fontWeight: 600 }}>{crumb.label}</span>
            )}
          </React.Fragment>
        ))}
      </nav>

      {/* Header: title, status, actions */}
      <div style={{
        background: "#fff",
        borderBottom: "1px solid var(--op-gray-200)",
        padding: "14px 24px 0",
        marginTop: 8 }}>
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 16, flexWrap: "wrap", marginBottom: 12 }}>
          {/* Title + subtitle */}
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <h1 style={{ margin: 0, fontSize: 20, fontWeight: 700, color: "var(--op-text)", letterSpacing: "-0.025em", lineHeight: 1.2 }}>
                {title}
              </h1>
              {status && statusStyle && (
                <span style={{
                  display: "inline-flex",
                  alignItems: "center",
                  padding: "2px 10px",
                  borderRadius: 9999,
                  fontSize: 11,
                  fontWeight: 700,
                  letterSpacing: "0.04em",
                  textTransform: "uppercase",
                  background: statusStyle.bg,
                  color: statusStyle.text,
                  border: `1px solid ${statusStyle.border}`,
                  flexShrink: 0 }}>
                  {status.label}
                </span>
              )}
            </div>
            {subtitle && (
              <p style={{ margin: "4px 0 0", fontSize: 13, color: "var(--op-muted)" }}>{subtitle}</p>
            )}
          </div>

          {/* Actions */}
          {actions.length > 0 && (
            <div style={{ display: "flex", gap: 8, flexShrink: 0, flexWrap: "wrap", alignItems: "center" }}>
              {actions.map((action, i) => {
                const v = action.variant ?? (i === 0 ? "primary" : "secondary");
                return (
                  <button
                    key={i}
                    type="button"
                    onClick={action.onClick}
                    className={`op-btn op-btn--${v} op-btn--sm`}
                    style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
                  >
                    {action.icon}
                    {action.label}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Tab bar */}
        <nav
          aria-label={t("recordDetail.tabsAria", "Record tabs")}
          style={{ display: "flex", gap: "var(--op-space-2, 8px)", overflowX: "auto", scrollbarWidth: "none", marginTop: 4 }}
        >
          {tabs.map(tab => (
            <NavLink
              key={tab.id}
              to={tab.href}
              end
              style={({ isActive }) => ({
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                padding: "10px 16px",
                fontSize: 13,
                fontWeight: isActive ? 700 : 500,
                color: isActive ? "var(--op-accent)" : "var(--op-muted)",
                borderBottom: isActive ? "2px solid var(--op-accent)" : "2px solid transparent",
                textDecoration: "none",
                whiteSpace: "nowrap",
                transition: "color 0.15s, border-color 0.15s",
                flexShrink: 0 })}
            >
              {tab.icon}
              {tab.label}
              {tab.badge !== undefined && tab.badge > 0 && (
                <span style={{
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  minWidth: 18,
                  height: 18,
                  padding: "0 5px",
                  borderRadius: 9999,
                  fontSize: 10,
                  fontWeight: 700,
                  background: "var(--op-gray-200)",
                  color: "var(--op-secondary)" }}>
                  {tab.badge > 99 ? "99+" : tab.badge}
                </span>
              )}
            </NavLink>
          ))}
        </nav>
      </div>

      {/* Tab content */}
      <div style={{ flex: 1, padding: "20px 24px 32px" }}>
        <section style={{ marginBottom: 16, border: "1px solid var(--op-gray-200)", borderRadius: 8, background: "#fff", padding: "12px 14px" }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: "var(--op-brand)", marginBottom: 8 }}>
            {t("workflows.crossModule.sectionTitle", "Automations")}
          </div>
          {moduleAutomations.length === 0 ? (
            <div style={{ fontSize: 12, color: "var(--op-muted)" }}>{t("workflows.crossModule.empty", "No active automations for this module.")}</div>
          ) : (
            <div style={{ display: "grid", gap: 6 }}>
              {moduleAutomations.map((workflow) => (
                <div key={workflow.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 12 }}>
                  <span style={{ color: "var(--op-brand)" }}>{workflow.name}</span>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 10 }}>
                    <span style={{ fontSize: 11, color: "var(--op-badge-green)", fontWeight: 600 }}>{workflow.status}</span>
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
