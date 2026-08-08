import React from "react";
import { useParams } from "react-router-dom";
import { CrossModuleLink } from "@shared/components/CrossModuleLink";
import { useLinkedQuotes } from "../../hooks";

export default function OpportunityQuotes() {
  const { id } = useParams<{ id: string }>();
  const idSafe = id ?? "";

  const { data: quotesRaw, isLoading } = useLinkedQuotes(idSafe);

  const quotesAny = quotesRaw as
    | Record<string, unknown>[]
    | { data?: Record<string, unknown>[]; items?: Record<string, unknown>[]; quotations?: Record<string, unknown>[] }
    | undefined;
  const quotes: Record<string, unknown>[] = Array.isArray(quotesAny)
    ? quotesAny
    : (quotesAny?.items ?? quotesAny?.data ?? quotesAny?.quotations ?? []);

  return (
    <div className="op-section-card" style={{ overflow: "hidden" }}>
      <div className="op-section-card__header">
        <span className="op-section-card__title">Linked Quotations</span>
      </div>
      {isLoading ? (
        <div style={{ padding: "8px 0" }}>
          {[1, 2, 3].map(i => (
            <div key={i} style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 16px", borderBottom: "1px solid var(--op-gray-100)" }}>
              <div className="op-skeleton" style={{ height: 12, width: "50%", borderRadius: 4 }} />
            </div>
          ))}
        </div>
      ) : quotes.length === 0 ? (
        <div style={{ padding: "28px 16px", textAlign: "center", color: "var(--op-gray-400)", fontSize: 13 }}>
          No quotations linked to this opportunity
        </div>
      ) : (
        quotes.map((q, i) => (
          <div key={String(q.id)} style={{
            display: "flex", alignItems: "center", gap: 12,
            padding: "10px 16px",
            borderBottom: i < quotes.length - 1 ? "1px solid var(--op-gray-100)" : "none",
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
