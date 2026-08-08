import { customFetch } from "@workspace/api-client-react";
import { useTranslation } from "react-i18next";
import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  format,
  startOfMonth,
  endOfMonth,
  eachDayOfInterval,
  getDay,
  addMonths,
  subMonths,
} from "date-fns";

interface CapacityCalendar {
  id: string;
  name: string;
  standardStartTime: string;
  standardEndTime: string;
  workDays: string[];
  isDefault: boolean;
}

interface CapacityException {
  id: string;
  calendarId: string;
  exceptionDate: string;
  exceptionType: "holiday" | "planned_downtime";
  notes?: string;
}

const DAY_NAMES = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const DAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const WORK_DAYS_OPTIONS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];

async function fetchCalendars(): Promise<CapacityCalendar[]> {
  return customFetch<CapacityCalendar[]>("/api/mrp/capacity-calendars");
}

async function createCalendar(payload: Omit<CapacityCalendar, "id">): Promise<CapacityCalendar> {
  return customFetch<CapacityCalendar>("/api/mrp/capacity-calendars", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

async function updateCalendar(
  id: string,
  payload: Omit<CapacityCalendar, "id">,
): Promise<{ calendar: CapacityCalendar; capacityConflicts: unknown[] }> {
  return customFetch<{ calendar: CapacityCalendar; capacityConflicts: unknown[] }>(`/api/mrp/capacity-calendars/${id}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

async function addException(
  calendarId: string,
  payload: { exceptionDate: string; exceptionType: string; notes?: string },
): Promise<CapacityException> {
  return customFetch<CapacityException>(`/api/mrp/capacity-calendars/${calendarId}/exceptions`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

async function removeException(calendarId: string, exceptionId: string): Promise<void> {
  await customFetch<void>(
    `/api/mrp/capacity-calendars/${calendarId}/exceptions/${exceptionId}`,
    { method: "DELETE" },
  );
}

const EMPTY_CALENDAR = {
  name: "",
  standardStartTime: "08:00",
  standardEndTime: "17:00",
  workDays: ["mon", "tue", "wed", "thu", "fri"],
  isDefault: false,
};

export default function CapacityCalendarPage() {
  const { t: _t } = useTranslation();
  const qc = useQueryClient();
  const [currentMonth, setCurrentMonth] = useState(new Date());
  const [selectedCalendarId, setSelectedCalendarId] = useState<string | null>(null);
  const [showCalendarForm, setShowCalendarForm] = useState(false);
  const [calendarForm, setCalendarForm] = useState(EMPTY_CALENDAR);
  const [editingCalendar, setEditingCalendar] = useState<CapacityCalendar | null>(null);
  const [exceptionModal, setExceptionModal] = useState<{ date: string } | null>(null);
  const [exceptionType, setExceptionType] = useState<"holiday" | "planned_downtime">("holiday");
  const [exceptionNotes, setExceptionNotes] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  const calendarsQuery = useQuery({
    queryKey: ["mrp", "capacity-calendars"],
    queryFn: fetchCalendars,
  });

  React.useEffect(() => {
    if (calendarsQuery.data && !selectedCalendarId && calendarsQuery.data.length > 0) {
      const def = calendarsQuery.data.find((c) => c.isDefault) ?? calendarsQuery.data[0];
      if (def) setSelectedCalendarId(def.id);
    }
  }, [calendarsQuery.data, selectedCalendarId]);

  const selectedCalendar = calendarsQuery.data?.find((c) => c.id === selectedCalendarId) ?? null;

  // Exceptions are persisted via POST/DELETE under /capacity-calendars/:id/exceptions.
  // The list query reads them back on selection (backend returns a bare array, or
  // 404s when the endpoint is not yet wired — degraded to an empty list so the
  // calendar grid still renders and POST/DELETE still update the cache below).
  const exceptionsKey: ReadonlyArray<string | null> = ["mrp", "capacity-calendars", selectedCalendarId, "exceptions"];
  const exceptionsQuery = useQuery({
    queryKey: exceptionsKey,
    queryFn: async () => {
      if (!selectedCalendarId) return [] as CapacityException[];
      try {
        const res = await customFetch<CapacityException[]>(`/api/mrp/capacity-calendars/${selectedCalendarId}/exceptions`);
        return Array.isArray(res) ? res : [];
      } catch {
        return [] as CapacityException[];
      }
    },
    enabled: !!selectedCalendarId,
    retry: false,
  });

  const exceptions = exceptionsQuery.data ?? [];

  const createMutation = useMutation({
    mutationFn: createCalendar,
    onSuccess: (cal: CapacityCalendar) => {
      qc.invalidateQueries({ queryKey: ["mrp", "capacity-calendars"] });
      setSelectedCalendarId(cal.id);
      setShowCalendarForm(false);
      setCalendarForm(EMPTY_CALENDAR);
      setFormError(null);
    },
    onError: (err: Error) => setFormError(err.message),
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, data }: { id: string; data: Omit<CapacityCalendar, "id"> }) =>
      updateCalendar(id, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["mrp", "capacity-calendars"] });
      setEditingCalendar(null);
      setFormError(null);
    },
    onError: (err: Error) => setFormError(err.message),
  });

  const addExceptionMutation = useMutation({
    mutationFn: ({ date }: { date: string }) =>
      addException(selectedCalendarId!, {
        exceptionDate: date,
        exceptionType,
        notes: exceptionNotes || undefined,
      }),
    onSuccess: (exc: CapacityException) => {
      qc.setQueryData<CapacityException[]>(exceptionsKey, (prev) => [...(prev ?? []), exc]);
      setExceptionModal(null);
      setExceptionNotes("");
    },
  });

  const removeExceptionMutation = useMutation({
    mutationFn: ({ exceptionId }: { exceptionId: string }) =>
      removeException(selectedCalendarId!, exceptionId),
    onSuccess: (_: void, { exceptionId }: { exceptionId: string }) => {
      qc.setQueryData<CapacityException[]>(exceptionsKey, (prev) => (prev ?? []).filter((e) => e.id !== exceptionId));
    },
  });

  // Build calendar grid
  const monthStart = startOfMonth(currentMonth);
  const monthEnd = endOfMonth(currentMonth);
  const days = eachDayOfInterval({ start: monthStart, end: monthEnd });
  const startPad = getDay(monthStart);

  function getExceptionForDate(date: Date): CapacityException | undefined {
    const dateStr = format(date, "yyyy-MM-dd");
    return exceptions.find((e) => e.exceptionDate === dateStr);
  }

  function isWorkDay(date: Date): boolean {
    if (!selectedCalendar) return false;
    const dayName = DAY_NAMES[getDay(date)];
    return selectedCalendar.workDays.includes(dayName);
  }

  function getDayStyle(date: Date): React.CSSProperties {
    const exc = getExceptionForDate(date);
    if (exc) {
      return {
        background: exc.exceptionType === "holiday" ? "var(--op-danger-bg)" : "var(--op-warning-bg)",
        border: `1px solid ${exc.exceptionType === "holiday" ? "var(--op-danger-bg)" : "var(--op-chart-4)"}`,
      };
    }
    if (isWorkDay(date)) {
      return { background: "var(--op-accent-lt)", border: "1px solid var(--op-success-bg)" };
    }
    return { background: "var(--op-bg)", border: "1px solid var(--op-border)" };
  }

  function handleCalendarFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (editingCalendar) {
      updateMutation.mutate({ id: editingCalendar.id, data: calendarForm });
    } else {
      createMutation.mutate(calendarForm);
    }
  }

  function startEdit(cal: CapacityCalendar) {
    setEditingCalendar(cal);
    setCalendarForm({
      name: cal.name,
      standardStartTime: cal.standardStartTime,
      standardEndTime: cal.standardEndTime,
      workDays: [...cal.workDays],
      isDefault: cal.isDefault,
    });
    setShowCalendarForm(true);
  }

  function toggleWorkDay(day: string) {
    setCalendarForm((f) => ({
      ...f,
      workDays: f.workDays.includes(day)
        ? f.workDays.filter((d) => d !== day)
        : [...f.workDays, day],
    }));
  }

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">Capacity Calendar</h1>
          <p className="op-page-subtitle">Configure production hours, holidays, and planned downtime</p>
        </div>
        <div className="op-header-actions">
          <button
            className="op-btn op-btn--primary"
            onClick={() => {
              setEditingCalendar(null);
              setCalendarForm(EMPTY_CALENDAR);
              setShowCalendarForm(!showCalendarForm);
            }}
          >
            + New Calendar
          </button>
        </div>
      </div>

      {/* Calendar selector */}
      {(calendarsQuery.data?.length ?? 0) > 0 && (
        <div className="op-filter-bar" style={{ marginBottom: "1rem" }}>
          <div className="op-form-field" style={{ margin: 0 }}>
            <label className="op-form-field__label" htmlFor="cal-select">Calendar</label>
            <select
              id="cal-select"
              className="op-select"
              style={{ width: "16rem" }}
              value={selectedCalendarId ?? ""}
              onChange={(e) => setSelectedCalendarId(e.target.value)}
            >
              {(Array.isArray(calendarsQuery.data) ? calendarsQuery.data : []).map((c: CapacityCalendar) => (
                <option key={c.id} value={c.id}>
                  {c.name} {c.isDefault ? "(default)" : ""}
                </option>
              ))}
            </select>
          </div>
          {selectedCalendar && (
            <button
              className="op-btn op-btn--ghost op-btn--sm"
              style={{ alignSelf: "flex-end" }}
              onClick={() => startEdit(selectedCalendar)}
            >
              Edit
            </button>
          )}
        </div>
      )}

      {/* Calendar config form */}
      {showCalendarForm && (
        <form className="op-card op-card--pad-md op-form" onSubmit={handleCalendarFormSubmit}>
          <div className="op-form-grid op-grid--3">
            <div className="op-form-field">
              <label className="op-form-field__label" htmlFor="cal-name">Calendar Name</label>
              <input
                id="cal-name"
                className="op-input"
                value={calendarForm.name}
                onChange={(e) => setCalendarForm((f) => ({ ...f, name: e.target.value }))}
                required
              />
            </div>
            <div className="op-form-field">
              <label className="op-form-field__label" htmlFor="cal-start">Start Time</label>
              <input
                id="cal-start"
                className="op-input"
                type="time"
                value={calendarForm.standardStartTime}
                onChange={(e) => setCalendarForm((f) => ({ ...f, standardStartTime: e.target.value }))}
                required
              />
            </div>
            <div className="op-form-field">
              <label className="op-form-field__label" htmlFor="cal-end">End Time</label>
              <input
                id="cal-end"
                className="op-input"
                type="time"
                value={calendarForm.standardEndTime}
                onChange={(e) => setCalendarForm((f) => ({ ...f, standardEndTime: e.target.value }))}
                required
              />
            </div>
          </div>
          <div className="op-form-field">
            <label className="op-form-field__label">Work Days</label>
            <div className="op-inline op-inline--wrap op-inline--gap-xs">
              {WORK_DAYS_OPTIONS.map((day) => (
                <label
                  key={day}
                  className="op-badge"
                  style={{
                    cursor: "pointer",
                    padding: "0.25rem 0.5rem",
                    borderRadius: "4px",
                    background: calendarForm.workDays.includes(day)
                      ? "var(--op-accent)"
                      : "var(--op-bg)",
                    color: calendarForm.workDays.includes(day) ? "#fff" : "inherit",
                    fontSize: "0.85rem",
                  }}
                >
                  <input
                    type="checkbox"
                    style={{ display: "none" }}
                    checked={calendarForm.workDays.includes(day)}
                    onChange={() => toggleWorkDay(day)}
                  />
                  {day.charAt(0).toUpperCase() + day.slice(1)}
                </label>
              ))}
            </div>
          </div>
          <div className="op-form-field">
            <label className="op-inline op-inline--align-center op-inline--gap-sm" style={{ cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={calendarForm.isDefault}
                onChange={(e) => setCalendarForm((f) => ({ ...f, isDefault: e.target.checked }))}
              />
              Set as default calendar
            </label>
          </div>
          {formError && (
            <div className="op-alert op-alert--danger" style={{ marginBottom: "0.75rem" }}>
              {formError}
            </div>
          )}
          <div className="op-form-actions op-form-actions--right">
            <button
              type="submit"
              className="op-btn op-btn--primary op-btn--sm"
              disabled={createMutation.isPending || updateMutation.isPending}
            >
              {createMutation.isPending || updateMutation.isPending ? "Saving…" : "Save"}
            </button>
            <button
              type="button"
              className="op-btn op-btn--ghost op-btn--sm"
              onClick={() => { setShowCalendarForm(false); setEditingCalendar(null); }}
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Month navigation */}
      <div className="op-inline op-inline--align-center op-inline--gap-md" style={{ marginBottom: "1rem" }}>
        <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => setCurrentMonth((m) => subMonths(m, 1))}>
          ← Prev
        </button>
        <h2 className="op-section__title" style={{ margin: 0 }}>
          {format(currentMonth, "MMMM yyyy")}
        </h2>
        <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => setCurrentMonth((m) => addMonths(m, 1))}>
          Next →
        </button>
      </div>

      {/* Legend */}
      <div className="op-inline op-inline--wrap op-inline--gap-md op-text-sm" style={{ marginBottom: "1rem" }}>
        <span className="op-inline op-inline--align-center op-inline--gap-xs">
          <span className="op-badge op-badge--teal" style={{ width: 12, height: 12, padding: 0, borderRadius: 2 }} />
          Work day
        </span>
        <span className="op-inline op-inline--align-center op-inline--gap-xs">
          <span className="op-badge op-badge--danger" style={{ width: 12, height: 12, padding: 0, borderRadius: 2 }} />
          Holiday
        </span>
        <span className="op-inline op-inline--align-center op-inline--gap-xs">
          <span className="op-badge op-badge--warning" style={{ width: 12, height: 12, padding: 0, borderRadius: 2 }} />
          Planned downtime
        </span>
      </div>

      {/* Calendar grid */}
      <div className="op-grid" style={{ gridTemplateColumns: "repeat(7, 1fr)", gap: "2px", marginBottom: "1.5rem" }}>
        {DAY_LABELS.map((d) => (
          <div
            key={d}
            className="op-text-center op-font-semibold op-text-xs op-text-muted"
            style={{ padding: "0.4rem" }}
          >
            {d}
          </div>
        ))}

        {/* Padding cells */}
        {Array.from({ length: startPad }).map((_, i) => (
          <div key={`pad-${i}`} />
        ))}

        {days.map((day: Date) => {
          const exc = getExceptionForDate(day);
          const dateStr = format(day, "yyyy-MM-dd");
          return (
            <div
              key={dateStr}
              className="op-rounded-sm"
              style={{
                ...getDayStyle(day),
                padding: "0.4rem",
                minHeight: "60px",
                cursor: selectedCalendarId ? "pointer" : "default",
                position: "relative",
              }}
              onClick={() => {
                if (!selectedCalendarId) return;
                if (exc) return;
                setExceptionModal({ date: dateStr });
                setExceptionType("holiday");
                setExceptionNotes("");
              }}
              title={exc ? `${exc.exceptionType.replace(/_/g, " ")}${exc.notes ? `: ${exc.notes}` : ""}` : undefined}
            >
              <div className="op-font-semibold op-text-sm">{format(day, "d")}</div>
              {exc && (
                <div className="op-text-xs op-text-muted" style={{ marginTop: "2px" }}>
                  {exc.exceptionType === "holiday" ? "Holiday" : "Downtime"}
                  <button
                    className="op-btn op-btn--ghost op-btn--xs op-text-danger"
                    style={{ padding: "0 2px", fontSize: "0.65rem", marginLeft: "2px" }}
                    onClick={(e) => {
                      e.stopPropagation();
                      removeExceptionMutation.mutate({ exceptionId: exc.id });
                    }}
                  >
                    ×
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Exception modal */}
      {exceptionModal && (
        <div className="op-overlay">
          <div className="op-card" style={{ maxWidth: "360px", width: "90vw", margin: "auto" }}>
            <div className="op-card op-card--pad-md">
            <h3 className="op-section__title" style={{ marginBottom: "1rem" }}>Mark {exceptionModal.date}</h3>
            <div className="op-form-field">
              <label className="op-form-field__label" htmlFor="exc-type">Exception Type</label>
              <select
                id="exc-type"
                className="op-select"
                value={exceptionType}
                onChange={(e) => setExceptionType(e.target.value as "holiday" | "planned_downtime")}
              >
                <option value="holiday">Holiday</option>
                <option value="planned_downtime">Planned Downtime</option>
              </select>
            </div>
            <div className="op-form-field">
              <label className="op-form-field__label" htmlFor="exc-notes">Notes (optional)</label>
              <input
                id="exc-notes"
                className="op-input"
                value={exceptionNotes}
                onChange={(e) => setExceptionNotes(e.target.value)}
              />
            </div>
            <div className="op-form-actions op-form-actions--right">
              <button
                className="op-btn op-btn--primary op-btn--sm"
                onClick={() => addExceptionMutation.mutate({ date: exceptionModal.date })}
                disabled={addExceptionMutation.isPending}
              >
                {addExceptionMutation.isPending ? "Saving…" : "Save"}
              </button>
              <button
                className="op-btn op-btn--ghost op-btn--sm"
                onClick={() => setExceptionModal(null)}
              >
                Cancel
              </button>
            </div>
          </div>
          </div>
        </div>
      )}

      {!selectedCalendar && !calendarsQuery.isLoading && (
        <div className="op-alert op-alert--info" role="status">
          No capacity calendar configured. Create one above to start managing production hours.
        </div>
      )}
    </div>
  );
}