import React from "react";
import { useParams } from "react-router-dom";
import { useQuotations } from "@workspace/api-client-react";
import { CrossModuleLink } from "@shared/components/CrossModuleLink";

export default function LeadQuotes() {
  const { id } = useParams<{ id: string }>();
  const idSafe = id ?? "";

  const { data: quotesRaw, isLoading } = useQuotations(idSafe ? { leadId: idSafe } : undefined);

  const quotes: Record<string, unknown>[] = Array.isArray(quotesRaw) ? quotesRaw : [];

  return (
    <div className="op-section">
      <h3 className="op-section__title">Linked Quotations</h3>
      {isLoading ? (
        <div className="op-flex-col" style={{ gap: "var(--op-space-2)" }}>
          {[1, 2, 3].map(i => (
            <div key={i} style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 0", borderBottom: "1px solid var(--op-border)" }}>
              <div className="op-skeleton" style={{ height: 12, width: "50%", borderRadius: 4 }} />
            </div>
          ))}
        </div>
      ) : quotes.length === 0 ? (
        <div className="op-text-center op-text-tertiary op-text-sm" style={{ padding: "28px 16px" }}>
          No quotations linked to this lead
        </div>
      ) : (
        quotes.map((q, i) => (
          <div key={String(q.id)} style={{
            display: "flex", alignItems: "center", gap: 12,
            padding: "10px 0",
            borderBottom: i < quotes.length - 1 ? "1px solid var(--op-border)" : "none",
          }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <CrossModuleLink
                module="quotation"
                id={String(q.id ?? "")}
                label={String(q.quoteNumber ?? q.id ?? "")}
                status={String(q.status ?? "draft")}
              />
            </div>
            {q.total != null && (
              <span style={{ fontSize: 12, fontWeight: 600, color: "var(--op-secondary)", flexShrink: 0 }}>
                ${Number(q.total).toLocaleString()}
              </span>
            )}
          </div>
        ))
      )}
    </div>
  );
}
