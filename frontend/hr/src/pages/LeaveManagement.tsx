import React, { useState } from "react";
import { X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useQueryClient, useQuery, useMutation } from "@tanstack/react-query";
import {
  useListLeaveRequests,
  getListLeaveRequestsQueryKey,
  useCreateLeaveRequest,
  useUpdateLeaveRequest,
} from "@workspace/api-client-react";
import type { CreateLeaveRequestRequest, LeaveRequest } from "@workspace/api-client-react";
import { customFetch } from "@workspace/api-client-react";
import { toast } from "sonner";
import { DataTable } from "@shared/components/data/DataTable";
import type { Column } from "@shared/components/data/DataTable";
import { getApiError, useEmployees, useEmployeeMap, type LeaveApproval, type LeaveRequestRow } from "../hrApi";

const STATUS_BADGE: Record<string, string> = {
  approved: "op-badge--success",
  rejected: "op-badge--danger",
  pending: "op-badge--neutral",
  cancelled: "op-badge--neutral",
};

interface LeaveForm {
  employeeId: string;
  leaveType: string;
  startDate: string;
  endDate: string;
  durationDays: number;
  reason: string;
}

const EMPTY_FORM: LeaveForm = {
  employeeId: "",
  leaveType: "annual",
  startDate: "",
  endDate: "",
  durationDays: 0,
  reason: "",
};

const LEAVE_TYPE_OPTIONS = ["annual", "sick", "maternity", "paternity", "unpaid", "custom"];

