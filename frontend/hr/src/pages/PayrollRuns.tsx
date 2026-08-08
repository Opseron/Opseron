import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { customFetch } from "@workspace/api-client-react";
import { toast } from "sonner";
import {
  getApiError,
  downloadBlob,
  useEmployees,
  type PayrollRun,
  type PayrollRunDetail,
  type PayrollApproval,
  type PayrollAdjustment,
} from "../hrApi";
import { X } from "lucide-react";

const STATUS_BADGE: Record<string, string> = {
  draft: "op-badge--neutral",
  submitted: "op-badge--info",
  approved: "op-badge--warning",
  processed: "op-badge--accent",
  paid: "op-badge--success",
  voided: "op-badge--danger",
};

interface CreateForm {
  runDate: string;
  periodStart: string;
  periodEnd: string;
}

const EMPTY_FORM: CreateForm = { runDate: "", periodStart: "", periodEnd: "" };

export default function PayrollRuns() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { data: employees = [] } = useEmployees();

  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<CreateForm>(EMPTY_FORM);

  const invalidateRuns = () => qc.invalidateQueries({ queryKey: ["hr-payroll-runs"] });

  const runsQuery = useQuery<PayrollRun[]>({
    queryKey: ["hr-payroll-runs"],
    queryFn: async () => {
      const raw = await customFetch<{ items?: PayrollRun[] } | PayrollRun[]>("/api/hr/payroll-runs");
      return Array.isArray(raw) ? raw : (raw?.items ?? []);
    },
  });

  const actionMut = useMutation({
    mutationFn: ({ id, action }: { id: string; action: string }) =>
      customFetch(`/api/hr/payroll-runs/${id}/${action}`, { method: "POST" }),
    onSuccess: () => {
      toast.success(t("payroll.actionDone", "Payroll run updated"));
      invalidateRuns();
    },
    onError: (err) => {
      const info = getApiError(err);
      if (info.status === 403) toast.error(t("payroll.permissionDenied", "You need the HR process-payroll permission for this action."));
      else if (info.code === "LOCKED") toast.error(t("payroll.locked", "This payroll run is locked."));
      else if (info.code === "INVALID_STATUS" || info.code === "STATE_CHANGED") toast.error(info.message);
      else toast.error(info.message);
    },
  });

  const createRun = useMutation({
    mutationFn: (data: CreateForm) =>
      customFetch("/api/hr/payroll-runs", {
        method: "POST",
        body: JSON.stringify({
          runDate: new Date(data.runDate).toISOString(),
          periodStart: new Date(data.periodStart).toISOString(),
          periodEnd: new Date(data.periodEnd).toISOString(),
        }),
      }),
    onSuccess: () => {
      toast.success(t("payroll.runCreated", "Payroll run created"));
      setShowForm(false);
      setForm(EMPTY_FORM);
      invalidateRuns();
    },
    onError: (err) => {
      const info = getApiError(err);
      if (info.status === 403) toast.error(t("payroll.permissionDenied", "You need the HR process-payroll permission for this action."));
      else toast.error(info.message);
    },
  });

  // ── Detail drawer ─────────────────────────────────────────────────────────

  const [detailId, setDetailId] = useState<string | null>(null);
  const [showDetail, setShowDetail] = useState(false);

  const detailQuery = useQuery<PayrollRunDetail>({
    queryKey: ["hr-payroll-run", detailId],
    queryFn: () => customFetch<PayrollRunDetail>(`/api/hr/payroll-runs/${detailId}`),
    enabled: !!detailId && showDetail,
  });

  const versionsQuery = useQuery<{ versions: PayrollRun[] }>({
    queryKey: ["hr-payroll-run-versions", detailId],
    queryFn: () => customFetch<{ versions: PayrollRun[] }>(`/api/hr/payroll-runs/${detailId}/versions`),
    enabled: !!detailId && showDetail,
  });

  const adjustmentsQuery = useQuery<PayrollAdjustment[]>({
    queryKey: ["hr-payroll-adjustments", detailId],
    queryFn: () => customFetch<PayrollAdjustment[]>(`/api/hr/payroll-adjustments?payrollRunId=${detailId}`),
    enabled: !!detailId && showDetail,
  });

  // ── Adjustments editor ────────────────────────────────────────────────────

  const [adjForm, setAdjForm] = useState({ amount: "", employeeId: "", adjustmentType: "", reason: "" });

  const createAdjustment = useMutation({
    mutationFn: () => {
      const body: Record<string, unknown> = { payrollRunId: detailId, amount: adjForm.amount };
      if (adjForm.employeeId) body.employeeId = adjForm.employeeId;
      if (adjForm.adjustmentType) body.adjustmentType = adjForm.adjustmentType;
      if (adjForm.reason) body.reason = adjForm.reason;
      return customFetch("/api/hr/payroll-adjustments", { method: "POST", body: JSON.stringify(body) });
    },
    onSuccess: () => {
      toast.success(t("payroll.adjustmentAdded", "Adjustment added"));
      setAdjForm({ amount: "", employeeId: "", adjustmentType: "", reason: "" });
      qc.invalidateQueries({ queryKey: ["hr-payroll-adjustments", detailId] });
      qc.invalidateQueries({ queryKey: ["hr-payroll-run", detailId] });
    },
    onError: (err) => {
      const info = getApiError(err);
      if (info.code === "LOCKED") toast.error(t("payroll.locked", "This payroll run is locked."));
      else toast.error(info.message);
    },
  });

  const deleteAdjustment = useMutation({
    mutationFn: (id: string) => customFetch(`/api/hr/payroll-adjustments/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      toast.success(t("payroll.adjustmentRemoved", "Adjustment removed"));
      qc.invalidateQueries({ queryKey: ["hr-payroll-adjustments", detailId] });
      qc.invalidateQueries({ queryKey: ["hr-payroll-run", detailId] });
    },
    onError: (err) => toast.error(getApiError(err).message),
  });

  function openDetail(row: PayrollRun) {
    setDetailId(row.id);
    setShowDetail(true);
  }

  const list = runsQuery.data ?? [];
  const draftCount = list.filter((r) => r.status === "draft").length;
  const processedCount = list.filter((r) => r.status === "processed").length;
  const paidCount = list.filter((r) => r.status === "paid").length;

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">{t("hr.payrollRuns", "Payroll Runs")}</h1>
          <p className="op-page-subtitle">{t("hr.payrollRunsSubtitle", "Manage and process payroll runs")}</p>
        </div>
        <div className="op-header-actions">
          <button className="op-btn op-btn--primary" onClick={() => setShowForm(!showForm)}>
            + {t("payroll.newRun", "New Run")}
          </button>
        </div>
      </div>

      <div className="op-stats-grid">
        <div className="op-stat-card">
          <div className="op-stat-card__icon" style={{ background: "var(--op-bg)" }}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--op-muted)" strokeWidth="2">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
              <polyline points="14 2 14 8 20 8"/>
            </svg>
          </div>
          <div>
            <div className="op-stat-card__label">{t("payroll.total", "Total Runs")}</div>
            <div className="op-stat-card__value">{list.length}</div>
          </div>
        </div>
        <div className="op-stat-card">
          <div className="op-stat-card__icon" style={{ background: "var(--op-warning-bg)" }}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--op-warning)" strokeWidth="2">
              <circle cx="12" cy="12" r="10"/>
              <polyline points="12 6 12 12 16 14"/>
            </svg>
          </div>
          <div>
            <div className="op-stat-card__label">{t("payroll.draft", "Draft")}</div>
            <div className="op-stat-card__value">{draftCount}</div>
          </div>
        </div>
        <div className="op-stat-card">
          <div className="op-stat-card__icon" style={{ background: "var(--op-accent-lt)" }}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--op-accent)" strokeWidth="2">
              <polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/>
            </svg>
          </div>
          <div>
            <div className="op-stat-card__label">{t("payroll.processed", "Processed")}</div>
            <div className="op-stat-card__value">{processedCount}</div>
          </div>
        </div>
        <div className="op-stat-card">
          <div className="op-stat-card__icon" style={{ background: "var(--op-success-bg)" }}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--op-success)" strokeWidth="2">
              <line x1="12" y1="1" x2="12" y2="23"/>
              <path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>
            </svg>
          </div>
          <div>
            <div className="op-stat-card__label">{t("payroll.paid", "Paid")}</div>
            <div className="op-stat-card__value">{paidCount}</div>
          </div>
        </div>
      </div>

      <div className="op-section-card__header" style={{ marginTop: "var(--op-space-6)", marginBottom: "var(--op-space-3)" }}>
        <h2 className="op-section-card__title">{t("payroll.runs", "Runs")}</h2>
      </div>

      {showForm && (
        <form className="op-section-card" onSubmit={(e) => { e.preventDefault(); createRun.mutate(form); }} style={{ marginBottom: "var(--op-space-6)" }}>
          <div className="op-grid--3">
            <div className="op-form-group">
              <label className="op-form-label">{t("payroll.runDate", "Run Date")}</label>
              <input
                className="op-input"
                type="date"
                value={form.runDate}
                onChange={e => setForm(f => ({ ...f, runDate: e.target.value }))}
                required
              />
            </div>
            <div className="op-form-group">
              <label className="op-form-label">{t("payroll.periodStart", "Period Start")}</label>
              <input
                className="op-input"
                type="date"
                value={form.periodStart}
                onChange={e => setForm(f => ({ ...f, periodStart: e.target.value }))}
                required
              />
            </div>
            <div className="op-form-group">
              <label className="op-form-label">{t("payroll.periodEnd", "Period End")}</label>
              <input
                className="op-input"
                type="date"
                value={form.periodEnd}
                onChange={e => setForm(f => ({ ...f, periodEnd: e.target.value }))}
                required
              />
            </div>
          </div>
          <div className="op-form-actions" style={{ marginTop: "var(--op-space-4)" }}>
            <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={createRun.isPending}>
              {createRun.isPending ? t("actions.creating", "Creating…") : t("actions.create", "Create")}
            </button>
            <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={() => setShowForm(false)}>
              {t("actions.cancel", "Cancel")}
            </button>
          </div>
        </form>
      )}

      <div className="op-section-card" style={{ overflow: "auto" }}>
        <table className="op-table" style={{ fontSize: "var(--op-text-sm)", width: "100%", borderCollapse: "collapse" }}>
          <thead>
            <tr style={{ borderBottom: "1px solid var(--op-border)", textAlign: "left" }}>
              {[t("payroll.runDate", "Run Date"), t("payroll.period", "Period"), t("payroll.status", "Status"), t("payroll.version", "Version"), t("payroll.locked", "Locked"), t("common.actions", "Actions")].map((h, i) => (
                <th key={i} style={{ padding: "var(--op-space-2) var(--op-space-3)", fontWeight: 600, fontSize: "var(--op-text-xs)", textTransform: "uppercase", letterSpacing: "0.05em", color: "var(--op-muted)" }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {runsQuery.isLoading && (
              <tr><td colSpan={6} style={{ padding: "var(--op-space-8)", textAlign: "center" }}><div className="op-spinner" style={{ margin: "0 auto" }} /></td></tr>
            )}
            {!runsQuery.isLoading && list.length === 0 && (
              <tr><td colSpan={6} style={{ padding: "var(--op-space-8)", textAlign: "center", color: "var(--op-muted)" }}>{t("payroll.noRuns", "No payroll runs found.")}</td></tr>
            )}
            {list.map((row) => {
              const st = row.status;
              return (
                <tr key={row.id} style={{ borderBottom: "1px solid var(--op-border)" }}>
                  <td style={{ padding: "var(--op-space-2) var(--op-space-3)" }}>{row.runDate ? new Date(row.runDate).toLocaleDateString() : "—"}</td>
                  <td style={{ padding: "var(--op-space-2) var(--op-space-3)" }}>
                    <span style={{ fontSize: "var(--op-text-xs)" }}>
                      {row.periodStart ? new Date(row.periodStart).toLocaleDateString() : "—"} – {row.periodEnd ? new Date(row.periodEnd).toLocaleDateString() : "—"}
                    </span>
                  </td>
                  <td style={{ padding: "var(--op-space-2) var(--op-space-3)" }}>
                    <span className={`op-badge ${STATUS_BADGE[st] ?? "op-badge--neutral"}`}>{t(`payroll.status.${st}`, st)}</span>
                  </td>
                  <td style={{ padding: "var(--op-space-2) var(--op-space-3)" }}>v{row.version}</td>
                  <td style={{ padding: "var(--op-space-2) var(--op-space-3)" }}>
                    <span className={`op-badge ${row.locked ? "op-badge--warning" : "op-badge--neutral"}`}>{row.locked ? "Locked" : "Open"}</span>
                  </td>
                  <td style={{ padding: "var(--op-space-2) var(--op-space-3)" }}>
                    <div style={{ display: "flex", gap: "var(--op-space-1)", flexWrap: "wrap" }}>
                      <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => openDetail(row)}>{t("payroll.detail", "Detail")}</button>
                      {(st === "processed" || st === "paid") && (
                        <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => navigate(`/hr/payroll-runs/${row.id}/payslips`)}>
                          {t("payroll.viewPayslips", "Payslips")}
                        </button>
                      )}
                      {(st === "approved" || st === "processed") && (
                        <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => downloadBlob(`/api/hr/payroll-runs/${row.id}/bank-file`, `bank-file-${row.id}.csv`).catch((e) => toast.error(getApiError(e).message))}>
                          {t("payroll.bankFile", "Bank File")}
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Detail drawer */}
      {showDetail && (
        <div className="op-modal-backdrop" onClick={() => setShowDetail(false)} style={{
          position: "fixed", inset: 0, background: "rgba(0,0,0,0.4)", display: "flex",
          justifyContent: "flex-end", zIndex: 50,
        }}>
          <div className="op-panel" onClick={(e) => e.stopPropagation()} style={{
            width: "min(560px, 100%)", height: "100%", background: "var(--op-surface)",
            padding: "var(--op-space-6)", overflowY: "auto",
          }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "var(--op-space-4)" }}>
              <h2 className="op-section-card__title">{t("payroll.runDetail", "Payroll Run Detail")}</h2>
              <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => setShowDetail(false)} aria-label="Close"><X size={14} /></button>
            </div>

            {detailQuery.isLoading && <div className="op-spinner" style={{ margin: "2rem auto" }} />}

            {detailQuery.data && (() => {
              const d = detailQuery.data;
              return (
                <>
                  {/* Header meta */}
                  <div className="op-grid--2" style={{ marginBottom: "var(--op-space-4)" }}>
                    <div className="op-form-group" style={{ marginBottom: 0 }}>
                      <div className="op-form-label" style={{ fontSize: "var(--op-text-xs)" }}>{t("payroll.status", "Status")}</div>
                      <span className={`op-badge ${STATUS_BADGE[d.status] ?? "op-badge--neutral"}`}>{d.status}</span>
                    </div>
                    <div className="op-form-group" style={{ marginBottom: 0 }}>
                      <div className="op-form-label" style={{ fontSize: "var(--op-text-xs)" }}>{t("payroll.payslipCount", "Payslips")}</div>
                      <span>{d.payslipCount}</span>
                    </div>
                  </div>
                  <div className="op-form-group" style={{ marginBottom: "var(--op-space-4)" }}>
                    <div className="op-form-label" style={{ fontSize: "var(--op-text-xs)" }}>{t("payroll.currency", "Currency")}</div>
                    <span>{d.currency ?? "USD"}</span>
                  </div>

                  {/* State machine actions */}
                  <div style={{ display: "flex", gap: "var(--op-space-2)", flexWrap: "wrap", marginBottom: "var(--op-space-6)" }}>
                    {d.status === "draft" && (
                      <button className="op-btn op-btn--primary op-btn--sm" onClick={() => actionMut.mutate({ id: d.id, action: "submit" })}>
                        {t("payroll.submit", "Submit")}
                      </button>
                    )}
                    {d.status === "submitted" && (
                      <>
                        <button className="op-btn op-btn--primary op-btn--sm" onClick={() => actionMut.mutate({ id: d.id, action: "approve" })}>
                          {t("payroll.approve", "Approve")}
                        </button>
                        <button className="op-btn op-btn--ghost op-btn--sm" style={{ color: "var(--op-danger)" }} onClick={() => actionMut.mutate({ id: d.id, action: "reject" })}>
                          {t("payroll.reject", "Reject")}
                        </button>
                      </>
                    )}
                    {d.status === "approved" && (
                      <button className="op-btn op-btn--primary op-btn--sm" onClick={() => actionMut.mutate({ id: d.id, action: "process" })}>
                        {t("payroll.process", "Process")}
                      </button>
                    )}
                    {(d.status === "approved" || d.status === "processed") && (
                      <>
                        <button className="op-btn op-btn--primary op-btn--sm" onClick={() => actionMut.mutate({ id: d.id, action: "mark-paid" })}>
                          {t("payroll.markPaid", "Mark Paid")}
                        </button>
                        <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => actionMut.mutate({ id: d.id, action: "reprocess" })}>
                          {t("payroll.reprocess", "Reprocess")}
                        </button>
                        <button className="op-btn op-btn--ghost op-btn--sm" style={{ color: "var(--op-danger)" }} onClick={() => { if (window.confirm(t("payroll.confirmVoid", "Void this payroll run? This is irreversible."))) actionMut.mutate({ id: d.id, action: "void" }); }}>
                          {t("payroll.void", "Void")}
                        </button>
                      </>
                    )}
                    {d.status !== "paid" && d.status !== "voided" && (
                      d.locked
                        ? <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => actionMut.mutate({ id: d.id, action: "unlock" })}>{t("payroll.unlock", "Unlock")}</button>
                        : <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => actionMut.mutate({ id: d.id, action: "lock" })}>{t("payroll.lock", "Lock")}</button>
                    )}
                  </div>

                  {/* Approvals */}
                  <h3 className="op-section-card__title" style={{ marginBottom: "var(--op-space-3)" }}>{t("payroll.approvals", "Approvals")}</h3>
                  {d.approvals.length === 0 ? (
                    <p style={{ color: "var(--op-muted)", fontSize: "var(--op-text-sm)", marginBottom: "var(--op-space-4)" }}>{t("payroll.noApprovals", "No approvals recorded.")}</p>
                  ) : (
                    <div style={{ marginBottom: "var(--op-space-4)" }}>
                      {d.approvals.map((a: PayrollApproval) => (
                        <div key={a.id} className="op-section-card" style={{ padding: "var(--op-space-3)", marginBottom: "var(--op-space-2)" }}>
                          <div style={{ display: "flex", justifyContent: "space-between" }}>
                            <span className={`op-badge ${a.decision === "approved" ? "op-badge--success" : "op-badge--danger"}`}>L{a.level} · {a.decision}</span>
                            <span style={{ fontSize: "var(--op-text-xs)", color: "var(--op-muted)" }}>{a.decidedAt ? new Date(a.decidedAt).toLocaleString() : "—"}</span>
                          </div>
                          {a.comment && <p style={{ fontSize: "var(--op-text-xs)", color: "var(--op-muted)", marginTop: "var(--op-space-1)" }}>{a.comment}</p>}
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Versions */}
                  {versionsQuery.data && versionsQuery.data.versions.length > 1 && (
                    <>
                      <h3 className="op-section-card__title" style={{ marginBottom: "var(--op-space-3)" }}>{t("payroll.versions", "Run Versions")}</h3>
                      <div style={{ display: "flex", gap: "var(--op-space-1)", flexWrap: "wrap", marginBottom: "var(--op-space-4)" }}>
                        {versionsQuery.data.versions.map((v) => (
                          <span key={v.id} className="op-badge op-badge--neutral">v{v.version}</span>
                        ))}
                      </div>
                    </>
                  )}

                  {/* Adjustments */}
                  <h3 className="op-section-card__title" style={{ marginBottom: "var(--op-space-3)" }}>{t("payroll.adjustments", "Adjustments")}</h3>
                  {adjustmentsQuery.data && adjustmentsQuery.data.length > 0 && (
                    <div style={{ marginBottom: "var(--op-space-3)" }}>
                      {adjustmentsQuery.data.map((a) => (
                        <div key={a.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "var(--op-space-2) 0", borderBottom: "1px solid var(--op-border)" }}>
                          <div>
                            <span className="op-badge op-badge--neutral" style={{ marginRight: "var(--op-space-2)" }}>{a.adjustmentType ?? "adjustment"}</span>
                            <span style={{ fontSize: "var(--op-text-xs)", color: "var(--op-muted)" }}>{a.employeeId ? employees.find((e) => e.id === a.employeeId)?.firstName ?? a.employeeId.slice(0, 8) : "All employees"}</span>
                          </div>
                          <div style={{ display: "flex", alignItems: "center", gap: "var(--op-space-2)" }}>
                            <span style={{ fontWeight: 600, color: parseFloat(a.amount) < 0 ? "var(--op-danger)" : "var(--op-success)" }}>
                              {parseFloat(a.amount) < 0 ? "−" : "+"}{Math.abs(parseFloat(a.amount)).toFixed(2)}
                            </span>
                            <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => { if (window.confirm("Remove this adjustment?")) deleteAdjustment.mutate(a.id); }} aria-label="Remove adjustment"><X size={14} /></button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="op-section-card" style={{ padding: "var(--op-space-3)" }}>
                    <div className="op-grid--2">
                      <div className="op-form-group" style={{ marginBottom: "var(--op-space-2)" }}>
                        <label className="op-form-label" style={{ fontSize: "var(--op-text-xs)" }}>{t("payroll.adjustmentAmount", "Amount (+/−)")}</label>
                        <input className="op-input" type="number" step="0.01" value={adjForm.amount} onChange={(e) => setAdjForm((f) => ({ ...f, amount: e.target.value }))} placeholder="100.00 / -50.00" />
                      </div>
                      <div className="op-form-group" style={{ marginBottom: "var(--op-space-2)" }}>
                        <label className="op-form-label" style={{ fontSize: "var(--op-text-xs)" }}>{t("payroll.adjustmentEmployee", "Employee (blank = all)")}</label>
                        <select className="op-select" value={adjForm.employeeId} onChange={(e) => setAdjForm((f) => ({ ...f, employeeId: e.target.value }))}>
                          <option value="">All employees</option>
                          {employees.map((emp) => (
                            <option key={emp.id} value={emp.id}>{emp.firstName} {emp.lastName}</option>
                          ))}
                        </select>
                      </div>
                    </div>
                    <div className="op-grid--2">
                      <div className="op-form-group" style={{ marginBottom: "var(--op-space-2)" }}>
                        <label className="op-form-label" style={{ fontSize: "var(--op-text-xs)" }}>{t("payroll.adjustmentType", "Type")}</label>
                        <input className="op-input" value={adjForm.adjustmentType} onChange={(e) => setAdjForm((f) => ({ ...f, adjustmentType: e.target.value }))} placeholder="bonus / penalty" />
                      </div>
                      <div className="op-form-group" style={{ marginBottom: "var(--op-space-2)" }}>
                        <label className="op-form-label" style={{ fontSize: "var(--op-text-xs)" }}>{t("payroll.adjustmentReason", "Reason")}</label>
                        <input className="op-input" value={adjForm.reason} onChange={(e) => setAdjForm((f) => ({ ...f, reason: e.target.value }))} />
                      </div>
                    </div>
                    <button className="op-btn op-btn--primary op-btn--sm" disabled={createAdjustment.isPending || !adjForm.amount} onClick={() => createAdjustment.mutate()}>
                      {t("payroll.addAdjustment", "Add Adjustment")}
                    </button>
                  </div>
                </>
              );
            })()}
          </div>
        </div>
      )}
    </div>
  );
}
