import React, { useState, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { format, differenceInCalendarDays, parseISO } from "date-fns";
import { useExpiringQuotes, useExtendQuoteExpiry } from "../hooks";

// ─── Types ────────────────────────────────────────────────────────────────────

interface ExpiringQuote {
  id: string;
  quoteNumber?: string;
  title?: string;
  account?: string;
  customerName?: string;
  opportunity?: string;
  status?: string;
  total?: number | string;
  expiryDate?: string;
  validUntil?: string;
  owner?: string;
  ownerName?: string;
}

// ─── Urgency helpers ──────────────────────────────────────────────────────────

function getDaysUntilExpiry(quote: ExpiringQuote): number {
  const raw = quote.expiryDate ?? quote.validUntil;
  if (!raw) return 999;
  return differenceInCalendarDays(parseISO(raw), new Date());
}

function urgencyColor(days: number): string {
  if (days <= 1) return "var(--op-danger)";
  if (days <= 3) return "var(--op-warning)";
  return "var(--op-warning)";
}

function urgencyBg(days: number): string {
  if (days <= 1) return "var(--op-danger-bg)";
  if (days <= 3) return "var(--op-warning-bg)";
  return "var(--op-bg, var(--op-bg))";
}

function urgencyLabel(days: number): string {
  if (days < 0) return "Expired";
  if (days === 0) return "Expires today";
  if (days === 1) return "Expires tomorrow";
  return `${days} ${"days left"}`;
}

// ─── Status badge ─────────────────────────────────────────────────────────────

const STATUS_COLORS: Record<string, string> = {
  draft: "neutral",
  pending_approval: "warning",
  approved: "success",
  rejected: "danger",
  sent: "blue",
  accepted: "success",
  expired: "danger",
};

// ─── Skeleton row ─────────────────────────────────────────────────────────────

function SkeletonRow() {
  return (
    <tr>
      {[...Array(8)].map((_, i) => (
        <td key={i}>
          <div className="op-skeleton" style={{ height: "1rem", width: i === 1 ? "9rem" : i === 7 ? "5rem" : "5rem", borderRadius: 4 }} />
        </td>
      ))}
    </tr>
  );
}

// ─── Extend Expiry Modal ──────────────────────────────────────────────────────

interface ExtendModalProps {
  quote: ExpiringQuote;
  onClose: () => void;
}

function ExtendExpiryModal({ quote, onClose }: ExtendModalProps) {
  const { t } = useTranslation();
  const currentExpiry = quote.expiryDate ?? quote.validUntil ?? "";
  const [now] = useState(() => Date.now());
   
  const minDate = currentExpiry
    ? format(new Date(Math.max(parseISO(currentExpiry).getTime() + 86400000, now + 86400000)), "yyyy-MM-dd")
    : format(new Date(now + 86400000), "yyyy-MM-dd");

  const [newExpiryDate, setNewExpiryDate] = useState("");
  const [reason, setReason] = useState("");
  const [errors, setErrors] = useState<{ date?: string; reason?: string }>({});

  const extend = useExtendQuoteExpiry();

  function validate() {
    const e: typeof errors = {};
    if (!newExpiryDate) e.date = t("quotations.expiryDateRequired", "New expiry date is required");
    if (!reason.trim()) e.reason = t("quotations.reasonRequired", "Reason is required");
    setErrors(e);
    return Object.keys(e).length === 0;
  }

  function handleSubmit(ev: React.FormEvent) {
    ev.preventDefault();
    if (!validate()) return;
    extend.mutate(
      { id: quote.id, newExpiryDate, reason: reason.trim() },
      { onSuccess: onClose }
    );
  }

  const quoteName = quote.title ?? quote.quoteNumber ?? quote.id;

  return (
    <div className="op-modal-overlay" onClick={onClose}>
      <div className="op-modal" style={{ maxWidth: "28rem" }} onClick={e => e.stopPropagation()}>
        <div className="op-modal__header">
          <h2 style={{ fontSize: "1rem", fontWeight: 600, margin: 0 }}>{t("quotations.extendExpiry", "Extend Expiry Date")}</h2>
          <button className="op-btn op-btn--ghost op-btn--icon op-btn--sm" onClick={onClose} aria-label={t("actions.close", "Close")}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="op-modal__body" style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
            {/* Quote info */}
            <div style={{ background: "var(--op-bg, var(--op-bg))", borderRadius: 8, padding: "0.75rem 1rem", fontSize: "0.875rem" }}>
              <div style={{ fontWeight: 600, color: "var(--op-text)" }}>{quoteName}</div>
              {currentExpiry && (
                <div style={{ color: "var(--op-muted)", marginTop: "0.25rem" }}>
                  {t("quotations.currentExpiry", "Current expiry")}: <strong style={{ color: "var(--op-danger)" }}>
                    {format(parseISO(currentExpiry), "MMM d, yyyy")}
                  </strong>
                </div>
              )}
            </div>

            {/* New expiry date */}
            <div>
              <label style={{ display: "block", fontSize: "0.8rem", fontWeight: 600, marginBottom: "0.375rem", color: "var(--op-text)" }}>
                {t("quotations.newExpiryDate", "New Expiry Date")} <span style={{ color: "var(--op-danger)" }}>*</span>
              </label>
              <input
                type="date"
                className="op-input"
                min={minDate}
                value={newExpiryDate}
                onChange={e => { setNewExpiryDate(e.target.value); setErrors(prev => ({ ...prev, date: undefined })); }}
              />
              {errors.date && (
                <p style={{ fontSize: "0.75rem", color: "var(--op-danger)", marginTop: "0.25rem" }}>{errors.date}</p>
              )}
            </div>

            {/* Reason */}
            <div>
              <label style={{ display: "block", fontSize: "0.8rem", fontWeight: 600, marginBottom: "0.375rem", color: "var(--op-text)" }}>
                {t("common.reason", "Reason")} <span style={{ color: "var(--op-danger)" }}>*</span>
              </label>
              <textarea
                className="op-input"
                rows={3}
                placeholder={t("quotations.reasonPlaceholder", "e.g. Customer requested more time to review…")}
                value={reason}
                onChange={e => { setReason(e.target.value); setErrors(prev => ({ ...prev, reason: undefined })); }}
                style={{ resize: "vertical" }}
              />
              {errors.reason && (
                <p style={{ fontSize: "0.75rem", color: "var(--op-danger)", marginTop: "0.25rem" }}>{errors.reason}</p>
              )}
            </div>
          </div>

          <div className="op-modal__footer">
            <button type="button" className="op-btn op-btn--ghost" onClick={onClose} disabled={extend.isPending}>
              {t("actions.cancel", "Cancel")}
            </button>
            <button type="submit" className="op-btn op-btn--primary" disabled={extend.isPending}>
              {extend.isPending ? t("quotations.extending", "Extending…") : t("quotations.extendExpiry", "Extend Expiry")}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function QuoteExpiryManager() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [extendTarget, setExtendTarget] = useState<ExpiringQuote | null>(null);
  const [statusFilter, setStatusFilter] = useState("");
  const [ownerFilter, setOwnerFilter] = useState("");

  const { data, isLoading, isError } = useExpiringQuotes();

  const quotes: ExpiringQuote[] = useMemo(() => {
    const raw: ExpiringQuote[] = Array.isArray(data)
      ? data as ExpiringQuote[]
      : ((data as { items?: ExpiringQuote[] } | undefined)?.items
        ?? (data as { quotes?: ExpiringQuote[] } | undefined)?.quotes
        ?? (data as { data?: ExpiringQuote[] } | undefined)?.data
        ?? []);
    return raw
      .filter(q => !statusFilter || q.status === statusFilter)
      .filter(q => !ownerFilter || (q.owner ?? q.ownerName ?? "").toLowerCase().includes(ownerFilter.toLowerCase()))
      .sort((a, b) => getDaysUntilExpiry(a) - getDaysUntilExpiry(b));
  }, [data, statusFilter, ownerFilter]);

  const urgentCount = quotes.filter(q => getDaysUntilExpiry(q) <= 1).length;
  const hasFilters = !!statusFilter || !!ownerFilter;

  return (
    <div className="op-page-container">
      {/* Breadcrumb */}
      <nav style={{ fontSize: "0.8rem", color: "var(--op-muted)", marginBottom: "0.5rem", display: "flex", alignItems: "center", gap: "0.25rem" }}>
        <a href="/quotations" style={{ color: "var(--op-muted)", textDecoration: "none" }}>{t("quotations.list", "Quotations")}</a>
        <span>/</span>
        <span style={{ color: "var(--op-text)" }}>{t("quotations.expiringSoon", "Expiring Soon")}</span>
      </nav>

      {/* Header */}
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">{t("quotations.expiringQuotes", "Expiring Quotes")}</h1>
          <p className="op-page-subtitle">
            {isLoading
              ? t("actions.loading", "Loading…")
              : t("quotations.expiringWithin", "{{count}} quote(s) expiring within 7 days{{filtered}}", {
                  count: quotes.length,
                  filtered: hasFilters ? " (filtered)" : "",
                })}
            {urgentCount > 0 && !isLoading && (
              <span style={{ color: "var(--op-danger)", fontWeight: 600 }}>
                {" "}· {t("quotations.urgentExpiring", "{{count}} expire(s) today or tomorrow", { count: urgentCount })}
              </span>
            )}
          </p>
        </div>
        <div className="op-page-actions">
          <button className="op-btn op-btn--primary" onClick={() => navigate("/quotations/new")}>
            + {t("quotations.create", "New Quote")}
          </button>
        </div>
      </div>

      {/* Filter bar */}
      <div className="op-filter-bar">
        <select
          className="op-input"
          style={{ width: "12rem" }}
          value={statusFilter}
          onChange={e => setStatusFilter(e.target.value)}
        >
          <option value="">{t("common.all", "All")} {t("common.status", "Statuses")}</option>
          {["draft", "pending_approval", "approved", "sent"].map(s => (
            <option key={s} value={s}>{s.replace(/_/g, " ")}</option>
          ))}
        </select>
        <div className="op-filter-bar__search" style={{ flex: "0 1 16rem" }}>
          <input
            className="op-input"
            placeholder={t("quotations.filterByOwner", "Filter by owner…")}
            value={ownerFilter}
            onChange={e => setOwnerFilter(e.target.value)}
          />
        </div>
        {hasFilters && (
          <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => { setStatusFilter(""); setOwnerFilter(""); }}>
            {t("actions.clear", "Clear filters")}
          </button>
        )}
      </div>

      {/* Error state */}
      {isError && (
        <div className="op-section-card" style={{ padding: "1.25rem", borderLeft: "4px solid var(--op-danger)" }}>
          <p style={{ margin: 0, color: "var(--op-danger)", fontSize: "0.875rem" }}>
            {t("quotations.failedToLoad", "Failed to load expiring quotes. Please refresh the page.")}
          </p>
        </div>
      )}

      {/* Table */}
      {!isError && (
        isLoading ? (
          <div className="op-table-container">
            <table className="op-table">
              <thead>
                <tr>
                  <th>{t("quotations.quoteNumber", "Quote #")}</th><th>{t("common.company", "Account")}</th><th>{t("quotations.opportunity", "Opportunity")}</th><th>{t("common.status", "Status")}</th>
                  <th style={{ textAlign: "right" }}>{t("common.value", "Value")}</th><th>{t("quotations.expiryDate", "Expiry Date")}</th>
                  <th>{t("common.owner", "Owner")}</th><th>{t("quotations.daysLeft", "Days Left")}</th>
                </tr>
              </thead>
              <tbody>
                {[...Array(5)].map((_, i) => <SkeletonRow key={i} />)}
              </tbody>
            </table>
          </div>
        ) : quotes.length === 0 ? (
          <div className="op-section-card">
            <div className="op-empty-state">
              <div className="op-empty-state__icon">
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="var(--op-accent)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="12" r="10" />
                  <polyline points="12 6 12 12 16 14" />
                </svg>
              </div>
              <p className="op-empty-state__title">
                {hasFilters ? t("quotations.noMatchFilters", "No quotes match your filters") : t("quotations.noneExpiring", "No quotes expiring soon")}
              </p>
              <p className="op-empty-state__description">
                {hasFilters
                  ? t("quotations.adjustFilters", "Try adjusting your status or owner filter.")
                  : t("quotations.allHealthy", "All your quotes have healthy expiry dates. Check back here as deadlines approach.")}
              </p>
              {!hasFilters && (
                <button className="op-btn op-btn--primary" style={{ marginTop: "0.5rem" }} onClick={() => navigate("/quotations/list")}>
                  {t("quotations.viewAll", "View all quotes")}
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="op-table-container">
            <table className="op-table">
              <thead>
                <tr>
                  <th>{t("quotations.quoteNumber", "Quote #")}</th>
                  <th>{t("common.company", "Account")}</th>
                  <th>{t("quotations.opportunity", "Opportunity")}</th>
                  <th>{t("common.status", "Status")}</th>
                  <th style={{ textAlign: "right" }}>{t("common.value", "Value")}</th>
                  <th>{t("quotations.expiryDate", "Expiry Date")}</th>
                  <th>{t("common.owner", "Owner")}</th>
                  <th>{t("quotations.daysLeft", "Days Left")}</th>
                  <th style={{ width: "1px" }} />
                </tr>
              </thead>
              <tbody>
                {quotes.map(q => {
                  const days = getDaysUntilExpiry(q);
                  const expiryRaw = q.expiryDate ?? q.validUntil;
                  const rowBg = days <= 1 ? "var(--op-danger-bg)" : days <= 3 ? "var(--op-warning-bg)" : undefined;

                  return (
                    <tr
                      key={q.id}
                      style={{ background: rowBg, cursor: "pointer" }}
                      onClick={() => navigate(`/quotations/list/${q.id}`)}
                    >
                      <td>
                        <span style={{ fontFamily: "var(--op-font-mono)", fontSize: "var(--op-text-xs)", color: "var(--op-muted)" }}>
                          {q.quoteNumber ?? "—"}
                        </span>
                      </td>
                      <td>
                        <span className="table-link" style={{ fontWeight: 600 }}>
                          {q.account ?? q.customerName ?? "—"}
                        </span>
                      </td>
                      <td style={{ color: "var(--op-muted)", fontSize: "0.875rem" }}>
                        {q.opportunity ?? "—"}
                      </td>
                      <td>
                        <span className={`op-badge op-badge--${STATUS_COLORS[q.status ?? ""] ?? "neutral"}`}>
                          {(q.status ?? "—").replace(/_/g, " ")}
                        </span>
                      </td>
                      <td style={{ textAlign: "right", fontWeight: 700 }}>
                        {q.total != null ? Number(q.total).toLocaleString() : "—"}
                      </td>
                      <td style={{ fontSize: "0.875rem", color: urgencyColor(days), fontWeight: 600 }}>
                        {expiryRaw ? format(parseISO(expiryRaw), "MMM d, yyyy") : "—"}
                      </td>
                      <td style={{ color: "var(--op-muted)", fontSize: "0.875rem" }}>
                        {q.owner ?? q.ownerName ?? "—"}
                      </td>
                      <td>
                        <span
                          style={{
                            display: "inline-block",
                            padding: "0.2rem 0.6rem",
                            borderRadius: 999,
                            fontSize: "0.75rem",
                            fontWeight: 600,
                            background: urgencyBg(days),
                            color: urgencyColor(days),
                            whiteSpace: "nowrap",
                          }}
                        >
                          {urgencyLabel(days)}
                        </span>
                      </td>
                      <td onClick={e => e.stopPropagation()}>
                        <button
                          className="op-btn op-btn--ghost op-btn--sm"
                          style={{ whiteSpace: "nowrap" }}
                          onClick={() => setExtendTarget(q)}
                        >
                          {t("quotations.extend", "Extend")}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )
      )}

      {/* Extend Expiry Modal */}
      {extendTarget && (
        <ExtendExpiryModal
          quote={extendTarget}
          onClose={() => setExtendTarget(null)}
        />
      )}
    </div>
  );
}