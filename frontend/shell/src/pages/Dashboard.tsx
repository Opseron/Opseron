import React, { useCallback, useEffect, useRef, useState } from "react";
import { Responsive, WidthProvider } from "react-grid-layout/legacy";
import "react-grid-layout/css/styles.css";
import { useTranslation } from "react-i18next";
import { useQueries } from "@tanstack/react-query";
import { useNavigate, Navigate } from "react-router-dom";
import type { LucideIcon } from "lucide-react";

import { useAuth } from "@shared/contexts/AuthContext";
import { canAccess } from "@shared/lib/accessControl";
import { useSelectedModules } from "@shared/hooks/useSelectedModules";
import { useModulePermissions, ALL_MODULES } from "../hooks/useModulePermissions";
import { Settings2, Plus, RotateCcw, X, LayoutDashboard, FilePlus, Users, Briefcase, Receipt, Megaphone, ShoppingCart, ShieldCheck, Wrench, Package, Inbox, Bell } from "lucide-react";
import { widgetRegistry } from "@shared/lib/widgetRegistry";
import type { WidgetLayout } from "@shared/lib/widgetRegistry";
import { WidgetContainer } from "../components/widgets/WidgetContainer";
import api from "@shared/lib/apiClient";
import { useSubdomain } from "../contexts/SubdomainContext";
import BffSnapshot from "../components/dashboard/BffSnapshot";

const ResponsiveGridLayout = WidthProvider(Responsive);

/** Nested under `dashboard.json` → `widgetTitles.*` */
export function widgetTitleI18nKey(widgetId: string): string {
  return `widgetTitles.${widgetId.replace(/-/g, "_")}`;
}
// measureBeforeMount passed directly as prop on the JSX element

// ── Design tokens from global.css ────────────────────────────────────────────
const T = {
  brand: "var(--op-accent, var(--op-accent))",
  brandDk: "var(--op-accent-dk, var(--op-info))",
  brandLt: "var(--op-accent-lt, var(--op-badge-blue-bg))",
  navy: "var(--op-brand, var(--op-text))",
  bg: "var(--op-bg, var(--op-bg))",
  surface: "var(--op-surface, var(--op-surface))",
  border: "var(--op-border, var(--op-border))",
  borderStrong: "var(--op-border-strong, var(--op-border))",
  text: "var(--op-text, var(--op-brand-dk))",
  textSub: "var(--op-secondary, #514F4D)",
  muted: "var(--op-muted, var(--op-muted))",
  success: "var(--op-success, var(--op-badge-green))",
  warning: "var(--op-warning, var(--op-badge-amber))",
  danger: "var(--op-danger, var(--op-danger))" };

// ── Debounce hook ────────────────────────────────────────────────────────────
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

// ── Widget Card Wrapper ─────────────────────────────────────────────────────
interface WidgetCardProps {
  layout: WidgetLayout;
  onRemove: (id: string) => void;
  isEditing: boolean;
  title?: string;
  onRefresh?: () => void;
  children: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
  href?: string;
}

const WidgetCard = React.forwardRef<HTMLDivElement, WidgetCardProps>(({ layout, onRemove, isEditing, title, onRefresh: _onRefresh, children, className, style, href, ...props }, ref) => {
  const { t: tDashboard } = useTranslation("dashboard");
  const navigate = useNavigate();
  const def = widgetRegistry.getAll().find(d => d.widgetId === layout.widgetId);
  const isKpi = def?.type === "kpi";
  const isFlush = def?.type === "stat-card";
  const isComposite = def?.type === "composite";

  const handleClick = (e: React.MouseEvent) => {
    if (isEditing || !href) return;
    // Don't navigate if user clicked a button or interactive element inside the widget
    const target = e.target as HTMLElement;
    if (target.closest("button, a, input, select, textarea")) return;
    navigate(href);
  };

  return (
    <div
      ref={ref}
        style={{
          ...style,
          display: "flex",
          flexDirection: "column",
          overflow: isEditing ? "visible" : "hidden",
          borderRadius: 16,
        background: "var(--widget-bg, var(--op-surface, var(--op-white)))",
        border: "1px solid var(--op-border, #ebebeb)",
        boxShadow:
          "0 1px 3px rgba(0,0,0,0.04), 0 1px 2px rgba(0,0,0,0.02)",
        boxSizing: "border-box" as const,
        transition: "box-shadow 0.2s ease, transform 0.15s ease",
        cursor: !isEditing && href ? "pointer" : undefined }}
      className={`widget-card ${className ?? ""} ${isEditing ? "widget-editing" : ""} ${!isEditing && href ? "widget-clickable" : ""}`}
      onClick={handleClick}
      {...props}
    >
      {isEditing && (
        <div className="widget-controls" style={{ zIndex: 2000 }}>
          <div className="widget-drag-handle" title={tDashboard("dragToMove", { defaultValue: "Drag to move" })} style={{ cursor: "move" }}>
            <LayoutDashboard size={13} />
          </div>
          <button onClick={() => onRemove(layout.widgetId)} className="widget-remove-btn" title={tDashboard("removeWidget", { defaultValue: "Remove widget" })} style={{ zIndex: 2001 }}>
            <X size={13} />
          </button>
        </div>
      )}

      {/* Header — only for non-KPI, non-composite, non-flush chart/list widgets */}
      {title && !isKpi && !isFlush && !isComposite && (
        <div className="widget-header">
          <span className="widget-title">{title}</span>
          <div className="widget-header-actions">
            {!isEditing && href && (
              <button
                className="widget-action-btn"
                aria-label={tDashboard("viewDetails", { defaultValue: "View details" })}
                onClick={e => { e.stopPropagation(); navigate(href); }}
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M7 17L17 7M7 7h10v10"/>
                </svg>
              </button>
            )}
          </div>
        </div>
      )}

      <div
        className={`widget-body${isFlush ? " widget-body--flush" : isKpi ? " widget-body--kpi" : isComposite ? " widget-body--composite" : ""}`}
        style={{ pointerEvents: isEditing ? "none" : "auto" }}
      >
        {children}
      </div>
    </div>
  );
});

WidgetCard.displayName = "WidgetCard";

