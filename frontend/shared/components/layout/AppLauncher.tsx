import React, { useState, useEffect, useRef, useCallback } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import api from "@shared/lib/apiClient";
import { getBaseDomain } from "@shared/lib/domain";
import { useSelectedModules } from "@shared/hooks/useSelectedModules";

/* ─── Types ─────────────────────────────────────────────────────────────── */
export interface QuickLink {
  id: string; label: string; url: string; icon?: string; color?: string; description?: string; sortOrder: number;
}
export interface RecentItem {
  id: string; recordType: string; recordId: string; title: string; subtitle?: string; url: string; visitedAt: string;
}
export interface PinnedAction {
  id: string; label: string; actionType: string; actionPayload?: Record<string, unknown>; icon?: string; color?: string; description?: string;
}
interface LauncherData { quickLinks: QuickLink[]; recentItems: RecentItem[]; pinnedActions: PinnedAction[]; }

/* ─── SLDS colour tokens ─────────────────────────────────────────────────── */
const C = {
  navy: "var(--op-brand, var(--op-text))", brand: "var(--op-accent, var(--op-accent))", brandDk: "var(--op-accent-dk, var(--op-info))", brandLt: "var(--op-accent-lt, var(--op-badge-blue-bg))",
  white: "var(--op-bg)", border: "var(--op-border, var(--op-gray-200))", bg: "var(--op-bg, var(--op-gray-100))", muted: "var(--op-muted, var(--op-muted))",
  text: "var(--op-text, var(--op-text))", danger: "var(--op-danger, var(--op-danger))", success: "var(--op-success, var(--op-success))" };

/* ─── SLDS standard-object colour palette (same as SF) ──────────────────── */
const TILE_COLORS = [
  "var(--op-accent)","var(--op-text)","var(--op-badge-green)","var(--op-chart-3)","var(--op-warning)",
  "var(--op-chart-6)","var(--op-accent-dk)","var(--op-danger)","var(--op-secondary)","var(--op-info)",
];
function tileColor(label: string) {
  let h = 0; for (let i = 0; i < label.length; i++) h = (h * 31 + label.charCodeAt(i)) & 0xffffffff;
  return TILE_COLORS[Math.abs(h) % TILE_COLORS.length]!;
}
function initials(label: string) {
  const w = label.trim().split(/\s+/);
  return w.length >= 2 ? (w[0]![0]! + w[1]![0]!).toUpperCase() : label.slice(0, 2).toUpperCase();
}

/* ─── SVG icon set (inline SLDS-style utility icons) ────────────────────── */
const Icon = ({ name, size = 16, color = "currentColor", src }: { name?: string; size?: number; color?: string; src?: string }) => {
  if (src) {
    return <img src={src} width={size} height={size} alt="" style={{ flexShrink: 0, objectFit: "contain" }} />;
  }
  const paths: Record<string, React.ReactNode> = {
    home:        <path d="M9 19H5V9.5L12 3l7 6.5V19h-4v-5H9v5z" fill={color}/>,
    leads:       <path d="M12 2a5 5 0 1 1 0 10A5 5 0 0 1 12 2zm0 12c5.33 0 8 2.67 8 4v2H4v-2c0-1.33 2.67-4 8-4z" fill={color}/>,
    opportunity: <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" fill={color}/>,
    partner:     <><path d="M16 11c1.66 0 2.99-1.34 2.99-3S17.66 5 16 5c-1.66 0-3 1.34-3 3s1.34 3 3 3zm-8 0c1.66 0 2.99-1.34 2.99-3S9.66 5 8 5C6.34 5 5 6.34 5 8s1.34 3 3 3zm0 2c-2.33 0-7 1.17-7 3.5V19h14v-2.5c0-2.33-4.67-3.5-7-3.5zm8 0c-.29 0-.62.02-.97.05 1.16.84 1.97 1.97 1.97 3.45V19h6v-2.5c0-2.33-4.67-3.5-7-3.5z" fill={color}/></>,
    presales:    <path d="M19 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm-7 3c1.93 0 3.5 1.57 3.5 3.5S13.93 13 12 13s-3.5-1.57-3.5-3.5S10.07 6 12 6zm7 13H5v-.23c0-.62.28-1.2.76-1.58C7.47 15.82 9.64 15 12 15s4.53.82 6.24 2.19c.48.38.76.97.76 1.58V19z" fill={color}/>,
    quotation:   <path d="M14 2H6c-1.1 0-2 .9-2 2v16c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V8l-6-6zm2 16H8v-2h8v2zm0-4H8v-2h8v2zm-3-5V3.5L18.5 9H13z" fill={color}/>,
    project:     <path d="M3 3h18v2H3V3zm0 4h12v2H3V7zm0 4h18v2H3v-2zm0 4h12v2H3v-2zm0 4h18v2H3v-2z" fill={color}/>,
    ticket:      <path d="M20 12c0-1.1.9-2 2-2V6c0-1.1-.9-2-2-2H4c-1.1 0-2 .9-2 2v4c1.1 0 2 .9 2 2s-.9 2-2 2v4c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2v-4c-1.1 0-2-.9-2-2z" fill={color}/>,
    knowledge:   <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 17h-2v-2h2v2zm2.07-7.75l-.9.92C13.45 12.9 13 13.5 13 15h-2v-.5c0-1.1.45-2.1 1.17-2.83l1.24-1.26c.37-.36.59-.86.59-1.41 0-1.1-.9-2-2-2s-2 .9-2 2H8c0-2.21 1.79-4 4-4s4 1.79 4 4c0 .88-.36 1.68-.93 2.25z" fill={color}/>,
    reports:     <path d="M19 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zM9 17H7v-7h2v7zm4 0h-2V7h2v10zm4 0h-2v-4h2v4z" fill={color}/>,
    link:        <path d="M3.9 12c0-1.71 1.39-3.1 3.1-3.1h4V7H7c-2.76 0-5 2.24-5 5s2.24 5 5 5h4v-1.9H7c-1.71 0-3.1-1.39-3.1-3.1zM8 13h8v-2H8v2zm9-6h-4v1.9h4c1.71 0 3.1 1.39 3.1 3.1s-1.39 3.1-3.1 3.1h-4V17h4c2.76 0 5-2.24 5-5s-2.24-5-5-5z" fill={color}/>,
    add:         <path d="M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z" fill={color}/>,
    close:       <path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z" fill={color}/>,
    search:      <path d="M15.5 14h-.79l-.28-.27A6.471 6.471 0 0 0 16 9.5 6.5 6.5 0 1 0 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z" fill={color}/>,
    clock:       <path d="M11.99 2C6.47 2 2 6.48 2 12s4.47 10 9.99 10C17.52 22 22 17.52 22 12S17.52 2 11.99 2zM12 20c-4.42 0-8-3.58-8-8s3.58-8 8-8 8 3.58 8 8-3.58 8-8 8zm.5-13H11v6l5.25 3.15.75-1.23-4.5-2.67V7z" fill={color}/>,
    edit:        <path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04c.39-.39.39-1.02 0-1.41l-2.34-2.34c-.39-.39-1.02-.39-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z" fill={color}/>,
    trash:       <path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z" fill={color}/>,
    drag:        <path d="M11 18c0 1.1-.9 2-2 2s-2-.9-2-2 .9-2 2-2 2 .9 2 2zm-2-8c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm0-6c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm6 4c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2zm0 2c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm0 6c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2z" fill={color}/>,
    chevron:     <path d="M10 6L8.59 7.41 13.17 12l-4.58 4.59L10 18l6-6z" fill={color}/> };
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" style={{ flexShrink: 0 }}>
      {name && paths[name] ? paths[name] : paths["link"]}
    </svg>
  );
};

