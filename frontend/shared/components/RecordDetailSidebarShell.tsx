import React from "react";
import { NavLink, Link } from "react-router-dom";
import { useTranslation } from "react-i18next";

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

export interface SidebarSection {
  id: string;
  title: string;
  content: React.ReactNode;
  defaultOpen?: boolean;
}

export interface RecordDetailSidebarShellProps {
  breadcrumbs: BreadcrumbItem[];
  title: string;
  subtitle?: string;
  status?: StatusConfig;
  actions?: ActionConfig[];
  tabs: TabConfig[];
  sidebarSections: SidebarSection[];
  children: React.ReactNode;
}

const STATUS_COLORS: Record<StatusConfig["color"], { bg: string; text: string; border: string }> = {
  green:  { bg: "var(--op-badge-green-bg)", text: "var(--op-badge-green)", border: "var(--op-badge-green-bg)" },
  yellow: { bg: "var(--op-badge-amber-bg)", text: "var(--op-warning)", border: "var(--op-badge-amber-bg)" },
  red:    { bg: "var(--op-badge-red-bg)", text: "var(--op-danger)", border: "var(--op-badge-red-bg)" },
  blue:   { bg: "var(--op-badge-blue-bg)", text: "var(--op-info)", border: "var(--op-badge-blue-bg)" },
  gray:   { bg: "var(--op-gray-50)", text: "var(--op-secondary)", border: "var(--op-gray-200)" } 
};

export function RecordDetailSidebarShell({
  breadcrumbs,
  title,
  subtitle,
  status,
  actions = [],
  tabs,
  sidebarSections,
  children 
}: RecordDetailSidebarShellProps) {
  const { t } = useTranslation();
  const [openSections, setOpenSections] = React.useState<Record<string, boolean>>(
    sidebarSections.reduce((acc, section) => {
      acc[section.id] = section.defaultOpen !== false;
      return acc;
    }, {} as Record<string, boolean>)
  );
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
    return () => { cancelled = true; };
  }, [moduleName]);

  const statusStyle = status ? STATUS_COLORS[status.color] : null;

  const toggleSection = (id: string) => {
    setOpenSections(prev => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <div className="rds-shell" style={{ display: "flex", flexDirection: "column", minHeight: "100%", background: "var(--op-gray-100)", fontFamily: '"Inter","Salesforce Sans",system-ui,sans-serif' }}>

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

      <div style={{
        background: "#fff",
        borderBottom: "1px solid var(--op-gray-200)",
        padding: "14px 24px 0",
        marginTop: 8 }}>
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 16, flexWrap: "wrap", marginBottom: 12 }}>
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

        <nav
          aria-label={t("recordDetail.tabsAria", "Record tabs")}
          style={{ display: "flex", gap: 0, overflowX: "auto", scrollbarWidth: "none", marginTop: 4 }}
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

      <div style={{ flex: 1, display: "flex", padding: "20px 24px 32px", gap: "24px" }}>
        
        <div style={{ flex: 1, minWidth: 0 }}>
          {moduleAutomations.length > 0 && (
            <section style={{ marginBottom: 16, border: "1px solid var(--op-gray-200)", borderRadius: 8, background: "#fff", padding: "12px 14px" }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: "var(--op-brand)", marginBottom: 8 }}>
                {t("workflows.crossModule.sectionTitle", "Automations")}
              </div>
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
            </section>
          )}
          {children}
        </div>

        <div style={{ width: 360, flexShrink: 0, display: "flex", flexDirection: "column", gap: 16 }}>
          {sidebarSections.map((section) => (
            <div key={section.id} style={{ background: "#fff", border: "1px solid var(--op-gray-200)", borderRadius: 8, overflow: "hidden" }}>
              <button
                onClick={() => toggleSection(section.id)}
                style={{
                  width: "100%",
                  padding: "12px 16px",
                  background: "none",
                  border: "none",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  cursor: "pointer",
                  fontWeight: 600,
                  fontSize: 13,
                  color: "var(--op-brand)",
                }}
              >
                {section.title}
                <span style={{ fontSize: 16, transition: "transform 0.2s", transform: openSections[section.id] ? "rotate(180deg)" : "rotate(0deg)" }}>
                  ▼
                </span>
              </button>
              {openSections[section.id] && (
                <div style={{ padding: "0 16px 16px" }}>
                  {section.content}
                </div>
              )}
            </div>
          ))}
        </div>
        
      </div>
    </div>
  );
}

export default RecordDetailSidebarShell;
