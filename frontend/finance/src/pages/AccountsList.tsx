import React, { useState, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useQueryClient, useQuery, useMutation } from "@tanstack/react-query";
import {
  useListFinanceAccounts,
  useCreateFinanceAccount,
  getListFinanceAccountsQueryKey,
  customFetch,
} from "@workspace/api-client-react";
import type { FinanceAccount, CreateFinanceAccountRequestType } from "@workspace/api-client-react";
import { DataTable } from "@shared/components/data/DataTable";
import type { Column } from "@shared/components/data/DataTable";
import { ListPageLayout } from "@shared/components/ListPageLayout";

// ─── Types ────────────────────────────────────────────────────────────────────

interface AccountWithLines extends FinanceAccount {
  recentLines?: {
    lineId: string;
    entryNumber: string;
    status: string;
    periodYear: number;
    periodMonth: number;
    debit: string;
    credit: string;
    description: string | null;
    postedAt: string | null;
  }[];
}

interface TreeNode extends FinanceAccount {
  children: TreeNode[];
  depth: number;
}

// ─── Tree helpers ─────────────────────────────────────────────────────────────

function buildTree(accounts: FinanceAccount[]): TreeNode[] {
  const map = new Map<string, TreeNode>();
  accounts.forEach((a) => map.set(a.id, { ...a, children: [], depth: 0 }));
  const roots: TreeNode[] = [];
  map.forEach((node) => {
    if (node.parentId && map.has(node.parentId)) {
      map.get(node.parentId)!.children.push(node);
    } else {
      roots.push(node);
    }
  });
  function setDepth(nodes: TreeNode[], depth: number) {
    nodes.forEach((n) => { n.depth = depth; setDepth(n.children, depth + 1); });
  }
  setDepth(roots, 0);
  return roots;
}

