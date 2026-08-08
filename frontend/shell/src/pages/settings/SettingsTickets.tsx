import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import api from "@shared/lib/apiClient";
import { toast } from "sonner";
import { useTranslation } from "react-i18next";

interface SLAPolicy {
  id?: string;
  name: string;
  priority: "low" | "medium" | "high" | "critical";
  firstResponseHours: number;
  resolutionHours: number;
  businessHoursOnly: boolean;
}

interface TicketsConfig {
  defaultAssignmentMode: "manual" | "round_robin" | "least_busy";
  autoCloseAfterDays: number;
  requireCategoryOnCreate: boolean;
  enableCustomerPortal: boolean;
  customerPortalSlug: string;
  enableSatisfactionSurvey: boolean;
  surveyDelayHours: number;
}

const PRIORITIES: SLAPolicy["priority"][] = ["critical", "high", "medium", "low"];
const PRIORITY_COLORS: Record<string, { bg: string; color: string }> = {
  critical: { bg: "var(--op-danger-bg)", color: "var(--op-badge-red)" },
  high:     { bg: "var(--op-warning-bg)", color: "var(--op-danger)" },
  medium:   { bg: "var(--op-info-bg)", color: "var(--op-chart-1)" },
  low:      { bg: "var(--op-accent-lt)", color: "var(--op-accent)" } };

const card: React.CSSProperties = {
  background: "#fff", border: "1px solid var(--op-border)", borderRadius: 12,
  overflow: "hidden", boxShadow: "0 1px 4px rgba(0,0,0,0.06)", marginBottom: "1.25rem" };
const cardHeader: React.CSSProperties = { padding: "1rem 1.25rem", borderBottom: "1px solid var(--op-border)" };
const cardBody: React.CSSProperties = { padding: "1.25rem" };
const lbl: React.CSSProperties = { display: "block", fontSize: "0.75rem", fontWeight: 600, color: "var(--op-gray-700)", marginBottom: 4 };
const inp: React.CSSProperties = { width: "100%", padding: "0.375rem 0.625rem", border: "1px solid var(--op-border-strong)", borderRadius: 6, fontSize: "0.8125rem", fontFamily: "inherit", boxSizing: "border-box" };
const sel: React.CSSProperties = { ...inp, background: "#fff" };

function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label style={{ display: "flex", alignItems: "center", gap: "0.5rem", cursor: "pointer", fontSize: "0.8125rem", marginBottom: "0.75rem" }}>
      <input type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)} />
      {label}
    </label>
  );
}

const emptySLA: Omit<SLAPolicy, "id"> = { name: "", priority: "medium", firstResponseHours: 4, resolutionHours: 24, businessHoursOnly: true };

