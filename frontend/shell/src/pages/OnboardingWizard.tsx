import React, { useState, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import api from "@shared/lib/apiClient";
import { downloadCsvTemplate, type CsvTemplateKey } from "../lib/csvTemplates";
import { PlanBillingStep } from "./onboarding/PlanBillingStep";

// ── Types ─────────────────────────────────────────────────────────────────────

interface OnboardingData {
  completedSteps: string[];
  selectedModules: string[];
  selectedTier?: "free" | "paid";
  domainMode?: "custom" | "subdomain";
  customDomain?: string;
  questionnaire: QuestionnaireData;
  selectedIndustry?: string;
}

interface QuestionnaireData {
  companySize?: string;
  locations?: string[];
  departments?: string[];
  primaryIndustry?: string;
  annualRevenue?: string;
  currentSystems?: string[];
  goLiveTimeline?: string;
  primaryGoals?: string[];
  skipped?: boolean;
}

type WizardStep = { id: string; title: string; subtitle: string; estimatedMinutes?: number };

// ── Design tokens (matches shared/styles/global.css) ─────────────────────────
const T = {
  brand:    "var(--op-accent)",
  brandDk:  "var(--op-info)",
  brandLt:  "var(--op-accent-lt)",
  navy:     "var(--op-text)",
  success:  "var(--op-success)",
  successBg:"var(--op-success-bg)",
  danger:   "var(--op-danger)",
  bg:       "var(--op-bg)",
  surface:  "var(--op-white)",
  border:   "var(--op-border-light)",
  borderMd: "var(--op-border)",
  text:     "var(--op-brand-dk)",
  textSub:  "var(--op-gray-700)",
  muted:    "var(--op-muted)" };

// ── Constants ─────────────────────────────────────────────────────────────────

const STEPS: WizardStep[] = [
  { id: "industry",       title: "Industry",          subtitle: "Select your industry vertical",          estimatedMinutes: 1 },
  { id: "plan",           title: "Plan & Billing",    subtitle: "Choose your subscription plan",          estimatedMinutes: 3 },
  { id: "profile",        title: "Company Profile",   subtitle: "Tell us about your company",             estimatedMinutes: 2 },
  { id: "team",           title: "Team Invites",      subtitle: "Invite your team members",               estimatedMinutes: 2 },
  { id: "modules",        title: "Select Modules",    subtitle: "Choose the services you need",           estimatedMinutes: 2 },
  { id: "workspace-mode", title: "Workspace Mode",    subtitle: "Production or demo environment",         estimatedMinutes: 1 },
  { id: "pack-apply",     title: "Business Pack",     subtitle: "Apply your industry starter pack",       estimatedMinutes: 1 },
  { id: "ready",          title: "All Set",           subtitle: "Your workspace is ready",                estimatedMinutes: 1 },
];

const AVAILABLE_MODULES = [
  { id: "crm",         label: "CRM",                  description: "Contacts, accounts, and sales pipeline",        group: "Sales",      icon: "crm" },
  { id: "leads",       label: "Leads & Opportunities", description: "Lead management and opportunity tracking",       group: "Sales",      icon: "leads" },
  { id: "quotations",  label: "Quotations & CPQ",      description: "Configure, price, and quote products",           group: "Sales",      icon: "quotations" },
  { id: "marketing",   label: "Marketing",             description: "Campaigns, lead scoring, and NPS surveys",       group: "Sales",      icon: "marketing" },
  { id: "finance",     label: "Finance & Accounting",  description: "GL, invoicing, bank reconciliation",             group: "Finance",    icon: "finance" },
  { id: "commerce",    label: "Commerce",              description: "Orders, contracts, and subscriptions",           group: "Finance",    icon: "commerce" },
  { id: "procurement", label: "Procurement",           description: "Purchase orders and inventory management",       group: "Operations", icon: "procurement" },
  { id: "catalog",     label: "Product Catalog",       description: "Products, SKUs, and pricing",                   group: "Operations", icon: "catalog" },
  { id: "mrp",         label: "Manufacturing (MRP)",   description: "BOMs, work orders, and production planning",    group: "Operations", icon: "mrp" },
  { id: "hr",          label: "Human Resources",       description: "Employees, payroll, and leave management",      group: "People",     icon: "hr" },
  { id: "projects",    label: "Projects",              description: "Project management and time tracking",           group: "People",     icon: "projects" },
  { id: "tickets",     label: "Support Tickets",       description: "Customer support and SLA management",           group: "Support",    icon: "tickets" },
  { id: "knowledge",   label: "Knowledge Base",        description: "Internal documentation and FAQs",               group: "Support",    icon: "knowledge" },
  { id: "service",     label: "Field Service",         description: "Service orders and equipment maintenance",       group: "Support",    icon: "service" },
  { id: "compliance",  label: "Compliance",            description: "GDPR/CCPA tools and risk assessments",          group: "System",     icon: "compliance" },
  { id: "developer",   label: "Developer Tools",       description: "API keys, webhooks, and integrations",          group: "System",     icon: "developer" },
  { id: "presales",    label: "Pre-sales",             description: "Engagements, demos, and technical assessments",  group: "Sales",      icon: "presales" },
  { id: "vendors",     label: "Vendors",               description: "Vendor management, RFQ, and contracts",          group: "Operations", icon: "vendors" },
  { id: "reports",     label: "Reports & Analytics",   description: "Dashboards, custom reports, and data export",    group: "System",     icon: "reports" },
  { id: "config",      label: "Configuration",         description: "Custom fields, workflows, and system settings",  group: "System",     icon: "config" },
];

const MODULE_GROUPS = ["Sales", "Finance", "Operations", "People", "Support", "System"];

const IMPORT_TYPES: { key: CsvTemplateKey; label: string; description: string; endpoint: string; icon: string }[] = [
  { key: "customers",       label: "Customers",          description: "Import your customer accounts",  endpoint: "/api/crm/csv-import/customers",              icon: "customers" },
  { key: "contacts",        label: "Contacts",           description: "Import contact persons",          endpoint: "/api/crm/csv-import/contacts",               icon: "contacts" },
  { key: "products",        label: "Products",           description: "Import your product catalog",     endpoint: "/api/catalog/bulk-import",                   icon: "products" },
  { key: "employees",       label: "Employees",          description: "Import employee records",         endpoint: "/api/hr/csv-import/employees",               icon: "employees" },
  { key: "chartOfAccounts", label: "Chart of Accounts",  description: "Import GL accounts",              endpoint: "/api/finance/csv-import/chart-of-accounts",  icon: "accounts" },
];

// ── Module icon helper ────────────────────────────────────────────────────────
function ModuleIcon({ id, size = 18 }: { id: string; size?: number }) {
  const paths: Record<string, React.ReactNode> = {
    crm:         <path d="M16 11c1.66 0 2.99-1.34 2.99-3S17.66 5 16 5c-1.66 0-3 1.34-3 3s1.34 3 3 3zm-8 0c1.66 0 2.99-1.34 2.99-3S9.66 5 8 5C6.34 5 5 6.34 5 8s1.34 3 3 3zm0 2c-2.33 0-7 1.17-7 3.5V19h14v-2.5c0-2.33-4.67-3.5-7-3.5zm8 0c-.29 0-.62.02-.97.05 1.16.84 1.97 1.97 1.97 3.45V19h6v-2.5c0-2.33-4.67-3.5-7-3.5z" fill="currentColor"/>,
    leads:       <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" fill="currentColor"/>,
    quotations:  <><path d="M14 2H6c-1.1 0-2 .9-2 2v16c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V8l-6-6z" fill="currentColor" opacity=".3"/><path d="M14 2v6h6M16 13H8M16 17H8M10 9H8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" fill="none"/></>,
    marketing:   <path d="M18 11v2h4v-2h-4zm-2 6.61c.96.71 2.21 1.65 3.2 2.39.4-.53.8-1.07 1.2-1.6-.99-.74-2.24-1.68-3.2-2.4-.4.54-.8 1.08-1.2 1.61zM20.4 5.6c-.4-.53-.8-1.07-1.2-1.6-.99.74-2.24 1.68-3.2 2.4.4.53.8 1.07 1.2 1.6.96-.72 2.21-1.65 3.2-2.4zM4 9c-1.1 0-2 .9-2 2v2c0 1.1.9 2 2 2h1v4h2v-4h1l5 3V6L8 9H4zm11.5 3c0-1.33-.58-2.53-1.5-3.35v6.69c.92-.81 1.5-2.01 1.5-3.34z" fill="currentColor"/>,
    finance:     <path d="M11.8 10.9c-2.27-.59-3-1.2-3-2.15 0-1.09 1.01-1.85 2.7-1.85 1.78 0 2.44.85 2.5 2.1h2.21c-.07-1.72-1.12-3.3-3.21-3.81V3h-3v2.16c-1.94.42-3.5 1.68-3.5 3.61 0 2.31 1.91 3.46 4.7 4.13 2.5.6 3 1.48 3 2.41 0 .69-.49 1.79-2.7 1.79-2.06 0-2.87-.92-2.98-2.1h-2.2c.12 2.19 1.76 3.42 3.68 3.83V21h3v-2.15c1.95-.37 3.5-1.5 3.5-3.55 0-2.84-2.43-3.81-4.7-4.4z" fill="currentColor"/>,
    commerce:    <path d="M7 18c-1.1 0-1.99.9-1.99 2S5.9 22 7 22s2-.9 2-2-.9-2-2-2zM1 2v2h2l3.6 7.59-1.35 2.45c-.16.28-.25.61-.25.96C5 16.1 6.1 17 7 17h12v-2H7.42c-.14 0-.25-.11-.25-.25l.03-.12.9-1.63H19c.75 0 1.41-.41 1.75-1.03l3.58-6.49A1 1 0 0 0 23.45 4H5.21l-.94-2H1zm16 16c-1.1 0-1.99.9-1.99 2s.89 2 1.99 2 2-.9 2-2-.9-2-2-2z" fill="currentColor"/>,
    procurement: <path d="M20 6h-2.18c.07-.44.18-.88.18-1.35C18 2.53 15.47 0 12.35 0c-1.7 0-3.21.78-4.22 2l-1.13 1.35L5.87 2C4.86.78 3.35 0 1.65 0H0v2h1.65c1.07 0 2.04.5 2.68 1.35L6.5 5.5 4.33 8.15C3.69 8.99 2.72 9.5 1.65 9.5H0v2h1.65c1.7 0 3.21-.78 4.22-2l1.13-1.35 1.13 1.35c1.01 1.22 2.52 2 4.22 2 3.12 0 5.65-2.53 5.65-5.65 0-.47-.11-.91-.18-1.35H20V6zm-7.65 5.5c-1.96 0-3.5-1.54-3.5-3.5S10.39 4.5 12.35 4.5s3.5 1.54 3.5 3.5-1.54 3.5-3.5 3.5z" fill="currentColor"/>,
    catalog:     <path d="M19 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm-7 3c1.93 0 3.5 1.57 3.5 3.5S13.93 13 12 13s-3.5-1.57-3.5-3.5S10.07 6 12 6zm7 13H5v-.23c0-.62.28-1.2.76-1.58C7.47 15.82 9.64 15 12 15s4.53.82 6.24 2.19c.48.38.76.97.76 1.58V19z" fill="currentColor"/>,
    mrp:         <path d="M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58c.18-.14.23-.41.12-.61l-1.92-3.32c-.12-.22-.37-.29-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54c-.04-.24-.24-.41-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96c-.22-.08-.47 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58c-.18.14-.23.41-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58zM12 15.6c-1.98 0-3.6-1.62-3.6-3.6s1.62-3.6 3.6-3.6 3.6 1.62 3.6 3.6-1.62 3.6-3.6 3.6z" fill="currentColor"/>,
    hr:          <path d="M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z" fill="currentColor"/>,
    projects:    <path d="M19 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zM9 17H7v-7h2v7zm4 0h-2V7h2v10zm4 0h-2v-4h2v4z" fill="currentColor"/>,
    tickets:     <path d="M20 12c0-1.1.9-2 2-2V6c0-1.1-.9-2-2-2H4c-1.1 0-1.99.9-1.99 2v4c1.1 0 1.99.9 1.99 2s-.89 2-2 2v4c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2v-4c-1.1 0-2-.9-2-2zm-4.42 4.8L12 14.5l-3.58 2.3 1.08-4.12-3.29-2.69 4.24-.25L12 5.8l1.54 3.95 4.24.25-3.29 2.69 1.09 4.11z" fill="currentColor"/>,
    knowledge:   <path d="M21 5c-1.11-.35-2.33-.5-3.5-.5-1.95 0-4.05.4-5.5 1.5-1.45-1.1-3.55-1.5-5.5-1.5S2.45 4.9 1 6v14.65c0 .25.25.5.5.5.1 0 .15-.05.25-.05C3.1 20.45 5.05 20 6.5 20c1.95 0 4.05.4 5.5 1.5 1.35-.85 3.8-1.5 5.5-1.5 1.65 0 3.35.3 4.75 1.05.1.05.15.05.25.05.25 0 .5-.25.5-.5V6c-.6-.45-1.25-.75-2-1zm0 13.5c-1.1-.35-2.3-.5-3.5-.5-1.7 0-4.15.65-5.5 1.5V8c1.35-.85 3.8-1.5 5.5-1.5 1.2 0 2.4.15 3.5.5v11.5z" fill="currentColor"/>,
    service:     <path d="M22.7 19l-9.1-9.1c.9-2.3.4-5-1.5-6.9-2-2-5-2.4-7.4-1.3L9 6 6 9 1.6 4.7C.4 7.1.9 10.1 2.9 12.1c1.9 1.9 4.6 2.4 6.9 1.5l9.1 9.1c.4.4 1 .4 1.4 0l2.3-2.3c.5-.4.5-1.1.1-1.4z" fill="currentColor"/>,
    compliance:  <path d="M12 1L3 5v6c0 5.55 3.84 10.74 9 12 5.16-1.26 9-6.45 9-12V5l-9-4zm0 10.99h7c-.53 4.12-3.28 7.79-7 8.94V12H5V6.3l7-3.11v8.8z" fill="currentColor"/>,
    developer:   <path d="M9.4 16.6L4.8 12l4.6-4.6L8 6l-6 6 6 6 1.4-1.4zm5.2 0l4.6-4.6-4.6-4.6L16 6l6 6-6 6-1.4-1.4z" fill="currentColor"/>,
    presales:    <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" fill="currentColor"/>,
    vendors:     <path d="M20 6h-2.18c.07-.44.18-.88.18-1.35C18 2.53 15.47 0 12.35 0c-1.7 0-3.21.78-4.22 2l-1.13 1.35L5.87 2C4.86.78 3.35 0 1.65 0H0v2h1.65c1.07 0 2.04.5 2.68 1.35L6.5 5.5 4.33 8.15C3.69 8.99 2.72 9.5 1.65 9.5H0v2h1.65c1.07 0 2.04.5 2.68 1.35L9.5 17.5 7.33 20.15C8.69 21.15 10.31 21.5 12.35 21.5h14.65c1.07 0 2.04-.5 2.68-1.35l3-3.5L19 12.5c1.07-.85 1.5-2.04 1.5-3.35V6h2v2z" fill="currentColor"/>,
    reports:     <path d="M19 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zM9 17H7v-7h2v7zm4 0h-2V7h2v10zm4 0h-2v-4h2v4z" fill="currentColor"/>,
    config:      <path d="M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58c.18-.14.23-.41.12-.61l-1.92-3.32c-.12-.22-.37-.29-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54c-.04-.24-.24-.41-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96c-.22-.08-.47 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58c-.18.14-.23.41-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58zM12 15.6c-1.98 0-3.6-1.62-3.6-3.6s1.62-3.6 3.6-3.6 3.6 1.62 3.6 3.6-1.62 3.6-3.6 3.6z" fill="currentColor"/>,
    customers:   <path d="M12 7V3H2v18h20V7H12zM6 19H4v-2h2v2zm0-4H4v-2h2v2zm0-4H4V9h2v2zm0-4H4V5h2v2zm4 12H8v-2h2v2zm0-4H8v-2h2v2zm0-4H8V9h2v2zm0-4H8V5h2v2zm10 12h-8v-2h2v-2h-2v-2h2v-2h-2V9h8v10zm-2-8h-2v2h2v-2zm0 4h-2v2h2v-2z" fill="currentColor"/>,
    contacts:    <path d="M20 0H4v2h16V0zM4 24h16v-2H4v2zM20 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm-8 2.75c1.24 0 2.25 1.01 2.25 2.25s-1.01 2.25-2.25 2.25S9.75 11.24 9.75 10 10.76 7.75 12 7.75zM17 17H7v-1.5c0-1.67 3.33-2.5 5-2.5s5 .83 5 2.5V17z" fill="currentColor"/>,
    products:    <path d="M20 6h-2.18c.07-.44.18-.88.18-1.35C18 2.53 15.47 0 12.35 0c-1.7 0-3.21.78-4.22 2l-1.13 1.35L5.87 2C4.86.78 3.35 0 1.65 0H0v2h1.65c1.07 0 2.04.5 2.68 1.35L6.5 5.5 4.33 8.15C3.69 8.99 2.72 9.5 1.65 9.5H0v2h1.65c1.7 0 3.21-.78 4.22-2l1.13-1.35 1.13 1.35c1.01 1.22 2.52 2 4.22 2 3.12 0 5.65-2.53 5.65-5.65 0-.47-.11-.91-.18-1.35H20V6z" fill="currentColor"/>,
    employees:   <path d="M16 11c1.66 0 2.99-1.34 2.99-3S17.66 5 16 5c-1.66 0-3 1.34-3 3s1.34 3 3 3zm-8 0c1.66 0 2.99-1.34 2.99-3S9.66 5 8 5C6.34 5 5 6.34 5 8s1.34 3 3 3zm0 2c-2.33 0-7 1.17-7 3.5V19h14v-2.5c0-2.33-4.67-3.5-7-3.5zm8 0c-.29 0-.62.02-.97.05 1.16.84 1.97 1.97 1.97 3.45V19h6v-2.5c0-2.33-4.67-3.5-7-3.5z" fill="currentColor"/>,
    accounts:    <path d="M19 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm-7 3c1.93 0 3.5 1.57 3.5 3.5S13.93 13 12 13s-3.5-1.57-3.5-3.5S10.07 6 12 6zm7 13H5v-.23c0-.62.28-1.2.76-1.58C7.47 15.82 9.64 15 12 15s4.53.82 6.24 2.19c.48.38.76.97.76 1.58V19z" fill="currentColor"/> };
  const d = paths[id] ?? <circle cx="12" cy="12" r="10" fill="currentColor" opacity=".5"/>;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" style={{ flexShrink: 0 }}>
      {d}
    </svg>
  );
}



