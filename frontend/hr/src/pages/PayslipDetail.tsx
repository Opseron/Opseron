import React from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { customFetch } from "@workspace/api-client-react";

const HR_URL = "/api/hr";

interface Payslip {
  id: string;
  employeeId: string;
  grossPay: string;
  deductions: string;
  netPay: string;
  currency: string;
}

function downloadPayslipPdf(payslipId: string) {
  customFetch<Blob>(`${HR_URL}/payslips/${payslipId}/pdf`)
    .then(blob => {
      const url = URL.createObjectURL(blob as unknown as Blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `payslip-${payslipId}.pdf`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    })
    // eslint-disable-next-line no-console
    .catch(err => console.error("PDF download error:", err));
}

export default function PayslipDetail() {
  const { t } = useTranslation();
  const { runId } = useParams<{ runId: string }>();
  const navigate = useNavigate();

  const { data: payslips, isLoading, isError } = useQuery<Payslip[]>({
    queryKey: ["payslips", runId],
    queryFn: () => customFetch<Payslip[]>(`${HR_URL}/payslips?payrollRunId=${runId}`),
    enabled: !!runId,
  });

  const list = payslips ?? [];
  const totalGross = list.reduce((sum, p) => sum + parseFloat(p.grossPay || "0"), 0);
  const totalNet = list.reduce((sum, p) => sum + parseFloat(p.netPay || "0"), 0);
  const currency = list[0]?.currency ?? "USD";

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">{t("payroll.payslipsForRun", "Payslips for Run")}</h1>
          <p className="op-page-subtitle" style={{ fontFamily: "monospace", fontSize: "var(--op-text-sm)" }}>
            {runId}
          </p>
        </div>
        <div className="op-header-actions">
          <button className="op-btn op-btn--ghost" onClick={() => navigate(-1)}>
            ← {t("common.back", "Back")}
          </button>
        </div>
      </div>

      {/* Summary card */}
      <div className="op-stats-grid">
        <div className="op-stat-card">
          <div className="op-stat-card__icon" style={{ background: "var(--op-accent-lt)" }}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--op-accent)" strokeWidth="2">
              <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/>
              <circle cx="9" cy="7" r="4"/>
              <path d="M23 21v-2a4 4 0 0 0-3-3.87"/>
              <path d="M16 3.13a4 4 0 0 1 0 7.75"/>
            </svg>
          </div>
          <div>
            <div className="op-stat-card__label">{t("payroll.totalEmployees", "Total Employees")}</div>
            <div className="op-stat-card__value">{list.length}</div>
          </div>
        </div>
        <div className="op-stat-card">
          <div className="op-stat-card__icon" style={{ background: "var(--op-warning-bg)" }}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--op-warning)" strokeWidth="2">
              <line x1="12" y1="1" x2="12" y2="23"/>
              <path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>
            </svg>
          </div>
          <div>
            <div className="op-stat-card__label">{t("payroll.totalGross", "Total Gross")}</div>
            <div className="op-stat-card__value">
              {currency} {totalGross.toLocaleString("en-US", { minimumFractionDigits: 2 })}
            </div>
          </div>
        </div>
        <div className="op-stat-card">
          <div className="op-stat-card__icon" style={{ background: "var(--op-success-bg)" }}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--op-success)" strokeWidth="2">
              <polyline points="20 6 9 17 4 12"/>
            </svg>
          </div>
          <div>
            <div className="op-stat-card__label">{t("payroll.totalNet", "Total Net")}</div>
            <div className="op-stat-card__value">
              {currency} {totalNet.toLocaleString("en-US", { minimumFractionDigits: 2 })}
            </div>
          </div>
        </div>
      </div>

      <div className="op-section-card__header">
        <h2 className="op-section-card__title">{t("payroll.payslips", "Payslips")}</h2>
      </div>

      {isLoading && <div className="op-spinner" style={{ margin: "2rem auto" }} />}

      {isError && (
        <div className="op-section-card" style={{ padding: "var(--op-space-4)", textAlign: "center", color: "var(--op-danger)" }}>
          {t("payroll.failedToLoad", "Failed to load payslips.")}
        </div>
      )}

      {!isLoading && !isError && list.length === 0 && (
        <div className="op-section-card" style={{ padding: "var(--op-space-8)", textAlign: "center", color: "var(--op-muted)" }}>
          {t("payroll.noPayslips", "No payslips found for this run.")}
        </div>
      )}

      {!isLoading && list.length > 0 && (
        <div className="op-section-card" style={{ overflow: "auto" }}>
          <table className="op-table" style={{ fontSize: "var(--op-text-sm)" }}>
            <thead>
              <tr style={{ borderBottom: "1px solid var(--op-border)" }}>
                <th style={{ textAlign: "left", padding: "var(--op-space-3)", fontWeight: 600 }}>
                  {t("payroll.employeeId", "Employee ID")}
                </th>
                <th style={{ textAlign: "right", padding: "var(--op-space-3)", fontWeight: 600 }}>
                  {t("payroll.grossPay", "Gross Pay")}
                </th>
                <th style={{ textAlign: "right", padding: "var(--op-space-3)", fontWeight: 600 }}>
                  {t("payroll.deductions", "Deductions")}
                </th>
                <th style={{ textAlign: "right", padding: "var(--op-space-3)", fontWeight: 600 }}>
                  {t("payroll.netPay", "Net Pay")}
                </th>
                <th style={{ textAlign: "center", padding: "var(--op-space-3)", fontWeight: 600 }}>
                  {t("payroll.currency", "Currency")}
                </th>
                <th style={{ textAlign: "center", padding: "var(--op-space-3)", fontWeight: 600 }}>
                  {t("payroll.pdf", "PDF")}
                </th>
              </tr>
            </thead>
            <tbody>
              {list.map(ps => (
                <tr key={ps.id} style={{ borderBottom: "1px solid var(--op-border)" }}>
                  <td style={{ padding: "var(--op-space-3)", fontFamily: "monospace", fontSize: "var(--op-text-xs)" }}>
                    {ps.employeeId ? ps.employeeId.slice(0, 8) + "…" : "—"}
                  </td>
                  <td style={{ textAlign: "right", padding: "var(--op-space-3)" }}>
                    {parseFloat(ps.grossPay).toLocaleString("en-US", { minimumFractionDigits: 2 })}
                  </td>
                  <td style={{ textAlign: "right", padding: "var(--op-space-3)", color: "var(--op-danger)" }}>
                    {parseFloat(ps.deductions).toLocaleString("en-US", { minimumFractionDigits: 2 })}
                  </td>
                  <td style={{ textAlign: "right", padding: "var(--op-space-3)", fontWeight: 600 }}>
                    {parseFloat(ps.netPay).toLocaleString("en-US", { minimumFractionDigits: 2 })}
                  </td>
                  <td style={{ textAlign: "center", padding: "var(--op-space-3)" }}>
                    <span className="op-badge op-badge--neutral">{ps.currency}</span>
                  </td>
                  <td style={{ textAlign: "center", padding: "var(--op-space-3)" }}>
                    <button
                      className="op-btn op-btn--ghost op-btn--sm"
                      onClick={() => downloadPayslipPdf(ps.id)}
                      title="Download PDF"
                      style={{ fontSize: "var(--op-text-xs)" }}
                    >
                      Download PDF
                    </button>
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