/* ─── Nav section definitions — mirrors App.tsx buildNavGroups exactly ──── */
interface NavSection {
  label: string;
  url: string;
  iconName: string;
  color: string;
  items: Array<{ label: string; url: string; description: string }>;
}

const NAV_SECTIONS: NavSection[] = [
  {
    label: "Sales", url: "/leads", iconName: "leads", color: "var(--op-accent)",
    items: [
      { label: "Leads",             url: "/leads/list",             description: "Lead list" },
      { label: "Pipeline",          url: "/leads/pipeline",         description: "Drag-and-drop pipeline" },
      { label: "Opportunities",     url: "/leads/opportunities",    description: "Pipeline & deals" },
      { label: "Forecasting",       url: "/leads/forecast",         description: "Revenue forecast" },
      { label: "Forecast Manager",  url: "/leads/forecast-manager", description: "Manager override & quota" },
      { label: "Win / Loss",        url: "/leads/win-loss",         description: "Win/loss analysis" },
      { label: "Lead Scoring",      url: "/leads/scoring",          description: "Lead score settings" },
      { label: "Duplicate Review",  url: "/leads/duplicates",       description: "Detect & merge duplicates" },
      { label: "Import Leads",      url: "/leads/import",           description: "CSV upload & mapping" },
      { label: "Assignment Rules",  url: "/leads/assignment-rules", description: "Lead routing rules" },
      { label: "Quotations",        url: "/quotations",             description: "Quotes & proposals" },
      { label: "Quote Approvals",   url: "/quotations/approvals",   description: "Pending approval queue" },
      { label: "Quote Templates",   url: "/quotations/templates",   description: "Template library" },
      { label: "Quote Analytics",   url: "/quotations/analytics",   description: "Win/loss & cycle time" },
      { label: "Expiring Quotes",   url: "/quotations/expiring",    description: "Quotes expiring soon" },
      { label: "Pre-Sales",         url: "/presales",               description: "Pre-sales overview" },
      { label: "Engagements",       url: "/presales/engagements",   description: "All presales engagements" },
      { label: "RFP Tracker",       url: "/presales/rfp-tracker",   description: "RFP management & tracking" },
      { label: "SE Workload",       url: "/presales/se-workload",   description: "SE capacity & assignments" },
      { label: "BOM Builder",       url: "/presales/bom-builder",   description: "Bill of materials builder" },
      { label: "Quote Win / Loss", url: "/quotations/win-loss",    description: "Win/loss analysis for quotes" },
      { label: "CPQ Rules",        url: "/quotations/cpq-rules",   description: "Configure-price-quote rules" },
      { label: "Tax Rates",        url: "/quotations/tax-rates",   description: "Quote tax rate settings" },
    ] },
  {
    label: "CRM", url: "/crm", iconName: "partner", color: "var(--op-text)",
    items: [
      { label: "Accounts",       url: "/crm/accounts",        description: "Account management" },
      { label: "Contacts",       url: "/crm/contacts",        description: "Contact management" },
      { label: "Pipeline",       url: "/crm/pipeline",        description: "Opportunity pipeline" },
      { label: "Leads",          url: "/crm/leads",           description: "Lead management" },
      { label: "Activities",     url: "/crm/activities",      description: "Activity calendar" },
      { label: "AI Intelligence",url: "/crm/ai-intelligence", description: "AI-powered deal insights" },
      { label: "Duplicates",     url: "/crm/duplicates",      description: "Detect & merge duplicates" },
      { label: "Segmentation",   url: "/crm/segmentation",    description: "Account segment labels" },
      { label: "Territories",    url: "/crm/territories",     description: "Territory rules & assignment" },
      { label: "Playbooks",      url: "/crm/playbooks",       description: "Sales playbooks & steps" },
      { label: "NPS",            url: "/crm/nps",             description: "Net Promoter Score surveys" },
      { label: "Reports",        url: "/crm/reports",         description: "CRM analytics & reports" },
      { label: "Import",         url: "/crm/import",          description: "Bulk import accounts" },
      { label: "Activity Calendar", url: "/crm/calendar",      description: "Activity & event calendar" },
      { label: "Saved Views",       url: "/crm/saved-views",    description: "Saved list views & filters" },
      { label: "Favorites",         url: "/crm/favorites",      description: "Bookmarked records" },
      { label: "Email Signatures",  url: "/crm/email-signatures", description: "Email signature templates" },
    ] },
  {
    label: "Marketing", url: "/marketing", iconName: "opportunity", color: "var(--op-chart-6)",
    items: [
      { label: "Campaigns",        url: "/marketing/campaigns",          description: "Marketing campaigns" },
      { label: "Email Builder",    url: "/marketing/email",              description: "Email campaign builder" },
      { label: "Automation",       url: "/marketing/automation",         description: "Trigger-based automation" },
      { label: "Campaign Calendar",url: "/marketing/calendar",           description: "Campaign timeline view" },
      { label: "Campaign Execution",url: "/marketing/execution",         description: "Campaign execution view" },
      { label: "Comparison",       url: "/marketing/compare",            description: "Side-by-side metrics" },
      { label: "Analytics",        url: "/marketing/analytics",          description: "Campaign analytics" },
      { label: "Attribution",      url: "/marketing/attribution",        description: "Multi-touch attribution" },
      { label: "Deliverability",   url: "/marketing/deliverability",     description: "Bounce rates & suppression" },
      { label: "Email Templates",  url: "/marketing/templates",          description: "Email template library" },
      { label: "Lead Scoring",     url: "/marketing/scoring",            description: "Lead scoring rules" },
      { label: "Scoring Models",   url: "/marketing/scoring/models",     description: "Multi-model scoring" },
      { label: "Commerce",         url: "/commerce",                     description: "E-commerce & orders" },
      { label: "Orders",           url: "/commerce/orders",              description: "Sales orders" },
      { label: "Invoices",         url: "/commerce/invoices",            description: "Customer invoices" },
      { label: "Contracts",        url: "/commerce/contracts",           description: "Customer contracts" },
      { label: "Return Orders",    url: "/commerce/return-orders",       description: "Returns & refunds" },
      { label: "Subscriptions",    url: "/commerce/subscriptions",       description: "Subscription management" },
      { label: "Billing Schedules",url: "/commerce/billing-schedules",   description: "Recurring billing schedules" },
      { label: "Revenue Recognition",url: "/commerce/revenue-recognition",description: "Deferred revenue" },
      { label: "Advanced Billing", url: "/commerce/billing",             description: "Usage-based billing" },
    ] },
  {
    label: "Vendors", url: "/vendors", iconName: "partner", color: "var(--op-chart-3)",
    items: [
      { label: "Vendors List",       url: "/vendors/list",        description: "Vendor management" },
      { label: "RFQ Management",     url: "/vendors/rfq",         description: "Request for quotation" },
      { label: "Vendor Evaluations", url: "/vendors/evaluations", description: "Vendor scoring" },
      { label: "Vendor Portal",      url: "/vendors/portal",      description: "Vendor self-service" },
    ] },
  {
    label: "Projects", url: "/projects", iconName: "project", color: "var(--op-badge-green)",
    items: [
      { label: "All Projects",     url: "/projects/list",                description: "All projects list" },
      { label: "Kanban Board",     url: "/projects/board",               description: "Task kanban" },
      { label: "Gantt View",       url: "/projects/gantt-view",          description: "Gantt chart timeline" },
      { label: "Resource Board",   url: "/projects/resource-board",      description: "Resource allocation" },
      { label: "Budget Overview",  url: "/projects/budget",              description: "Budget vs actual" },
      { label: "Resource Planning",url: "/projects/resources",           description: "Team assignments" },
      { label: "Milestones",       url: "/projects/milestones-overview", description: "Track milestones" },
        { label: "Time Log",         url: "/projects/time/log",            description: "Log time on tasks" },
        { label: "Tasks",            url: "/projects/tasks",              description: "Tasks overview" },
        { label: "Profitability",    url: "/projects/profitability",      description: "Project profitability" },
      ] },
  {
    label: "Support", url: "/tickets", iconName: "ticket", color: "var(--op-danger)",
    items: [
      { label: "Tickets",          url: "/tickets",                   description: "Support tickets" },
      { label: "SLA Management",   url: "/tickets/sla",               description: "SLA tracking" },
      { label: "SLA Configuration",url: "/tickets/sla-configuration", description: "SLA policy editor" },
      { label: "Escalation Rules", url: "/tickets/escalation",        description: "Auto-escalation" },
      { label: "Agent Workload",   url: "/tickets/agent-workload",    description: "Workload dashboard" },
      { label: "Ticket Templates", url: "/tickets/templates",         description: "Pre-filled templates" },
      { label: "Analytics",        url: "/tickets/analytics",         description: "Ticket analytics" },
      { label: "Canned Responses", url: "/tickets/canned-responses",  description: "Pre-written replies" },
      { label: "Customer Portal",  url: "/tickets/portal-config",     description: "Portal settings" },
      { label: "Knowledge Base",   url: "/knowledge",                 description: "Knowledge base" },
      { label: "Articles",         url: "/knowledge/articles",        description: "Browse articles" },
      { label: "Categories",       url: "/knowledge/categories",      description: "Article categories" },
      { label: "Knowledge Portal", url: "/knowledge/portal",          description: "External knowledge portal" },
    ] },
  {
    label: "Service", url: "/service", iconName: "ticket", color: "var(--op-accent-dk)",
    items: [
      { label: "Service Dashboard",    url: "/service",             description: "Service overview" },
      { label: "Service Orders",       url: "/service/list",        description: "All service orders" },
      { label: "New Service Order",    url: "/service/new",         description: "Create a service order" },
      { label: "Dispatch Board",       url: "/service/dispatch",    description: "Map-based dispatch" },
      { label: "SLA Tracking",         url: "/service/sla",         description: "SLA deadlines & breach" },
      { label: "Maintenance Schedule", url: "/service/maintenance", description: "Recurring maintenance" },
      { label: "Technicians",          url: "/service/technicians", description: "Technician management" },
      { label: "Equipment",            url: "/service/equipment",     description: "Equipment registry" },
      { label: "Saved Views",          url: "/service/saved-views",   description: "Saved list views & filters" },
      { label: "Favorites",            url: "/service/favorites",     description: "Bookmarked service records" },
      { label: "AI Insights",          url: "/service/ai-insights",   description: "AI-powered service insights" },
    ] },
  {
    label: "Finance", url: "/finance", iconName: "reports", color: "var(--op-secondary)",
    items: [
      { label: "General Ledger",       url: "/finance/ledger",              description: "Chart of accounts & journals" },
      { label: "Journal Entries",      url: "/finance/journal-entries",     description: "Journal entry list" },
      { label: "Analytic Accounts",    url: "/finance/analytic-accounts",   description: "Analytic account dimensions" },
      { label: "Accounts Payable",     url: "/finance/payable",             description: "Vendor invoices & payments" },
      { label: "Accounts Receivable",  url: "/finance/receivable",          description: "Customer invoices" },
      { label: "Payments",             url: "/finance/payments",            description: "Payment register" },
      { label: "Dunning",              url: "/finance/dunning",             description: "Dunning management" },
      { label: "Bank Reconciliation",  url: "/finance/bank-reconciliation", description: "Bank reconciliation" },
      { label: "Recurring Entries",    url: "/finance/recurring-entries",   description: "Automated journal entries" },
      { label: "Expense Reports",      url: "/finance/expense-reports",     description: "Submit & approve expenses" },
      { label: "Fixed Assets",         url: "/finance/fixed-assets",        description: "Asset management" },
      { label: "Budgets",              url: "/finance/budgets",             description: "Budget management" },
      { label: "Financial Reports",    url: "/finance/reports",             description: "Balance sheet, P&L, cash flow" },
      { label: "Tax Configuration",    url: "/finance/tax-configuration",   description: "Tax rates & fiscal positions" },
      { label: "Exchange Rates",       url: "/finance/exchange-rates",      description: "Currency exchange rates" },
      { label: "Audit Log",            url: "/finance/audit-log",           description: "Finance audit trail" },
    ] },
  {
    label: "Operations", url: "/hr", iconName: "leads", color: "var(--op-info)",
    items: [
      { label: "HR",                url: "/hr",                            description: "Human resources" },
      { label: "Employees",         url: "/hr/employees",                  description: "Employee management" },
      { label: "Job Postings",      url: "/hr/job-postings",               description: "Job postings & applicants" },
      { label: "Payroll Runs",      url: "/hr/payroll-runs",               description: "Payroll run history" },
      { label: "Leave Calendar",    url: "/hr/leave-calendar",             description: "Team leave calendar" },
      { label: "Recruitment Board", url: "/hr/recruitment-board",          description: "Applicant pipeline" },
      { label: "Performance Reviews",url: "/hr/performance-reviews",       description: "Review cycles" },
      { label: "Org Chart",         url: "/hr/org-chart",                  description: "Organization chart" },
      { label: "Deduction Rules",   url: "/hr/deduction-rules",            description: "Payroll deduction rules" },
      { label: "Leave Management",  url: "/hr/leave",                      description: "Leave requests & balances" },
      { label: "Leave Accrual",     url: "/hr/leave-accrual",              description: "Leave accrual policies" },
      { label: "Procurement",       url: "/procurement",                   description: "Procurement & purchasing" },
      { label: "Purchase Orders",   url: "/procurement/purchase-orders",   description: "Manage purchase orders" },
      { label: "Purchase Requests", url: "/procurement/purchase-requests", description: "Purchase requisitions" },
      { label: "RFQ",               url: "/procurement/rfq",               description: "Request for quotation" },
      { label: "Goods Receipt",     url: "/procurement/goods-receipt",     description: "Receive & inspect goods" },
      { label: "Inventory Levels",  url: "/procurement/inventory-levels",  description: "Stock levels" },
      { label: "Demand Forecast",   url: "/procurement/demand-forecast",   description: "Demand forecasting" },
      { label: "Warehouses",        url: "/procurement/warehouses",        description: "Warehouse management" },
      { label: "Shipments",         url: "/procurement/shipments",         description: "Inbound/outbound shipments" },
      { label: "Three-Way Match",   url: "/procurement/three-way-match",   description: "PO/receipt/invoice matching" },
      { label: "Traceability",      url: "/procurement/traceability",      description: "Lot & serial tracking" },
      { label: "Vendor Evaluations",url: "/procurement/vendor-evaluations",description: "Supplier performance" },
      { label: "Landed Costs",      url: "/procurement/landed-costs",      description: "Import cost allocation" },
      { label: "Catalog",           url: "/catalog",                       description: "Product catalog" },
      { label: "Products",          url: "/catalog/products",              description: "Product list" },
      { label: "SKUs",              url: "/catalog/skus",                  description: "SKU management" },
      { label: "Pricing Tiers",     url: "/catalog/pricing-tiers",         description: "Price list management" },
      { label: "Bundles",           url: "/catalog/bundles",               description: "Product bundles & kits" },
      { label: "Bulk Import",       url: "/catalog/bulk-import",           description: "Bulk product import" },
      { label: "Volume Pricing",    url: "/catalog/volume-pricing",        description: "Volume-based pricing" },
      { label: "Bulk Export",       url: "/catalog/bulk-export",           description: "Bulk product export" },
      { label: "MRP",               url: "/mrp",                           description: "Manufacturing" },
      { label: "BOMs",              url: "/mrp/boms",                      description: "Bill of materials" },
      { label: "Work Orders",       url: "/mrp/work-orders",               description: "Production work orders" },
      { label: "Work Order Board",  url: "/mrp/work-order-board",          description: "Work order kanban" },
      { label: "Work Centers",      url: "/mrp/work-centers",              description: "Work center management" },
      { label: "Capacity Planning", url: "/mrp/capacity-planning",         description: "Work center utilization" },
      { label: "Quality Inspections",url: "/mrp/quality-inspections",      description: "Quality control" },
      { label: "NCRs",              url: "/mrp/ncrs",                      description: "Non-conformance reports" },
      { label: "CAPA",              url: "/mrp/capa",                      description: "Corrective actions" },
      { label: "Inspection Plans",  url: "/mrp/inspection-plans",          description: "Inspection plan library" },
      { label: "Capacity Calendar", url: "/mrp/capacity-calendar",         description: "Capacity timeline view" },
      { label: "MRP Run",           url: "/mrp/mrp-run",                   description: "Material requirements planning" },
      { label: "MRP Run Detail",    url: "/mrp/mrp-run-detail",            description: "Planned order details" },
    ] },
  {
    label: "Reports", url: "/reports", iconName: "reports", color: "var(--op-warning)",
    items: [
      { label: "Dashboards",        url: "/reports",            description: "Analytics dashboards" },
      { label: "Scheduled",         url: "/reports/scheduled",  description: "Scheduled reports" },
      { label: "Builder",           url: "/reports/builder",    description: "Custom report builder" },
      { label: "Dashboards Manager",url: "/reports/dashboards", description: "Dashboard CRUD & templates" },
      { label: "KPI Manager",       url: "/reports/kpis",       description: "KPI definitions & thresholds" },
      { label: "Analytics Studio",  url: "/reports/analytics",  description: "Trend & cross-module analytics" },
      { label: "AI Insights",       url: "/reports/ai-insights",description: "AI forecasts & anomaly detection" },
      { label: "Exec Command Center",url: "/reports/exec",      description: "C-suite command dashboards" },
    ] },
  {
    label: "Admin", url: "/config", iconName: "edit", color: "var(--op-secondary)",
    items: [
      { label: "Configuration",     url: "/config",                        description: "System configuration" },
      { label: "Custom Fields",     url: "/config/custom-fields",          description: "Custom field definitions" },
      { label: "Custom Objects",    url: "/config/custom-objects",         description: "Custom object definitions" },
      { label: "Forms",             url: "/config/forms",                  description: "Form builder & layouts" },
      { label: "Approval Workflows",url: "/config/approval-workflows",     description: "Approval workflow definitions" },
      { label: "Feature Flags",     url: "/config/feature-flags",          description: "Toggle features on/off" },
      { label: "Scheduled Jobs",    url: "/config/jobs",                   description: "Background job scheduler" },
      { label: "Notifications",     url: "/notifications",                 description: "Notification center" },
      { label: "Notification Settings", url: "/notifications/settings",    description: "Configure notification preferences" },
      { label: "Digest Settings",   url: "/notifications/digest",          description: "Email digest configuration" },
      { label: "Approvals",         url: "/approvals",                     description: "Pending approval requests" },
      { label: "Work Inbox",        url: "/work",                          description: "Workflow task inbox" },
      { label: "Activity Feed",     url: "/activity",                      description: "Global activity feed & mentions" },
      { label: "Workflows",         url: "/workflows",                     description: "Workflow automation engine" },
      { label: "API Keys",        url: "/developer/api-keys",      description: "API key management" },
      { label: "Webhooks",        url: "/developer/webhooks",      description: "Webhook endpoints" },
      { label: "Webhook DLQ",     url: "/developer/webhooks/dlq",  description: "Dead letter queue" },
      { label: "OAuth Apps",      url: "/developer/oauth-apps",    description: "OAuth app registrations" },
      { label: "Plugins",         url: "/developer/plugins",       description: "Plugin management" },
      { label: "Integrations",    url: "/developer/integrations",  description: "Microsoft 365, Salesforce & more" },
      { label: "ETL Pipelines",   url: "/developer/etl",           description: "ETL pipeline builder" },
      { label: "Event Stream",    url: "/developer/events",        description: "Real-time event stream" },
      { label: "Extensions",      url: "/developer/extensions",    description: "Extension marketplace" },
      { label: "DSAR Requests",   url: "/compliance/dsar-requests",    description: "Data subject requests" },
      { label: "Erasure Requests",url: "/compliance/erasure-requests", description: "Right to erasure" },
      { label: "Consent Records", url: "/compliance/consent-records",  description: "Consent management" },
      { label: "Risk Assessments",url: "/compliance/risk-assessments", description: "Data protection impact" },
      { label: "Checklists",      url: "/compliance/checklists",       description: "Audit checklists" },
      { label: "Audit Log",       url: "/compliance/audit-log",        description: "Compliance audit trail" },
    ] },
  {
    label: "Platform", url: "/relationships", iconName: "link", color: "var(--op-chart-6)",
    items: [
      { label: "Relationship Graph", url: "/relationships", description: "Visualize records and their connections" },
    ] },
];

