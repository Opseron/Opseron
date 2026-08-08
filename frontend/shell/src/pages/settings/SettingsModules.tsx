/**
 * SettingsModules — Module management page at /settings/modules.
 * Allows tenant admins to enable/disable modules post-onboarding,
 * subject to their plan entitlements.
 * Requirements: 6.7, 6.8, 6.9, 23.3
 */
import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSelectedModules } from "@shared/hooks/useSelectedModules";
import api from "@shared/lib/apiClient";
import { Plan } from "../onboarding/PlanBillingStep";

// ── All available modules ─────────────────────────────────────────────────────

interface ModuleDefinition {
  id: string;
  label: string;
  description: string;
  icon: string;
}

const ALL_MODULES: ModuleDefinition[] = [
  { id: "leads",       label: "Leads & CRM",      description: "Pipeline, opportunities, and lead scoring",       icon: "leads" },
  { id: "quotations",  label: "Quotations",        description: "CPQ, approvals, and e-signature",                icon: "quotations" },
  { id: "crm",         label: "CRM",               description: "Accounts, contacts, and relationships",          icon: "crm" },
  { id: "projects",    label: "Projects",          description: "Gantt, resource planning, and time tracking",    icon: "projects" },
  { id: "tickets",     label: "Support Tickets",   description: "SLA management and customer support",            icon: "tickets" },
  { id: "knowledge",   label: "Knowledge Base",    description: "Articles, FAQs, and documentation",              icon: "knowledge" },
  { id: "finance",     label: "Finance",           description: "GL, AP/AR, budgets, and bank reconciliation",    icon: "finance" },
  { id: "hr",          label: "HR",                description: "Employees, payroll, and leave management",       icon: "hr" },
  { id: "procurement", label: "Procurement",       description: "Purchase orders, vendors, and 3-way match",      icon: "procurement" },
  { id: "mrp",         label: "Manufacturing",     description: "Work orders, BOM, and capacity planning",        icon: "mrp" },
  { id: "marketing",   label: "Marketing",         description: "Campaigns, email builder, and automation",       icon: "marketing" },
  { id: "commerce",    label: "Commerce",          description: "Subscriptions, MRR, and revenue recognition",    icon: "commerce" },
  { id: "catalog",     label: "Product Catalog",   description: "SKUs, pricing, and product configuration",       icon: "catalog" },
  { id: "service",     label: "Field Service",     description: "Service orders, dispatch, and maintenance",      icon: "service" },
  { id: "compliance",  label: "Compliance",        description: "DSAR, risk assessments, and audit log",          icon: "compliance" },
  { id: "developer",   label: "Developer",         description: "API keys, webhooks, and integrations",           icon: "developer" },
  { id: "presales",    label: "Presales",          description: "Engagements, demos, and technical assessments",  icon: "leads" },
  { id: "vendors",     label: "Vendors",           description: "Vendor management, RFQ, and contracts",          icon: "vendors" },
  { id: "reports",     label: "Reports & Analytics", description: "Dashboards, custom reports, and data export",  icon: "reports" },
  { id: "config",      label: "Configuration",     description: "Custom fields, workflows, and system settings",  icon: "config" },
];

// Module dependencies - when enabling a module, its dependencies must also be enabled
// When disabling a module, any modules that depend on it should also be disabled
const MODULE_DEPENDENCIES: Record<string, { needs: string[]; label: string }> = {
  quotations: { needs: ["leads"], label: "Quotations requires Leads & CRM" },
  commerce: { needs: ["finance"], label: "Commerce requires Finance" },
  service: { needs: ["tickets"], label: "Field Service requires Support Tickets" },
  knowledge: { needs: ["tickets"], label: "Knowledge Base works best with Support Tickets" },
  mrp: { needs: ["catalog", "procurement"], label: "Manufacturing requires Product Catalog & Procurement" },
  marketing: { needs: ["crm"], label: "Marketing works best with CRM" },
};

// Reverse dependencies - modules that depend on this module
const MODULE_REVERSE_DEPENDENCIES: Record<string, string[]> = {
  leads: ["quotations"],
  finance: ["commerce"],
  tickets: ["service", "knowledge"],
  catalog: ["mrp"],
  procurement: ["mrp"],
  crm: ["marketing"],
};

// ── Component ─────────────────────────────────────────────────────────────────

