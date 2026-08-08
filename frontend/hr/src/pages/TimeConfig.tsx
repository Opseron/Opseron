import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { customFetch } from "@workspace/api-client-react";
import { toast } from "sonner";
import { getApiError, type Shift, type Holiday, type LeaveType, type LeaveBlackoutPeriod } from "../hrApi";

type TabKey = "shifts" | "holidays" | "leave-types" | "blackouts";

const TABS: { key: TabKey; label: string }[] = [
  { key: "shifts", label: "Shifts" },
  { key: "holidays", label: "Holidays" },
  { key: "leave-types", label: "Leave Types" },
  { key: "blackouts", label: "Blackout Periods" },
];

const WEEKDAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const LEAVE_CATEGORIES = ["annual", "sick", "maternity", "paternity", "unpaid", "custom"];

const COMPONENT_TYPE_BADGE: Record<string, string> = {
  shift: "op-badge--info",
  holiday: "op-badge--success",
  leave_type: "op-badge--neutral",
  blackout: "op-badge--warning",
};

interface ShiftForm {
  name: string;
  code: string;
  startTime: string;
  endTime: string;
  breakMinutes: number;
  isOvernight: boolean;
  weekdays: number[];
  isActive: boolean;
}

const EMPTY_SHIFT: ShiftForm = {
  name: "",
  code: "",
  startTime: "09:00",
  endTime: "17:00",
  breakMinutes: 60,
  isOvernight: false,
  weekdays: [1, 2, 3, 4, 5],
  isActive: true,
};

interface HolidayForm {
  name: string;
  holidayDate: string;
  country: string;
  region: string;
  isRecurring: boolean;
}

const EMPTY_HOLIDAY: HolidayForm = {
  name: "",
  holidayDate: "",
  country: "",
  region: "",
  isRecurring: false,
};

interface LeaveTypeForm {
  code: string;
  name: string;
  category: string;
  isPaid: boolean;
  maxDaysPerYear: string;
  carryOverMaxDays: string;
  carryOverExpiryMonths: number;
  requiresApproval: boolean;
  approvalLevels: number;
  minNoticeDays: number;
  isActive: boolean;
}

const EMPTY_LEAVE_TYPE: LeaveTypeForm = {
  code: "",
  name: "",
  category: "annual",
  isPaid: true,
  maxDaysPerYear: "",
  carryOverMaxDays: "",
  carryOverExpiryMonths: 12,
  requiresApproval: true,
  approvalLevels: 1,
  minNoticeDays: 0,
  isActive: true,
};

interface BlackoutForm {
  name: string;
  startDate: string;
  endDate: string;
  reason: string;
  isActive: boolean;
}

const EMPTY_BLACKOUT: BlackoutForm = {
  name: "",
  startDate: "",
  endDate: "",
  reason: "",
  isActive: true,
};

function toggleWeekday(weekdays: number[], day: number): number[] {
  return weekdays.includes(day) ? weekdays.filter((d) => d !== day) : [...weekdays, day].sort();
}

