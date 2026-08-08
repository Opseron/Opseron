import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import api from "@shared/lib/apiClient";
import { toast } from "sonner";

interface MarketingConfig {
  defaultSenderName: string;
  defaultSenderEmail: string;
  unsubscribeFooterEnabled: boolean;
  leadScoringModel: "simple" | "ml";
  emailTrackingEnabled: boolean;
  utmAutoTagging: boolean;
  campaignApprovalRequired: boolean;
  maxEmailsPerDayPerContact: number;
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

export default function SettingsMarketing() {
  const { t } = useTranslation();
  const qc = useQueryClient();

  const { data: config, isLoading } = useQuery<MarketingConfig>({
    queryKey: ["config-settings", "marketing"],
    queryFn: () => api.get("/api/config/settings/marketing").then(r => r.data.value ?? {}) });

  const [form, setForm] = useState<MarketingConfig>({
    defaultSenderName: "",
    defaultSenderEmail: "",
    unsubscribeFooterEnabled: true,
    leadScoringModel: "simple",
    emailTrackingEnabled: true,
    utmAutoTagging: true,
    campaignApprovalRequired: false,
    maxEmailsPerDayPerContact: 3 });

  React.useEffect(() => { if (config) setForm(config); }, [config]);

  const save = useMutation({
    mutationFn: () => api.put("/api/config/settings/marketing", { value: form }).then(r => r.data),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["config-settings", "marketing"] }); toast.success("Marketing settings saved"); },
    onError: () => toast.error("Failed to save marketing settings") });

  if (isLoading) return <div style={{ padding: "2rem", textAlign: "center", color: "var(--op-muted)" }}>{t("actions.loading")}</div>;

  return (
    <div>
      <div style={card}>
        <div style={cardHeader}>
          <h3 style={{ margin: 0, fontSize: "0.9375rem", fontWeight: 700, color: "var(--op-text)" }}>{t("settingsMarketing.emailSending")}</h3>
          <p style={{ margin: "2px 0 0", fontSize: "0.8125rem", color: "var(--op-muted)" }}>{t("settingsMarketing.emailSendingSubtitle")}</p>
        </div>
        <div style={cardBody}>
          <div className="grid-2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1rem", marginBottom: "1rem" }}>
            <div>
              <label style={lbl}>{t("settingsMarketing.defaultSenderName")}</label>
              <input style={inp} value={form.defaultSenderName} onChange={e => setForm(f => ({ ...f, defaultSenderName: e.target.value }))} placeholder={t("settingsMarketing.defaultSenderNamePlaceholder")} />
            </div>
            <div>
              <label style={lbl}>{t("settingsMarketing.defaultSenderEmail")}</label>
              <input style={inp} type="email" value={form.defaultSenderEmail} onChange={e => setForm(f => ({ ...f, defaultSenderEmail: e.target.value }))} placeholder={t("settingsMarketing.defaultSenderEmailPlaceholder")} />
            </div>
          </div>
          <Toggle checked={form.unsubscribeFooterEnabled} onChange={v => setForm(f => ({ ...f, unsubscribeFooterEnabled: v }))} label={t("settingsMarketing.unsubscribeFooter")} />
          <div>
            <label style={lbl}>{t("settingsMarketing.maxEmailsPerDay")}</label>
            <input style={{ ...inp, maxWidth: "10rem" }} type="number" min={1} value={form.maxEmailsPerDayPerContact}
              onChange={e => setForm(f => ({ ...f, maxEmailsPerDayPerContact: parseInt(e.target.value) || 1 }))} />
          </div>
        </div>
      </div>

      <div style={card}>
        <div style={cardHeader}>
          <h3 style={{ margin: 0, fontSize: "0.9375rem", fontWeight: 700, color: "var(--op-text)" }}>{t("settingsMarketing.leadScoringTracking")}</h3>
          <p style={{ margin: "2px 0 0", fontSize: "0.8125rem", color: "var(--op-muted)" }}>{t("settingsMarketing.leadScoringSubtitle")}</p>
        </div>
        <div style={cardBody}>
          <div style={{ marginBottom: "1rem" }}>
            <label style={lbl}>{t("settingsMarketing.leadScoringModel")}</label>
            <select style={{ ...sel, maxWidth: "16rem" }} value={form.leadScoringModel} onChange={e => setForm(f => ({ ...f, leadScoringModel: e.target.value as MarketingConfig["leadScoringModel"] }))}>
              <option value="simple">{t("settingsMarketing.scoringSimple")}</option>
              <option value="ml">{t("settingsMarketing.scoringMl")}</option>
            </select>
          </div>
          <Toggle checked={form.emailTrackingEnabled} onChange={v => setForm(f => ({ ...f, emailTrackingEnabled: v }))} label={t("settingsMarketing.trackEmailOpens")} />
          <Toggle checked={form.utmAutoTagging} onChange={v => setForm(f => ({ ...f, utmAutoTagging: v }))} label={t("settingsMarketing.utmAutoTagging")} />
        </div>
      </div>

      <div style={card}>
        <div style={cardHeader}>
          <h3 style={{ margin: 0, fontSize: "0.9375rem", fontWeight: 700, color: "var(--op-text)" }}>{t("settingsMarketing.campaignWorkflow")}</h3>
          <p style={{ margin: "2px 0 0", fontSize: "0.8125rem", color: "var(--op-muted)" }}>{t("settingsMarketing.campaignWorkflowSubtitle")}</p>
        </div>
        <div style={cardBody}>
          <Toggle checked={form.campaignApprovalRequired} onChange={v => setForm(f => ({ ...f, campaignApprovalRequired: v }))} label={t("settingsMarketing.requireApproval")} />
        </div>
      </div>

      <div style={{ display: "flex", justifyContent: "flex-end" }}>
        <button onClick={() => save.mutate()} disabled={save.isPending}
          style={{ padding: "0.5rem 1.25rem", background: "var(--op-accent)", color: "#fff", border: "none", borderRadius: 6, fontSize: "0.875rem", fontWeight: 600, cursor: "pointer", fontFamily: "inherit" }}>
          {save.isPending ? t("actions.saving") : t("settingsMarketing.saveChanges")}
        </button>
      </div>
    </div>
  );
}
