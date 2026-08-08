import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { customFetch } from "@workspace/api-client-react";
import { toast } from "sonner";
import {
  useEmployees,
  useEmployeeMap,
  getApiError,
  downloadBlob,
  type AttendanceRecord,
  type OvertimeRequest,
  type AttendanceCorrection,
  type Timesheet,
} from "../hrApi";

type TabKey = "attendance" | "overtime" | "timesheets" | "corrections";

const TABS: { key: TabKey; label: string }[] = [
  { key: "attendance", label: "Attendance" },
  { key: "overtime", label: "Overtime" },
  { key: "timesheets", label: "Timesheets" },
  { key: "corrections", label: "Corrections" },
];

const ATT_STATUS_BADGE: Record<string, string> = {
  present: "op-badge--success",
  absent: "op-badge--danger",
  on_leave: "op-badge--neutral",
  remote: "op-badge--info",
  half_day: "op-badge--warning",
};

const TS_STATUS_BADGE: Record<string, string> = {
  draft: "op-badge--neutral",
  submitted: "op-badge--info",
  approved: "op-badge--success",
  rejected: "op-badge--danger",
};

const PENDING_BADGE: Record<string, string> = {
  pending: "op-badge--info",
  approved: "op-badge--success",
  rejected: "op-badge--danger",
};

interface AttendanceForm {
  employeeId: string;
  date: string;
  clockIn: string;
  clockOut: string;
  totalHours: string;
  status: string;
  workType: string;
  breakMinutes: number;
  overtimeHours: string;
  notes: string;
}

const EMPTY_ATT: AttendanceForm = {
  employeeId: "",
  date: "",
  clockIn: "",
  clockOut: "",
  totalHours: "",
  status: "present",
  workType: "onsite",
  breakMinutes: 0,
  overtimeHours: "",
  notes: "",
};

