import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import api from "@shared/lib/apiClient";
import { toast } from "sonner";
import { useTranslation } from "react-i18next";

interface PermissionPolicy {
  id: string;
  tenantId: string;
  name: string;
  resource: string;
  action: "read" | "write" | "delete" | "admin";
  condition?: { type: "own" | "team" | "territory" | "all" } | null;
  roles: string[];
  createdAt: string;
}

// Module → resources mapping for grouping
const MODULE_RESOURCES: Record<string, string[]> = {
  leads:       ["leads", "contacts", "opportunities"],
  crm:         ["accounts", "contacts"],
  finance:     ["invoices", "finance_invoices", "budgets"],
  hr:          ["employees", "hr_employees", "leave_requests", "job_postings"],
  procurement: ["purchase_orders", "procurement_orders", "inventory"],
  mrp:         ["work_orders", "mrp_work_orders", "capacity"],
  tickets:     ["tickets", "sla_policies"],
  projects:    ["projects", "tasks", "milestones"],
  marketing:   ["campaigns", "marketing_campaigns"],
  commerce:    ["subscriptions", "commerce_subscriptions"],
  compliance:  ["dsar", "compliance_dsar", "risk_assessments", "audit_events"],
  developer:   ["api_keys", "developer_api_keys", "webhooks"],
  catalog:     ["catalog_skus", "skus"],
  knowledge:   ["articles", "knowledge_articles"],
  service:     ["service_orders", "technicians"],
  general:     ["reports", "settings"] };

// Reverse map: resource → module
const RESOURCE_MODULE: Record<string, string> = {};
for (const [mod, resources] of Object.entries(MODULE_RESOURCES)) {
  for (const r of resources) RESOURCE_MODULE[r] = mod;
}

const ALL_ROLES = [
  "admin", "manager", "viewer", "read_only",
  "sales", "presales_engineer", "project_manager", "support_engineer",
  "finance_manager", "hr_manager", "procurement_manager", "mrp_operator",
  "compliance_officer", "marketing_manager", "developer", "billing_admin",
];
const ACTIONS: PermissionPolicy["action"][] = ["read", "write", "delete", "admin"];
const CONDITION_TYPES = ["all", "own", "team", "territory"];

const ACTION_COLORS: Record<string, { bg: string; color: string }> = {
  read:   { bg: "var(--op-accent-lt)", color: "var(--op-accent)" },
  write:  { bg: "var(--op-info-bg)", color: "var(--op-chart-1)" },
  delete: { bg: "var(--op-danger-bg)", color: "var(--op-badge-red)" },
  admin:  { bg: "var(--op-warning-bg)", color: "var(--op-danger)" } };

const emptyForm = {
  name: "",
  resource: "leads",
  action: "read" as PermissionPolicy["action"],
  conditionType: "all",
  roles: [] as string[] };

function getModule(resource: string): string {
  return RESOURCE_MODULE[resource] ?? "general";
}