export default function TimeConfig() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [tab, setTab] = useState<TabKey>("shifts");

  const invalidate = (keys: string[][]) => keys.forEach((k) => qc.invalidateQueries({ queryKey: k }));

  // ── Shifts ────────────────────────────────────────────────────────────────

  const shiftsQuery = useQuery<Shift[]>({
    queryKey: ["hr-shifts"],
    queryFn: () => customFetch<Shift[]>("/api/hr/shifts"),
  });

  const [showShiftForm, setShowShiftForm] = useState(false);
  const [editingShiftId, setEditingShiftId] = useState<string | null>(null);
  const [shiftForm, setShiftForm] = useState<ShiftForm>(EMPTY_SHIFT);

  const saveShiftMut = useMutation({
    mutationFn: ({ id, body }: { id: string | null; body: Record<string, unknown> }) =>
      customFetch(`/api/hr/shifts${id ? `/${id}` : ""}`, {
        method: id ? "PATCH" : "POST",
        body: JSON.stringify(body),
      }),
    onSuccess: () => {
      toast.success(t("timeConfig.shiftSaved", "Shift saved"));
      setShowShiftForm(false);
      setEditingShiftId(null);
      setShiftForm(EMPTY_SHIFT);
      invalidate([["hr-shifts"]]);
    },
    onError: (err) => toast.error(getApiError(err).message),
  });

  const deleteShiftMut = useMutation({
    mutationFn: (id: string) => customFetch(`/api/hr/shifts/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      toast.success(t("timeConfig.shiftDeleted", "Shift deleted"));
      invalidate([["hr-shifts"]]);
    },
    onError: (err) => toast.error(getApiError(err).message),
  });

  function openShiftEdit(row: Shift) {
    setEditingShiftId(row.id);
    setShiftForm({
      name: row.name,
      code: row.code ?? "",
      startTime: row.startTime.slice(0, 5),
      endTime: row.endTime.slice(0, 5),
      breakMinutes: row.breakMinutes ?? 0,
      isOvernight: row.isOvernight,
      weekdays: row.weekdays ?? [],
      isActive: row.isActive,
    });
    setShowShiftForm(true);
  }

  function submitShift(e: React.FormEvent) {
    e.preventDefault();
    const payload: Record<string, unknown> = {
      name: shiftForm.name,
      startTime: shiftForm.startTime,
      endTime: shiftForm.endTime,
      breakMinutes: shiftForm.breakMinutes,
      isOvernight: shiftForm.isOvernight,
      weekdays: shiftForm.weekdays,
      isActive: shiftForm.isActive,
    };
    if (shiftForm.code) payload.code = shiftForm.code;
    saveShiftMut.mutate({ id: editingShiftId, body: payload });
  }

  // ── Holidays ──────────────────────────────────────────────────────────────

  const holidaysQuery = useQuery<Holiday[]>({
    queryKey: ["hr-holidays"],
    queryFn: () => customFetch<Holiday[]>("/api/hr/holidays"),
  });

  const upcomingQuery = useQuery<Holiday[]>({
    queryKey: ["hr-holidays-upcoming"],
    queryFn: () => customFetch<Holiday[]>("/api/hr/holidays/upcoming?days=90"),
  });

  const [showHolidayForm, setShowHolidayForm] = useState(false);
  const [editingHolidayId, setEditingHolidayId] = useState<string | null>(null);
  const [holidayForm, setHolidayForm] = useState<HolidayForm>(EMPTY_HOLIDAY);

  const saveHolidayMut = useMutation({
    mutationFn: ({ id, body }: { id: string | null; body: Record<string, unknown> }) =>
      customFetch(`/api/hr/holidays${id ? `/${id}` : ""}`, {
        method: id ? "PATCH" : "POST",
        body: JSON.stringify(body),
      }),
    onSuccess: () => {
      toast.success(t("timeConfig.holidaySaved", "Holiday saved"));
      setShowHolidayForm(false);
      setEditingHolidayId(null);
      setHolidayForm(EMPTY_HOLIDAY);
      invalidate([["hr-holidays"], ["hr-holidays-upcoming"]]);
    },
    onError: (err) => toast.error(getApiError(err).message),
  });

  const deleteHolidayMut = useMutation({
    mutationFn: (id: string) => customFetch(`/api/hr/holidays/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      toast.success(t("timeConfig.holidayDeleted", "Holiday deleted"));
      invalidate([["hr-holidays"], ["hr-holidays-upcoming"]]);
    },
    onError: (err) => toast.error(getApiError(err).message),
  });

  function openHolidayEdit(row: Holiday) {
    setEditingHolidayId(row.id);
    setHolidayForm({
      name: row.name,
      holidayDate: (row.holidayDate || "").slice(0, 10),
      country: row.country ?? "",
      region: row.region ?? "",
      isRecurring: row.isRecurring,
    });
    setShowHolidayForm(true);
  }

  function submitHoliday(e: React.FormEvent) {
    e.preventDefault();
    const payload: Record<string, unknown> = {
      name: holidayForm.name,
      holidayDate: holidayForm.holidayDate,
      isRecurring: holidayForm.isRecurring,
    };
    if (holidayForm.country) payload.country = holidayForm.country;
    if (holidayForm.region) payload.region = holidayForm.region;
    saveHolidayMut.mutate({ id: editingHolidayId, body: payload });
  }

  // ── Leave types ───────────────────────────────────────────────────────────

  const leaveTypesQuery = useQuery<LeaveType[]>({
    queryKey: ["hr-leave-types"],
    queryFn: () => customFetch<LeaveType[]>("/api/hr/leave-types"),
  });

  const [showLeaveTypeForm, setShowLeaveTypeForm] = useState(false);
  const [editingLeaveTypeId, setEditingLeaveTypeId] = useState<string | null>(null);
  const [leaveTypeForm, setLeaveTypeForm] = useState<LeaveTypeForm>(EMPTY_LEAVE_TYPE);

  const saveLeaveTypeMut = useMutation({
    mutationFn: ({ id, body }: { id: string | null; body: Record<string, unknown> }) =>
      customFetch(`/api/hr/leave-types${id ? `/${id}` : ""}`, {
        method: id ? "PATCH" : "POST",
        body: JSON.stringify(body),
      }),
    onSuccess: () => {
      toast.success(t("timeConfig.leaveTypeSaved", "Leave type saved"));
      setShowLeaveTypeForm(false);
      setEditingLeaveTypeId(null);
      setLeaveTypeForm(EMPTY_LEAVE_TYPE);
      invalidate([["hr-leave-types"]]);
    },
    onError: (err) => toast.error(getApiError(err).message),
  });

  const deleteLeaveTypeMut = useMutation({
    mutationFn: (id: string) => customFetch(`/api/hr/leave-types/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      toast.success(t("timeConfig.leaveTypeDeleted", "Leave type deleted"));
      invalidate([["hr-leave-types"]]);
    },
    onError: (err) => toast.error(getApiError(err).message),
  });

  function openLeaveTypeEdit(row: LeaveType) {
    setEditingLeaveTypeId(row.id);
    setLeaveTypeForm({
      code: row.code,
      name: row.name,
      category: row.category,
      isPaid: row.isPaid,
      maxDaysPerYear: row.maxDaysPerYear ?? "",
      carryOverMaxDays: row.carryOverMaxDays ?? "",
      carryOverExpiryMonths: row.carryOverExpiryMonths ?? 12,
      requiresApproval: row.requiresApproval,
      approvalLevels: row.approvalLevels,
      minNoticeDays: row.minNoticeDays,
      isActive: row.isActive,
    });
    setShowLeaveTypeForm(true);
  }

  function submitLeaveType(e: React.FormEvent) {
    e.preventDefault();
    const payload: Record<string, unknown> = {
      code: leaveTypeForm.code,
      name: leaveTypeForm.name,
      category: leaveTypeForm.category,
      isPaid: leaveTypeForm.isPaid,
      carryOverExpiryMonths: leaveTypeForm.carryOverExpiryMonths,
      requiresApproval: leaveTypeForm.requiresApproval,
      approvalLevels: leaveTypeForm.approvalLevels,
      minNoticeDays: leaveTypeForm.minNoticeDays,
      isActive: leaveTypeForm.isActive,
    };
    if (leaveTypeForm.maxDaysPerYear !== "") payload.maxDaysPerYear = leaveTypeForm.maxDaysPerYear;
    if (leaveTypeForm.carryOverMaxDays !== "") payload.carryOverMaxDays = leaveTypeForm.carryOverMaxDays;
    saveLeaveTypeMut.mutate({ id: editingLeaveTypeId, body: payload });
  }

  // ── Blackout periods ──────────────────────────────────────────────────────

  const blackoutsQuery = useQuery<LeaveBlackoutPeriod[]>({
    queryKey: ["hr-blackout-periods"],
    queryFn: () => customFetch<LeaveBlackoutPeriod[]>("/api/hr/leave-blackout-periods"),
  });

  const [showBlackoutForm, setShowBlackoutForm] = useState(false);
  const [editingBlackoutId, setEditingBlackoutId] = useState<string | null>(null);
  const [blackoutForm, setBlackoutForm] = useState<BlackoutForm>(EMPTY_BLACKOUT);

  const saveBlackoutMut = useMutation({
    mutationFn: ({ id, body }: { id: string | null; body: Record<string, unknown> }) =>
      customFetch(`/api/hr/leave-blackout-periods${id ? `/${id}` : ""}`, {
        method: id ? "PATCH" : "POST",
        body: JSON.stringify(body),
      }),
    onSuccess: () => {
      toast.success(t("timeConfig.blackoutSaved", "Blackout period saved"));
      setShowBlackoutForm(false);
      setEditingBlackoutId(null);
      setBlackoutForm(EMPTY_BLACKOUT);
      invalidate([["hr-blackout-periods"]]);
    },
    onError: (err) => toast.error(getApiError(err).message),
  });

  const deleteBlackoutMut = useMutation({
    mutationFn: (id: string) => customFetch(`/api/hr/leave-blackout-periods/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      toast.success(t("timeConfig.blackoutDeleted", "Blackout period deleted"));
      invalidate([["hr-blackout-periods"]]);
    },
    onError: (err) => toast.error(getApiError(err).message),
  });

  function openBlackoutEdit(row: LeaveBlackoutPeriod) {
    setEditingBlackoutId(row.id);
    setBlackoutForm({
      name: row.name,
      startDate: (row.startDate || "").slice(0, 10),
      endDate: (row.endDate || "").slice(0, 10),
      reason: row.reason ?? "",
      isActive: row.isActive,
    });
    setShowBlackoutForm(true);
  }

  function submitBlackout(e: React.FormEvent) {
    e.preventDefault();
    const payload: Record<string, unknown> = {
      name: blackoutForm.name,
      startDate: blackoutForm.startDate,
      endDate: blackoutForm.endDate,
      isActive: blackoutForm.isActive,
    };
    if (blackoutForm.reason) payload.reason = blackoutForm.reason;
    saveBlackoutMut.mutate({ id: editingBlackoutId, body: payload });
  }

  const shifts = shiftsQuery.data ?? [];
  const holidays = holidaysQuery.data ?? [];
  const upcoming = upcomingQuery.data ?? [];
  const leaveTypes = leaveTypesQuery.data ?? [];
  const blackouts = blackoutsQuery.data ?? [];

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">{t("timeConfig.title", "Time & Leave Configuration")}</h1>
          <p className="op-page-subtitle">{t("timeConfig.subtitle", "Shifts, holidays, leave types and blackout periods")}</p>
        </div>
      </div>

      <div className="op-filter-bar" style={{ marginBottom: "var(--op-space-4)", flexWrap: "wrap", gap: "var(--op-space-2)" }}>
        {TABS.map((tabDef) => (
          <button
            key={tabDef.key}
            className={`op-btn op-btn--sm ${tab === tabDef.key ? "op-btn--primary" : "op-btn--ghost"}`}
            onClick={() => setTab(tabDef.key)}
          >
            {tabDef.label}
          </button>
        ))}
      </div>

      {/* ── Shifts tab ─────────────────────────────────────────────────────── */}
      {tab === "shifts" && (
        <>
          <div className="op-filter-bar" style={{ marginBottom: "var(--op-space-4)" }}>
            <button className="op-btn op-btn--primary op-btn--sm" onClick={() => { setEditingShiftId(null); setShiftForm(EMPTY_SHIFT); setShowShiftForm((v) => !v); }}>
              + {t("timeConfig.newShift", "New Shift")}
            </button>
          </div>
          {showShiftForm && (
            <form className="op-section-card" style={{ marginBottom: "var(--op-space-6)" }} onSubmit={submitShift}>
              <h2 className="op-section-card__title" style={{ marginBottom: "var(--op-space-4)" }}>{t("timeConfig.shiftForm", "Shift")}</h2>
              <div className="op-grid--3">
                <div className="op-form-group">
                  <label className="op-form-label form-label-required">{t("timeConfig.name", "Name")} *</label>
                  <input className="op-input" value={shiftForm.name} onChange={(e) => setShiftForm((f) => ({ ...f, name: e.target.value }))} required placeholder="Morning Shift" />
                </div>
                <div className="op-form-group">
                  <label className="op-form-label">{t("timeConfig.code", "Code")}</label>
                  <input className="op-input" value={shiftForm.code} onChange={(e) => setShiftForm((f) => ({ ...f, code: e.target.value }))} placeholder="MOR" />
                </div>
                <div className="op-form-group">
                  <label className="op-form-label">{t("timeConfig.breakMinutes", "Break (min)")}</label>
                  <input className="op-input" type="number" min="0" step="5" value={shiftForm.breakMinutes} onChange={(e) => setShiftForm((f) => ({ ...f, breakMinutes: parseInt(e.target.value) || 0 }))} />
                </div>
              </div>
              <div className="op-grid--3">
                <div className="op-form-group">
                  <label className="op-form-label form-label-required">{t("timeConfig.startTime", "Start Time")} *</label>
                  <input className="op-input" type="time" value={shiftForm.startTime} onChange={(e) => setShiftForm((f) => ({ ...f, startTime: e.target.value }))} required />
                </div>
                <div className="op-form-group">
                  <label className="op-form-label form-label-required">{t("timeConfig.endTime", "End Time")} *</label>
                  <input className="op-input" type="time" value={shiftForm.endTime} onChange={(e) => setShiftForm((f) => ({ ...f, endTime: e.target.value }))} required />
                </div>
                <div className="op-form-group" style={{ display: "flex", alignItems: "center", gap: "var(--op-space-2)", paddingTop: "1.5rem" }}>
                  <input type="checkbox" id="shiftOvernight" checked={shiftForm.isOvernight} onChange={(e) => setShiftForm((f) => ({ ...f, isOvernight: e.target.checked }))} style={{ width: "1rem", height: "1rem" }} />
                  <label htmlFor="shiftOvernight" className="op-form-label" style={{ margin: 0 }}>{t("timeConfig.isOvernight", "Overnight shift (crosses midnight)")}</label>
                </div>
              </div>
              <div className="op-form-group" style={{ marginTop: "var(--op-space-3)" }}>
                <label className="op-form-label">{t("timeConfig.weekdays", "Working Weekdays")}</label>
                <div style={{ display: "flex", gap: "var(--op-space-2)", flexWrap: "wrap" }}>
                  {WEEKDAY_LABELS.map((label, i) => (
                    <button
                      key={i}
                      type="button"
                      className={`op-btn op-btn--sm ${shiftForm.weekdays.includes(i) ? "op-btn--primary" : "op-btn--ghost"}`}
                      onClick={() => setShiftForm((f) => ({ ...f, weekdays: toggleWeekday(f.weekdays, i) }))}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="op-form-actions" style={{ marginTop: "var(--op-space-4)" }}>
                <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={saveShiftMut.isPending}>{t("actions.save", "Save")}</button>
                <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={() => setShowShiftForm(false)}>{t("actions.cancel", "Cancel")}</button>
              </div>
            </form>
          )}
          <div className="op-section-card" style={{ overflow: "auto" }}>
            <table className="op-table" style={{ fontSize: "var(--op-text-sm)", width: "100%", borderCollapse: "collapse" }}>
              <thead>
                <tr style={{ borderBottom: "1px solid var(--op-border)", textAlign: "left" }}>
                  {["Name", "Code", "Hours", "Break", "Weekdays", "Status", ""].map((h, i) => (
                    <th key={i} style={{ padding: "var(--op-space-2) var(--op-space-3)", fontWeight: 600, fontSize: "var(--op-text-xs)", textTransform: "uppercase", letterSpacing: "0.05em", color: "var(--op-muted)" }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {shiftsQuery.isLoading && <tr><td colSpan={7} style={{ padding: "var(--op-space-8)", textAlign: "center" }}><div className="op-spinner" style={{ margin: "0 auto" }} /></td></tr>}
                {!shiftsQuery.isLoading && shifts.length === 0 && (
                  <tr><td colSpan={7} style={{ padding: "var(--op-space-8)", textAlign: "center", color: "var(--op-muted)" }}>{t("timeConfig.noShifts", "No shifts configured.")}</td></tr>
                )}
                {shifts.map((row) => (
                  <tr key={row.id} style={{ borderBottom: "1px solid var(--op-border)" }}>
                    <td style={{ padding: "var(--op-space-2) var(--op-space-3)", fontWeight: 500 }}>{row.name}</td>
                    <td style={{ padding: "var(--op-space-2) var(--op-space-3)" }}>{row.code ?? "—"}</td>
                    <td style={{ padding: "var(--op-space-2) var(--op-space-3)" }}>{row.startTime.slice(0, 5)} – {row.endTime.slice(0, 5)}{row.isOvernight ? " *" : ""}</td>
                    <td style={{ padding: "var(--op-space-2) var(--op-space-3)" }}>{row.breakMinutes} min</td>
                    <td style={{ padding: "var(--op-space-2) var(--op-space-3)" }}>{(row.weekdays ?? []).map((d) => WEEKDAY_LABELS[d]).join(", ")}</td>
                    <td style={{ padding: "var(--op-space-2) var(--op-space-3)" }}>
                      <span className={`op-badge ${row.isActive ? "op-badge--success" : "op-badge--neutral"}`}>{row.isActive ? "Active" : "Inactive"}</span>
                    </td>
                    <td style={{ padding: "var(--op-space-2) var(--op-space-3)" }}>
                      <div style={{ display: "flex", gap: "var(--op-space-1)" }}>
                        <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => openShiftEdit(row)}>{t("actions.edit", "Edit")}</button>
                        <button className="op-btn op-btn--ghost op-btn--sm" style={{ color: "var(--op-danger)" }} onClick={() => { if (window.confirm("Delete this shift?")) deleteShiftMut.mutate(row.id); }}>{t("actions.delete", "Delete")}</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* ── Holidays tab ───────────────────────────────────────────────────── */}
      {tab === "holidays" && (
        <>
          <div className="op-filter-bar" style={{ marginBottom: "var(--op-space-4)" }}>
            <button className="op-btn op-btn--primary op-btn--sm" onClick={() => { setEditingHolidayId(null); setHolidayForm(EMPTY_HOLIDAY); setShowHolidayForm((v) => !v); }}>
              + {t("timeConfig.newHoliday", "New Holiday")}
            </button>
          </div>
          {showHolidayForm && (
            <form className="op-section-card" style={{ marginBottom: "var(--op-space-6)" }} onSubmit={submitHoliday}>
              <h2 className="op-section-card__title" style={{ marginBottom: "var(--op-space-4)" }}>{t("timeConfig.holidayForm", "Holiday")}</h2>
              <div className="op-grid--3">
                <div className="op-form-group">
                  <label className="op-form-label form-label-required">{t("timeConfig.name", "Name")} *</label>
                  <input className="op-input" value={holidayForm.name} onChange={(e) => setHolidayForm((f) => ({ ...f, name: e.target.value }))} required placeholder="New Year's Day" />
                </div>
                <div className="op-form-group">
                  <label className="op-form-label form-label-required">{t("timeConfig.holidayDate", "Date")} *</label>
                  <input className="op-input" type="date" value={holidayForm.holidayDate} onChange={(e) => setHolidayForm((f) => ({ ...f, holidayDate: e.target.value }))} required />
                </div>
                <div className="op-form-group" style={{ display: "flex", alignItems: "center", gap: "var(--op-space-2)", paddingTop: "1.5rem" }}>
                  <input type="checkbox" id="holidayRecurring" checked={holidayForm.isRecurring} onChange={(e) => setHolidayForm((f) => ({ ...f, isRecurring: e.target.checked }))} style={{ width: "1rem", height: "1rem" }} />
                  <label htmlFor="holidayRecurring" className="op-form-label" style={{ margin: 0 }}>{t("timeConfig.isRecurring", "Recurring yearly")}</label>
                </div>
              </div>
              <div className="op-grid--2">
                <div className="op-form-group">
                  <label className="op-form-label">{t("timeConfig.country", "Country")}</label>
                  <input className="op-input" value={holidayForm.country} onChange={(e) => setHolidayForm((f) => ({ ...f, country: e.target.value }))} placeholder="MA" />
                </div>
                <div className="op-form-group">
                  <label className="op-form-label">{t("timeConfig.region", "Region")}</label>
                  <input className="op-input" value={holidayForm.region} onChange={(e) => setHolidayForm((f) => ({ ...f, region: e.target.value }))} />
                </div>
              </div>
              <div className="op-form-actions" style={{ marginTop: "var(--op-space-4)" }}>
                <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={saveHolidayMut.isPending}>{t("actions.save", "Save")}</button>
                <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={() => setShowHolidayForm(false)}>{t("actions.cancel", "Cancel")}</button>
              </div>
            </form>
          )}
          {upcoming.length > 0 && (
            <div className="op-section-card" style={{ marginBottom: "var(--op-space-6)" }}>
              <h2 className="op-section-card__title" style={{ marginBottom: "var(--op-space-3)" }}>{t("timeConfig.upcomingHolidays", "Upcoming Holidays (90 days)")}</h2>
              <div style={{ display: "flex", gap: "var(--op-space-2)", flexWrap: "wrap" }}>
                {upcoming.map((h) => (
                  <span key={h.id} className="op-badge op-badge--success" style={{ padding: "var(--op-space-1) var(--op-space-3)" }}>
                    {(h.holidayDate || "").slice(0, 10)} — {h.name}
                  </span>
                ))}
              </div>
            </div>
          )}
          <div className="op-section-card" style={{ overflow: "auto" }}>
            <table className="op-table" style={{ fontSize: "var(--op-text-sm)", width: "100%", borderCollapse: "collapse" }}>
              <thead>
                <tr style={{ borderBottom: "1px solid var(--op-border)", textAlign: "left" }}>
                  {["Name", "Date", "Country", "Region", "Recurring", ""].map((h, i) => (
                    <th key={i} style={{ padding: "var(--op-space-2) var(--op-space-3)", fontWeight: 600, fontSize: "var(--op-text-xs)", textTransform: "uppercase", letterSpacing: "0.05em", color: "var(--op-muted)" }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {holidaysQuery.isLoading && <tr><td colSpan={6} style={{ padding: "var(--op-space-8)", textAlign: "center" }}><div className="op-spinner" style={{ margin: "0 auto" }} /></td></tr>}
                {!holidaysQuery.isLoading && holidays.length === 0 && (
                  <tr><td colSpan={6} style={{ padding: "var(--op-space-8)", textAlign: "center", color: "var(--op-muted)" }}>{t("timeConfig.noHolidays", "No holidays configured.")}</td></tr>
                )}
                {holidays.map((row) => (
                  <tr key={row.id} style={{ borderBottom: "1px solid var(--op-border)" }}>
                    <td style={{ padding: "var(--op-space-2) var(--op-space-3)", fontWeight: 500 }}>{row.name}</td>
                    <td style={{ padding: "var(--op-space-2) var(--op-space-3)" }}>{(row.holidayDate || "").slice(0, 10)}</td>
                    <td style={{ padding: "var(--op-space-2) var(--op-space-3)" }}>{row.country ?? "—"}</td>
                    <td style={{ padding: "var(--op-space-2) var(--op-space-3)" }}>{row.region ?? "—"}</td>
                    <td style={{ padding: "var(--op-space-2) var(--op-space-3)" }}>
                      <span className={`op-badge ${row.isRecurring ? "op-badge--info" : "op-badge--neutral"}`}>{row.isRecurring ? "Recurring" : "One-off"}</span>
                    </td>
                    <td style={{ padding: "var(--op-space-2) var(--op-space-3)" }}>
                      <div style={{ display: "flex", gap: "var(--op-space-1)" }}>
                        <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => openHolidayEdit(row)}>{t("actions.edit", "Edit")}</button>
                        <button className="op-btn op-btn--ghost op-btn--sm" style={{ color: "var(--op-danger)" }} onClick={() => { if (window.confirm("Delete this holiday?")) deleteHolidayMut.mutate(row.id); }}>{t("actions.delete", "Delete")}</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* ── Leave Types tab ────────────────────────────────────────────────── */}
      {tab === "leave-types" && (
        <>
          <div className="op-filter-bar" style={{ marginBottom: "var(--op-space-4)" }}>
            <button className="op-btn op-btn--primary op-btn--sm" onClick={() => { setEditingLeaveTypeId(null); setLeaveTypeForm(EMPTY_LEAVE_TYPE); setShowLeaveTypeForm((v) => !v); }}>
              + {t("timeConfig.newLeaveType", "New Leave Type")}
            </button>
          </div>
          {showLeaveTypeForm && (
            <form className="op-section-card" style={{ marginBottom: "var(--op-space-6)" }} onSubmit={submitLeaveType}>
              <h2 className="op-section-card__title" style={{ marginBottom: "var(--op-space-4)" }}>{t("timeConfig.leaveTypeForm", "Leave Type")}</h2>
              <div className="op-grid--3">
                <div className="op-form-group">
                  <label className="op-form-label form-label-required">{t("timeConfig.code", "Code")} *</label>
                  <input className="op-input" value={leaveTypeForm.code} onChange={(e) => setLeaveTypeForm((f) => ({ ...f, code: e.target.value }))} required placeholder="ANNUAL" />
                </div>
                <div className="op-form-group">
                  <label className="op-form-label form-label-required">{t("timeConfig.name", "Name")} *</label>
                  <input className="op-input" value={leaveTypeForm.name} onChange={(e) => setLeaveTypeForm((f) => ({ ...f, name: e.target.value }))} required placeholder="Annual Leave" />
                </div>
                <div className="op-form-group">
                  <label className="op-form-label">{t("timeConfig.category", "Category")}</label>
                  <select className="op-select" value={leaveTypeForm.category} onChange={(e) => setLeaveTypeForm((f) => ({ ...f, category: e.target.value }))}>
                    {LEAVE_CATEGORIES.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="op-grid--3">
                <div className="op-form-group">
                  <label className="op-form-label">{t("timeConfig.maxDaysPerYear", "Max Days / Year")}</label>
                  <input className="op-input" type="number" min="0" step="0.5" value={leaveTypeForm.maxDaysPerYear} onChange={(e) => setLeaveTypeForm((f) => ({ ...f, maxDaysPerYear: e.target.value }))} placeholder="30" />
                </div>
                <div className="op-form-group">
                  <label className="op-form-label">{t("timeConfig.carryOverMaxDays", "Max Carry-over Days")}</label>
                  <input className="op-input" type="number" min="0" step="0.5" value={leaveTypeForm.carryOverMaxDays} onChange={(e) => setLeaveTypeForm((f) => ({ ...f, carryOverMaxDays: e.target.value }))} placeholder="10" />
                </div>
                <div className="op-form-group">
                  <label className="op-form-label">{t("timeConfig.carryOverExpiry", "Carry-over Expiry (months)")}</label>
                  <input className="op-input" type="number" min="0" value={leaveTypeForm.carryOverExpiryMonths} onChange={(e) => setLeaveTypeForm((f) => ({ ...f, carryOverExpiryMonths: parseInt(e.target.value) || 0 }))} />
                </div>
              </div>
              <div className="op-grid--2">
                <div className="op-form-group">
                  <label className="op-form-label">{t("timeConfig.approvalLevels", "Approval Levels")}</label>
                  <input className="op-input" type="number" min="1" value={leaveTypeForm.approvalLevels} onChange={(e) => setLeaveTypeForm((f) => ({ ...f, approvalLevels: Math.max(1, parseInt(e.target.value) || 1) }))} />
                </div>
                <div className="op-form-group">
                  <label className="op-form-label">{t("timeConfig.minNoticeDays", "Minimum Notice (days)")}</label>
                  <input className="op-input" type="number" min="0" value={leaveTypeForm.minNoticeDays} onChange={(e) => setLeaveTypeForm((f) => ({ ...f, minNoticeDays: parseInt(e.target.value) || 0 }))} />
                </div>
              </div>
              <div style={{ display: "flex", gap: "var(--op-space-4)", marginTop: "var(--op-space-3)", flexWrap: "wrap" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "var(--op-space-2)" }}>
                  <input type="checkbox" id="ltPaid" checked={leaveTypeForm.isPaid} onChange={(e) => setLeaveTypeForm((f) => ({ ...f, isPaid: e.target.checked }))} style={{ width: "1rem", height: "1rem" }} />
                  <label htmlFor="ltPaid" className="op-form-label" style={{ margin: 0 }}>{t("timeConfig.isPaid", "Paid")}</label>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: "var(--op-space-2)" }}>
                  <input type="checkbox" id="ltApproval" checked={leaveTypeForm.requiresApproval} onChange={(e) => setLeaveTypeForm((f) => ({ ...f, requiresApproval: e.target.checked }))} style={{ width: "1rem", height: "1rem" }} />
                  <label htmlFor="ltApproval" className="op-form-label" style={{ margin: 0 }}>{t("timeConfig.requiresApproval", "Requires Approval")}</label>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: "var(--op-space-2)" }}>
                  <input type="checkbox" id="ltActive" checked={leaveTypeForm.isActive} onChange={(e) => setLeaveTypeForm((f) => ({ ...f, isActive: e.target.checked }))} style={{ width: "1rem", height: "1rem" }} />
                  <label htmlFor="ltActive" className="op-form-label" style={{ margin: 0 }}>{t("status.active", "Active")}</label>
                </div>
              </div>
              <div className="op-form-actions" style={{ marginTop: "var(--op-space-4)" }}>
                <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={saveLeaveTypeMut.isPending}>{t("actions.save", "Save")}</button>
                <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={() => setShowLeaveTypeForm(false)}>{t("actions.cancel", "Cancel")}</button>
              </div>
            </form>
          )}
          <div className="op-section-card" style={{ overflow: "auto" }}>
            <table className="op-table" style={{ fontSize: "var(--op-text-sm)", width: "100%", borderCollapse: "collapse" }}>
              <thead>
                <tr style={{ borderBottom: "1px solid var(--op-border)", textAlign: "left" }}>
                  {["Code", "Name", "Category", "Paid", "Max Days", "Carry-over", "Approval Levels", "Status", ""].map((h, i) => (
                    <th key={i} style={{ padding: "var(--op-space-2) var(--op-space-3)", fontWeight: 600, fontSize: "var(--op-text-xs)", textTransform: "uppercase", letterSpacing: "0.05em", color: "var(--op-muted)" }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {leaveTypesQuery.isLoading && <tr><td colSpan={9} style={{ padding: "var(--op-space-8)", textAlign: "center" }}><div className="op-spinner" style={{ margin: "0 auto" }} /></td></tr>}
                {!leaveTypesQuery.isLoading && leaveTypes.length === 0 && (
                  <tr><td colSpan={9} style={{ padding: "var(--op-space-8)", textAlign: "center", color: "var(--op-muted)" }}>{t("timeConfig.noLeaveTypes", "No leave types configured.")}</td></tr>
                )}
                {leaveTypes.map((row) => (
                  <tr key={row.id} style={{ borderBottom: "1px solid var(--op-border)" }}>
                    <td style={{ padding: "var(--op-space-2) var(--op-space-3)", fontWeight: 600 }}>{row.code}</td>
                    <td style={{ padding: "var(--op-space-2) var(--op-space-3)" }}>{row.name}</td>
                    <td style={{ padding: "var(--op-space-2) var(--op-space-3)" }}>
                      <span className="op-badge op-badge--neutral">{row.category}</span>
                    </td>
                    <td style={{ padding: "var(--op-space-2) var(--op-space-3)" }}>{row.isPaid ? "Yes" : "No"}</td>
                    <td style={{ padding: "var(--op-space-2) var(--op-space-3)" }}>{row.maxDaysPerYear ?? "—"}</td>
                    <td style={{ padding: "var(--op-space-2) var(--op-space-3)" }}>{row.carryOverMaxDays ?? "—"}</td>
                    <td style={{ padding: "var(--op-space-2) var(--op-space-3)" }}>{row.approvalLevels}</td>
                    <td style={{ padding: "var(--op-space-2) var(--op-space-3)" }}>
                      <span className={`op-badge ${row.isActive ? "op-badge--success" : "op-badge--neutral"}`}>{row.isActive ? "Active" : "Inactive"}</span>
                    </td>
                    <td style={{ padding: "var(--op-space-2) var(--op-space-3)" }}>
                      <div style={{ display: "flex", gap: "var(--op-space-1)" }}>
                        <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => openLeaveTypeEdit(row)}>{t("actions.edit", "Edit")}</button>
                        <button className="op-btn op-btn--ghost op-btn--sm" style={{ color: "var(--op-danger)" }} onClick={() => { if (window.confirm("Delete this leave type?")) deleteLeaveTypeMut.mutate(row.id); }}>{t("actions.delete", "Delete")}</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* ── Blackouts tab ──────────────────────────────────────────────────── */}
      {tab === "blackouts" && (
        <>
          <div className="op-filter-bar" style={{ marginBottom: "var(--op-space-4)" }}>
            <button className="op-btn op-btn--primary op-btn--sm" onClick={() => { setEditingBlackoutId(null); setBlackoutForm(EMPTY_BLACKOUT); setShowBlackoutForm((v) => !v); }}>
              + {t("timeConfig.newBlackout", "New Blackout Period")}
            </button>
          </div>
          {showBlackoutForm && (
            <form className="op-section-card" style={{ marginBottom: "var(--op-space-6)" }} onSubmit={submitBlackout}>
              <h2 className="op-section-card__title" style={{ marginBottom: "var(--op-space-4)" }}>{t("timeConfig.blackoutForm", "Blackout Period")}</h2>
              <div className="op-grid--3">
                <div className="op-form-group">
                  <label className="op-form-label form-label-required">{t("timeConfig.name", "Name")} *</label>
                  <input className="op-input" value={blackoutForm.name} onChange={(e) => setBlackoutForm((f) => ({ ...f, name: e.target.value }))} required placeholder="Year-end Freeze" />
                </div>
                <div className="op-form-group">
                  <label className="op-form-label form-label-required">{t("timeConfig.startDate", "Start Date")} *</label>
                  <input className="op-input" type="date" value={blackoutForm.startDate} onChange={(e) => setBlackoutForm((f) => ({ ...f, startDate: e.target.value }))} required />
                </div>
                <div className="op-form-group">
                  <label className="op-form-label form-label-required">{t("timeConfig.endDate", "End Date")} *</label>
                  <input className="op-input" type="date" value={blackoutForm.endDate} onChange={(e) => setBlackoutForm((f) => ({ ...f, endDate: e.target.value }))} required />
                </div>
              </div>
              <div className="op-form-group">
                <label className="op-form-label">{t("timeConfig.reason", "Reason")}</label>
                <input className="op-input" value={blackoutForm.reason} onChange={(e) => setBlackoutForm((f) => ({ ...f, reason: e.target.value }))} />
              </div>
              <div className="op-form-actions" style={{ marginTop: "var(--op-space-4)" }}>
                <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={saveBlackoutMut.isPending}>{t("actions.save", "Save")}</button>
                <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={() => setShowBlackoutForm(false)}>{t("actions.cancel", "Cancel")}</button>
              </div>
            </form>
          )}
          <div className="op-section-card" style={{ overflow: "auto" }}>
            <table className="op-table" style={{ fontSize: "var(--op-text-sm)", width: "100%", borderCollapse: "collapse" }}>
              <thead>
                <tr style={{ borderBottom: "1px solid var(--op-border)", textAlign: "left" }}>
                  {["Name", "Start", "End", "Reason", "Status", ""].map((h, i) => (
                    <th key={i} style={{ padding: "var(--op-space-2) var(--op-space-3)", fontWeight: 600, fontSize: "var(--op-text-xs)", textTransform: "uppercase", letterSpacing: "0.05em", color: "var(--op-muted)" }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {blackoutsQuery.isLoading && <tr><td colSpan={6} style={{ padding: "var(--op-space-8)", textAlign: "center" }}><div className="op-spinner" style={{ margin: "0 auto" }} /></td></tr>}
                {!blackoutsQuery.isLoading && blackouts.length === 0 && (
                  <tr><td colSpan={6} style={{ padding: "var(--op-space-8)", textAlign: "center", color: "var(--op-muted)" }}>{t("timeConfig.noBlackouts", "No blackout periods configured.")}</td></tr>
                )}
                {blackouts.map((row) => (
                  <tr key={row.id} style={{ borderBottom: "1px solid var(--op-border)" }}>
                    <td style={{ padding: "var(--op-space-2) var(--op-space-3)", fontWeight: 500 }}>{row.name}</td>
                    <td style={{ padding: "var(--op-space-2) var(--op-space-3)" }}>{(row.startDate || "").slice(0, 10)}</td>
                    <td style={{ padding: "var(--op-space-2) var(--op-space-3)" }}>{(row.endDate || "").slice(0, 10)}</td>
                    <td style={{ padding: "var(--op-space-2) var(--op-space-3)" }}>{row.reason ?? "—"}</td>
                    <td style={{ padding: "var(--op-space-2) var(--op-space-3)" }}>
                      <span className={`op-badge ${row.isActive ? "op-badge--success" : "op-badge--neutral"}`}>{row.isActive ? "Active" : "Inactive"}</span>
                    </td>
                    <td style={{ padding: "var(--op-space-2) var(--op-space-3)" }}>
                      <div style={{ display: "flex", gap: "var(--op-space-1)" }}>
                        <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => openBlackoutEdit(row)}>{t("actions.edit", "Edit")}</button>
                        <button className="op-btn op-btn--ghost op-btn--sm" style={{ color: "var(--op-danger)" }} onClick={() => { if (window.confirm("Delete this blackout period?")) deleteBlackoutMut.mutate(row.id); }}>{t("actions.delete", "Delete")}</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
