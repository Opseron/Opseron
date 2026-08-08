import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { X } from "lucide-react";
import {
  customFetch,
  useTicketEscalationRules,
  useCreateTicketEscalationRule,
  ticketsKeys,
} from "@workspace/api-client-react";

interface EscalationCondition {
  field: "age_hours" | "priority" | "sla_breached";
  operator: "gt" | "eq" | "lt";
  value: string | number;
}

interface EscalationAction {
  type: "reassign" | "change_priority" | "notify";
  assignedToId?: string;
  assignedToName?: string;
  priority?: string;
  userId?: string;
  userName?: string;
}

interface EscalationRule {
  id: string;
  name: string;
  isActive: boolean;
  conditions: EscalationCondition[];
  actions: EscalationAction[];
  createdAt: string;
}

interface User {
  id: string;
  firstName?: string;
  lastName?: string;
  email?: string;
}

const CONDITION_FIELDS = [
  { value: "age_hours", label: "Ticket Age (hours)" },
  { value: "priority", label: "Priority" },
  { value: "sla_breached", label: "SLA Breached" },
];

const ACTION_TYPES = [
  { value: "reassign", label: "Reassign Ticket" },
  { value: "change_priority", label: "Change Priority" },
  { value: "notify", label: "Send Notification" },
];

const PRIORITIES = ["low", "medium", "high", "critical"];

const emptyRule = { name: "", conditions: [] as EscalationCondition[], actions: [] as EscalationAction[] };