// ── Widget Catalogue Panel ───────────────────────────────────────────────────
function CataloguePanel({ visibleIds, onAdd, onClose, module }: {
  visibleIds: Set<string>;
  onAdd: (id: string) => void;
  onClose: () => void;
  module?: string;
}) {
  const { t } = useTranslation("dashboard");
  const { t: tc } = useTranslation("common");
  const mappedModule = module === "opportunities" || module === "sales" ? "leads" : 
                      module === "finance-accounting" ? "finance" :
                      module === "vendors" ? "procurement" :
                      module === "hr-management" ? "hr" :
                      module === "service-management" ? "service" :
                      module;
  const allWidgets = widgetRegistry.getAll();
  const available = (mappedModule ? allWidgets.filter(d => d.module === mappedModule) : allWidgets)
    .filter(d => !visibleIds.has(d.widgetId));

  const grouped = new Map<string, typeof available>();
  available.forEach(w => {
    const m = w.module;
    if (!grouped.has(m)) grouped.set(m, []);
    grouped.get(m)!.push(w);
  });

  return (
    <>
      <div className="catalogue-overlay" onClick={onClose} />
      <div className="catalogue-panel">
        <div className="catalogue-header">
          <div>
            <h3>{t("widgetGallery", "Widget Gallery")}</h3>
            <p>{module ? t("moduleMetrics", "{{module}} metrics", { module }) : t("allWidgets", "All available widgets")}</p>
            <p style={{ fontSize: 11, color: T.muted }}>{t("widgetsAvailable", "{{count}} widgets available", { count: available.length })}</p>
          </div>
          <button onClick={onClose} className="catalogue-close"><X size={18} /></button>
        </div>

        <div className="catalogue-body">
          {available.length === 0 ? (
            <div className="catalogue-empty">
              <LayoutDashboard size={32} />
              <p>{t("allWidgetsAdded", "All {{module}} widgets are on your dashboard!", { module: module || "" })}</p>
            </div>
          ) : (
            [...grouped.entries()].map(([mod, widgets]) => (
              <div key={mod} className="catalogue-group">
                <div className="catalogue-group-label">{mod}</div>
                {widgets.map(def => (
                  <div key={def.widgetId} className="catalogue-item">
                    <div className="catalogue-item-info">
                      <span className="catalogue-item-title">{t(widgetTitleI18nKey(def.widgetId), { defaultValue: def.title })}</span>
                      <span className="catalogue-item-type">{def.type.replace("-", " ")}</span>
                    </div>
                    <button onClick={() => onAdd(def.widgetId)} className="catalogue-add-btn">
                      <Plus size={14} /> {tc("actions.add", { defaultValue: "Add" })}
                    </button>
                  </div>
                ))}
              </div>
            ))
          )}
        </div>
      </div>
    </>
  );
}

