import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import api from "@shared/lib/apiClient";
import { toast } from "sonner";
import { useTranslation } from "react-i18next";

interface AbacPolicy {
  id: string;
  name: string;
  description?: string;
  resource: string;
  action: "read" | "write" | "delete" | "admin";
  subjectRoles: string[];
  subjectAttrs: Record<string, unknown>;
  resourceAttrs: Record<string, unknown>;
  envAttrs: Record<string, unknown>;
  effect: "allow" | "deny";
  priority: number;
  isActive: boolean;
  createdAt: string;
}

const ACTIONS = ["read", "write", "delete", "admin"] as const;
const EFFECTS = ["allow", "deny"] as const;
const ALL_ROLES = [
  "admin", "manager", "viewer", "read_only", "sales", "presales_engineer",
  "project_manager", "support_engineer", "finance_manager", "hr_manager",
  "procurement_manager", "mrp_operator", "compliance_officer", "marketing_manager",
  "developer", "billing_admin",
];

const EFFECT_COLORS = {
  allow: { bg: "var(--op-success-bg)", color: "var(--op-badge-green)", border: "var(--op-success-bg)" },
  deny:  { bg: "var(--op-danger-bg)", color: "var(--op-badge-red)", border: "var(--op-danger-bg)" } };

const emptyForm = {
  name: "", description: "", resource: "", action: "read" as const,
  subjectRoles: [] as string[], effect: "allow" as const, priority: 0, isActive: true };

