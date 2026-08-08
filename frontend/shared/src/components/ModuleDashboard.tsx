/**
 * ModuleDashboard — Salesforce Lightning Design System layout
 * Supports per-module widget customization (add / remove / reset).
 */
import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { PageHeader, type PageBreadcrumbItem } from "../../components/layout/PageHeader";
import { ModuleKpiCard } from "./ModuleKpiCard.js";
import type { KpiCard } from "./ModuleKpiCard.js";

export type { PageBreadcrumbItem };

export type { KpiCard };

export interface QuickAction {
  label: string;
  icon?: React.ReactNode;
  onClick: () => void;
  variant?: "primary" | "secondary" | "ghost";
}

export interface DashboardWidget {
  /** Stable ID used to persist visibility. Must be unique within the dashboard. */
  id?: string;
  title: string;
  colSpan?: number;
  rowSpan?: number;
  content: React.ReactNode;
  contentHeight?: number;
  viewReportHref?: string;
  onViewReport?: () => void;
  isLoading?: boolean;
  className?: string;
}

export interface ModuleDashboardProps {
  title: string;
  subtitle?: string;
  breadcrumbs?: PageBreadcrumbItem[];
  kpis: KpiCard[];
  widgets?: DashboardWidget[];
  /** Legacy: single primary chart */
  primaryChart?: React.ReactNode;
  chart?: React.ReactNode;
  /** Legacy: secondary panel */
  secondaryPanel?: React.ReactNode;
  activityFeed?: React.ReactNode;
  tables?: React.ReactNode;
  quickActions?: QuickAction[];
  isLoading?: boolean;
  /** Module identifier — used for scoping the catalogue */
  module?: string;
  /** Widgets available to add (shown in catalogue drawer) */
  availableWidgets?: Array<{ id: string; title: string; description?: string; type?: string }>;
  /** Called when user adds a widget from the catalogue */
  onAddWidget?: (widgetId: string) => void;
  /** Called when user removes a widget via the × button */
  onRemoveWidget?: (widgetId: string) => void;
  /** Called when user clicks "Reset to defaults" */
  onResetWidgets?: () => void;
}

/* ── WidgetCard ─────────────────────────────────────────────────────────────── */
function WidgetCard({
  widget,
  isEditing,
  onRemove }: {
  widget: DashboardWidget;
  isEditing: boolean;
  onRemove?: (id: string) => void;
}) {
  const { t } = useTranslation();
  const { title, content, contentHeight = 260, onViewReport, isLoading, id } = widget;

  return (
    <div className={`op-module-widget-card${isEditing ? " op-module-widget-card--editing" : ""}`}>
      <div className="op-module-widget-card__header">
        <span className="op-module-widget-card__title">{title}</span>
        <div className="op-module-widget-card__header-actions">
          {isEditing && id && onRemove ? (
            <button
              type="button"
              aria-label={t("dashboard.removeWidget", "Remove widget")}
              className="op-module-widget-card__remove-btn"
              onClick={() => onRemove(id)}
            >
              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true">
                <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
              </svg>
            </button>
          ) : (
            <>
              <select aria-label={t("moduleDashboard.allFilters", "All Filters")} className="op-module-widget-card__filter-select">
                <option>{t("moduleDashboard.allFilters", "All Filters")}</option>
              </select>
              <button type="button" aria-label={t("dashboard.widget.menu", "Widget options")} className="op-module-widget-card__menu-btn">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <circle cx="12" cy="5" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="12" cy="19" r="1.5"/>
                </svg>
              </button>
            </>
          )}
        </div>
      </div>

      <div className="op-module-widget-card__body" style={{ minHeight: contentHeight }}>
        {isLoading
          ? <div className="op-skeleton" style={{ width: "100%", height: contentHeight, borderRadius: 4 }} />
          : content}
      </div>

      {onViewReport && !isEditing && (
        <div className="op-module-widget-card__footer">
          <button type="button" onClick={onViewReport} className="op-module-widget-card__view-report">
            {t("moduleDashboard.viewReport", "View Report")}
            <svg width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden="true">
              <path d="M2 5h6M5 2l3 3-3 3" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"/>
            </svg>
          </button>
        </div>
      )}
    </div>
  );
}

