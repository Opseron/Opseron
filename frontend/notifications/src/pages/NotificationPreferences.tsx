/**
 * NotificationPreferences — per-event-type delivery settings.
 *
 * Fetches GET /api/notifications/notification-preferences
 * Saves via PATCH /api/notifications/notification-preferences
 *
 * Renders a matrix: event type rows × channel columns (in-app, email).
 */

import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import api from "@shared/lib/apiClient";

const EVENT_TYPE_LABELS: Record<string, string> = {
  ticket_created:           "notifications.events.ticket_created",
  ticket_updated:           "notifications.events.ticket_updated",
  ticket_escalated:         "notifications.events.ticket_escalated",
  ticket_assigned:          "notifications.events.ticket_assigned",
  deal_won:                 "notifications.events.deal_won",
  deal_lost:                "notifications.events.deal_lost",
  project_assigned:         "notifications.events.project_assigned",
  project_updated:          "notifications.events.project_updated",
  comment_added:            "notifications.events.comment_added",
  mentioned:                "notifications.events.mentioned",
  presales_request_created: "notifications.events.presales_request_created",
  presales_request_assigned:"notifications.events.presales_request_assigned",
  quote_approved:           "notifications.events.quote_approved",
  quote_rejected:           "notifications.events.quote_rejected",
  system_alert:             "notifications.events.system_alert",
  lead_status_changed:      "notifications.events.lead_status_changed",
  invoice_approved:         "notifications.events.invoice_approved",
  payroll_paid:             "notifications.events.payroll_paid",
  contract_renewal_due:     "notifications.events.contract_renewal_due",
  activity_due:             "notifications.events.activity_due",
  budget_overrun:           "notifications.events.budget_overrun",
  contract_expiring:        "notifications.events.contract_expiring",
  sla_breach:               "notifications.events.sla_breach",
  nps_survey:               "notifications.events.nps_survey",
};

interface PrefsResponse {
  preferences: Record<string, Record<string, boolean | string>>;
  globalDefaults: Record<string, boolean | string>;
  eventTypes: string[];
  channels: string[];
}

function fetchPrefs(): Promise<PrefsResponse> {
  return api.get("/api/notifications/notification-preferences").then(r => r.data);
}

function savePrefs(body: {
  preferences: Record<string, Record<string, boolean | string>>;
  globalDefaults?: Record<string, boolean | string>;
}) {
  return api.patch("/api/notifications/notification-preferences", body).then(r => r.data);
}

