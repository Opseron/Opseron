import React, { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { customFetch } from "@workspace/api-client-react";

interface ExpenseReport {
  id: string;
  title: string;
  description?: string;
  totalAmount: string;
  currency: string;
  status: "draft" | "pending_approval" | "submitted" | "approved" | "rejected";
  submittedById: string;
  approvedById?: string;
  approvedAt?: string;
  rejectedById?: string;
  rejectedAt?: string;
  rejectionReason?: string;
  workflowRunId?: string;
  createdAt: string;
  updatedAt: string;
}

const STATUS_BADGE: Record<string, string> = {
  draft: "op-badge--neutral",
  pending_approval: "op-badge--warning",
  submitted: "op-badge--warning",
  approved: "op-badge--success",
  rejected: "op-badge--danger",
};

const STATUS_LABEL: Record<string, string> = {
  draft: "Draft",
  pending_approval: "Pending Approval",
  submitted: "Submitted",
  approved: "Approved",
  rejected: "Rejected",
};

function fmt(v: string | number) {
  const n = typeof v === "string" ? parseFloat(v) : v;
  return n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function RejectModal({
  reportId,
  onClose,
  onSuccess,
}: {
  reportId: string;
  onClose: () => void;
  onSuccess: () => void;
}) {
  const { t } = useTranslation();
  const [reason, setReason] = useState("");

  const rejectMutation = useMutation({
    mutationFn: () =>
      customFetch(`/api/finance/expense-reports/${reportId}/reject`, {
        method: "POST",
        body: JSON.stringify({ reason }),
        headers: { "Content-Type": "application/json" },
      }),
    onSuccess: () => {
      onSuccess();
      onClose();
    },
  });

  return (
    <div className="op-overlay">
      <div className="op-section-card" style={{ maxWidth: 440 }}>
        <div className="op-section-card__header">
          <h3>{t("expenses.rejectTitle", "Reject Expense Report")}</h3>
        </div>
        <div className="op-section-card__body">
          <div className="op-form-field">
            <label className="op-form-field__label">{t("expenses.rejectionReason", "Rejection Reason")}</label>
            <textarea
              className="op-input"
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={t("expenses.rejectionPlaceholder", "Explain why this report is being rejected…")}
              required
            />
          </div>
          {rejectMutation.isError && (
            <p className="op-form-error">{t("expenses.rejectFailed", "Failed to reject. Please try again.")}</p>
          )}
        </div>
        <div className="op-section-card__footer">
          <button className="op-btn op-btn--ghost op-btn--sm" onClick={onClose}>{t("actions.cancel", "Cancel")}</button>
          <button
            className="op-btn op-btn--destructive op-btn--sm"
            onClick={() => rejectMutation.mutate()}
            disabled={!reason.trim() || rejectMutation.isPending}
          >
            {rejectMutation.isPending ? t("actions.rejecting", "Rejecting…") : t("actions.reject", "Reject")}
          </button>
        </div>
      </div>
    </div>
  );
}

function CreateReportForm({
  onSuccess,
  onCancel,
}: {
  onSuccess: () => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [currency, setCurrency] = useState("USD");
  const [lines, setLines] = useState<{ description: string; amount: string; category: string }[]>([
    { description: "", amount: "", category: "" },
  ]);

  const createMutation = useMutation({
    mutationFn: () =>
      customFetch("/api/finance/expense-reports", {
        method: "POST",
        body: JSON.stringify({
          title,
          description: description || undefined,
          currency,
          lineItems: lines.map((l) => ({
            description: l.description,
            amount: l.amount,
            category: l.category || undefined,
          })),
        }),
        headers: { "Content-Type": "application/json" },
      }),
    onSuccess,
  });

  function addLine() {
    setLines((l) => [...l, { description: "", amount: "", category: "" }]);
  }

  function updateLine(i: number, field: string, value: string) {
    setLines((l) => l.map((line, idx) => (idx === i ? { ...line, [field]: value } : line)));
  }

  function removeLine(i: number) {
    setLines((l) => l.filter((_, idx) => idx !== i));
  }

  const total = lines.reduce((s, l) => s + (parseFloat(l.amount) || 0), 0);

  return (
    <form
      className="op-section-card"
      onSubmit={(e) => { e.preventDefault(); createMutation.mutate(); }}
    >
      <div className="op-form-grid op-grid--2">
        <div className="op-form-field" style={{ flex: 3 }}>
          <label className="op-form-field__label">{t("expenses.title", "Title")}</label>
          <input
            className="op-input"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={t("expenses.titlePlaceholder", "e.g. Q1 Travel Expenses")}
            required
          />
        </div>
        <div className="op-form-field">
          <label className="op-form-field__label">{t("common.currency", "Currency")}</label>
          <input
            className="op-input"
            value={currency}
            maxLength={3}
            onChange={(e) => setCurrency(e.target.value.toUpperCase())}
          />
        </div>
      </div>
      <div className="op-form-field">
        <label className="op-form-field__label">{t("expenses.description", "Description (optional)")}</label>
        <input
          className="op-input"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder={t("expenses.descriptionPlaceholder", "Brief description of expenses")}
        />
      </div>

      <div style={{ marginTop: 12 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
          <label className="op-form-field__label" style={{ margin: 0 }}>{t("expenses.lineItems", "Line Items")}</label>
          <button type="button" className="op-btn op-btn--ghost op-btn--xs" onClick={addLine}>{t("expenses.addLine", "+ Add Line")}</button>
        </div>
        {lines.map((line, i) => (
          <div key={i} className="op-form-grid op-grid--2" style={{ alignItems: "flex-end", marginBottom: 6 }}>
            <div className="op-form-field" style={{ flex: 3 }}>
              {i === 0 && <label className="op-form-field__label" style={{ fontSize: 11 }}>{t("expenses.descriptionCol", "Description")}</label>}
              <input
                className="op-input"
                value={line.description}
                onChange={(e) => updateLine(i, "description", e.target.value)}
                placeholder={t("expenses.expensePlaceholder", "Expense description")}
                required
              />
            </div>
            <div className="op-form-field" style={{ flex: 1 }}>
              {i === 0 && <label className="op-form-field__label" style={{ fontSize: 11 }}>{t("expenses.categoryCol", "Category")}</label>}
              <input
                className="op-input"
                value={line.category}
                onChange={(e) => updateLine(i, "category", e.target.value)}
                placeholder={t("expenses.categoryPlaceholder", "e.g. Travel")}
              />
            </div>
            <div className="op-form-field" style={{ flex: 1 }}>
              {i === 0 && <label className="op-form-field__label" style={{ fontSize: 11 }}>{t("expenses.amountCol", "Amount")}</label>}
              <input
                className="op-input"
                type="number"
                step="0.01"
                min="0.01"
                value={line.amount}
                onChange={(e) => updateLine(i, "amount", e.target.value)}
                placeholder={t("budgets.amountPlaceholder", "0.00")}
                required
              />
            </div>
            <div style={{ paddingBottom: 4 }}>
              <button
                type="button"
                className="op-btn op-btn--ghost op-btn--xs"
                style={{ color: "var(--op-danger)" }}
                onClick={() => removeLine(i)}
                disabled={lines.length === 1}
              >
                {t("actions.remove", "Remove")}
              </button>
            </div>
          </div>
        ))}
        <div style={{ textAlign: "right", fontWeight: 600, fontSize: 14, marginTop: 8 }}>
          {t("expenses.total", "Total")}: {currency} {fmt(total)}
        </div>
      </div>

      <div className="op-form-actions" style={{ marginTop: 12 }}>
        <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={createMutation.isPending}>
          {createMutation.isPending ? t("expenses.creating", "Creating…") : t("expenses.createReport", "Create Report")}
        </button>
        <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={onCancel}>{t("actions.cancel", "Cancel")}</button>
      </div>
      {createMutation.isError && (
        <p className="op-form-error" style={{ marginTop: 8 }}>{t("expenses.createFailed", "Failed to create report. Please check your inputs.")}</p>
      )}
    </form>
  );
}

export default function ExpenseReports() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const [showForm, setShowForm] = useState(() => searchParams.get("new") === "1");
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState("");

  useEffect(() => {
    if (searchParams.get("new") !== "1") return;
    const next = new URLSearchParams(searchParams);
    next.delete("new");
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams]);

  const { data: reportsData, isLoading } = useQuery({
    queryKey: ["expense-reports"],
    queryFn: () => customFetch<ExpenseReport[]>("/api/finance/expense-reports"),
  });

  const reports = Array.isArray(reportsData) ? reportsData as ExpenseReport[] : [];

  const submitMutation = useMutation({
    mutationFn: (id: string) =>
      customFetch(`/api/finance/expense-reports/${id}/submit`, { method: "POST" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["expense-reports"] }),
  });

  const approveMutation = useMutation({
    mutationFn: (id: string) =>
      customFetch(`/api/finance/expense-reports/${id}/approve`, { method: "POST" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["expense-reports"] }),
  });

  const filtered = reports.filter((r) => !statusFilter || r.status === statusFilter);

  const draftCount = reports.filter((r) => r.status === "draft").length;
  const pendingCount = reports.filter((r) => r.status === "pending_approval" || r.status === "submitted").length;
  const approvedCount = reports.filter((r) => r.status === "approved").length;
  const totalApproved = reports
    .filter((r) => r.status === "approved")
    .reduce((s, r) => s + parseFloat(r.totalAmount), 0);

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">{t("finance.expenseReports", "Expense Reports")}</h1>
          <p className="op-page-subtitle">{t("expenses.subtitle", "Submit, review, and approve employee expense reports")}</p>
        </div>
        <button className="op-btn op-btn--primary op-btn--sm" onClick={() => setShowForm(!showForm)}>
          {t("expenses.newReport", "+ New Report")}
        </button>
      </div>

      {/* Stats */}
      <div className="op-stats-grid op-grid op-grid--4" style={{ marginBottom: 20 }}>
        <div className="op-stat-card op-card op-card--pad-md">
          <div style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", width: 36, height: 36, borderRadius: "var(--op-radius-md)", background: "var(--op-bg)" }}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--op-muted)" strokeWidth="2">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><polyline points="14 2 14 8 20 8" />
            </svg>
          </div>
          <div>
            <div className="op-stat-card__label">{t("common.draft", "Draft")}</div>
            <div className="op-stat-card__value">{draftCount}</div>
          </div>
        </div>
        <div className="op-stat-card op-card op-card--pad-md">
          <div style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", width: 36, height: 36, borderRadius: "var(--op-radius-md)", background: "var(--op-warning-bg)" }}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--op-warning)" strokeWidth="2">
              <circle cx="12" cy="12" r="10" /><line x1="12" y1="8" x2="12" y2="12" /><line x1="12" y1="16" x2="12.01" y2="16" />
            </svg>
          </div>
          <div>
            <div className="op-stat-card__label">{t("expenses.pendingApproval", "Pending Approval")}</div>
            <div className="op-stat-card__value">{pendingCount}</div>
          </div>
        </div>
        <div className="op-stat-card op-card op-card--pad-md">
          <div style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", width: 36, height: 36, borderRadius: "var(--op-radius-md)", background: "var(--op-success-bg)" }}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--op-success)" strokeWidth="2">
              <polyline points="20 6 9 17 4 12" />
            </svg>
          </div>
          <div>
            <div className="op-stat-card__label">{t("expenses.approved", "Approved")}</div>
            <div className="op-stat-card__value">{approvedCount}</div>
            <div style={{ fontSize: "0.75rem", color: "var(--op-muted)", marginTop: 2 }}>${fmt(totalApproved)} total</div>
          </div>
        </div>
        <div className="op-stat-card op-card op-card--pad-md">
          <div>
            <div className="op-stat-card__label">{t("expenses.totalReports", "Total Reports")}</div>
            <div className="op-stat-card__value">{reports.length}</div>
          </div>
        </div>
      </div>

      {showForm && (
        <CreateReportForm
          onSuccess={() => {
            setShowForm(false);
            qc.invalidateQueries({ queryKey: ["expense-reports"] });
          }}
          onCancel={() => setShowForm(false)}
        />
      )}

      {/* Filter */}
      <div style={{ display: "flex", gap: 8, marginBottom: 16 }}>
        {["", "draft", "pending_approval", "approved", "rejected"].map((s) => (
          <button
            key={s}
            className={`op-btn op-btn--sm ${statusFilter === s ? "op-btn--primary" : "op-btn--ghost"}`}
            onClick={() => setStatusFilter(s)}
          >
            {s === "" ? t("common.all", "All") : t(`expenses.status.${s}`, STATUS_LABEL[s] ?? s)}
          </button>
        ))}
      </div>

      {isLoading ? (
        <div className="op-spinner" style={{ margin: "4rem auto" }} />
      ) : filtered.length === 0 ? (
        <div className="op-empty-state">
          <div className="op-empty-state__icon">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="var(--op-accent)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
              <polyline points="14 2 14 8 20 8"/>
              <line x1="9" y1="13" x2="15" y2="13"/>
              <line x1="9" y1="17" x2="12" y2="17"/>
            </svg>
          </div>
          <div className="op-empty-state__title">{t("expenses.emptyTitle", "No expense reports")}</div>
          <div className="op-empty-state__description">{t("expenses.emptyDescription", "Create a new report to get started")}</div>
        </div>
      ) : (
        <table className="op-data-table" style={{ width: "100%" }}>
          <thead>
            <tr>
              <th>{t("expenses.title", "Title")}</th>
              <th>{t("expenses.submittedBy", "Submitted By")}</th>
              <th style={{ textAlign: "right" }}>{t("common.amount", "Amount")}</th>
              <th>{t("common.status", "Status")}</th>
              <th>{t("common.created", "Created")}</th>
              <th>{t("table.actions", "Actions")}</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((report) => (
              <tr key={report.id}>
                <td>
                  <div style={{ fontWeight: 500 }}>{report.title}</div>
                  {report.description && (
                    <div style={{ fontSize: 12, color: "var(--op-muted)" }}>
                      {report.description}
                    </div>
                  )}
                  {report.rejectionReason && (
                    <div style={{ fontSize: 12, color: "var(--op-danger)", marginTop: 2 }}>
                      {t("expenses.rejectedPrefix", "Rejected")}: {report.rejectionReason}
                    </div>
                  )}
                </td>
                <td style={{ fontSize: 13, color: "var(--op-muted)" }}>
                  <code style={{ fontSize: 11 }}>{report.submittedById.slice(0, 8)}…</code>
                </td>
                <td style={{ textAlign: "right", fontWeight: 600 }}>
                  {report.currency} {fmt(report.totalAmount)}
                </td>
                <td>
                  <span className={`op-badge ${STATUS_BADGE[report.status] ?? "op-badge--neutral"}`}>
                    {t(`expenses.status.${report.status}`, STATUS_LABEL[report.status] ?? report.status)}
                  </span>
                </td>
                <td style={{ fontSize: 12, color: "var(--op-muted)" }}>
                  {new Date(report.createdAt).toLocaleDateString()}
                </td>
                <td>
                  <div style={{ display: "flex", gap: 4 }}>
                    {report.status === "draft" && (
                      <button
                        className="op-btn op-btn--ghost op-btn--xs"
                        onClick={() => submitMutation.mutate(report.id)}
                        disabled={submitMutation.isPending}
                      >
                        {t("expenses.submit", "Submit")}
                      </button>
                    )}
                    {(report.status === "pending_approval" || report.status === "submitted") && (
                      <>
                        <button
                          className="op-btn op-btn--ghost op-btn--xs"
                          style={{ color: "var(--op-success)" }}
                          onClick={() => approveMutation.mutate(report.id)}
                          disabled={approveMutation.isPending}
                        >
                          {t("expenses.approve", "Approve")}
                        </button>
                        <button
                          className="op-btn op-btn--ghost op-btn--xs"
                          style={{ color: "var(--op-danger)" }}
                          onClick={() => setRejectingId(report.id)}
                        >
                          {t("expenses.reject", "Reject")}
                        </button>
                      </>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {rejectingId && (
        <RejectModal
          reportId={rejectingId}
          onClose={() => setRejectingId(null)}
          onSuccess={() => qc.invalidateQueries({ queryKey: ["expense-reports"] })}
        />
      )}
    </div>
  );
}