export default function LeaveManagement() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { data: requests, isLoading } = useListLeaveRequests();
  const createRequest = useCreateLeaveRequest({
    mutation: { onSuccess: () => qc.invalidateQueries({ queryKey: getListLeaveRequestsQueryKey() }) },
  });
  const updateRequest = useUpdateLeaveRequest({
    mutation: { onSuccess: () => qc.invalidateQueries({ queryKey: getListLeaveRequestsQueryKey() }) },
  });

  const { data: employees = [] } = useEmployees();
  const { data: empMap } = useEmployeeMap();
  const empName = (id: string) => empMap?.[id] ?? id.slice(0, 8);

  const cancelRequest = useMutation({
    mutationFn: (id: string) => customFetch(`/api/hr/leave-requests/${id}/cancel`, { method: "POST" }),
    onSuccess: () => {
      toast.success(t("hr.leaveCancelled", "Leave request cancelled — balance restored"));
      qc.invalidateQueries({ queryKey: getListLeaveRequestsQueryKey() });
    },
    onError: (err) => toast.error(getApiError(err).message),
  });

  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<LeaveForm>(EMPTY_FORM);

  const [detailId, setDetailId] = useState<string | null>(null);
  const [showDetail, setShowDetail] = useState(false);

  const approvalsQuery = useQuery<LeaveApproval[]>({
    queryKey: ["hr-leave-approvals", detailId],
    queryFn: () => customFetch<LeaveApproval[]>(`/api/hr/leave-requests/${detailId}/approvals`),
    enabled: !!detailId && showDetail,
  });

  function openDetail(id: string) {
    setDetailId(id);
    setShowDetail(true);
  }

  const columns: Column<LeaveRequest>[] = [
    { key: "employeeId", header: t("hr.employee", "Employee"), render: (v) => empName(v as string) },
    {
      key: "leaveType",
      header: t("hr.type", "Type"),
      width: "100px",
      render: (v) => <span className="op-badge op-badge--neutral">{String(v)}</span>,
    },
    {
      key: "startDate",
      header: t("common.start", "Start"),
      width: "110px",
      render: (v) => v ? new Date(v as string).toLocaleDateString() : "—",
    },
    {
      key: "endDate",
      header: t("common.end", "End"),
      width: "110px",
      render: (v) => v ? new Date(v as string).toLocaleDateString() : "—",
    },
    { key: "durationDays", header: t("hr.days", "Days"), width: "70px" },
    {
      key: "reason",
      header: t("hr.reason", "Reason"),
      render: (v) => v ? <span style={{ fontSize: "var(--op-text-sm)" }}>{String(v)}</span> : "—",
    },
    {
      key: "requiredApprovalLevel",
      header: t("hr.approvalLevel", "Approval"),
      width: "110px",
      render: (_, row) => {
        const rowData = row as unknown as LeaveRequestRow;
        const current = rowData.approvalLevel ?? 0;
        const required = rowData.requiredApprovalLevel ?? 1;
        const done = row.status === "approved";
        return (
          <span className={`op-badge ${done ? "op-badge--success" : current >= required ? "op-badge--info" : "op-badge--warning"}`}>
            {done ? `${required}/${required}` : `${current}/${required}`}
          </span>
        );
      },
    },
    {
      key: "status",
      header: t("common.status", "Status"),
      width: "110px",
      render: (v) => {
        const s = v as string;
        const cls = STATUS_BADGE[s] ?? "op-badge--neutral";
        return <span className={`op-badge ${cls}`}>{t(`hr.leaveStatus.${s}`, s)}</span>;
      },
    },
    {
      key: "id",
      header: t("table.actions", "Actions"),
      width: "240px",
      render: (_, row) => (
        <div style={{ display: "flex", gap: "var(--op-space-2)", flexWrap: "wrap" }}>
          <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => openDetail(row.id)}>
            {t("hr.detail", "Detail")}
          </button>
          {row.status === "pending" && (
            <>
              <button
                className="op-btn op-btn--ghost op-btn--sm"
                onClick={() => updateRequest.mutate(
                  { id: row.id, data: { status: "approved" } },
                  { onSuccess: () => toast.success(t("hr.leaveApproved", "Approval step recorded")) },
                )}
              >
                {t("actions.approve", "Approve")}
              </button>
              <button
                className="op-btn op-btn--ghost op-btn--sm"
                style={{ color: "var(--op-danger)" }}
                onClick={() => updateRequest.mutate({ id: row.id, data: { status: "rejected" } })}
              >
                {t("actions.reject", "Reject")}
              </button>
            </>
          )}
          {(row.status === "pending" || row.status === "approved") && (
            <button
              className="op-btn op-btn--ghost op-btn--sm"
              onClick={() => { if (window.confirm(t("hr.confirmCancel", "Cancel this leave request? Balance will be restored."))) cancelRequest.mutate(row.id); }}
            >
              {t("actions.cancel", "Cancel")}
            </button>
          )}
        </div>
      ),
    },
  ];

  function calcDuration(start: string, end: string): number {
    if (!start || !end) return 0;
    const ms = new Date(end).getTime() - new Date(start).getTime();
    return Math.max(1, Math.ceil(ms / (1000 * 60 * 60 * 24)) + 1);
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const duration = calcDuration(form.startDate, form.endDate);
    const payload: CreateLeaveRequestRequest = {
      ...form,
      durationDays: duration,
      leaveType: form.leaveType as CreateLeaveRequestRequest["leaveType"],
    };
    createRequest.mutate(
      { data: payload },
      {
        onSuccess: () => {
          toast.success(t("hr.leaveCreated", "Leave request submitted"));
          setShowForm(false);
          setForm(EMPTY_FORM);
        },
        onError: (err) => {
          const info = getApiError(err);
          if (info.code === "BLACKOUT_PERIOD") toast.error(t("hr.blackoutError", "Leave overlaps a blackout period."));
          else if (info.code === "INSUFFICIENT_BALANCE") toast.error(t("hr.insufficientBalance", "Insufficient leave balance for this request."));
          else toast.error(info.message);
        },
      },
    );
  }

  const list = Array.isArray(requests) ? requests as LeaveRequest[] : [];
  const pendingCount = list.filter(r => r.status === "pending").length;
  const approvedCount = list.filter(r => r.status === "approved").length;
  const cancelledCount = list.filter(r => r.status === "cancelled").length;

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">{t("hr.leaveManagement", "Leave Management")}</h1>
          <p className="op-page-subtitle">{t("hr.leaveSubtitle", "Track leave requests and balances across the organization")}</p>
        </div>
        <div className="op-header-actions">
          <button className="op-btn op-btn--primary" onClick={() => setShowForm(!showForm)}>{t("hr.newRequest", "+ New Request")}</button>
        </div>
      </div>

      {/* Stats */}
      <div className="op-stats-grid">
        <div className="op-stat-card">
          <div className="op-stat-card__icon" style={{ background: "var(--op-warning-bg)" }}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--op-warning)" strokeWidth="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
          </div>
          <div>
            <div className="op-stat-card__label">{t("hr.pending", "Pending")}</div>
            <div className="op-stat-card__value">{pendingCount}</div>
            <div className="op-stat-card__sublabel">{t("hr.awaitingApproval", "awaiting approval")}</div>
          </div>
        </div>
        <div className="op-stat-card">
          <div className="op-stat-card__icon" style={{ background: "var(--op-success-bg)" }}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--op-success)" strokeWidth="2"><polyline points="20 6 9 17 4 12"/></svg>
          </div>
          <div>
            <div className="op-stat-card__label">{t("hr.approved", "Approved")}</div>
            <div className="op-stat-card__value">{approvedCount}</div>
          </div>
        </div>
        <div className="op-stat-card">
          <div className="op-stat-card__icon" style={{ background: "var(--op-accent-lt)" }}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--op-accent)" strokeWidth="2"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
          </div>
          <div>
            <div className="op-stat-card__label">{t("hr.totalRequests", "Total Requests")}</div>
            <div className="op-stat-card__value">{list.length}</div>
          </div>
        </div>
        <div className="op-stat-card">
          <div className="op-stat-card__icon" style={{ background: "var(--op-bg)" }}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--op-muted)" strokeWidth="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
          </div>
          <div>
            <div className="op-stat-card__label">{t("hr.cancelled", "Cancelled")}</div>
            <div className="op-stat-card__value">{cancelledCount}</div>
          </div>
        </div>
      </div>

      <div className="op-section-card__header" style={{ marginBottom: "var(--op-space-3)", marginTop: "var(--op-space-6)" }}>
        <h2 className="op-section-card__title">{t("hr.leaveRequests", "Leave Requests")}</h2>
      </div>

      {showForm && (
        <form className="op-section-card" onSubmit={handleSubmit} style={{ marginBottom: "var(--op-space-6)" }}>
          <div className="op-grid--2">
            <div className="op-form-group">
              <label className="op-form-label form-label-required">{t("hr.employee", "Employee")}</label>
              <select className="op-select" value={form.employeeId} onChange={e => setForm(f => ({ ...f, employeeId: e.target.value }))} required>
                <option value="">{t("hr.selectEmployee", "Select employee")}</option>
                {employees.map((emp) => (
                  <option key={emp.id} value={emp.id}>{emp.firstName} {emp.lastName}{emp.employeeNumber ? ` (${emp.employeeNumber})` : ""}</option>
                ))}
              </select>
            </div>
            <div className="op-form-group">
              <label className="op-form-label form-label-required">{t("hr.leaveType", "Leave Type")}</label>
              <select className="op-select" value={form.leaveType} onChange={e => setForm(f => ({ ...f, leaveType: e.target.value }))}>
                {LEAVE_TYPE_OPTIONS.map((lt) => (
                  <option key={lt} value={lt}>{lt}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="op-grid--2">
            <div className="op-form-group">
              <label className="op-form-label form-label-required">{t("hr.startDate", "Start Date")}</label>
              <input className="op-input" type="date" value={form.startDate} onChange={e => setForm(f => ({ ...f, startDate: e.target.value }))} required />
            </div>
            <div className="op-form-group">
              <label className="op-form-label form-label-required">{t("hr.endDate", "End Date")}</label>
              <input className="op-input" type="date" value={form.endDate} onChange={e => setForm(f => ({ ...f, endDate: e.target.value }))} required />
            </div>
          </div>
          <div className="op-form-group">
            <label className="op-form-label">{t("hr.reason", "Reason")}</label>
            <input className="op-input" value={form.reason} onChange={e => setForm(f => ({ ...f, reason: e.target.value }))} placeholder={t("hr.reasonPlaceholder", "Optional note")} />
          </div>
          <p className="op-form-hint" style={{ fontSize: "var(--op-text-xs)", color: "var(--op-muted)", marginTop: "var(--op-space-1)" }}>
            {t("hr.workingDaysHint", "Duration is computed on working days (weekends + holidays excluded).")}
          </p>
          <div className="op-form-actions" style={{ marginTop: "var(--op-space-4)" }}>
            <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={createRequest.isPending}>
              {createRequest.isPending ? t("actions.saving", "Saving…") : t("actions.submit", "Submit")}
            </button>
            <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={() => setShowForm(false)}>{t("actions.cancel", "Cancel")}</button>
          </div>
        </form>
      )}

      <DataTable<LeaveRequest>
        columns={columns}
        data={list}
        loading={isLoading}
        emptyMessage={t("hr.noLeaveRequests", "No leave requests found.")}
      />

      {/* Approval detail drawer */}
      {showDetail && (
        <div className="op-modal-backdrop" onClick={() => setShowDetail(false)} style={{
          position: "fixed", inset: 0, background: "rgba(0,0,0,0.4)", display: "flex",
          justifyContent: "flex-end", zIndex: 50,
        }}>
          <div className="op-panel" onClick={(e) => e.stopPropagation()} style={{
            width: "min(440px, 100%)", height: "100%", background: "var(--op-surface)",
            padding: "var(--op-space-6)", overflowY: "auto",
          }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "var(--op-space-4)" }}>
              <h2 className="op-section-card__title">{t("hr.approvalHistory", "Approval History")}</h2>
              <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => setShowDetail(false)} aria-label="Close"><X size={14} /></button>
            </div>
            {approvalsQuery.isLoading && <div className="op-spinner" style={{ margin: "2rem auto" }} />}
            {!approvalsQuery.isLoading && (approvalsQuery.data?.length ?? 0) === 0 && (
              <p style={{ color: "var(--op-muted)" }}>{t("hr.noApprovals", "No approvals recorded yet.")}</p>
            )}
            {(approvalsQuery.data ?? []).map((a) => (
              <div key={a.id} className="op-section-card" style={{ marginBottom: "var(--op-space-3)", padding: "var(--op-space-4)" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span className="op-badge op-badge--neutral">Level {a.level}</span>
                  <span className={`op-badge ${a.decision === "approved" ? "op-badge--success" : "op-badge--danger"}`}>{a.decision}</span>
                </div>
                <p style={{ fontSize: "var(--op-text-sm)", marginTop: "var(--op-space-2)" }}>
                  {a.approverId ? empName(a.approverId) : "—"}
                </p>
                {a.comment && <p style={{ fontSize: "var(--op-text-sm)", color: "var(--op-muted)" }}>{a.comment}</p>}
                {a.decidedAt && <p style={{ fontSize: "var(--op-text-xs)", color: "var(--op-muted)", marginTop: "var(--op-space-1)" }}>{new Date(a.decidedAt).toLocaleString()}</p>}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