export default function SettingsModules() {
  const queryClient = useQueryClient();
  const { data: selectedModules, isLoading: modulesLoading } = useSelectedModules();

  // Local toggle state — initialised from selectedModules once loaded
  const [localModules, setLocalModules] = useState<string[] | null>(null);
  const [dirty, setDirty] = useState(false);

  // Sync from server when data arrives (only if not dirty)
  const serverModules = selectedModules ?? null;
  const enabled = new Set<string>(localModules ?? serverModules ?? []);

  const setEnabled = (updater: (prev: Set<string>) => Set<string>) => {
    const next = updater(enabled);
    setLocalModules(Array.from(next));
    setDirty(true);
  };

  const resetToServer = () => {
    setLocalModules(null);
    setDirty(false);
  };

  // Fetch current plan to know entitlements
  const { data: subscription } = useQuery({
    queryKey: ["billing-subscription"],
    queryFn: () =>
      api.get("/api/auth/billing/subscription").then(r => r.data).catch(() => null) });

  // Fetch all plans to resolve entitlements for the current plan
  const { data: plans } = useQuery<Plan[]>({
    queryKey: ["billing-plans"],
    queryFn: () =>
      api
        .get("/api/auth/billing/plans")
        .then((r) => {
          const payload = r.data as unknown;
          const candidate = (payload as { plans?: Plan[] })?.plans ?? payload;
          return Array.isArray(candidate) ? (candidate as Plan[]) : [];
        })
        .catch(() => [] as Plan[]),
    initialData: [] as Plan[] });

  const safePlans = Array.isArray(plans) ? plans : [];
  const currentPlan = safePlans.find(p => p.id === subscription?.planId) ?? null;
  const entitlements: string[] = Array.isArray(currentPlan?.moduleEntitlements) ? currentPlan.moduleEntitlements : ALL_MODULES.map(m => m.id);

  // Save mutation
  const saveMutation = useMutation({
    mutationFn: (modules: string[]) =>
      api.patch("/api/auth/tenants/onboarding", { selectedModules: modules }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["onboarding"] });
      resetToServer();
    } });

const handleToggle = (moduleId: string) => {
    if (!entitlements.includes(moduleId)) return; // blocked by plan
    setEnabled(prev => {
      const next = new Set(prev);
      const isEnabling = !next.has(moduleId);

      if (isEnabling) {
        // When enabling, auto-enable dependencies
        const deps = MODULE_DEPENDENCIES[moduleId];
        if (deps) {
          for (const dep of deps.needs) {
            if (entitlements.includes(dep)) {
              next.add(dep);
            }
          }
        }
        next.add(moduleId);
      } else {
        // When disabling, also disable any modules that depend on this one
        const reverseDeps = MODULE_REVERSE_DEPENDENCIES[moduleId] || [];
        for (const revDep of reverseDeps) {
          next.delete(revDep);
        }
        next.delete(moduleId);
      }
      return next;
    });
    setDirty(true);
  };

  const handleSave = () => {
    saveMutation.mutate(Array.from(enabled));
  };

  const handleReset = () => {
    resetToServer();
  };

  if (modulesLoading) {
    return (
      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", padding: "3rem" }}>
        <div className="op-spinner" />
      </div>
    );
  }

  const planName = currentPlan?.name ?? "Enterprise";
  const entitlementCount = currentPlan ? entitlements.length : ALL_MODULES.length;

  return (
    <div style={{ display: "grid", gap: "1.25rem", maxWidth: "52rem" }}>

      {/* Plan summary banner */}
      <div style={{
        padding: "1rem 1.25rem",
        background: "var(--op-accent-lt)",
        border: "1px solid var(--op-info-bg)",
        borderRadius: "10px",
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: "1rem",
        flexWrap: "wrap" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
          <div style={{
            width: 36, height: 36, borderRadius: "50%",
            background: "var(--op-accent)", display: "flex", alignItems: "center", justifyContent: "center",
            flexShrink: 0 }}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2">
              <rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/>
              <rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>
            </svg>
          </div>
          <div>
            <div style={{ fontSize: "0.875rem", fontWeight: 700, color: "var(--op-text)" }}>
              {planName} Plan
            </div>
            <div style={{ fontSize: "0.75rem", color: "var(--op-info)" }}>
              {entitlementCount === ALL_MODULES.length
                ? "All modules included"
                : `${entitlementCount} module${entitlementCount !== 1 ? "s" : ""} included`}
              {" · "}
              {enabled.size} currently active
            </div>
          </div>
        </div>
        <a
          href="/settings/billing"
          style={{
            fontSize: "0.8125rem", fontWeight: 600, color: "var(--op-accent)",
            textDecoration: "none", padding: "0.375rem 0.875rem",
            border: "1px solid var(--op-accent)", borderRadius: "6px",
            background: "#fff" }}
        >
          Manage Plan
        </a>
      </div>

      {/* Module grid */}
      <div className="op-section-card">
        <div className="op-section-card__header">
          <h3 className="op-section-card__title">Available Modules</h3>
          <span style={{ fontSize: "0.75rem", color: "var(--op-muted)" }}>
            Toggle modules on or off for your organisation
          </span>
        </div>
        <div style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))",
          gap: "0.75rem",
          padding: "1.25rem" }}>
          {ALL_MODULES.map(mod => {
            const isEntitled = entitlements.includes(mod.id);
            const isEnabled = enabled.has(mod.id);

            return (
              <ModuleCard
                key={mod.id}
                mod={mod}
                isEnabled={isEnabled}
                isEntitled={isEntitled}
                onToggle={() => handleToggle(mod.id)}
              />
            );
          })}
        </div>
      </div>

      {/* Save bar */}
      {dirty && (
        <div style={{
          position: "sticky", bottom: "1.5rem",
          display: "flex", alignItems: "center", justifyContent: "flex-end", gap: "0.75rem",
          padding: "0.875rem 1.25rem",
          background: "#fff",
          border: "1px solid var(--op-border)",
          borderRadius: "10px",
          boxShadow: "0 4px 16px rgba(0,0,0,0.12)" }}>
          <span style={{ fontSize: "0.8125rem", color: "var(--op-muted)", marginRight: "auto" }}>
            You have unsaved changes
          </span>
          <button
            type="button"
            onClick={handleReset}
            disabled={saveMutation.isPending}
            style={{
              padding: "0.5rem 1rem", borderRadius: "6px",
              border: "1px solid var(--op-border)", background: "#fff",
              fontSize: "0.8125rem", fontWeight: 600, color: "var(--op-gray-700)",
              cursor: "pointer" }}
          >
            Discard
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saveMutation.isPending}
            style={{
              padding: "0.5rem 1.25rem", borderRadius: "6px",
              border: "none", background: "var(--op-accent)",
              fontSize: "0.8125rem", fontWeight: 600, color: "#fff",
              cursor: saveMutation.isPending ? "not-allowed" : "pointer",
              opacity: saveMutation.isPending ? 0.7 : 1,
              display: "flex", alignItems: "center", gap: "0.5rem" }}
          >
            {saveMutation.isPending && <span className="op-spinner" style={{ width: 14, height: 14 }} />}
            Save Changes
          </button>
        </div>
      )}

      {/* Error feedback */}
      {saveMutation.isError && (
        <div style={{
          padding: "0.75rem 1rem", borderRadius: "8px",
          background: "var(--op-danger-bg)", border: "1px solid var(--op-danger-bg)",
          fontSize: "0.8125rem", color: "var(--op-danger)" }}>
          Failed to save changes. Please try again.
        </div>
      )}
    </div>
  );
}

