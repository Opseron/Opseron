import React, { useState, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import {
  useListAnalyticAccounts,
  getListAnalyticAccountsQueryKey,
  useCreateAnalyticAccount,
  useUpdateAnalyticAccount,
  useDeleteAnalyticAccount,
  customFetch,
} from "@workspace/api-client-react";
import type {
  AnalyticAccount,
  AnalyticAccountType,
} from "@workspace/api-client-react";
import { useQuery } from "@tanstack/react-query";
import { DataTable } from "@shared/components/data/DataTable";
import type { Column } from "@shared/components/data/DataTable";

// ─── Local types for endpoints that return void in the generated client ───────

interface AnalyticProfitLossRow {
  analyticAccountId: string;
  code: string;
  name: string;
  type: string;
  revenue: string;
  expenses: string;
  profit: string;
}

interface AnalyticAccountReportLine {
  lineId: string;
  entryNumber: string;
  accountCode: string;
  accountName: string;
  periodYear: number;
  periodMonth: number;
  debit: string;
  credit: string;
  description?: string | null;
}

interface AnalyticAccountReport {
  account: { id: string; code: string; name: string };
  summary: { totalDebit: string; totalCredit: string; netBalance: string };
  lines: AnalyticAccountReportLine[];
}

const ACCOUNT_TYPES: AnalyticAccountType[] = ["cost_center", "profit_center", "project"];

const typeBadge: Record<string, string> = {
  cost_center: "op-badge--primary",
  profit_center: "op-badge--success",
  project: "op-badge--warning",
};

function typeLabel(t: string) {
  return t.replace("_", " ");
}

// ─── Tree helpers ─────────────────────────────────────────────────────────────

interface TreeNode extends AnalyticAccount {
  children: TreeNode[];
  depth: number;
}

function buildTree(accounts: AnalyticAccount[]): TreeNode[] {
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

// ─── Account Form ─────────────────────────────────────────────────────────────

function AccountForm({
  initial,
  accounts,
  onSave,
  onCancel,
  isPending,
}: {
  initial?: Partial<AnalyticAccount>;
  accounts: AnalyticAccount[];
  onSave: (data: { code: string; name: string; type: AnalyticAccountType; parentId?: string; isActive: boolean }) => void;
  onCancel: () => void;
  isPending: boolean;
}) {
  const [form, setForm] = useState({
    code: initial?.code ?? "",
    name: initial?.name ?? "",
    type: (initial?.type ?? "cost_center") as AnalyticAccountType,
    parentId: initial?.parentId ?? "",
    isActive: initial?.isActive ?? true,
  });

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    onSave({
      code: form.code,
      name: form.name,
      type: form.type,
      parentId: form.parentId || undefined,
      isActive: form.isActive,
    });
  }

  const parentOptions = accounts.filter((a) => a.id !== initial?.id);

  return (
    <form className="op-section-card" onSubmit={handleSubmit}>
      <div style={{display:"flex",gap:"var(--op-space-3)",flexWrap:"wrap"}}>
        <div className="op-form-group">
          <label className="op-form-label">Code</label>
          <input
            className="op-input"
            value={form.code}
            onChange={(e) => setForm((f) => ({ ...f, code: e.target.value }))}
            placeholder="e.g. CC-001"
            required
          />
        </div>
        <div className="op-form-group" style={{ flex: 2 }}>
          <label className="op-form-label">Name</label>
          <input
            className="op-input"
            value={form.name}
            onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
            placeholder="e.g. Marketing Department"
            required
          />
        </div>
        <div className="op-form-group">
          <label className="op-form-label">Type</label>
          <select
            className="op-input"
            value={form.type}
            onChange={(e) => setForm((f) => ({ ...f, type: e.target.value as AnalyticAccountType }))}
          >
            {ACCOUNT_TYPES.map((t) => (
              <option key={t} value={t}>{typeLabel(t)}</option>
            ))}
          </select>
        </div>
        <div className="op-form-group">
          <label className="op-form-label">Parent Account</label>
          <select
            className="op-input"
            value={form.parentId}
            onChange={(e) => setForm((f) => ({ ...f, parentId: e.target.value }))}
          >
            <option value="">— None (root) —</option>
            {parentOptions.map((a) => (
              <option key={a.id} value={a.id}>{a.code} — {a.name}</option>
            ))}
          </select>
        </div>
        <div className="op-form-group" style={{ display: "flex", alignItems: "center", gap: 8, paddingTop: 24 }}>
          <input
            type="checkbox"
            id="isActive"
            checked={form.isActive}
            onChange={(e) => setForm((f) => ({ ...f, isActive: e.target.checked }))}
          />
          <label htmlFor="isActive" className="op-form-label" style={{ margin: 0 }}>Active</label>
        </div>
      </div>
      <div className="op-form-actions">
        <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={isPending}>
          {isPending ? "Saving…" : "Save"}
        </button>
        <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}

// ─── P&L Summary Table ────────────────────────────────────────────────────────

function ProfitLossTable({ rows }: { rows: AnalyticProfitLossRow[] }) {
  const sorted = [...rows].sort((a, b) => parseFloat(b.profit) - parseFloat(a.profit));

  const totalRevenue = rows.reduce((s, r) => s + parseFloat(r.revenue), 0);
  const totalExpenses = rows.reduce((s, r) => s + parseFloat(r.expenses), 0);
  const totalProfit = totalRevenue - totalExpenses;

  function fmt(v: string | number) {
    const n = typeof v === "string" ? parseFloat(v) : v;
    return n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function profitColor(v: string) {
    const n = parseFloat(v);
    if (n > 0) return "var(--op-success)";
    if (n < 0) return "var(--op-danger)";
    return undefined;
  }

  if (rows.length === 0) {
    return (
      <div className="op-empty-state" style={{ padding: "2rem", textAlign: "center", color: "var(--op-muted)" }}>
        No analytic accounts with posted journal lines found.
      </div>
    );
  }

  return (
    <div>
      <table className="op-data-table" style={{ width: "100%" }}>
        <thead>
          <tr>
            <th>Code</th>
            <th>Name</th>
            <th>Type</th>
            <th style={{ textAlign: "right" }}>Revenue</th>
            <th style={{ textAlign: "right" }}>Expenses</th>
            <th style={{ textAlign: "right" }}>Profit / Loss</th>
          </tr>
        </thead>
        <tbody>
          {sorted.map((row) => (
            <tr key={row.analyticAccountId}>
              <td><code style={{ fontSize: 12 }}>{row.code}</code></td>
              <td>{row.name}</td>
              <td><span className={`op-badge ${typeBadge[row.type] ?? "op-badge--neutral"}`}>{typeLabel(row.type)}</span></td>
              <td style={{ textAlign: "right" }}>${fmt(row.revenue)}</td>
              <td style={{ textAlign: "right" }}>${fmt(row.expenses)}</td>
              <td style={{ textAlign: "right", fontWeight: 600, color: profitColor(row.profit) }}>
                ${fmt(row.profit)}
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr style={{ fontWeight: 700, borderTop: "2px solid var(--op-border)" }}>
            <td colSpan={3}>Total</td>
            <td style={{ textAlign: "right" }}>${fmt(totalRevenue)}</td>
            <td style={{ textAlign: "right" }}>${fmt(totalExpenses)}</td>
            <td style={{ textAlign: "right", color: profitColor(String(totalProfit)) }}>
              ${fmt(totalProfit)}
            </td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

// ─── Account Detail Drawer ────────────────────────────────────────────────────

function AccountDetailPanel({ accountId, onClose }: { accountId: string; onClose: () => void }) {
  const { t } = useTranslation();
  const { data, isLoading } = useQuery<AnalyticAccountReport>({
    queryKey: [`/api/finance/analytic-accounts/${accountId}/report`],
    queryFn: () => customFetch<AnalyticAccountReport>(`/api/finance/analytic-accounts/${accountId}/report`),
    enabled: !!accountId,
  });

  return (
    <div
      className="op-section-card"
      style={{ marginTop: 16, padding: 20, border: "1px solid var(--op-border)" }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
        <h3 style={{ margin: 0, fontSize: 16 }}>
          {data?.account ? `${data.account.code} — ${data.account.name}` : "Account Report"}
        </h3>
        <button className="op-btn op-btn--ghost op-btn--xs" onClick={onClose}>{t("actions.close", "Close")}</button>
      </div>

      {isLoading && <div className="op-spinner" style={{ margin: "2rem auto" }} />}

      {data && (
        <>
          <div className="op-stats-grid op-grid op-grid--3" style={{ marginBottom: 16 }}>
            <div className="op-stat-card op-card op-card--pad-md">
              <div className="op-stat-card__label">Total Debit</div>
              <div className="op-stat-card__value">${parseFloat(data.summary.totalDebit).toLocaleString("en-US", { minimumFractionDigits: 2 })}</div>
            </div>
            <div className="op-stat-card op-card op-card--pad-md">
              <div className="op-stat-card__label">Total Credit</div>
              <div className="op-stat-card__value">${parseFloat(data.summary.totalCredit).toLocaleString("en-US", { minimumFractionDigits: 2 })}</div>
            </div>
            <div className="op-stat-card op-card op-card--pad-md">
              <div className="op-stat-card__label">Net Balance</div>
              <div
                className="op-stat-card__value"
                style={{ color: parseFloat(data.summary.netBalance) < 0 ? "var(--op-danger)" : undefined }}
              >
                ${parseFloat(data.summary.netBalance).toLocaleString("en-US", { minimumFractionDigits: 2 })}
              </div>
            </div>
          </div>

          {data.lines.length === 0 ? (
            <p style={{ color: "var(--op-muted)", fontSize: 13 }}>No posted journal lines tagged to this account.</p>
          ) : (
            <table className="op-data-table" style={{ width: "100%", fontSize: 13 }}>
              <thead>
                <tr>
                  <th>Entry #</th>
                  <th>Account</th>
                  <th>Period</th>
                  <th style={{ textAlign: "right" }}>Debit</th>
                  <th style={{ textAlign: "right" }}>Credit</th>
                  <th>Description</th>
                </tr>
              </thead>
              <tbody>
                {data.lines.map((l: AnalyticAccountReportLine) => (
                  <tr key={l.lineId}>
                    <td><code style={{ fontSize: 11 }}>{l.entryNumber}</code></td>
                    <td>{l.accountCode} — {l.accountName}</td>
                    <td>{l.periodYear}/{String(l.periodMonth).padStart(2, "0")}</td>
                    <td style={{ textAlign: "right" }}>{parseFloat(l.debit) > 0 ? `$${parseFloat(l.debit).toFixed(2)}` : "—"}</td>
                    <td style={{ textAlign: "right" }}>{parseFloat(l.credit) > 0 ? `$${parseFloat(l.credit).toFixed(2)}` : "—"}</td>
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

export default function AnalyticAccounts() {
  const { t } = useTranslation();
  const qc = useQueryClient();

  const { data: rawAccounts, isLoading } = useListAnalyticAccounts();
  const { data: plData, isLoading: plLoading } = useQuery<AnalyticProfitLossRow[]>({
    queryKey: [`/api/finance/analytic-accounts/profit-loss`],
    queryFn: () => customFetch<AnalyticProfitLossRow[]>(`/api/finance/analytic-accounts/profit-loss`),
  });

  const createAccount = useCreateAnalyticAccount({
    mutation: { onSuccess: () => qc.invalidateQueries({ queryKey: getListAnalyticAccountsQueryKey() }) },
  });
  const updateAccount = useUpdateAnalyticAccount({
    mutation: { onSuccess: () => qc.invalidateQueries({ queryKey: getListAnalyticAccountsQueryKey() }) },
  });
  const deleteAccount = useDeleteAnalyticAccount({
    mutation: { onSuccess: () => qc.invalidateQueries({ queryKey: getListAnalyticAccountsQueryKey() }) },
  });

  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<AnalyticAccount | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"tree" | "pl">("tree");

  const accounts = useMemo(
    () => Array.isArray(rawAccounts) ? rawAccounts as AnalyticAccount[] : [],
    [rawAccounts]
  );
  const plRows = plData ?? [];

  const treeNodes = useMemo(() => buildTree(accounts), [accounts]);
  const flatNodes = useMemo(() => flattenTree(treeNodes), [treeNodes]);

  const activeCount = accounts.filter((a) => a.isActive).length;

  const columns: Column<TreeNode>[] = [
    {
      key: "code",
      header: "Code",
      width: "120px",
      render: (v, row) => (
        <span style={{ paddingLeft: row.depth * 20 }}>
          {row.depth > 0 && <span style={{ color: "var(--op-muted)", marginRight: 4 }}>└</span>}
          <code style={{ fontSize: 12 }}>{v as string}</code>
        </span>
      ),
    },
    { key: "name", header: "Name" },
    {
      key: "type",
      header: "Type",
      width: "130px",
      render: (v) => (
        <span className={`op-badge ${typeBadge[v as string] ?? "op-badge--neutral"}`}>
          {typeLabel(v as string)}
        </span>
      ),
    },
    {
      key: "isActive",
      header: "Status",
      width: "90px",
      render: (v) => (
        <span className={`op-badge ${v ? "op-badge--success" : "op-badge--neutral"}`}>
          {v ? "Active" : "Inactive"}
        </span>
      ),
    },
    {
      key: "id",
      header: "Actions",
      width: "160px",
      render: (_, row) => (
        <div style={{ display: "flex", gap: 4 }}>
          <button
            className="op-btn op-btn--ghost op-btn--xs"
            onClick={() => setSelectedId(selectedId === row.id ? null : row.id)}
          >
            {selectedId === row.id ? "Hide" : "Report"}
          </button>
          <button
            className="op-btn op-btn--ghost op-btn--xs"
            onClick={() => { setEditing(row); setShowForm(false); }}
          >
            Edit
          </button>
          <button
            className="op-btn op-btn--ghost op-btn--xs"
            style={{ color: "var(--op-danger)" }}
            onClick={() => deleteAccount.mutate({ id: row.id })}
            disabled={deleteAccount.isPending}
          >
            Delete
          </button>
        </div>
      ),
    },
  ];

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">{t("finance.analyticAccounts", "Analytic Accounts")}</h1>
          <p className="op-page-subtitle">Cost centers, profit centers, and project accounts for management reporting</p>
        </div>
        <button
          className="op-btn op-btn--primary op-btn--sm"
          onClick={() => { setShowForm(!showForm); setEditing(null); }}
        >
          + New Account
        </button>
      </div>

      <div className="op-stats-grid op-grid op-grid--4">
        <div className="op-stat-card op-card op-card--pad-md">
          <div className="op-stat-card__label">Total Accounts</div>
          <div className="op-stat-card__value">{accounts.length}</div>
          <div style={{ fontSize: "0.75rem", color: "var(--op-muted)", marginTop: 2 }}>{activeCount} active</div>
        </div>
        <div className="op-stat-card op-card op-card--pad-md">
          <div className="op-stat-card__label">Cost Centers</div>
          <div className="op-stat-card__value">{accounts.filter((a) => a.type === "cost_center").length}</div>
        </div>
        <div className="op-stat-card op-card op-card--pad-md">
          <div className="op-stat-card__label">Profit Centers</div>
          <div className="op-stat-card__value">{accounts.filter((a) => a.type === "profit_center").length}</div>
        </div>
        <div className="op-stat-card op-card op-card--pad-md">
          <div className="op-stat-card__label">Projects</div>
          <div className="op-stat-card__value">{accounts.filter((a) => a.type === "project").length}</div>
        </div>
      </div>

      {showForm && !editing && (
        <AccountForm
          accounts={accounts}
          onSave={(data) =>
            createAccount.mutate({ data }, { onSuccess: () => setShowForm(false) })
          }
          onCancel={() => setShowForm(false)}
          isPending={createAccount.isPending}
        />
      )}

      {editing && (
        <AccountForm
          initial={editing}
          accounts={accounts}
          onSave={(data) =>
            updateAccount.mutate(
              { id: editing.id, data },
              { onSuccess: () => setEditing(null) }
            )
          }
          onCancel={() => setEditing(null)}
          isPending={updateAccount.isPending}
        />
      )}

      {/* Tabs */}
      <nav className="module-nav-slot" style={{ marginBottom: 16, marginTop: 8 }}>
        {(["tree", "pl"] as const).map((tab) => (
          <button
            key={tab}
            className={`module-nav-slot__tab${activeTab === tab ? ' module-nav-slot__tab--active' : ''}`}
            onClick={() => setActiveTab(tab)}
          >
            {tab === "tree" ? "Account Tree" : "P&L Summary"}
          </button>
        ))}
      </nav>

      {activeTab === "tree" && (
        <>
          <DataTable<TreeNode>
            columns={columns}
            data={flatNodes}
            loading={isLoading}
            emptyMessage="No analytic accounts configured. Add one to get started."
          />
          {selectedId && (
            <AccountDetailPanel
              accountId={selectedId}
              onClose={() => setSelectedId(null)}
            />
          )}
        </>
      )}

      {activeTab === "pl" && (
        <div>
          {plLoading ? (
            <div className="op-spinner" style={{ margin: "4rem auto" }} />
          ) : (
            <ProfitLossTable rows={plRows} />
          )}
        </div>
      )}
    </div>
  );
}