// ── Live clock for dashboard greeting ────────────────────────────────────────
function useClock() {
  const [time, setTime] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setTime(new Date()), 60_000);
    return () => clearInterval(id);
  }, []);
  return time;
}
function packWidgets(items: Array<{ widgetId: string; w: number; h: number; hidden: boolean }>): WidgetLayout[] {
  const COLS = 12;
  // grid[row][col] = true if occupied
  const occupied = new Map<string, boolean>();
  const key = (r: number, c: number) => `${r},${c}`;
  const fits = (row: number, col: number, w: number, h: number) => {
    if (col + w > COLS) return false;
    for (let r = row; r < row + h; r++)
      for (let c = col; c < col + w; c++)
        if (occupied.get(key(r, c))) return false;
    return true;
  };
  const place = (row: number, col: number, w: number, h: number) => {
    for (let r = row; r < row + h; r++)
      for (let c = col; c < col + w; c++)
        occupied.set(key(r, c), true);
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

// ── Tight bin-packing: place widgets left-to-right, top-to-bottom, no gaps ───
const QUICK_ACTIONS: Record<string, { labelKey: string; label: string; icon: LucideIcon; href: string }[]> = {
  crm: [
    { labelKey: "crm.newAccount", label: "New Account", icon: Users, href: "/crm/accounts/new" },
    { labelKey: "leads.newLead", label: "New Lead", icon: FilePlus, href: "/leads/new" },
  ],
  leads: [
    { labelKey: "leads.newLead", label: "New Lead", icon: FilePlus, href: "/leads/new" },
    { labelKey: "leads.pipeline", label: "Pipeline", icon: LayoutDashboard, href: "/leads/pipeline" },
  ],
  quotations: [
    { labelKey: "quotations.create", label: "New Quote", icon: FilePlus, href: "/quotations/new" },
    { labelKey: "quotations.approvals", label: "Approvals", icon: ShieldCheck, href: "/quotations/approvals" },
  ],
  presales: [
    { labelKey: "actions.create", label: "New Request", icon: FilePlus, href: "/presales/new" },
    { labelKey: "actions.viewAll", label: "All Requests", icon: LayoutDashboard, href: "/presales/list" },
  ],
  finance: [
    { labelKey: "finance.invoices", label: "New Invoice", icon: Receipt, href: "/finance/receivable?new=1" },
    { labelKey: "finance.expenseReports", label: "Add Expense", icon: FilePlus, href: "/finance/expense-reports/new" },
  ],
  hr: [
    { labelKey: "hr.newEmployee", label: "Add Employee", icon: Users, href: "/hr/employees/new" },
    { labelKey: "hr.newJob", label: "New Job", icon: Briefcase, href: "/hr/recruitment/new" },
  ],
  projects: [
    { labelKey: "projects.newProject", label: "New Project", icon: Briefcase, href: "/projects/new" },
    { labelKey: "projects.list", label: "All Projects", icon: LayoutDashboard, href: "/projects/list" },
  ],
  procurement: [
    { labelKey: "procurement.newPO", label: "New PO", icon: ShoppingCart, href: "/procurement/purchase-orders/new" },
    { labelKey: "procurement.addVendor", label: "Add Vendor", icon: Users, href: "/vendors/new" },
  ],
  marketing: [
    { labelKey: "marketing.newCampaign", label: "New Campaign", icon: Megaphone, href: "/marketing/campaigns?new=1" },
    { labelKey: "marketing.automationWorkflows", label: "Automation", icon: ShieldCheck, href: "/marketing/automation" },
  ],
  service: [
    { labelKey: "service.createOrder", label: "New Order", icon: Wrench, href: "/service/new" },
    { labelKey: "service.equipment", label: "Equipment", icon: Package, href: "/service/equipment" },
  ],
  tickets: [
    { labelKey: "tickets.create", label: "New Ticket", icon: FilePlus, href: "/tickets/new" },
    { labelKey: "tickets.list", label: "All Tickets", icon: LayoutDashboard, href: "/tickets/list" },
  ],
  knowledge: [
    { labelKey: "knowledge.createArticle", label: "New Article", icon: FilePlus, href: "/knowledge/new" },
    { labelKey: "knowledge.categories", label: "Categories", icon: LayoutDashboard, href: "/knowledge/categories" },
  ],
  commerce: [
    { labelKey: "commerce.newOrder", label: "New Order", icon: ShoppingCart, href: "/commerce/orders/new" },
    { labelKey: "commerce.contracts", label: "Contracts", icon: Receipt, href: "/commerce/contracts" },
  ],
  catalog: [
    { labelKey: "catalog.newProduct", label: "New Product", icon: Package, href: "/catalog/products/new" },
    { labelKey: "catalog.skus", label: "All SKUs", icon: LayoutDashboard, href: "/catalog/skus" },
  ],
  mrp: [
    { labelKey: "mrp.newWorkOrder", label: "New Work Order", icon: Wrench, href: "/mrp/work-orders/new" },
    { labelKey: "mrp.boms", label: "BOMs", icon: LayoutDashboard, href: "/mrp/boms" },
  ],
  compliance: [
    { labelKey: "compliance.newDsar", label: "New DSAR", icon: FilePlus, href: "/compliance/dsar-requests/new" },
    { labelKey: "compliance.riskAssessments", label: "Risk Assessments", icon: ShieldCheck, href: "/compliance/risk-assessments" },
  ],
  developer: [
    { labelKey: "developer.newApiKey", label: "New API Key", icon: FilePlus, href: "/developer/api-keys/new" },
    { labelKey: "developer.webhooks", label: "Webhooks", icon: LayoutDashboard, href: "/developer/webhooks" },
  ],
  config: [
    { labelKey: "config.customFields", label: "Custom Fields", icon: FilePlus, href: "/config" },
    { labelKey: "config.approvalFlows", label: "Approval Flows", icon: ShieldCheck, href: "/config/approval-workflows" },
  ] };

/** Primary landing path when opening a module from the home “what’s next” rail. */
const MODULE_START_HREF: Partial<Record<string, string>> = {
  leads: "/leads/list",
  crm: "/crm",
  marketing: "/marketing/campaigns",
  quotations: "/quotations",
  presales: "/presales",
  projects: "/projects",
  tickets: "/tickets/list",
  knowledge: "/knowledge/articles",
  service: "/service/list",
  finance: "/finance/receivable",
  commerce: "/commerce/orders",
  hr: "/hr/employees",
  procurement: "/procurement",
  catalog: "/catalog",
  mrp: "/mrp/work-order-board",
  reports: "/reports",
  developer: "/developer",
  compliance: "/compliance",
  config: "/config",
  vendors: "/vendors/list",
  notifications: "/notifications",
  collaboration: "/activity" };

// ── Widget → route mapping ────────────────────────────────────────────────────
const WIDGET_HREFS: Record<string, string> = {
  // CRM
  "crm-total-revenue":            "/crm",
  "crm-closed-deals":             "/crm/pipeline",
  "crm-pipeline-value":           "/crm/pipeline",
  "crm-new-leads":                "/crm/leads",
  "crm-win-rate":                 "/crm/pipeline",
  "crm-sales-pipeline-funnel":    "/crm/pipeline",
  "crm-revenue-forecast-vs-actual": "/crm",
  "crm-lead-source-effectiveness": "/crm/leads",
  "crm-top-opportunities":        "/crm/pipeline",
  "crm-nps-score":                "/crm",
  "crm-revenue-trend":            "/crm",
  "crm-recent-accounts":          "/crm",
  // Leads
  "leads-new-leads":              "/leads",
  "leads-pipeline-value":         "/leads/pipeline",
  "leads-conversion-rate":        "/leads/win-loss",
  "leads-avg-deal-size":          "/leads/forecast",
  "leads-quota-attainment":       "/leads/forecast-manager",
  "leads-pipeline-funnel":        "/leads/pipeline",
  "leads-revenue-forecast":       "/leads/forecast",
  "leads-lead-source-mix":        "/leads",
  "leads-top-deals":              "/leads/opportunities",
  "leads-activity-feed":          "/leads",
  "leads-win-loss-trend":         "/leads/win-loss",
  "leads-score-distribution":     "/leads/scoring",
  // Quotations
  "quotations-open-quotes":       "/quotations",
  "quotations-pending-approval":  "/quotations/approvals",
  "quotations-avg-quote-value":   "/quotations/analytics",
  "quotations-win-rate":          "/quotations/analytics",
  "quotations-expiring-soon":     "/quotations/expiring",
  "quotations-by-status":         "/quotations",
  "quotations-value-trend":       "/quotations/analytics",
  "quotations-recent":            "/quotations",
  "quotations-expiring-list":     "/quotations/expiring",
  "quotations-top-by-value":      "/quotations",
  // Presales
  "presales-active-engagements":  "/presales/engagements",
  "presales-win-rate":            "/presales",
  "presales-avg-response-time":   "/presales",
  "presales-rfp-success-rate":    "/presales/rfp-tracker",
  "presales-se-utilization":      "/presales/se-workload",
  "presales-engagement-by-stage": "/presales/engagements",
  "presales-workload-by-se":      "/presales/se-workload",
  "presales-rfp-tracker":         "/presales/rfp-tracker",
  "presales-active-list":         "/presales/engagements",
  "presales-bom-summary":         "/presales/bom-builder",
  // Finance
  "finance-total-revenue":        "/finance/receivable",
  "finance-outstanding-invoices": "/finance/receivable",
  "finance-cash-balance":         "/finance/ledger",
  "finance-overdue-ar":           "/finance/receivable",
  "finance-burn-rate":            "/finance/budgets",
  "finance-revenue-vs-expenses":  "/finance/reports",
  "finance-cash-flow-trend":      "/finance/reports",
  "finance-expense-breakdown":    "/finance/expense-reports",
  "finance-aging-ar":             "/finance/receivable",
  "finance-recent-transactions":  "/finance/ledger",
  "finance-budget-vs-actual":     "/finance/budgets",
  "finance-upcoming-payments":    "/finance/payable",
  // HR
  "hr-headcount":                 "/hr/employees",
  "hr-open-positions":            "/hr/recruitment-board",
  "hr-avg-tenure":                "/hr/employees",
  "hr-turnover-rate":             "/hr/employees",
  "hr-leave-requests":            "/hr/leave-calendar",
  "hr-headcount-by-dept":         "/hr/employees",
  "hr-recruitment-funnel":        "/hr/recruitment-board",
  "hr-leave-calendar":            "/hr/leave-calendar",
  "hr-new-hires":                 "/hr/employees",
  "hr-open-roles":                "/hr/recruitment-board",
  "hr-performance-distribution":  "/hr/performance-reviews",
  "hr-payroll-summary":           "/hr/payroll-runs",
  // Projects
  "projects-active-count":        "/projects",
  "projects-on-track":            "/projects",
  "projects-overdue-tasks":       "/projects/board",
  "projects-budget-utilization":  "/projects/budget",
  "projects-resource-utilization": "/projects/resource-board",
  "projects-status-distribution": "/projects",
  "projects-timeline":            "/projects/gantt-view",
  "projects-milestone-progress":  "/projects/milestones-overview",
  "projects-at-risk":             "/projects",
  "projects-recent-activity":     "/projects",
  "projects-budget-overview":     "/projects/budget",
  "projects-resource-allocation": "/projects/resources",
  // Tickets / Support
  "tickets-critical-alerts":      "/tickets",
  "tickets-network-uptime":       "/tickets",
  "tickets-pending-count":        "/tickets",
  "tickets-mttr":                 "/tickets",
  "tickets-sla-compliance-kpi":   "/tickets/sla",
  "tickets-incident-volume-by-severity": "/tickets",
  "tickets-system-status-grid":   "/tickets",
  "tickets-security-heatmap":     "/tickets",
  "tickets-support-team-leaderboard": "/tickets/agent-workload",
  "tickets-open-critical-incidents": "/tickets",
  "tickets-sla-compliance":       "/tickets/sla",
  "tickets-trend":                "/tickets",
  "tickets-resolution-histogram": "/tickets",
  "tickets-by-priority":          "/tickets",
  // Knowledge
  "knowledge-total-articles":     "/knowledge/articles",
  "knowledge-published":          "/knowledge/articles",
  "knowledge-avg-rating":         "/knowledge/articles",
  "knowledge-search-deflection":  "/knowledge",
  "knowledge-articles-by-category": "/knowledge/categories",
  "knowledge-views-trend":        "/knowledge/articles",
  "knowledge-recent-articles":    "/knowledge/articles",
  "knowledge-top-articles":       "/knowledge/articles",
  // Service
  "service-open-cases":           "/service",
  "service-avg-resolution-time":  "/service",
  "service-csat-score":           "/service",
  "service-sla-breach-rate":      "/service/sla",
  "service-first-contact-resolution": "/service",
  "service-case-volume-by-type":  "/service",
  "service-resolution-time-trend": "/service",
  "service-csat-distribution":    "/service",
  "service-escalated-cases":      "/service",
  "service-sla-breaches":         "/service/sla",
  "service-agent-performance":    "/service/technicians",
  // Vendors / Procurement
  "vendors-active-count":         "/vendors/list",
  "vendors-avg-lead-time":        "/vendors/list",
  "vendors-on-time-delivery":     "/vendors/evaluations",
  "vendors-quality-score":        "/vendors/evaluations",
  "vendors-contracts-expiring":   "/contracts",
  "vendors-performance-bar":      "/vendors/evaluations",
  "vendors-spend-by-vendor":      "/vendors/list",
  "vendors-delivery-trend":       "/vendors/evaluations",
  "vendors-scorecards":           "/vendors/evaluations",
  "vendors-expiring-contracts":   "/contracts",
  "vendors-recent-invoices":      "/vendors/list",
  // Procurement
  "procurement-open-pos":         "/procurement/purchase-requests",
  "procurement-pending-approval": "/procurement/purchase-requests",
  "procurement-inventory-value":  "/procurement/inventory-levels",
  "procurement-low-stock-items":  "/procurement/inventory-levels",
  "procurement-spend-this-month": "/procurement",
  "procurement-spend-by-category": "/procurement",
  "procurement-po-status":        "/procurement/purchase-requests",
  "procurement-inventory-levels": "/procurement/inventory-levels",
  "procurement-pending-pos":      "/procurement/purchase-requests",
  "procurement-low-stock-list":   "/procurement/inventory-levels",
  "procurement-demand-forecast":  "/procurement/demand-forecast",
  // Marketing
  "marketing-active-campaigns":   "/marketing",
  "marketing-email-open-rate":    "/marketing/email",
  "marketing-leads-generated":    "/marketing/analytics",
  "marketing-campaign-roi":       "/marketing/analytics",
  "marketing-conversion-rate":    "/marketing/analytics",
  "marketing-campaign-performance": "/marketing",
  "marketing-channel-mix":        "/marketing/analytics",
  "marketing-automation-flows":   "/marketing/automation",
  "marketing-top-campaigns":      "/marketing",
  "marketing-recent-emails":      "/marketing/email",
  "marketing-lead-scoring":       "/marketing/scoring",
  "marketing-attribution":        "/marketing/attribution",
  // Commerce
  "commerce-total-orders":        "/commerce/orders",
  "commerce-revenue":             "/commerce/orders",
  "commerce-avg-order-value":     "/commerce/orders",
  "commerce-return-rate":         "/commerce/return-orders",
  "commerce-active-contracts":    "/commerce/contracts",
  "commerce-orders-by-status":    "/commerce/orders",
  "commerce-revenue-trend":       "/commerce/orders",
  "commerce-recent-orders":       "/commerce/orders",
  "commerce-expiring-contracts":  "/commerce/contracts",
  "commerce-top-products":        "/commerce/orders",
  // Catalog
  "catalog-total-products":       "/catalog",
  "catalog-active-listings":      "/catalog",
  "catalog-out-of-stock":         "/catalog",
  "catalog-avg-product-rating":   "/catalog",
  "catalog-new-this-month":       "/catalog",
  "catalog-products-by-category": "/catalog",
  "catalog-listing-status-distribution": "/catalog",
  "catalog-price-range-histogram": "/catalog",
  "catalog-low-stock-alerts":     "/catalog",
  "catalog-recently-updated":     "/catalog",
  "catalog-top-rated-products":   "/catalog",
  // MRP
  "mrp-active-work-orders":       "/mrp/work-order-board",
  "mrp-production-efficiency":    "/mrp/capacity-planning",
  "mrp-on-time-production":       "/mrp/work-order-board",
  "mrp-material-shortage":        "/mrp",
  "mrp-capacity-utilization":     "/mrp/capacity-planning",
  "mrp-work-order-status":        "/mrp/work-order-board",
  "mrp-production-trend":         "/mrp",
  "mrp-open-work-orders":         "/mrp/work-order-board",
  "mrp-material-requirements":    "/mrp",
  "mrp-capacity-by-work-center":  "/mrp/capacity-planning",
  // Reports
  "reports-generated":            "/reports",
  "reports-scheduled":            "/reports/scheduled",
  "reports-avg-generation-time":  "/reports",
  "reports-failed":               "/reports",
  "reports-data-freshness":       "/reports",
  "reports-usage-by-module":      "/reports",
  "reports-generation-volume-trend": "/reports",
  "reports-recent":               "/reports",
  "reports-scheduled-queue":      "/reports/scheduled",
  "reports-failed-list":          "/reports",
  // Compliance
  "compliance-open-dsars":        "/compliance/dsar-requests",
  "compliance-risk-score":        "/compliance/risk-assessments",
  "compliance-policy-compliance": "/compliance",
  "compliance-overdue-reviews":   "/compliance",
  "compliance-incidents":         "/compliance",
  "compliance-dsar-by-status":    "/compliance/dsar-requests",
  "compliance-risk-heatmap":      "/compliance/risk-assessments",
  "compliance-recent-dsars":      "/compliance/dsar-requests",
  "compliance-open-risks":        "/compliance/risk-assessments",
  "compliance-policy-list":       "/compliance",
  // Developer
  "developer-api-calls":          "/developer",
  "developer-error-rate":         "/developer",
  "developer-active-webhooks":    "/developer/webhooks",
  "developer-api-keys":           "/developer/api-keys",
  "developer-avg-latency":        "/developer",
  "developer-api-usage-trend":    "/developer",
  "developer-endpoint-breakdown": "/developer",
  "developer-recent-events":      "/developer",
  "developer-webhook-list":       "/developer/webhooks",
  "developer-api-key-list":       "/developer/api-keys",
  // Config
  "config-custom-fields":         "/config",
  "config-approval-workflows":    "/config/approval-workflows",
  "config-active-integrations":   "/developer/integrations",
  "config-audit-log":             "/compliance",
  "config-recent-changes":        "/config" };

// ── Quick Actions ─────────────────────────────────────────────────────────────

export default function Dashboard({ module }: { module?: string }) {
  const { user: authUser } = useAuth();
  const { data: selectedModules } = useSelectedModules();
  const { allowedRoutes } = useSubdomain();
  const allowedModules = useModulePermissions();
  const navigate = useNavigate();
  const now = useClock();
  const { t: tDashboard } = useTranslation("dashboard");
  const { t: tc } = useTranslation("common");
  const { i18n } = useTranslation();

  const [layout, setLayout] = useState<WidgetLayout[]>([]);
  const [layoutLoaded, setLayoutLoaded] = useState(false);
  const [showCatalogue, setShowCatalogue] = useState(false);
  const [isEditing, setIsEditing] = useState(false);

  const layoutUrl = module ? `/api/auth/dashboard/layout?module=${module}` : "/api/auth/dashboard/layout";

  const persistLayout = useCallback((l: WidgetLayout[]) => {
    // Genuine error path: surface layout persistence failures for debugging
    // eslint-disable-next-line no-console -- error reporting hook for failed layout saves
    api.put(layoutUrl, { layout: l }).catch((e) => console.warn("Layout save failed:", e));
  }, [layoutUrl]);
  const debouncedPersist = useDebounce(persistLayout, 800);

  useEffect(() => {
    // Map specific module names to widget module IDs if necessary
    const mappedModule = module === "opportunities" || module === "sales" ? "leads" : 
                        module === "finance-accounting" ? "finance" :
                        module === "vendors" ? "procurement" :
                        module === "hr-management" ? "hr" :
                        module === "service-management" ? "service" :
                        module;
    // For home dashboard: intersect tenant selectedModules with role-allowed modules
    const accessibleModules = mappedModule
      ? [mappedModule]
      : (selectedModules ?? ALL_MODULES).filter(m => allowedModules.has(m));
    const modulesToFetch = accessibleModules.length > 0 ? accessibleModules : (mappedModule ? [mappedModule] : []);
    const registryDefs = modulesToFetch.length === 0
      ? []
      : widgetRegistry.getForModules(modulesToFetch);

    // For home dashboard, wait until selectedModules resolves so registryDefs are final
    if (!mappedModule && selectedModules === undefined) return;

    api.get<{ layout: WidgetLayout[] }>(`${layoutUrl}${layoutUrl.includes("?") ? "&" : "?"}_t=${Date.now()}`)
      .then(res => {
        const saved = Array.isArray(res.data?.layout) ? res.data.layout : [];
        const savedMap = new Map(saved.map(l => [l.widgetId, l]));

        let merged: WidgetLayout[];
        if (saved.length > 0) {
          merged = [...saved];
        } else {
            let defaultVisible: typeof registryDefs;
            if (mappedModule) {
              defaultVisible = registryDefs;
            } else {
              // Show insights (priority) AND KPI widgets, not just KPI
              defaultVisible = registryDefs.filter(def => def.type === "insight" || def.type === "kpi");
            }
            merged = packWidgets(defaultVisible.map(def => ({
              widgetId: def.widgetId,
              w: def.defaultPosition.w,
              h: def.defaultPosition.h,
              hidden: false })));
        }

        registryDefs.forEach(def => {
          if (!savedMap.has(def.widgetId)) {
            merged.push({ widgetId: def.widgetId, col: 0, row: 0, w: def.defaultPosition.w, h: def.defaultPosition.h, hidden: true });
          }
        });

        setLayout(merged);
        setLayoutLoaded(true);
      })
      .catch(() => {
        const defaults = packWidgets(registryDefs.map(def => ({
          widgetId: def.widgetId,
          w: def.defaultPosition.w,
          h: def.defaultPosition.h,
          hidden: false })));
        setLayout(defaults);
        setLayoutLoaded(true);
      });
  }, [selectedModules, allowedModules, module, layoutUrl]);

  const layoutRef = useRef<WidgetLayout[]>([]);
  useEffect(() => { layoutRef.current = layout; }, [layout]);

  const isEditingRef = useRef(false);
  useEffect(() => { isEditingRef.current = isEditing; }, [isEditing]);

  const onLayoutChange = useCallback((newLayouts: unknown) => {
    // Only update positions while the user is actively editing.
    // RGL fires onLayoutChange on every re-render (e.g. when isEditing flips
    // to false), which would overwrite the saved layout with compacted coords.
    if (!isEditingRef.current) return;

    const current = layoutRef.current;
    const next = current.map(l => {
      const updated = Array.isArray(newLayouts)
        ? (newLayouts as Array<{ i: string; x: number; y: number; w: number; h: number }>).find((nl) => nl.i === l.widgetId)
        : null;
      if (!updated) return l;
      const hasChanged = l.col !== updated.x || l.row !== updated.y ||
                         l.w !== updated.w || l.h !== updated.h;
      return hasChanged
        ? { ...l, col: updated.x, row: updated.y, w: updated.w, h: updated.h }
        : l;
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

      // Build occupancy set from all visible widgets
      const occupied = new Set<string>();
      prev.filter(l => !l.hidden).forEach(l => {
        for (let r = l.row; r < l.row + l.h; r++)
          for (let c = l.col; c < l.col + l.w; c++)
            occupied.add(`${r},${c}`);
      });

      // Scan row-by-row, col-by-col for first fitting position
      let newCol = 0;
      let newRow = 0;
      let found = false;

      const maxRow = prev.filter(l => !l.hidden).reduce((m, l) => Math.max(m, l.row + l.h), 0);

      outer: for (let row = 0; row <= maxRow; row++) {
        for (let col = 0; col <= COLS - nw; col++) {
          let fits = true;
          for (let r = row; r < row + nh && fits; r++)
            for (let c = col; c < col + nw && fits; c++)
              if (occupied.has(`${r},${c}`)) fits = false;
          if (fits) {
            newCol = col;
            newRow = row;
            found = true;
            break outer;
          }
        }
      }

      if (!found) {
        newCol = 0;
        newRow = maxRow;
      }

      const next = [
        ...prev.filter(l => l.widgetId !== widgetId),
        { widgetId, col: newCol, row: newRow, w: nw, h: nh, hidden: false },
      ];
      debouncedPersist(next);
      return next;
    });
  }, [debouncedPersist]);

  const handleReset = useCallback(() => {
    const mappedModule = module === "opportunities" || module === "sales" ? "leads" : 
                        module === "finance-accounting" ? "finance" :
                        module === "vendors" ? "procurement" :
                        module === "hr-management" ? "hr" :
                        module === "service-management" ? "service" :
                        module;
    const accessibleModules = mappedModule
      ? [mappedModule]
      : (selectedModules ?? ALL_MODULES).filter(m => allowedModules.has(m));
    const modulesToFetch = accessibleModules.length > 0 ? accessibleModules : (mappedModule ? [mappedModule] : []);
    const defs = modulesToFetch.length === 0
      ? widgetRegistry.getAll()
      : widgetRegistry.getForModules(modulesToFetch);

    let defaultVisible: typeof defs;
    if (mappedModule) {
      defaultVisible = defs;
    } else {
      // Show insights (priority) AND KPI widgets, not just KPI
      defaultVisible = defs.filter(def => def.type === "insight" || def.type === "kpi");
    }

    const next = packWidgets(defaultVisible.map(def => ({
      widgetId: def.widgetId,
      w: def.defaultPosition.w,
      h: def.defaultPosition.h,
      hidden: false })));
    setLayout(next);
    persistLayout(next);
  }, [selectedModules, allowedModules, module, persistLayout]);

  const visible = layout.filter(l => !l.hidden);
  const visibleIds = visible.map(l => l.widgetId);

  // ── Batch widget data fetching via useQueries (parallel when > 20 widgets) ──
  const tenantId = authUser?.tenantId ?? "";

  const batchQueries = useQueries({
    queries: visible.map(l => {
      const def = widgetRegistry.getAll().find(d => d.widgetId === l.widgetId);
      const isAdmin = authUser?.role === "admin";
      const hasModuleAccess = isAdmin || !def || allowedModules.has(def.module);
      const permissionDenied = !hasModuleAccess;
      return {
        queryKey: ["widget", l.widgetId, tenantId, i18n.language],
        queryFn: def ? () => def.fetchFn(tenantId, i18n) : () => Promise.resolve(null),
        enabled: !!authUser && !!def && !permissionDenied };
    }) });

  // Map widgetId → prefetched result for passing to WidgetContainer
  const prefetchMap = new Map(
    visible.map((l, idx) => [
      l.widgetId,
      {
        data: batchQueries[idx]?.data ?? undefined,
        isLoading: batchQueries[idx]?.isLoading ?? false,
        error: (batchQueries[idx]?.error as Error | null) ?? null },
    ])
  );

  const rglLayouts = visible.map(l => ({
    i: l.widgetId,
    x: l.col,
    y: l.row,
    w: l.w,
    h: l.h,
    minW: 1,
    minH: 2 }));

  const smLayouts = visible.map((l, idx) => ({
    i: l.widgetId,
    x: 0,
    y: idx * l.h,
    w: 6,
    h: l.h,
    minW: 1,
    minH: 2 }));
  const xsLayouts = visible.map((l, idx) => ({
    i: l.widgetId,
    x: 0,
    y: idx * l.h,
    w: 4,
    h: l.h,
    minW: 1,
    minH: 2 }));
  const xxsLayouts = visible.map((l, idx) => ({
    i: l.widgetId,
    x: 0,
    y: idx * l.h,
    w: 2,
    h: l.h,
    minW: 1,
    minH: 2 }));

  const layouts = {
    lg: rglLayouts,
    md: rglLayouts,
    sm: smLayouts,
    xs: xsLayouts,
    xxs: xxsLayouts };

  const moduleWidgetCounts = new Map<string, number>();
  visible.forEach(l => {
    const def = widgetRegistry.getAll().find(d => d.widgetId === l.widgetId);
    if (def) moduleWidgetCounts.set(def.module, (moduleWidgetCounts.get(def.module) ?? 0) + 1);
  });

  // intentionally empty — WidthProvider handles resize natively

  if (!layoutLoaded) {
    return (
      <div className="dashboard-loading">
        <div className="dashboard-op-spinner" />
        <span>{tDashboard("preparingWorkspace", { defaultValue: "Preparing workspace…" })}</span>
      </div>
    );
  }

  const mappedModule = module === "opportunities" || module === "sales" ? "leads" : 
                      module === "finance-accounting" ? "finance" :
                      module === "vendors" ? "procurement" :
                      module === "hr-management" ? "hr" :
                      module === "service-management" ? "service" :
                      module;

  // SECURITY: if on the home dashboard (no specific module) and the user has zero
  // accessible modules, redirect to /403 instead of showing an empty dashboard.
  const homeModules = [...(selectedModules ?? ALL_MODULES)].filter((m) => allowedModules.has(m));
  if (!mappedModule && homeModules.length === 0) {
    return <Navigate to="/403" replace />;
  }

  const quickActions = mappedModule ? QUICK_ACTIONS[mappedModule] : null;

  const greeting = (() => {
    const h = new Date().getHours();
    if (h < 12) return tDashboard("goodMorning", { defaultValue: "Good morning" });
    if (h < 17) return tDashboard("goodAfternoon", { defaultValue: "Good afternoon" });
    return tDashboard("goodEvening", { defaultValue: "Good evening" });
  })();

  const tenantAccess = { allowedRoutes, selectedModules: selectedModules ?? null };
  const openMyWork = !!authUser;
  const openApprovals = canAccess(authUser, "/approvals", null, tenantAccess);
  const openActivityFeed = !!authUser && canAccess(authUser, "/activity", null, tenantAccess);
  const SKIP_PRIMARY = new Set(["config", "reports", "notifications", "collaboration", "developer"]);
  const primaryModule = homeModules.find((m) => !SKIP_PRIMARY.has(m)) ?? homeModules[0];
  const primaryHref = primaryModule ? MODULE_START_HREF[primaryModule] : null;

  return (
    <div className={`dashboard-root ${isEditing ? "dashboard-editing" : ""}`}>
      <div className="dashboard-header">
        <div className="dashboard-header-content">
          <div className="dashboard-header-left">
            <h1 className="dashboard-title">
              {module
                ? tDashboard("moduleDashboard", {
                    defaultValue: "{{module}} Dashboard",
                    module: module.charAt(0).toUpperCase() + module.slice(1) })
                : `${greeting}, ${authUser?.firstName ?? "there"}`}
            </h1>
            <p className="dashboard-subtitle">
              {isEditing
                ? tDashboard("dragResizeOrganize", { defaultValue: "Drag, resize, and organize your widgets" })
                : module
                  ? tDashboard("performanceOverview", { defaultValue: "Performance overview for {{module}}", module })
                  : now.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}
            </p>
          </div>

          <div className="dashboard-header-actions">
            {quickActions && quickActions.map(action => (
              <button
                key={action.labelKey}
                onClick={() => window.location.href = action.href}
                style={{
                  display: "flex", alignItems: "center", gap: "0.5rem",
                  padding: "0.5rem 1rem", background: "#fff", border: `1px solid ${T.border}`,
                  borderRadius: "4px", fontSize: "0.8125rem", fontWeight: 600, color: T.brand,
                  cursor: "pointer", transition: "all 0.2s"
                }}
                onMouseEnter={e => (e.currentTarget.style.background = "var(--op-bg)")}
                onMouseLeave={e => (e.currentTarget.style.background = "#fff")}
              >
                <action.icon size={14} />
                {tc(action.labelKey, { defaultValue: action.label })}
              </button>
            ))}
            {quickActions && <div style={{ width: "1px", height: "24px", background: T.border, margin: "0 0.25rem" }} />}
            {isEditing && (
              <>
                <button onClick={() => setShowCatalogue(true)} className="dashboard-btn dashboard-op-btn--secondary">
                  <Plus size={15} /> {tDashboard("addWidget", { defaultValue: "Add Widget" })}
                </button>
                <button onClick={handleReset} className="dashboard-btn dashboard-op-btn--ghost">
                  <RotateCcw size={15} /> {tc("actions.reset", { defaultValue: "Reset" })}
                </button>
              </>
            )}
            {(authUser?.role === "admin" || authUser?.role?.includes("manager") || !authUser?.role) && (
              <button
                onClick={() => {
                  if (isEditing) {
                    // Flush any pending debounced save immediately before leaving edit mode
                    persistLayout(layoutRef.current);
                    setIsEditing(false);
                  } else {
                    setIsEditing(true);
                  }
                }}
                className={`dashboard-btn ${isEditing ? "dashboard-op-btn--primary" : "dashboard-op-btn--secondary"}`}
              >
                <Settings2 size={15} />
                {isEditing ? tDashboard("done", { defaultValue: "Done" }) : tDashboard("customize", { defaultValue: "Customize" })}
              </button>
            )}
          </div>
        </div>

        {isEditing && !module && moduleWidgetCounts.size > 1 && (
          <div className="dashboard-module-pills">
            {[...moduleWidgetCounts.entries()].map(([mod, count]) => (
              <span key={mod} className="dashboard-module-pill">
                {mod} <span className="pill-count">{count}</span>
              </span>
            ))}
          </div>
        )}
      </div>

      {!module && authUser && !isEditing && (
        <div
          style={{
            margin: "0 12px",
            padding: "10px 14px",
            background: T.brandLt,
            border: `1px solid ${T.border}`,
            borderRadius: 8,
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            gap: "10px 14px" }}
        >
          <span style={{ fontSize: 13, fontWeight: 700, color: T.navy }}>
            {tDashboard("whatsNext", { defaultValue: "What to do next" })}
          </span>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {openMyWork && (
              <button
                type="button"
                onClick={() => navigate("/work")}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                  padding: "6px 12px",
                  background: "#fff",
                  border: `1px solid ${T.border}`,
                  borderRadius: 6,
                  fontSize: 12,
                  fontWeight: 600,
                  color: T.brand,
                  cursor: "pointer",
                  fontFamily: "inherit" }}
              >
                <Inbox size={14} /> {tc("nav.workInbox", { defaultValue: "Work Inbox" })}
              </button>
            )}
            {openApprovals && (
              <button
                type="button"
                onClick={() => navigate("/approvals")}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                  padding: "6px 12px",
                  background: "#fff",
                  border: `1px solid ${T.border}`,
                  borderRadius: 6,
                  fontSize: 12,
                  fontWeight: 600,
                  color: T.brand,
                  cursor: "pointer",
                  fontFamily: "inherit" }}
              >
                <ShieldCheck size={14} /> {tc("nav.approvals", { defaultValue: "Approvals" })}
              </button>
            )}
            {authUser && (
              <button
                type="button"
                onClick={() => navigate("/notifications")}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                  padding: "6px 12px",
                  background: "#fff",
                  border: `1px solid ${T.border}`,
                  borderRadius: 6,
                  fontSize: 12,
                  fontWeight: 600,
                  color: T.brand,
                  cursor: "pointer",
                  fontFamily: "inherit" }}
              >
                <Bell size={14} /> {tc("nav.notifications", { defaultValue: "Notifications" })}
              </button>
            )}
            {openActivityFeed && (
              <button
                type="button"
                onClick={() => navigate("/activity")}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                  padding: "6px 12px",
                  background: "#fff",
                  border: `1px solid ${T.border}`,
                  borderRadius: 6,
                  fontSize: 12,
                  fontWeight: 600,
                  color: T.brand,
                  cursor: "pointer",
                  fontFamily: "inherit" }}
              >
                <LayoutDashboard size={14} /> {tc("nav.activityFeed", { defaultValue: "Activity feed" })}
              </button>
            )}
            {primaryHref && primaryModule && canAccess(authUser, primaryHref, primaryModule, tenantAccess) && (
              <button
                type="button"
                onClick={() => navigate(primaryHref)}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                  padding: "6px 12px",
                  background: "#fff",
                  border: `1px solid ${T.border}`,
                  borderRadius: 6,
                  fontSize: 12,
                  fontWeight: 600,
                  color: T.brand,
                  cursor: "pointer",
                  fontFamily: "inherit" }}
              >
                <Briefcase size={14} />{" "}
                {tDashboard("openPrimaryModule", {
                  defaultValue: "Continue in {{module}}",
                  module: primaryModule.charAt(0).toUpperCase() + primaryModule.slice(1) })}
              </button>
            )}
          </div>
        </div>
      )}

      {!module && <BffSnapshot />}

      <div className="dashboard-grid-area" style={{ padding: "12px" }}>
        {visible.length === 0 ? (
          <div className="dashboard-empty">
            <div className="dashboard-empty-icon">
              <LayoutDashboard size={40} strokeWidth={1.5} />
            </div>
            <h2>{tDashboard("emptyDashboard", { defaultValue: "Your dashboard is empty" })}</h2>
            <p>{tDashboard("emptyDashboardDesc", { defaultValue: "Add widgets to monitor your key metrics and data." })}</p>
            <button
              onClick={() => { setIsEditing(true); setShowCatalogue(true); }}
              className="dashboard-btn dashboard-op-btn--primary"
            >
              <Plus size={16} /> {tDashboard("addWidget", { defaultValue: "Add Widget" })}
            </button>
          </div>
        ) : (
          <ResponsiveGridLayout
            className="layout"
            layouts={layouts}
            breakpoints={{ lg: 1200, md: 996, sm: 768, xs: 480, xxs: 0 }}
            cols={{ lg: 12, md: 10, sm: 6, xs: 4, xxs: 2 }}
            measureBeforeMount
            rowHeight={80}
            draggableHandle=".widget-drag-handle"
            isDraggable={isEditing}
            isResizable={isEditing}
            resizeHandles={['s', 'w', 'e', 'n', 'sw', 'nw', 'se', 'ne']}
            onLayoutChange={onLayoutChange}
            margin={[10, 10]}
            containerPadding={[8, 8]}
            compactType="vertical"
            preventCollision={false}
          >
            {visible.map(l => {
              const def = widgetRegistry.getAll().find(d => d.widgetId === l.widgetId);
              const href = def?.href ?? WIDGET_HREFS[l.widgetId];
              return (
                <WidgetCard
                  key={l.widgetId}
                  layout={l}
                  onRemove={handleRemove}
                  isEditing={isEditing}
                  title={
                    def
                      ? tDashboard(widgetTitleI18nKey(l.widgetId), { defaultValue: def.title })
                      : undefined
                  }
                  href={href}
                >
                  {def ? (
                    <WidgetContainer layout={l} def={def} isEditing={isEditing} isDashboardContext={true} prefetchedData={prefetchMap.get(l.widgetId)} />
                  ) : (
                    <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", height: "100%" }}>
                      <span style={{ fontSize: 13, color: "var(--op-muted)" }}>{tDashboard("unknownWidget", { defaultValue: "Unknown widget" })}</span>
                    </div>
                  )}
                </WidgetCard>
              );
            })}
          </ResponsiveGridLayout>
        )}
      </div>

      {showCatalogue && (
        <CataloguePanel
          visibleIds={new Set(visibleIds)}
          onAdd={handleAdd}
          onClose={() => setShowCatalogue(false)}
          module={module}
        />
      )}
    </div>
  );
}