function flattenTree(nodes: TreeNode[]): TreeNode[] {
  const result: TreeNode[] = [];
  function walk(list: TreeNode[]) {
    list.forEach((n) => { result.push(n); walk(n.children); });
  }
  walk(nodes);
  return result;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const ACCOUNT_TYPES: CreateFinanceAccountRequestType[] = ["asset", "liability", "equity", "revenue", "expense"];

const TYPE_BADGE: Record<string, string> = {
  asset: "op-badge--primary",
  liability: "op-badge--warning",
  equity: "op-badge--success",
  revenue: "op-badge--success",
  expense: "op-badge--neutral",
};

function fmt(v: string | number | null | undefined) {
  const n = typeof v === "string" ? parseFloat(v) : (v ?? 0);
  return n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// ─── Account Form ─────────────────────────────────────────────────────────────

function AccountForm({
  initial,
  accounts,
  onSave,
  onCancel,
  isPending,
}: {
  initial?: Partial<FinanceAccount>;
  accounts: FinanceAccount[];
  onSave: (data: { code: string; name: string; type: CreateFinanceAccountRequestType; parentId?: string; isActive: boolean }) => void;
  onCancel: () => void;
  isPending: boolean;
}) {
  const [form, setForm] = useState({
    code: initial?.code ?? "",
    name: initial?.name ?? "",
    type: (initial?.type ?? "asset") as CreateFinanceAccountRequestType,
    parentId: initial?.parentId ?? "",
    isActive: initial?.isActive ?? true,
  });

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    onSave({ code: form.code, name: form.name, type: form.type, parentId: form.parentId || undefined, isActive: form.isActive });
  }

  const parentOptions = accounts.filter((a) => a.id !== initial?.id);

  return (
    <form className="op-section-card" onSubmit={handleSubmit}>
      <div style={{display:"flex",gap:"var(--op-space-3)",flexWrap:"wrap"}}>
        <div className="op-form-group">
          <label className="op-form-label">Code</label>
          <input className="op-input" value={form.code} onChange={(e) => setForm((f) => ({ ...f, code: e.target.value }))} placeholder="e.g. 1100" required />
        </div>
        <div className="op-form-group" style={{ flex: 2 }}>
          <label className="op-form-label">Name</label>
          <input className="op-input" value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} placeholder="e.g. Cash and Cash Equivalents" required />
        </div>
        <div className="op-form-group">
          <label className="op-form-label">Type</label>
          <select className="op-input" value={form.type} onChange={(e) => setForm((f) => ({ ...f, type: e.target.value as CreateFinanceAccountRequestType }))}>
            {ACCOUNT_TYPES.map((t) => <option key={t} value={t}>{t.charAt(0).toUpperCase() + t.slice(1)}</option>)}
          </select>
        </div>
        <div className="op-form-group">
          <label className="op-form-label">Parent Account</label>
          <select className="op-input" value={form.parentId} onChange={(e) => setForm((f) => ({ ...f, parentId: e.target.value }))}>
            <option value="">— None (root) —</option>
            {parentOptions.map((a) => <option key={a.id} value={a.id}>{a.code} — {a.name}</option>)}
          </select>
        </div>
        <div className="op-form-group" style={{ display: "flex", alignItems: "center", gap: 8, paddingTop: 24 }}>
          <input type="checkbox" id="isActive" checked={form.isActive} onChange={(e) => setForm((f) => ({ ...f, isActive: e.target.checked }))} />
          <label htmlFor="isActive" className="op-form-label" style={{ margin: 0 }}>Active</label>
        </div>
      </div>
      <div className="op-form-actions">
        <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={isPending}>{isPending ? "Saving…" : "Save"}</button>
        <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}

// ─── Account Detail Panel ─────────────────────────────────────────────────────

function AccountDetailPanel({ accountId, onClose }: { accountId: string; onClose: () => void }) {
  const { t } = useTranslation();
  const { data, isLoading } = useQuery<AccountWithLines>({
    queryKey: ["finance-account-detail", accountId],
    queryFn: () => customFetch<AccountWithLines>(`/api/finance/accounts/${accountId}`),
    enabled: !!accountId,
  });

  return (
    <div className="op-section-card" style={{ marginTop: 12, padding: 20, border: "1px solid var(--op-border)" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
        <h3 style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>
          {data ? `${data.code} — ${data.name}` : "Account Detail"}
        </h3>
        <button className="op-btn op-btn--ghost op-btn--xs" onClick={onClose}>{t("actions.close", "Close")}</button>
      </div>

      {isLoading && <div className="op-spinner" style={{ margin: "2rem auto" }} />}

      {data && (
        <>
          <div className="op-stats-grid op-grid op-grid--3" style={{ marginBottom: 16 }}>
            <div className="op-stat-card op-card op-card--pad-md">
              <div className="op-stat-card__label">Running Balance</div>
              <div className="op-stat-card__value" style={{ color: parseFloat(data.runningBalance ?? "0") < 0 ? "var(--op-danger)" : undefined }}>
                ${fmt(data.runningBalance)}
              </div>
            </div>
            <div className="op-stat-card op-card op-card--pad-md">
              <div className="op-stat-card__label">Type</div>
              <div style={{ marginTop: 4 }}><span className={`op-badge ${TYPE_BADGE[data.type] ?? "op-badge--neutral"}`}>{data.type}</span></div>
            </div>
            <div className="op-stat-card op-card op-card--pad-md">
              <div className="op-stat-card__label">Status</div>
              <div style={{ marginTop: 4 }}><span className={`op-badge ${data.isActive ? "op-badge--success" : "op-badge--neutral"}`}>{data.isActive ? "Active" : "Inactive"}</span></div>
            </div>
          </div>

          <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 8 }}>Recent Journal Lines</div>
          {!data.recentLines || data.recentLines.length === 0 ? (
            <p style={{ color: "var(--op-muted)", fontSize: 13 }}>No journal lines for this account.</p>
          ) : (
            <table className="op-data-table" style={{ width: "100%", fontSize: 13 }}>
              <thead>
                <tr>
                  <th>Entry #</th>
                  <th>Period</th>
                  <th>Status</th>
                  <th style={{ textAlign: "right" }}>Debit</th>
                  <th style={{ textAlign: "right" }}>Credit</th>
                  <th>Description</th>
                </tr>
              </thead>
              <tbody>
                {data.recentLines.map((l) => (
                  <tr key={l.lineId}>
                    <td><code style={{ fontSize: 11 }}>{l.entryNumber}</code></td>
                    <td>{l.periodYear}/{String(l.periodMonth).padStart(2, "0")}</td>
                    <td><span className={`op-badge ${l.status === "posted" ? "op-badge--success" : l.status === "voided" ? "op-badge--neutral" : "op-badge--warning"}`}>{l.status}</span></td>
                    <td style={{ textAlign: "right" }}>{parseFloat(l.debit) > 0 ? fmt(l.debit) : "—"}</td>
                    <td style={{ textAlign: "right" }}>{parseFloat(l.credit) > 0 ? fmt(l.credit) : "—"}</td>
                    <td style={{ color: "var(--op-muted)", fontSize: 12 }}>{l.description ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </>
      )}
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function AccountsList() {
  const { t } = useTranslation();
  const qc = useQueryClient();

  const { data: rawAccounts, isLoading } = useListFinanceAccounts();
  const createAccount = useCreateFinanceAccount({
    mutation: { onSuccess: () => qc.invalidateQueries({ queryKey: getListFinanceAccountsQueryKey() }) },
  });

  const updateAccount = useMutation({
    mutationFn: ({ id, data }: { id: string; data: Partial<FinanceAccount> }) =>
      customFetch(`/api/finance/accounts/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: getListFinanceAccountsQueryKey() }),
  });

  const deactivateAccount = useMutation({
    mutationFn: (id: string) =>
      customFetch(`/api/finance/accounts/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: getListFinanceAccountsQueryKey() }),
  });

  const accounts = useMemo(() => Array.isArray(rawAccounts) ? rawAccounts as FinanceAccount[] : [], [rawAccounts]);
  const treeNodes = useMemo(() => buildTree(accounts), [accounts]);
  const flatNodes = useMemo(() => flattenTree(treeNodes), [treeNodes]);

  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<FinanceAccount | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [filterType, setFilterType] = useState<string>("");
  const [filterActive, setFilterActive] = useState<string>("active");
  const [searchQuery, setSearchQuery] = useState("");

  const filtered = useMemo(() => {
    return flatNodes.filter((a) => {
      if (filterType && a.type !== filterType) return false;
      if (filterActive === "active" && !a.isActive) return false;
      if (filterActive === "inactive" && a.isActive) return false;
      if (searchQuery) {
        const q = searchQuery.toLowerCase();
        if (!a.code.toLowerCase().includes(q) && !a.name.toLowerCase().includes(q)) return false;
      }
      return true;
    });
  }, [flatNodes, filterType, filterActive, searchQuery]);

  // Summary stats
  const totalAssets = accounts.filter((a) => a.type === "asset" && a.isActive).reduce((s, a) => s + parseFloat(a.runningBalance ?? "0"), 0);
  const totalLiabilities = accounts.filter((a) => a.type === "liability" && a.isActive).reduce((s, a) => s + parseFloat(a.runningBalance ?? "0"), 0);
  const totalEquity = accounts.filter((a) => a.type === "equity" && a.isActive).reduce((s, a) => s + parseFloat(a.runningBalance ?? "0"), 0);

  const columns: Column<TreeNode>[] = [
    {
      key: "code",
      header: t("finance.accountCode", "Code"),
      width: "110px",
      render: (v, row) => (
        <span style={{ paddingLeft: row.depth * 18 }}>
          {row.depth > 0 && <span style={{ color: "var(--op-muted)", marginRight: 4 }}>└</span>}
          <code style={{ fontSize: 12 }}>{v as string}</code>
        </span>
      ),
    },
    { key: "name", header: t("common.name", "Name") },
    {
      key: "type",
      header: t("common.type", "Type"),
      width: "110px",
      render: (v) => <span className={`op-badge ${TYPE_BADGE[v as string] ?? "op-badge--neutral"}`}>{v as string}</span>,
    },
    {
      key: "runningBalance",
      header: t("finance.balance", "Balance"),
      width: "140px",
      render: (v) => (
        <span style={{ fontVariantNumeric: "tabular-nums", color: parseFloat(v as string) < 0 ? "var(--op-danger)" : undefined }}>
          ${fmt(v as string)}
        </span>
      ),
    },
    {
      key: "isActive",
      header: t("common.status", "Status"),
      width: "90px",
      render: (v) => <span className={`op-badge ${v ? "op-badge--success" : "op-badge--neutral"}`}>{v ? "Active" : "Inactive"}</span>,
    },
    {
      key: "id",
      header: t("common.actions", "Actions"),
      width: "170px",
      render: (_, row) => (
        <div style={{ display: "flex", gap: 4 }}>
          <button className="op-btn op-btn--ghost op-btn--xs" onClick={() => setSelectedId(selectedId === row.id ? null : row.id)}>
            {selectedId === row.id ? "Hide" : "Detail"}
          </button>
          <button className="op-btn op-btn--ghost op-btn--xs" onClick={() => { setEditing(row); setShowForm(false); }}>Edit</button>
          {row.isActive && (
            <button
              className="op-btn op-btn--ghost op-btn--xs"
              style={{ color: "var(--op-danger)" }}
              onClick={() => { if (confirm(`Deactivate "${row.name}"?`)) deactivateAccount.mutate(row.id); }}
              disabled={deactivateAccount.isPending}
            >
              Deactivate
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <ListPageLayout
      title={t("finance.chartOfAccounts", "Chart of Accounts")}
      subtitle="Manage your account hierarchy for double-entry bookkeeping"
      onCreateNew={() => { setShowForm(!showForm); setEditing(null); }}
      createButtonLabel={t("finance.newAccount", "New Account")}
      searchValue={searchQuery}
      onSearchChange={setSearchQuery}
      searchPlaceholder="Search by code or name…"
      isLoading={isLoading}
      showEmptyState={filtered.length === 0 && !isLoading}
      emptyState={{
        title: "No accounts found",
        description: "Create your first account to get started with double-entry bookkeeping",
      }}
    >
      {/* Stats */}
      <div className="op-stats-grid op-grid op-grid--4">
        {[
          { label: "Total Accounts", value: accounts.length, sub: `${accounts.filter(a => a.isActive).length} active`, color: "var(--op-accent)" },
          { label: "Total Assets", value: `$${fmt(totalAssets)}`, color: "var(--op-success)" },
          { label: "Total Liabilities", value: `$${fmt(totalLiabilities)}`, color: "var(--op-danger)" },
          { label: "Total Equity", value: `$${fmt(totalEquity)}`, color: "var(--op-chart-3)" },
        ].map(s => (
          <div className="op-stat-card op-card op-card--pad-md" key={s.label} style={{ borderLeft: `3px solid ${s.color}` }}>
            <div className="op-stat-card__label">{s.label}</div>
            <div className="op-stat-card__value">{s.value}</div>
            {s.sub && <div style={{ fontSize: "0.75rem", color: "var(--op-muted)", marginTop: 2 }}>{s.sub}</div>}
          </div>
        ))}
      </div>

      {/* Filters */}
      <div className="op-filter-bar" style={{ padding: "0.75rem 1rem", borderBottom: "1px solid var(--op-border)" }}>
        <select
          className="op-input"
          style={{ height: "1.75rem", fontSize: "0.75rem" }}
          value={filterType} onChange={e => setFilterType(e.target.value)}
        >
          <option value="">All Types</option>
          {ACCOUNT_TYPES.map(t => <option key={t} value={t}>{t.charAt(0).toUpperCase() + t.slice(1)}</option>)}
        </select>
        <select
          className="op-input"
          style={{ height: "1.75rem", fontSize: "0.75rem" }}
          value={filterActive} onChange={e => setFilterActive(e.target.value)}
        >
          <option value="">All Statuses</option>
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
        </select>
      </div>

      {/* Forms */}
      {showForm && !editing && (
        <div style={{ padding: "1rem", borderBottom: "1px solid var(--op-border)" }}>
          <AccountForm
            accounts={accounts}
            onSave={(data) => createAccount.mutate({ data }, { onSuccess: () => setShowForm(false) })}
            onCancel={() => setShowForm(false)}
            isPending={createAccount.isPending}
          />
        </div>
      )}
      {editing && (
        <div style={{ padding: "1rem", borderBottom: "1px solid var(--op-border)" }}>
          <AccountForm
            initial={editing}
            accounts={accounts}
            onSave={(data) => updateAccount.mutate({ id: editing.id, data }, { onSuccess: () => setEditing(null) })}
            onCancel={() => setEditing(null)}
            isPending={updateAccount.isPending}
          />
        </div>
      )}

      {/* Table */}
      <DataTable<TreeNode>
        columns={columns}
        data={filtered}
        loading={isLoading}
        emptyMessage="No accounts match your filters."
      />

      {selectedId && (
        <div style={{ padding: "1rem", borderTop: "1px solid var(--op-border)" }}>
          <AccountDetailPanel accountId={selectedId} onClose={() => setSelectedId(null)} />
        </div>
      )}
    </ListPageLayout>
  );
}