function fmtTime(v?: string | null): string {
  if (!v) return "—";
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return v;
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export default function Attendance() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { data: employees = [] } = useEmployees();
  const { data: empMap } = useEmployeeMap();
  const empName = (id: string) => empMap?.[id] ?? id.slice(0, 8);

  const [tab, setTab] = useState<TabKey>("attendance");

  // Attendance filters
  const [fEmp, setFEmp] = useState("");
  const [fFrom, setFFrom] = useState("");
  const [fTo, setFTo] = useState("");
  const [fWorkType, setFWorkType] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [attForm, setAttForm] = useState<AttendanceForm>(EMPTY_ATT);

  const invalidation = (keys: string[][]) =>
    keys.forEach((k) => qc.invalidateQueries({ queryKey: k }));

  // ── Attendance ─────────────────────────────────────────────────────────────

  const attQuery = useQuery<AttendanceRecord[]>({
    queryKey: ["hr-attendance", fEmp, fFrom, fTo, fWorkType],
    queryFn: () => {
      const params = new URLSearchParams();
      if (fEmp) params.set("employeeId", fEmp);
      if (fFrom) params.set("from", fFrom);
      if (fTo) params.set("to", fTo);
      if (fWorkType) params.set("workType", fWorkType);
      const qs = params.toString();
      return customFetch<AttendanceRecord[]>(`/api/hr/attendance${qs ? `?${qs}` : ""}`);
    },
  });

  const clockInMut = useMutation({
    mutationFn: () => customFetch("/api/hr/attendance/clock-in", { method: "POST", body: JSON.stringify({}) }),
    onSuccess: () => {
      toast.success(t("attendance.clockedIn", "Clocked in"));
      invalidation([["hr-attendance"]]);
    },
    onError: (err) => {
      const e = getApiError(err);
      if (e.status === 403) toast.error(t("attendance.clockForbidden", "Could not resolve your employee record for clock-in."));
      else if (e.code === "ALREADY_CLOCKED_IN") toast.error(t("attendance.alreadyClockedIn", "You already have an open attendance record today."));
      else toast.error(e.message);
    },
  });

  const clockOutMut = useMutation({
    mutationFn: () => customFetch("/api/hr/attendance/clock-out", { method: "POST", body: JSON.stringify({}) }),
    onSuccess: () => {
      toast.success(t("attendance.clockedOut", "Clocked out"));
      invalidation([["hr-attendance"]]);
    },
    onError: (err) => {
      const e = getApiError(err);
      if (e.status === 403) toast.error(t("attendance.clockForbidden", "Could not resolve your employee record for clock-out."));
      else if (e.code === "NO_OPEN_RECORD") toast.error(t("attendance.noOpenRecord", "No open attendance record for today."));
      else toast.error(e.message);
    },
  });

  function openCreate() {
    setEditingId(null);
    setAttForm(EMPTY_ATT);
    setShowForm(true);
  }

  function openEdit(row: AttendanceRecord) {
    setEditingId(row.id);
    setAttForm({
      employeeId: row.employeeId,
      date: (row.date || "").slice(0, 10),
      clockIn: row.clockIn ? new Date(row.clockIn).toISOString().slice(0, 16) : "",
      clockOut: row.clockOut ? new Date(row.clockOut).toISOString().slice(0, 16) : "",
      totalHours: row.totalHours ?? "",
      status: row.status,
      workType: row.workType,
      breakMinutes: row.breakMinutes ?? 0,
      overtimeHours: row.overtimeHours ?? "",
      notes: row.notes ?? "",
    });
    setShowForm(true);
  }

  const saveAttMut = useMutation({
    mutationFn: () => {
      const payload: Record<string, unknown> = {
        employeeId: attForm.employeeId,
        date: attForm.date,
        status: attForm.status,
        workType: attForm.workType,
        breakMinutes: attForm.breakMinutes,
      };
      if (attForm.clockIn) payload.clockIn = attForm.clockIn;
      if (attForm.clockOut) payload.clockOut = attForm.clockOut;
      if (attForm.totalHours) payload.totalHours = attForm.totalHours;
      if (attForm.overtimeHours) payload.overtimeHours = attForm.overtimeHours;
      if (attForm.notes) payload.notes = attForm.notes;
      const url = editingId ? `/api/hr/attendance/${editingId}` : "/api/hr/attendance";
      const method = editingId ? "PATCH" : "POST";
      return customFetch(url, { method, body: JSON.stringify(payload) });
    },
    onSuccess: () => {
      toast.success(editingId ? t("attendance.updated", "Attendance record updated") : t("attendance.created", "Attendance record created"));
      setShowForm(false);
      setEditingId(null);
      setAttForm(EMPTY_ATT);
      invalidation([["hr-attendance"]]);
    },
    onError: (err) => {
      const e = getApiError(err);
      if (e.status === 403) toast.error(t("common.forbidden", "You don't have permission to modify attendance."));
      else toast.error(e.message);
    },
  });

  const deleteAttMut = useMutation({
    mutationFn: (id: string) => customFetch(`/api/hr/attendance/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      toast.success(t("attendance.deleted", "Attendance record deleted"));
      invalidation([["hr-attendance"]]);
    },
    onError: (err) => {
      const e = getApiError(err);
      if (e.code === "CORRECTION_CHAIN_EXISTS") toast.error(t("attendance.correctionChain", "Cannot delete — an attendance correction references this record."));
      else toast.error(e.message);
    },
  });

  // ── Overtime ───────────────────────────────────────────────────────────────

  const otQuery = useQuery<OvertimeRequest[]>({
    queryKey: ["hr-overtime"],
    queryFn: () => customFetch<OvertimeRequest[]>("/api/hr/overtime-requests"),
  });

  const otStatusMut = useMutation({
    mutationFn: ({ id, action }: { id: string; action: "approve" | "reject" }) =>
      customFetch(`/api/hr/overtime-requests/${id}/${action}`, { method: "POST" }),
    onSuccess: () => {
      toast.success(t("attendance.overtimeUpdated", "Overtime request updated"));
      invalidation([["hr-overtime"]]);
    },
    onError: (err) => toast.error(getApiError(err).message),
  });

  const [showOtForm, setShowOtForm] = useState(false);
  const [otForm, setOtForm] = useState({ employeeId: "", date: "", hours: "", rateMultiplier: "1.5", reason: "" });

  const createOtMut = useMutation({
    mutationFn: () => {
      const payload: Record<string, unknown> = { employeeId: otForm.employeeId, date: otForm.date, rateMultiplier: otForm.rateMultiplier };
      if (otForm.hours) payload.hours = otForm.hours;
      if (otForm.reason) payload.reason = otForm.reason;
      return customFetch("/api/hr/overtime-requests", { method: "POST", body: JSON.stringify(payload) });
    },
    onSuccess: () => {
      toast.success(t("attendance.overtimeCreated", "Overtime request created"));
      setShowOtForm(false);
      setOtForm({ employeeId: "", date: "", hours: "", rateMultiplier: "1.5", reason: "" });
      invalidation([["hr-overtime"]]);
    },
    onError: (err) => toast.error(getApiError(err).message),
  });

  // ── Timesheets ─────────────────────────────────────────────────────────────

  const tsQuery = useQuery<Timesheet[]>({
    queryKey: ["hr-timesheets"],
    queryFn: () => customFetch<Timesheet[]>("/api/hr/timesheets"),
  });

  const tsActionMut = useMutation({
    mutationFn: ({ id, action }: { id: string; action: "submit" | "approve" | "reject" }) =>
      customFetch(`/api/hr/timesheets/${id}/${action}`, { method: "POST" }),
    onSuccess: () => {
      toast.success(t("attendance.timesheetUpdated", "Timesheet updated"));
      invalidation([["hr-timesheets"]]);
    },
    onError: (err) => {
      const e = getApiError(err);
      if (e.status === 403) toast.error(t("common.forbidden", "You don't have permission for this action."));
      else toast.error(e.message);
    },
  });

  const [showTsForm, setShowTsForm] = useState(false);
  const [tsForm, setTsForm] = useState({ employeeId: "", periodStart: "", periodEnd: "", totalHours: "" });

  const createTsMut = useMutation({
    mutationFn: () => {
      const payload: Record<string, unknown> = { employeeId: tsForm.employeeId, periodStart: tsForm.periodStart, periodEnd: tsForm.periodEnd };
      if (tsForm.totalHours) payload.totalHours = tsForm.totalHours;
      return customFetch("/api/hr/timesheets", { method: "POST", body: JSON.stringify(payload) });
    },
    onSuccess: () => {
      toast.success(t("attendance.timesheetCreated", "Timesheet created"));
      setShowTsForm(false);
      setTsForm({ employeeId: "", periodStart: "", periodEnd: "", totalHours: "" });
      invalidation([["hr-timesheets"]]);
    },
    onError: (err) => toast.error(getApiError(err).message),
  });

  // ── Corrections ────────────────────────────────────────────────────────────

  const corrQuery = useQuery<AttendanceCorrection[]>({
    queryKey: ["hr-attendance-corrections"],
    queryFn: () => customFetch<AttendanceCorrection[]>("/api/hr/attendance-corrections"),
  });

  const corrStatusMut = useMutation({
    mutationFn: ({ id, action }: { id: string; action: "approve" | "reject" }) =>
      customFetch(`/api/hr/attendance-corrections/${id}/${action}`, { method: "POST" }),
    onSuccess: () => {
      toast.success(t("attendance.correctionUpdated", "Correction updated"));
      invalidation([["hr-attendance-corrections"], ["hr-attendance"]]);
    },
    onError: (err) => toast.error(getApiError(err).message),
  });

  function exportCsv() {
    downloadBlob(`/api/hr/payroll-runs/attendance?export=1`, "attendance.csv").catch((err) =>
      toast.error(getApiError(err).message),
    );
  }

  const attRows = attQuery.data ?? [];
  const otRows = otQuery.data ?? [];
  const tsRows = tsQuery.data ?? [];
  const corrRows = corrQuery.data ?? [];

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">{t("attendance.title", "Attendance & Time")}</h1>
          <p className="op-page-subtitle">{t("attendance.subtitle", "Daily attendance, overtime, timesheets and corrections")}</p>
        </div>
        <div className="op-header-actions">
          {tab === "attendance" && (
            <>
              <button className="op-btn op-btn--ghost" onClick={() => clockOutMut.mutate()} disabled={clockOutMut.isPending}>
                {t("attendance.clockOut", "Clock Out")}
              </button>
              <button className="op-btn op-btn--primary" onClick={() => clockInMut.mutate()} disabled={clockInMut.isPending}>
                {t("attendance.clockIn", "Clock In")}
              </button>
            </>
          )}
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

      {/* ── Attendance tab ─────────────────────────────────────────────────── */}
      {tab === "attendance" && (
        <>
          <div className="op-filter-bar" style={{ marginBottom: "var(--op-space-4)", flexWrap: "wrap", gap: "var(--op-space-2)" }}>
            <select className="op-select" style={{ width: "12rem" }} value={fEmp} onChange={(e) => setFEmp(e.target.value)}>
              <option value="">All employees</option>
              {employees.map((emp) => (
                <option key={emp.id} value={emp.id}>{emp.firstName} {emp.lastName}</option>
              ))}
            </select>
            <input className="op-input" type="date" value={fFrom} onChange={(e) => setFFrom(e.target.value)} title="From" />
            <input className="op-input" type="date" value={fTo} onChange={(e) => setFTo(e.target.value)} title="To" />
            <select className="op-select" value={fWorkType} onChange={(e) => setFWorkType(e.target.value)}>
              <option value="">All work types</option>
              <option value="onsite">Onsite</option>
              <option value="remote">Remote</option>
            </select>
            <button className="op-btn op-btn--primary op-btn--sm" onClick={openCreate}>
              + {t("attendance.addRecord", "Add Record")}
            </button>
          </div>

          {showForm && (
            <form className="op-section-card" style={{ marginBottom: "var(--op-space-6)" }} onSubmit={(e) => { e.preventDefault(); saveAttMut.mutate(); }}>
              <h2 className="op-section-card__title" style={{ marginBottom: "var(--op-space-4)" }}>
                {editingId ? t("attendance.editRecord", "Edit Attendance Record") : t("attendance.newRecord", "New Attendance Record")}
              </h2>
              <div className="op-grid--3">
                <div className="op-form-group">
                  <label className="op-form-label form-label-required">{t("hr.employee", "Employee")} *</label>
                  <select className="op-select" value={attForm.employeeId} onChange={(e) => setAttForm((f) => ({ ...f, employeeId: e.target.value }))} required disabled={!!editingId}>
                    <option value="">Select employee</option>
                    {employees.map((emp) => (
                      <option key={emp.id} value={emp.id}>{emp.firstName} {emp.lastName}</option>
                    ))}
                  </select>
                </div>
                <div className="op-form-group">
                  <label className="op-form-label form-label-required">{t("attendance.date", "Date")} *</label>
                  <input className="op-input" type="date" value={attForm.date} onChange={(e) => setAttForm((f) => ({ ...f, date: e.target.value }))} required />
                </div>
                <div className="op-form-group">
                  <label className="op-form-label">{t("attendance.status", "Status")}</label>
                  <select className="op-select" value={attForm.status} onChange={(e) => setAttForm((f) => ({ ...f, status: e.target.value }))}>
                    <option value="present">Present</option>
                    <option value="absent">Absent</option>
                    <option value="on_leave">On Leave</option>
                    <option value="remote">Remote</option>
                    <option value="half_day">Half Day</option>
                  </select>
                </div>
              </div>
              <div className="op-grid--3">
                <div className="op-form-group">
                  <label className="op-form-label">{t("attendance.clockIn", "Clock In")}</label>
                  <input className="op-input" type="datetime-local" value={attForm.clockIn} onChange={(e) => setAttForm((f) => ({ ...f, clockIn: e.target.value }))} />
                </div>
                <div className="op-form-group">
                  <label className="op-form-label">{t("attendance.clockOut", "Clock Out")}</label>
                  <input className="op-input" type="datetime-local" value={attForm.clockOut} onChange={(e) => setAttForm((f) => ({ ...f, clockOut: e.target.value }))} />
                </div>
                <div className="op-form-group">
                  <label className="op-form-label">{t("attendance.totalHours", "Total Hours")}</label>
                  <input className="op-input" type="number" step="0.25" min="0" value={attForm.totalHours} onChange={(e) => setAttForm((f) => ({ ...f, totalHours: e.target.value }))} placeholder="e.g. 8.00" />
                </div>
              </div>
              <div className="op-grid--3">
                <div className="op-form-group">
                  <label className="op-form-label">{t("attendance.workType", "Work Type")}</label>
                  <select className="op-select" value={attForm.workType} onChange={(e) => setAttForm((f) => ({ ...f, workType: e.target.value }))}>
                    <option value="onsite">Onsite</option>
                    <option value="remote">Remote</option>
                  </select>
                </div>
                <div className="op-form-group">
                  <label className="op-form-label">{t("attendance.breakMinutes", "Break (min)")}</label>
                  <input className="op-input" type="number" min="0" step="5" value={attForm.breakMinutes} onChange={(e) => setAttForm((f) => ({ ...f, breakMinutes: parseInt(e.target.value) || 0 }))} />
                </div>
                <div className="op-form-group">
                  <label className="op-form-label">{t("attendance.overtimeHours", "Overtime Hours")}</label>
                  <input className="op-input" type="number" step="0.25" min="0" value={attForm.overtimeHours} onChange={(e) => setAttForm((f) => ({ ...f, overtimeHours: e.target.value }))} />
                </div>
              </div>
              <div className="op-form-group">
                <label className="op-form-label">{t("attendance.notes", "Notes")}</label>
                <input className="op-input" value={attForm.notes} onChange={(e) => setAttForm((f) => ({ ...f, notes: e.target.value }))} />
              </div>
              <div className="op-form-actions" style={{ marginTop: "var(--op-space-4)" }}>
                <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={saveAttMut.isPending}>
                  {saveAttMut.isPending ? t("actions.saving", "Saving…") : editingId ? t("actions.update", "Update") : t("actions.create", "Create")}
                </button>
                <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={() => { setShowForm(false); setEditingId(null); }}>
                  {t("actions.cancel", "Cancel")}
                </button>
              </div>
            </form>
          )}

          <div className="op-section-card" style={{ overflow: "auto" }}>
            <table className="op-table" style={{ fontSize: "var(--op-text-sm)", width: "100%", borderCollapse: "collapse" }}>
              <thead>
                <tr style={{ borderBottom: "1px solid var(--op-border)", textAlign: "left" }}>
                  {[t("attendance.date", "Date"), t("hr.employee", "Employee"), t("attendance.clockIn", "Clock In"), t("attendance.clockOut", "Clock Out"), t("attendance.hours", "Hours"), t("attendance.overtime", "Overtime"), t("attendance.status", "Status"), t("attendance.workType", "Type"), ""].map((h, i) => (
                    <th key={i} style={{ padding: "var(--op-space-2) var(--op-space-3)", fontWeight: 600, fontSize: "var(--op-text-xs)", textTransform: "uppercase", letterSpacing: "0.05em", color: "var(--op-muted)" }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {attQuery.isLoading && (
                  <tr><td colSpan={9} style={{ padding: "var(--op-space-8)", textAlign: "center" }}><div className="op-spinner" style={{ margin: "0 auto" }} /></td></tr>
                )}
                {!attQuery.isLoading && attRows.length === 0 && (
                  <tr><td colSpan={9} style={{ padding: "var(--op-space-8)", textAlign: "center", color: "var(--op-muted)" }}>{t("attendance.noRecords", "No attendance records found.")}</td></tr>
                )}
                {attRows.map((row) => (
                  <tr key={row.id} style={{ borderBottom: "1px solid var(--op-border)" }}>
                    <td style={{ padding: "var(--op-space-2) var(--op-space-3)" }}>{(row.date || "").slice(0, 10)}</td>
                    <td style={{ padding: "var(--op-space-2) var(--op-space-3)" }}>{empName(row.employeeId)}</td>
                    <td style={{ padding: "var(--op-space-2) var(--op-space-3)" }}>{fmtTime(row.clockIn)}</td>
                    <td style={{ padding: "var(--op-space-2) var(--op-space-3)" }}>{fmtTime(row.clockOut)}</td>
                    <td style={{ padding: "var(--op-space-2) var(--op-space-3)" }}>{row.totalHours ?? "—"}</td>
                    <td style={{ padding: "var(--op-space-2) var(--op-space-3)" }}>{row.overtimeHours ?? "0"}</td>
                    <td style={{ padding: "var(--op-space-2) var(--op-space-3)" }}>
                      <span className={`op-badge ${ATT_STATUS_BADGE[row.status] ?? "op-badge--neutral"}`}>{row.status}</span>
                    </td>
                    <td style={{ padding: "var(--op-space-2) var(--op-space-3)" }}>{row.workType}</td>
                    <td style={{ padding: "var(--op-space-2) var(--op-space-3)" }}>
                      <div style={{ display: "flex", gap: "var(--op-space-1)" }}>
                        <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => openEdit(row)}>{t("actions.edit", "Edit")}</button>
                        <button
                          className="op-btn op-btn--ghost op-btn--sm"
                          style={{ color: "var(--op-danger)" }}
                          onClick={() => { if (window.confirm("Delete this attendance record?")) deleteAttMut.mutate(row.id); }}
                        >
                          {t("actions.delete", "Delete")}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* ── Overtime tab ──────────────────────────────────────────────────── */}
      {tab === "overtime" && (
        <>
          <div className="op-filter-bar" style={{ marginBottom: "var(--op-space-4)" }}>
            <button className="op-btn op-btn--primary op-btn--sm" onClick={() => setShowOtForm((v) => !v)}>
              + {t("attendance.newOvertime", "New Overtime Request")}
            </button>
          </div>
          {showOtForm && (
            <form className="op-section-card" style={{ marginBottom: "var(--op-space-6)" }} onSubmit={(e) => { e.preventDefault(); createOtMut.mutate(); }}>
              <div className="op-grid--3">
                <div className="op-form-group">
                  <label className="op-form-label form-label-required">{t("hr.employee", "Employee")} *</label>
                  <select className="op-select" value={otForm.employeeId} onChange={(e) => setOtForm((f) => ({ ...f, employeeId: e.target.value }))} required>
                    <option value="">Select employee</option>
                    {employees.map((emp) => (
                      <option key={emp.id} value={emp.id}>{emp.firstName} {emp.lastName}</option>
                    ))}
                  </select>
                </div>
                <div className="op-form-group">
                  <label className="op-form-label form-label-required">{t("attendance.date", "Date")} *</label>
                  <input className="op-input" type="date" value={otForm.date} onChange={(e) => setOtForm((f) => ({ ...f, date: e.target.value }))} required />
                </div>
                <div className="op-form-group">
                  <label className="op-form-label">{t("attendance.hours", "Hours")}</label>
                  <input className="op-input" type="number" step="0.25" min="0" value={otForm.hours} onChange={(e) => setOtForm((f) => ({ ...f, hours: e.target.value }))} />
                </div>
              </div>
              <div className="op-grid--2">
                <div className="op-form-group">
                  <label className="op-form-label">{t("attendance.rateMultiplier", "Rate Multiplier")}</label>
                  <input className="op-input" type="number" step="0.1" min="1" value={otForm.rateMultiplier} onChange={(e) => setOtForm((f) => ({ ...f, rateMultiplier: e.target.value }))} />
                </div>
                <div className="op-form-group">
                  <label className="op-form-label">{t("attendance.reason", "Reason")}</label>
                  <input className="op-input" value={otForm.reason} onChange={(e) => setOtForm((f) => ({ ...f, reason: e.target.value }))} />
                </div>
              </div>
              <div className="op-form-actions" style={{ marginTop: "var(--op-space-4)" }}>
                <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={createOtMut.isPending}>{t("actions.submit", "Submit")}</button>
                <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={() => setShowOtForm(false)}>{t("actions.cancel", "Cancel")}</button>
              </div>
            </form>
          )}
          <div className="op-section-card" style={{ overflow: "auto" }}>
            <table className="op-table" style={{ fontSize: "var(--op-text-sm)", width: "100%", borderCollapse: "collapse" }}>
              <thead>
                <tr style={{ borderBottom: "1px solid var(--op-border)", textAlign: "left" }}>
                  {[t("attendance.date", "Date"), t("hr.employee", "Employee"), t("attendance.hours", "Hours"), t("attendance.rateMultiplier", "Rate"), t("attendance.reason", "Reason"), t("common.status", "Status"), ""].map((h, i) => (
                    <th key={i} style={{ padding: "var(--op-space-2) var(--op-space-3)", fontWeight: 600, fontSize: "var(--op-text-xs)", textTransform: "uppercase", letterSpacing: "0.05em", color: "var(--op-muted)" }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {otQuery.isLoading && (
                  <tr><td colSpan={7} style={{ padding: "var(--op-space-8)", textAlign: "center" }}><div className="op-spinner" style={{ margin: "0 auto" }} /></td></tr>
                )}
                {!otQuery.isLoading && otRows.length === 0 && (
                  <tr><td colSpan={7} style={{ padding: "var(--op-space-8)", textAlign: "center", color: "var(--op-muted)" }}>{t("attendance.noOvertime", "No overtime requests found.")}</td></tr>
                )}
                {otRows.map((row) => (
                  <tr key={row.id} style={{ borderBottom: "1px solid var(--op-border)" }}>
                    <td style={{ padding: "var(--op-space-2) var(--op-space-3)" }}>{row.date}</td>
                    <td style={{ padding: "var(--op-space-2) var(--op-space-3)" }}>{empName(row.employeeId)}</td>
                    <td style={{ padding: "var(--op-space-2) var(--op-space-3)" }}>{row.hours ?? "—"}</td>
                    <td style={{ padding: "var(--op-space-2) var(--op-space-3)" }}>{row.rateMultiplier ?? "1.5"}</td>
                    <td style={{ padding: "var(--op-space-2) var(--op-space-3)" }}>{row.reason ?? "—"}</td>
                    <td style={{ padding: "var(--op-space-2) var(--op-space-3)" }}>
                      <span className={`op-badge ${PENDING_BADGE[row.status] ?? "op-badge--neutral"}`}>{row.status}</span>
                    </td>
                    <td style={{ padding: "var(--op-space-2) var(--op-space-3)" }}>
                      {row.status === "pending" && (
                        <div style={{ display: "flex", gap: "var(--op-space-1)" }}>
                          <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => otStatusMut.mutate({ id: row.id, action: "approve" })}>{t("actions.approve", "Approve")}</button>
                          <button className="op-btn op-btn--ghost op-btn--sm" style={{ color: "var(--op-danger)" }} onClick={() => otStatusMut.mutate({ id: row.id, action: "reject" })}>{t("actions.reject", "Reject")}</button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* ── Timesheets tab ─────────────────────────────────────────────────── */}
      {tab === "timesheets" && (
        <>
          <div className="op-filter-bar" style={{ marginBottom: "var(--op-space-4)" }}>
            <button className="op-btn op-btn--primary op-btn--sm" onClick={() => setShowTsForm((v) => !v)}>
              + {t("attendance.newTimesheet", "New Timesheet")}
            </button>
          </div>
          {showTsForm && (
            <form className="op-section-card" style={{ marginBottom: "var(--op-space-6)" }} onSubmit={(e) => { e.preventDefault(); createTsMut.mutate(); }}>
              <div className="op-grid--4">
                <div className="op-form-group">
                  <label className="op-form-label form-label-required">{t("hr.employee", "Employee")} *</label>
                  <select className="op-select" value={tsForm.employeeId} onChange={(e) => setTsForm((f) => ({ ...f, employeeId: e.target.value }))} required>
                    <option value="">Select employee</option>
                    {employees.map((emp) => (
                      <option key={emp.id} value={emp.id}>{emp.firstName} {emp.lastName}</option>
                    ))}
                  </select>
                </div>
                <div className="op-form-group">
                  <label className="op-form-label form-label-required">{t("attendance.periodStart", "Period Start")} *</label>
                  <input className="op-input" type="date" value={tsForm.periodStart} onChange={(e) => setTsForm((f) => ({ ...f, periodStart: e.target.value }))} required />
                </div>
                <div className="op-form-group">
                  <label className="op-form-label form-label-required">{t("attendance.periodEnd", "Period End")} *</label>
                  <input className="op-input" type="date" value={tsForm.periodEnd} onChange={(e) => setTsForm((f) => ({ ...f, periodEnd: e.target.value }))} required />
                </div>
                <div className="op-form-group">
                  <label className="op-form-label">{t("attendance.totalHours", "Total Hours")}</label>
                  <input className="op-input" type="number" step="0.25" min="0" value={tsForm.totalHours} onChange={(e) => setTsForm((f) => ({ ...f, totalHours: e.target.value }))} />
                </div>
              </div>
              <div className="op-form-actions" style={{ marginTop: "var(--op-space-4)" }}>
                <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={createTsMut.isPending}>{t("actions.create", "Create")}</button>
                <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={() => setShowTsForm(false)}>{t("actions.cancel", "Cancel")}</button>
              </div>
            </form>
          )}
          <div className="op-section-card" style={{ overflow: "auto" }}>
            <table className="op-table" style={{ fontSize: "var(--op-text-sm)", width: "100%", borderCollapse: "collapse" }}>
              <thead>
                <tr style={{ borderBottom: "1px solid var(--op-border)", textAlign: "left" }}>
                  {[t("hr.employee", "Employee"), t("attendance.periodStart", "Start"), t("attendance.periodEnd", "End"), t("attendance.totalHours", "Hours"), t("common.status", "Status"), ""].map((h, i) => (
                    <th key={i} style={{ padding: "var(--op-space-2) var(--op-space-3)", fontWeight: 600, fontSize: "var(--op-text-xs)", textTransform: "uppercase", letterSpacing: "0.05em", color: "var(--op-muted)" }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {tsQuery.isLoading && (
                  <tr><td colSpan={6} style={{ padding: "var(--op-space-8)", textAlign: "center" }}><div className="op-spinner" style={{ margin: "0 auto" }} /></td></tr>
                )}
                {!tsQuery.isLoading && tsRows.length === 0 && (
                  <tr><td colSpan={6} style={{ padding: "var(--op-space-8)", textAlign: "center", color: "var(--op-muted)" }}>{t("attendance.noTimesheets", "No timesheets found.")}</td></tr>
                )}
                {tsRows.map((row) => (
                  <tr key={row.id} style={{ borderBottom: "1px solid var(--op-border)" }}>
                    <td style={{ padding: "var(--op-space-2) var(--op-space-3)" }}>{empName(row.employeeId)}</td>
                    <td style={{ padding: "var(--op-space-2) var(--op-space-3)" }}>{row.periodStart ?? "—"}</td>
                    <td style={{ padding: "var(--op-space-2) var(--op-space-3)" }}>{row.periodEnd ?? "—"}</td>
                    <td style={{ padding: "var(--op-space-2) var(--op-space-3)" }}>{row.totalHours}</td>
                    <td style={{ padding: "var(--op-space-2) var(--op-space-3)" }}>
                      <span className={`op-badge ${TS_STATUS_BADGE[row.status] ?? "op-badge--neutral"}`}>{row.status}</span>
                    </td>
                    <td style={{ padding: "var(--op-space-2) var(--op-space-3)" }}>
                      <div style={{ display: "flex", gap: "var(--op-space-1)" }}>
                        {row.status === "draft" && (
                          <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => tsActionMut.mutate({ id: row.id, action: "submit" })}>{t("actions.submit", "Submit")}</button>
                        )}
                        {row.status === "submitted" && (
                          <>
                            <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => tsActionMut.mutate({ id: row.id, action: "approve" })}>{t("actions.approve", "Approve")}</button>
                            <button className="op-btn op-btn--ghost op-btn--sm" style={{ color: "var(--op-danger)" }} onClick={() => tsActionMut.mutate({ id: row.id, action: "reject" })}>{t("actions.reject", "Reject")}</button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* ── Corrections tab ────────────────────────────────────────────────── */}
      {tab === "corrections" && (
        <div className="op-section-card" style={{ overflow: "auto" }}>
          <table className="op-table" style={{ fontSize: "var(--op-text-sm)", width: "100%", borderCollapse: "collapse" }}>
            <thead>
              <tr style={{ borderBottom: "1px solid var(--op-border)", textAlign: "left" }}>
                {[t("hr.employee", "Employee"), t("attendance.attendanceId", "Attendance"), t("attendance.reason", "Reason"), t("attendance.changes", "Proposed Changes"), t("common.status", "Status"), ""].map((h, i) => (
                  <th key={i} style={{ padding: "var(--op-space-2) var(--op-space-3)", fontWeight: 600, fontSize: "var(--op-text-xs)", textTransform: "uppercase", letterSpacing: "0.05em", color: "var(--op-muted)" }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {corrQuery.isLoading && (
                <tr><td colSpan={6} style={{ padding: "var(--op-space-8)", textAlign: "center" }}><div className="op-spinner" style={{ margin: "0 auto" }} /></td></tr>
              )}
              {!corrQuery.isLoading && corrRows.length === 0 && (
                <tr><td colSpan={6} style={{ padding: "var(--op-space-8)", textAlign: "center", color: "var(--op-muted)" }}>{t("attendance.noCorrections", "No attendance corrections found.")}</td></tr>
              )}
              {corrRows.map((row) => (
                <tr key={row.id} style={{ borderBottom: "1px solid var(--op-border)" }}>
                  <td style={{ padding: "var(--op-space-2) var(--op-space-3)" }}>{row.employeeId ? empName(row.employeeId) : "—"}</td>
                  <td style={{ padding: "var(--op-space-2) var(--op-space-3)", fontFamily: "monospace", fontSize: "var(--op-text-xs)" }}>{(row.attendanceId || "").slice(0, 8)}…</td>
                  <td style={{ padding: "var(--op-space-2) var(--op-space-3)" }}>{row.reason ?? "—"}</td>
                  <td style={{ padding: "var(--op-space-2) var(--op-space-3)" }}>
                    {row.newValues ? Object.entries(row.newValues as Record<string, unknown>).map(([k, v]) => (
                      <span key={k} className="op-badge op-badge--neutral" style={{ marginRight: "var(--op-space-1)" }}>{k}: {String(v)}</span>
                    )) : "—"}
                  </td>
                  <td style={{ padding: "var(--op-space-2) var(--op-space-3)" }}>
                    <span className={`op-badge ${PENDING_BADGE[row.status] ?? "op-badge--neutral"}`}>{row.status}</span>
                  </td>
                  <td style={{ padding: "var(--op-space-2) var(--op-space-3)" }}>
                    {row.status === "pending" && (
                      <div style={{ display: "flex", gap: "var(--op-space-1)" }}>
                        <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => corrStatusMut.mutate({ id: row.id, action: "approve" })}>{t("actions.approve", "Approve")}</button>
                        <button className="op-btn op-btn--ghost op-btn--sm" style={{ color: "var(--op-danger)" }} onClick={() => corrStatusMut.mutate({ id: row.id, action: "reject" })}>{t("actions.reject", "Reject")}</button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
