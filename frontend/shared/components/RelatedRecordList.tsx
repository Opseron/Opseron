import React from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";

// ─── Types ────────────────────────────────────────────────────────────────────

export interface RelatedRecord {
  id: string;
  title: string;
  subtitle?: string;
  status?: string;
  href: string;
}

export interface RelatedRecordListProps {
  title: string;
  records: RelatedRecord[];
  isLoading: boolean;
  onAdd?: () => void;
  emptyMessage?: string;
}

// ─── RelatedRecordList ────────────────────────────────────────────────────────

/**
 * Compact table for displaying linked records from other modules.
 * Used on "Related" tabs and the CRM Account 360° view.
 */
export function RelatedRecordList({
  title,
  records,
  isLoading,
  onAdd,
  emptyMessage }: RelatedRecordListProps) {
  const { t } = useTranslation();
  return (
    <div style={{
      background: "#fff",
      border: "1px solid var(--op-gray-200)",
      borderRadius: 12,
      overflow: "hidden",
      fontFamily: '"Inter","Salesforce Sans",system-ui,sans-serif' }}>
      {/* Header */}
      <div style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        padding: "12px 16px",
        borderBottom: "1px solid var(--op-gray-100)",
        background: "var(--op-gray-50)" }}>
        <span style={{ fontSize: 13, fontWeight: 700, color: "var(--op-text)" }}>
          {title}
          {!isLoading && records.length > 0 && (
            <span style={{
              marginLeft: 8,
              fontSize: 11,
              fontWeight: 600,
              color: "var(--op-muted)",
              background: "var(--op-gray-100)",
              padding: "1px 7px",
              borderRadius: 9999 }}>
              {records.length}
            </span>
          )}
        </span>
        {onAdd && (
          <button
            type="button"
            onClick={onAdd}
            className="op-btn op-btn--secondary op-btn--sm"
            style={{ display: "inline-flex", alignItems: "center", gap: 4 }}
          >
            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true">
              <line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" />
            </svg>
            {t("relatedRecords.add", "Add")}
          </button>
        )}
      </div>

      {/* Body */}
      {isLoading ? (
        <div style={{ padding: "8px 0" }}>
          {[1, 2, 3].map(i => (
            <div key={i} style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 16px", borderBottom: "1px solid var(--op-gray-100)" }}>
              <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 6 }}>
                <div className="op-skeleton" style={{ height: 12, width: "50%", borderRadius: 4 }} />
                <div className="op-skeleton" style={{ height: 10, width: "30%", borderRadius: 4 }} />
              </div>
              <div className="op-skeleton" style={{ height: 20, width: 60, borderRadius: 9999 }} />
            </div>
          ))}
        </div>
      ) : records.length === 0 ? (
        <div style={{
          padding: "28px 16px",
          textAlign: "center",
          color: "var(--op-gray-400)",
          fontSize: 13 }}>
          {emptyMessage ?? t("relatedRecords.empty", "No records found")}
        </div>
      ) : (
        <div>
          {records.map((record, i) => (
            <Link
              key={record.id}
              to={record.href}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 12,
                padding: "10px 16px",
                borderBottom: i < records.length - 1 ? "1px solid var(--op-gray-100)" : "none",
                textDecoration: "none",
                transition: "background 0.12s" }}
              onMouseEnter={e => { (e.currentTarget as HTMLAnchorElement).style.background = "var(--op-gray-50)"; }}
              onMouseLeave={e => { (e.currentTarget as HTMLAnchorElement).style.background = "transparent"; }}
            >
              {/* Record info */}
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 13, fontWeight: 600, color: "var(--op-text)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                  {record.title}
                </div>
                {record.subtitle && (
                  <div style={{ fontSize: 11, color: "var(--op-muted)", marginTop: 2, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                    {record.subtitle}
                  </div>
                )}
              </div>

              {/* Status badge */}
              {record.status && (
                <span style={{
                  flexShrink: 0,
                  fontSize: 10,
                  fontWeight: 700,
                  letterSpacing: "0.04em",
                  textTransform: "uppercase",
                  padding: "2px 8px",
                  borderRadius: 9999,
                  background: "var(--op-gray-100)",
                  color: "var(--op-secondary)" }}>
                  {record.status}
                </span>
              )}

              {/* Chevron */}
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="var(--op-gray-400)" strokeWidth="2" strokeLinecap="round" aria-hidden="true" style={{ flexShrink: 0 }}>
                <polyline points="9 18 15 12 9 6" />
              </svg>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

export default RelatedRecordList;