/* ─── Default tiles shown before user adds anything ─────────────────────── */
const _DEFAULT_APPS: Array<{ label: string; description: string; url: string; iconName: string }> = [
  { label: "Home",          description: "Your personal dashboard and activity feed.",          url: "/",             iconName: "home"        },
  { label: "Leads",         description: "Track and manage your inbound sales leads.",          url: "/leads/list",   iconName: "leads"       },
  { label: "Opportunities", description: "Pipeline deals and revenue opportunities.",           url: "/leads/opportunities",iconName: "opportunity" },
  { label: "Partners",      description: "Vendor and partner relationship management.",         url: "/vendors",      iconName: "partner"     },
  { label: "Presales",      description: "Technical presales engagements and demos.",           url: "/presales",     iconName: "presales"    },
  { label: "Quotations",    description: "Create and manage customer quotations.",              url: "/quotations",   iconName: "quotation"   },
  { label: "Projects",      description: "Delivery projects and milestone tracking.",           url: "/projects",     iconName: "project"     },
  { label: "Support",       description: "Customer support tickets and SLA management.",       url: "/tickets",      iconName: "ticket"      },
  { label: "Knowledge",     description: "Internal knowledge base and documentation.",         url: "/knowledge",    iconName: "knowledge"   },
  { label: "Reports",       description: "Analytics, dashboards and business reports.",        url: "/reports",      iconName: "reports"     },
  // Enterprise modules
  { label: "Finance",       description: "General ledger, AP/AR, payroll and financial reports.", url: "/finance",     iconName: "reports"   },
  { label: "HR",            description: "Employee records, recruitment, leave and payroll.",  url: "/hr",           iconName: "leads"       },
  { label: "Procurement",   description: "Purchase orders, inventory and supplier management.",url: "/procurement",  iconName: "quotation"   },
  { label: "CRM",           description: "Customer accounts, contacts and segmentation.",      url: "/crm",          iconName: "partner"     },
  { label: "Marketing",     description: "Campaigns, email marketing and lead scoring.",       url: "/marketing",    iconName: "opportunity" },
  { label: "Commerce",      description: "Sales orders, invoicing and contract management.",   url: "/commerce",     iconName: "ticket"      },
  { label: "Catalog",       description: "Product catalog, SKUs and pricing tiers.",           url: "/catalog",      iconName: "knowledge"   },
  { label: "MRP",           description: "Manufacturing, BOMs, work orders and quality.",       url: "/mrp",          iconName: "opportunity" },
  { label: "Developer",     description: "API keys, webhooks and plugin management.",          url: "/developer",    iconName: "link"        },
  { label: "Compliance",    description: "GDPR tools, risk assessments and consent records.",  url: "/compliance",   iconName: "project"     },
  { label: "Config",        description: "Custom fields, objects and form builder.",           url: "/config",       iconName: "edit"        },
];

