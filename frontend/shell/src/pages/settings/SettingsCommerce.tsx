import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import api from "@shared/lib/apiClient";
import { toast } from "sonner";
import { useTranslation } from "react-i18next";

interface CommerceConfig {
  defaultBillingCycle: "monthly" | "annual";
  trialPeriodDays: number;
  gracePeriodDays: number;
  autoRenewEnabled: boolean;
  dunningEnabled: boolean;
  dunningMaxAttempts: number;
  dunningIntervalDays: number;
  invoicePrefix: string;
  taxInclusivePricing: boolean;
  prorationEnabled: boolean;
}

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

export default function SettingsCommerce() {
  const { t } = useTranslation();
  const qc = useQueryClient();

  const { data: config, isLoading } = useQuery<CommerceConfig>({
    queryKey: ["config-settings", "commerce"],
    queryFn: () => api.get("/api/config/settings/commerce").then(r => r.data.value ?? {}) });

  
  const [form, setForm] = useState<CommerceConfig>({
    defaultBillingCycle: "monthly",
    trialPeriodDays: 14,
    gracePeriodDays: 3,
    autoRenewEnabled: true,
    dunningEnabled: true,
    dunningMaxAttempts: 3,
    dunningIntervalDays: 3,
    invoicePrefix: "SUB-",
    taxInclusivePricing: false,
    prorationEnabled: true });

  React.useEffect(() => { if (config) setForm(config); }, [config]);

  const save = useMutation({
    mutationFn: () => api.put("/api/config/settings/commerce", { value: form }).then(r => r.data),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["config-settings", "commerce"] }); toast.success("Commerce settings saved"); },
    onError: () => toast.error("Failed to save commerce settings") });

  if (isLoading) return <div style={{ padding: "2rem", textAlign: "center", color: "var(--op-muted)" }}>Loading…</div>;

  return (
    <div>
      <div style={card}>
        <div style={cardHeader}>
          <h3 style={{ margin: 0, fontSize: "0.9375rem", fontWeight: 700, color: "var(--op-text)" }}>Subscription Defaults</h3>
          <p style={{ margin: "2px 0 0", fontSize: "0.8125rem", color: "var(--op-muted)" }}>Default billing cycle and trial settings</p>
        </div>
        <div style={cardBody}>
          <div className="grid-3" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "1rem", marginBottom: "1rem" }}>
            <div>
              <label style={lbl}>Default billing cycle</label>
              <select style={sel} value={form.defaultBillingCycle} onChange={e => setForm(f => ({ ...f, defaultBillingCycle: e.target.value as CommerceConfig["defaultBillingCycle"] }))}>
                <option value="monthly">Monthly</option>
                <option value="annual">Annual</option>
              </select>
            </div>
            <div>
              <label style={lbl}>Trial period (days)</label>
              <input style={inp} type="number" min={0} value={form.trialPeriodDays}
                onChange={e => setForm(f => ({ ...f, trialPeriodDays: parseInt(e.target.value) || 0 }))} />
            </div>
            <div>
              <label style={lbl}>Grace period after expiry (days)</label>
              <input style={inp} type="number" min={0} value={form.gracePeriodDays}
                onChange={e => setForm(f => ({ ...f, gracePeriodDays: parseInt(e.target.value) || 0 }))} />
            </div>
          </div>
          <Toggle checked={form.autoRenewEnabled} onChange={v => setForm(f => ({ ...f, autoRenewEnabled: v }))} label="Auto-renew subscriptions by default" />
          <Toggle checked={form.prorationEnabled} onChange={v => setForm(f => ({ ...f, prorationEnabled: v }))} label="Enable proration on plan upgrades/downgrades" />
          <Toggle checked={form.taxInclusivePricing} onChange={v => setForm(f => ({ ...f, taxInclusivePricing: v }))} label="Display tax-inclusive prices" />
        </div>
      </div>

      <div style={card}>
        <div style={cardHeader}>
          <h3 style={{ margin: 0, fontSize: "0.9375rem", fontWeight: 700, color: "var(--op-text)" }}>Dunning Management</h3>
          <p style={{ margin: "2px 0 0", fontSize: "0.8125rem", color: "var(--op-muted)" }}>Failed payment retry configuration</p>
        </div>
        <div style={cardBody}>
          <Toggle checked={form.dunningEnabled} onChange={v => setForm(f => ({ ...f, dunningEnabled: v }))} label="Enable automatic payment retry (dunning)" />
          {form.dunningEnabled && (
            <div className="grid-2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1rem", marginTop: "0.5rem" }}>
              <div>
                <label style={lbl}>Max retry attempts</label>
                <input style={inp} type="number" min={1} max={10} value={form.dunningMaxAttempts}
                  onChange={e => setForm(f => ({ ...f, dunningMaxAttempts: parseInt(e.target.value) || 3 }))} />
              </div>
              <div>
                <label style={lbl}>Retry interval (days)</label>
                <input style={inp} type="number" min={1} value={form.dunningIntervalDays}
                  onChange={e => setForm(f => ({ ...f, dunningIntervalDays: parseInt(e.target.value) || 3 }))} />
              </div>
            </div>
          )}
        </div>
      </div>

      <div style={card}>
        <div style={cardHeader}>
          <h3 style={{ margin: 0, fontSize: "0.9375rem", fontWeight: 700, color: "var(--op-text)" }}>Invoicing</h3>
          <p style={{ margin: "2px 0 0", fontSize: "0.8125rem", color: "var(--op-muted)" }}>Subscription invoice numbering</p>
        </div>
        <div style={cardBody}>
          <label style={lbl}>Invoice number prefix</label>
          <input style={{ ...inp, maxWidth: "16rem" }} value={form.invoicePrefix}
            onChange={e => setForm(f => ({ ...f, invoicePrefix: e.target.value }))} placeholder="e.g. SUB-" />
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


