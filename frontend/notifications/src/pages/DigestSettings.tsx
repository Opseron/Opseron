/**
 * DigestSettings — configure daily/weekly email digest frequency.
 *
 * Fetches GET /api/notifications/digest-schedules
 * Saves via PUT /api/notifications/digest-schedules
 */

import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import api from "@shared/lib/apiClient";

interface DigestSchedule {
  frequency: "daily" | "weekly";
  timeOfDay: string;   // HH:MM
  timezone: string;
  enabled: boolean;
  dayOfWeek?: string | null;  // "0"–"6" for weekly
}

const DAY_LABELS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

const TIMEZONES = [
  "UTC",
  "America/New_York",
  "America/Chicago",
  "America/Denver",
  "America/Los_Angeles",
  "Europe/London",
  "Europe/Paris",
  "Europe/Berlin",
  "Asia/Dubai",
  "Asia/Kolkata",
  "Asia/Singapore",
  "Asia/Tokyo",
  "Australia/Sydney",
];

function fetchSchedule(): Promise<DigestSchedule> {
  return api.get("/api/notifications/digest-schedules").then(r => r.data);
}

function saveSchedule(body: DigestSchedule) {
  return api.put("/api/notifications/digest-schedules", body).then(r => r.data);
}

export default function DigestSettings() {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery<DigestSchedule>({
    queryKey: ["digest-schedule"],
    queryFn: fetchSchedule,
    staleTime: 60_000,
  });

  const [form, setForm] = useState<DigestSchedule>({
    frequency: "daily",
    timeOfDay: "08:00",
    timezone: "UTC",
    enabled: true,
    dayOfWeek: "1",
  });
  const [dirty, setDirty] = useState(false);

  React.useEffect(() => {
    if (!data) return;
    setForm({
      frequency: data.frequency as "daily" | "weekly",
      timeOfDay: data.timeOfDay ?? "08:00",
      timezone: data.timezone ?? "UTC",
      enabled: data.enabled ?? true,
      dayOfWeek: data.dayOfWeek ?? "1",
    });
    setDirty(false);
  }, [data]);

  const mutation = useMutation({
    mutationFn: () => saveSchedule(form),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["digest-schedule"] });
      setDirty(false);
    },
  });

  const update = <K extends keyof DigestSchedule>(key: K, value: DigestSchedule[K]) => {
    setForm(prev => ({ ...prev, [key]: value }));
    setDirty(true);
  };

  if (isLoading) {
    return (
      <div className="op-page-container" style={{ maxWidth: "var(--content-max-sm)", margin: "0 auto" }}>
        <div className="op-page-header"><h1 className="op-page-header__title">Digest Settings</h1></div>
        <div className="op-card op-card--pad-md">
          {[1, 2, 3].map(i => (
            <div key={i} className="op-skeleton-bar" style={{ height: 40, background: "var(--op-gray-50)", borderRadius: 6, marginBottom: "0.75rem" }} />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="op-page-container" style={{ maxWidth: "var(--content-max-sm)", margin: "0 auto" }}>
      <div className="op-page-header">
        <h1 className="op-page-header__title">Digest Settings</h1>
        <p className="op-page-header__sub" style={{ color: "var(--op-muted)", fontSize: "0.875rem", marginTop: "0.25rem" }}>
          Configure when to receive a summary of your unread notifications by email.
        </p>
      </div>

      <div className="op-card op-card--pad-md" style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>

        {/* Enable toggle */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div>
            <div style={{ fontSize: "0.9375rem", fontWeight: 600, color: "var(--op-brand-lt)" }}>Email digest</div>
            <div style={{ fontSize: "0.8125rem", color: "var(--op-muted)", marginTop: "0.125rem" }}>
              Receive a summary of unread notifications by email
            </div>
          </div>
          <EnableToggle checked={form.enabled} onChange={v => update("enabled", v)} />
        </div>

        {form.enabled && (
          <>
            <hr style={{ border: "none", borderTop: "1px solid var(--op-gray-100)", margin: 0 }} />

            {/* Frequency */}
            <div>
              <label style={{ display: "block", fontSize: "0.8125rem", fontWeight: 600, color: "var(--op-gray-600)", marginBottom: "0.5rem" }}>
                Frequency
              </label>
              <div style={{ display: "flex", gap: "0.75rem" }}>
                {(["daily", "weekly"] as const).map(freq => (
                  <button
                    key={freq}
                    type="button"
                    onClick={() => update("frequency", freq)}
                    style={{
                      padding: "0.5rem 1.25rem",
                      borderRadius: 6,
                      border: `2px solid ${form.frequency === freq ? "var(--op-chart-1)" : "var(--op-border)"}`,
                      background: form.frequency === freq ? "var(--op-accent-lt)" : "#fff",
                      color: form.frequency === freq ? "var(--op-chart-1)" : "var(--op-gray-600)",
                      fontWeight: form.frequency === freq ? 600 : 400,
                      cursor: "pointer", fontFamily: "inherit", fontSize: "0.875rem",
                    }}
                  >
                    {freq.charAt(0).toUpperCase() + freq.slice(1)}
                  </button>
                ))}
              </div>
            </div>

            {/* Day of week (weekly only) */}
            {form.frequency === "weekly" && (
              <div>
                <label style={{ display: "block", fontSize: "0.8125rem", fontWeight: 600, color: "var(--op-gray-600)", marginBottom: "0.5rem" }}>
                  Day of week
                </label>
                <select
                  value={form.dayOfWeek ?? "1"}
                  onChange={e => update("dayOfWeek", e.target.value)}
                  style={{
                    padding: "0.5rem 0.75rem", borderRadius: 6,
                    border: "1px solid var(--op-gray-200)", fontSize: "0.875rem",
                    fontFamily: "inherit", background: "#fff", color: "var(--op-brand-lt)",
                    outline: "none", cursor: "pointer",
                  }}
                >
                  {DAY_LABELS.map((day, i) => (
                    <option key={i} value={String(i)}>{day}</option>
                  ))}
                </select>
              </div>
            )}

            {/* Time of day */}
            <div>
              <label style={{ display: "block", fontSize: "0.8125rem", fontWeight: 600, color: "var(--op-gray-600)", marginBottom: "0.5rem" }}>
                Delivery time
              </label>
              <input
                type="time"
                value={form.timeOfDay}
                onChange={e => update("timeOfDay", e.target.value)}
                style={{
                  padding: "0.5rem 0.75rem", borderRadius: 6,
                  border: "1px solid var(--op-gray-200)", fontSize: "0.875rem",
                  fontFamily: "inherit", background: "#fff", color: "var(--op-brand-lt)",
                  outline: "none",
                }}
              />
            </div>

            {/* Timezone */}
            <div>
              <label style={{ display: "block", fontSize: "0.8125rem", fontWeight: 600, color: "var(--op-gray-600)", marginBottom: "0.5rem" }}>
                Timezone
              </label>
              <select
                value={form.timezone}
                onChange={e => update("timezone", e.target.value)}
                style={{
                  padding: "0.5rem 0.75rem", borderRadius: 6,
                  border: "1px solid var(--op-gray-200)", fontSize: "0.875rem",
                  fontFamily: "inherit", background: "#fff", color: "var(--op-brand-lt)",
                  outline: "none", cursor: "pointer", minWidth: 220,
                }}
              >
                {TIMEZONES.map(tz => (
                  <option key={tz} value={tz}>{tz}</option>
                ))}
              </select>
            </div>

            {/* Preview */}
            <div style={{
              background: "var(--op-bg)", border: "1px solid var(--op-gray-200)",
              borderRadius: 8, padding: "0.75rem 1rem",
              fontSize: "0.8125rem", color: "var(--op-gray-600)",
            }}>
              You will receive a{form.frequency === "weekly" ? " weekly" : " daily"} digest email
              {form.frequency === "weekly" ? ` every ${DAY_LABELS[parseInt(form.dayOfWeek ?? "1", 10)]}` : ""}
              {" "}at {form.timeOfDay} {form.timezone}.
              If there are no unread notifications, the digest will be skipped.
            </div>
          </>
        )}

        {/* Footer */}
        <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.5rem", paddingTop: "0.5rem" }}>
          {dirty && (
            <button
              type="button"
              onClick={() => { setDirty(false); qc.invalidateQueries({ queryKey: ["digest-schedule"] }); }}
              style={{
                padding: "0.5rem 1rem", background: "none",
                border: "1px solid var(--op-gray-200)", borderRadius: 6,
                cursor: "pointer", fontSize: "0.875rem", color: "var(--op-muted)", fontFamily: "inherit",
              }}
            >
              Discard
            </button>
          )}
          <button
            type="button"
            onClick={() => mutation.mutate()}
            disabled={!dirty || mutation.isPending}
            style={{
              padding: "0.5rem 1rem",
              background: dirty ? "var(--op-chart-1)" : "var(--op-border)",
              border: "none", borderRadius: 6,
              cursor: dirty ? "pointer" : "default",
              fontSize: "0.875rem", color: dirty ? "#fff" : "var(--op-gray-400)",
              fontFamily: "inherit",
            }}
          >
            {mutation.isPending ? "Saving…" : "Save settings"}
          </button>
        </div>
      </div>
    </div>
  );
}

function EnableToggle({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label="Enable email digest"
      onClick={() => onChange(!checked)}
      style={{
        width: 44, height: 24, borderRadius: 12,
        background: checked ? "var(--op-chart-1)" : "var(--op-gray-300)",
        border: "none", cursor: "pointer",
        position: "relative", transition: "background 0.2s",
        padding: 0, flexShrink: 0,
      }}
    >
      <span style={{
        position: "absolute",
        top: 3, left: checked ? 23 : 3,
        width: 18, height: 18,
        borderRadius: "50%",
        background: "#fff",
        transition: "left 0.2s",
        boxShadow: "0 1px 3px rgba(0,0,0,0.2)",
      }} />
    </button>
  );
}