function UserPicker({ value, onChange }: { value: string; onChange: (id: string, name: string) => void }) {
  const { t } = useTranslation();
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(false);
  const { data } = useQuery<{ users?: User[] } | User[]>({
    queryKey: ["users"],
    queryFn: () => customFetch<{ users?: User[] } | User[]>("/api/users"),
  });
  const users: User[] = Array.isArray(data) ? data : ((data as { items?: User[]; users?: User[] })?.items ?? (data as { items?: User[]; users?: User[] })?.users ?? []);
  const filtered = users.filter(u => {
    const name = `${u.firstName ?? ""} ${u.lastName ?? ""}`.trim().toLowerCase();
    const email = (u.email ?? "").toLowerCase();
    const q = search.toLowerCase();
    return !q || name.includes(q) || email.includes(q);
  }).slice(0, 8);

  const selected = users.find(u => u.id === value);
  const displayName = selected ? `${selected.firstName ?? ""} ${selected.lastName ?? ""}`.trim() || selected.email : "";

  return (
    <div className="op-flex-1 op-relative">
      <input
        className="op-input"
        value={open ? search : (displayName || value)}
        placeholder={t("escalationRules.searchUser", "Search user...")}
        onFocus={() => { setOpen(true); setSearch(""); }}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onChange={e => { setSearch(e.target.value); setOpen(true); }}
      />
      {open && filtered.length > 0 && (
        <div className="op-absolute op-top-full op-left-0 op-right-0 op-z-50 op-bg-surface op-border op-rounded-md op-shadow-md op-max-h-50 op-overflow-auto" style={{ maxHeight: 200 }}>
          {filtered.map(u => {
            const name = `${u.firstName ?? ""} ${u.lastName ?? ""}`.trim() || (u.email ?? "Unknown User");
            return (
              <button key={u.id} type="button"
                className="op-w-full op-text-left op-px-md op-py-sm op-text-sm op-bg-transparent op-border-none op-cursor-pointer"
                onMouseDown={() => { onChange(u.id, name); setOpen(false); setSearch(""); }}
              >
                <span className="op-font-medium">{name}</span>
                {u.email && <span className="op-ml-sm op-text-xs op-text-muted">{u.email}</span>}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function EscalationRules() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(emptyRule);

  const { data: rawRules, isLoading } = useTicketEscalationRules();
  const rules: EscalationRule[] = Array.isArray(rawRules) ? (rawRules as EscalationRule[]) : [];

  const createMutation = useCreateTicketEscalationRule({
    onSuccess: () => { qc.invalidateQueries({ queryKey: ticketsKeys.escalationRules() }); setShowForm(false); setForm(emptyRule); },
  });

  const toggleMutation = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      customFetch(`/api/tickets/escalation-rules/${id}`, { method: "PATCH", body: JSON.stringify({ isActive }) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ticketsKeys.escalationRules() }),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => customFetch(`/api/tickets/escalation-rules/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ticketsKeys.escalationRules() }),
  });

  const addCondition = () =>
    setForm(f => ({ ...f, conditions: [...f.conditions, { field: "age_hours", operator: "gt", value: 24 }] }));

  const updateCondition = (i: number, patch: Partial<EscalationCondition>) =>
    setForm(f => ({ ...f, conditions: f.conditions.map((c, idx) => idx === i ? { ...c, ...patch } : c) }));

  const removeCondition = (i: number) =>
    setForm(f => ({ ...f, conditions: f.conditions.filter((_, idx) => idx !== i) }));

  const addAction = () =>
    setForm(f => ({ ...f, actions: [...f.actions, { type: "change_priority", priority: "high" }] }));

  const updateAction = (i: number, patch: Partial<EscalationAction>) =>
    setForm(f => ({ ...f, actions: f.actions.map((a, idx) => idx === i ? { ...a, ...patch } : a) }));

  const removeAction = (i: number) =>
    setForm(f => ({ ...f, actions: f.actions.filter((_, idx) => idx !== i) }));

  return (
    <div className="op-page" style={{ maxWidth: "56rem" }}>
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">{t("escalationRules.title", "Escalation Rules")}</h1>
          <p className="op-page-subtitle">{t("escalationRules.subtitle", "Define when tickets should be automatically escalated")}</p>
        </div>
        <div className="op-header-actions">
          <button className="op-btn op-btn--primary" onClick={() => setShowForm(true)}>{t("escalationRules.newRule", "New Rule")}</button>
        </div>
      </div>

      {showForm && (
        <div className="op-card op-card--pad-lg mb-xl" style={{ background: "var(--op-bg)", border: "1px solid var(--op-border)" }}>
          <h2 className="op-text-lg op-font-semibold mb-md">{t("escalationRules.newRuleForm", "Create Escalation Rule")}</h2>

          <div className="mb-md">
            <label className="op-block op-font-medium mb-xs">{t("escalationRules.ruleName", "Rule Name")}</label>
            <input
              className="op-input op-w-full"
              value={form.name}
              onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
              placeholder={t("escalationRules.ruleNamePlaceholder", "e.g. Escalate high priority tickets")}
            />
          </div>

          <div className="mb-md">
            <div className="op-inline op-inline--justify-between op-inline--align-center mb-xs">
              <label className="op-font-medium">{t("escalationRules.conditions", "Conditions")}</label>
              <button className="op-btn op-btn--secondary op-btn--sm" onClick={addCondition}>{t("escalationRules.addCondition", "+ Add Condition")}</button>
            </div>
            {form.conditions.map((c, i) => (
              <div key={i} className="op-inline op-inline--gap-sm op-inline--align-center mb-sm">
                <select className="op-input op-flex-1" value={c.field} onChange={e => updateCondition(i, { field: e.target.value as EscalationCondition["field"] })}>
                  {CONDITION_FIELDS.map(f => <option key={f.value} value={f.value}>{f.label}</option>)}
                </select>
                <select className="op-input" value={c.operator} onChange={e => updateCondition(i, { operator: e.target.value as EscalationCondition["operator"] })} style={{ width: 80 }}>
                  <option value="gt">{">"}</option>
                  <option value="lt">{"<"}</option>
                  <option value="eq">=</option>
                </select>
                <input className="op-input" value={String(c.value)} onChange={e => updateCondition(i, { value: e.target.value })} style={{ width: 100 }} />
                <button onClick={() => removeCondition(i)} className="op-text-danger op-bg-transparent op-border-none op-cursor-pointer op-inline op-inline--align-center" aria-label="Remove condition"><X size={14} /></button>
              </div>
            ))}
            {form.conditions.length === 0 && <p className="op-text-sm op-text-muted">{t("escalationRules.noConditions", "No conditions yet. Add at least one condition.")}</p>}
          </div>

          <div className="mb-xl">
            <div className="op-inline op-inline--justify-between op-inline--align-center mb-xs">
              <label className="op-font-medium">{t("escalationRules.actions", "Actions")}</label>
              <button className="op-btn op-btn--secondary op-btn--sm" onClick={addAction}>{t("escalationRules.addAction", "+ Add Action")}</button>
            </div>
            {form.actions.map((a, i) => (
              <div key={i} className="op-inline op-inline--gap-sm op-inline--align-center mb-sm">
                <select className="op-input op-flex-1" value={a.type} onChange={e => updateAction(i, { type: e.target.value as EscalationAction["type"] })}>
                  {ACTION_TYPES.map(at => <option key={at.value} value={at.value}>{at.label}</option>)}
                </select>
                {a.type === "change_priority" && (
                  <select className="op-input" value={a.priority ?? "high"} onChange={e => updateAction(i, { priority: e.target.value })} style={{ width: 120 }}>
                    {PRIORITIES.map(p => <option key={p} value={p}>{p}</option>)}
                  </select>
                )}
                {(a.type === "reassign" || a.type === "notify") && (
                  <UserPicker
                    value={a.assignedToId ?? a.userId ?? ""}
                    onChange={(id, name) => updateAction(i, a.type === "reassign"
                      ? { assignedToId: id, assignedToName: name }
                      : { userId: id, userName: name }
                    )}
                  />
                )}
                <button onClick={() => removeAction(i)} className="op-text-danger op-bg-transparent op-border-none op-cursor-pointer op-inline op-inline--align-center" aria-label="Remove action"><X size={14} /></button>
              </div>
            ))}
            {form.actions.length === 0 && <p className="op-text-sm op-text-muted">{t("escalationRules.noActions", "No actions yet. Add at least one action.")}</p>}
          </div>

          <div className="op-inline op-inline--gap-sm">
            <button className="op-btn op-btn--primary" onClick={() => createMutation.mutate(form)} disabled={!form.name || createMutation.isPending}>
              {createMutation.isPending ? t("actions.saving", "Saving...") : t("escalationRules.saveRule", "Save Rule")}
            </button>
            <button className="op-btn op-btn--secondary" onClick={() => { setShowForm(false); setForm(emptyRule); }}>{t("actions.cancel", "Cancel")}</button>
          </div>
        </div>
      )}

      {isLoading ? (
        <div className="op-spinner op-my-xxl op-mx-auto" />
      ) : rules.length === 0 ? (
        <div className="op-text-center op-p-xl op-text-muted">
          <p className="op-text-lg">{t("escalationRules.noRulesYet", "No escalation rules yet")}</p>
          <p>{t("escalationRules.noRulesDesc", "Create your first rule to automatically escalate tickets based on conditions.")}</p>
        </div>
      ) : (
        <div className="op-stack op-stack--gap-sm">
          {rules.map(rule => (
            <div key={rule.id} className="op-card op-card--pad-md" style={{ background: "#fff" }}>
              <div className="op-inline op-inline--justify-between op-inline--align-start">
                <div>
                  <div className="op-inline op-inline--align-center op-inline--gap-sm">
                    <span className="op-font-semibold">{rule.name}</span>
                    <span className="op-badge op-badge--xs" style={{
                      background: rule.isActive ? "var(--op-accent-lt)" : "var(--op-bg)",
                      color: rule.isActive ? "var(--op-success)" : "var(--op-muted)"
                    }}>
                      {rule.isActive ? t("status.active", "Active") : t("status.inactive", "Inactive")}
                    </span>
                  </div>
                  <div className="op-mt-sm op-text-sm op-text-muted">
                    <span className="op-font-medium">{t("escalationRules.conditionsLabel", "When: ")}</span>
                    {rule.conditions.length === 0 ? t("escalationRules.none", "None") : rule.conditions.map((c, i) => (
                      <span key={i}>{i > 0 ? " AND " : ""}{c.field} {c.operator} {String(c.value)}</span>
                    ))}
                  </div>
                  <div className="op-mt-xs op-text-sm op-text-muted">
                    <span className="op-font-medium">{t("escalationRules.actionsLabel", "Then: ")}</span>
                    {rule.actions.length === 0 ? t("escalationRules.none", "None") : rule.actions.map((a, i) => (
                      <span key={i}>{i > 0 ? ", " : ""}{a.type}{a.priority ? ` → ${a.priority}` : ""}</span>
                    ))}
                  </div>
                </div>
                <div className="op-inline op-inline--gap-sm">
                  <button className="op-btn op-btn--secondary op-btn--sm" onClick={() => toggleMutation.mutate({ id: rule.id, isActive: !rule.isActive })}>
                    {rule.isActive ? t("actions.disable", "Disable") : t("actions.enable", "Enable")}
                  </button>
                  <button
                    className="op-btn op-btn--sm"
                    style={{ color: "var(--op-danger)", border: "1px solid var(--op-danger-bg)", background: "#fff" }}
                    onClick={() => { if (confirm(t("escalationRules.deleteConfirm", "Delete this rule?"))) deleteMutation.mutate(rule.id); }}
                  >
                    {t("actions.delete", "Delete")}
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}