const Btn = ({
  children, onClick, variant = "primary", size = "md", disabled, type = "button", style: sx }: {
  children: React.ReactNode;
  onClick?: () => void;
  variant?: "primary" | "neutral" | "ghost";
  size?: "sm" | "md";
  disabled?: boolean;
  type?: "button" | "submit";
  style?: React.CSSProperties;
}) => {
  const base: React.CSSProperties = {
    display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6,
    border: "1px solid transparent", borderRadius: 6, fontFamily: "inherit",
    fontWeight: 600, cursor: disabled ? "not-allowed" : "pointer",
    opacity: disabled ? 0.45 : 1, transition: "background 140ms, border-color 140ms",
    whiteSpace: "nowrap", letterSpacing: "0.01em",
    ...(size === "sm" ? { height: 30, padding: "0 12px", fontSize: 12 } : { height: 34, padding: "0 16px", fontSize: 13 }),
    ...(variant === "primary" ? { background: T.brand, color: "#fff", borderColor: T.brand } :
        variant === "neutral" ? { background: "#fff", color: T.textSub, borderColor: T.borderMd } :
        { background: "transparent", color: T.muted, borderColor: "transparent" }),
    ...sx };
  return <button type={type} onClick={onClick} disabled={disabled} style={base}>{children}</button>;
};

const Chip = ({ label, icon, onRemove }: { label: string; icon?: string; onRemove?: () => void }) => (
  <span style={{
    display: "inline-flex", alignItems: "center", gap: 5,
    padding: "3px 10px", borderRadius: 20,
    background: T.brandLt, color: T.brandDk,
    fontSize: 12, fontWeight: 600 }}>
    {icon && <span style={{ fontSize: 13 }}>{icon}</span>}
    {label}
    {onRemove && (
      <button onClick={onRemove} style={{ background: "none", border: "none", cursor: "pointer", color: T.muted, padding: 0, lineHeight: 1, fontSize: 15, marginLeft: 2 }}>×</button>
    )}
  </span>
);

const PillToggle = ({ label, selected, onClick }: { label: string; selected: boolean; onClick: () => void }) => (
  <button type="button" onClick={onClick} style={{
    padding: "5px 14px", borderRadius: 20, fontSize: 13, cursor: "pointer", fontWeight: 500,
    border: `2px solid ${selected ? T.brand : T.border}`,
    background: selected ? T.brandLt : "#fff",
    color: selected ? T.brandDk : T.textSub,
    transition: "all 140ms" }}>{label}</button>
);

const Divider = () => <div style={{ borderTop: `1px solid ${T.border}`, margin: "1.25rem 0" }} />;

const StepFooter = ({ onBack, onNext, nextLabel = "Continue", nextDisabled, nextType = "button" }: {
  onBack?: () => void;
  onNext?: () => void;
  nextLabel?: string;
  nextDisabled?: boolean;
  nextType?: "button" | "submit";
}) => (
  <>
    <Divider />
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
      {onBack
        ? <Btn variant="neutral" onClick={onBack}>← Back</Btn>
        : <span />}
      <Btn variant="primary" onClick={nextType === "button" ? onNext : undefined} type={nextType} disabled={nextDisabled}>
        {nextLabel} →
      </Btn>
    </div>
  </>
);

// ── Step indicator (left sidebar) ─────────────────────────────────────────────

function StepIndicator({ steps, currentStep, completedSteps }: {
  steps: WizardStep[];
  currentStep: number;
  completedSteps: string[];
}) {
  const minsRemaining = steps
    .slice(currentStep)
    .reduce((sum, s) => sum + (s.estimatedMinutes ?? 1), 0);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 0 }}>
      {steps.map((step, i) => {
        const isActive = i === currentStep;
        const isDone   = completedSteps.includes(step.id);
        const isLast   = i === steps.length - 1;
        return (
          <div key={step.id} style={{ display: "flex", alignItems: "flex-start", gap: 12 }}>
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
              <div style={{
                width: 32, height: 32, borderRadius: "50%", flexShrink: 0,
                display: "flex", alignItems: "center", justifyContent: "center",
                background: isDone ? T.brand : isActive ? "rgba(255,255,255,0.18)" : "rgba(255,255,255,0.07)",
                border: `2px solid ${isDone ? T.brand : isActive ? "rgba(255,255,255,0.6)" : "rgba(255,255,255,0.15)"}`,
                color: isDone || isActive ? "#fff" : "rgba(255,255,255,0.4)",
                fontSize: 12, fontWeight: 700, transition: "all 0.2s" }}>
                {isDone
                  ? <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3"><polyline points="20 6 9 17 4 12"/></svg>
                  : <span>{i + 1}</span>}
              </div>
              {!isLast && (
                <div style={{
                  width: 2, height: 28, marginTop: 2,
                  background: isDone ? T.brand : "rgba(255,255,255,0.1)",
                  transition: "background 0.2s" }} />
              )}
            </div>
            <div style={{ paddingTop: 5, paddingBottom: isLast ? 0 : 20 }}>
              <div style={{
                fontSize: 12, fontWeight: isActive ? 700 : 500,
                color: isActive ? "#fff" : isDone ? "rgba(255,255,255,0.75)" : "rgba(255,255,255,0.4)" }}>
                {step.title}
              </div>
              {isActive && (
                <div style={{ fontSize: 10, color: "rgba(255,255,255,0.45)", marginTop: 2 }}>{step.subtitle}</div>
              )}
            </div>
          </div>
        );
      })}
      {minsRemaining > 0 && (
        <div style={{ marginTop: 16, fontSize: 10, color: "rgba(255,255,255,0.4)", display: "flex", alignItems: "center", gap: 4 }}>
          <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>
          </svg>
          ~{minsRemaining} min remaining
        </div>
      )}
    </div>
  );
}

// ── Industry vertical → pack mapping ─────────────────────────────────────────
// packId must match the fixture packId in launcher-service/src/fixtures/

const INDUSTRY_PACK_MAP: Record<string, string> = {
  "morocco-sme":           "morocco-sme",
  "saas":                  "saas-company",      // fixture packId is "saas-company"
  "manufacturing":         "manufacturing",
  "retail":                "retail",
  "professional-services": "professional-services" };

// topModulesForIndustry — sourced directly from each fixture's definition.topModulesForIndustry
// and the route shortcut URLs they map to.
const INDUSTRY_MODULES: Record<string, { label: string; url: string; icon: string }[]> = {
  "morocco-sme":           [
    { label: "Finance",         url: "/finance",      icon: "finance" },
    { label: "CRM",             url: "/crm",          icon: "crm" },
    { label: "Support Tickets", url: "/tickets",      icon: "tickets" },
  ],
  "saas":                  [
    { label: "CRM",             url: "/crm",          icon: "crm" },
    { label: "Finance",         url: "/finance",      icon: "finance" },
    { label: "Support Tickets", url: "/tickets",      icon: "tickets" },
  ],
  "manufacturing":         [
    { label: "Manufacturing",   url: "/mrp",          icon: "mrp" },
    { label: "Procurement",     url: "/procurement",  icon: "procurement" },
    { label: "Finance",         url: "/finance",      icon: "finance" },
  ],
  "retail":                [
    { label: "Commerce",        url: "/commerce",     icon: "commerce" },
    { label: "Procurement",     url: "/procurement",  icon: "procurement" },
    { label: "Finance",         url: "/finance",      icon: "finance" },
  ],
  "professional-services": [
    { label: "Projects",        url: "/projects",     icon: "projects" },
    { label: "Finance",         url: "/finance",      icon: "finance" },
    { label: "CRM",             url: "/crm",          icon: "crm" },
  ] };

// Pre-selected modules per industry — sourced from fixture definition.modules
const INDUSTRY_DEFAULT_MODULES: Record<string, string[]> = {
  "morocco-sme":           ["finance", "crm", "tickets", "procurement"],
  "saas":                  ["crm", "finance", "tickets", "marketing", "projects"],
  "manufacturing":         ["mrp", "procurement", "finance", "hr", "projects"],
  "retail":                ["commerce", "procurement", "finance", "crm", "marketing"],
  "professional-services": ["projects", "finance", "crm", "hr", "quotations"] };

// What each pack configures — shown in the IndustryStep card so users know what they're getting
const INDUSTRY_PACK_DETAILS: Record<string, {
  coaLabel: string;
  taxLabel: string;
  taxRates: string[];
  customFieldsLabel: string;
  workflowCount: number;
  dashboardName: string;
  locale?: string;
}> = {
  "morocco-sme": {
    coaLabel: "PCG Marocain (Plan Comptable Général)",
    taxLabel: "TVA Maroc",
    taxRates: ["TVA 20%", "TVA 14%", "TVA 10%", "TVA 7%", "Exonéré"],
    customFieldsLabel: "ICE, RC, IF, CNSS, Régime TVA",
    workflowCount: 3,
    dashboardName: "Tableau de bord PME",
    locale: "MA" },
  "saas": {
    coaLabel: "SaaS Chart of Accounts (MRR/ARR focused)",
    taxLabel: "VAT / Sales Tax",
    taxRates: ["VAT 20% (EU)", "VAT 0% B2B", "Sales Tax US 8%"],
    customFieldsLabel: "MRR, ARR, Health Score, NPS, Deal Type",
    workflowCount: 4,
    dashboardName: "SaaS Metrics Dashboard" },
  "manufacturing": {
    coaLabel: "Manufacturing Chart of Accounts",
    taxLabel: "VAT (EU / Export)",
    taxRates: ["VAT 20%", "VAT 10%", "VAT 0% Export"],
    customFieldsLabel: "BOM ref, Lead time, Reorder point, Work center",
    workflowCount: 4,
    dashboardName: "Manufacturing Operations Dashboard" },
  "retail": {
    coaLabel: "Retail Chart of Accounts",
    taxLabel: "VAT / TVA",
    taxRates: ["VAT 20%", "VAT 10%", "VAT 5.5% (food)", "TVA 20% MA"],
    customFieldsLabel: "SKU, Barcode, Loyalty tier, Shelf location",
    workflowCount: 4,
    dashboardName: "Retail Operations Dashboard" },
  "professional-services": {
    coaLabel: "Professional Services Chart of Accounts",
    taxLabel: "VAT / TVA",
    taxRates: ["VAT 20%", "VAT 0% B2B Reverse Charge", "TVA 20% MA"],
    customFieldsLabel: "Engagement type, Billing rate, Utilization target",
    workflowCount: 4,
    dashboardName: "Professional Services Dashboard" } };

