import React, { useState, useEffect } from "react";
import { useTranslation } from "react-i18next";
import api from "@shared/lib/apiClient";
import { Switch } from "@shared/ui-kit/primitives/Switch";

interface NotificationSetting {
  key: string;
  label: string;
  inApp: boolean;
  email: boolean;
}

const NOTIFICATION_TYPES: Array<{ key: string; labelKey: string; defaultLabel: string }> = [
  { key: "lead_assigned", labelKey: "notifications.settings.leadAssigned", defaultLabel: "Lead assigned to me" },
  { key: "ticket_updated", labelKey: "notifications.settings.ticketUpdated", defaultLabel: "Ticket updated" },
  { key: "ticket_assigned", labelKey: "notifications.settings.ticketAssigned", defaultLabel: "Ticket assigned to me" },
  { key: "quote_approved", labelKey: "notifications.settings.quoteApproved", defaultLabel: "Quote approved" },
  { key: "quote_rejected", labelKey: "notifications.settings.quoteRejected", defaultLabel: "Quote rejected" },
  { key: "project_milestone", labelKey: "notifications.settings.projectMilestone", defaultLabel: "Project milestone due" },
  { key: "mention", labelKey: "notifications.settings.mention", defaultLabel: "@Mention in comment" },
  { key: "system_alert", labelKey: "notifications.settings.systemAlert", defaultLabel: "System alerts" },
];

export default function NotificationSettings() {
  const { t } = useTranslation();
  const [settings, setSettings] = useState<NotificationSetting[]>(() =>
    NOTIFICATION_TYPES.map(nt => ({ key: nt.key, label: nt.defaultLabel, inApp: true, email: false }))
  );
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);

  useEffect(() => {
    const fetch = async () => {
      try {
        const { data } = await api.get("/api/notifications/settings");
        const prefs: Array<{ key: string; inApp: boolean; email: boolean }> = Array.isArray(data) ? data : data?.items ?? data?.preferences ?? [];
        if (prefs.length > 0) {
          setSettings(prev => prev.map(s => {
            const match = prefs.find(p => p.key === s.key);
            return match ? { ...s, inApp: match.inApp ?? true, email: match.email ?? false } : s;
          }));
        }
      } catch { /* use defaults */ }
      finally { setLoading(false); }
    };
    fetch();
  }, []);

  const handleToggle = (key: string, field: "inApp" | "email") => {
    setSettings(prev => prev.map(s => s.key === key ? { ...s, [field]: !s[field] } : s));
    setSuccess(false);
  };

  const handleSave = async () => {
    setSaving(true);
    setError("");
    setSuccess(false);
    try {
      await api.patch("/api/notifications/settings", {
        preferences: settings.map(s => ({ key: s.key, inApp: s.inApp, email: s.email }))
      });
      setSuccess(true);
      setTimeout(() => setSuccess(false), 2500);
    } catch {
      setError(t("notifications.settings.saveError", "Failed to save settings"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="op-page" style={{ maxWidth: "var(--content-max-md)", margin: "0 auto" }}>
      <div className="op-page-header">
        <h1 className="op-page-title">{t("notifications.settings.title", "Notification Settings")}</h1>
      </div>

      {error && (
        <div style={{ padding: "0.75rem", marginBottom: "1rem", borderRadius: 8, background: "var(--op-danger-bg)", color: "var(--op-danger)", fontSize: "0.8125rem" }}>
          {error}
        </div>
      )}

      <div className="op-section-card">
        <div className="card-header">
          <span className="card-title">{t("notifications.settings.notifyMe", "Notify me about")}</span>
          <div style={{ display: "flex", gap: "var(--op-space-6)" }}>
            <span style={{ fontSize: "0.75rem", color: "var(--op-muted)", fontWeight: 600, minWidth: "4rem", textAlign: "center" }}>
              {t("notifications.settings.inApp", "In-App")}
            </span>
            <span style={{ fontSize: "0.75rem", color: "var(--op-muted)", fontWeight: 600, minWidth: "4rem", textAlign: "center" }}>
              {t("notifications.settings.email", "Email")}
            </span>
          </div>
        </div>
        <div className="card-body" style={{ padding: 0 }}>
          {loading ? (
            <div style={{ padding: "2rem", textAlign: "center", color: "var(--op-muted)", fontSize: "0.875rem" }}>
              {t("common.loading", "Loading...")}
            </div>
          ) : (
            settings.map((setting, idx) => (
              <div key={setting.key} style={{
                display: "flex", alignItems: "center", justifyContent: "space-between",
                padding: "var(--space-4) var(--space-6)",
                borderBottom: idx < settings.length - 1 ? "1px solid var(--op-border)" : "none",
              }}>
                <span style={{ fontSize: "0.875rem", color: "var(--op-text)" }}>{setting.label}</span>
                <div style={{ display: "flex", gap: "var(--op-space-6)" }}>
                  <div style={{ minWidth: "4rem", display: "flex", justifyContent: "center" }}>
                    <Switch checked={setting.inApp} onChange={() => handleToggle(setting.key, "inApp")} />
                  </div>
                  <div style={{ minWidth: "4rem", display: "flex", justifyContent: "center" }}>
                    <Switch checked={setting.email} onChange={() => handleToggle(setting.key, "email")} />
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
        <div className="card-footer" style={{ justifyContent: "flex-end", alignItems: "center", gap: "0.75rem" }}>
          {success && (
            <span style={{ fontSize: "0.8125rem", color: "var(--op-accent)", fontWeight: 500 }}>
              {t("notifications.settings.saved", "Preferences saved")}
            </span>
          )}
          <button className="op-btn op-btn--primary" onClick={handleSave} disabled={loading || saving}>
            {saving ? t("common.saving", "Saving...") : t("notifications.settings.save", "Save preferences")}
          </button>
        </div>
      </div>
    </div>
  );
}

