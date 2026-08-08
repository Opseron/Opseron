import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import api from "@shared/lib/apiClient";

interface AuditLogEntry {
  id: string;
  actionType: string;
  actorId: string;
  targetResourceId: string;
  targetResourceType: string;
  outcome: string;
  occurredAt: string;
  metadata?: unknown;
}

interface AuditLogResponse {
  entries: AuditLogEntry[];
  total: number;
  page: number;
}

interface Filters {
  actionType: string;
  actorId: string;
  dateFrom: string;
  dateTo: string;
  outcome: string;
  page: number;
}

const DEFAULT_FILTERS: Filters = {
  actionType: "",
  actorId: "",
  dateFrom: "",
  dateTo: "",
  outcome: "",
  page: 1,
};

async function fetchAuditLog(filters: Filters): Promise<AuditLogResponse> {
  const params = new URLSearchParams();
  if (filters.actionType) params.set("actionType", filters.actionType);
  if (filters.actorId) params.set("actorId", filters.actorId);
  if (filters.dateFrom) params.set("dateFrom", filters.dateFrom);
  if (filters.dateTo) params.set("dateTo", filters.dateTo);
  if (filters.outcome) params.set("outcome", filters.outcome);
  params.set("page", String(filters.page));

  const res = await api.get(`/api/compliance/audit-log?${params}`);
  const data = res.data;
  if (Array.isArray(data)) {
    return { entries: data, total: data.length, page: filters.page };
  }
  if (data?.items) {
    return { entries: data.items, total: data.total ?? data.items.length, page: filters.page };
  }
  return data;
}

function OutcomeBadge({ outcome }: { outcome: string }) {
  const map: Record<string, string> = {
    success: "op-badge--success",
    partial_failure: "op-badge--warning",
    failure: "op-badge--danger",
  };
  const cls = map[outcome] ?? "op-badge--neutral";
  return <span className={`op-badge op-text-xs ${cls}`}>{outcome.replace(/_/g, " ")}</span>;
}