const INDUSTRY_VERTICALS = [
  { id: "morocco-sme",           label: "Morocco SME",           description: "Local SME with PCG chart of accounts & Moroccan compliance", icon: "finance" },
  { id: "saas",                  label: "SaaS",                  description: "Software company with subscription billing & CRM focus",      icon: "developer" },
  { id: "manufacturing",         label: "Manufacturing",         description: "Production planning, BOMs, and procurement workflows",         icon: "mrp" },
  { id: "retail",                label: "Retail",                description: "Commerce, inventory, and customer management",                 icon: "commerce" },
  { id: "professional-services", label: "Professional Services", description: "Project-based billing, CRM, and resource management",          icon: "projects" },
];

// ── Industry Step ─────────────────────────────────────────────────────────────

function IndustryStep({ selected, onChange, onNext }: {
  selected: string;
  onChange: (industry: string, defaultModules: string[]) => void;
  onNext: () => void;
}) {
  const details = selected ? INDUSTRY_PACK_DETAILS[selected] : null;

  return (
    <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))", gap: 14, marginBottom: "1.5rem" }}>
        {INDUSTRY_VERTICALS.map(v => {
          const isSelected = selected === v.id;
          return (
            <button key={v.id} type="button"
              onClick={() => onChange(v.id, INDUSTRY_DEFAULT_MODULES[v.id] ?? [])}
              style={{
                display: "flex", alignItems: "flex-start", gap: 14, padding: "18px 20px",
                borderRadius: 12, cursor: "pointer", textAlign: "left",
                border: `2px solid ${isSelected ? T.brand : T.border}`,
                background: isSelected ? T.brandLt : T.surface,
                transition: "all 140ms" }}>
              <div style={{
                width: 44, height: 44, borderRadius: 10, flexShrink: 0,
                background: isSelected ? T.brand : T.bg,
                display: "flex", alignItems: "center", justifyContent: "center",
                color: isSelected ? "#fff" : T.muted,
                transition: "all 140ms" }}>
                <ModuleIcon id={v.icon} size={22} />
              </div>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 15, fontWeight: 700, color: isSelected ? T.brandDk : T.textSub, marginBottom: 4 }}>
                  {v.label}
                </div>
                <div style={{ fontSize: 12, color: T.muted, lineHeight: 1.5 }}>{v.description}</div>
                {/* Module chips */}
                <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginTop: 8 }}>
                  {(Array.isArray(INDUSTRY_DEFAULT_MODULES[v.id]) ? INDUSTRY_DEFAULT_MODULES[v.id] : []).slice(0, 4).map(m => {
                    const mod = AVAILABLE_MODULES.find(x => x.id === m);
                    return mod ? (
                      <span key={m} style={{
                        fontSize: 10, fontWeight: 600, padding: "2px 7px", borderRadius: 10,
                        background: isSelected ? "rgba(1,118,211,0.12)" : T.bg,
                        color: isSelected ? T.brandDk : T.muted,
                        border: `1px solid ${isSelected ? "rgba(1,118,211,0.2)" : T.border}` }}>{mod.label}</span>
                    ) : null;
                  })}
                  {(INDUSTRY_DEFAULT_MODULES[v.id] ?? []).length > 4 && (
                    <span style={{
                      fontSize: 10, fontWeight: 600, padding: "2px 7px", borderRadius: 10,
                      background: T.bg, color: T.muted, border: `1px solid ${T.border}` }}>+{(INDUSTRY_DEFAULT_MODULES[v.id] ?? []).length - 4} more</span>
                  )}
                </div>
              </div>
              {isSelected && (
                <div style={{ color: T.brand, flexShrink: 0, marginTop: 2 }}>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3">
                    <polyline points="20 6 9 17 4 12"/>
                  </svg>
                </div>
              )}
            </button>
          );
        })}
      </div>

      {/* Pack details panel — shown when an industry is selected */}
      {details && (
        <div style={{
          padding: "16px 20px", borderRadius: 12,
          border: `1.5px solid ${T.border}`, background: T.bg,
          marginBottom: "1rem" }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: T.muted, textTransform: "uppercase", letterSpacing: "0.07em", marginBottom: 12 }}>
            What this pack configures automatically
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))", gap: 10 }}>

            {/* Chart of Accounts */}
            <div style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
              <div style={{ width: 32, height: 32, borderRadius: 8, background: T.brandLt, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, color: T.brand }}>
                <ModuleIcon id="finance" size={16} />
              </div>
              <div>
                <div style={{ fontSize: 11, fontWeight: 700, color: T.textSub, marginBottom: 2 }}>Chart of Accounts</div>
                <div style={{ fontSize: 11, color: T.muted, lineHeight: 1.5 }}>{details.coaLabel}</div>
              </div>
            </div>

            {/* Tax Rules */}
            <div style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
              <div style={{ width: 32, height: 32, borderRadius: 8, background: "var(--op-warning-bg)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, color: "var(--op-warning)" }}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M9 14l6-6M10 8.5a.5.5 0 110-1 .5.5 0 010 1zM14 15.5a.5.5 0 110-1 .5.5 0 010 1z"/>
                  <rect x="3" y="3" width="18" height="18" rx="2"/>
                </svg>
              </div>
              <div>
                <div style={{ fontSize: 11, fontWeight: 700, color: T.textSub, marginBottom: 2 }}>{details.taxLabel}</div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 3, marginTop: 3 }}>
                  {details.taxRates.map(r => (
                    <span key={r} style={{ fontSize: 10, padding: "1px 6px", borderRadius: 8, background: "var(--op-warning-bg)", color: "var(--op-warning)", fontWeight: 600 }}>{r}</span>
                  ))}
                </div>
              </div>
            </div>

            {/* Custom Fields */}
            <div style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
              <div style={{ width: 32, height: 32, borderRadius: 8, background: "var(--op-success-bg)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, color: T.success }}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7"/>
                  <path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z"/>
                </svg>
              </div>
              <div>
                <div style={{ fontSize: 11, fontWeight: 700, color: T.textSub, marginBottom: 2 }}>Custom Fields</div>
                <div style={{ fontSize: 11, color: T.muted, lineHeight: 1.5 }}>{details.customFieldsLabel}</div>
              </div>
            </div>

            {/* Workflows + Dashboard */}
            <div style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
              <div style={{ width: 32, height: 32, borderRadius: 8, background: "var(--op-accent-lt)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, color: "var(--op-badge-purple)" }}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M22 12h-4l-3 9L9 3l-3 9H2"/>
                </svg>
              </div>
              <div>
                <div style={{ fontSize: 11, fontWeight: 700, color: T.textSub, marginBottom: 2 }}>Automations & Dashboard</div>
                <div style={{ fontSize: 11, color: T.muted, lineHeight: 1.5 }}>
                  {details.workflowCount} workflow rules · {details.dashboardName}
                </div>
              </div>
            </div>
          </div>

          {/* Moroccan compliance callout */}
          {details.locale === "MA" && (
            <div style={{
              marginTop: 12, padding: "10px 14px", borderRadius: 8,
              background: "var(--op-warning-bg)", border: "1px solid var(--op-warning-bg)",
              display: "flex", alignItems: "flex-start", gap: 8,
              fontSize: 12, color: "var(--op-chart-2)" }}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" style={{ flexShrink: 0, marginTop: 1 }}>
                <circle cx="12" cy="12" r="10"/>
                <path d="M12 8v4M12 16h.01" strokeLinecap="round"/>
              </svg>
              <span>
                <strong>Moroccan compliance included:</strong> PCG chart of accounts (classes 1–7),
                TVA rates (20%, 14%, 10%, 7%, Exonéré), ICE/RC/IF/CNSS customer fields,
                and DGI declaration reference on invoices.
              </span>
            </div>
          )}
        </div>
      )}

      <StepFooter onNext={onNext} nextDisabled={!selected} nextLabel="Continue" />
    </div>
  );
}

// ── Team Invites Step ─────────────────────────────────────────────────────────

const INVITE_ROLES = [
  { value: "admin",               label: "Admin" },
  { value: "manager",             label: "Manager" },
  { value: "sales",               label: "Sales Rep" },
  { value: "presales_engineer",   label: "Pre-Sales Engineer" },
  { value: "finance_manager",     label: "Finance Manager" },
  { value: "hr_manager",          label: "HR Manager" },
  { value: "project_manager",     label: "Project Manager" },
  { value: "support_engineer",    label: "Support Engineer" },
  { value: "procurement_manager", label: "Procurement Manager" },
  { value: "marketing_manager",   label: "Marketing Manager" },
  { value: "viewer",              label: "Viewer (read-only)" },
];

interface InviteRow { email: string; role: string }

