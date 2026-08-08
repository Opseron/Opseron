import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQueryClient, useQuery, useMutation } from "@tanstack/react-query";
import { customFetch, useFinanceDunning, financeKeys } from "@workspace/api-client-react";
import { DataTable } from "@shared/components/data/DataTable";
import type { Column } from "@shared/components/data/DataTable";

interface DunningRun {
  id: string;
  customerInvoiceId: string;
  level: "reminder" | "warning" | "final_notice" | "collections";
  status: "pending" | "sent" | "resolved" | "escalated";
  daysOverdue: number;
  amountDue: string;
  sentAt?: string;
  resolvedAt?: string;
  notes?: string;
  createdAt: string;
}

interface OverdueItem {
  invoiceId: string;
  invoiceNumber: string;
  customerId?: string;
  amountDue: string;
  daysOverdue: number;
  dunningLevel: string;
  dueDate: string;
  currency: string;
}

interface OverdueSummary {
  overdue: OverdueItem[];
  totalCount: number;
  totalAmount: number;
}

const LEVEL_BADGE: Record<string, string> = {
  reminder: "op-badge--primary",
  warning: "op-badge--warning",
  final_notice: "op-badge--danger",
  collections: "op-badge--danger",
};

const STATUS_BADGE: Record<string, string> = {
  pending: "op-badge--warning",
  sent: "op-badge--primary",
  resolved: "op-badge--success",
  escalated: "op-badge--danger",
};

const fmt = (v: string | number) =>
  Number(v ?? 0).toLocaleString("en-US", { minimumFractionDigits: 2 });

export default function Dunning() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [tab, setTab] = useState<"runs" | "overdue">("overdue");

  const { data: runsData, isLoading: runsLoading } = useFinanceDunning();
  const runs = (runsData as DunningRun[] | undefined);

  const { data: summary, isLoading: summaryLoading } = useQuery<OverdueSummary>({
    queryKey: ["dunning-overdue"],
    queryFn: () => customFetch<OverdueSummary>("/api/finance/dunning/overdue-summary"),
  });

  const triggerRun = useMutation({
    mutationFn: () => customFetch<unknown>("/api/finance/dunning/run", { method: "POST" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: financeKeys.dunning() });
      qc.invalidateQueries({ queryKey: ["dunning-overdue"] });
    },
  });

  const sendRun = useMutation({
    mutationFn: (id: string) => customFetch<unknown>(`/api/finance/dunning/${id}/send`, { method: "POST" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: financeKeys.dunning() }),
  });

  const resolveRun = useMutation({
    mutationFn: (id: string) => customFetch<unknown>(`/api/finance/dunning/${id}/resolve`, { method: "POST" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: financeKeys.dunning() }),
  });

  const overdueColumns: Column<OverdueItem>[] = [
    { key: "invoiceNumber", header: "Invoice #", width: "130px" },
    { key: "daysOverdue", header: "Days Overdue", width: "120px", render: v => <span style={{ color: Number(v) > 60 ? "var(--op-danger)" : Number(v) > 30 ? "var(--op-warning)" : undefined, fontWeight: 600 }}>{String(v)} days</span> },
    { key: "amountDue", header: "Amount Due", width: "130px", render: (v, row) => `${fmt(v as string)} ${row.currency}` },
    { key: "dunningLevel", header: "Level", width: "130px", render: v => <span className={`op-badge ${LEVEL_BADGE[v as string] ?? "op-badge--neutral"}`}>{String(v).replace("_", " ")}</span> },
    { key: "dueDate", header: "Due Date", width: "110px", render: v => new Date(v as string).toLocaleDateString() },
  ];

  const runColumns: Column<DunningRun>[] = [
    { key: "customerInvoiceId", header: "Invoice ID", render: v => <code style={{ fontSize: 11 }}>{String(v).slice(0, 8)}…</code> },
    { key: "level", header: "Level", width: "130px", render: v => <span className={`op-badge ${LEVEL_BADGE[v as string] ?? "op-badge--neutral"}`}>{String(v).replace("_", " ")}</span> },
    { key: "status", header: "Status", width: "110px", render: v => <span className={`op-badge ${STATUS_BADGE[v as string] ?? "op-badge--neutral"}`}>{v as string}</span> },
    { key: "daysOverdue", header: "Days Overdue", width: "120px" },
    { key: "amountDue", header: "Amount Due", width: "120px", render: v => fmt(v as string) },
    { key: "sentAt", header: "Sent", width: "110px", render: v => v ? new Date(v as string).toLocaleDateString() : "—" },
    {
      key: "id", header: "Actions", width: "160px",
      render: (_v, row) => (
        <div style={{ display: "flex", gap: 4 }}>
          {row.status === "pending" && <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => sendRun.mutate(row.id)}>Mark Sent</button>}
          {(row.status === "pending" || row.status === "sent") && <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => resolveRun.mutate(row.id)}>Resolve</button>}
        </div>
      ),
    },
  ];

  return (
    <div className="op-page">
      <div className="op-page-header">
        <h1 className="op-page-title">{t("finance.dunning", "Dunning & Collections")}</h1>
        <button className="op-btn op-btn--primary op-btn--sm" onClick={() => triggerRun.mutate()} disabled={triggerRun.isPending}>
          {triggerRun.isPending ? "Running…" : "Run Dunning"}
        </button>
      </div>

      {summary && (
        <div className="op-stats-grid op-grid op-grid--3" style={{ marginBottom: 20 }}>
          <div className="op-stat-card op-card op-card--pad-md"><div className="op-stat-card__label">Overdue Invoices</div><div className="op-stat-card__value">{summary.totalCount}</div></div>
          <div className="op-stat-card op-card op-card--pad-md"><div className="op-stat-card__label">Total Overdue Amount</div><div className="op-stat-card__value" style={{ color: "var(--op-danger)" }}>{fmt(summary.totalAmount)}</div></div>
          <div className="op-stat-card op-card op-card--pad-md"><div className="op-stat-card__label">Active Dunning Runs</div><div className="op-stat-card__value">{(runs ?? []).filter(r => r.status === "pending" || r.status === "sent").length}</div></div>
        </div>
      )}

      <nav className="module-nav-slot" style={{ marginBottom: 20 }}>
        {[{ id: "overdue", label: "Overdue Invoices" }, { id: "runs", label: "Dunning Runs" }].map(t => (
          <button key={t.id} className={`module-nav-slot__tab${tab === t.id ? ' module-nav-slot__tab--active' : ''}`} onClick={() => setTab(t.id as "runs" | "overdue")}>{t.label}</button>
        ))}
      </nav>

      {tab === "overdue" && (
        <DataTable
          columns={overdueColumns}
          data={summary?.overdue ?? []}
          isLoading={summaryLoading}
          emptyMessage="No overdue invoices"
        />
      )}
      {tab === "runs" && (
        <DataTable
          columns={runColumns}
          data={runs ?? []}
          isLoading={runsLoading}
          emptyMessage="No dunning runs yet — click 'Run Dunning' to generate"
        />
      )}
    </div>
  );
}