export default function AbacSettings() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  
  const [adding, setAdding] = useState(false);
  
  const [form, setForm] = useState(emptyForm);

  const { data: policies = [], isLoading } = useQuery<AbacPolicy[]>({
    queryKey: ["abac-policies"],
    queryFn: () => api.get("/api/auth/abac/policies").then(r => Array.isArray(r.data) ? r.data : []) });

  const create = useMutation({
    mutationFn: (data: typeof form) => api.post("/api/auth/abac/policies", data).then(r => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["abac-policies"] });
      setAdding(false);
      setForm(emptyForm);
      toast.success("ABAC policy created");
    },
    onError: () => toast.error("Failed to create policy") });

  const toggle = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      api.patch(`/api/auth/abac/policies/${id}`, { isActive }).then(r => r.data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["abac-policies"] }),
    onError: () => toast.error("Failed to update policy") });

  const remove = useMutation({
    mutationFn: (id: string) => api.delete(`/api/auth/abac/policies/${id}`),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["abac-policies"] }); toast.success("Policy deleted"); },
    onError: () => toast.error("Failed to delete policy") });

  const toggleRole = (role: string) => {
    setForm(f => ({
      ...f,
      subjectRoles: f.subjectRoles.includes(role)
        ? f.subjectRoles.filter(r => r !== role)
        : [...f.subjectRoles, role] }));
  };

  return (
    <div style={{ display: "grid", gap: "1.25rem" }}>
      {/* Header */}
      <div style={{ background: "#fff", border: "1px solid var(--op-border)", borderRadius: 12, overflow: "hidden", boxShadow: "0 1px 4px rgba(0,0,0,0.06)" }}>
        <div style={{ padding: "1rem 1.25rem", borderBottom: "1px solid var(--op-border)", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.75rem" }}>
          <div>
            <h3 style={{ margin: 0, fontSize: "0.9375rem", fontWeight: 700, color: "var(--op-text)" }}>ABAC Policies</h3>
            <p style={{ margin: "2px 0 0", fontSize: "0.8125rem", color: "var(--op-muted)" }}>
              Attribute-based access control — fine-grained conditions beyond role checks
            </p>
          </div>
          <button
            onClick={() => setAdding(a => !a)}
            style={{ padding: "0.375rem 0.875rem", background: "var(--op-accent)", color: "#fff", border: "none", borderRadius: 6, fontSize: "0.8125rem", fontWeight: 600, cursor: "pointer" }}
          >
            {adding ? t("actions.cancel", "Cancel") : "Add policy"}
          </button>
        </div>

        {/* Add form */}
        {adding && (
          <div style={{ padding: "1rem 1.25rem", borderBottom: "1px solid var(--op-border)", background: "var(--op-bg)" }}>
            <form onSubmit={e => { e.preventDefault(); create.mutate(form); }} style={{ display: "grid", gap: "0.875rem" }}>
              <div className="grid-4" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr", gap: "0.75rem" }}>
                <div>
                  <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 600, color: "var(--op-gray-700)", marginBottom: 4 }}>Policy name *</label>
                  <input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} required
                    placeholder="e.g. Own records only"
                    style={{ width: "100%", padding: "0.375rem 0.625rem", border: "1px solid var(--op-border-strong)", borderRadius: 6, fontSize: "0.8125rem", boxSizing: "border-box" }} />
                </div>
                <div>
                  <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 600, color: "var(--op-gray-700)", marginBottom: 4 }}>Resource *</label>
                  <input value={form.resource} onChange={e => setForm(f => ({ ...f, resource: e.target.value }))} required
                    placeholder="e.g. leads, finance_invoices"
                    style={{ width: "100%", padding: "0.375rem 0.625rem", border: "1px solid var(--op-border-strong)", borderRadius: 6, fontSize: "0.8125rem", boxSizing: "border-box" }} />
                </div>
                <div>
                  <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 600, color: "var(--op-gray-700)", marginBottom: 4 }}>{t("table.actions", "Action")}</label>
                  <select value={form.action} onChange={e => setForm(f => ({ ...f, action: e.target.value as typeof form.action }))}
                    style={{ width: "100%", padding: "0.375rem 0.625rem", border: "1px solid var(--op-border-strong)", borderRadius: 6, fontSize: "0.8125rem", background: "#fff" }}>
                    {ACTIONS.map(a => <option key={a} value={a}>{a}</option>)}
                  </select>
                </div>
                <div>
                  <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 600, color: "var(--op-gray-700)", marginBottom: 4 }}>Effect</label>
                  <select value={form.effect} onChange={e => setForm(f => ({ ...f, effect: e.target.value as typeof form.effect }))}
                    style={{ width: "100%", padding: "0.375rem 0.625rem", border: "1px solid var(--op-border-strong)", borderRadius: 6, fontSize: "0.8125rem", background: "#fff" }}>
                    {EFFECTS.map(e => <option key={e} value={e}>{e}</option>)}
                  </select>
                </div>
              </div>
              <div>
                <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 600, color: "var(--op-gray-700)", marginBottom: 6 }}>Subject roles (leave empty = all roles)</label>
                <div style={{ display: "flex", flexWrap: "wrap", gap: "0.375rem" }}>
                  {ALL_ROLES.map(role => (
                    <button key={role} type="button" onClick={() => toggleRole(role)}
                      style={{
                        padding: "0.2rem 0.5rem", border: "1px solid",
                        borderColor: form.subjectRoles.includes(role) ? "var(--op-accent)" : "var(--op-border-strong)",
                        borderRadius: 20, background: form.subjectRoles.includes(role) ? "var(--op-accent-lt)" : "#fff",
                        color: form.subjectRoles.includes(role) ? "var(--op-accent)" : "var(--op-gray-700)",
                        fontSize: "0.75rem", cursor: "pointer" }}>
                      {role.replace(/_/g, " ")}
                    </button>
                  ))}
                </div>
              </div>
              <div style={{ display: "flex", gap: "0.5rem" }}>
                <button type="submit" disabled={create.isPending}
                  style={{ padding: "0.375rem 0.875rem", background: "var(--op-accent)", color: "#fff", border: "none", borderRadius: 6, fontSize: "0.8125rem", fontWeight: 600, cursor: "pointer" }}>
                  {create.isPending ? t("actions.saving", "Saving…") : t("actions.save", "Save policy")}
                </button>
                <button type="button" onClick={() => { setAdding(false); setForm(emptyForm); }}
                  style={{ padding: "0.375rem 0.875rem", background: "transparent", color: "var(--op-gray-700)", border: "1px solid var(--op-border-strong)", borderRadius: 6, fontSize: "0.8125rem", cursor: "pointer" }}>
                  Cancel
                </button>
              </div>
            </form>
          </div>
        )}

        {isLoading && <div style={{ padding: "2rem", textAlign: "center", color: "var(--op-muted)" }}>Loading…</div>}

        {!isLoading && policies.length === 0 && (
          <div style={{ padding: "2.5rem", textAlign: "center", color: "var(--op-muted)", fontSize: "0.875rem" }}>
            No ABAC policies yet. ABAC policies add attribute-based conditions on top of RBAC roles.
          </div>
        )}

        {!isLoading && policies.length > 0 && (
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.8125rem" }}>
            <thead>
              <tr style={{ background: "var(--op-bg)" }}>
                {["Name", "Resource", "Action", "Effect", "Roles", "Priority", "Status", ""].map(h => (
                  <th key={h} style={{ padding: "0.5rem 1rem", textAlign: "left", fontWeight: 600, color: "var(--op-gray-700)", borderBottom: "1px solid var(--op-border)", fontSize: "0.75rem" }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {policies.map((p, i) => {
                const ec = EFFECT_COLORS[p.effect];
                return (
                  <tr key={p.id} style={{ background: i % 2 === 0 ? "#fff" : "var(--op-bg)", opacity: p.isActive ? 1 : 0.5 }}>
                    <td style={{ padding: "0.625rem 1rem", fontWeight: 600, color: "var(--op-text)", borderBottom: "1px solid var(--op-bg)" }}>
                      {p.name}
                      {p.description && <div style={{ fontSize: "0.75rem", fontWeight: 400, color: "var(--op-muted)" }}>{p.description}</div>}
                    </td>
                    <td style={{ padding: "0.625rem 1rem", color: "var(--op-muted)", borderBottom: "1px solid var(--op-bg)" }}>{p.resource}</td>
                    <td style={{ padding: "0.625rem 1rem", borderBottom: "1px solid var(--op-bg)" }}>
                      <span style={{ padding: "2px 7px", borderRadius: 10, fontSize: "0.75rem", fontWeight: 600, background: "var(--op-accent-lt)", color: "var(--op-accent)" }}>{p.action}</span>
                    </td>
                    <td style={{ padding: "0.625rem 1rem", borderBottom: "1px solid var(--op-bg)" }}>
                      <span style={{ padding: "2px 7px", borderRadius: 10, fontSize: "0.75rem", fontWeight: 700, background: ec.bg, color: ec.color, border: `1px solid ${ec.border}` }}>{p.effect}</span>
                    </td>
                    <td style={{ padding: "0.625rem 1rem", borderBottom: "1px solid var(--op-bg)" }}>
                      {p.subjectRoles.length === 0
                        ? <span style={{ color: "var(--op-muted)", fontSize: "0.75rem" }}>All roles</span>
                        : <div style={{ display: "flex", flexWrap: "wrap", gap: 3 }}>
                            {p.subjectRoles.slice(0, 3).map(r => (
                              <span key={r} style={{ padding: "1px 5px", borderRadius: 10, fontSize: "0.6875rem", background: "var(--op-bg)", color: "var(--op-gray-700)" }}>{r.replace(/_/g, " ")}</span>
                            ))}
                            {p.subjectRoles.length > 3 && <span style={{ fontSize: "0.6875rem", color: "var(--op-muted)" }}>+{p.subjectRoles.length - 3}</span>}
                          </div>
                      }
                    </td>
                    <td style={{ padding: "0.625rem 1rem", color: "var(--op-muted)", borderBottom: "1px solid var(--op-bg)" }}>{p.priority}</td>
                    <td style={{ padding: "0.625rem 1rem", borderBottom: "1px solid var(--op-bg)" }}>
                      <button onClick={() => toggle.mutate({ id: p.id, isActive: !p.isActive })}
                        style={{ padding: "2px 8px", borderRadius: 10, fontSize: "0.75rem", fontWeight: 600, cursor: "pointer", border: "1px solid",
                          background: p.isActive ? "var(--op-success-bg)" : "var(--op-bg)",
                          color: p.isActive ? "var(--op-badge-green)" : "var(--op-muted)",
                          borderColor: p.isActive ? "var(--op-success-bg)" : "var(--op-border-strong)" }}>
                        {p.isActive ? "Active" : "Inactive"}
                      </button>
                    </td>
                    <td style={{ padding: "0.625rem 1rem", textAlign: "right", borderBottom: "1px solid var(--op-bg)" }}>
                      <button onClick={() => { if (confirm(`Delete "${p.name}"?`)) remove.mutate(p.id); }}
                        style={{ padding: "0.2rem 0.5rem", background: "transparent", color: "var(--op-badge-red)", border: "1px solid var(--op-badge-red)", borderRadius: 6, fontSize: "0.75rem", cursor: "pointer" }}>
                        Delete
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* Info box */}
      <div style={{ padding: "1rem 1.25rem", background: "var(--op-accent-lt)", border: "1px solid var(--op-info-bg)", borderRadius: 10, fontSize: "0.8125rem", color: "var(--op-info)" }}>
        ABAC policies are evaluated after RBAC. A <strong>deny</strong> effect always overrides an <strong>allow</strong> at the same priority.
        Use subject attributes like <code style={{ background: "rgba(0,0,0,0.06)", padding: "1px 4px", borderRadius: 3 }}>{"{{user.id}}"}</code> in resource attributes to enforce ownership rules.
      </div>
    </div>
  );
}