function TeamInvitesStep({ onNext, onBack }: { onNext: () => void; onBack: () => void }) {
  const emptyRow = (): InviteRow => ({ email: "", role: "sales" });
  const [rows, setRows] = useState<InviteRow[]>([emptyRow(), emptyRow(), emptyRow()]);
  const [sending, setSending] = useState(false);
  const [results, setResults] = useState<{ email: string; ok: boolean }[]>([]);
  const [sent, setSent] = useState(false);

  const validRows = rows.filter(r => r.email.trim() && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(r.email.trim()));

  const updateRow = (i: number, patch: Partial<InviteRow>) =>
    setRows(prev => prev.map((r, idx) => idx === i ? { ...r, ...patch } : r));

  const addRow = () => setRows(prev => [...prev, emptyRow()]);
  const removeRow = (i: number) => setRows(prev => prev.filter((_, idx) => idx !== i));

  const handleSend = async () => {
    if (validRows.length === 0) { onNext(); return; }
    setSending(true);
    const settled = await Promise.allSettled(
      validRows.map(r => api.post("/api/invites", { email: r.email.trim(), role: r.role }))
    );
    const res = settled.map((s, i) => ({ email: validRows[i].email, ok: s.status === "fulfilled" }));
    setResults(res);
    const okCount = res.filter(r => r.ok).length;
    if (okCount > 0) {
      toast.success(`${okCount} invitation${okCount !== 1 ? "s" : ""} sent successfully`);
      setSent(true);
      setTimeout(onNext, 900);
    } else {
      toast.error("Could not send invitations — please try again");
    }
    setSending(false);
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
      {/* Header */}
      <div style={{ marginBottom: "1.5rem" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
          <div>
            <h3 style={{ fontSize: 18, fontWeight: 700, color: T.navy, margin: "0 0 4px" }}>Invite Your Team</h3>
            <p style={{ fontSize: 13, color: T.muted, margin: 0 }}>
              Each person will receive an email with a link to create their account and set their password.
            </p>
          </div>
          <Btn variant="neutral" size="sm" onClick={onNext}>Skip for now</Btn>
        </div>
      </div>

      {/* Column headers */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 180px 28px", gap: 8, marginBottom: 6, paddingRight: 2 }}>
        <span style={{ fontSize: 11, fontWeight: 700, color: T.muted, textTransform: "uppercase", letterSpacing: "0.06em" }}>Email address</span>
        <span style={{ fontSize: 11, fontWeight: 700, color: T.muted, textTransform: "uppercase", letterSpacing: "0.06em" }}>Role</span>
        <span />
      </div>

      {/* Invite rows */}
      <div style={{ display: "flex", flexDirection: "column", gap: 8, flex: 1 }}>
        {rows.map((row, i) => {
          const result = results.find(r => r.email === row.email);
          return (
            <div key={i} style={{ display: "grid", gridTemplateColumns: "1fr 180px 28px", gap: 8, alignItems: "center" }}>
              <input
                className="op-input"
                type="email"
                value={row.email}
                onChange={e => updateRow(i, { email: e.target.value })}
                placeholder={`colleague@company.com`}
                style={{
                  borderColor: result ? (result.ok ? "var(--op-success-bg)" : "var(--op-danger-bg)") : undefined,
                  background: result ? (result.ok ? "var(--op-success-bg)" : "var(--op-danger-bg)") : undefined }}
              />
              <select
                className="op-input"
                value={row.role}
                onChange={e => updateRow(i, { role: e.target.value })}
                style={{ fontSize: 13 }}
              >
                {INVITE_ROLES.map(r => (
                  <option key={r.value} value={r.value}>{r.label}</option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => removeRow(i)}
                disabled={rows.length <= 1}
                style={{
                  width: 28, height: 28, borderRadius: 6, border: `1px solid ${T.border}`,
                  background: "none", cursor: rows.length <= 1 ? "not-allowed" : "pointer",
                  color: T.muted, fontSize: 16, display: "flex", alignItems: "center", justifyContent: "center",
                  opacity: rows.length <= 1 ? 0.3 : 1 }}
                aria-label="Remove row"
              >×</button>
            </div>
          );
        })}

        {/* Add row */}
        {rows.length < 10 && (
          <button type="button" onClick={addRow} style={{
            display: "flex", alignItems: "center", gap: 6,
            background: "none", border: `1.5px dashed ${T.border}`, borderRadius: 8,
            padding: "8px 14px", cursor: "pointer", fontSize: 13, color: T.brand, fontWeight: 600,
            width: "fit-content" }}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"/>
            </svg>
            Add another
          </button>
        )}

        {/* Sent confirmation */}
        {sent && (
          <div style={{
            padding: "10px 14px", borderRadius: 8,
            background: T.successBg, border: `1px solid var(--op-success-bg)`,
            fontSize: 13, color: T.success, fontWeight: 600,
            display: "flex", alignItems: "center", gap: 8 }}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z" fill="currentColor"/>
            </svg>
            Invitations sent! Redirecting…
          </div>
        )}

        {/* Info note */}
        {!sent && (
          <div style={{
            marginTop: 4, padding: "8px 12px", borderRadius: 8,
            background: T.brandLt, border: `1px solid var(--op-info-bg)`,
            fontSize: 12, color: T.brandDk, display: "flex", alignItems: "flex-start", gap: 8 }}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" style={{ flexShrink: 0, marginTop: 1 }} aria-hidden="true">
              <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="1.5"/>
              <path d="M12 8v4M12 16h.01" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
            </svg>
            Each invitee will receive an email with a secure link to set their password and join your workspace.
            Invitations expire after 7 days.
          </div>
        )}
      </div>

      <StepFooter
        onBack={onBack}
        onNext={handleSend}
        nextLabel={sending ? "Sending…" : validRows.length > 0 ? `Send ${validRows.length} Invite${validRows.length !== 1 ? "s" : ""}` : "Continue"}
        nextDisabled={sending || sent}
      />
    </div>
  );
}

// ── Workspace Mode Step ───────────────────────────────────────────────────────
// Replaces the old "Sample Data" step. Users explicitly choose whether they
// are setting up a production workspace (start clean) or a demo/sandbox
// (seed sample data). Sample data is NEVER loaded silently.

function WorkspaceModeStep({ onNext, onBack }: { onNext: () => void; onBack: () => void }) {
  const [mode, setMode] = useState<"production" | "demo" | null>(null);
  const [seeding, setSeeding] = useState(false);
  const [seeded, setSeeded] = useState(false);

  const SAMPLE_ITEMS = [
    { icon: "customers", label: "3 Customers",  desc: "Acme Corp, TechStart Ltd, Global Retail SA" },
    { icon: "finance",   label: "3 Invoices",   desc: "Linked to sample customers" },
    { icon: "leads",     label: "2 Leads",      desc: "John Smith, Sarah Lee" },
    { icon: "tickets",   label: "2 Tickets",    desc: "Setup assistance, Billing question" },
    { icon: "projects",  label: "1 Project",    desc: "Platform Onboarding Project" },
    { icon: "hr",        label: "2 Employees",  desc: "Sample employee records" },
  ];

  const handleContinue = async () => {
    if (mode === "demo" && !seeded) {
      setSeeding(true);
      try {
        await api.post("/api/launcher/onboarding/seed-sample-data", {});
        setSeeded(true);
        toast.success("Demo data loaded — your sandbox is ready to explore");
      } catch {
        toast.error("Could not load demo data, but you can continue");
      } finally {
        setSeeding(false);
      }
    }
    onNext();
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
      {/* Mode cards */}
      <div className="grid-2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16, marginBottom: "1.75rem" }}>

        {/* Production */}
        <button
          type="button"
          onClick={() => setMode("production")}
          style={{
            display: "flex", flexDirection: "column", alignItems: "flex-start",
            padding: "24px 22px", borderRadius: 14, cursor: "pointer", textAlign: "left",
            border: `2px solid ${mode === "production" ? T.brand : T.border}`,
            background: mode === "production" ? T.brandLt : T.surface,
            transition: "all 140ms" }}
        >
          <div style={{
            width: 48, height: 48, borderRadius: 12, marginBottom: 14,
            background: mode === "production" ? T.brand : T.bg,
            display: "flex", alignItems: "center", justifyContent: "center",
            color: mode === "production" ? "#fff" : T.muted,
            transition: "all 140ms" }}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75">
              <rect x="2" y="3" width="20" height="14" rx="2"/>
              <path d="M8 21h8M12 17v4"/>
            </svg>
          </div>
          <div style={{ fontSize: 16, fontWeight: 800, color: mode === "production" ? T.brandDk : T.navy, marginBottom: 6 }}>
            Production
          </div>
          <div style={{ fontSize: 13, color: T.muted, lineHeight: 1.6, marginBottom: 12 }}>
            Start with a clean workspace. Import your own data and configure everything for real business use.
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
            {["Clean slate — no dummy records", "Your real data only", "Recommended for go-live"].map(f => (
              <div key={f} style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 12, color: T.textSub }}>
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke={T.success} strokeWidth="2.5">
                  <polyline points="20 6 9 17 4 12"/>
                </svg>
                {f}
              </div>
            ))}
          </div>
          {mode === "production" && (
            <div style={{
              marginTop: 14, padding: "6px 12px", borderRadius: 20,
              background: T.brand, color: "#fff", fontSize: 11, fontWeight: 700,
              display: "inline-flex", alignItems: "center", gap: 5 }}>
              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3">
                <polyline points="20 6 9 17 4 12"/>
              </svg>
              Selected
            </div>
          )}
        </button>

        {/* Demo / Sandbox */}
        <button
          type="button"
          onClick={() => setMode("demo")}
          style={{
            display: "flex", flexDirection: "column", alignItems: "flex-start",
            padding: "24px 22px", borderRadius: 14, cursor: "pointer", textAlign: "left",
            border: `2px solid ${mode === "demo" ? "var(--op-badge-purple)" : T.border}`,
            background: mode === "demo" ? "var(--op-accent-lt)" : T.surface,
            transition: "all 140ms" }}
        >
          <div style={{
            width: 48, height: 48, borderRadius: 12, marginBottom: 14,
            background: mode === "demo" ? "var(--op-badge-purple)" : T.bg,
            display: "flex", alignItems: "center", justifyContent: "center",
            color: mode === "demo" ? "#fff" : T.muted,
            transition: "all 140ms" }}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75">
              <path d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z"/>
            </svg>
          </div>
          <div style={{ fontSize: 16, fontWeight: 800, color: mode === "demo" ? "var(--op-badge-purple)" : T.navy, marginBottom: 6 }}>
            Demo / Sandbox
          </div>
          <div style={{ fontSize: 13, color: T.muted, lineHeight: 1.6, marginBottom: 12 }}>
            Load realistic sample records so you can explore and test the platform before going live.
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
            {["Pre-filled with sample records", "Safe to experiment freely", "Can be cleared before go-live"].map(f => (
              <div key={f} style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 12, color: T.textSub }}>
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="var(--op-badge-purple)" strokeWidth="2.5">
                  <polyline points="20 6 9 17 4 12"/>
                </svg>
                {f}
              </div>
            ))}
          </div>
          {mode === "demo" && (
            <div style={{
              marginTop: 14, padding: "6px 12px", borderRadius: 20,
              background: "var(--op-badge-purple)", color: "#fff", fontSize: 11, fontWeight: 700,
              display: "inline-flex", alignItems: "center", gap: 5 }}>
              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3">
                <polyline points="20 6 9 17 4 12"/>
              </svg>
              Selected
            </div>
          )}
        </button>
      </div>

      {/* Demo data preview — only shown when demo is selected */}
      {mode === "demo" && (
        <div style={{
          padding: "16px 18px", borderRadius: 10,
          border: `1.5px solid var(--op-accent-lt)`, background: "var(--op-accent-lt)",
          marginBottom: "1.25rem" }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: "var(--op-badge-purple)", marginBottom: 10, textTransform: "uppercase", letterSpacing: "0.06em" }}>
            What will be loaded
          </div>
          <div className="grid-3" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
            {SAMPLE_ITEMS.map((item, i) => (
              <div key={i} style={{
                display: "flex", alignItems: "center", gap: 8, padding: "8px 10px",
                borderRadius: 8, background: "#fff", border: `1px solid var(--op-accent-lt)` }}>
                <div style={{ color: "var(--op-badge-purple)", flexShrink: 0 }}>
                  <ModuleIcon id={item.icon} size={15} />
                </div>
                <div>
                  <div style={{ fontSize: 11, fontWeight: 700, color: T.textSub }}>{item.label}</div>
                  <div style={{ fontSize: 10, color: T.muted }}>{item.desc}</div>
                </div>
              </div>
            ))}
          </div>
          <div style={{
            marginTop: 10, fontSize: 11, color: "var(--op-badge-purple)",
            display: "flex", alignItems: "center", gap: 5 }}>
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="12" cy="12" r="10"/>
              <path d="M12 8v4M12 16h.01" strokeLinecap="round"/>
            </svg>
            All demo data is clearly labelled and can be deleted from Settings → Data Management before going live.
          </div>
        </div>
      )}

      {/* Production confirmation note */}
      {mode === "production" && (
        <div style={{
          padding: "12px 16px", borderRadius: 10,
          border: `1.5px solid var(--op-success-bg)`, background: "var(--op-success-bg)",
          marginBottom: "1.25rem",
          display: "flex", alignItems: "flex-start", gap: 10,
          fontSize: 13, color: "var(--op-badge-green)" }}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" style={{ flexShrink: 0, marginTop: 1 }}>
            <polyline points="20 6 9 17 4 12"/>
          </svg>
          Your workspace will start completely empty. Use the import tools in each module to bring in your real data.
        </div>
      )}

      <StepFooter
        onBack={onBack}
        onNext={handleContinue}
        nextLabel={seeding ? "Loading demo data…" : mode === "demo" && !seeded ? "Load Demo Data & Continue" : "Continue"}
        nextDisabled={!mode || seeding}
      />
    </div>
  );
}

// ── Pack Apply Step ───────────────────────────────────────────────────────────

function PackApplyStep({ selectedIndustry, onNext, onBack }: {
  selectedIndustry: string;
  onNext: () => void;
  onBack: () => void;
}) {
  const [applying, setApplying] = useState(false);
  const [applied, setApplied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const packId = INDUSTRY_PACK_MAP[selectedIndustry] ?? selectedIndustry;
  const vertical = INDUSTRY_VERTICALS.find(v => v.id === selectedIndustry);

  const handleApply = async () => {
    if (!packId) { onNext(); return; }
    setApplying(true);
    setError(null);
    try {
      await api.post(`/api/launcher/business-packs/${packId}/apply`, {});
      setApplied(true);
      toast.success("Business pack applied successfully");
    } catch {
      setError("Failed to apply business pack. You can retry or skip.");
    } finally {
      setApplying(false);
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1.25rem" }}>
        <p style={{ fontSize: 14, color: T.muted, margin: 0 }}>
          Apply the <strong style={{ color: T.textSub }}>{vertical?.label ?? selectedIndustry}</strong> starter pack to pre-configure your workspace.
        </p>
        <Btn variant="neutral" size="sm" onClick={onNext}>Skip</Btn>
      </div>
      <div style={{ flex: 1 }}>
        {vertical && (
          <div style={{
            padding: "20px 24px", borderRadius: 12,
            border: `2px solid ${applied ? "var(--op-success-bg)" : T.border}`,
            background: applied ? T.successBg : T.bg,
            marginBottom: "1.5rem",
            display: "flex", alignItems: "center", gap: 16 }}>
            <div style={{ color: applied ? T.success : T.brand, flexShrink: 0 }}>
              <ModuleIcon id={vertical.icon} size={32} />
            </div>
            <div>
              <div style={{ fontSize: 16, fontWeight: 700, color: T.navy, marginBottom: 4 }}>{vertical.label} Pack</div>
              <div style={{ fontSize: 13, color: T.muted }}>{vertical.description}</div>
              {applied && (
                <div style={{ fontSize: 12, color: T.success, fontWeight: 600, marginTop: 6, display: "flex", alignItems: "center", gap: 4 }}>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z" fill="currentColor"/></svg>
                  Pack applied successfully
                </div>
              )}
            </div>
          </div>
        )}
        {error && (
          <div style={{ padding: "10px 14px", borderRadius: 8, background: "var(--op-danger-bg)", border: `1px solid var(--op-danger-bg)`, fontSize: 13, color: T.danger, marginBottom: "1rem" }}>
            {error}
          </div>
        )}
        {!applied && (
          <Btn variant="primary" onClick={handleApply} disabled={applying || !packId}>
            {applying ? "Applying pack…" : "Apply Pack"}
          </Btn>
        )}
      </div>
      <StepFooter onBack={onBack} onNext={onNext} nextLabel={applied ? "Continue" : "Skip"} />
    </div>
  );
}

// ── Ready Step ────────────────────────────────────────────────────────────────

function ReadyStep({ selectedIndustry, onFinish, isFinishing }: {
  selectedIndustry: string;
  onFinish: () => void;
  isFinishing: boolean;
}) {
  const navigate = useNavigate();
  const topModules = INDUSTRY_MODULES[selectedIndustry] ?? INDUSTRY_MODULES["saas"]!;

  return (
    <div style={{ display: "flex", flexDirection: "column", flex: 1, alignItems: "center", textAlign: "center", justifyContent: "center" }}>
      {/* Success icon */}
      <div style={{
        width: 80, height: 80, borderRadius: "50%", marginBottom: "1.5rem",
        background: T.success,
        display: "flex", alignItems: "center", justifyContent: "center" }}>
        <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5">
          <polyline points="20 6 9 17 4 12"/>
        </svg>
      </div>

      <h2 style={{ fontSize: 28, fontWeight: 800, color: T.navy, margin: "0 0 0.625rem", letterSpacing: "-0.025em" }}>
        Your workspace is ready!
      </h2>
      <p style={{ fontSize: 15, color: T.muted, maxWidth: 460, margin: "0 auto 2.5rem", lineHeight: 1.7 }}>
        Everything is configured. Here are your top modules to get started — you can explore more from the navigation.
      </p>

      {/* Top module shortcuts */}
      <div className="grid-3" style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 12, maxWidth: 520, width: "100%", marginBottom: "2.5rem" }}>
        {topModules.map(mod => (
          <button key={mod.url} type="button" onClick={() => navigate(mod.url)} style={{
            display: "flex", flexDirection: "column", alignItems: "center", gap: 10,
            padding: "20px 16px",
            borderRadius: 12, border: `1.5px solid ${T.border}`, background: T.surface,
            cursor: "pointer", textAlign: "center", transition: "all 140ms" }}
          onMouseEnter={e => { e.currentTarget.style.borderColor = T.brand; e.currentTarget.style.background = T.brandLt; e.currentTarget.style.transform = "translateY(-2px)"; }}
          onMouseLeave={e => { e.currentTarget.style.borderColor = T.border; e.currentTarget.style.background = T.surface; e.currentTarget.style.transform = "none"; }}
          >
            <div style={{
              width: 44, height: 44, borderRadius: 10, background: T.brandLt,
              display: "flex", alignItems: "center", justifyContent: "center", color: T.brand }}>
              <ModuleIcon id={mod.icon} size={22} />
            </div>
            <span style={{ fontSize: 13, fontWeight: 600, color: T.textSub }}>{mod.label}</span>
          </button>
        ))}
      </div>

      <button onClick={onFinish} disabled={isFinishing} style={{
        padding: "0.875rem 3rem", borderRadius: 10, border: "none",
        cursor: isFinishing ? "not-allowed" : "pointer",
        background: T.brand,
        color: "#fff", fontSize: 15, fontWeight: 700,
        opacity: isFinishing ? 0.5 : 1, marginBottom: "1rem",
        transition: "all 140ms" }}>
        {isFinishing ? "Finishing…" : "Go to Dashboard →"}
      </button>
      <button type="button" onClick={() => navigate("/settings/modules")} style={{
        background: "none", border: "none", cursor: "pointer",
        fontSize: 13, color: T.brand, fontWeight: 600, textDecoration: "underline" }}>
        Explore all modules
      </button>
    </div>
  );
}