export default function AuditLog() {
  const { t } = useTranslation();
  const [filters, setFilters] = useState<Filters>(DEFAULT_FILTERS);
  const [appliedFilters, setAppliedFilters] = useState<Filters>(DEFAULT_FILTERS);

  const { data, isLoading, isFetching } = useQuery({
    queryKey: ["compliance", "audit-log", appliedFilters],
    queryFn: () => fetchAuditLog(appliedFilters),
  });

  const entries = data?.entries ?? [];
  const total = data?.total ?? 0;

  function applyFilters() {
    setAppliedFilters({ ...filters, page: 1 });
  }

  function clearFilters() {
    setFilters(DEFAULT_FILTERS);
    setAppliedFilters(DEFAULT_FILTERS);
  }

  function handlePageChange(newPage: number) {
    const updated = { ...appliedFilters, page: newPage };
    setAppliedFilters(updated);
    setFilters(f => ({ ...f, page: newPage }));
  }

  async function handleExport() {
    const params = new URLSearchParams();
    if (appliedFilters.actionType) params.set("actionType", appliedFilters.actionType);
    if (appliedFilters.actorId) params.set("actorId", appliedFilters.actorId);
    if (appliedFilters.dateFrom) params.set("dateFrom", appliedFilters.dateFrom);
    if (appliedFilters.dateTo) params.set("dateTo", appliedFilters.dateTo);
    if (appliedFilters.outcome) params.set("outcome", appliedFilters.outcome);

    let url: string | undefined;
    try {
      const res = await api.get(`/api/compliance/audit-log/export?${params}`, { responseType: "blob" });
      url = URL.createObjectURL(res.data as Blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `audit-log-export-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
    } catch {
      alert(t("compliance.exportFailed", "Export failed. Please try again."));
    }
    if (url) URL.revokeObjectURL(url);
  }

  const hasActiveFilters =
    appliedFilters.actionType ||
    appliedFilters.actorId ||
    appliedFilters.dateFrom ||
    appliedFilters.dateTo ||
    appliedFilters.outcome;

  const totalPages = Math.ceil(total / 50) || 1;

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">{t("compliance.auditLog", "Audit Log")}</h1>
          <p className="op-page-subtitle">{t("compliance.auditLogSubtitle", "Immutable record of all compliance actions")}</p>
        </div>
        <div className="op-header-actions">
          <button className="op-btn op-btn--secondary" onClick={handleExport}>{t("actions.export", "Export CSV")}</button>
        </div>
      </div>

      <div className="op-section-card op-mb-4">
        <div style={{display:"flex",gap:"var(--op-space-3)",flexWrap:"wrap"}}>
          <div className="op-form-group">
            <label className="op-form-label">{t("compliance.actionType", "Action Type")}</label>
            <input className="op-input" placeholder="e.g. dsar_created" value={filters.actionType} onChange={e => setFilters(f => ({ ...f, actionType: e.target.value }))} />
          </div>
          <div className="op-form-group">
            <label className="op-form-label">{t("common.createdBy", "Actor")}</label>
            <input className="op-input" placeholder={t("compliance.actorPlaceholder", "User name or email")} value={filters.actorId} onChange={e => setFilters(f => ({ ...f, actorId: e.target.value }))} />
          </div>
          <div className="op-form-group">
            <label className="op-form-label">{t("common.from", "Date From")}</label>
            <input className="op-input" type="date" value={filters.dateFrom} onChange={e => setFilters(f => ({ ...f, dateFrom: e.target.value }))} />
          </div>
          <div className="op-form-group">
            <label className="op-form-label">{t("common.to", "Date To")}</label>
            <input className="op-input" type="date" value={filters.dateTo} onChange={e => setFilters(f => ({ ...f, dateTo: e.target.value }))} />
          </div>
          <div className="op-form-group">
            <label className="op-form-label">{t("compliance.outcome", "Outcome")}</label>
            <select className="op-select" value={filters.outcome} onChange={e => setFilters(f => ({ ...f, outcome: e.target.value }))}>
              <option value="">{t("common.all", "All")}</option>
              <option value="success">{t("status.success", "Success")}</option>
              <option value="partial_failure">{t("compliance.partialFailure", "Partial Failure")}</option>
              <option value="failure">{t("status.failed", "Failure")}</option>
            </select>
          </div>
        </div>
        <div className="op-form-actions">
          <button className="op-btn op-btn--primary op-btn--sm" onClick={applyFilters}>{t("actions.apply", "Apply Filters")}</button>
          {hasActiveFilters && (
            <button className="op-btn op-btn--ghost op-btn--sm" onClick={clearFilters}>{t("actions.clear", "Clear Filters")}</button>
          )}
        </div>
      </div>

      {hasActiveFilters && (
        <div className="op-inline op-inline--wrap op-gap-2 op-mb-4">
          <span className="op-text-xs op-text-muted" style={{ alignSelf: "center" }}>{t("compliance.activeFilters", "Active filters")}:</span>
          {appliedFilters.actionType && (
            <span className="op-badge op-badge--neutral">Action: {appliedFilters.actionType}</span>
          )}
          {appliedFilters.actorId && (
            <span className="op-badge op-badge--neutral">Actor: {appliedFilters.actorId}</span>
          )}
          {appliedFilters.dateFrom && (
            <span className="op-badge op-badge--neutral">From: {appliedFilters.dateFrom}</span>
          )}
          {appliedFilters.dateTo && (
            <span className="op-badge op-badge--neutral">To: {appliedFilters.dateTo}</span>
          )}
          {appliedFilters.outcome && (
            <span className="op-badge op-badge--neutral">Outcome: {appliedFilters.outcome}</span>
          )}
        </div>
      )}

      <div className="op-section-card__header">
        <h2 className="op-section-card__title">
          {t("compliance.auditEntries", "Audit Entries")}
          {total > 0 && (
            <span className="op-text-xs op-text-muted" style={{ fontWeight: 400, marginLeft: "0.5rem" }}>({total} {t("common.total_count", "total")})</span>
          )}
        </h2>
        {isFetching && !isLoading && (
          <span className="op-text-xs op-text-muted">{t("actions.loading", "Updating…")}</span>
        )}
      </div>

      {isLoading ? (
        <div className="op-spinner--md op-mx-auto op-mt-4" />
      ) : entries.length === 0 ? (
        <p className="op-text-muted">{t("compliance.noEntries", "No audit log entries found.")}</p>
      ) : (
        <>
          <div className="op-table-wrapper">
            <table className="op-table">
              <thead>
                <tr>
                  <th>{t("compliance.actionType", "Action Type")}</th>
                  <th>{t("common.createdBy", "Actor")}</th>
                  <th>{t("compliance.targetResource", "Target Resource")}</th>
                  <th>{t("common.dateTime", "Timestamp")}</th>
                  <th>{t("compliance.outcome", "Outcome")}</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((entry) => (
                  <tr key={entry.id}>
                    <td>
                      <code className="op-text-xs op-bg-muted op-px-1 op-py-0_5 op-rounded-sm">
                        {entry.actionType}
                      </code>
                    </td>
                    <td className="op-font-mono op-text-xs">{entry.actorId.slice(0, 8)}…</td>
                    <td>
                      <span className="op-text-xs">
                        <span className="op-badge op-badge--neutral op-text-xs op-mr-1">
                          {entry.targetResourceType}
                        </span>
                        <span className="op-font-mono">{entry.targetResourceId.slice(0, 8)}…</span>
                      </span>
                    </td>
                    <td>{new Date(entry.occurredAt).toLocaleString()}</td>
                    <td>
                      <OutcomeBadge outcome={entry.outcome} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {totalPages > 1 && (
            <div className="op-pagination">
              <button className="op-pagination__btn" disabled={appliedFilters.page <= 1} onClick={() => handlePageChange(appliedFilters.page - 1)}>← {t("actions.previous", "Prev")}</button>
              <span className="op-text-xs op-text-muted" style={{ alignSelf: "center" }}>{t("table.page", "Page")} {appliedFilters.page} / {totalPages}</span>
              <button className="op-pagination__btn" disabled={appliedFilters.page >= totalPages} onClick={() => handlePageChange(appliedFilters.page + 1)}>{t("actions.next", "Next")} →</button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
