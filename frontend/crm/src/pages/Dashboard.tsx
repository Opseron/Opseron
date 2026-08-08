import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Responsive, WidthProvider } from "react-grid-layout/legacy";
import "react-grid-layout/css/styles.css";
import { useTranslation } from "react-i18next";
import { useQueries } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@shared/contexts/AuthContext";
import { widgetRegistry } from "@shared/lib/widgetRegistry";
import type { WidgetLayout } from "@shared/lib/widgetRegistry";
import { LayoutDashboard, Plus, RotateCcw, X, Settings2, Users, Calendar } from "lucide-react";
import api from "@shared/lib/apiClient";

const ResponsiveGridLayout = WidthProvider(Responsive);

const T = {
  brand: "var(--op-accent)", brandLt: "var(--op-accent-lt)", navy: "var(--op-brand)",
  bg: "var(--op-bg)", surface: "var(--op-surface)", border: "var(--op-border)",
  text: "var(--op-text)", muted: "var(--op-muted)" };

function useDebounce<F extends (...args: Parameters<F>) => void>(fn: F, delay: number): F {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fnRef = useRef(fn);
  useEffect(() => { fnRef.current = fn; });
  const debounced = useCallback((...args: Parameters<F>) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => fnRef.current(...args), delay);
  }, [delay]);
  return debounced as F;
}

function packWidgets(items: Array<{ widgetId: string; w: number; h: number }>): WidgetLayout[] {
  const COLS = 12;
  const occupied = new Set<string>();
  const key = (r: number, c: number) => `${r},${c}`;
  const fits = (row: number, col: number, w: number, h: number) => {
    if (col + w > COLS) return false;
    for (let r = row; r < row + h; r++)
      for (let c = col; c < col + w; c++)
        if (occupied.has(key(r, c))) return false;
    return true;
  };
  const place = (row: number, col: number, w: number, h: number) => {
    for (let r = row; r < row + h; r++)
      for (let c = col; c < col + w; c++)
        occupied.add(key(r, c));
  };
  return items.map(item => {
    for (let row = 0; row < 100; row++) {
      for (let col = 0; col <= COLS - item.w; col++) {
        if (fits(row, col, item.w, item.h)) {
          place(row, col, item.w, item.h);
          return { widgetId: item.widgetId, col, row, w: item.w, h: item.h, hidden: false };
        }
      }
    }
    return { widgetId: item.widgetId, col: 0, row: 0, w: item.w, h: item.h, hidden: false };
  });
}

function useClock() {
  const [time, setTime] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setTime(new Date()), 60_000);
    return () => clearInterval(id);
  }, []);
  return time;
}

interface WidgetCardProps {
  layout: WidgetLayout;
  onRemove: (id: string) => void;
  isEditing: boolean;
  title?: string;
  children: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
  href?: string;
}

const WidgetCard = React.forwardRef<HTMLDivElement, WidgetCardProps>(({ layout, onRemove, isEditing, title, children, className, style, href, ...props }, ref) => {
  const navigate = useNavigate();
  const def = widgetRegistry.getAll().find(d => d.widgetId === layout.widgetId);
  const isKpi = def?.type === "kpi";
  const handleClick = (e: React.MouseEvent) => {
    if (isEditing || !href) return;
    const target = e.target as HTMLElement;
    if (target.closest("button, a, input, select, textarea")) return;
    navigate(href);
  };
  return (
    <div ref={ref} style={{ ...style, display: "flex", flexDirection: "column", overflow: isEditing ? "visible" : "hidden", borderRadius: 16, background: "var(--widget-bg, var(--op-surface, var(--op-white)))", border: "1px solid var(--op-border, #ebebeb)", boxShadow: "0 1px 3px rgba(0,0,0,0.04), 0 1px 2px rgba(0,0,0,0.02)", boxSizing: "border-box" as const, transition: "box-shadow 0.2s ease, transform 0.15s ease", cursor: !isEditing && href ? "pointer" : undefined }} className={`widget-card ${className ?? ""} ${isEditing ? "widget-editing" : ""} ${!isEditing && href ? "widget-clickable" : ""}`} onClick={handleClick} {...props}>
      {isEditing && (
        <div className="widget-controls" style={{ zIndex: 2000 }}>
          <div className="widget-drag-handle" style={{ cursor: "move" }}>
            <LayoutDashboard size={13} />
          </div>
          <button onClick={() => onRemove(layout.widgetId)} className="widget-remove-btn" style={{ zIndex: 2001 }}>
            <X size={13} />
          </button>
        </div>
      )}
      {title && !isKpi && (
        <div className="widget-header">
          <span className="widget-title">{title}</span>
        </div>
      )}
      <div className={`widget-body${isKpi ? " widget-body--kpi" : ""}`} style={{ pointerEvents: isEditing ? "none" : "auto" }}>
        {children}
      </div>
    </div>
  );
});
WidgetCard.displayName = "WidgetCard";

