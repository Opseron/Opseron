import React from "react";

interface TaxShippingRowsProps {
  currency?: string;
  taxAmount: number;
  shippingAmount: number;
  /** Optional: show tax rate label, e.g. "VAT 20%" */
  taxLabel?: string;
}

function formatAmount(amount: number, currency = "USD"): string {
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(amount);
  } catch {
    return `${currency} ${amount.toFixed(2)}`;
  }
}

export default function TaxShippingRows({
  currency = "USD",
  taxAmount,
  shippingAmount,
  taxLabel,
}: TaxShippingRowsProps) {
  const rowStyle: React.CSSProperties = {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: "var(--space-6)",
    padding: "0.25rem 0",
    fontSize: "var(--text-sm)",
  };

  const labelStyle: React.CSSProperties = {
    color: "var(--op-muted)",
  };

  const valueStyle: React.CSSProperties = {
    fontWeight: 500,
    minWidth: "6rem",
    textAlign: "right",
  };

  return (
    <>
      {shippingAmount > 0 && (
        <div style={rowStyle}>
          <span style={labelStyle}>Shipping</span>
          <span style={valueStyle}>{formatAmount(shippingAmount, currency)}</span>
        </div>
      )}
      {taxAmount > 0 && (
        <div style={rowStyle}>
          <span style={labelStyle}>{taxLabel ?? "Tax"}</span>
          <span style={valueStyle}>{formatAmount(taxAmount, currency)}</span>
        </div>
      )}
    </>
  );
}