// ── Welcome ───────────────────────────────────────────────────────────────────

function WelcomeStep({ onNext }: { onNext: () => void }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center", padding: "1.5rem 0.5rem", flex: 1, justifyContent: "center" }}>
      <div style={{
        width: 72, height: 72, borderRadius: "50%", marginBottom: "1.5rem",
        background: T.brand,
        display: "flex", alignItems: "center", justifyContent: "center" }}>
        <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="1.5">
          <path d="M12 2L2 7l10 5 10-5-10-5z"/><path d="M2 17l10 5 10-5"/><path d="M2 12l10 5 10-5"/>
        </svg>
      </div>
      <h2 style={{ fontSize: 26, fontWeight: 800, color: T.navy, margin: "0 0 0.625rem", letterSpacing: "-0.02em" }}>
        Welcome to Opseron
      </h2>
      <p style={{ fontSize: 14, color: T.muted, maxWidth: 440, margin: "0 auto 2rem", lineHeight: 1.65 }}>
        This wizard will guide you through setting up your workspace in just a few minutes.
        You can always revisit these settings from <strong style={{ color: T.textSub }}>Settings → Organization</strong>.
      </p>
      <div className="grid-3" style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 12, maxWidth: 420, margin: "0 auto 2.5rem", width: "100%" }}>
        {[
          { icon: "leads", label: "Choose modules" },
          { icon: "customers", label: "Set up profile" },
          { icon: "products", label: "Import data" },
        ].map(item => (
          <div key={item.label} style={{
            padding: "1rem 0.75rem", borderRadius: 10,
            background: T.bg, border: `1px solid ${T.border}`,
            textAlign: "center" }}>
            <div style={{ display: "flex", justifyContent: "center", marginBottom: 6, color: T.brand }}>
              <ModuleIcon id={item.icon} size={22} />
            </div>
            <div style={{ fontSize: 12, color: T.textSub, fontWeight: 500 }}>{item.label}</div>
          </div>
        ))}
      </div>
      <button onClick={onNext} style={{
        padding: "0.75rem 2.5rem", borderRadius: 8, border: "none", cursor: "pointer",
        background: T.brand,
        color: "#fff", fontSize: 14, fontWeight: 700, letterSpacing: "0.01em" }}>
        Get Started →
      </button>
    </div>
  );
}
void WelcomeStep;

// ── Modules ───────────────────────────────────────────────────────────────────
const MODULE_BUNDLES = [
  {
    id: "starter",
    label: "Starter",
    description: "Essential tools for small teams getting started",
    icon: "leads",
    modules: ["crm", "leads", "hr", "tickets"],
    color: "var(--op-success)" },
  {
    id: "growth",
    label: "Growth",
    description: "Full sales, marketing & operations stack for scaling teams",
    icon: "projects",
    modules: ["crm", "leads", "quotations", "marketing", "finance", "hr", "tickets", "knowledge", "projects"],
    color: "var(--op-accent)" },
  {
    id: "enterprise",
    label: "Enterprise",
    description: "Complete platform with all modules, compliance & developer tools",
    icon: "compliance",
    modules: AVAILABLE_MODULES.map(m => m.id),
    color: "var(--op-text)" },
];

const MODULE_DEPENDENCIES: Record<string, { needs: string[]; label: string }> = {
  quotations: { needs: ["leads"], label: "Quotations requires Leads & Opportunities" },
  commerce: { needs: ["finance"], label: "Commerce requires Finance & Accounting" },
  service: { needs: ["tickets"], label: "Field Service requires Support Tickets" },
  knowledge: { needs: ["tickets"], label: "Knowledge Base works best with Support Tickets" },
  mrp: { needs: ["catalog", "procurement"], label: "Manufacturing requires Product Catalog & Procurement" },
  marketing: { needs: ["crm"], label: "Marketing works best with CRM" } };

// Reverse dependencies - when disabling a module, also disable its dependents
const MODULE_REVERSE_DEPENDENCIES: Record<string, string[]> = {
  leads: ["quotations"],
  finance: ["commerce"],
  tickets: ["service", "knowledge"],
  catalog: ["mrp"],
  procurement: ["mrp"],
  crm: ["marketing"],
};

function ModulesStep({ selected, onChange, onNext, onBack, planEntitlements }: {
  selected: string[];
  onChange: (modules: string[]) => void;
  onNext: () => void;
  onBack: () => void;
  planEntitlements: string[] | null;
}) {
  const [upgradePrompt, setUpgradePrompt] = useState<string | null>(null);
  const [showBundles, setShowBundles] = useState(selected.length === 0);

  const isEntitled = (id: string) =>
    planEntitlements === null || planEntitlements.includes(id);

  const toggle = (id: string) => {
    if (!isEntitled(id)) {
      setUpgradePrompt(id);
      return;
    }
    setUpgradePrompt(null);
    const isEnabling = !selected.includes(id);
    const newSelected = isEnabling ? [...selected, id] : selected.filter(m => m !== id);

    if (isEnabling) {
      // Auto-add dependencies
      const dep = MODULE_DEPENDENCIES[id];
      if (dep) {
        const missing = dep.needs.filter(n => !newSelected.includes(n) && isEntitled(n));
        if (missing.length > 0) {
          onChange([...new Set([...newSelected, ...missing])]);
          return;
        }
      }
    } else {
      // When disabling, also disable modules that depend on this one
      const reverseDeps = MODULE_REVERSE_DEPENDENCIES[id] || [];
      const filtered = newSelected.filter(m => !reverseDeps.includes(m));
      onChange(filtered);
      return;
    }
    onChange(newSelected);
  };

  const applyBundle = (bundleId: string) => {
    const bundle = MODULE_BUNDLES.find(b => b.id === bundleId);
    if (!bundle) return;
    const entitled = bundle.modules.filter(isEntitled);
    onChange(entitled);
    setShowBundles(false);
  };

  const selectGroup = (group: string) => {
    const ids = AVAILABLE_MODULES.filter(m => m.group === group && isEntitled(m.id)).map(m => m.id);
    const allOn = ids.every(id => selected.includes(id));
    onChange(allOn ? selected.filter(id => !ids.includes(id)) : [...new Set([...selected, ...ids])]);
  };

  const selectAll = () => {
    const allIds = AVAILABLE_MODULES.filter(m => isEntitled(m.id)).map(m => m.id);
    const allOn = allIds.every(id => selected.includes(id));
    onChange(allOn ? selected.filter(id => !allIds.includes(id)) : [...new Set([...selected, ...allIds])]);
  };

  const allSelected = AVAILABLE_MODULES.filter(m => isEntitled(m.id)).every(m => selected.includes(m.id));

  // Dependency warnings
  const warnings = selected.flatMap(id => {
    const dep = MODULE_DEPENDENCIES[id];
    if (!dep) return [];
    const missing = dep.needs.filter(n => !selected.includes(n));
    return missing.length > 0 ? [dep.label] : [];
  });

  return (
    <div style={{ display: "flex", flexDirection: "column", flex: 1, minHeight: 0 }}>
      {/* Header */}
      <div style={{ marginBottom: "1rem" }}>
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12 }}>
          <p style={{ fontSize: 13, color: T.muted, margin: 0 }}>
            Start with a recommended bundle or customize your selection. You can change this anytime from Settings.
          </p>
          <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
            <button type="button" onClick={() => setShowBundles(!showBundles)} style={{
              flexShrink: 0, fontSize: 12, color: T.brand, background: showBundles ? T.brandLt : "none",
              border: `1px solid ${T.border}`, borderRadius: 6, padding: "5px 10px",
              cursor: "pointer", fontWeight: 600, whiteSpace: "nowrap" }}>
              {showBundles ? "Custom" : "Bundles"}
            </button>
            <button type="button" onClick={selectAll} style={{
              flexShrink: 0, fontSize: 12, color: T.brand, background: "none",
              border: `1px solid ${T.border}`, borderRadius: 6, padding: "5px 10px",
              cursor: "pointer", fontWeight: 600, whiteSpace: "nowrap" }}>
              {allSelected ? "Deselect all" : "Select all"}
            </button>
          </div>
        </div>

        {/* Bundle selection */}
        {showBundles && (
          <div className="grid-3" style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 10, marginTop: 12 }}>
            {MODULE_BUNDLES.map(bundle => {
              const isActive = bundle.modules.filter(isEntitled).every(id => selected.includes(id)) && selected.length > 0;
              return (
                <button key={bundle.id} type="button" onClick={() => applyBundle(bundle.id)} style={{
                  padding: "14px 12px", borderRadius: 10, cursor: "pointer", textAlign: "left",
                  border: `2px solid ${isActive ? bundle.color : T.border}`,
                  background: isActive ? `${bundle.color}08` : T.surface,
                  transition: "all 140ms" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
                    <div style={{ color: bundle.color }}><ModuleIcon id={bundle.icon} size={20} /></div>
                    <span style={{ fontSize: 14, fontWeight: 700, color: bundle.color }}>{bundle.label}</span>
                  </div>
                  <div style={{ fontSize: 11, color: T.muted, lineHeight: 1.5, marginBottom: 8 }}>{bundle.description}</div>
                  <div style={{ fontSize: 10, color: T.textSub, fontWeight: 600 }}>{bundle.modules.length} modules included</div>
                </button>
              );
            })}
          </div>
        )}

        {/* Selected summary bar */}
        {selected.length > 0 && (
          <div style={{
            marginTop: 10, padding: "8px 12px", borderRadius: 8,
            background: T.brandLt, border: `1px solid var(--op-info-bg)`,
            display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <span style={{ fontSize: 12, fontWeight: 700, color: T.brandDk, flexShrink: 0 }}>
              {selected.length} selected:
            </span>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
              {selected.map(id => {
                const mod = AVAILABLE_MODULES.find(m => m.id === id);
                return mod ? (
                  <Chip key={id} label={mod.label} icon={mod.icon} onRemove={() => toggle(id)} />
                ) : null;
              })}
            </div>
          </div>
        )}

        {/* Dependency warnings */}
        {warnings.length > 0 && (
          <div style={{
            marginTop: 10, padding: "8px 12px", borderRadius: 8,
            background: "var(--op-badge-amber-bg)", border: `1px solid var(--op-warning-bg)` }}>
            {warnings.map((w, i) => (
              <div key={i} style={{ fontSize: 11, color: "var(--op-warning)", lineHeight: 1.6, display: "flex", alignItems: "center", gap: 6 }}>
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M1 21h22L12 2 1 21zm12-3h-2v-2h2v2zm0-4h-2v-4h2v4z" fill="var(--op-secondary)"/></svg>
                {w}
              </div>
            ))}
          </div>
        )}

        {/* Upgrade prompt */}
        {upgradePrompt && (() => {
          const mod = AVAILABLE_MODULES.find(m => m.id === upgradePrompt);
          return mod ? (
            <div style={{
              marginTop: 10, padding: "10px 14px", borderRadius: 8,
              background: "var(--op-badge-amber-bg)", border: `1px solid var(--op-warning-bg)`,
              display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
              <div style={{ fontSize: 12, color: "var(--op-warning)" }}>
                <strong>{mod.label}</strong> is not included in your current plan.
                Upgrade your plan in the next step to unlock this module.
              </div>
              <button type="button" onClick={() => setUpgradePrompt(null)} style={{
                background: "none", border: "none", cursor: "pointer", color: "var(--op-warning)",
                fontSize: 16, lineHeight: 1, flexShrink: 0 }}>×</button>
            </div>
          ) : null;
        })()}
      </div>

      {/* Module grid — scrollable */}
      <div style={{ flex: 1, overflowY: "auto", paddingRight: 4, display: "flex", flexDirection: "column", gap: 16 }}>
        {MODULE_GROUPS.map(group => {
          const groupMods = AVAILABLE_MODULES.filter(m => m.group === group);
          const allGroupOn = groupMods.every(m => selected.includes(m.id));
          const someGroupOn = groupMods.some(m => selected.includes(m.id));
          return (
            <div key={group}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.07em", textTransform: "uppercase", color: T.muted }}>
                    {group}
                  </span>
                  {someGroupOn && (
                    <span style={{
                      fontSize: 10, fontWeight: 700, padding: "1px 7px", borderRadius: 20,
                      background: T.brand, color: "#fff" }}>
                      {groupMods.filter(m => selected.includes(m.id)).length}/{groupMods.length}
                    </span>
                  )}
                </div>
                <button type="button" onClick={() => selectGroup(group)} style={{
                  fontSize: 11, color: T.brand, background: "none", border: "none",
                  cursor: "pointer", fontWeight: 600, padding: "2px 6px" }}>
                  {allGroupOn ? "Deselect all" : "Select all"}
                </button>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(190px, 1fr))", gap: 8 }}>
                {groupMods.map(mod => {
                  const on = selected.includes(mod.id);
                  const entitled = isEntitled(mod.id);
                  const hasDep = MODULE_DEPENDENCIES[mod.id];
                  const depMissing = hasDep ? hasDep.needs.some(n => !selected.includes(n)) : false;
                  return (
                    <button key={mod.id} type="button" onClick={() => toggle(mod.id)} style={{
                      display: "flex", alignItems: "flex-start", gap: 10, padding: "10px 12px",
                      borderRadius: 8, cursor: entitled ? "pointer" : "not-allowed", textAlign: "left",
                      border: `2px solid ${on ? T.brand : entitled ? T.border : "var(--op-border-light)"}`,
                      background: on ? T.brandLt : entitled ? T.surface : "var(--op-bg)",
                      transition: "all 140ms", position: "relative",
                      opacity: entitled ? 1 : 0.55 }}>
                      <div style={{ color: on ? T.brand : T.muted, flexShrink: 0, marginTop: 1 }}>
                        <ModuleIcon id={mod.id} size={18} />
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 12, fontWeight: 700, color: on ? T.brandDk : T.textSub }}>{mod.label}</div>
                        <div style={{ fontSize: 11, color: T.muted, marginTop: 2, lineHeight: 1.4 }}>{mod.description}</div>
                        {!entitled && (
                          <div style={{ fontSize: 10, color: "var(--op-warning)", marginTop: 3, fontWeight: 600, display: "flex", alignItems: "center", gap: 4 }}>
                            <svg width="10" height="10" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M18 8h-1V6c0-2.76-2.24-5-5-5S7 3.24 7 6v2H6c-1.1 0-2 .9-2 2v10c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V10c0-1.1-.9-2-2-2zm-6 9c-1.1 0-2-.9-2-2s.9-2 2-2 2 .9 2 2-.9 2-2 2zm3.1-9H8.9V6c0-1.71 1.39-3.1 3.1-3.1 1.71 0 3.1 1.39 3.1 3.1v2z" fill="var(--op-secondary)"/></svg>
                            Upgrade to unlock
                          </div>
                        )}
                        {on && depMissing && (
                          <div style={{ fontSize: 10, color: "var(--op-warning)", marginTop: 3, fontWeight: 600, display: "flex", alignItems: "center", gap: 4 }}>
                            <svg width="10" height="10" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M1 21h22L12 2 1 21zm12-3h-2v-2h2v2zm0-4h-2v-4h2v4z" fill="var(--op-warning)"/></svg>
                            Missing dependencies
                          </div>
                        )}
                      </div>
                      {on && entitled && (
                        <div style={{ position: "absolute", top: 8, right: 8, color: T.brand }}>
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3"><polyline points="20 6 9 17 4 12"/></svg>
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      <StepFooter onBack={onBack} onNext={onNext} nextLabel="Continue" />
    </div>
  );
}

// ── Organization ──────────────────────────────────────────────────────────────

function OrganizationStep({ onNext, onBack }: { onNext: () => void; onBack: () => void }) {
  const qc = useQueryClient();
  const { data: tenant } = useQuery({
    queryKey: ["tenant", "current"],
    queryFn: () => api.get("/api/auth/tenants/current").then(r => r.data) });

  const [form, setForm] = useState({ name: "", timezone: "UTC", currency: "USD", website: "", phone: "", address: "" });

  React.useEffect(() => {
    if (tenant) setForm({
      name: tenant.name ?? "", timezone: tenant.timezone ?? "UTC", currency: tenant.currency ?? "USD",
      website: tenant.website ?? "", phone: tenant.phone ?? "", address: tenant.address ?? "" });
  }, [tenant]);

  const save = useMutation({
    mutationFn: (data: typeof form) => api.patch("/api/auth/tenants/current", data).then(r => r.data),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["tenant"] }); onNext(); },
    onError: () => toast.error("Failed to save organization settings") });

  const currencies = [
    "MAD", "USD", "EUR", "GBP", "AED", "SAR", "QAR", "KWD", "BHD", "OMR",
    "DZD", "TND", "EGP", "LYD", "MRU",
    "SGD", "JPY", "AUD", "CAD", "CHF", "CNY", "INR", "BRL", "ZAR",
  ];
  const timezones = [
    // Morocco & North Africa
    "Africa/Casablanca",
    "Africa/Algiers",
    "Africa/Tunis",
    "Africa/Cairo",
    "Africa/Tripoli",
    "Africa/Nouakchott",
    // Middle East
    "Asia/Dubai",
    "Asia/Riyadh",
    "Asia/Kuwait",
    "Asia/Bahrain",
    "Asia/Qatar",
    "Asia/Muscat",
    "Asia/Beirut",
    "Asia/Amman",
    "Asia/Baghdad",
    // Europe
    "UTC",
    "Europe/London",
    "Europe/Paris",
    "Europe/Berlin",
    "Europe/Madrid",
    "Europe/Rome",
    "Europe/Amsterdam",
    // Americas
    "America/New_York",
    "America/Chicago",
    "America/Denver",
    "America/Los_Angeles",
    "America/Toronto",
    "America/Sao_Paulo",
    // Asia Pacific
    "Asia/Singapore",
    "Asia/Tokyo",
    "Asia/Shanghai",
    "Asia/Kolkata",
    "Australia/Sydney",
  ];

  return (
    <form onSubmit={e => { e.preventDefault(); save.mutate(form); }} style={{ display: "flex", flexDirection: "column", flex: 1 }}>
      <div style={{ display: "flex", flexDirection: "column", gap: "1rem", flex: 1 }}>
        <div style={{ display: "flex", flexDirection: "column", gap: "0.25rem", flex: 1, minWidth: "10rem" }}>
          <label className="op-form-label form-label-required">Organization Name</label>
          <input className="op-input" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} required placeholder="Acme Corporation" />
        </div>
        <div className="grid-2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.875rem" }}>
          <div style={{ display: "flex", flexDirection: "column", gap: "0.25rem", flex: 1, minWidth: "10rem" }}>
            <label className="op-form-label">Default Currency</label>
            <select className="op-input" value={form.currency} onChange={e => setForm(f => ({ ...f, currency: e.target.value }))}>
              {currencies.map(c => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: "0.25rem", flex: 1, minWidth: "10rem" }}>
            <label className="op-form-label">Timezone</label>
            <select className="op-input" value={form.timezone} onChange={e => setForm(f => ({ ...f, timezone: e.target.value }))}>
              {timezones.map(tz => <option key={tz} value={tz}>{tz}</option>)}
            </select>
          </div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: "0.25rem", flex: 1, minWidth: "10rem" }}>
          <label className="op-form-label">Website</label>
          <input className="op-input" type="url" value={form.website} onChange={e => setForm(f => ({ ...f, website: e.target.value }))} placeholder="https://example.com" />
        </div>
        <div className="grid-2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.875rem" }}>
          <div style={{ display: "flex", flexDirection: "column", gap: "0.25rem", flex: 1, minWidth: "10rem" }}>
            <label className="op-form-label">Phone</label>
            <input className="op-input" type="tel" value={form.phone} onChange={e => setForm(f => ({ ...f, phone: e.target.value }))} placeholder="+1 555 000 0000" />
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: "0.25rem", flex: 1, minWidth: "10rem" }}>
            <label className="op-form-label">Address</label>
            <input className="op-input" value={form.address} onChange={e => setForm(f => ({ ...f, address: e.target.value }))} placeholder="123 Main St, City, Country" />
          </div>
        </div>
      </div>
      <StepFooter onBack={onBack} nextLabel={save.isPending ? "Saving…" : "Continue"} nextDisabled={save.isPending} nextType="submit" />
    </form>
  );
}