export default function NotificationPreferences() {
  const qc = useQueryClient();
  const { t } = useTranslation("settings");
  const { data, isLoading } = useQuery<PrefsResponse>({
    queryKey: ["notification-preferences"],
    queryFn: fetchPrefs,
    staleTime: 60_000,
  });

  // Local editable state — mirrors the server matrix
  const [localPrefs, setLocalPrefs] = useState<Record<string, Record<string, boolean>>>({});
  const [dirty, setDirty] = useState(false);

  // Initialise local state once data loads
  React.useEffect(() => {
    if (!data) return;
    const init: Record<string, Record<string, boolean>> = {};
    for (const eventType of data.eventTypes) {
      init[eventType] = {
        in_app: Boolean(data.preferences[eventType]?.["in_app"] ?? data.globalDefaults["in_app"] ?? true),
        email:  Boolean(data.preferences[eventType]?.["email"]  ?? data.globalDefaults["email"]  ?? true),
      };
    }
    setLocalPrefs(init);
    setDirty(false);
  }, [data]);

  const mutation = useMutation({
    mutationFn: () =>
      savePrefs({
        preferences: Object.fromEntries(
          Object.entries(localPrefs).map(([k, v]) => [k, v as Record<string, boolean | string>]),
        ),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["notification-preferences"] });
      setDirty(false);
    },
  });

  const toggle = (eventType: string, channel: "in_app" | "email") => {
    setLocalPrefs(prev => ({
      ...prev,
      [eventType]: {
        ...prev[eventType],
        [channel]: !prev[eventType]?.[channel],
      },
    }));
    setDirty(true);
  };

  if (isLoading) {
    return (
      <div className="op-page-container" style={{ maxWidth: "var(--content-max-md)", margin: "0 auto" }}>
        <div className="op-page-header"><h1 className="op-page-header__title">{t("notifications.preferences")}</h1></div>
        <div className="op-card">
          {[1, 2, 3, 4, 5].map(i => (
            <div key={i} className="op-skeleton-bar" style={{ height: 44, background: "var(--op-gray-50)", margin: "0.5rem 1rem", borderRadius: 6 }} />
          ))}
        </div>
      </div>
    );
  }

  const eventTypes = data?.eventTypes ?? [];

  return (
    <div className="op-page-container" style={{ maxWidth: "var(--content-max-md)", margin: "0 auto" }}>
      <div className="op-page-header">
        <h1 className="op-page-header__title">{t("notifications.preferences")}</h1>
        <p className="op-page-header__sub" style={{ color: "var(--op-muted)", fontSize: "0.875rem", marginTop: "0.25rem" }}>
          {t("notifications.preferencesDesc")}
        </p>
      </div>

      <div className="op-card">
        {/* Header row */}
        <div className="op-section__header op-border-none">
          <span className="op-font-semibold op-text-xs op-uppercase op-tracking-wide op-text-muted op-text-center">
            {t("notifications.columnEventType")}
          </span>
          <span className="op-font-semibold op-text-xs op-uppercase op-tracking-wide op-text-muted op-text-center">
            {t("settings.notifications.channel.inApp")}
          </span>
          <span className="op-font-semibold op-text-xs op-uppercase op-tracking-wide op-text-muted op-text-center">
            {t("settings.notifications.channel.email")}
          </span>
        </div>

        {/* Event rows */}
        {eventTypes.map((eventType, i) => {
          const label = t(EVENT_TYPE_LABELS[eventType] ?? eventType.replace(/_/g, " "));
          const inApp = localPrefs[eventType]?.["in_app"] ?? true;
          const email = localPrefs[eventType]?.["email"] ?? true;

          return (
            <div
              key={eventType}
              className="op-flex op-items-center op-py-md op-px-lg op-border-b op-border-light"
              style={{ borderBottom: i < eventTypes.length - 1 ? "1px solid var(--op-gray-100)" : "none" }}
            >
              <span className="op-text-sm op-font-medium op-text-brand-lt" style={{ flex: "1 1 auto" }}>{label}</span>
              <div className="op-text-center" style={{ minWidth: "80px" }}>
                <Toggle checked={inApp} onChange={() => toggle(eventType, "in_app")} label={`${label} ${t("settings.notifications.channel.inApp")}`} />
              </div>
              <div className="op-text-center" style={{ minWidth: "80px" }}>
                <Toggle checked={email} onChange={() => toggle(eventType, "email")} label={`${label} ${t("settings.notifications.channel.email")}`} />
              </div>
            </div>
          );
        })}

        {/* Footer */}
        <div className="op-flex op-justify-end op-py-sm op-px-lg op-border-t op-border">
          <div className="op-flex op-gap-sm">
            {dirty && (
              <button
                type="button"
                onClick={() => { setDirty(false); qc.invalidateQueries({ queryKey: ["notification-preferences"] }); }}
                className="op-btn op-btn--secondary op-btn--sm"
                style={{
                  padding: "0.5rem 1rem", background: "none",
                  border: "1px solid var(--op-gray-200)", borderRadius: 6,
                  cursor: "pointer", fontSize: "0.875rem", color: "var(--op-muted)", fontFamily: "inherit",
                }}
              >
                {t("actions.discard")}
              </button>
            )}
            <button
              type="button"
              onClick={() => mutation.mutate()}
              disabled={!dirty || mutation.isPending}
              className="op-btn op-btn--primary op-btn--sm"
              style={{
                padding: "0.5rem 1rem",
                background: dirty ? "var(--op-chart-1)" : "var(--op-border)",
                border: "none", borderRadius: 6,
                cursor: dirty ? "pointer" : "default",
                fontSize: "0.875rem", color: dirty ? "#fff" : "var(--op-gray-400)",
                fontFamily: "inherit",
              }}
            >
              {mutation.isPending ? t("actions.saving") : t("actions.save")}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Toggle switch ────────────────────────────────────────────────────────

function Toggle({ checked, onChange, label }: { checked: boolean; onChange: () => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={onChange}
      style={{
        width: 36, height: 20,
        borderRadius: 10,
        background: checked ? "var(--op-chart-1)" : "var(--op-gray-300)",
        border: "none", cursor: "pointer",
        position: "relative", transition: "background 0.2s",
        padding: 0,
      }}
    >
      <span style={{
        position: "absolute",
        top: 2, left: checked ? 18 : 2,
        width: 16, height: 16,
        borderRadius: "50%",
        background: "#fff",
        transition: "left 0.2s",
        boxShadow: "0 1px 3px rgba(0,0,0,0.2)",
      }} />
    </button>
  );
}
