import React, { useState, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import api from "@shared/lib/apiClient";

// ── Types ──────────────────────────────────────────────────────────────────

interface PreferenceMatrix {
  preferences: Record<string, Record<string, boolean | string>>;
  globalDefaults: Record<string, boolean | string>;
  eventTypes: string[];
  channels: string[];
}

// ── Event type display labels ──────────────────────────────────────────────

const EVENT_LABELS: Record<string, string> = {};

const EVENT_GROUPS: { label: string; events: string[] }[] = [
  {
    label: "salesCrm",
    events: ["deal_won", "deal_lost", "lead_status_changed", "lead_score_qualified", "account_health_critical", "quote_approved", "quote_rejected", "quote_sent"] },
  {
    label: "support",
    events: ["ticket_created", "ticket_updated", "ticket_escalated", "ticket_assigned", "sla_breach"] },
  {
    label: "projectsActivities",
    events: ["project_assigned", "project_updated", "activity_due", "comment_added", "mentioned", "workflow_task_assigned"] },
  {
    label: "finance",
    events: ["invoice_approved", "invoice_approval_required", "budget_overrun", "contract_renewal_due", "contract_expiring"] },
  {
    label: "hr",
    events: ["payroll_paid"] },
  {
    label: "presales",
    events: ["presales_request_created", "presales_request_assigned"] },
  {
    label: "system",
    events: ["system_alert", "job_failed", "password_reset", "invite_user", "nps_survey"] },
];

// ── Toggle component ───────────────────────────────────────────────────────

function Toggle({ checked, onChange, disabled }: { checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      style={{
        width: "36px", height: "20px",
        borderRadius: "10px",
        background: checked ? "var(--op-accent)" : "var(--op-gray-300)",
        border: "none",
        cursor: disabled ? "not-allowed" : "pointer",
        position: "relative",
        transition: "background 0.2s",
        opacity: disabled ? 0.5 : 1,
        flexShrink: 0 }}
    >
      <span style={{
        position: "absolute",
        top: "2px",
        left: checked ? "18px" : "2px",
        width: "16px", height: "16px",
        borderRadius: "50%",
        background: "#fff",
        transition: "left 0.2s",
        boxShadow: "0 1px 3px rgba(0,0,0,0.2)" }} />
    </button>
  );
}

// ── Main component ─────────────────────────────────────────────────────────

export default function NotificationSettings() {
  const { t } = useTranslation(["settings", "actions"]);
  const qc = useQueryClient();

  const { data: matrixData, isLoading } = useQuery<PreferenceMatrix>({
    queryKey: ["notification-prefs-matrix"],
    queryFn: () => api.get("/api/notifications/notification-preferences").then(r => r.data) });

  // Local state: preferences[eventType][channel] = boolean
  const [preferences, setPreferences] = useState<Record<string, Record<string, boolean>>>({});
  const [emailFrequencies, setEmailFrequencies] = useState<Record<string, string>>({});
  const [globalDefaults, setGlobalDefaults] = useState<Record<string, boolean>>({ in_app: true, email: true, push: false });
  const [globalEmailFrequency, setGlobalEmailFrequency] = useState("instant");
  const [activeGroup, setActiveGroup] = useState<string | null>(null);

  useEffect(() => {
    if (!matrixData) return;
    const eventTypes: string[] = Array.isArray(matrixData.eventTypes) ? matrixData.eventTypes : [];
    const channelList: string[] = Array.isArray(matrixData.channels) ? matrixData.channels : ["in_app", "email", "push"];

    const prefs: Record<string, Record<string, boolean>> = {};
    const freqs: Record<string, string> = {};

    for (const eventType of eventTypes) {
      prefs[eventType] = {};
      const serverPrefs = matrixData.preferences?.[eventType] ?? {};
      for (const channel of channelList) {
        const globalVal = matrixData.globalDefaults?.[channel];
        prefs[eventType]![channel] = channel in serverPrefs
          ? Boolean(serverPrefs[channel])
          : (typeof globalVal === "boolean" ? globalVal : true);
      }
      freqs[eventType] = String(serverPrefs["emailFrequency"] ?? matrixData.globalDefaults?.["emailFrequency"] ?? "instant");
    }

    const gd: Record<string, boolean> = {};
    for (const channel of channelList) {
      const v = matrixData.globalDefaults?.[channel];
      gd[channel] = typeof v === "boolean" ? v : true;
    }
    Promise.resolve().then(() => {
      setPreferences(prefs);
      setEmailFrequencies(freqs);
      setGlobalDefaults(gd);
      setGlobalEmailFrequency(String(matrixData.globalDefaults?.["emailFrequency"] ?? "instant"));
    });
  }, [matrixData]);

  const channels = matrixData?.channels ?? ["in_app", "email", "push"];

  const updatePrefs = useMutation({
    mutationFn: (data: { preferences: Record<string, Record<string, boolean | string>>; globalDefaults?: Record<string, boolean | string> }) =>
      api.patch("/api/notifications/notification-preferences", data).then(r => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["notification-prefs-matrix"] });
      toast.success(t("notifications.saved"));
    },
    onError: () => toast.error(t("notifications.saveFailed")) });

  function handleSave() {
    const prefsPayload: Record<string, Record<string, boolean | string>> = {};
    for (const [eventType, channelMap] of Object.entries(preferences)) {
      prefsPayload[eventType] = { ...channelMap };
      if (emailFrequencies[eventType]) {
        prefsPayload[eventType]!["emailFrequency"] = emailFrequencies[eventType]!;
      }
    }
    updatePrefs.mutate({
      preferences: prefsPayload,
      globalDefaults: {
        ...globalDefaults,
        emailFrequency: globalEmailFrequency } });
  }

  function toggleEvent(eventType: string, channel: string) {
    setPreferences(prev => ({
      ...prev,
      [eventType]: {
        ...prev[eventType],
        [channel]: !prev[eventType]?.[channel] } }));
  }

  function toggleGlobal(channel: string) {
    const newVal = !globalDefaults[channel];
    setGlobalDefaults(prev => ({ ...prev, [channel]: newVal }));
    // Also apply to all events
    setPreferences(prev => {
      const updated = { ...prev };
      for (const eventType of Object.keys(updated)) {
        updated[eventType] = { ...updated[eventType], [channel]: newVal };
      }
      return updated;
    });
  }

  function setAllForGroup(groupEvents: string[], channel: string, value: boolean) {
    setPreferences(prev => {
      const updated = { ...prev };
      for (const eventType of groupEvents) {
        updated[eventType] = { ...updated[eventType], [channel]: value };
      }
      return updated;
    });
  }

  if (isLoading) return <div className="op-spinner" style={{ margin: "3rem auto" }} />;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1.5rem" }}>

      {/* Global defaults card */}
      <div className="op-section-card">
        <div className="op-section-card__header" style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div>
            <h3 className="op-section-card__title" style={{ margin: 0 }}>{t("notifications.globalDefaults")}</h3>
            <p style={{ fontSize: "var(--text-sm)", color: "var(--op-text-muted)", margin: "0.25rem 0 0" }}>
              {t("notifications.globalDefaultsDesc")}
            </p>
          </div>
        </div>
        <div className="op-section-card__body">
          <div style={{ display: "flex", gap: "2rem", flexWrap: "wrap", alignItems: "flex-start" }}>
            {channels.map(channel => (
              <div key={channel} style={{ display: "flex", flexDirection: "column", gap: "0.5rem", minWidth: "120px" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                  <span style={{ fontSize: "1rem" }}>{t(`notifications.channel.${channel}`, channel)}</span>
                  <span style={{ fontWeight: 600, fontSize: "0.875rem" }}>{t(`notifications.channel.${channel}`, channel)}</span>
                  <Toggle
                    checked={globalDefaults[channel] ?? true}
                    onChange={() => toggleGlobal(channel)}
                  />
                </div>
                {channel === "email" && (globalDefaults["email"] ?? true) && (
                  <div style={{ marginLeft: "1.5rem" }}>
                    <label style={{ fontSize: "0.75rem", color: "var(--op-text-muted)", display: "block", marginBottom: "0.25rem" }}>
                      {t("notifications.columnEmailFrequency")}
                    </label>
                    <select
                      className="op-select"
                      value={globalEmailFrequency}
                      onChange={e => setGlobalEmailFrequency(e.target.value)}
                      style={{ fontSize: "0.75rem", padding: "0.25rem 0.5rem", maxWidth: "140px" }}
                    >
                      <option value="instant">{t("notifications.frequencyInstant")}</option>
                      <option value="daily">{t("notifications.frequencyDaily")}</option>
                      <option value="weekly">{t("notifications.frequencyWeekly")}</option>
                    </select>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Event × Channel matrix */}
      <div className="op-section-card">
        <div className="op-section-card__header">
          <h3 className="op-section-card__title" style={{ margin: 0 }}>{t("notifications.perEventTitle")}</h3>
          <p style={{ fontSize: "var(--text-sm)", color: "var(--op-text-muted)", margin: "0.25rem 0 0" }}>
            {t("notifications.perEventDesc")}
          </p>
        </div>
        <div className="op-section-card__body" style={{ padding: 0 }}>
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.8125rem" }}>
              <thead>
                <tr style={{ background: "var(--op-gray-50)", borderBottom: "2px solid var(--op-gray-200)" }}>
                  <th style={{ padding: "0.75rem 1rem", textAlign: "left", fontWeight: 700, color: "var(--op-gray-600)", fontSize: "0.75rem", textTransform: "uppercase", letterSpacing: "0.05em", minWidth: "200px" }}>
                    {t("notifications.columnEventType")}
                  </th>
                  {channels.map(channel => (
                    <th key={channel} style={{ padding: "0.75rem 1rem", textAlign: "center", fontWeight: 700, color: "var(--op-gray-600)", fontSize: "0.75rem", textTransform: "uppercase", letterSpacing: "0.05em", minWidth: "80px" }}>
                      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "0.25rem" }}>
                        <span>{t(`notifications.channel.${channel}`, channel)}</span>
                        <span>{t(`notifications.channel.${channel}`, channel)}</span>
                      </div>
                    </th>
                  ))}
                  <th style={{ padding: "0.75rem 1rem", textAlign: "left", fontWeight: 700, color: "var(--op-gray-600)", fontSize: "0.75rem", textTransform: "uppercase", letterSpacing: "0.05em", minWidth: "140px" }}>
                    {t("notifications.columnEmailFrequency")}
                  </th>
                </tr>
              </thead>
              <tbody>
                {EVENT_GROUPS.map(group => {
                  const isOpen = activeGroup === group.label || activeGroup === null;
                  return (
                    <React.Fragment key={group.label}>
                      {/* Group header row */}
                      <tr
                        style={{ background: "var(--op-gray-50)", cursor: "pointer" }}
                        onClick={() => setActiveGroup(activeGroup === group.label ? null : group.label)}
                      >
                        <td
                          colSpan={channels.length + 2}
                          style={{ padding: "0.5rem 1rem", fontWeight: 700, color: "var(--op-gray-700)", fontSize: "0.75rem", textTransform: "uppercase", letterSpacing: "0.06em" }}
                        >
                          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                            <span style={{ fontSize: "0.625rem", color: "var(--op-gray-400)", transform: isOpen ? "rotate(90deg)" : "none", transition: "transform 0.15s", display: "inline-block" }}>▶</span>
                            {t(`notifications.groups.${group.label}`, group.label)}
                            <span style={{ fontWeight: 400, color: "var(--op-gray-400)", fontSize: "0.7rem" }}>({group.events.length})</span>
                            {/* Quick toggle all for group */}
                            <div style={{ marginLeft: "auto", display: "flex", gap: "0.5rem" }} onClick={e => e.stopPropagation()}>
                              {channels.map(channel => {
                                const allOn = group.events.every(e => preferences[e]?.[channel] !== false);
                                return (
                                  <button
                                    key={channel}
                                    type="button"
                                    onClick={() => setAllForGroup(group.events, channel, !allOn)}
                                    style={{
                                      fontSize: "0.65rem", padding: "2px 6px",
                                      background: allOn ? "var(--op-info-bg)" : "var(--op-gray-50)",
                                      color: allOn ? "var(--op-badge-blue)" : "var(--op-muted)",
                                      border: `1px solid ${allOn ? "var(--op-info-bg)" : "var(--op-gray-200)"}`,
                                      borderRadius: "4px", cursor: "pointer",
                                      fontWeight: 600 }}
                                    title={t("notifications.toggleAllForGroup", {
                                      channel: t(`notifications.channel.${channel}`, channel),
                                      group: t(`notifications.groups.${group.label}`, group.label) })}
                                  >
                                    {t(`notifications.channel.${channel}`, channel)} {allOn ? t("notifications.allOn") : t("notifications.allOff")}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        </td>
                      </tr>

                      {/* Event rows */}
                      {isOpen && group.events.map((eventType, idx) => {
                        const label = t(`notifications.events.${eventType}`, EVENT_LABELS[eventType] ?? eventType);
                        const isLast = idx === group.events.length - 1;
                        return (
                          <tr
                            key={eventType}
                            style={{ borderBottom: isLast ? "2px solid var(--op-gray-200)" : "1px solid var(--op-gray-100)" }}
                            onMouseEnter={e => (e.currentTarget.style.background = "var(--op-bg)")}
                            onMouseLeave={e => (e.currentTarget.style.background = "")}
                          >
                            <td style={{ padding: "0.625rem 1rem 0.625rem 2rem", color: "var(--op-brand-lt)", fontWeight: 400 }}>
                              {label}
                            </td>
                            {channels.map(channel => (
                              <td key={channel} style={{ padding: "0.625rem 1rem", textAlign: "center" }}>
                                <Toggle
                                  checked={preferences[eventType]?.[channel] ?? true}
                                  onChange={() => toggleEvent(eventType, channel)}
                                />
                              </td>
                            ))}
                            <td style={{ padding: "0.625rem 1rem" }}>
                              {(preferences[eventType]?.["email"] ?? true) ? (
                                <select
                                  className="op-select"
                                  value={emailFrequencies[eventType] ?? "instant"}
                                  onChange={e => setEmailFrequencies(prev => ({ ...prev, [eventType]: e.target.value }))}
                                  style={{ fontSize: "0.75rem", padding: "0.25rem 0.5rem", maxWidth: "130px" }}
                                >
                                  <option value="instant">{t("notifications.frequencyInstant")}</option>
                                  <option value="daily">{t("notifications.frequencyDaily")}</option>
                                  <option value="weekly">{t("notifications.frequencyWeekly")}</option>
                                </select>
                              ) : (
                                <span style={{ fontSize: "0.75rem", color: "var(--op-gray-400)" }}>—</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Save button */}
      <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.75rem" }}>
        <button
          type="button"
          className="op-btn op-btn--secondary"
          onClick={() => qc.invalidateQueries({ queryKey: ["notification-prefs-matrix"] })}
          disabled={updatePrefs.isPending}
        >
          {t("notifications.reset")}
        </button>
        <button
          type="button"
          className="op-btn op-btn--primary"
          onClick={handleSave}
          disabled={updatePrefs.isPending}
        >
          {updatePrefs.isPending ? t("actions.saving") : t("notifications.save")}
        </button>
      </div>
    </div>
  );
}