const RECORD_TYPE_ICON: Record<string, string> = {
  lead: "leads", opportunity: "opportunity", vendor: "partner",
  quotation: "quotation", project: "project", ticket: "ticket",
  knowledge: "knowledge", user: "leads" };

/* ─── Add Quick Link form ────────────────────────────────────────────────── */
function AddLinkForm({ initial, onSave, onCancel }: {
  initial?: Partial<QuickLink>;
  onSave: (d: { label: string; url: string; description?: string }) => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const [label, setLabel] = useState(initial?.label ?? "");
  const [url, setUrl] = useState(initial?.url ?? "");
  const [desc, setDesc] = useState(initial?.description ?? "");
  const valid = label.trim().length > 0 && url.trim().length > 0;

  const field: React.CSSProperties = { width: "100%", padding: "0.5rem 0.75rem", border: `1px solid ${C.border}`, borderRadius: "4px", fontSize: "0.8125rem", outline: "none", boxSizing: "border-box", fontFamily: "inherit" };

  return (
    <div style={{ padding: "1.25rem", borderTop: `1px solid ${C.border}`, background: "var(--op-gray-50)" }}>
      <div style={{ fontWeight: 700, fontSize: "0.875rem", color: C.text, marginBottom: "1rem" }}>
        {initial?.id ? t("appLauncher.editQuickLink", "Edit Quick Link") : t("appLauncher.addQuickLink", "Add Quick Link")}
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
        <div>
          <label style={{ fontSize: "0.75rem", fontWeight: 600, color: C.muted, display: "block", marginBottom: "0.25rem" }}>{t("appLauncher.labelRequired", "Label *")}</label>
          <input value={label} onChange={e => setLabel(e.target.value)} placeholder={t("appLauncher.labelPlaceholder", "e.g. Follow Project Alpha")} style={field} />
        </div>
        <div>
          <label style={{ fontSize: "0.75rem", fontWeight: 600, color: C.muted, display: "block", marginBottom: "0.25rem" }}>{t("appLauncher.urlRequired", "URL or Path *")}</label>
          <input value={url} onChange={e => setUrl(e.target.value)} placeholder={t("appLauncher.urlPlaceholder", "e.g. /projects/abc-123")} style={field} />
        </div>
        <div>
          <label style={{ fontSize: "0.75rem", fontWeight: 600, color: C.muted, display: "block", marginBottom: "0.25rem" }}>{t("appLauncher.description", "Description")}</label>
          <input value={desc} onChange={e => setDesc(e.target.value)} placeholder={t("appLauncher.descriptionPlaceholder", "Short description (optional)")} style={field} />
        </div>
        <div style={{ display: "flex", gap: "0.5rem", justifyContent: "flex-end" }}>
          <button type="button" onClick={onCancel}
            style={{ padding: "0.4375rem 1rem", border: `1px solid ${C.border}`, borderRadius: "4px", background: C.white, cursor: "pointer", fontSize: "0.8125rem", fontFamily: "inherit" }}>
            {t("appLauncher.cancel", "Cancel")}
          </button>
          <button type="button" onClick={() => valid && onSave({ label: label.trim(), url: url.trim(), description: desc.trim() || undefined })}
            disabled={!valid}
            style={{ padding: "0.4375rem 1rem", border: "none", borderRadius: "4px", background: valid ? C.brand : C.border, color: C.white, cursor: valid ? "pointer" : "default", fontSize: "0.8125rem", fontWeight: 600, fontFamily: "inherit" }}>
            {t("appLauncher.save", "Save")}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ─── App Tile (SLDS slds-app-launcher__tile style) ─────────────────────── */
function AppTile({ label, description, url, iconName, color, onNavigate, onEdit, onRemove, isCustom }: {
  label: string; description?: string; url: string; iconName?: string; color?: string;
  onNavigate: () => void; onEdit?: () => void; onRemove?: () => void; isCustom?: boolean;
}) {
  const { t } = useTranslation();
  const bg = color ?? tileColor(label);
  const abbr = initials(label);
  const [hovered, setHovered] = useState(false);
  const isExternal = url.startsWith("http") || url.includes(".");
  const getDomain = (u: string) => {
    try {
      const d = u.startsWith("http") ? new URL(u).hostname : u.split("/")[0]?.split("?")[0];
      return d || u;
    } catch { return u; }
  };
  const iconSrc = isExternal 
    ? `https://www.google.com/s2/favicons?domain=${getDomain(url)}&sz=64` 
    : undefined;

  return (
    <div
      style={{ display: "flex", alignItems: "flex-start", gap: "0.875rem", padding: "0.875rem 1rem", borderRadius: "4px", border: `1px solid ${hovered ? C.brand : C.border}`, cursor: "pointer", transition: "border-color 0.1s, box-shadow 0.1s", boxShadow: hovered ? `0 0 0 1px ${C.brand}` : "none", background: C.white, position: "relative" }}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onClick={onNavigate}
    >
      {/* Avatar square */}
      <div style={{ width: "3rem", height: "3rem", borderRadius: "4px", background: iconSrc ? "transparent" : bg, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, overflow: "hidden", border: iconSrc ? `1px solid ${C.border}` : "none" }}>
        {iconSrc 
          ? <Icon src={iconSrc} size={32} />
          : iconName
            ? <Icon name={iconName} size={22} color={C.white} />
            : <span style={{ color: C.white, fontWeight: 700, fontSize: "0.875rem", letterSpacing: "0.02em" }}>{abbr}</span>
        }
      </div>
      {/* Body */}
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontWeight: 700, fontSize: "0.875rem", color: hovered ? C.brand : C.text, marginBottom: "0.25rem", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{label}</div>
        {description && <div style={{ fontSize: "0.75rem", color: C.muted, lineHeight: 1.4, display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{description}</div>}
      </div>
      {/* Custom link actions */}
      {isCustom && (
        <div style={{ display: "flex", gap: "0.25rem", flexShrink: 0 }} onClick={e => e.stopPropagation()}>
          {onEdit && (
            <button type="button" onClick={onEdit} title={t("appLauncher.edit", "Edit")}
              style={{ background: "none", border: "none", cursor: "pointer", color: C.muted, padding: "0.25rem", borderRadius: "4px", display: "flex" }}
              onMouseEnter={e => (e.currentTarget.style.color = C.brand)}
              onMouseLeave={e => (e.currentTarget.style.color = C.muted)}>
              <Icon name="edit" size={14} color="currentColor" />
            </button>
          )}
          {onRemove && (
            <button type="button" onClick={onRemove} title={t("appLauncher.remove", "Remove")}
              style={{ background: "none", border: "none", cursor: "pointer", color: C.muted, padding: "0.25rem", borderRadius: "4px", display: "flex" }}
              onMouseEnter={e => (e.currentTarget.style.color = C.danger)}
              onMouseLeave={e => (e.currentTarget.style.color = C.muted)}>
              <Icon name="trash" size={14} color="currentColor" />
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/* ─── Subdomain navigation helpers ──────────────────────────────────────── */

/** Reverse map: route prefix → subdomain */
const ROUTE_TO_SUBDOMAIN: Array<[string, string]> = [
  ["/leads",        "leads"],
  ["/quotations",   "leads"],
  ["/presales",     "leads"],
  ["/opportunities","leads"],
  ["/crm",          "crm"],
  ["/marketing",    "marketing"],
  ["/commerce",     "marketing"],
  ["/vendors",      "vendors"],
  ["/contracts",    "vendors"],
  ["/projects",     "projects"],
  ["/tickets",      "tickets"],
  ["/knowledge",    "tickets"],
  ["/service",      "service"],
  ["/finance",      "finance"],
  ["/hr",           "hr"],
  ["/procurement",  "hr"],
  ["/catalog",      "hr"],
  ["/mrp",          "hr"],
  ["/reports",      "reports"],
  ["/config",       "config"],
  ["/developer",    "config"],
  ["/compliance",   "config"],
  ["/approvals",    "config"],
];

function resolveSubdomainForPath(path: string): string | null {
  for (const [prefix, sub] of ROUTE_TO_SUBDOMAIN) {
    if (path === prefix || path.startsWith(prefix + "/")) return sub;
  }
  return null; // falls back to app / no subdomain
}

function detectCurrentSubdomain(): string | null {
  const parts = window.location.hostname.split(".");
  if (parts.length >= 2) {
    const sub = parts[0];
    if (sub && sub !== "localhost" && sub !== "www") return sub;
  }
  return null;
}

/* ─── Role → allowed section URLs ───────────────────────────────────────── */
const ROLE_SECTION_URLS: Record<string, string[]> = {
  admin:               [], // empty = all
  manager:             [], // all
  viewer:              ["/leads", "/quotations", "/presales", "/crm", "/marketing", "/commerce", "/vendors", "/projects", "/tickets", "/knowledge", "/service", "/finance", "/hr", "/procurement", "/catalog", "/mrp", "/reports"],
  read_only:           ["/leads", "/quotations", "/presales", "/crm", "/marketing", "/commerce", "/vendors", "/projects", "/tickets", "/knowledge", "/service", "/finance", "/hr", "/procurement", "/catalog", "/mrp", "/reports"],
  sales:               ["/leads", "/quotations", "/presales", "/crm"],
  presales_engineer:   ["/leads", "/presales", "/quotations"],
  project_manager:     ["/projects"],
  support_engineer:    ["/tickets", "/knowledge"],
  finance_manager:     ["/finance", "/commerce", "/reports"],
  hr_manager:          ["/hr"],
  procurement_manager: ["/procurement", "/catalog"],
  mrp_operator:        ["/mrp", "/catalog", "/procurement"],
  compliance_officer:  ["/compliance"],
  marketing_manager:   ["/marketing", "/crm"],
  developer:           ["/developer", "/config"],
  billing_admin:       [] };

function sectionAllowedForRole(sectionUrl: string, role: string | undefined): boolean {
  if (!role || role === "admin" || role === "manager") return true;
  const allowed = ROLE_SECTION_URLS[role];
  if (!allowed || allowed.length === 0) return true; // unknown role = show all
  return allowed.some(a => sectionUrl === a || sectionUrl.startsWith(a + "/"));
}

/* ─── Module-to-section URL mapping for filtering ────────────────────────── */
const SECTION_MODULE: Record<string, string> = {
  "/leads": "leads", "/quotations": "leads", "/presales": "leads",
  "/crm": "crm", "/marketing": "marketing", "/commerce": "marketing",
  "/vendors": "vendors", "/projects": "projects", "/tickets": "tickets",
  "/knowledge": "tickets", "/service": "service", "/finance": "finance",
  "/hr": "hr", "/procurement": "hr", "/catalog": "hr", "/mrp": "hr",
  "/reports": "reports", "/config": "config", "/developer": "config",
  "/compliance": "config", "/approvals": "config",
};

/* ─── Main AppLauncher modal ─────────────────────────────────────────────── */
export interface AppLauncherProps { open: boolean; onClose: () => void; allowedRoutes?: string[] | null; isAdmin?: boolean; userRole?: string; selectedModules?: string[] | null; }

export function AppLauncher({ open, onClose, allowedRoutes, isAdmin, userRole, selectedModules: propModules }: AppLauncherProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const { data: hookModules } = useSelectedModules();
  const selectedModules = propModules ?? hookModules ?? null;
  const [data, setData] = useState<LauncherData>({ quickLinks: [], recentItems: [], pinnedActions: [] });
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState("");
  const [addingLink, setAddingLink] = useState(false);
  const [editingLink, setEditingLink] = useState<QuickLink | null>(null);
  const [expandedSections, setExpandedSections] = useState<Set<string>>(new Set());
  const [itemsExpanded, setItemsExpanded] = useState(true);
  const searchRef = useRef<HTMLInputElement>(null);

  // Module allowed check: only show sections for selected modules
  function moduleAllowed(url: string): boolean {
    if (!selectedModules || selectedModules.length === 0) return true;
    for (const [prefix, mod] of Object.entries(SECTION_MODULE)) {
      if (url === prefix || url.startsWith(prefix + "/")) return selectedModules.includes(mod);
    }
    return true;
  }

  // Filter by subdomain allowedRoutes — admins always see everything
  function routeAllowed(url: string) {
    if (isAdmin) return true;
    if (!allowedRoutes) return true;
    if (url.startsWith("http") || url.includes(".")) return true;
    return allowedRoutes.some(ar => url === ar || url.startsWith(ar + "/"));
  }

  // Sections visible on this subdomain, for this role, AND for selected modules
  const VISIBLE_SECTIONS = NAV_SECTIONS.filter(s =>
    routeAllowed(s.url) && sectionAllowedForRole(s.url, userRole) && moduleAllowed(s.url)
  );

  const fetchData = useCallback(async () => {
    setLoading(true);
    try { const { data: d } = await api.get("/api/launcher"); setData(d); }
    catch { /* silent */ } finally { setLoading(false); }
  }, []);

  useEffect(() => {
    if (open) { fetchData(); setSearch(""); setAddingLink(false); setEditingLink(null); setTimeout(() => searchRef.current?.focus(), 80); }
  }, [open, fetchData]);

  const initialPath = useRef(location.pathname);
  useEffect(() => {
    if (location.pathname !== initialPath.current) {
      initialPath.current = location.pathname;
      onClose();
    }
  }, [location.pathname, onClose]);

  const go = (url: string) => {
    if (url.startsWith("http") || url.includes(".")) {
      window.open(url, "_blank");
      onClose();
      return;
    }
    // Resolve which subdomain owns this path
    const targetSubdomain = resolveSubdomainForPath(url);
    const currentSubdomain = detectCurrentSubdomain();
    if (targetSubdomain && targetSubdomain !== currentSubdomain) {
      // Cross-subdomain navigation — use runtime domain so it works on any TLD
      const { protocol } = window.location;
      window.location.href = `${protocol}//${targetSubdomain}.${getBaseDomain()}${url}`;
    } else {
      navigate(url);
    }
    onClose();
  };

  const handleAdd = async (d: { label: string; url: string; description?: string }) => {
    await api.post("/api/launcher/quick-links", d); setAddingLink(false); fetchData();
  };
  const handleEdit = async (d: { label: string; url: string; description?: string }) => {
    if (!editingLink) return;
    await api.patch(`/api/launcher/quick-links/${editingLink.id}`, d); setEditingLink(null); fetchData();
  };
  const handleRemove = async (id: string) => { await api.delete(`/api/launcher/quick-links/${id}`); fetchData(); };

  const toggleSection = (label: string) => {
    setExpandedSections(prev => {
      const next = new Set(prev);
      if (next.has(label)) next.delete(label); else next.add(label);
      return next;
    });
  };

  if (!open) return null;

  const q = search.toLowerCase();

  // When searching, flatten all visible items across all sections
  const searchResults = q
    ? VISIBLE_SECTIONS.flatMap(s =>
        s.items
          .filter(i => routeAllowed(i.url) && (i.label?.toLowerCase().includes(q) || i.description?.toLowerCase().includes(q)))
          .map(i => ({ ...i, sectionLabel: s.label, sectionColor: s.color }))
      )
    : [];

  const filteredCustom = data.quickLinks.filter(l => !q || l.label?.toLowerCase().includes(q) || (l.description ?? "").toLowerCase().includes(q));
  const filteredRecent = data.recentItems.filter(r => !q || r.title?.toLowerCase().includes(q) || (r.subtitle ?? "").toLowerCase().includes(q) || r.recordType?.toLowerCase().includes(q));

  const highlight = (text: string) => {
    if (!q) return text;
    const idx = text.toLowerCase().indexOf(q);
    if (idx < 0) return text;
    return <>{text.slice(0, idx)}<mark style={{ background: "var(--op-warning)", padding: 0 }}>{text.slice(idx, idx + q.length)}</mark>{text.slice(idx + q.length)}</>;
  };

  return (
    <div
      style={{ position: "fixed", inset: 0, zIndex: 9999, display: "flex", alignItems: "flex-start", justifyContent: "center", background: "rgba(3,45,96,0.5)", paddingTop: "3.5rem" }}
      onClick={onClose}
    >
      <div
        data-testid="app-launcher"
        style={{ background: C.bg, borderRadius: "4px", boxShadow: "0 2px 16px rgba(0,0,0,0.3)", width: "min(96vw, 900px)", maxHeight: "calc(100vh - 5rem)", display: "flex", flexDirection: "column", overflow: "hidden", animation: "fadeScaleIn 0.15s ease" }}
        onClick={e => e.stopPropagation()}
      >
        {/* ── Header ── */}
        <div style={{ padding: "1rem 1.5rem", borderBottom: `1px solid ${C.border}`, display: "flex", alignItems: "center", gap: "1rem", flexShrink: 0 }}>
          <div style={{ flex: 1, position: "relative" }}>
            <span style={{ position: "absolute", left: "0.75rem", top: "50%", transform: "translateY(-50%)", pointerEvents: "none" }}>
              <Icon name="search" size={16} color={C.muted} />
            </span>
            <input
              ref={searchRef}
              type="search" value={search} onChange={e => setSearch(e.target.value)}
              placeholder={t("appLauncher.searchPlaceholder", "Search apps and pages…")}
              style={{ width: "100%", height: "2.25rem", padding: "0 0.75rem 0 2.25rem", border: `1px solid ${C.border}`, borderRadius: "4px", fontSize: "0.875rem", outline: "none", boxSizing: "border-box", fontFamily: "inherit", background: "var(--op-surface, #fff)", color: "var(--op-text, var(--op-text))" }}
            />
          </div>
          <button type="button" onClick={onClose} aria-label={t("appLauncher.close", "Close")}
            style={{ background: "none", border: "none", cursor: "pointer", color: C.muted, display: "flex", padding: "0.25rem", borderRadius: "4px" }}
            onMouseEnter={e => (e.currentTarget.style.color = C.text)}
            onMouseLeave={e => (e.currentTarget.style.color = C.muted)}>
            <Icon name="close" size={20} color="currentColor" />
          </button>
        </div>

        {/* ── Body ── */}
        <div style={{ flex: 1, overflowY: "auto", padding: "0 1.5rem 1.5rem" }}>
          {loading && <div style={{ padding: "3rem", textAlign: "center", color: C.muted, fontSize: "0.875rem" }}>{t("appLauncher.loading", "Loading…")}</div>}

          {!loading && (
            <>
              {/* ── Search results (flat list) ── */}
              {q && (
                <div style={{ marginTop: "1rem" }}>
                  {searchResults.length === 0 && filteredCustom.length === 0 ? (
                    <div style={{ padding: "2rem 0", textAlign: "center", color: C.muted, fontSize: "0.875rem" }}>{t("appLauncher.noResults", { query: q })}</div>
                  ) : (
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))", gap: "0.5rem" }}>
                      {searchResults.map(item => (
                        <button key={item.url} type="button" onClick={() => go(item.url)}
                          style={{ display: "flex", alignItems: "center", gap: "0.75rem", padding: "0.625rem 0.75rem", background: "none", border: `1px solid ${C.border}`, borderRadius: "4px", cursor: "pointer", textAlign: "left", fontFamily: "inherit", transition: "border-color 0.1s" }}
                          onMouseEnter={e => (e.currentTarget.style.borderColor = C.brand)}
                          onMouseLeave={e => (e.currentTarget.style.borderColor = C.border)}>
                          <div style={{ width: 28, height: 28, borderRadius: 4, background: item.sectionColor, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                            <Icon name="link" size={14} color="#fff" />
                          </div>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ fontSize: "0.8125rem", fontWeight: 600, color: C.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{highlight(item.label)}</div>
                            <div style={{ fontSize: "0.6875rem", color: C.muted }}>{t("appLauncher.search.resultSection." + item.sectionLabel?.toLowerCase().replace(/\s+/g, "_"), item.sectionLabel)} · {t("appLauncher.search.resultDesc." + item.description?.toLowerCase().replace(/\s+/g, "_"), item.description)}</div>
                          </div>
                        </button>
                      ))}
                      {filteredCustom.map(link => (
                        <AppTile key={link.id} label={link.label} description={link.description} url={link.url} color={link.color ?? undefined} isCustom
                          onNavigate={() => go(link.url)}
                          onEdit={() => setEditingLink(link)}
                          onRemove={() => handleRemove(link.id)}
                        />
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* ── Nav sections (expandable) ── */}
              {!q && (
                <div style={{ marginTop: "1rem" }}>
                  {VISIBLE_SECTIONS.map(section => {
                    const isExpanded = expandedSections.has(section.label);
                    const visibleItems = section.items.filter(i => routeAllowed(i.url));
                    return (
                      <div key={section.label} style={{ marginBottom: "0.25rem", border: `1px solid ${C.border}`, borderRadius: "6px", overflow: "hidden" }}>
                        {/* Section header — click to expand */}
                        <button
                          type="button"
                          onClick={() => toggleSection(section.label)}
                          style={{ display: "flex", alignItems: "center", gap: "0.75rem", width: "100%", padding: "0.75rem 1rem", background: isExpanded ? "var(--op-badge-blue-bg)" : C.white, border: "none", cursor: "pointer", textAlign: "left", fontFamily: "inherit", transition: "background 0.1s" }}
                          onMouseEnter={e => { if (!isExpanded) e.currentTarget.style.background = C.bg; }}
                          onMouseLeave={e => { if (!isExpanded) e.currentTarget.style.background = C.white; }}
                        >
                          {/* Color dot + icon */}
                          <div style={{ width: 36, height: 36, borderRadius: 6, background: section.color, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                            <Icon name={section.iconName} size={18} color="#fff" />
                          </div>
                          <div style={{ flex: 1 }}>
                            <div style={{ fontSize: "0.875rem", fontWeight: 700, color: C.navy }}>{t("appLauncher.section." + section.label?.toLowerCase().replace(/\s+/g, "_"), section.label)}</div>
                            <div style={{ fontSize: "0.6875rem", color: C.muted }}>{t("appLauncher.pagesCount", "{{count}} pages", { count: visibleItems.length })}</div>
                          </div>
                          {/* Go to main page */}
                          <button
                            type="button"
                            onClick={e => { e.stopPropagation(); go(section.url); }}
                            style={{ fontSize: "0.75rem", color: C.brand, background: "none", border: `1px solid ${C.brand}`, borderRadius: 4, padding: "0.25rem 0.625rem", cursor: "pointer", fontFamily: "inherit", fontWeight: 600, flexShrink: 0 }}
                            onMouseEnter={e => { e.currentTarget.style.background = C.brandLt; }}
                            onMouseLeave={e => { e.currentTarget.style.background = "none"; }}
                          >
                            {t("appLauncher.open", "Open")}
                          </button>
                          <span style={{ transform: isExpanded ? "rotate(90deg)" : "rotate(0deg)", transition: "transform 0.15s", display: "flex", marginLeft: "0.25rem" }}>
                            <Icon name="chevron" size={16} color={C.muted} />
                          </span>
                        </button>

                        {/* Sub-items grid */}
                        {isExpanded && (
                          <div style={{ borderTop: `1px solid ${C.border}`, padding: "0.75rem 1rem", background: "var(--op-badge-blue-bg)" }}>
                            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))", gap: "0.375rem" }}>
                              {visibleItems.map(item => (
                                <button
                                  key={item.url}
                                  type="button"
                                  onClick={() => go(item.url)}
                                  style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", padding: "0.5rem 0.75rem", background: C.white, border: `1px solid ${C.border}`, borderRadius: 4, cursor: "pointer", textAlign: "left", fontFamily: "inherit", transition: "border-color 0.1s, background 0.1s" }}
                                  onMouseEnter={e => { e.currentTarget.style.borderColor = C.brand; e.currentTarget.style.background = C.brandLt; }}
                                  onMouseLeave={e => { e.currentTarget.style.borderColor = C.border; e.currentTarget.style.background = C.white; }}
                                >
                                  <span style={{ fontSize: "0.8125rem", fontWeight: 600, color: C.navy }}>{t("appLauncher.item." + section.label.toLowerCase().replace(/\s+/g, "_") + "." + item.label.toLowerCase().replace(/\s+/g, "_"), item.label)}</span>
                                  <span style={{ fontSize: "0.6875rem", color: C.muted, marginTop: 2 }}>{t("appLauncher.item." + section.label.toLowerCase().replace(/\s+/g, "_") + "." + item.label.toLowerCase().replace(/\s+/g, "_") + ".desc", item.description)}</span>
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}

                  {/* Custom quick links */}
                  {data.quickLinks.length > 0 && (
                    <div style={{ marginTop: "0.75rem", border: `1px solid ${C.border}`, borderRadius: "6px", overflow: "hidden" }}>
                      <div style={{ padding: "0.75rem 1rem", background: C.bg, borderBottom: `1px solid ${C.border}` }}>
                        <span style={{ fontSize: "0.75rem", fontWeight: 700, color: C.muted, textTransform: "uppercase", letterSpacing: "0.06em" }}>{t("appLauncher.quickLinks", "Quick Links")}</span>
                      </div>
                      <div style={{ padding: "0.75rem 1rem", display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))", gap: "0.5rem" }}>
                        {data.quickLinks.map(link => (
                          <AppTile key={link.id} label={link.label} description={link.description} url={link.url} color={link.color ?? undefined} isCustom
                            onNavigate={() => go(link.url)}
                            onEdit={() => setEditingLink(link)}
                            onRemove={() => handleRemove(link.id)}
                          />
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Add quick link */}
                  {!addingLink && !editingLink && (
                    <button type="button" onClick={() => setAddingLink(true)}
                      style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: "0.5rem", width: "100%", marginTop: "0.5rem", padding: "0.625rem", borderRadius: "6px", border: `2px dashed ${C.border}`, background: "none", cursor: "pointer", color: C.muted, fontSize: "0.8125rem", fontFamily: "inherit", transition: "border-color 0.1s, color 0.1s" }}
                      onMouseEnter={e => { e.currentTarget.style.borderColor = C.brand; e.currentTarget.style.color = C.brand; }}
                      onMouseLeave={e => { e.currentTarget.style.borderColor = C.border; e.currentTarget.style.color = C.muted; }}>
                      <Icon name="add" size={16} color="currentColor" />
                      {t("appLauncher.addQuickLink", "Add Quick Link")}
                    </button>
                  )}
                  {(addingLink || editingLink) && (
                    <div style={{ marginTop: "0.5rem", border: `1px solid ${C.border}`, borderRadius: "6px", overflow: "hidden" }}>
                      <AddLinkForm
                        initial={editingLink ?? undefined}
                        onSave={editingLink ? handleEdit : handleAdd}
                        onCancel={() => { setAddingLink(false); setEditingLink(null); }}
                      />
                    </div>
                  )}
                </div>
              )}

              {/* ── Recently Visited ── */}
              <div style={{ marginTop: "1.25rem" }}>
                <button type="button" onClick={() => setItemsExpanded(v => !v)}
                  style={{ display: "flex", alignItems: "center", gap: "0.5rem", background: "none", border: "none", cursor: "pointer", padding: "0 0 0.625rem", width: "100%", borderBottom: `1px solid ${C.border}`, marginBottom: "0.75rem" }}>
                  <span style={{ transform: itemsExpanded ? "rotate(90deg)" : "rotate(0deg)", transition: "transform 0.15s", display: "flex" }}>
                    <Icon name="chevron" size={16} color={C.muted} />
                  </span>
                   <span style={{ fontWeight: 700, fontSize: "0.8125rem", color: C.text, textTransform: "uppercase", letterSpacing: "0.06em" }}>{t("appLauncher.recentlyVisited", "Recently Visited")}</span>
                  <span style={{ marginLeft: "auto", fontSize: "0.75rem", color: C.muted }}>{filteredRecent.length}</span>
                </button>
                {itemsExpanded && (
                  filteredRecent.length === 0
                    ? <div style={{ padding: "0.5rem 0", fontSize: "0.8125rem", color: C.muted }}>{t("appLauncher.recentlyVisitedEmpty", "Items you visit will appear here automatically.")}</div>
                    : <ul style={{ listStyle: "none", margin: 0, padding: 0, columns: 2, columnGap: "1.5rem" }}>
                        {filteredRecent.map(item => (
                          <li key={item.id}>
                            <button type="button" onClick={() => go(item.url)}
                              style={{ display: "flex", alignItems: "center", gap: "0.5rem", width: "100%", padding: "0.375rem 0.5rem", background: "none", border: "none", borderRadius: "4px", cursor: "pointer", textAlign: "left", fontFamily: "inherit" }}
                              onMouseEnter={e => (e.currentTarget.style.background = C.bg)}
                              onMouseLeave={e => (e.currentTarget.style.background = "none")}>
                              <div style={{ width: "1.75rem", height: "1.75rem", borderRadius: "4px", background: tileColor(item.recordType), display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                                <Icon name={RECORD_TYPE_ICON[item.recordType] ?? "link"} size={12} color={C.white} />
                              </div>
                              <div style={{ flex: 1, minWidth: 0 }}>
                                <div style={{ fontSize: "0.8125rem", color: C.brand, fontWeight: 500, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{highlight(item.title)}</div>
                                <div style={{ fontSize: "0.6875rem", color: C.muted, textTransform: "capitalize" }}>{item.recordType}</div>
                              </div>
                            </button>
                          </li>
                        ))}
                      </ul>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
/* ─── Hook: auto-track page visits as recent items ───────────────────────── */
export function useTrackRecent() {
  const location = useLocation();
  const tracked = useRef(new Set<string>());
  useEffect(() => {
    const path = location.pathname;
    const match = path.match(/^\/(leads|opportunities|vendors|presales|quotations|projects|tickets|knowledge)\/([^/]+)$/);
    if (!match) return;
    const [, recordType, recordId] = match;
    const key = `${recordType}:${recordId}`;
    if (tracked.current.has(key)) return;
    tracked.current.add(key);
    api.post("/api/launcher/recent", {
      recordType, recordId,
      title: document.title || `${recordType} ${recordId}`,
      url: path }).catch(() => {});
  }, [location.pathname]);
}

export default AppLauncher;