function CataloguePanel({ visibleIds, onAdd, onClose }: { visibleIds: Set<string>; onAdd: (id: string) => void; onClose: () => void }) {
  const { t } = useTranslation();
  const allWidgets = widgetRegistry.getForModules(["crm"]);
  const available = allWidgets.filter(d => !visibleIds.has(d.widgetId));
  return (
    <>
      <div className="catalogue-overlay" onClick={onClose} />
      <div className="catalogue-panel">
        <div className="catalogue-header">
          <div>
            <h3>{t("crm.dashboard.widgetGallery", "Widget Gallery")}</h3>
            <p style={{ fontSize: 11, color: T.muted }}>{t("crm.dashboard.widgetsAvailable", "{{count}} widgets available", { count: available.length })}</p>
          </div>
          <button onClick={onClose} className="catalogue-close"><X size={18} /></button>
        </div>
        <div className="catalogue-body">
          {available.length === 0 ? (
            <div className="catalogue-empty">
              <LayoutDashboard size={32} />
              <p>{t("crm.dashboard.allWidgetsAdded", "All CRM widgets are on your dashboard!")}</p>
            </div>
          ) : (
            available.map(def => (
              <div key={def.widgetId} className="catalogue-item">
                <div className="catalogue-item-info">
                  <span className="catalogue-item-title">{def.title}</span>
                  <span className="catalogue-item-type">{def.type.replace("-", " ")}</span>
                </div>
                <button onClick={() => onAdd(def.widgetId)} className="catalogue-add-btn">
                  <Plus size={14} /> {t("crm.dashboard.add", "Add")}
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </>
  );
}

export default function CrmDashboard() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { user: authUser } = useAuth();
  const now = useClock();
  const [layout, setLayout] = useState<WidgetLayout[]>([]);
  const [layoutLoaded, setLayoutLoaded] = useState(false);
  const [showCatalogue, setShowCatalogue] = useState(false);
  const [isEditing, setIsEditing] = useState(false);

  const crmDefs = useMemo(() => widgetRegistry.getForModules(["crm"]), []);
  const layoutUrl = "/api/auth/dashboard/layout?module=crm";

  const persistLayout = useCallback((l: WidgetLayout[]) => {
    api.put(layoutUrl, { layout: l }).catch(() => {});
  }, [layoutUrl]);
  const debouncedPersist = useDebounce(persistLayout, 800);

  useEffect(() => {
    api.get<{ layout: WidgetLayout[] }>(`${layoutUrl}&_t=${Date.now()}`)
      .then(res => {
        const saved = Array.isArray(res.data?.layout) ? res.data.layout : [];
        const savedMap = new Map(saved.map(l => [l.widgetId, l]));
        let merged: WidgetLayout[];
        if (saved.length > 0) {
          merged = [...saved];
        } else {
          merged = packWidgets(crmDefs.map(def => ({ widgetId: def.widgetId, w: def.defaultPosition.w, h: def.defaultPosition.h })));
        }
        crmDefs.forEach(def => {
          if (!savedMap.has(def.widgetId)) {
            merged.push({ widgetId: def.widgetId, col: 0, row: 0, w: def.defaultPosition.w, h: def.defaultPosition.h, hidden: true });
          }
        });
        setLayout(merged);
        setLayoutLoaded(true);
      })
      .catch(() => {
        const defaults = packWidgets(crmDefs.map(def => ({ widgetId: def.widgetId, w: def.defaultPosition.w, h: def.defaultPosition.h })));
        setLayout(defaults);
        setLayoutLoaded(true);
      });
  }, [crmDefs]);

  const layoutRef = useRef<WidgetLayout[]>([]);
  useEffect(() => { layoutRef.current = layout; }, [layout]);
  const isEditingRef = useRef(false);
  useEffect(() => { isEditingRef.current = isEditing; }, [isEditing]);

  const onLayoutChange = useCallback((newLayouts: unknown) => {
    if (!isEditingRef.current) return;
    const current = layoutRef.current;
    const next = current.map(l => {
      const updated = Array.isArray(newLayouts)
        ? (newLayouts as Array<{ i: string; x: number; y: number; w: number; h: number }>).find(nl => nl.i === l.widgetId)
        : null;
      if (!updated) return l;
      const hasChanged = l.col !== updated.x || l.row !== updated.y || l.w !== updated.w || l.h !== updated.h;
      return hasChanged ? { ...l, col: updated.x, row: updated.y, w: updated.w, h: updated.h } : l;
    });
    if (JSON.stringify(next) !== JSON.stringify(current)) {
      setLayout(next);
      debouncedPersist(next);
    }
  }, [debouncedPersist]);

  const handleRemove = useCallback((widgetId: string) => {
    setLayout(prev => {
      const next = prev.map(l => l.widgetId === widgetId ? { ...l, hidden: true } : l);
      debouncedPersist(next);
      return next;
    });
  }, [debouncedPersist]);

  const handleAdd = useCallback((widgetId: string) => {
    setLayout(prev => {
      const def = widgetRegistry.getAll().find(d => d.widgetId === widgetId);
      if (!def) return prev;
      const COLS = 12;
      const nw = def.defaultPosition.w;
      const nh = def.defaultPosition.h;
      const occupied = new Set<string>();
      prev.filter(l => !l.hidden).forEach(l => {
        for (let r = l.row; r < l.row + l.h; r++)
          for (let c = l.col; c < l.col + l.w; c++)
            occupied.add(`${r},${c}`);
      });
      let newCol = 0, newRow = 0;
      let found = false;
      const maxRow = prev.filter(l => !l.hidden).reduce((m, l) => Math.max(m, l.row + l.h), 0);
      outer: for (let row = 0; row <= maxRow; row++) {
        for (let col = 0; col <= COLS - nw; col++) {
          let fits = true;
          for (let r = row; r < row + nh && fits; r++)
            for (let c = col; c < col + nw && fits; c++)
              if (occupied.has(`${r},${c}`)) fits = false;
          if (fits) { newCol = col; newRow = row; found = true; break outer; }
        }
      }
      if (!found) { newCol = 0; newRow = maxRow; }
      const next = [...prev.filter(l => l.widgetId !== widgetId), { widgetId, col: newCol, row: newRow, w: nw, h: nh, hidden: false }];
      debouncedPersist(next);
      return next;
    });
  }, [debouncedPersist]);

  const handleReset = useCallback(() => {
    const next = packWidgets(crmDefs.map(def => ({ widgetId: def.widgetId, w: def.defaultPosition.w, h: def.defaultPosition.h })));
    setLayout(next);
    persistLayout(next);
  }, [persistLayout, crmDefs]);

  const visible = layout.filter(l => !l.hidden);
  const visibleIds = new Set(visible.map(l => l.widgetId));
  const tenantId = authUser?.tenantId ?? "";

  const batchQueries = useQueries({
    queries: visible.map(l => {
      const def = crmDefs.find(d => d.widgetId === l.widgetId);
      return { queryKey: ["crm-widget", l.widgetId, tenantId], queryFn: def ? () => def.fetchFn(tenantId, i18n) : () => Promise.resolve(null), enabled: !!authUser && !!def };
    })
  });

  const prefetchMap = new Map(visible.map((l, idx) => [l.widgetId, { data: batchQueries[idx]?.data ?? undefined, isLoading: batchQueries[idx]?.isLoading ?? false, error: (batchQueries[idx]?.error as Error | null) ?? null }]));

  const rglLayouts = visible.map(l => ({ i: l.widgetId, x: l.col, y: l.row, w: l.w, h: l.h, minW: 1, minH: 2 }));
  const smLayouts = visible.map((l, idx) => ({ i: l.widgetId, x: 0, y: idx * l.h, w: 6, h: l.h, minW: 1, minH: 2 }));
  const layouts = { lg: rglLayouts, md: rglLayouts, sm: smLayouts, xs: visible.map((l, idx) => ({ i: l.widgetId, x: 0, y: idx * l.h, w: 4, h: l.h, minW: 1, minH: 2 })), xxs: visible.map((l, idx) => ({ i: l.widgetId, x: 0, y: idx * l.h, w: 2, h: l.h, minW: 1, minH: 2 })) };

  if (!layoutLoaded) {
    return (
      <div className="dashboard-loading">
        <div className="dashboard-op-spinner" />
        <span>{t("crm.dashboard.preparingWorkspace", "Preparing workspace…")}</span>
      </div>
    );
  }

  return (
    <div className={`dashboard-root ${isEditing ? "dashboard-editing" : ""}`}>
      <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, padding: "0.5rem 1.5rem 0" }}>
        <button type="button" className="op-btn op-btn--secondary" onClick={() => window.dispatchEvent(new CustomEvent("crm:start-tour"))} data-tour="crm-start-tour" title={t("crm.dashboard.replayTour", "Replay the guided CRM tour")}>
          {t("crm.dashboard.tour", "▶ Tour")}
        </button>
      </div>

      <div className="dashboard-header">
        <div className="dashboard-header-content">
          <div className="dashboard-header-left">
            <h1 className="dashboard-title">
              {t("crm.dashboard.title", "CRM Dashboard")}
            </h1>
            <p className="dashboard-subtitle">
              {isEditing
                ? t("crm.dashboard.dragResizeOrganize", "Drag, resize, and organize your widgets")
                : now.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}
            </p>
          </div>
          <div className="dashboard-header-actions">
            <button onClick={() => navigate("/crm/accounts/new")} style={{ display: "flex", alignItems: "center", gap: "0.5rem", padding: "0.5rem 1rem", background: "#fff", border: `1px solid ${T.border}`, borderRadius: "4px", fontSize: "0.8125rem", fontWeight: 600, color: T.brand, cursor: "pointer" }}>
              <Users size={14} /> {t("crm.dashboard.newAccount", "New Account")}
            </button>
            <button onClick={() => navigate("/crm/contacts")} style={{ display: "flex", alignItems: "center", gap: "0.5rem", padding: "0.5rem 1rem", background: "#fff", border: `1px solid ${T.border}`, borderRadius: "4px", fontSize: "0.8125rem", fontWeight: 600, color: T.brand, cursor: "pointer" }}>
              <Users size={14} /> {t("crm.dashboard.contacts", "Contacts")}
            </button>
            <button onClick={() => navigate("/crm/activities")} style={{ display: "flex", alignItems: "center", gap: "0.5rem", padding: "0.5rem 1rem", background: "#fff", border: `1px solid ${T.border}`, borderRadius: "4px", fontSize: "0.8125rem", fontWeight: 600, color: T.brand, cursor: "pointer" }}>
              <Calendar size={14} /> {t("crm.dashboard.activities", "Activities")}
            </button>
            <div style={{ width: "1px", height: "24px", background: T.border, margin: "0 0.25rem" }} />
            {isEditing && (
              <>
                <button onClick={() => setShowCatalogue(true)} className="dashboard-btn dashboard-op-btn--secondary">
                  <Plus size={15} /> {t("crm.dashboard.addWidget", "Add Widget")}
                </button>
                <button onClick={handleReset} className="dashboard-btn dashboard-op-btn--ghost">
                  <RotateCcw size={15} /> {t("crm.dashboard.reset", "Reset")}
                </button>
              </>
            )}
            <button onClick={() => { if (isEditing) { persistLayout(layoutRef.current); setIsEditing(false); } else { setIsEditing(true); } }} className={`dashboard-btn ${isEditing ? "dashboard-op-btn--primary" : "dashboard-op-btn--secondary"}`}>
              <Settings2 size={15} /> {isEditing ? t("crm.dashboard.done", "Done") : t("crm.dashboard.customize", "Customize")}
            </button>
          </div>
        </div>
      </div>

      <div className="dashboard-grid-area" style={{ padding: "12px" }} data-tour="crm-kpis">
        {visible.length === 0 ? (
          <div className="dashboard-empty">
            <div className="dashboard-empty-icon"><LayoutDashboard size={40} strokeWidth={1.5} /></div>
            <h2>{t("crm.dashboard.emptyDashboard", "Your dashboard is empty")}</h2>
            <p>{t("crm.dashboard.emptyDashboardDesc", "Add widgets to monitor your key metrics and data.")}</p>
            <button onClick={() => { setIsEditing(true); setShowCatalogue(true); }} className="dashboard-btn dashboard-op-btn--primary">
              <Plus size={16} /> {t("crm.dashboard.addWidget", "Add Widget")}
            </button>
          </div>
        ) : (
          <ResponsiveGridLayout className="layout" layouts={layouts} breakpoints={{ lg: 1200, md: 996, sm: 768, xs: 480, xxs: 0 }} cols={{ lg: 12, md: 10, sm: 6, xs: 4, xxs: 2 }} measureBeforeMount rowHeight={80} draggableHandle=".widget-drag-handle" isDraggable={isEditing} isResizable={isEditing} resizeHandles={['s', 'w', 'e', 'n', 'sw', 'nw', 'se', 'ne']} onLayoutChange={onLayoutChange} margin={[10, 10]} containerPadding={[8, 8]} compactType="vertical" preventCollision={false}>
            {visible.map(l => {
              const def = crmDefs.find(d => d.widgetId === l.widgetId);
              if (!def) return null;
              const prefetched = prefetchMap.get(l.widgetId) ?? { data: undefined, isLoading: true, error: null };
              return (
                <div key={l.widgetId}>
                  <WidgetCard layout={l} onRemove={handleRemove} isEditing={isEditing} title={def.title} href={def.href}>
                    {prefetched.isLoading ? (
                      <div style={{ padding: "1rem", display: "flex", alignItems: "center", justifyContent: "center", height: "100%" }}>
                        <div className="op-spinner op-spinner--sm" />
                      </div>
                    ) : prefetched.error ? (
                      <div style={{ padding: "1rem", color: "var(--op-danger)", fontSize: "0.85rem", textAlign: "center" }}>
                        {prefetched.error.message}
                      </div>
                    ) : (
                      <def.RenderComponent data={prefetched.data} isLoading={false} error={null} />
                    )}
                  </WidgetCard>
                </div>
              );
            })}
          </ResponsiveGridLayout>
        )}
      </div>

      {showCatalogue && <CataloguePanel visibleIds={visibleIds} onAdd={handleAdd} onClose={() => setShowCatalogue(false)} />}
    </div>
  );
}
