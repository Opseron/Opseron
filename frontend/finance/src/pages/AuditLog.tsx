import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { customFetch } from "@workspace/api-client-react";
import { DataTable } from "@shared/components/data/DataTable";
import type { Column } from "@shared/components/data/DataTable";

interface AuditEntry {
  id: string;
  userId: string;
  action: string;
  entityType: string;
  entityId: string;
  changes?: Record<string, unknown>;
  ipAddress?: string;
  createdAt: string;
}

const ACTION_BADGE: Record<string, string> = {
  CREATE: "op-badge--success",
  UPDATE: "op-badge--primary",
  DELETE: "op-badge--danger",
  APPROVE: "op-badge--success",
  REJECT: "op-badge--danger",
  POST: "op-badge--primary",
  VOID: "op-badge--warning",
  PAY: "op-badge--success",
};

const ENTITY_TYPES = [
  "vendor_invoice", "customer_invoice", "journal_entry", "payment",
  "purchase_order", "expense_report", "fixed_asset", "budget",
];

export default function AuditLog() {
  const { t } = useTranslation();
  const [today] = useState(() => new Date().toISOString().slice(0, 10));
  const [thirtyDaysAgo] = useState(() => new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10));

  const [filters, setFilters] = useState({
    entityType: "",
    from: thirtyDaysAgo,
    to: today,
    limit: "100",
  });
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const params = new URLSearchParams();
  if (filters.entityType) params.set("entityType", filters.entityType);
  if (filters.from) params.set("from", filters.from);
  if (filters.to) params.set("to", filters.to);
  params.set("limit", filters.limit);

  const { data, isLoading, refetch } = useQuery<{ logs: AuditEntry[]; count: number }>({
    queryKey: ["audit-log", filters],
    queryFn: () => customFetch<{ logs: AuditEntry[]; count: number }>(`/api/finance/audit-log?${params.toString()}`),
  });

  const logs = data?.logs ?? [];

  const columns: Column<AuditEntry>[] = [
    {
      key: "createdAt", header: "Timestamp", width: "160px",
      render: v => new Date(v as string).toLocaleString(),
    },
    {
      key: "action", header: "Action", width: "100px",
      render: v => <span className={`op-badge ${ACTION_BADGE[v as string] ?? "op-badge--neutral"}`}>{v as string}</span>,
    },
    {
      key: "entityType", header: "Entity", width: "160px",
      render: v => <span className="op-badge op-badge--neutral" style={{ fontSize: 11 }}>{String(v).replace(/_/g, " ")}</span>,
    },
    {
      key: "entityId", header: "Entity ID", width: "120px",
      render: v => <code style={{ fontSize: 11 }}>{String(v).slice(0, 8)}…</code>,
    },
    {
      key: "userId", header: "User", width: "120px",
      render: v => <code style={{ fontSize: 11 }}>{String(v).slice(0, 8)}…</code>,
    },
    {
      key: "id", header: "Changes", width: "90px",
      render: (_v, row) => row.changes ? (
        <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => setExpandedId(expandedId === row.id ? null : row.id)}>
          {expandedId === row.id ? "Hide" : "View"}
        </button>
      ) : <span className="text-muted">—</span>,
    },
  ];

  return (
    <div className="op-page">
      <div className="op-page-header">
        <h1 className="op-page-title">{t("finance.auditLog", "Audit Trail")}</h1>
        <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => refetch()}>Refresh</button>
      </div>

      {/* Filters */}
      <div style={{ display: "flex", gap: 12, alignItems: "flex-end", marginBottom: 20, flexWrap: "wrap" }}>
        <div className="op-form-group" style={{ margin: 0 }}>
          <label className="op-form-label">Entity Type</label>
          <select className="op-input" value={filters.entityType} onChange={e => setFilters(f => ({ ...f, entityType: e.target.value }))}>
            <option value="">All Types</option>
            {ENTITY_TYPES.map(et => <option key={et} value={et}>{et.replace(/_/g, " ")}</option>)}
          </select>
        </div>
        <div className="op-form-group" style={{ margin: 0 }}>
          <label className="op-form-label">From</label>
          <input className="op-input" type="date" value={filters.from} onChange={e => setFilters(f => ({ ...f, from: e.target.value }))} />
        </div>
        <div className="op-form-group" style={{ margin: 0 }}>
          <label className="op-form-label">To</label>
          <input className="op-input" type="date" value={filters.to} onChange={e => setFilters(f => ({ ...f, to: e.target.value }))} />
        </div>
        <div className="op-form-group" style={{ margin: 0 }}>
          <label className="op-form-label">Limit</label>
          <select className="op-input" value={filters.limit} onChange={e => setFilters(f => ({ ...f, limit: e.target.value }))}>
            {["50", "100", "200", "500"].map(l => <option key={l} value={l}>{l}</option>)}
          </select>
        </div>
      </div>

      {data && (
        <div className="text-muted" style={{ fontSize: 12, marginBottom: 8 }}>
          Showing {data.count} entries
        </div>
      )}

      <DataTable
        columns={columns}
        data={logs}
        isLoading={isLoading}
        emptyMessage="No audit entries found for this period"
      />

      {/* Changes detail panel */}
      {expandedId && (() => {
        const entry = logs.find(l => l.id === expandedId);
        if (!entry?.changes) return null;
        return (
          <div className="op-section-card" style={{ padding: "var(--space-4)", marginTop: 12 }}>
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}>
              <span style={{ fontWeight: 600, fontSize: 13 }}>Change Details — {entry.action} on {entry.entityType}</span>
              <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => setExpandedId(null)}>{t("actions.close", "Close")}</button>
            </div>
            <pre style={{ fontSize: 12, margin: 0, whiteSpace: "pre-wrap", wordBreak: "break-all", background: "var(--op-gray-50)", padding: 12, borderRadius: 4 }}>
              {JSON.stringify(entry.changes, null, 2)}
            </pre>
          </div>
        );
      })()}
    </div>
  );
}