/* ── WidgetCatalogue drawer ─────────────────────────────────────────────────── */
function WidgetCatalogue({
  available,
  onAdd,
  onClose }: {
  available: Array<{ id: string; title: string; description?: string; type?: string }>;
  onAdd: (id: string) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [search, setSearch] = useState("");
const filtered = available.filter(
    (w) => !search || w.title?.toLowerCase().includes(search.toLowerCase()) || (w.description ?? "").toLowerCase().includes(search.toLowerCase())
  );

  return (
    <>
      <div className="op-module-catalogue-backdrop" onClick={onClose} aria-hidden="true" />
      <div className="op-module-catalogue-drawer" role="dialog" aria-label={t("dashboard.widgetGallery", "Widget Gallery")}>
        <div className="op-module-catalogue-drawer__header">
          <div>
            <div className="op-module-catalogue-drawer__title">{t("dashboard.widgetGallery", "Widget Gallery")}</div>
            <div className="op-module-catalogue-drawer__subtitle">{filtered.length} {t("dashboard.widgetsAvailable", "widgets available")}</div>
          </div>
          <button type="button" className="op-module-catalogue-drawer__close" onClick={onClose} aria-label={t("actions.close", "Close")}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
            </svg>
          </button>
        </div>

        <div className="op-module-catalogue-drawer__search">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"
            style={{ position: "absolute", left: 26, top: "50%", transform: "translateY(-50%)", color: "var(--op-muted)", pointerEvents: "none" }}>
            <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
          </svg>
          <input
            type="search"
            placeholder={t("actions.search", "Search widgets…")}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="op-module-catalogue-drawer__search-input"
            autoFocus
          />
        </div>

        <div className="op-module-catalogue-drawer__body">
          {filtered.length === 0 ? (
            <div className="op-module-catalogue-drawer__empty">
              <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true" style={{ color: "var(--op-muted)", marginBottom: 8 }}>
                <rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/>
                <rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>
              </svg>
              <span>{t("dashboard.noWidgetsFound", "No widgets found")}</span>
            </div>
          ) : filtered.map((w) => (
            <div key={w.id} className="op-module-catalogue-item">
              <div className="op-module-catalogue-item__icon">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
                  <rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/>
                  <rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>
                </svg>
              </div>
              <div className="op-module-catalogue-item__info">
                <span className="op-module-catalogue-item__title">{w.title}</span>
                {w.description && <span className="op-module-catalogue-item__desc">{w.description}</span>}
                {w.type && <span className="op-module-catalogue-item__type">{w.type.replace(/-/g, " ")}</span>}
              </div>
              <button type="button" className="op-module-catalogue-item__add" onClick={() => { onAdd(w.id); onClose(); }}>
                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true">
                  <line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>
                </svg>
                {t("actions.add", "Add")}
              </button>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}

/* ── ModuleDashboard ─────────────────────────────────────────────────────────── */
export function ModuleDashboard({
  title, subtitle, breadcrumbs, kpis, widgets, primaryChart, chart,
  secondaryPanel, activityFeed, tables, quickActions = [],
  isLoading, module: _module, availableWidgets = [],
  onAddWidget, onRemoveWidget, onResetWidgets }: ModuleDashboardProps) {
  const { t } = useTranslation();
  const [isEditing, setIsEditing] = useState(false);
  const [showCatalogue, setShowCatalogue] = useState(false);

  const handleDone = () => { setIsEditing(false); setShowCatalogue(false); };

  const resolvedChart     = primaryChart ?? chart;
  const resolvedSecondary = secondaryPanel ?? activityFeed;
  const visibleKpis       = kpis.slice(0, 6);
  const visibleActions    = quickActions.slice(0, 3);
  const canCustomize      = !!(onAddWidget || onRemoveWidget);

  const widgetList: DashboardWidget[] = widgets ?? (
    resolvedChart || resolvedSecondary ? [
      ...(resolvedChart ? [{ id: "__primary__", title: t("dashboard.analyticsOverview", "Analytics Overview"), colSpan: resolvedSecondary ? 8 : 12, content: resolvedChart, contentHeight: 320 }] : []),
      ...(resolvedSecondary ? [{ id: "__secondary__", title: t("dashboard.recentActivityTitle", "Recent Activity"), colSpan: 4, content: resolvedSecondary, contentHeight: 320 }] : []),
    ] : []
  );

  const headerActions = (
    <>
      {visibleActions.map((action, i) => {
        const v = action.variant ?? (i === 0 ? "primary" : "secondary");
        return (
          <button key={i} type="button" onClick={action.onClick}
            className={`op-btn op-btn--${v === "primary" ? "primary" : v === "ghost" ? "ghost" : "secondary"} op-btn--sm`}>
            {action.icon}{action.label}
          </button>
        );
      })}
      {canCustomize && !isEditing && (
        <button type="button" className="op-btn op-btn--secondary op-btn--sm" onClick={() => setIsEditing(true)}>
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/>
          </svg>
          {t("dashboard.customize", "Customize")}
        </button>
      )}
    </>
  );

  return (
    <div className="op-module-dashboard workspace-page">

      <div className="op-module-dashboard__header">
        <PageHeader title={title} subtitle={subtitle} breadcrumbs={breadcrumbs} actions={headerActions} />
      </div>

      {/* Edit bar */}
      {isEditing && (
        <div className="op-edit-bar">
          <div className="op-edit-bar__left">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true" style={{ color: "var(--op-accent)" }}>
              <path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/>
            </svg>
            <span className="op-edit-bar__label">
              {t("dashboard.editMode", "Edit Mode")} — {t("dashboard.editModeHint", "click × to remove a widget")}
            </span>
          </div>
          <div className="op-edit-bar__actions">
            {onResetWidgets && (
              <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={onResetWidgets}>
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                  <polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 .49-4.95"/>
                </svg>
                {t("dashboard.resetDefaults", "Reset")}
              </button>
            )}
            {onAddWidget && availableWidgets.length > 0 && (
              <button type="button" className="op-btn op-btn--secondary op-btn--sm" onClick={() => setShowCatalogue(true)}>
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true">
                  <line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>
                </svg>
                {t("dashboard.addWidget", "Add Widget")}
              </button>
            )}
            <button type="button" className="op-btn op-btn--primary op-btn--sm" onClick={handleDone}>
              {t("dashboard.done", "Done")}
            </button>
          </div>
        </div>
      )}

      {/* Content */}
      <div className="op-module-dashboard__body">

        {/* KPI Bar */}
        <div className="op-module-kpi-bar" aria-label={t("moduleDashboard.kpiBar", "Key performance indicators")}
          style={{ gridTemplateColumns: `repeat(${Math.min(visibleKpis.length, 5)}, 1fr)` }}>
          {isLoading && visibleKpis.length === 0
            ? Array.from({ length: 5 }).map((_, i) => <ModuleKpiCard key={i} label="" value="" isLoading />)
            : visibleKpis.map((kpi, i) => <ModuleKpiCard key={i} {...kpi} isLoading={isLoading && !kpi.value} />)}
        </div>

        {/* Widget Grid */}
        {widgetList.length > 0 && (
          <div className="op-module-widget-grid">
            {widgetList.map((widget, i) => (
              <div key={widget.id ?? i} style={{ gridColumn: `span ${widget.colSpan ?? 4}`, gridRow: widget.rowSpan ? `span ${widget.rowSpan}` : undefined }}>
                <WidgetCard widget={{ ...widget, isLoading: widget.isLoading ?? isLoading }} isEditing={isEditing} onRemove={onRemoveWidget} />
              </div>
            ))}
          </div>
        )}

        {/* Tables */}
        {tables && (
          <div className="op-module-dashboard__tables">
            {isLoading ? <div className="op-skeleton" style={{ width: "100%", height: 200, borderRadius: 4 }} /> : tables}
          </div>
        )}
      </div>

      {/* Catalogue drawer */}
      {showCatalogue && onAddWidget && (
        <WidgetCatalogue available={availableWidgets} onAdd={onAddWidget} onClose={() => setShowCatalogue(false)} />
      )}

      {/* Scoped CSS */}
      <style>{`
        .op-module-dashboard { min-height:100%; background:var(--op-gray-100); display:flex; flex-direction:column; font-family:"Inter","Salesforce Sans",system-ui,sans-serif; position:relative; }
        .op-module-dashboard__header { background:transparent; padding:20px 24px 10px; display:flex; align-items:flex-start; justify-content:space-between; gap:16px; flex-wrap:wrap; }
        .op-module-dashboard__title { margin:0; font-size:22px; font-weight:700; color:var(--op-text); letter-spacing:-0.025em; line-height:1.2; }
        .op-module-dashboard__subtitle { margin:4px 0 0; font-size:13px; color:var(--op-muted); }
        .op-module-dashboard__actions { display:flex; gap:8px; flex-shrink:0; flex-wrap:wrap; align-items:center; }
        .op-edit-bar { background:var(--op-success-bg); border:1px solid rgba(34,197,94,0.25); border-radius:12px; margin:0 24px 8px; padding:10px 16px; display:flex; align-items:center; justify-content:space-between; gap:12px; flex-wrap:wrap; flex-shrink:0; }
        .op-edit-bar__left { display:flex; align-items:center; gap:8px; }
        .op-edit-bar__label { font-size:12px; font-weight:600; color:var(--op-badge-green); }
        .op-edit-bar__actions { display:flex; align-items:center; gap:8px; }
        .op-module-dashboard__body { padding:0 20px 32px; display:flex; flex-direction:column; gap:16px; }
        .op-module-kpi-bar { display:grid; gap:14px; }
        .op-module-widget-grid { display:grid; grid-template-columns:repeat(12,1fr); gap:14px; align-items:start; }

        .op-module-widget-card {
          background:var(--op-white);
          border:1px solid var(--op-gray-200);
          border-radius:16px;
          box-shadow:0 1px 4px rgba(0,0,0,0.04);
          display:flex; flex-direction:column; overflow:hidden; height:100%;
          transition:box-shadow 0.2s ease, transform 0.2s ease;
        }
        .op-module-widget-card:hover { box-shadow:0 6px 20px rgba(0,0,0,0.08); transform:translateY(-2px); }
        .op-module-widget-card--editing { border-color:rgba(34,197,94,0.4); box-shadow:0 0 0 3px rgba(34,197,94,0.1); }

        .op-module-widget-card__header {
          display:flex; align-items:center; justify-content:space-between;
          padding:14px 18px 10px; border-bottom:1px solid var(--op-gray-100);
          background:var(--op-white); flex-shrink:0; min-height:46px;
        }
        .op-module-widget-card__title { font-size:13px; font-weight:700; color:var(--op-text); letter-spacing:-0.01em; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
        .op-module-widget-card__header-actions { display:flex; align-items:center; gap:6px; flex-shrink:0; }
        .op-module-widget-card__filter-select { font-size:11px; color:var(--op-muted); background:var(--op-gray-100); border:1px solid var(--op-gray-200); border-radius:8px; padding:3px 20px 3px 8px; cursor:pointer; font-family:inherit; appearance:none; background-image:url("data:image/svg+xml,%3Csvg width='8' height='5' viewBox='0 0 8 5' fill='none' xmlns='http://www.w3.org/2000/svg'%3E%3Cpath d='M1 1L4 4L7 1' stroke='%238a94a6' stroke-width='1.2' stroke-linecap='round'/%3E%3C/svg%3E"); background-repeat:no-repeat; background-position:right 5px center; height:24px; line-height:1; }
        .op-module-widget-card__filter-select:focus { outline:none; border-color:var(--op-chart-5); box-shadow:0 0 0 3px rgba(34,197,94,0.12); }
        .op-module-widget-card__menu-btn { background:none; border:none; cursor:pointer; color:var(--op-muted); padding:4px 5px; border-radius:8px; display:flex; align-items:center; justify-content:center; line-height:1; transition:background 0.15s; }
        .op-module-widget-card__menu-btn:hover { background:var(--op-gray-100); color:var(--op-secondary); }
        .op-module-widget-card__remove-btn { display:flex; align-items:center; justify-content:center; width:22px; height:22px; border-radius:50%; background:var(--op-danger); border:none; cursor:pointer; color:#fff; transition:all 0.15s; flex-shrink:0; }
        .op-module-widget-card__remove-btn:hover { background:var(--op-badge-red); transform:scale(1.1); }
        .op-module-widget-card__body { flex:1; padding:14px 18px; position:relative; overflow:hidden; }
        .op-module-widget-card__footer { padding:10px 18px; border-top:1px solid var(--op-gray-100); background:var(--op-white); flex-shrink:0; }
        .op-module-widget-card__view-report { background:none; border:none; cursor:pointer; color:var(--op-chart-5); font-size:12px; font-weight:600; padding:0; font-family:inherit; display:inline-flex; align-items:center; gap:4px; transition:opacity 0.15s; }
        .op-module-widget-card__view-report:hover { opacity:0.75; }

        .op-module-dashboard__tables { display:flex; flex-direction:column; gap:14px; }

        .op-module-catalogue-backdrop { position:fixed; inset:0; background:rgba(17,24,39,0.35); z-index:500; animation:op-module-fade-in 0.15s ease; backdrop-filter:blur(4px); }
        .op-module-catalogue-drawer { position:fixed; top:0; right:0; bottom:0; width:360px; background:#fff; border-left:1px solid var(--op-gray-200); box-shadow:-8px 0 32px rgba(0,0,0,0.1); z-index:501; display:flex; flex-direction:column; animation:op-module-slide-in 0.2s cubic-bezier(0.4,0,0.2,1); border-radius:20px 0 0 20px; }
        @keyframes op-module-fade-in { from{opacity:0} to{opacity:1} }
        @keyframes op-module-slide-in { from{transform:translateX(100%)} to{transform:translateX(0)} }
        .op-module-catalogue-drawer__header { display:flex; align-items:flex-start; justify-content:space-between; padding:20px 20px 16px; border-bottom:1px solid var(--op-gray-200); flex-shrink:0; }
        .op-module-catalogue-drawer__title { font-size:15px; font-weight:700; color:var(--op-text); letter-spacing:-0.01em; }
        .op-module-catalogue-drawer__subtitle { font-size:12px; color:var(--op-muted); margin-top:2px; }
        .op-module-catalogue-drawer__close { background:var(--op-gray-100); border:none; cursor:pointer; color:var(--op-muted); padding:6px; border-radius:10px; display:flex; align-items:center; justify-content:center; transition:all 0.15s; flex-shrink:0; }
        .op-module-catalogue-drawer__close:hover { background:var(--op-gray-200); color:var(--op-secondary); }
        .op-module-catalogue-drawer__search { padding:12px 16px; border-bottom:1px solid var(--op-gray-200); position:relative; flex-shrink:0; }
        .op-module-catalogue-drawer__search-input { width:100%; height:36px; padding:0 12px 0 34px; border:1px solid var(--op-gray-200); border-radius:10px; font-size:13px; font-family:inherit; background:var(--op-gray-100); color:var(--op-text); box-sizing:border-box; outline:none; transition:all 0.15s; }
        .op-module-catalogue-drawer__search-input:focus { border-color:var(--op-chart-5); background:#fff; box-shadow:0 0 0 3px rgba(34,197,94,0.12); }
        .op-module-catalogue-drawer__body { flex:1; overflow-y:auto; padding:8px 0; }
        .op-module-catalogue-drawer__empty { display:flex; flex-direction:column; align-items:center; justify-content:center; padding:40px 20px; color:var(--op-muted); font-size:13px; text-align:center; gap:4px; }
        .op-module-catalogue-item { display:flex; align-items:center; gap:12px; padding:12px 16px; border-bottom:1px solid var(--op-gray-100); transition:background 0.15s; }
        .op-module-catalogue-item:last-child { border-bottom:none; }
        .op-module-catalogue-item:hover { background:var(--op-gray-100); }
        .op-module-catalogue-item__icon { width:36px; height:36px; border-radius:10px; background:var(--op-success-bg); color:var(--op-chart-5); display:flex; align-items:center; justify-content:center; flex-shrink:0; }
        .op-module-catalogue-item__info { flex:1; min-width:0; display:flex; flex-direction:column; gap:2px; }
        .op-module-catalogue-item__title { font-size:13px; font-weight:600; color:var(--op-text); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
        .op-module-catalogue-item__desc { font-size:11px; color:var(--op-muted); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
        .op-module-catalogue-item__type { font-size:10px; color:var(--op-chart-5); text-transform:capitalize; font-weight:600; }
        .op-module-catalogue-item__add { display:inline-flex; align-items:center; gap:4px; height:28px; padding:0 12px; border-radius:8px; border:1px solid var(--op-chart-5); background:#fff; color:var(--op-chart-5); font-size:12px; font-weight:600; cursor:pointer; font-family:inherit; flex-shrink:0; transition:all 0.15s; }
        .op-module-catalogue-item__add:hover { background:var(--op-success-bg); }

        .op-module-kpi-card { border-radius:14px !important; }

        @media (max-width:1280px) { .op-module-kpi-bar { grid-template-columns:repeat(3,1fr) !important; } }
        @media (max-width:1023px) { .op-module-widget-grid > div { grid-column:span 12 !important; } .op-module-kpi-bar { grid-template-columns:repeat(2,1fr) !important; } .op-module-catalogue-drawer { width:100%; border-radius:20px 20px 0 0; top:auto; height:80vh; } }
        @media (max-width:639px) { .op-module-kpi-bar { grid-template-columns:1fr !important; } .op-module-dashboard__body { padding:0 12px 24px; } }

        [data-theme="night-shift"] .op-module-dashboard { background:var(--op-brand); }
        [data-theme="night-shift"] .op-module-widget-card { background:var(--op-brand-lt); border-color:var(--op-gray-700); }
        [data-theme="night-shift"] .op-module-widget-card:hover { box-shadow:0 6px 20px rgba(0,0,0,0.3); }
        [data-theme="night-shift"] .op-module-widget-card__header { background:var(--op-brand-lt); border-color:var(--op-gray-700); }
        [data-theme="night-shift"] .op-module-widget-card__footer { background:var(--op-brand-lt); border-color:var(--op-gray-700); }
        [data-theme="night-shift"] .op-module-widget-card__title { color:var(--op-gray-100); }
        [data-theme="night-shift"] .op-module-widget-card__filter-select { background:var(--op-brand); border-color:var(--op-gray-700); color:var(--op-muted); }
        [data-theme="night-shift"] .op-module-dashboard__header { background:transparent; }
        [data-theme="night-shift"] .op-module-dashboard__title { color:var(--op-gray-100); }
        [data-theme="night-shift"] .op-edit-bar { background:rgba(34,197,94,0.08); border-color:rgba(34,197,94,0.2); }
        [data-theme="night-shift"] .op-module-catalogue-drawer { background:var(--op-brand-lt); border-color:var(--op-gray-700); }
        [data-theme="night-shift"] .op-module-catalogue-drawer__search-input { background:var(--op-brand); border-color:var(--op-gray-700); color:var(--op-gray-100); }
        [data-theme="night-shift"] .op-module-catalogue-item:hover { background:var(--op-brand); }
        [data-theme="night-shift"] .op-module-catalogue-item { border-color:var(--op-gray-700); }
      `}</style>
    </div>
  );
}

export default ModuleDashboard;