// ── Questionnaire ─────────────────────────────────────────────────────────────

function QuestionnaireSectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ fontSize: 11, fontWeight: 700, color: T.muted, textTransform: "uppercase", letterSpacing: "0.07em", marginBottom: 8 }}>{children}</div>
  );
}

function QuestionnaireStep({ data, onChange, onNext, onBack }: {
  data: QuestionnaireData;
  onChange: (d: QuestionnaireData) => void;
  onNext: () => void;
  onBack: () => void;
}) {
  const [form, setForm] = useState<QuestionnaireData>(data);
  const [locationInput, setLocationInput] = useState("");
  const [deptInput, setDeptInput] = useState("");

  const update = (patch: Partial<QuestionnaireData>) => {
    const next = { ...form, ...patch };
    setForm(next);
    onChange(next);
  };

  const addLocation = () => { if (!locationInput.trim()) return; update({ locations: [...(form.locations ?? []), locationInput.trim()] }); setLocationInput(""); };
  const addDept     = () => { if (!deptInput.trim()) return; update({ departments: [...(form.departments ?? []), deptInput.trim()] }); setDeptInput(""); };
  const toggleGoal  = (g: string) => { const goals = form.primaryGoals ?? []; update({ primaryGoals: goals.includes(g) ? goals.filter(x => x !== g) : [...goals, g] }); };

  const GOALS      = ["Improve sales efficiency", "Automate finance processes", "Better HR management", "Streamline procurement", "Enhance customer support", "Gain business insights", "Reduce manual work", "Scale operations"];
  const INDUSTRIES = ["Technology", "Manufacturing", "Retail", "Healthcare", "Financial Services", "Professional Services", "Education", "Real Estate", "Other"];
  const TIMELINES  = ["Immediately", "Within 1 month", "1–3 months", "3–6 months", "6+ months"];
  const SIZES      = ["1–10", "11–50", "51–200", "201–500", "501–1000", "1000+"];
  const REVENUES   = ["< $1M", "$1M–$10M", "$10M–$50M", "$50M–$200M", "$200M+"];

  return (
    <div style={{ display: "flex", flexDirection: "column", flex: 1, minHeight: 0 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "1rem" }}>
        <div>
          <h3 style={{ fontSize: 18, fontWeight: 700, color: T.navy, margin: "0 0 4px" }}>Business Profile</h3>
          <p style={{ fontSize: 13, color: T.muted, margin: 0 }}>Help us tailor your experience. All fields are optional.</p>
        </div>
        <Btn variant="neutral" size="sm" onClick={() => { update({ skipped: true }); onNext(); }}>Skip</Btn>
      </div>

      <div style={{ flex: 1, overflowY: "auto", paddingRight: 4, display: "flex", flexDirection: "column", gap: "1.25rem" }}>
        <div>
          <QuestionnaireSectionLabel>Number of Employees</QuestionnaireSectionLabel>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {SIZES.map(s => <PillToggle key={s} label={s} selected={form.companySize === s} onClick={() => update({ companySize: s })} />)}
          </div>
        </div>

        <div>
          <QuestionnaireSectionLabel>Primary Industry</QuestionnaireSectionLabel>
          <select className="op-input" value={form.primaryIndustry ?? ""} onChange={e => update({ primaryIndustry: e.target.value })} style={{ maxWidth: 280 }}>
            <option value="">Select industry…</option>
            {INDUSTRIES.map(i => <option key={i} value={i}>{i}</option>)}
          </select>
        </div>

        <div>
          <QuestionnaireSectionLabel>Annual Revenue</QuestionnaireSectionLabel>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {REVENUES.map(r => <PillToggle key={r} label={r} selected={form.annualRevenue === r} onClick={() => update({ annualRevenue: r })} />)}
          </div>
        </div>

        <div>
          <QuestionnaireSectionLabel>Office Locations</QuestionnaireSectionLabel>
          <div style={{ display: "flex", gap: 8, marginBottom: 8 }}>
            <input className="op-input" value={locationInput} onChange={e => setLocationInput(e.target.value)}
              onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); addLocation(); } }}
              placeholder="e.g. New York, USA" style={{ flex: 1 }} />
            <Btn variant="neutral" size="sm" onClick={addLocation}>Add</Btn>
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {(Array.isArray(form.locations) ? form.locations : []).map((loc, i) => (
              <Chip key={i} label={loc} onRemove={() => update({ locations: (form.locations ?? []).filter((_, idx) => idx !== i) })} />
            ))}
          </div>
        </div>

        <div>
          <QuestionnaireSectionLabel>Departments</QuestionnaireSectionLabel>
          <div style={{ display: "flex", gap: 8, marginBottom: 8 }}>
            <input className="op-input" value={deptInput} onChange={e => setDeptInput(e.target.value)}
              onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); addDept(); } }}
              placeholder="e.g. Engineering, Sales, Finance" style={{ flex: 1 }} />
            <Btn variant="neutral" size="sm" onClick={addDept}>Add</Btn>
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {(Array.isArray(form.departments) ? form.departments : []).map((dept, i) => (
              <Chip key={i} label={dept} onRemove={() => update({ departments: (form.departments ?? []).filter((_, idx) => idx !== i) })} />
            ))}
          </div>
        </div>

        <div>
          <QuestionnaireSectionLabel>Go-Live Timeline</QuestionnaireSectionLabel>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {TIMELINES.map(t => <PillToggle key={t} label={t} selected={form.goLiveTimeline === t} onClick={() => update({ goLiveTimeline: t })} />)}
          </div>
        </div>

        <div>
          <QuestionnaireSectionLabel>Primary Goals (select all that apply)</QuestionnaireSectionLabel>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {GOALS.map(g => <PillToggle key={g} label={g} selected={(form.primaryGoals ?? []).includes(g)} onClick={() => toggleGoal(g)} />)}
          </div>
        </div>
      </div>

      <StepFooter onBack={onBack} onNext={onNext} />
    </div>
  );
}
void QuestionnaireStep;

// ── Branches & Regions ───────────────────────────────────────────────────────

interface WizardBranch {
  id: string;
  name: string;
  slug: string;
  branchType: "branch" | "region" | "division";
  parentBranchId: string | null;
  region: string | null;
  branchCode: string | null;
  isActive: boolean;
  children?: WizardBranch[];
}

const BRANCH_TYPES_WIZ = ["branch", "region", "division"] as const;
const BRANCH_TYPE_COLORS: Record<string, { bg: string; color: string }> = {
  branch:   { bg: "var(--op-accent-lt)", color: "var(--op-accent)" },
  region:   { bg: "var(--op-success-bg)", color: "var(--op-badge-green)" },
  division: { bg: "var(--op-accent-lt)", color: "var(--op-badge-purple)" } };
const emptyBranchForm = { name: "", slug: "", branchType: "branch" as const, parentBranchId: "", region: "", branchCode: "" };

