import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { useQuery, useMutation } from "@tanstack/react-query";
import api from "@shared/lib/apiClient";

interface ReportDefinition {
  id: string;
  name: string;
}

const FREQ_PRESETS = [
  { label: "Daily at 9:00",        cron: "0 9 * * *" },
  { label: "Weekly (Mon 9:00)",     cron: "0 9 * * 1" },
  { label: "Monthly (1st at 9:00)", cron: "0 9 1 * *" },
  { label: "Custom cron…",          cron: "" },
];

async function fetchReportDefs(): Promise<ReportDefinition[]> {
  const { data } = await api.get("/api/reports/reports");
  return Array.isArray(data) ? data : data.items ?? data.reports ?? [];
}

async function createSchedule(payload: {
  reportDefinitionId: string;
  cronExpression: string;
  recipients: string[];
}): Promise<unknown> {
  const { data } = await api.post("/api/reports/schedules", payload);
  return data;
}

export default function ScheduleForm() {
  const { t: _t } = useTranslation();
  const navigate = useNavigate();
  const [reportId, setReportId] = useState("");
  const [freqPreset, setFreqPreset] = useState(FREQ_PRESETS[0].cron);
  const [customCron, setCustomCron] = useState("");
  const [emailInput, setEmailInput] = useState("");
  const [recipients, setRecipients] = useState<string[]>([]);
  const [formError, setFormError] = useState<string | null>(null);

  const { data: reports, isLoading: reportsLoading } = useQuery({
    queryKey: ["reports", "definitions"],
    queryFn: fetchReportDefs,
  });

  const createMutation = useMutation({
    mutationFn: createSchedule,
    onSuccess: () => navigate("/scheduled"),
    onError: (err: Error) => setFormError(err.message),
  });

  const isCustom = freqPreset === "";
  const cronExpression = isCustom ? customCron : freqPreset;

  function addEmail() {
    const email = emailInput.trim();
    if (!email) return;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setFormError("Invalid email address.");
      return;
    }
    if (recipients.includes(email)) {
      setFormError("Email already added.");
      return;
    }
    setRecipients((prev) => [...prev, email]);
    setEmailInput("");
    setFormError(null);
  }

  function removeEmail(email: string) {
    setRecipients((prev) => prev.filter((e) => e !== email));
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!reportId) { setFormError("Please select a report."); return; }
    if (!cronExpression.trim()) { setFormError("Please select or enter a schedule frequency."); return; }
    if (recipients.length === 0) { setFormError("Add at least one recipient email."); return; }
    setFormError(null);
    createMutation.mutate({ reportDefinitionId: reportId, cronExpression, recipients });
  }

  return (
    <div className="op-page op-max-w-2xl">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-header__title">New Schedule</h1>
          <p className="op-page-header__sub">Automate report delivery on a recurring schedule</p>
        </div>
      </div>

      <form className="op-card op-card--pad-lg" onSubmit={handleSubmit}>
        {/* Report selector */}
        <div className="op-form-field">
          <label className="op-form-field__label" htmlFor="sched-report">Target Report</label>
          <select
            id="sched-report"
            className="op-select"
            value={reportId}
            onChange={(e) => setReportId(e.target.value)}
            required
            disabled={reportsLoading}
          >
            <option value="">Select a report…</option>
            {(Array.isArray(reports) ? reports : []).map((r) => (
              <option key={r.id} value={r.id}>{r.name}</option>
            ))}
          </select>
        </div>

        {/* Frequency picker */}
        <div className="op-form-field">
          <label className="op-form-field__label" htmlFor="sched-freq">Frequency</label>
          <select
            id="sched-freq"
            className="op-select"
            value={freqPreset}
            onChange={(e) => setFreqPreset(e.target.value)}
          >
            {FREQ_PRESETS.map((p) => (
              <option key={p.label} value={p.cron}>{p.label}</option>
            ))}
          </select>
        </div>

        {isCustom && (
          <div className="op-form-field">
            <label className="op-form-field__label" htmlFor="sched-cron">Cron Expression</label>
            <input
              id="sched-cron"
              className="op-input"
              placeholder="e.g. 0 8 * * 1-5"
              value={customCron}
              onChange={(e) => setCustomCron(e.target.value)}
            />
            <div className="op-form-field__help">
              Standard 5-field cron: minute hour day month weekday
            </div>
          </div>
        )}

        {/* Recipient list */}
        <div className="op-form-field">
          <label className="op-form-field__label">Recipients</label>
          <div className="op-inline op-inline--gap-sm">
            <input
              className="op-input"
              type="email"
              placeholder="name@example.com"
              value={emailInput}
              onChange={(e) => setEmailInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addEmail(); } }}
            />
            <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={addEmail}>
              Add
            </button>
          </div>
          {recipients.length > 0 && (
            <div className="op-inline op-inline--wrap op-inline--gap-xs op-mt-sm">
              {recipients.map((email) => (
                <span
                  key={email}
                  className="op-badge op-badge--neutral op-inline op-inline--align-center op-inline--gap-xs"
                >
                  {email}
                  <button
                    type="button"
                    className="op-btn op-btn--ghost op-btn--icon op-btn--xs"
                    onClick={() => removeEmail(email)}
                    aria-label={`Remove ${email}`}
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          )}
        </div>

        {formError && (
          <div className="op-alert op-alert--danger op-mb-md">{formError}</div>
        )}

        <div className="op-form-actions op-form-actions--right">
          <button type="button" className="op-btn op-btn--ghost" onClick={() => navigate("/scheduled")}>
            Cancel
          </button>
          <button type="submit" className="op-btn op-btn--primary" disabled={createMutation.isPending}>
            {createMutation.isPending ? "Saving…" : "Create Schedule"}
          </button>
        </div>
      </form>
    </div>
  );
}