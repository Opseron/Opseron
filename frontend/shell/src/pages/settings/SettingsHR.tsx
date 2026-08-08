import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import api from "@shared/lib/apiClient";
import { toast } from "sonner";
import { useTranslation } from "react-i18next";

interface HRConfig {
  workWeekStart: string;
  workHoursPerDay: number;
  defaultLeaveAllowanceDays: number;
  probationPeriodDays: number;
  enableSelfServiceLeave: boolean;
  requireManagerApprovalForLeave: boolean;
  enablePerformanceReviews: boolean;
  reviewCycleDays: number;
}

const DAYS = ["Monday", "Sunday", "Saturday"];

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

export default function SettingsHR() {
  const { t } = useTranslation();
  const qc = useQueryClient();

  const { data: config, isLoading } = useQuery<HRConfig>({
    queryKey: ["config-settings", "hr"],
    queryFn: () => api.get("/api/config/settings/hr").then(r => r.data.value ?? {}) });

  
  const [form, setForm] = useState<HRConfig>({
    workWeekStart: "Monday",
    workHoursPerDay: 8,
    defaultLeaveAllowanceDays: 20,
    probationPeriodDays: 90,
    enableSelfServiceLeave: true,
    requireManagerApprovalForLeave: true,
    enablePerformanceReviews: true,
    reviewCycleDays: 180 });

  React.useEffect(() => { if (config) setForm(config); }, [config]);

  const save = useMutation({
    mutationFn: () => api.put("/api/config/settings/hr", { value: form }).then(r => r.data),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["config-settings", "hr"] }); toast.success("HR settings saved"); },
    onError: () => toast.error("Failed to save HR settings") });

  if (isLoading) return <div style={{ padding: "2rem", textAlign: "center", color: "var(--op-muted)" }}>Loading…</div>;

  return (
    <div>
      <div style={card}>
        <div style={cardHeader}>
          <h3 style={{ margin: 0, fontSize: "0.9375rem", fontWeight: 700, color: "var(--op-text)" }}>Work Schedule</h3>
          <p style={{ margin: "2px 0 0", fontSize: "0.8125rem", color: "var(--op-muted)" }}>Default working hours and week configuration</p>
        </div>
        <div style={cardBody}>
          <div className="grid-2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1rem" }}>
            <div>
              <label style={lbl}>Work week starts on</label>
              <select style={sel} value={form.workWeekStart} onChange={e => setForm(f => ({ ...f, workWeekStart: e.target.value }))}>
                {DAYS.map(d => <option key={d} value={d}>{d}</option>)}
              </select>
            </div>
            <div>
              <label style={lbl}>Work hours per day</label>
              <input style={inp} type="number" min={1} max={24} value={form.workHoursPerDay}
                onChange={e => setForm(f => ({ ...f, workHoursPerDay: parseInt(e.target.value) || 8 }))} />
            </div>
          </div>
        </div>
      </div>

      <div style={card}>
        <div style={cardHeader}>
          <h3 style={{ margin: 0, fontSize: "0.9375rem", fontWeight: 700, color: "var(--op-text)" }}>Leave Management</h3>
          <p style={{ margin: "2px 0 0", fontSize: "0.8125rem", color: "var(--op-muted)" }}>Leave allowances and approval settings</p>
        </div>
        <div style={cardBody}>
          <div className="grid-2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1rem", marginBottom: "1rem" }}>
            <div>
              <label style={lbl}>Default annual leave (days)</label>
              <input style={inp} type="number" min={0} value={form.defaultLeaveAllowanceDays}
                onChange={e => setForm(f => ({ ...f, defaultLeaveAllowanceDays: parseInt(e.target.value) || 0 }))} />
            </div>
            <div>
              <label style={lbl}>Probation period (days)</label>
              <input style={inp} type="number" min={0} value={form.probationPeriodDays}
                onChange={e => setForm(f => ({ ...f, probationPeriodDays: parseInt(e.target.value) || 0 }))} />
            </div>
          </div>
          <Toggle checked={form.enableSelfServiceLeave} onChange={v => setForm(f => ({ ...f, enableSelfServiceLeave: v }))} label="Allow employees to submit leave requests" />
          <Toggle checked={form.requireManagerApprovalForLeave} onChange={v => setForm(f => ({ ...f, requireManagerApprovalForLeave: v }))} label="Require manager approval for leave requests" />
        </div>
      </div>

      <div style={card}>
        <div style={cardHeader}>
          <h3 style={{ margin: 0, fontSize: "0.9375rem", fontWeight: 700, color: "var(--op-text)" }}>Performance Reviews</h3>
          <p style={{ margin: "2px 0 0", fontSize: "0.8125rem", color: "var(--op-muted)" }}>Performance review cycle configuration</p>
        </div>
        <div style={cardBody}>
          <Toggle checked={form.enablePerformanceReviews} onChange={v => setForm(f => ({ ...f, enablePerformanceReviews: v }))} label="Enable performance reviews" />
          {form.enablePerformanceReviews && (
            <div style={{ marginTop: "0.75rem" }}>
              <label style={lbl}>Review cycle (days)</label>
              <input style={{ ...inp, maxWidth: "12rem" }} type="number" min={30} value={form.reviewCycleDays}
                onChange={e => setForm(f => ({ ...f, reviewCycleDays: parseInt(e.target.value) || 180 }))} />
            </div>
          )}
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