export default function PermissionsSettings() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  
  const [adding, setAdding] = useState(false);
  
  const [form, setForm] = useState(emptyForm);
  
  const [expandedModules, setExpandedModules] = useState<Set<string>>(new Set(["leads", "finance"]));
  
  const [activeTab, setActiveTab] = useState<"grouped" | "matrix">("grouped");

  const { data: policies = [], isLoading } = useQuery<PermissionPolicy[]>({
    queryKey: ["permission-policies"],
    queryFn: () =>
      api.get("/api/auth/permissions/policies").then(r =>
        Array.isArray(r.data) ? r.data : r.data.policies ?? []
      ) });

  const create = useMutation({
    mutationFn: (data: typeof form) =>
      api.post("/api/auth/permissions/policies", {
        name: data.name,
        resource: data.resource,
        action: data.action,
        condition: data.conditionType !== "all" ? { type: data.conditionType } : null,
        roles: data.roles }).then(r => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["permission-policies"] });
      setAdding(false);
      setForm(emptyForm);
      toast.success("Policy created");
    },
    onError: () => toast.error("Failed to create policy") });

  const _update = useMutation({
    mutationFn: ({ id, data }: { id: string; data: Partial<PermissionPolicy> }) =>
      api.patch(`/api/auth/permissions/policies/${id}`, data).then(r => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["permission-policies"] });
      toast.success("Policy updated");
    },
    onError: () => toast.error("Failed to update policy") });

  const remove = useMutation({
    mutationFn: (id: string) => api.delete(`/api/auth/permissions/policies/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["permission-policies"] });
      toast.success("Policy deleted");
    },
    onError: () => toast.error("Failed to delete policy") });

  // Group policies by module
  const byModule: Record<string, PermissionPolicy[]> = {};
  for (const p of policies) {
    const mod = getModule(p.resource);
    if (!byModule[mod]) byModule[mod] = [];
    byModule[mod].push(p);
  }
  const moduleOrder = Object.keys(MODULE_RESOURCES);
  const sortedModules = [
    ...moduleOrder.filter(m => byModule[m]?.length),
    ...Object.keys(byModule).filter(m => !moduleOrder.includes(m)),
  ];

  // Matrix: resource → role → actions[]
  const allResources = [...new Set(policies.map(p => p.resource))].sort();
  const matrix: Record<string, Record<string, string[]>> = {};
  for (const res of allResources) {
    matrix[res] = {};
    for (const role of ALL_ROLES) matrix[res][role] = [];
  }
  for (const p of policies) {
    for (const role of p.roles) {
      if (!matrix[p.resource]) matrix[p.resource] = {};
      if (!matrix[p.resource][role]) matrix[p.resource][role] = [];
      if (!matrix[p.resource][role].includes(p.action)) {
        matrix[p.resource][role].push(p.action);
      }
    }
  }

  const toggleRole = (role: string) => {
    setForm(f => ({
      ...f,
      roles: f.roles.includes(role) ? f.roles.filter(r => r !== role) : [...f.roles, role] }));
  };

  const toggleModule = (mod: string) => {
    setExpandedModules(prev => {
      const next = new Set(prev);
      if (next.has(mod)) next.delete(mod); else next.add(mod);
      return next;
    });
  };

  const tabBtn = (tab: typeof activeTab, label: string) => (
    <button
      type="button"
      onClick={() => setActiveTab(tab)}
      style={{
        padding: "0.375rem 0.875rem",
        background: activeTab === tab ? "var(--op-accent)" : "transparent",
        color: activeTab === tab ? "#fff" : "var(--op-gray-700)",
        border: "1px solid",
        borderColor: activeTab === tab ? "var(--op-accent)" : "var(--op-border-strong)",
        borderRadius: 6,
        fontSize: "0.8125rem",
        fontWeight: activeTab === tab ? 600 : 400,
        cursor: "pointer",
        fontFamily: "inherit" }}
    >
      {label}
    </button>
  );

  return (
    <div style={{ display: "grid", gap: "1.25rem" }}>

      {/* Header with tabs and add button */}
      <div style={{ background: "#fff", border: "1px solid var(--op-border)", borderRadius: 12, overflow: "hidden", boxShadow: "0 1px 4px rgba(0,0,0,0.06)" }}>
        <div style={{ padding: "1rem 1.25rem", borderBottom: "1px solid var(--op-border)", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.75rem" }}>
          <div>
            <h3 style={{ margin: 0, fontSize: "0.9375rem", fontWeight: 700, color: "var(--op-text)" }}>Permission Policies</h3>
            <p style={{ margin: "2px 0 0", fontSize: "0.8125rem", color: "var(--op-muted)" }}>{policies.length} {policies.length === 1 ? "policy" : "policies"} — role-based access per resource</p>
          </div>
          <div style={{ display: "flex", gap: "0.5rem", alignItems: "center" }}>
            {tabBtn("grouped", "By module")}
            {tabBtn("matrix", "Matrix")}
            <button
              onClick={() => setAdding(a => !a)}
              style={{ padding: "0.375rem 0.875rem", background: "var(--op-accent)", color: "#fff", border: "none", borderRadius: 6, fontSize: "0.8125rem", fontWeight: 600, cursor: "pointer", fontFamily: "inherit" }}
            >
              {adding ? t("actions.cancel", "Cancel") : "Add policy"}
            </button>
          </div>
        </div>

        {/* Add policy form */}
        {adding && (
          <div style={{ padding: "1rem 1.25rem", borderBottom: "1px solid var(--op-border)", background: "var(--op-bg)" }}>
            <form
              onSubmit={e => {
                e.preventDefault();
                if (form.roles.length === 0) { toast.error("Select at least one role"); return; }
                create.mutate(form);
              }}
              style={{ display: "grid", gap: "0.75rem" }}
            >
              <div className="grid-4" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr", gap: "0.75rem" }}>
                <div>
                  <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 600, color: "var(--op-gray-700)", marginBottom: 4 }}>Policy name</label>
                  <input
                    value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} required
                    placeholder="e.g. Sales read leads"
                    style={{ width: "100%", padding: "0.375rem 0.625rem", border: "1px solid var(--op-border-strong)", borderRadius: 6, fontSize: "0.8125rem", fontFamily: "inherit", boxSizing: "border-box" }}
                  />
                </div>
                <div>
                  <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 600, color: "var(--op-gray-700)", marginBottom: 4 }}>{t("common.reference", "Resource")}</label>
                  <input
                    value={form.resource} onChange={e => setForm(f => ({ ...f, resource: e.target.value }))} required
                    placeholder="e.g. leads, finance_invoices"
                    style={{ width: "100%", padding: "0.375rem 0.625rem", border: "1px solid var(--op-border-strong)", borderRadius: 6, fontSize: "0.8125rem", fontFamily: "inherit", boxSizing: "border-box" }}
                  />
                </div>
                <div>
                  <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 600, color: "var(--op-gray-700)", marginBottom: 4 }}>{t("table.actions", "Action")}</label>
                  <select
                    value={form.action} onChange={e => setForm(f => ({ ...f, action: e.target.value as PermissionPolicy["action"] }))}
                    style={{ width: "100%", padding: "0.375rem 0.625rem", border: "1px solid var(--op-border-strong)", borderRadius: 6, fontSize: "0.8125rem", fontFamily: "inherit", background: "#fff" }}
                  >
                    {ACTIONS.map(a => <option key={a} value={a}>{a}</option>)}
                  </select>
                </div>
                <div>
                  <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 600, color: "var(--op-gray-700)", marginBottom: 4 }}>Condition</label>
                  <select
                    value={form.conditionType} onChange={e => setForm(f => ({ ...f, conditionType: e.target.value }))}
                    style={{ width: "100%", padding: "0.375rem 0.625rem", border: "1px solid var(--op-border-strong)", borderRadius: 6, fontSize: "0.8125rem", fontFamily: "inherit", background: "#fff" }}
                  >
                    {CONDITION_TYPES.map(c => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
              </div>
              <div>
                <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 600, color: "var(--op-gray-700)", marginBottom: 6 }}>Roles</label>
                <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem" }}>
                  {ALL_ROLES.map(role => (
                    <button key={role} type="button" onClick={() => toggleRole(role)}
                      style={{
                        padding: "0.25rem 0.625rem", border: "1px solid",
                        borderColor: form.roles.includes(role) ? "var(--op-accent)" : "var(--op-border-strong)",
                        borderRadius: 20,
                        background: form.roles.includes(role) ? "var(--op-accent-lt)" : "#fff",
                        color: form.roles.includes(role) ? "var(--op-accent)" : "var(--op-gray-700)",
                        fontSize: "0.75rem", fontWeight: form.roles.includes(role) ? 600 : 400,
                        cursor: "pointer", fontFamily: "inherit" }}
                    >
                      {role.replace(/_/g, " ")}
                    </button>
                  ))}
                </div>
              </div>
              <div style={{ display: "flex", gap: "0.5rem" }}>
                <button type="submit" disabled={create.isPending}
                  style={{ padding: "0.375rem 0.875rem", background: "var(--op-accent)", color: "#fff", border: "none", borderRadius: 6, fontSize: "0.8125rem", fontWeight: 600, cursor: "pointer", fontFamily: "inherit" }}>
                  {create.isPending ? t("actions.saving", "Saving…") : t("actions.save", "Save policy")}
                </button>
                <button type="button" onClick={() => { setAdding(false); setForm(emptyForm); }}
                  style={{ padding: "0.375rem 0.875rem", background: "transparent", color: "var(--op-gray-700)", border: "1px solid var(--op-border-strong)", borderRadius: 6, fontSize: "0.8125rem", cursor: "pointer", fontFamily: "inherit" }}>
                  Cancel
                </button>
              </div>
            </form>
          </div>
        )}

        {isLoading && <div style={{ padding: "2rem", textAlign: "center", color: "var(--op-muted)" }}>Loading…</div>}

        {/* Grouped by module view */}
        {!isLoading && activeTab === "grouped" && (
          <div>
            {sortedModules.length === 0 && (
              <div style={{ padding: "2rem", textAlign: "center", color: "var(--op-muted)" }}>No policies defined yet. Add your first policy above.</div>
            )}
            {sortedModules.map(mod => {
              const modPolicies = byModule[mod] ?? [];
              const expanded = expandedModules.has(mod);
              return (
                <div key={mod} style={{ borderBottom: "1px solid var(--op-border)" }}>
                  <button
                    type="button"
                    onClick={() => toggleModule(mod)}
                    style={{
                      width: "100%", display: "flex", alignItems: "center", justifyContent: "space-between",
                      padding: "0.75rem 1.25rem", background: "var(--op-bg)", border: "none", cursor: "pointer",
                      fontFamily: "inherit", textAlign: "left" }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: "0.625rem" }}>
                      <span style={{ fontSize: "0.875rem", fontWeight: 700, color: "var(--op-text)", textTransform: "capitalize" }}>{mod}</span>
                      <span style={{ fontSize: "0.75rem", padding: "1px 7px", borderRadius: 10, background: "var(--op-accent-lt)", color: "var(--op-accent)", fontWeight: 600 }}>
                        {modPolicies.length}
                      </span>
                    </div>
                    <span style={{ color: "var(--op-muted)", fontSize: "0.75rem" }}>{expanded ? "▲" : "▼"}</span>
                  </button>
                  {expanded && (
                    <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.8125rem" }}>
                      <thead>
                        <tr style={{ background: "#fff" }}>
                          <th style={{ padding: "0.5rem 1.25rem", textAlign: "left", fontWeight: 600, color: "var(--op-gray-700)", borderBottom: "1px solid var(--op-bg)", fontSize: "0.75rem" }}>{t("common.name", "Name")}</th>
                          <th style={{ padding: "0.5rem 0.75rem", textAlign: "left", fontWeight: 600, color: "var(--op-gray-700)", borderBottom: "1px solid var(--op-bg)", fontSize: "0.75rem" }}>{t("common.reference", "Resource")}</th>
                          <th style={{ padding: "0.5rem 0.75rem", textAlign: "left", fontWeight: 600, color: "var(--op-gray-700)", borderBottom: "1px solid var(--op-bg)", fontSize: "0.75rem" }}>{t("table.actions", "Action")}</th>
                          <th style={{ padding: "0.5rem 0.75rem", textAlign: "left", fontWeight: 600, color: "var(--op-gray-700)", borderBottom: "1px solid var(--op-bg)", fontSize: "0.75rem" }}>Condition</th>
                          <th style={{ padding: "0.5rem 0.75rem", textAlign: "left", fontWeight: 600, color: "var(--op-gray-700)", borderBottom: "1px solid var(--op-bg)", fontSize: "0.75rem" }}>Roles</th>
                          <th style={{ padding: "0.5rem 0.75rem", textAlign: "right", fontWeight: 600, color: "var(--op-gray-700)", borderBottom: "1px solid var(--op-bg)", fontSize: "0.75rem" }}>Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {modPolicies.map((p, i) => (
                          <tr key={p.id} style={{ background: i % 2 === 0 ? "#fff" : "var(--op-bg)" }}>
                            <td style={{ padding: "0.5rem 1.25rem", fontWeight: 500, color: "var(--op-text)", borderBottom: "1px solid var(--op-bg)" }}>{p.name}</td>
                            <td style={{ padding: "0.5rem 0.75rem", borderBottom: "1px solid var(--op-bg)", color: "var(--op-muted)" }}>{p.resource}</td>
                            <td style={{ padding: "0.5rem 0.75rem", borderBottom: "1px solid var(--op-bg)" }}>
                              <span style={{ padding: "2px 8px", borderRadius: 10, fontSize: "0.75rem", fontWeight: 600, ...ACTION_COLORS[p.action] }}>{p.action}</span>
                            </td>
                            <td style={{ padding: "0.5rem 0.75rem", color: "var(--op-muted)", borderBottom: "1px solid var(--op-bg)" }}>{p.condition?.type ?? "all"}</td>
                            <td style={{ padding: "0.5rem 0.75rem", borderBottom: "1px solid var(--op-bg)" }}>
                              <div style={{ display: "flex", flexWrap: "wrap", gap: 3 }}>
                                {p.roles.map(role => (
                                  <span key={role} style={{ padding: "1px 6px", borderRadius: 10, fontSize: "0.6875rem", fontWeight: 500, background: "var(--op-bg)", color: "var(--op-gray-700)" }}>
                                    {role.replace(/_/g, " ")}
                                  </span>
                                ))}
                              </div>
                            </td>
                            <td style={{ padding: "0.5rem 0.75rem", textAlign: "right", borderBottom: "1px solid var(--op-bg)" }}>
                              <button
                                onClick={() => { if (confirm(`Delete policy "${p.name}"?`)) remove.mutate(p.id); }}
                                disabled={remove.isPending}
                                style={{ padding: "0.2rem 0.5rem", background: "transparent", color: "var(--op-badge-red)", border: "1px solid var(--op-badge-red)", borderRadius: 6, fontSize: "0.75rem", cursor: "pointer", fontFamily: "inherit" }}
                              >
                                Delete
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Matrix view */}
        {!isLoading && activeTab === "matrix" && (
          <div style={{ overflowX: "auto" }}>
            {allResources.length === 0 ? (
              <div style={{ padding: "2rem", textAlign: "center", color: "var(--op-muted)" }}>No policies defined yet.</div>
            ) : (
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.75rem" }}>
                <thead>
                  <tr style={{ background: "var(--op-bg)" }}>
                    <th style={{ padding: "0.5rem 1rem", textAlign: "left", fontWeight: 700, color: "var(--op-gray-700)", borderBottom: "1px solid var(--op-border)", whiteSpace: "nowrap", minWidth: 140 }}>{t("common.reference", "Resource")}</th>
                    {ALL_ROLES.map(role => (
                      <th key={role} style={{ padding: "0.5rem 0.5rem", textAlign: "center", fontWeight: 600, color: "var(--op-gray-700)", borderBottom: "1px solid var(--op-border)", whiteSpace: "nowrap", fontSize: "0.6875rem" }}>
                        {role.replace(/_/g, " ")}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {allResources.map((res, ri) => (
                    <tr key={res} style={{ background: ri % 2 === 0 ? "#fff" : "var(--op-bg)" }}>
                      <td style={{ padding: "0.5rem 1rem", fontWeight: 600, color: "var(--op-text)", borderBottom: "1px solid var(--op-bg)", whiteSpace: "nowrap" }}>
                        <div>{res}</div>
                        <div style={{ fontSize: "0.6rem", color: "var(--op-muted)", fontWeight: 400, textTransform: "capitalize" }}>{getModule(res)}</div>
                      </td>
                      {ALL_ROLES.map(role => {
                        const actions = matrix[res]?.[role] ?? [];
                        return (
                          <td key={role} style={{ padding: "0.375rem 0.5rem", textAlign: "center", borderBottom: "1px solid var(--op-bg)", verticalAlign: "middle" }}>
                            {actions.length === 0 ? (
                              <span style={{ color: "var(--op-border-strong)" }}>—</span>
                            ) : (
                              <div style={{ display: "flex", flexWrap: "wrap", gap: 2, justifyContent: "center" }}>
                                {ACTIONS.filter(a => actions.includes(a)).map(action => (
                                  <span key={action} style={{ padding: "1px 4px", borderRadius: 8, fontSize: "0.625rem", fontWeight: 600, ...ACTION_COLORS[action] }}>
                                    {action[0].toUpperCase()}
                                  </span>
                                ))}
                              </div>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </div>
    </div>
  );
}


