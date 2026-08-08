import React from "react";

export interface QuoteSnapshot {
  quote: {
    id: string;
    quoteNumber?: string;
    title: string;
    status: string;
    total: string;
    subtotal: string;
    taxAmount: string;
    discountAmount: string;
    currency: string;
    notes?: string;
    validUntil?: string;
    paymentTerms?: string;
  };
  lineItems: Array<{
    id: string;
    description: string;
    quantity: number;
    unitPrice: string;
    lineTotal: string;
    discountPercent?: string;
    sku?: string;
  }>;
}

export interface QuoteVersionDiffProps {
  versionA: { versionNumber: number; createdAt: string; snapshot: QuoteSnapshot };
  versionB: { versionNumber: number; createdAt: string; snapshot: QuoteSnapshot };
}

function fmtMoney(v: string, currency: string) {
  const n = parseFloat(v ?? "0");
  return `${currency} ${n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function fmtDate(v?: string) {
  if (!v) return "—";
  return new Date(v).toLocaleDateString();
}

interface FieldRow {
  label: string;
  aVal: string;
  bVal: string;
}

export default function QuoteVersionDiff({ versionA, versionB }: QuoteVersionDiffProps) {
  const aq = versionA.snapshot.quote;
  const bq = versionB.snapshot.quote;

  const fields: FieldRow[] = [
    { label: "Title", aVal: aq.title ?? "—", bVal: bq.title ?? "—" },
    { label: "Status", aVal: aq.status ?? "—", bVal: bq.status ?? "—" },
    { label: "Currency", aVal: aq.currency ?? "—", bVal: bq.currency ?? "—" },
    { label: "Subtotal", aVal: fmtMoney(aq.subtotal, aq.currency), bVal: fmtMoney(bq.subtotal, bq.currency) },
    { label: "Discount", aVal: fmtMoney(aq.discountAmount, aq.currency), bVal: fmtMoney(bq.discountAmount, bq.currency) },
    { label: "Tax", aVal: fmtMoney(aq.taxAmount, aq.currency), bVal: fmtMoney(bq.taxAmount, bq.currency) },
    { label: "Total", aVal: fmtMoney(aq.total, aq.currency), bVal: fmtMoney(bq.total, bq.currency) },
    { label: "Valid Until", aVal: fmtDate(aq.validUntil), bVal: fmtDate(bq.validUntil) },
    { label: "Payment Terms", aVal: aq.paymentTerms ?? "—", bVal: bq.paymentTerms ?? "—" },
    { label: "Notes", aVal: aq.notes ?? "—", bVal: bq.notes ?? "—" },
  ];

  const aItems = versionA.snapshot.lineItems;
  const bItems = versionB.snapshot.lineItems;
  const maxItems = Math.max(aItems.length, bItems.length);

  return (
    <div>
      {/* Column headers */}
      <div className="grid-2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "var(--space-3)", marginBottom: "var(--space-3)" }}>
        <div style={{
          padding: "var(--space-2) var(--space-3)",
          background: "rgba(220,38,38,0.08)",
          border: "1px solid rgba(220,38,38,0.2)",
          borderRadius: "var(--radius-md)",
          fontWeight: 700,
          fontSize: "0.875rem",
          color: "var(--op-danger, var(--op-badge-red))",
        }}>
          v{versionA.versionNumber} — {new Date(versionA.createdAt).toLocaleString()}
        </div>
        <div style={{
          padding: "var(--space-2) var(--space-3)",
          background: "rgba(22,163,74,0.08)",
          border: "1px solid rgba(22,163,74,0.2)",
          borderRadius: "var(--radius-md)",
          fontWeight: 700,
          fontSize: "0.875rem",
          color: "var(--op-success, var(--op-badge-green))",
        }}>
          v{versionB.versionNumber} — {new Date(versionB.createdAt).toLocaleString()}
        </div>
      </div>

      {/* Quote fields diff */}
      <div style={{ border: "1px solid var(--op-border)", borderRadius: "var(--radius-md)", overflow: "hidden", marginBottom: "var(--space-4)" }}>
        <div style={{ padding: "var(--space-2) var(--space-3)", background: "var(--op-bg-subtle)", fontWeight: 600, fontSize: "0.8rem", borderBottom: "1px solid var(--op-border)" }}>
          Quote Fields
        </div>
        {fields.map(f => {
          const changed = f.aVal !== f.bVal;
          return (
            <div key={f.label} className="grid-2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", borderBottom: "1px solid var(--op-border)" }}>
              <div style={{
                padding: "var(--space-2) var(--space-3)",
                background: changed ? "rgba(220,38,38,0.06)" : undefined,
                borderRight: "1px solid var(--op-border)",
              }}>
                <div style={{ fontSize: "0.7rem", color: "var(--op-text-muted)", marginBottom: "2px" }}>{f.label}</div>
                <div style={{
                  fontWeight: changed ? 600 : 400,
                  color: changed ? "var(--op-danger, var(--op-badge-red))" : "inherit",
                  fontSize: "0.875rem",
                }}>
                  {changed && <span style={{ marginRight: "4px", opacity: 0.7 }}>−</span>}
                  {f.aVal}
                </div>
              </div>
              <div style={{
                padding: "var(--space-2) var(--space-3)",
                background: changed ? "rgba(22,163,74,0.06)" : undefined,
              }}>
                <div style={{ fontSize: "0.7rem", color: "var(--op-text-muted)", marginBottom: "2px" }}>{f.label}</div>
                <div style={{
                  fontWeight: changed ? 600 : 400,
                  color: changed ? "var(--op-success, var(--op-badge-green))" : "inherit",
                  fontSize: "0.875rem",
                }}>
                  {changed && <span style={{ marginRight: "4px", opacity: 0.7 }}>+</span>}
                  {f.bVal}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Line items diff */}
      <div style={{ border: "1px solid var(--op-border)", borderRadius: "var(--radius-md)", overflow: "hidden" }}>
        <div style={{ padding: "var(--space-2) var(--space-3)", background: "var(--op-bg-subtle)", fontWeight: 600, fontSize: "0.8rem", borderBottom: "1px solid var(--op-border)" }}>
          Line Items ({aItems.length} → {bItems.length})
        </div>
        {maxItems === 0 ? (
          <div style={{ padding: "var(--space-4)", textAlign: "center", color: "var(--op-text-muted)", fontSize: "0.875rem" }}>No line items</div>
        ) : (
          Array.from({ length: maxItems }).map((_, i) => {
            const aItem = aItems[i];
            const bItem = bItems[i];
            const onlyInA = !!aItem && !bItem;
            const onlyInB = !aItem && !!bItem;
            const descChanged = aItem && bItem && aItem.description !== bItem.description;
            const qtyChanged = aItem && bItem && aItem.quantity !== bItem.quantity;
            const priceChanged = aItem && bItem && aItem.unitPrice !== bItem.unitPrice;
            const anyChanged = descChanged || qtyChanged || priceChanged;

            return (
              <div key={i} className="grid-2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", borderBottom: i < maxItems - 1 ? "1px solid var(--op-border)" : undefined }}>
                {/* Left (A) */}
                <div style={{
                  padding: "var(--space-2) var(--space-3)",
                  background: onlyInA ? "rgba(220,38,38,0.06)" : anyChanged ? "rgba(220,38,38,0.04)" : undefined,
                  borderRight: "1px solid var(--op-border)",
                }}>
                  {aItem ? (
                    <>
                      <div style={{ fontWeight: 500, fontSize: "0.875rem", color: (onlyInA || descChanged) ? "var(--op-danger, var(--op-badge-red))" : "inherit" }}>
                        {onlyInA && <span style={{ marginRight: "4px", opacity: 0.7 }}>−</span>}
                        {aItem.description}
                      </div>
                      <div style={{ fontSize: "0.75rem", color: "var(--op-text-muted)", marginTop: "2px" }}>
                        <span style={{ color: qtyChanged ? "var(--op-danger, var(--op-badge-red))" : undefined }}>Qty: {aItem.quantity}</span>
                        {" × "}
                        <span style={{ color: priceChanged ? "var(--op-danger, var(--op-badge-red))" : undefined }}>{aq.currency} {parseFloat(aItem.unitPrice).toFixed(2)}</span>
                        {" = "}
                        {aq.currency} {parseFloat(aItem.lineTotal).toFixed(2)}
                        {aItem.sku && <span style={{ marginLeft: "0.5rem", opacity: 0.6 }}>SKU: {aItem.sku}</span>}
                      </div>
                    </>
                  ) : (
                    <div style={{ fontSize: "0.875rem", color: "var(--op-text-muted)", fontStyle: "italic" }}>—</div>
                  )}
                </div>
                {/* Right (B) */}
                <div style={{
                  padding: "var(--space-2) var(--space-3)",
                  background: onlyInB ? "rgba(22,163,74,0.06)" : anyChanged ? "rgba(22,163,74,0.04)" : undefined,
                }}>
                  {bItem ? (
                    <>
                      <div style={{ fontWeight: 500, fontSize: "0.875rem", color: (onlyInB || descChanged) ? "var(--op-success, var(--op-badge-green))" : "inherit" }}>
                        {onlyInB && <span style={{ marginRight: "4px", opacity: 0.7 }}>+</span>}
                        {bItem.description}
                      </div>
                      <div style={{ fontSize: "0.75rem", color: "var(--op-text-muted)", marginTop: "2px" }}>
                        <span style={{ color: qtyChanged ? "var(--op-success, var(--op-badge-green))" : undefined }}>Qty: {bItem.quantity}</span>
                        {" × "}
                        <span style={{ color: priceChanged ? "var(--op-success, var(--op-badge-green))" : undefined }}>{bq.currency} {parseFloat(bItem.unitPrice).toFixed(2)}</span>
                        {" = "}
                        {bq.currency} {parseFloat(bItem.lineTotal).toFixed(2)}
                        {bItem.sku && <span style={{ marginLeft: "0.5rem", opacity: 0.6 }}>SKU: {bItem.sku}</span>}
                      </div>
                    </>
                  ) : (
                    <div style={{ fontSize: "0.875rem", color: "var(--op-text-muted)", fontStyle: "italic" }}>—</div>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
