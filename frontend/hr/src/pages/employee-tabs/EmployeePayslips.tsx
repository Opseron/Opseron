import React from "react";
import { useParams } from "react-router-dom";
import { format } from "date-fns";
import api from "@shared/lib/apiClient";

const HR_BASE = "/api/hr";

interface Payslip {
  id: string;
  payrollRunId: string;
  grossPay: string;
  deductions: string;
  netPay: string;
  currency: string;
  createdAt: string;
}

export default function EmployeePayslips() {
  const { id } = useParams<{ id: string }>();
  const [payslips, setPayslips] = React.useState<Payslip[]>([]);
  const [loading, setLoading] = React.useState(true);

  React.useEffect(() => {
    if (!id) return;
    api.get(`${HR_BASE}/payroll/payslips`, { params: { employeeId: id } })
      .then(r => setPayslips(Array.isArray(r.data) ? r.data : Array.isArray(r.data?.items) ? r.data.items : []))
      .catch(() => setPayslips([]))
      .finally(() => setLoading(false));
  }, [id]);

  function downloadPdf(payslipId: string) {
    api.get(`${HR_BASE}/payroll/payslips/${payslipId}/pdf`, { responseType: "blob" })
      .then(res => {
        const blob = new Blob([res.data]);
        const objectUrl = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = objectUrl;
        a.download = `payslip-${payslipId}.pdf`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(objectUrl);
      })
      .catch(() => {
        /* download failed — UI can show empty state on next refresh */
      });
  }

  if (loading) return <div className="op-spinner" style={{ margin: "2rem auto" }} />;

  return (
    <div>
      <h3 style={{ margin: "0 0 var(--op-space-4) 0", fontSize: "var(--op-text-base)", fontWeight: 600 }}>
        Payslip History
      </h3>
      {payslips.length === 0 ? (
        <div style={{ textAlign: "center", padding: "var(--op-space-8)", color: "var(--op-muted)" }}>
          No payslips found.
        </div>
      ) : (
        <div className="op-section-card" style={{ overflow: "auto" }}>
          <table className="op-table" style={{ fontSize: "var(--op-text-sm)" }}>
            <thead>
              <tr style={{ borderBottom: "1px solid var(--op-border)" }}>
                <th style={{ textAlign: "left", padding: "var(--op-space-2) var(--op-space-3)", fontWeight: 600 }}>Date</th>
                <th style={{ textAlign: "right", padding: "var(--op-space-2) var(--op-space-3)", fontWeight: 600 }}>Gross Pay</th>
                <th style={{ textAlign: "right", padding: "var(--op-space-2) var(--op-space-3)", fontWeight: 600 }}>Deductions</th>
                <th style={{ textAlign: "right", padding: "var(--op-space-2) var(--op-space-3)", fontWeight: 600 }}>Net Pay</th>
                <th style={{ textAlign: "center", padding: "var(--op-space-2) var(--op-space-3)", fontWeight: 600 }}>Download</th>
              </tr>
            </thead>
            <tbody>
              {payslips.map(ps => (
                <tr key={ps.id} style={{ borderBottom: "1px solid var(--op-border)" }}>
                  <td style={{ padding: "var(--op-space-2) var(--op-space-3)" }}>
                    {format(new Date(ps.createdAt), "MMM d, yyyy")}
                  </td>
                  <td style={{ textAlign: "right", padding: "var(--op-space-2) var(--op-space-3)" }}>
                    {ps.currency} {parseFloat(ps.grossPay).toLocaleString("en-US", { minimumFractionDigits: 2 })}
                  </td>
                  <td style={{ textAlign: "right", padding: "var(--op-space-2) var(--op-space-3)" }}>
                    {ps.currency} {parseFloat(ps.deductions).toLocaleString("en-US", { minimumFractionDigits: 2 })}
                  </td>
                  <td style={{ textAlign: "right", padding: "var(--op-space-2) var(--op-space-3)", fontWeight: 600 }}>
                    {ps.currency} {parseFloat(ps.netPay).toLocaleString("en-US", { minimumFractionDigits: 2 })}
                  </td>
                  <td style={{ textAlign: "center", padding: "var(--op-space-2) var(--op-space-3)" }}>
                    <button
                      className="op-btn op-btn--ghost op-btn--sm"
                      onClick={() => downloadPdf(ps.id)}
                      title="Download PDF"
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

