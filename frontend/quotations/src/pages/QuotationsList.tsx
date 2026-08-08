import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { useQuotations } from "../hooks";
import { format, isPast } from "date-fns";
import { FileText } from "lucide-react";
import { ListPageLayout } from "@shared/components/ListPageLayout";

const STATUS_COLORS: Record<string, string> = {
  draft: "neutral", pending_approval: "warning", approved: "success",
  rejected: "danger", sent: "blue", accepted: "success", expired: "danger",
};

export default function QuotationsList() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");
  const { data, isLoading } = useQuotations(status ? { status } : undefined);
  let quotations: Record<string, unknown>[] = Array.isArray(data)
    ? data
    : ((data as { items?: Record<string, unknown>[] } | undefined)?.items
      ?? (data as { quotations?: Record<string, unknown>[] } | undefined)?.quotations
      ?? (data as { data?: Record<string, unknown>[] } | undefined)?.data
      ?? []);

  if (search) {
    const q = search.toLowerCase();
    quotations = quotations.filter(qt =>
      String(qt.title ?? "").toLowerCase().includes(q) ||
      String(qt.quoteNumber ?? "").toLowerCase().includes(q) ||
      String(qt.customerName ?? "").toLowerCase().includes(q)
    );
  }

  const totalValue = quotations.reduce((s, q) => s + Number(q.total ?? 0), 0);
  const pendingCount = quotations.filter(q => q.status === "pending_approval").length;
  const acceptedValue = quotations.filter(q => q.status === "accepted").reduce((s, q) => s + Number(q.total ?? 0), 0);
  const sentCount = quotations.filter(q => q.status === "sent").length;

  const fmt = (v: number) => v >= 1000 ? `${(v/1000).toFixed(0)}K` : `${v.toLocaleString()}`;

  return (
    <ListPageLayout
      title={t("quotations.list", "Quotations")}
      subtitle={t("quotations.manageQuotes", "Manage customer quotations and track approval status")}
      icon={FileText}
      onCreateNew={() => navigate("/quotations/new")}
      createButtonLabel={t("quotations.create", "New Quote")}
      searchValue={search}
      onSearchChange={setSearch}
      searchPlaceholder={t("quotations.searchPlaceholder", "Search by title, number, customer…")}
      isLoading={isLoading}
      showEmptyState={quotations.length === 0}
      emptyState={{
        icon: FileText,
        title: t("quotations.noQuotes", "No quotations yet"),
        description: t("quotations.buildFirst", "Build your first customer quote"),
        actions: (
          <button
            className="op-btn op-btn--primary op-btn--sm"
            onClick={() => navigate("/quotations/new")}
          >
            + {t("quotations.create", "Create quote")}
          </button>
        ),
      }}
    >
      {/* Stats */}
      <div className="op-stats-bar">
        <div className="op-stats-grid">
          <div className="op-stat-card"><div><div className="op-stat-card__label">{t("quotations.total", "Total Value")}</div><div className="op-stat-card__value">{fmt(totalValue)}</div></div></div>
          <div className="op-stat-card"><div><div className="op-stat-card__label">{t("quotations.won", "Won")}</div><div className="op-stat-card__value">{fmt(acceptedValue)}</div></div></div>
          <div className="op-stat-card"><div><div className="op-stat-card__label">{t("quotations.sent", "Sent")}</div><div className="op-stat-card__value">{sentCount}</div></div></div>
          <div className="op-stat-card"><div><div className="op-stat-card__label">{t("quotations.pendingApproval", "Pending")}</div><div className="op-stat-card__value">{pendingCount}</div></div></div>
        </div>
      </div>

      {/* Filters */}
      <div className="op-filter-bar" style={{ padding: "0.75rem 1rem", borderBottom: "1px solid var(--op-border)" }}>
        <select
          className="op-input"
          style={{ width: "12rem", height: "1.75rem", fontSize: "0.75rem" }}
          value={status}
          onChange={e => setStatus(e.target.value)}
        >
          <option value="">{t("common.all", "All")} {t("common.status", "Statuses")}</option>
          {["draft","pending_approval","approved","rejected","sent","accepted","expired"].map(s =>
            <option key={s} value={s}>{s.replace(/_/g," ")}</option>)}
        </select>
        {(search || status) && (
          <button
            className="op-btn op-btn--secondary op-btn--sm"
            onClick={() => { setSearch(""); setStatus(""); }}
          >
            {t("actions.clear", "Clear")}
          </button>
        )}
      </div>

      {/* Table */}
      <div className="op-table-container">
        <table className="op-table">
          <thead>
            <tr>
              <th>{t("quotations.quoteNumber", "Quote #")}</th>
              <th>{t("common.title", "Title")}</th>
              <th>{t("common.company", "Customer")}</th>
              <th>{t("common.status", "Status")}</th>
              <th style={{ textAlign: "right" }}>{t("common.total", "Total")}</th>
              <th>{t("quotations.validUntil", "Valid Until")}</th>
              <th>{t("common.createdAt", "Created")}</th>
            </tr>
          </thead>
          <tbody>
            {quotations.map(q => {
              const validUntil = q.validUntil ? new Date(String(q.validUntil)) : null;
              const isExpired = validUntil && isPast(validUntil) && !["accepted","rejected","expired"].includes(String(q.status));
              return (
                <tr key={String(q.id)} onClick={() => navigate(`/quotations/list/${q.id}`)} style={{ cursor: "pointer" }}>
                  <td>
                    <span style={{ fontFamily: "monospace", fontSize: "0.75rem", color: "var(--op-muted)" }}>
                      {String(q.quoteNumber ?? "—")}
                    </span>
                  </td>
                  <td>
                    <span style={{ fontWeight: 600, color: "var(--op-accent)" }}>{String(q.title ?? "—")}</span>
                  </td>
                  <td style={{ color: "var(--op-muted)" }}>{String(q.customerName ?? "—")}</td>
                  <td>
                    <span className={`op-badge op-badge--${STATUS_COLORS[String(q.status)] ?? "neutral"}`}>
                      {String(q.status ?? "—").replace(/_/g," ")}
                    </span>
                  </td>
                  <td style={{ textAlign: "right", fontWeight: 700, color: "var(--op-text)" }}>
                    {q.total ? `${Number(q.total).toLocaleString()}` : "—"}
                  </td>
                  <td style={{ fontSize: "0.75rem", color: isExpired ? "var(--op-danger)" : "var(--op-muted)", fontWeight: isExpired ? 600 : 400 }}>
                    {validUntil ? (isExpired ? `${t("quotations.expired", "Expired")} ${format(validUntil, "MMM d")}` : format(validUntil, "MMM d, yyyy")) : "—"}
                  </td>
                  <td style={{ color: "var(--op-muted)", fontSize: "0.75rem" }}>
                    {q.createdAt ? format(new Date(String(q.createdAt)), "MMM d, yyyy") : "—"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </ListPageLayout>
  );
}