// ── ModuleCard ────────────────────────────────────────────────────────────────

const MODULE_SVG_PATHS: Record<string, string> = {
  leads:       "M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z",
  quotations:  "M14 2H6c-1.1 0-2 .9-2 2v16c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V8l-6-6zm-1 7V3.5L18.5 9H13z",
  crm:         "M16 11c1.66 0 2.99-1.34 2.99-3S17.66 5 16 5c-1.66 0-3 1.34-3 3s1.34 3 3 3zm-8 0c1.66 0 2.99-1.34 2.99-3S9.66 5 8 5C6.34 5 5 6.34 5 8s1.34 3 3 3zm0 2c-2.33 0-7 1.17-7 3.5V19h14v-2.5c0-2.33-4.67-3.5-7-3.5zm8 0c-.29 0-.62.02-.97.05 1.16.84 1.97 1.97 1.97 3.45V19h6v-2.5c0-2.33-4.67-3.5-7-3.5z",
  projects:    "M19 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zM9 17H7v-7h2v7zm4 0h-2V7h2v10zm4 0h-2v-4h2v4z",
  tickets:     "M20 12c0-1.1.9-2 2-2V6c0-1.1-.9-2-2-2H4c-1.1 0-1.99.9-1.99 2v4c1.1 0 1.99.9 1.99 2s-.89 2-2 2v4c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2v-4c-1.1 0-2-.9-2-2z",
  knowledge:   "M21 5c-1.11-.35-2.33-.5-3.5-.5-1.95 0-4.05.4-5.5 1.5-1.45-1.1-3.55-1.5-5.5-1.5S2.45 4.9 1 6v14.65c0 .25.25.5.5.5.1 0 .15-.05.25-.05C3.1 20.45 5.05 20 6.5 20c1.95 0 4.05.4 5.5 1.5 1.35-.85 3.8-1.5 5.5-1.5 1.65 0 3.35.3 4.75 1.05.1.05.15.05.25.05.25 0 .5-.25.5-.5V6c-.6-.45-1.25-.75-2-1z",
  finance:     "M11.8 10.9c-2.27-.59-3-1.2-3-2.15 0-1.09 1.01-1.85 2.7-1.85 1.78 0 2.44.85 2.5 2.1h2.21c-.07-1.72-1.12-3.3-3.21-3.81V3h-3v2.16c-1.94.42-3.5 1.68-3.5 3.61 0 2.31 1.91 3.46 4.7 4.13 2.5.6 3 1.48 3 2.41 0 .69-.49 1.79-2.7 1.79-2.06 0-2.87-.92-2.98-2.1h-2.2c.12 2.19 1.76 3.42 3.68 3.83V21h3v-2.15c1.95-.37 3.5-1.5 3.5-3.55 0-2.84-2.43-3.81-4.7-4.4z",
  hr:          "M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z",
  procurement: "M7 18c-1.1 0-1.99.9-1.99 2S5.9 22 7 22s2-.9 2-2-.9-2-2-2zM1 2v2h2l3.6 7.59-1.35 2.45c-.16.28-.25.61-.25.96C5 16.1 6.1 17 7 17h12v-2H7.42c-.14 0-.25-.11-.25-.25l.03-.12.9-1.63H19c.75 0 1.41-.41 1.75-1.03l3.58-6.49A1 1 0 0 0 23.45 4H5.21l-.94-2H1z",
  mrp:         "M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58c.18-.14.23-.41.12-.61l-1.92-3.32c-.12-.22-.37-.29-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54c-.04-.24-.24-.41-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96c-.22-.08-.47 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58c-.18.14-.23.41-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58zM12 15.6c-1.98 0-3.6-1.62-3.6-3.6s1.62-3.6 3.6-3.6 3.6 1.62 3.6 3.6-1.62 3.6-3.6 3.6z",
  marketing:   "M18 11v2h4v-2h-4zm-2 6.61c.96.71 2.21 1.65 3.2 2.39.4-.53.8-1.07 1.2-1.6-.99-.74-2.24-1.68-3.2-2.4-.4.54-.8 1.08-1.2 1.61zM20.4 5.6c-.4-.53-.8-1.07-1.2-1.6-.99.74-2.24 1.68-3.2 2.4.4.53.8 1.07 1.2 1.6.96-.72 2.21-1.65 3.2-2.4zM4 9c-1.1 0-2 .9-2 2v2c0 1.1.9 2 2 2h1v4h2v-4h1l5 3V6L8 9H4zm11.5 3c0-1.33-.58-2.53-1.5-3.35v6.69c.92-.81 1.5-2.01 1.5-3.34z",
  commerce:    "M7 18c-1.1 0-1.99.9-1.99 2S5.9 22 7 22s2-.9 2-2-.9-2-2-2zM1 2v2h2l3.6 7.59-1.35 2.45c-.16.28-.25.61-.25.96C5 16.1 6.1 17 7 17h12v-2H7.42c-.14 0-.25-.11-.25-.25l.03-.12.9-1.63H19c.75 0 1.41-.41 1.75-1.03l3.58-6.49A1 1 0 0 0 23.45 4H5.21l-.94-2H1zm16 16c-1.1 0-1.99.9-1.99 2s.89 2 1.99 2 2-.9 2-2-.9-2-2-2z",
  catalog:     "M19 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm-7 3c1.93 0 3.5 1.57 3.5 3.5S13.93 13 12 13s-3.5-1.57-3.5-3.5S10.07 6 12 6zm7 13H5v-.23c0-.62.28-1.2.76-1.58C7.47 15.82 9.64 15 12 15s4.53.82 6.24 2.19c.48.38.76.97.76 1.58V19z",
  service:     "M22.7 19l-9.1-9.1c.9-2.3.4-5-1.5-6.9-2-2-5-2.4-7.4-1.3L9 6 6 9 1.6 4.7C.4 7.1.9 10.1 2.9 12.1c1.9 1.9 4.6 2.4 6.9 1.5l9.1 9.1c.4.4 1 .4 1.4 0l2.3-2.3c.5-.4.5-1.1.1-1.4z",
  compliance:  "M12 1L3 5v6c0 5.55 3.84 10.74 9 12 5.16-1.26 9-6.45 9-12V5l-9-4zm0 10.99h7c-.53 4.12-3.28 7.79-7 8.94V12H5V6.3l7-3.11v8.8z",
  developer:   "M9.4 16.6L4.8 12l4.6-4.6L8 6l-6 6 6 6 1.4-1.4zm5.2 0l4.6-4.6-4.6-4.6L16 6l6 6-6 6-1.4-1.4z",
  vendors:     "M20 6h-2.18c.07-.44.18-.88.18-1.35C18 2.53 15.47 0 12.35 0c-1.7 0-3.21.78-4.22 2l-1.13 1.35L5.87 2C4.86.78 3.35 0 1.65 0H0v2h1.65c1.07 0 2.04.5 2.68 1.35L6.5 5.5 4.33 8.15C3.69 8.99 2.72 9.5 1.65 9.5H0v2h1.65c1.07 0 2.04.5 2.68 1.35L9.5 17.5 7.33 20.15C8.69 21.15 10.31 21.5 12.35 21.5h14.65c1.07 0 2.04-.5 2.68-1.35l3-3.5L19 12.5c1.07-.85 1.5-2.04 1.5-3.35V6h2v2z",
  reports:      "M19 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zM9 17H7v-7h2v7zm4 0h-2V7h2v10zm4 0h-2v-4h2v4z",
  config:       "M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58c.18-.14.23-.41.12-.61l-1.92-3.32c-.12-.22-.37-.29-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54c-.04-.24-.24-.41-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96c-.22-.08-.47 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58c-.18.14-.23.41-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58zM12 15.6c-1.98 0-3.6-1.62-3.6-3.6s1.62-3.6 3.6-3.6 3.6 1.62 3.6 3.6-1.62 3.6-3.6 3.6z" };

