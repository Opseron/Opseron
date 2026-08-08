import { useState } from "react";
import { useParams } from "react-router-dom";
import { toast } from "sonner";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useQuotation } from "../hooks";
import api from "@shared/lib/apiClient";

// ── Helpers ───────────────────────────────────────────────────────────────────

function fmt(amount: number, currency = "USD") {
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(amount);
  } catch {
    return `${currency} ${amount.toFixed(2)}`;
  }
}

function fmtDate(d: string | null | undefined) {
  if (!d) return "—";
  try { return new Date(d).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" }); }
  catch { return String(d); }
}

// ── Accept/Reject Modal ───────────────────────────────────────────────────────

function ResponseModal({
  action,
  onConfirm,
  onClose,
  isPending,
}: {
  action: "accept" | "reject";
  onConfirm: (reason?: string) => void;
  onClose: () => void;
  isPending: boolean;
}) {
  const [reason, setReason] = useState("");
  const isReject = action === "reject";

  return (
    <div
      style={{
        position: "fixed", inset: 0, zIndex: 1000,
        background: "rgba(0,0,0,0.5)",
        display: "flex", alignItems: "center", justifyContent: "center",
        padding: "1rem",
      }}
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div
        style={{
          background: "var(--op-surface, #fff)",
          borderRadius: "var(--op-radius-lg, 8px)",
          padding: "1.5rem",
          width: "min(28rem, 95vw)",
          boxShadow: "0 20px 60px rgba(0,0,0,0.2)",
        }}
      >
        <h2 style={{ margin: "0 0 0.75rem", fontSize: "1.125rem", fontWeight: 700 }}>
          {isReject ? "Decline Quote" : "Accept Quote"}
        </h2>
        <p style={{ margin: "0 0 1rem", fontSize: "0.875rem", color: "var(--op-muted)" }}>
          {isReject
            ? "Please let us know why you're declining this quote."
            : "By accepting, you confirm your intent to proceed with this quotation."}
        </p>
        {isReject && (
          <textarea
            className="op-input"
            rows={3}
            placeholder="Reason for declining (optional)"
            value={reason}
            onChange={e => setReason(e.target.value)}
            style={{ marginBottom: "1rem", resize: "vertical", width: "100%" }}
          />
        )}
        <div style={{ display: "flex", gap: "0.75rem", justifyContent: "flex-end" }}>
          <button className="op-btn op-btn--secondary" onClick={onClose} disabled={isPending}>Cancel</button>
          <button
            className={`btn ${isReject ? "op-btn--destructive" : "op-btn--primary"}`}
            onClick={() => onConfirm(isReject ? reason : undefined)}
            disabled={isPending}
          >
            {isPending ? "Processing…" : isReject ? "Decline" : "Accept Quote"}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────────

export default function QuotePreview() {
  const { id } = useParams<{ id: string }>();
  const qc = useQueryClient();
  const { data: quotation, isLoading, isError } = useQuotation(id!);
  const [modal, setModal] = useState<"accept" | "reject" | null>(null);

  const respond = useMutation({
    mutationFn: ({ accepted, reason }: { accepted: boolean; reason?: string }) =>
      api.patch(`/api/quotations/${id}/customer-response`, { accepted, reason }).then(r => r.data),
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: ["quotations", id] });
      toast.success(vars.accepted ? "Quote accepted — we'll be in touch shortly." : "Quote declined.");
      setModal(null);
    },
    onError: () => {
      toast.error("Failed to submit response. Please try again.");
    },
  });

  if (isLoading) {
    return (
      <div style={{ maxWidth: "56rem", margin: "4rem auto", padding: "0 1rem" }}>
        {[1, 2, 3].map(i => (
          <div key={i} className="op-skeleton" style={{ height: "4rem", borderRadius: 8, marginBottom: "1rem" }} />
        ))}
      </div>
    );
  }

  if (isError || !quotation) {
    return (
      <div style={{ maxWidth: "40rem", margin: "4rem auto", padding: "0 1rem", textAlign: "center" }}>
        <h2 style={{ margin: "0 0 0.5rem" }}>Quote Not Found</h2>
        <p style={{ color: "var(--op-muted)" }}>This quote may have expired or the link is invalid.</p>
      </div>
    );
  }

  const lineItems = (quotation.lineItems ?? quotation.items ?? []) as Record<string, unknown>[];
  const currency = String(quotation.currency ?? "USD");
  const subtotal = parseFloat(String(quotation.subtotal ?? "0"));
  const discountAmt = parseFloat(String(quotation.discountAmount ?? "0"));
  const taxAmt = parseFloat(String(quotation.taxAmount ?? "0"));
  const total = parseFloat(String(quotation.total ?? "0")) || (subtotal - discountAmt + taxAmt);
  const status = String(quotation.status ?? "draft");
  const isTerminal = ["accepted", "rejected", "expired"].includes(status);
  const canRespond = ["sent", "approved"].includes(status);

  const statusConfig: Record<string, { label: string; color: string; bg: string }> = {
    accepted: { label: "Accepted", color: "var(--op-success)", bg: "var(--op-accent-lt)" },
    rejected: { label: "Declined", color: "var(--op-danger)", bg: "var(--op-danger-bg)" },
    expired: { label: "Expired", color: "var(--op-muted)", bg: "var(--op-bg)" },
    sent: { label: "Awaiting Response", color: "var(--op-badge-blue)", bg: "var(--op-accent-lt)" },
    approved: { label: "Ready for Review", color: "var(--op-badge-purple)", bg: "var(--op-accent-lt)" },
  };
  const statusInfo = statusConfig[status] ?? { label: status, color: "var(--op-muted)", bg: "var(--op-bg)" };

  const totalRows: Array<{ label: string; value: number }> = [
    { label: "Subtotal", value: subtotal },
    ...(discountAmt > 0 ? [{ label: "Discount", value: -discountAmt }] : []),
    ...(taxAmt > 0 ? [{ label: "Tax", value: taxAmt }] : []),
  ];

  return (
    <div style={{ maxWidth: "56rem", margin: "0 auto", padding: "2rem 1rem", fontFamily: "system-ui, sans-serif" }}>
      {/* Company header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "2rem", flexWrap: "wrap", gap: "1rem" }}>
        <div>
          <div style={{ fontSize: "1.5rem", fontWeight: 800, color: "var(--op-accent, var(--op-chart-1))" }}>Opseron</div>
          <div style={{ fontSize: "0.875rem", color: "var(--op-muted)", marginTop: "0.25rem" }}>Enterprise ERP Platform</div>
        </div>
        <div style={{ textAlign: "right" }}>
          <div style={{ fontSize: "1.25rem", fontWeight: 700 }}>QUOTATION</div>
          <div style={{ fontSize: "0.875rem", color: "var(--op-muted)" }}>#{String(quotation.quoteNumber ?? id)}</div>
        </div>
      </div>

      {/* Status banner */}
      <div style={{ background: statusInfo.bg, border: `1px solid ${statusInfo.color}30`, borderRadius: 8, padding: "0.75rem 1rem", marginBottom: "1.5rem", display: "flex", alignItems: "center", gap: "0.5rem" }}>
        <span style={{ width: 8, height: 8, borderRadius: "50%", background: statusInfo.color, flexShrink: 0 }} />
        <span style={{ fontWeight: 600, color: statusInfo.color }}>{statusInfo.label}</span>
        {status === "accepted" && quotation.acceptedAt != null ? (
          <span style={{ fontSize: "0.8rem", color: "var(--op-muted)", marginLeft: "auto" }}>
            Accepted on {fmtDate(String(quotation.acceptedAt))}
          </span>
        ) : null}
      </div>

      {/* Quote meta */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(10rem, 1fr))", gap: "1rem", marginBottom: "1.5rem" }}>
        {[
          { label: "Quote Date", value: fmtDate(String(quotation.createdAt)) },
          { label: "Valid Until", value: fmtDate(quotation.validUntil ? String(quotation.validUntil) : null) },
          { label: "Currency", value: currency },
          { label: "Payment Terms", value: String(quotation.paymentTerms ?? "Net 30").replace(/_/g, " ") },
        ].map(item => (
          <div key={item.label} style={{ background: "var(--op-bg, var(--op-bg))", borderRadius: 8, padding: "0.75rem 1rem" }}>
            <div style={{ fontSize: "0.7rem", fontWeight: 600, color: "var(--op-muted)", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: "0.25rem" }}>{item.label}</div>
            <div style={{ fontWeight: 600, fontSize: "0.9rem" }}>{item.value}</div>
          </div>
        ))}
      </div>

      {/* Title */}
      <h2 style={{ margin: "0 0 1.5rem", fontSize: "1.25rem", fontWeight: 700 }}>{String(quotation.title ?? "Quotation")}</h2>

      {/* Line items table */}
      <div style={{ border: "1px solid var(--op-border, var(--op-gray-200))", borderRadius: 8, overflow: "hidden", marginBottom: "1.5rem" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.875rem" }}>
          <thead>
            <tr style={{ background: "var(--op-bg, var(--op-bg))" }}>
              {["Description", "Qty", "Unit Price", "Discount", "Total"].map((h, i) => (
                <th key={h} style={{ padding: "0.75rem 1rem", textAlign: i === 0 ? "left" : "right", fontWeight: 600, fontSize: "0.75rem", color: "var(--op-muted)", textTransform: "uppercase", letterSpacing: "0.04em", borderBottom: "1px solid var(--op-border, var(--op-gray-200))" }}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {lineItems.length === 0 ? (
              <tr>
                <td colSpan={5} style={{ padding: "2rem", textAlign: "center", color: "var(--op-muted)" }}>No items</td>
              </tr>
            ) : lineItems.map((item, idx) => (
              <tr key={String(item.id ?? idx)} style={{ borderBottom: idx < lineItems.length - 1 ? "1px solid var(--op-border, var(--op-gray-200))" : "none", background: idx % 2 === 1 ? "var(--op-bg, var(--op-bg))" : undefined }}>
                <td style={{ padding: "0.75rem 1rem" }}>
                  <div style={{ fontWeight: 500 }}>{String(item.description ?? "—")}</div>
                  {item.sku != null && <div style={{ fontSize: "0.75rem", color: "var(--op-muted)" }}>SKU: {String(item.sku)}</div>}
                </td>
                <td style={{ padding: "0.75rem 1rem", textAlign: "right" }}>{String(item.quantity ?? 1)}</td>
                <td style={{ padding: "0.75rem 1rem", textAlign: "right" }}>{fmt(parseFloat(String(item.unitPrice ?? "0")), currency)}</td>
                <td style={{ padding: "0.75rem 1rem", textAlign: "right" }}>{parseFloat(String(item.discountPercent ?? "0")).toFixed(1)}%</td>
                <td style={{ padding: "0.75rem 1rem", textAlign: "right", fontWeight: 600 }}>{fmt(parseFloat(String(item.lineTotal ?? "0")), currency)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Totals */}
      <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: "2rem" }}>
        <div style={{ minWidth: "18rem", display: "flex", flexDirection: "column", gap: "0.5rem" }}>
          {totalRows.map(row => (
            <div key={row.label} style={{ display: "flex", justifyContent: "space-between", fontSize: "0.875rem" }}>
              <span style={{ color: "var(--op-muted)" }}>{row.label}</span>
              <span>{fmt(row.value, currency)}</span>
            </div>
          ))}          <div style={{ display: "flex", justifyContent: "space-between", fontSize: "1.125rem", fontWeight: 700, borderTop: "2px solid var(--op-border, var(--op-gray-200))", paddingTop: "0.5rem", marginTop: "0.25rem" }}>
            <span>Total</span>
            <span>{fmt(total, currency)}</span>
          </div>
        </div>
      </div>

      {/* Notes */}
      {quotation.notes && (
        <div style={{ background: "var(--op-bg, var(--op-bg))", borderRadius: 8, padding: "1rem", marginBottom: "2rem", fontSize: "0.875rem" }}>
          <div style={{ fontWeight: 600, marginBottom: "0.375rem" }}>Notes</div>
          <div style={{ color: "var(--op-muted)", whiteSpace: "pre-wrap" }}>{String(quotation.notes)}</div>
        </div>
      )}

      {/* Accept / Reject actions */}
      {canRespond && (
        <div style={{ display: "flex", gap: "1rem", justifyContent: "center", padding: "1.5rem", background: "var(--op-bg, var(--op-bg))", borderRadius: 12, border: "1px solid var(--op-border, var(--op-gray-200))" }}>
          <div style={{ textAlign: "center", marginBottom: "1rem", width: "100%" }}>
            <p style={{ margin: "0 0 1rem", fontWeight: 600 }}>Ready to proceed?</p>
            <div style={{ display: "flex", gap: "1rem", justifyContent: "center" }}>
              <button
                className="op-btn op-btn--secondary"
                style={{ minWidth: "8rem" }}
                onClick={() => setModal("reject")}
              >
                Decline
              </button>
              <button
                className="op-btn op-btn--primary"
                style={{ minWidth: "8rem" }}
                onClick={() => setModal("accept")}
              >
                Accept Quote
              </button>
            </div>
          </div>
        </div>
      )}

      {isTerminal && (
        <div style={{ textAlign: "center", padding: "1.5rem", color: "var(--op-muted)", fontSize: "0.875rem" }}>
          {status === "accepted" ? "You have accepted this quote." : status === "rejected" ? "This quote has been declined." : "This quote has expired."}
        </div>
      )}

      {/* Footer */}
      <div style={{ marginTop: "3rem", paddingTop: "1.5rem", borderTop: "1px solid var(--op-border, var(--op-gray-200))", fontSize: "0.75rem", color: "var(--op-muted)", textAlign: "center" }}>
        This quotation is valid until {fmtDate(quotation.validUntil ? String(quotation.validUntil) : null)}.
        Prices are subject to change after the validity date. All amounts are in {currency}.
      </div>

      {/* Modal */}
      {modal && (
        <ResponseModal
          action={modal}
          isPending={respond.isPending}
          onClose={() => setModal(null)}
          onConfirm={reason => respond.mutate({ accepted: modal === "accept", reason })}
        />
      )}
    </div>
  );
}