export default function SettingsTickets() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  
  const [addingSLA, setAddingSLA] = useState(false);
  
  const [slaForm, setSlaForm] = useState<Omit<SLAPolicy, "id">>(emptySLA);

  const { data: slas = [], isLoading: slasLoading } = useQuery<SLAPolicy[]>({
    queryKey: ["settings", "sla-policies"],
    queryFn: () => api.get("/api/tickets/sla-policies").then(r => Array.isArray(r.data) ? r.data : r.data.policies ?? []) });

  const { data: config, isLoading: configLoading } = useQuery<TicketsConfig>({
    queryKey: ["config-settings", "tickets"],
    queryFn: () => api.get("/api/config/settings/tickets").then(r => r.data.value ?? {}) });

  
  const [form, setForm] = useState<TicketsConfig>({
    defaultAssignmentMode: "manual",
    autoCloseAfterDays: 7,
    requireCategoryOnCreate: false,
    enableCustomerPortal: false,
    customerPortalSlug: "",
    enableSatisfactionSurvey: true,
    surveyDelayHours: 24 });

  React.useEffect(() => { if (config) setForm(config); }, [config]);

  const saveConfig = useMutation({
    mutationFn: () => api.put("/api/config/settings/tickets", { value: form }).then(r => r.data),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["config-settings", "tickets"] }); toast.success("Support settings saved"); },
    onError: () => toast.error("Failed to save settings") });

  const createSLA = useMutation({
    mutationFn: () => api.post("/api/tickets/sla-policies", slaForm).then(r => r.data),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["settings", "sla-policies"] }); setAddingSLA(false); setSlaForm(emptySLA); toast.success("SLA policy created"); },
    onError: () => toast.error("Failed to create SLA policy") });

  const deleteSLA = useMutation({
    mutationFn: (id: string) => api.delete(`/api/tickets/sla-policies/${id}`),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["settings", "sla-policies"] }); toast.success("SLA policy deleted"); },
    onError: () => toast.error("Failed to delete SLA policy") });

  if (slasLoading || configLoading) return <div style={{ padding: "2rem", textAlign: "center", color: "var(--op-muted)" }}>Loading…</div>;

  return (
    <div>
      {/* SLA Policies */}
      <div style={card}>
        <div style={{ ...cardHeader, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div>
            <h3 style={{ margin: 0, fontSize: "0.9375rem", fontWeight: 700, color: "var(--op-text)" }}>SLA Policies</h3>
            <p style={{ margin: "2px 0 0", fontSize: "0.8125rem", color: "var(--op-muted)" }}>Response and resolution time targets by priority</p>
          </div>
          <button onClick={() => setAddingSLA(a => !a)}
            style={{ padding: "0.375rem 0.875rem", background: "var(--op-accent)", color: "#fff", border: "none", borderRadius: 6, fontSize: "0.8125rem", fontWeight: 600, cursor: "pointer", fontFamily: "inherit" }}>
            {addingSLA ? t("actions.cancel", "Cancel") : "Add policy"}
          </button>
        </div>

        {addingSLA && (
          <div style={{ padding: "1rem 1.25rem", borderBottom: "1px solid var(--op-border)", background: "var(--op-bg)" }}>
            <form onSubmit={e => { e.preventDefault(); createSLA.mutate(); }} style={{ display: "grid", gap: "0.75rem" }}>
              <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr 1fr 1fr", gap: "0.75rem" }}>
                <div>
                  <label style={lbl}>Policy name</label>
                  <input style={inp} required value={slaForm.name} onChange={e => setSlaForm(f => ({ ...f, name: e.target.value }))} placeholder="e.g. Standard SLA" />
                </div>
                <div>
                  <label style={lbl}>{t("common.priority", "Priority")}</label>
                  <select style={sel} value={slaForm.priority} onChange={e => setSlaForm(f => ({ ...f, priority: e.target.value as SLAPolicy["priority"] }))}>
                    {PRIORITIES.map(p => <option key={p} value={p}>{p}</option>)}
                  </select>
                </div>
                <div>
                  <label style={lbl}>First response (hrs)</label>
                  <input style={inp} type="number" min={0} value={slaForm.firstResponseHours} onChange={e => setSlaForm(f => ({ ...f, firstResponseHours: parseInt(e.target.value) || 0 }))} />
                </div>
                <div>
                  <label style={lbl}>Resolution (hrs)</label>
                  <input style={inp} type="number" min={0} value={slaForm.resolutionHours} onChange={e => setSlaForm(f => ({ ...f, resolutionHours: parseInt(e.target.value) || 0 }))} />
                </div>
              </div>
              <Toggle checked={slaForm.businessHoursOnly} onChange={v => setSlaForm(f => ({ ...f, businessHoursOnly: v }))} label="Business hours only" />
              <div style={{ display: "flex", gap: "0.5rem" }}>
                <button type="submit" disabled={createSLA.isPending}
                  style={{ padding: "0.375rem 0.875rem", background: "var(--op-accent)", color: "#fff", border: "none", borderRadius: 6, fontSize: "0.8125rem", fontWeight: 600, cursor: "pointer", fontFamily: "inherit" }}>
                  {createSLA.isPending ? t("actions.saving", "Saving…") : t("actions.save", "Save policy")}
                </button>
              </div>
            </form>
          </div>
        )}

        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.8125rem" }}>
            <thead>
              <tr style={{ background: "var(--op-bg)" }}>
                <th style={{ padding: "0.625rem 1rem", textAlign: "left", fontWeight: 700, color: "var(--op-gray-700)", borderBottom: "1px solid var(--op-border)" }}>{t("common.name", "Name")}</th>
                <th style={{ padding: "0.625rem 1rem", textAlign: "left", fontWeight: 700, color: "var(--op-gray-700)", borderBottom: "1px solid var(--op-border)" }}>{t("common.priority", "Priority")}</th>
                <th style={{ padding: "0.625rem 1rem", textAlign: "left", fontWeight: 700, color: "var(--op-gray-700)", borderBottom: "1px solid var(--op-border)" }}>First response</th>
                <th style={{ padding: "0.625rem 1rem", textAlign: "left", fontWeight: 700, color: "var(--op-gray-700)", borderBottom: "1px solid var(--op-border)" }}>Resolution</th>
                <th style={{ padding: "0.625rem 1rem", textAlign: "left", fontWeight: 700, color: "var(--op-gray-700)", borderBottom: "1px solid var(--op-border)" }}>Hours type</th>
                <th style={{ padding: "0.625rem 1rem", textAlign: "right", fontWeight: 700, color: "var(--op-gray-700)", borderBottom: "1px solid var(--op-border)" }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {slas.length === 0 && <tr><td colSpan={6} style={{ padding: "2rem", textAlign: "center", color: "var(--op-muted)" }}>No SLA policies defined</td></tr>}
              {slas.map((s, i) => (
                <tr key={s.id ?? i} style={{ background: i % 2 === 0 ? "#fff" : "var(--op-bg)" }}>
                  <td style={{ padding: "0.625rem 1rem", fontWeight: 500, color: "var(--op-text)", borderBottom: "1px solid var(--op-bg)" }}>{s.name}</td>
                  <td style={{ padding: "0.625rem 1rem", borderBottom: "1px solid var(--op-bg)" }}>
                    <span style={{ padding: "2px 8px", borderRadius: 10, fontSize: "0.75rem", fontWeight: 600, ...PRIORITY_COLORS[s.priority] }}>{s.priority}</span>
                  </td>
                  <td style={{ padding: "0.625rem 1rem", borderBottom: "1px solid var(--op-bg)" }}>{s.firstResponseHours}h</td>
                  <td style={{ padding: "0.625rem 1rem", borderBottom: "1px solid var(--op-bg)" }}>{s.resolutionHours}h</td>
                  <td style={{ padding: "0.625rem 1rem", color: "var(--op-muted)", borderBottom: "1px solid var(--op-bg)" }}>{s.businessHoursOnly ? "Business hours" : "24/7"}</td>
                  <td style={{ padding: "0.625rem 1rem", textAlign: "right", borderBottom: "1px solid var(--op-bg)" }}>
                    <button onClick={() => { if (s.id && confirm(`Delete "${s.name}"?`)) deleteSLA.mutate(s.id); }}
                      style={{ padding: "0.25rem 0.625rem", background: "transparent", color: "var(--op-badge-red)", border: "1px solid var(--op-badge-red)", borderRadius: 6, fontSize: "0.75rem", cursor: "pointer", fontFamily: "inherit" }}>
                      Delete
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* General config */}
      <div style={card}>
        <div style={cardHeader}>
          <h3 style={{ margin: 0, fontSize: "0.9375rem", fontWeight: 700, color: "var(--op-text)" }}>General Configuration</h3>
          <p style={{ margin: "2px 0 0", fontSize: "0.8125rem", color: "var(--op-muted)" }}>Ticket assignment and automation settings</p>
        </div>
        <div style={cardBody}>
          <div className="grid-2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1rem", marginBottom: "1rem" }}>
            <div>
              <label style={lbl}>Default assignment mode</label>
              <select style={sel} value={form.defaultAssignmentMode} onChange={e => setForm(f => ({ ...f, defaultAssignmentMode: e.target.value as TicketsConfig["defaultAssignmentMode"] }))}>
                <option value="manual">Manual</option>
                <option value="round_robin">Round-robin</option>
                <option value="least_busy">Least busy agent</option>
              </select>
            </div>
            <div>
              <label style={lbl}>Auto-close resolved tickets after (days)</label>
              <input style={inp} type="number" min={1} value={form.autoCloseAfterDays}
                onChange={e => setForm(f => ({ ...f, autoCloseAfterDays: parseInt(e.target.value) || 7 }))} />
            </div>
          </div>
          <Toggle checked={form.requireCategoryOnCreate} onChange={v => setForm(f => ({ ...f, requireCategoryOnCreate: v }))} label="Require category when creating a ticket" />
          <Toggle checked={form.enableCustomerPortal} onChange={v => setForm(f => ({ ...f, enableCustomerPortal: v }))} label="Enable customer self-service portal" />
          {form.enableCustomerPortal && (
            <div style={{ marginBottom: "0.75rem" }}>
              <label style={lbl}>Portal URL slug</label>
              <input style={{ ...inp, maxWidth: "20rem" }} value={form.customerPortalSlug}
                onChange={e => setForm(f => ({ ...f, customerPortalSlug: e.target.value }))} placeholder="your-company" />
            </div>
          )}
          <Toggle checked={form.enableSatisfactionSurvey} onChange={v => setForm(f => ({ ...f, enableSatisfactionSurvey: v }))} label="Send satisfaction survey after ticket resolution" />
          {form.enableSatisfactionSurvey && (
            <div>
              <label style={lbl}>Send survey after (hours)</label>
              <input style={{ ...inp, maxWidth: "10rem" }} type="number" min={1} value={form.surveyDelayHours}
                onChange={e => setForm(f => ({ ...f, surveyDelayHours: parseInt(e.target.value) || 24 }))} />
            </div>
          )}
        </div>
      </div>

      <div style={{ display: "flex", justifyContent: "flex-end" }}>
        <button onClick={() => saveConfig.mutate()} disabled={saveConfig.isPending}
          style={{ padding: "0.5rem 1.25rem", background: "var(--op-accent)", color: "#fff", border: "none", borderRadius: 6, fontSize: "0.875rem", fontWeight: 600, cursor: "pointer", fontFamily: "inherit" }}>
          {saveConfig.isPending ? t("actions.saving", "Saving…") : t("actions.save", "Save changes")}
        </button>
      </div>
    </div>
  );
}