function ModuleCard({
  mod,
  isEnabled,
  isEntitled,
  onToggle }: {
  mod: ModuleDefinition;
  isEnabled: boolean;
  isEntitled: boolean;
  onToggle: () => void;
}) {
  const svgPath = MODULE_SVG_PATHS[mod.icon] ?? MODULE_SVG_PATHS[mod.id];
  return (
    <div
      style={{
        display: "flex", alignItems: "flex-start", gap: "0.875rem",
        padding: "0.875rem 1rem",
        border: `1px solid ${isEnabled ? "var(--op-info-bg)" : "var(--op-border-light)"}`,
        borderRadius: "8px",
        background: isEnabled ? "var(--op-info-bg)" : "var(--op-bg)",
        opacity: isEntitled ? 1 : 0.65,
        transition: "border-color 0.15s, background 0.15s" }}
    >
      {/* Icon */}
      <div style={{
        width: 36, height: 36, borderRadius: "8px",
        background: isEnabled ? "var(--op-accent-lt)" : "var(--op-bg)",
        display: "flex", alignItems: "center", justifyContent: "center",
        flexShrink: 0,
        color: isEnabled ? "var(--op-accent)" : "var(--op-muted)" }}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d={svgPath ?? "M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2z"}/>
        </svg>
      </div>

      {/* Text */}
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: "0.875rem", fontWeight: 600, color: "var(--op-brand-dk)", marginBottom: "0.125rem" }}>
          {mod.label}
        </div>
        <div style={{ fontSize: "0.75rem", color: "var(--op-muted)", lineHeight: 1.4 }}>
          {mod.description}
        </div>
        {!isEntitled && (
          <a
            href="/settings/billing"
            style={{
              display: "inline-block", marginTop: "0.375rem",
              fontSize: "0.6875rem", fontWeight: 600, color: "var(--op-accent)",
              textDecoration: "none" }}
          >
            Upgrade to unlock ↗
          </a>
        )}
      </div>

      {/* Toggle */}
      <Toggle
        checked={isEnabled}
        disabled={!isEntitled}
        onChange={onToggle}
        aria-label={`${isEnabled ? "Disable" : "Enable"} ${mod.label}`}
      />
    </div>
  );
}

// ── Toggle switch ─────────────────────────────────────────────────────────────

function Toggle({
  checked,
  disabled,
  onChange,
  "aria-label": ariaLabel }: {
  checked: boolean;
  disabled: boolean;
  onChange: () => void;
  "aria-label": string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={onChange}
      style={{
        flexShrink: 0,
        width: 40, height: 22,
        borderRadius: 99,
        border: "none",
        background: checked ? "var(--op-accent)" : "var(--op-border)",
        cursor: disabled ? "not-allowed" : "pointer",
        position: "relative",
        transition: "background 0.2s",
        padding: 0 }}
    >
      <span style={{
        position: "absolute",
        top: 3, left: checked ? 21 : 3,
        width: 16, height: 16,
        borderRadius: "50%",
        background: "#fff",
        boxShadow: "0 1px 3px rgba(0,0,0,0.2)",
        transition: "left 0.2s" }} />
    </button>
  );
}