function BranchesStep({ onNext, onBack }: { onNext: () => void; onBack: () => void }) {
  const qc = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(emptyBranchForm);

  const inputSt: React.CSSProperties = {
    width: "100%", padding: "0.375rem 0.625rem", border: `1px solid ${T.borderMd}`,
    borderRadius: 6, fontSize: "0.8125rem", boxSizing: "border-box", fontFamily: "inherit" };

  const { data: tree = [], isLoading } = useQuery<WizardBranch[]>({
    queryKey: ["tenant-branches-tree"],
    queryFn: () => api.get("/api/auth/tenants/branches/tree").then(r => Array.isArray(r.data) ? r.data : []) });

  const { data: allBranches = [] } = useQuery<WizardBranch[]>({
    queryKey: ["tenant-branches"],
    queryFn: () => api.get("/api/auth/tenants/branches").then(r => Array.isArray(r.data) ? r.data : []) });

  const create = useMutation({
    mutationFn: (data: typeof form) => api.post("/api/auth/tenants/branches", {
      ...data,
      parentBranchId: data.parentBranchId || null,
      region: data.region || null,
      branchCode: data.branchCode || null }).then(r => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["tenant-branches"] });
      qc.invalidateQueries({ queryKey: ["tenant-branches-tree"] });
      setShowForm(false);
      setForm(emptyBranchForm);
      toast.success("Branch created");
    },
    onError: () => toast.error("Failed to create branch") });

  const remove = useMutation({
    mutationFn: (id: string) => api.delete(`/api/auth/tenants/branches/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["tenant-branches"] });
      qc.invalidateQueries({ queryKey: ["tenant-branches-tree"] });
    },
    onError: () => toast.error("Failed to delete branch") });

  function renderNode(b: WizardBranch, depth = 0): React.ReactNode {
    const tc = BRANCH_TYPE_COLORS[b.branchType] ?? BRANCH_TYPE_COLORS.branch;
    return (
      <div key={b.id} style={{ marginLeft: depth * 16 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 0", borderBottom: `1px solid ${T.border}` }}>
          <span style={{ flex: 1, fontSize: 13, fontWeight: 600, color: T.navy }}>{b.name}</span>
          <span style={{ fontSize: 11, padding: "1px 7px", borderRadius: 10, background: tc.bg, color: tc.color, fontWeight: 600 }}>{b.branchType}</span>
          {b.region && <span style={{ fontSize: 11, color: T.muted }}>{b.region}</span>}
          <button type="button" onClick={() => { if (confirm(`Delete "${b.name}"?`)) remove.mutate(b.id); }}
            style={{ fontSize: 11, color: "var(--op-badge-red)", background: "none", border: "none", cursor: "pointer", padding: "2px 6px" }}>Remove</button>
        </div>
        {(Array.isArray(b.children) ? b.children : []).map(c => renderNode(c, depth + 1))}
      </div>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", flex: 1, minHeight: 0 }}>
      <div style={{ marginBottom: "1rem" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
          <div>
            <h3 style={{ fontSize: 18, fontWeight: 700, color: T.navy, margin: "0 0 4px" }}>Branches & Regions</h3>
            <p style={{ fontSize: 13, color: T.muted, margin: 0 }}>
              Define your organisation&apos;s offices, regions, or divisions. You can always manage these later in <strong style={{ color: T.textSub }}>Settings → Branches &amp; Regions</strong>.
            </p>
          </div>
          <Btn variant="neutral" size="sm" onClick={onNext}>Skip</Btn>
        </div>
      </div>

      <div style={{ flex: 1, overflowY: "auto", paddingRight: 4 }}>
        {/* Add form */}
        {showForm ? (
          <div style={{ background: T.bg, borderRadius: 8, padding: "1rem", marginBottom: "1rem", border: `1px solid ${T.border}` }}>
            <div className="grid-3" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10, marginBottom: 10 }}>
              <div>
                <label style={{ display: "block", fontSize: 11, fontWeight: 600, color: T.textSub, marginBottom: 3 }}>Name *</label>
                <input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} required placeholder="e.g. New York Office" style={inputSt} />
              </div>
              <div>
                <label style={{ display: "block", fontSize: 11, fontWeight: 600, color: T.textSub, marginBottom: 3 }}>Slug *</label>
                <input value={form.slug} onChange={e => setForm(f => ({ ...f, slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-") }))} required placeholder="e.g. new-york-office" style={inputSt} />
              </div>
              <div>
                <label style={{ display: "block", fontSize: 11, fontWeight: 600, color: T.textSub, marginBottom: 3 }}>Type</label>
                <select value={form.branchType} onChange={e => setForm(f => ({ ...f, branchType: e.target.value as typeof form.branchType }))} style={{ ...inputSt, background: "#fff" }}>
                  {BRANCH_TYPES_WIZ.map(t => <option key={t} value={t}>{t}</option>)}
                </select>
              </div>
            </div>
            <div className="grid-3" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10, marginBottom: 10 }}>
              <div>
                <label style={{ display: "block", fontSize: 11, fontWeight: 600, color: T.textSub, marginBottom: 3 }}>Parent</label>
                <select value={form.parentBranchId} onChange={e => setForm(f => ({ ...f, parentBranchId: e.target.value }))} style={{ ...inputSt, background: "#fff" }}>
                  <option value="">— Root level —</option>
                  {allBranches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
                </select>
              </div>
              <div>
                <label style={{ display: "block", fontSize: 11, fontWeight: 600, color: T.textSub, marginBottom: 3 }}>Country / Region</label>
                <input value={form.region} onChange={e => setForm(f => ({ ...f, region: e.target.value }))} placeholder="e.g. US, France, APAC" style={inputSt} />
              </div>
              <div>
                <label style={{ display: "block", fontSize: 11, fontWeight: 600, color: T.textSub, marginBottom: 3 }}>Branch code</label>
                <input value={form.branchCode} onChange={e => setForm(f => ({ ...f, branchCode: e.target.value }))} placeholder="e.g. NYC-01" style={inputSt} />
              </div>
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <Btn variant="primary" size="sm" disabled={create.isPending || !form.name || !form.slug}
                onClick={() => create.mutate(form)}>
                {create.isPending ? "Creating…" : "Create Branch"}
              </Btn>
              <Btn variant="neutral" size="sm" onClick={() => { setShowForm(false); setForm(emptyBranchForm); }}>Cancel</Btn>
            </div>
          </div>
        ) : (
          <button type="button" onClick={() => setShowForm(true)} style={{
            width: "100%", padding: "10px", borderRadius: 8, border: `2px dashed ${T.border}`,
            background: "none", cursor: "pointer", fontSize: 13, color: T.brand, fontWeight: 600,
            marginBottom: "1rem", display: "flex", alignItems: "center", justifyContent: "center", gap: 6 }}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"/></svg>
            Add Branch / Region
          </button>
        )}

        {/* Tree */}
        {isLoading ? (
          <div style={{ textAlign: "center", color: T.muted, padding: "1rem" }}>Loading…</div>
        ) : tree.length === 0 ? (
          <div style={{ textAlign: "center", color: T.muted, fontSize: 13, padding: "1.5rem", background: T.bg, borderRadius: 8 }}>
            No branches yet — add your first one above, or skip this step.
          </div>
        ) : (
          <div style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: 8, padding: "0.5rem 0.75rem" }}>
            {tree.map(b => renderNode(b))}
          </div>
        )}
      </div>

      <StepFooter onBack={onBack} onNext={onNext} nextLabel="Continue" />
    </div>
  );
}
void BranchesStep;

// ── Import ────────────────────────────────────────────────────────────────────

function ImportStep({ onNext, onBack }: { onNext: () => void; onBack: () => void }) {
  const [uploadStatus, setUploadStatus] = useState<Record<string, "idle" | "uploading" | "success" | "error">>({});
  const [uploadResults, setUploadResults] = useState<Record<string, { created: number; updated: number } | null>>({});
  const fileRefs = React.useRef<Record<string, HTMLInputElement | null>>({});

  const handleFileUpload = useCallback(async (importType: typeof IMPORT_TYPES[0], file: File) => {
    setUploadStatus(s => ({ ...s, [importType.key]: "uploading" }));
    try {
      const text = await file.text();
      const response = await api.post(importType.endpoint, text, { headers: { "Content-Type": "text/csv" } });
      setUploadStatus(s => ({ ...s, [importType.key]: "success" }));
      setUploadResults(r => ({ ...r, [importType.key]: response.data }));
      toast.success(`${importType.label} imported successfully`);
    } catch {
      setUploadStatus(s => ({ ...s, [importType.key]: "error" }));
      toast.error(`Failed to import ${importType.label}`);
    }
  }, []);

  return (
    <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
      <div style={{ marginBottom: "1.25rem" }}>
        <h3 style={{ fontSize: 18, fontWeight: 700, color: T.navy, margin: "0 0 4px" }}>Import Your Data</h3>
        <p style={{ fontSize: 13, color: T.muted, margin: 0 }}>
          Upload CSV files to import your existing data. All imports are optional — you can do this later from{" "}
          <strong style={{ color: T.textSub }}>Settings → Data Import</strong>.
        </p>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 8, flex: 1 }}>
        {IMPORT_TYPES.map(importType => {
          const status = uploadStatus[importType.key] ?? "idle";
          const result = uploadResults[importType.key];
          const isSuccess = status === "success";
          return (
            <div key={importType.key} style={{
              display: "flex", alignItems: "center", gap: 12, padding: "12px 14px",
              borderRadius: 8, border: `1px solid ${isSuccess ? "var(--op-success-bg)" : T.border}`,
              background: isSuccess ? T.successBg : T.surface,
              transition: "all 140ms" }}>
              <div style={{ color: isSuccess ? T.success : T.brand, flexShrink: 0 }}>
                <ModuleIcon id={importType.icon} size={22} />
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 13, fontWeight: 600, color: T.textSub }}>{importType.label}</div>
                <div style={{ fontSize: 11, color: T.muted }}>{importType.description}</div>
                {isSuccess && result && (
                  <div style={{ fontSize: 11, color: T.success, marginTop: 2, fontWeight: 600, display: "flex", alignItems: "center", gap: 4 }}>
                    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z" fill="currentColor"/></svg>
                    {result.created} created, {result.updated} updated
                  </div>
                )}
                {status === "error" && (
                  <div style={{ fontSize: 11, color: T.danger, marginTop: 2 }}>Upload failed. Check your CSV format.</div>
                )}
              </div>
              <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
                <Btn variant="neutral" size="sm" onClick={() => downloadCsvTemplate(importType.key as CsvTemplateKey)}>
                  ↓ Template
                </Btn>
                <input
                  ref={el => { fileRefs.current[importType.key] = el; }}
                  type="file" accept=".csv" style={{ display: "none" }}
                  onChange={e => { const f = e.target.files?.[0]; if (f) handleFileUpload(importType, f); }}
                />
                <button type="button"
                  onClick={() => fileRefs.current[importType.key]?.click()}
                  disabled={status === "uploading"}
                  style={{
                    height: 30, padding: "0 12px", borderRadius: 6, border: "none",
                    background: isSuccess ? T.success : T.brand,
                    color: "#fff", fontSize: 12, fontWeight: 700,
                    cursor: status === "uploading" ? "not-allowed" : "pointer",
                    opacity: status === "uploading" ? 0.7 : 1 }}>
                  {status === "uploading" ? "Uploading…" : isSuccess ? "Imported" : "Upload CSV"}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      <StepFooter onBack={onBack} onNext={onNext} />
    </div>
  );
}
void ImportStep;

// ── Complete ──────────────────────────────────────────────────────────────────

function CompleteStep({ selectedModules, onFinish, isFinishing, subscriptionConfirmed }: {
  selectedModules: string[];
  onFinish: () => void;
  isFinishing: boolean;
  subscriptionConfirmed: boolean;
}) {
  // Group selected modules by their group for a clean summary
  const byGroup = MODULE_GROUPS.map(group => ({
    group,
    mods: AVAILABLE_MODULES.filter(m => m.group === group && selectedModules.includes(m.id)) })).filter(g => g.mods.length > 0);

  return (
    <div style={{ display: "flex", flexDirection: "column", flex: 1, alignItems: "center", textAlign: "center" }}>
      <div style={{
        width: 68, height: 68, borderRadius: "50%", marginBottom: "1.25rem",
        background: T.success,
        display: "flex", alignItems: "center", justifyContent: "center" }}>
        <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5">
          <polyline points="20 6 9 17 4 12"/>
        </svg>
      </div>

      <h2 style={{ fontSize: 24, fontWeight: 800, color: T.navy, margin: "0 0 0.5rem", letterSpacing: "-0.02em" }}>
        You&apos;re all set!
      </h2>
      <p style={{ fontSize: 13, color: T.muted, maxWidth: 400, margin: "0 auto 1.5rem", lineHeight: 1.65 }}>
        Your platform is configured and ready to use.
        {selectedModules.length > 0
          ? <> You&apos;ve enabled <strong style={{ color: T.textSub }}>{selectedModules.length} module{selectedModules.length !== 1 ? "s" : ""}</strong>.</>
          : " You can enable modules anytime from Settings."}
      </p>

      {/* Selected modules grouped */}
      {byGroup.length > 0 && (
        <div style={{ width: "100%", maxWidth: 520, marginBottom: "1.5rem", textAlign: "left" }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: T.muted, textTransform: "uppercase", letterSpacing: "0.07em", marginBottom: 10 }}>
            Enabled Modules
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {byGroup.map(({ group, mods }) => (
              <div key={group} style={{
                padding: "10px 14px", borderRadius: 8,
                border: `1px solid ${T.border}`, background: T.surface }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: T.muted, textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 8 }}>
                  {group}
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                  {mods.map(mod => (
                    <span key={mod.id} style={{
                      display: "inline-flex", alignItems: "center", gap: 5,
                      padding: "3px 10px", borderRadius: 20,
                      background: T.brandLt, color: T.brandDk,
                      fontSize: 12, fontWeight: 600 }}>
                      <span style={{ color: T.brand }}><ModuleIcon id={mod.id} size={13} /></span>
                      {mod.label}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Next steps */}
      <div style={{ display: "flex", flexDirection: "column", gap: 8, maxWidth: 340, width: "100%", marginBottom: "1.75rem" }}>
        {[
          { icon: "projects", text: "Explore your dashboard" },
          { icon: "crm", text: "Invite your team members" },
          { icon: "developer", text: "Configure additional settings" },
        ].map(item => (
          <div key={item.text} style={{
            display: "flex", alignItems: "center", gap: 10, padding: "9px 14px",
            borderRadius: 8, background: T.bg, border: `1px solid ${T.border}`, textAlign: "left" }}>
            <span style={{ color: T.brand }}><ModuleIcon id={item.icon} size={16} /></span>
            <span style={{ fontSize: 13, color: T.textSub, fontWeight: 500 }}>{item.text}</span>
          </div>
        ))}
      </div>

      <button onClick={onFinish} disabled={isFinishing || !subscriptionConfirmed} style={{
        padding: "0.75rem 2.5rem", borderRadius: 8, border: "none",
        cursor: isFinishing || !subscriptionConfirmed ? "not-allowed" : "pointer",
        background: T.brand,
        color: "#fff", fontSize: 14, fontWeight: 700,
        opacity: isFinishing || !subscriptionConfirmed ? 0.5 : 1 }}>
        {isFinishing ? "Finishing…" : "Go to Dashboard →"}
      </button>
      {!subscriptionConfirmed && (
        <div style={{ fontSize: 12, color: T.muted, marginTop: 8 }}>
          Complete the Plan &amp; Billing step to activate your account.
        </div>
      )}
    </div>
  );
}
void CompleteStep;

// ── Main Wizard ───────────────────────────────────────────────────────────────

const STORAGE_KEY = (tenantId: string) => `onboarding_progress_${tenantId}`;

export default function OnboardingWizard() {
  const navigate = useNavigate();
  const qc = useQueryClient();

  const [currentStep, setCurrentStep] = useState(0);
  const [completedSteps, setCompletedSteps] = useState<string[]>([]);
  const [selectedModules, setSelectedModules] = useState<string[]>([]);
  const [selectedTier, setSelectedTier] = useState<"free" | "paid">("free");
  const [domainMode, setDomainMode] = useState<"custom" | "subdomain">("subdomain");
  const [customDomain, setCustomDomain] = useState<string>("");
  const [selectedIndustry, setSelectedIndustry] = useState<string>("");
  const [questionnaire, setQuestionnaire] = useState<QuestionnaireData>({});
  const [hydrated, setHydrated] = useState(false);

  const selectedModulesRef  = React.useRef(selectedModules);
  const questionnaireRef    = React.useRef(questionnaire);
  const completedStepsRef   = React.useRef(completedSteps);
  const selectedIndustryRef = React.useRef(selectedIndustry);
  React.useEffect(() => { selectedModulesRef.current = selectedModules; }, [selectedModules]);
  React.useEffect(() => { questionnaireRef.current = questionnaire; }, [questionnaire]);
  React.useEffect(() => { completedStepsRef.current = completedSteps; }, [completedSteps]);
  React.useEffect(() => { selectedIndustryRef.current = selectedIndustry; }, [selectedIndustry]);

  const { data: onboardingData } = useQuery({
    queryKey: ["onboarding"],
    queryFn: () => api.get("/api/auth/tenants/onboarding").then(r => r.data as { onboardingStatus: string; onboardingData: OnboardingData; tenantId?: string }) });

  const tenantId = (onboardingData as { tenantId?: string } | undefined)?.tenantId ?? "default";

  // ── localStorage hydration ──────────────────────────────────────────────────
  React.useEffect(() => {
    if (!onboardingData || hydrated) return;
    const d = onboardingData.onboardingData;

    // Try localStorage first
    let localData: Partial<OnboardingData> | null = null;
    try {
      const raw = localStorage.getItem(STORAGE_KEY(tenantId));
      if (raw) localData = JSON.parse(raw) as Partial<OnboardingData>;
    } catch { /* ignore */ }

    // API takes precedence
    const safeCompleted = Array.isArray(d?.completedSteps) ? d.completedSteps : (Array.isArray(localData?.completedSteps) ? localData!.completedSteps! : []);
    const safeModules   = Array.isArray(d?.selectedModules) ? d.selectedModules : (Array.isArray(localData?.selectedModules) ? localData!.selectedModules! : []);
    const safeIndustry  = d?.selectedIndustry ?? localData?.selectedIndustry ?? "";
    const safeTier = (d?.selectedTier ?? localData?.selectedTier ?? "free") as "free" | "paid";
    const safeDomainMode = (d?.domainMode ?? localData?.domainMode ?? "subdomain") as "custom" | "subdomain";
    const safeCustomDomain = d?.customDomain ?? localData?.customDomain ?? "";
    const safeQ         = (d?.questionnaire && Object.keys(d.questionnaire).length > 0) ? d.questionnaire : (localData?.questionnaire ?? {});

    if (safeCompleted.length) setCompletedSteps(safeCompleted);
    if (safeModules.length)   setSelectedModules(safeModules);
    if (safeIndustry)         setSelectedIndustry(safeIndustry);
    setSelectedTier(safeTier);
    setDomainMode(safeDomainMode);
    setCustomDomain(safeCustomDomain);
    if (Object.keys(safeQ).length > 0) setQuestionnaire(safeQ);
    if (safeCompleted.length) {
      const lastIdx = STEPS.findIndex(s => s.id === safeCompleted[safeCompleted.length - 1]);
      if (lastIdx >= 0 && lastIdx < STEPS.length - 1) setCurrentStep(lastIdx + 1);
    }
    setHydrated(true);
  }, [onboardingData, hydrated, tenantId]);

  const saveProgress = useMutation({
    mutationFn: (payload: { status?: "pending" | "in_progress" | "completed"; completedSteps?: string[]; selectedModules?: string[]; questionnaire?: QuestionnaireData; selectedIndustry?: string; selectedTier?: "free" | "paid"; domainMode?: "custom" | "subdomain"; customDomain?: string }) =>
      api.patch("/api/auth/tenants/onboarding", payload).then(r => r.data),
    onError: () => toast.error("Failed to save progress") });

  // Persist to localStorage on every meaningful state change
  const persistToLocalStorage = useCallback((patch: { completedSteps?: string[]; selectedModules?: string[]; selectedIndustry?: string; questionnaire?: QuestionnaireData; selectedTier?: "free" | "paid"; domainMode?: "custom" | "subdomain"; customDomain?: string }) => {
    try {
      const existing = (() => { try { const r = localStorage.getItem(STORAGE_KEY(tenantId)); return r ? JSON.parse(r) : {}; } catch { return {}; } })();
      localStorage.setItem(STORAGE_KEY(tenantId), JSON.stringify({ ...existing, ...patch }));
    } catch { /* ignore */ }
  }, [tenantId]);

  const markStepComplete = useCallback((stepId: string) => {
    const prev = completedStepsRef.current;
    const next = prev.includes(stepId) ? prev : [...prev, stepId];
    setCompletedSteps(next);
    persistToLocalStorage({ completedSteps: next, selectedModules: selectedModulesRef.current, selectedIndustry: selectedIndustryRef.current, questionnaire: questionnaireRef.current });
    saveProgress.mutate({ status: "in_progress", completedSteps: next, selectedModules: selectedModulesRef.current, questionnaire: questionnaireRef.current });
  }, [saveProgress, persistToLocalStorage]);

  const goNext = useCallback(() => {
    const stepId = STEPS[currentStep]?.id;
    if (stepId) markStepComplete(stepId);
    setCurrentStep(s => Math.min(s + 1, STEPS.length - 1));
  }, [currentStep, markStepComplete]);

  const goBack = useCallback(() => setCurrentStep(s => Math.max(s - 1, 0)), []);

  const finish = useCallback(async () => {
    const finalModules  = selectedModulesRef.current;
    const finalIndustry = selectedIndustryRef.current;
    await saveProgress.mutateAsync({
      status: "completed",
      completedSteps: STEPS.map(s => s.id),
      selectedModules: finalModules,
      questionnaire: questionnaireRef.current,
      selectedIndustry: finalIndustry });
    // Remove localStorage key on completion
    try { localStorage.removeItem(STORAGE_KEY(tenantId)); } catch { /* ignore */ }
    qc.setQueryData(["onboarding"], {
      onboardingStatus: "completed",
      onboardingData: {
        completedSteps: STEPS.map(s => s.id),
        selectedModules: finalModules,
        questionnaire: questionnaireRef.current,
        selectedIndustry: finalIndustry } });
    qc.invalidateQueries({ queryKey: ["tenant"] });
    qc.invalidateQueries({ queryKey: ["nav", "registry"] });
    try { localStorage.removeItem("shell:nav:registry:cache"); } catch { /* ignore */ }
    toast.success("Onboarding complete! Welcome to your platform.");
    // Redirect to the main app — use window.location to cross subdomains
    const baseDomain = (window as unknown as { __ENV__?: { BASE_DOMAIN?: string } }).__ENV__?.BASE_DOMAIN;
    if (baseDomain) {
      window.location.href = `https://app.${baseDomain}`;
    } else {
      navigate("/");
    }
  }, [saveProgress, qc, navigate, tenantId]);

  const stepId = STEPS[currentStep]?.id;
  const pct    = Math.round((currentStep / (STEPS.length - 1)) * 100);

  return (
    <div style={{
      minHeight: "100vh",
      background: "var(--op-gray-50)",
      display: "flex",
      fontFamily: '"Salesforce Sans","Inter",system-ui,sans-serif' }}>
      {/* ── Left sidebar — fixed, full height ── */}
      <div style={{
        width: 260, flexShrink: 0,
        background: "var(--op-brand)",
        padding: "2rem 1.75rem",
        display: "flex", flexDirection: "column",
        position: "sticky", top: 0, height: "100vh", overflowY: "auto" }}>
        {/* Logo / brand */}
        <div style={{ marginBottom: "2rem" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 6 }}>
            <div style={{
              width: 34, height: 34, borderRadius: 10,
              overflow: "hidden",
              flexShrink: 0 }}>
              <img src="/icon.png" alt="Opseron" style={{ width: "100%", height: "100%", objectFit: "contain" }} onError={e => { (e.target as HTMLImageElement).style.display = "none"; }} />
            </div>
            <div>
              <div style={{ color: "#fff", fontSize: 14, fontWeight: 800, letterSpacing: "-0.01em" }}>Opseron</div>
              <div style={{ color: "rgba(255,255,255,0.5)", fontSize: 11 }}>Setup Wizard</div>
            </div>
          </div>
        </div>

        {/* Progress bar */}
        <div style={{ marginBottom: "1.75rem" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
            <span style={{ fontSize: 11, color: "rgba(255,255,255,0.5)", fontWeight: 600 }}>Progress</span>
            <span style={{ fontSize: 11, color: "rgba(255,255,255,0.7)", fontWeight: 700 }}>{pct}%</span>
          </div>
          <div style={{ height: 4, borderRadius: 2, background: "rgba(255,255,255,0.12)", overflow: "hidden" }}>
            <div style={{
              height: "100%", borderRadius: 2,
              background: "var(--op-accent)",
              width: `${pct}%`, transition: "width 0.4s ease" }} />
          </div>
        </div>

        {/* Step list */}
        <StepIndicator steps={STEPS} currentStep={currentStep} completedSteps={completedSteps} />

        {/* Footer hint */}
        <div style={{ marginTop: "auto", paddingTop: "1.5rem", borderTop: "1px solid rgba(255,255,255,0.08)" }}>
          <p style={{ fontSize: 11, color: "rgba(255,255,255,0.35)", lineHeight: 1.7, margin: 0 }}>
            You can revisit this wizard anytime from{" "}
            <span style={{ color: "rgba(255,255,255,0.55)", fontWeight: 600 }}>Settings → Organization</span>.
          </p>
        </div>
      </div>

      {/* ── Main content area ── */}
      <div style={{ flex: 1, display: "flex", flexDirection: "column", minHeight: "100vh" }}>
        {/* Top bar */}
        <div style={{
          height: 56, flexShrink: 0,
          background: "#fff",
          borderBottom: `1px solid ${T.border}`,
          display: "flex", alignItems: "center", justifyContent: "space-between",
          padding: "0 2rem" }}>
          <div>
            <span style={{ fontSize: 13, fontWeight: 700, color: T.navy }}>
              {STEPS[currentStep]?.title}
            </span>
            <span style={{ fontSize: 12, color: T.muted, marginLeft: 10 }}>
              Step {currentStep + 1} of {STEPS.length}
            </span>
          </div>
          {stepId !== "ready" && (
            <button
              type="button"
              onClick={() => navigate("/")}
              style={{
                display: "flex", alignItems: "center", gap: 6,
                background: "none", border: `1px solid ${T.border}`,
                borderRadius: 8, padding: "6px 14px",
                fontSize: 12, fontWeight: 600, color: T.muted,
                cursor: "pointer", transition: "all 140ms" }}
              onMouseEnter={e => { e.currentTarget.style.background = T.bg; e.currentTarget.style.color = T.textSub; }}
              onMouseLeave={e => { e.currentTarget.style.background = "none"; e.currentTarget.style.color = T.muted; }}
            >
              <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                <path d="M1 1l8 8M9 1L1 9" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
              </svg>
              Skip setup
            </button>
          )}
        </div>

        {/* Step content */}
        <div style={{
          flex: 1,
          padding: "2.5rem 3rem",
          maxWidth: 860,
          width: "100%",
          margin: "0 auto",
          display: "flex", flexDirection: "column" }}>
          {/* Step heading */}
          <div style={{ marginBottom: "2rem" }}>
            <h2 style={{ fontSize: 24, fontWeight: 800, color: T.navy, margin: "0 0 6px", letterSpacing: "-0.02em" }}>
              {STEPS[currentStep]?.title}
            </h2>
            <p style={{ fontSize: 14, color: T.muted, margin: 0 }}>
              {STEPS[currentStep]?.subtitle}
            </p>
          </div>

          {/* Step body */}
          <div style={{ flex: 1, display: "flex", flexDirection: "column" }}>
            {stepId === "industry"    && (
              <IndustryStep
                selected={selectedIndustry}
                onChange={(ind, defaultMods) => {
                  setSelectedIndustry(ind);
                  selectedIndustryRef.current = ind;
                  // Auto-populate module selection from the pack's default modules
                  // (user can still change them in the Modules step)
                  if (selectedModules.length === 0) {
                    setSelectedModules(defaultMods);
                    selectedModulesRef.current = defaultMods;
                  }
                  persistToLocalStorage({ selectedIndustry: ind });
                }}
                onNext={goNext}
              />
            )}
            {stepId === "plan"        && (
              <PlanBillingStep
                selectedModules={selectedModules}
                selectedTier={selectedTier}
                selectedDomainMode={domainMode}
                customDomain={customDomain}
                onSelectionChange={(next) => {
                  setSelectedTier(next.tier);
                  setDomainMode(next.domainMode);
                  setCustomDomain(next.customDomain);
                  saveProgress.mutate({
                    selectedTier: next.tier,
                    domainMode: next.domainMode,
                    customDomain: next.customDomain });
                  persistToLocalStorage({
                    selectedTier: next.tier,
                    domainMode: next.domainMode,
                    customDomain: next.customDomain });
                }}
                onNext={() => {
                  qc.invalidateQueries({ queryKey: ["billing-subscription"] });
                  goNext();
                }}
                onBack={goBack}
              />
            )}
            {stepId === "profile"     && <OrganizationStep onNext={goNext} onBack={goBack} />}
            {stepId === "team"        && <TeamInvitesStep onNext={goNext} onBack={goBack} />}
            {stepId === "modules"     && (
              <ModulesStep
                selected={selectedModules}
                onChange={mods => {
                  setSelectedModules(mods);
                  selectedModulesRef.current = mods;
                  saveProgress.mutate({ selectedModules: mods });
                  persistToLocalStorage({ selectedModules: mods });
                }}
                onNext={goNext}
                onBack={goBack}
                planEntitlements={null}
              />
            )}
            {stepId === "workspace-mode" && <WorkspaceModeStep onNext={goNext} onBack={goBack} />}
            {stepId === "pack-apply"  && (
              <PackApplyStep
                selectedIndustry={selectedIndustry}
                onNext={goNext}
                onBack={goBack}
              />
            )}
            {stepId === "ready"       && (
              <ReadyStep
                selectedIndustry={selectedIndustry}
                onFinish={finish}
                isFinishing={saveProgress.isPending}
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}