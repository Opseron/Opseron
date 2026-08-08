import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import api from "@shared/lib/apiClient";
import { toast } from "sonner";
import { useTranslation } from "react-i18next";

interface ServiceConfig {
  workOrderPrefix: string;
  defaultSLAHours: number;
  autoAssignTechnicians: boolean;
  requirePhotoOnCompletion: boolean;
  enableCustomerSignoff: boolean;
  maintenanceReminderDays: number;
  travelTimeTrackingEnabled: boolean;
  defaultSkillMatchRequired: boolean;
}

const card: React.CSSProperties = {
  background: "#fff", border: "1px solid var(--op-border)", borderRadius: 12,
  overflow: "hidden", boxShadow: "0 1px 4px rgba(0,0,0,0.06)", marginBottom: "1.25rem" };
const cardHeader: React.CSSProperties = { padding: "1rem 1.25rem", borderBottom: "1px solid var(--op-border)" };
const cardBody: React.CSSProperties = { padding: "1.25rem" };
const lbl: React.CSSProperties = { display: "block", fontSize: "0.75rem", fontWeight: 600, color: "var(--op-gray-700)", marginBottom: 4 };
const inp: React.CSSProperties = { width: "100%", padding: "0.375rem 0.625rem", border: "1px solid var(--op-border-strong)", borderRadius: 6, fontSize: "0.8125rem", fontFamily: "inherit", boxSizing: "border-box" };

function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label style={{ display: "flex", alignItems: "center", gap: "0.5rem", cursor: "pointer", fontSize: "0.8125rem", marginBottom: "0.75rem" }}>
      <input type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)} />
      {label}
    </label>
  );
}

export default function SettingsService() {
  const { t } = useTranslation();
  const qc = useQueryClient();

  const { data: config, isLoading } = useQuery<ServiceConfig>({
    queryKey: ["config-settings", "service"],
    queryFn: () => api.get("/api/config/settings/service").then(r => r.data.value ?? {}) });

  
  const [form, setForm] = useState<ServiceConfig>({
    workOrderPrefix: "WO-",
    defaultSLAHours: 8,
    autoAssignTechnicians: false,
    requirePhotoOnCompletion: false,
    enableCustomerSignoff: true,
    maintenanceReminderDays: 7,
    travelTimeTrackingEnabled: true,
    defaultSkillMatchRequired: true });

  React.useEffect(() => { if (config) setForm(config); }, [config]);

  const save = useMutation({
    mutationFn: () => api.put("/api/config/settings/service", { value: form }).then(r => r.data),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["config-settings", "service"] }); toast.success("Field service settings saved"); },
    onError: () => toast.error("Failed to save field service settings") });

  if (isLoading) return <div style={{ padding: "2rem", textAlign: "center", color: "var(--op-muted)" }}>Loading…</div>;

  return (
    <div>
      <div style={card}>
        <div style={cardHeader}>
          <h3 style={{ margin: 0, fontSize: "0.9375rem", fontWeight: 700, color: "var(--op-text)" }}>Work Orders</h3>
          <p style={{ margin: "2px 0 0", fontSize: "0.8125rem", color: "var(--op-muted)" }}>Work order numbering and SLA defaults</p>
        </div>
        <div style={cardBody}>
          <div className="grid-2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1rem", marginBottom: "1rem" }}>
            <div>
              <label style={lbl}>Work order number prefix</label>
              <input style={inp} value={form.workOrderPrefix}
                onChange={e => setForm(f => ({ ...f, workOrderPrefix: e.target.value }))} placeholder="WO-" />
            </div>
            <div>
              <label style={lbl}>Default SLA response time (hours)</label>
              <input style={inp} type="number" min={1} value={form.defaultSLAHours}
                onChange={e => setForm(f => ({ ...f, defaultSLAHours: parseInt(e.target.value) || 8 }))} />
            </div>
          </div>
          <Toggle checked={form.requirePhotoOnCompletion} onChange={v => setForm(f => ({ ...f, requirePhotoOnCompletion: v }))} label="Require photo evidence when marking work order complete" />
          <Toggle checked={form.enableCustomerSignoff} onChange={v => setForm(f => ({ ...f, enableCustomerSignoff: v }))} label="Enable customer digital sign-off on completion" />
        </div>
      </div>

      <div style={card}>
        <div style={cardHeader}>
          <h3 style={{ margin: 0, fontSize: "0.9375rem", fontWeight: 700, color: "var(--op-text)" }}>Technician Dispatch</h3>
          <p style={{ margin: "2px 0 0", fontSize: "0.8125rem", color: "var(--op-muted)" }}>Assignment and skill matching settings</p>
        </div>
        <div style={cardBody}>
          <Toggle checked={form.autoAssignTechnicians} onChange={v => setForm(f => ({ ...f, autoAssignTechnicians: v }))} label="Auto-assign technicians based on availability and location" />
          <Toggle checked={form.defaultSkillMatchRequired} onChange={v => setForm(f => ({ ...f, defaultSkillMatchRequired: v }))} label="Require skill match when assigning technicians" />
          <Toggle checked={form.travelTimeTrackingEnabled} onChange={v => setForm(f => ({ ...f, travelTimeTrackingEnabled: v }))} label="Track technician travel time separately" />
        </div>
      </div>

      <div style={card}>
        <div style={cardHeader}>
          <h3 style={{ margin: 0, fontSize: "0.9375rem", fontWeight: 700, color: "var(--op-text)" }}>Preventive Maintenance</h3>
          <p style={{ margin: "2px 0 0", fontSize: "0.8125rem", color: "var(--op-muted)" }}>Equipment maintenance reminder settings</p>
        </div>
        <div style={cardBody}>
          <label style={lbl}>Send maintenance reminder (days before due date)</label>
          <input style={{ ...inp, maxWidth: "10rem" }} type="number" min={1} value={form.maintenanceReminderDays}
            onChange={e => setForm(f => ({ ...f, maintenanceReminderDays: parseInt(e.target.value) || 7 }))} />
        </div>
      </div>

      <div style={{ display: "flex", justifyContent: "flex-end" }}>
        <button onClick={() => save.mutate()} disabled={save.isPending}
          style={{ padding: "0.5rem 1.25rem", background: "var(--op-accent)", color: "#fff", border: "none", borderRadius: 6, fontSize: "0.875rem", fontWeight: 600, cursor: "pointer", fontFamily: "inherit" }}>
          {save.isPending ? t("actions.saving", "Saving…") : t("actions.save", "Save changes")}
        </button>
      </div>
    </div>
  );
}


