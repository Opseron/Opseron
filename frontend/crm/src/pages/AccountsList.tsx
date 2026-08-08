import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useLocation } from "react-router-dom";
import { useQueryClient, useQuery } from "@tanstack/react-query";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useForm } from "react-hook-form";
import {
  useListCrmAccounts,
  getListCrmAccountsQueryKey,
  useCreateCrmAccount,
} from "@workspace/api-client-react";
import type { CrmAccount } from "@workspace/api-client-react";
import { useBulkDeleteCrmAccounts } from "../hooks";
import { DataTable } from "@shared/components/data/DataTable";
import type { Column } from "@shared/components/data/DataTable";
import { Building2 } from "lucide-react";
import SidePanel from "@shared/components/SidePanel";
import { ListPageLayout } from "@shared/components/ListPageLayout";
import { Pagination } from "@shared/components/Pagination";
import { CsvImportPanel } from "../components/CsvImportPanel";

// ── Zod schema ─────────────────────────────────────────────────────────────────

const AccountSchema = z.object({
  companyName: z.string().min(1, "Company name is required"),
  industry: z.string().optional(),
  sizeTier: z.string().optional(),
  website: z.string().url("Invalid URL").optional().or(z.literal("")),
  billingAddress: z.string().optional(),
});

type AccountFormValues = z.infer<typeof AccountSchema>;

const EMPTY_FORM: AccountFormValues = {
  companyName: "",
  industry: "",
  sizeTier: "",
  website: "",
  billingAddress: "",
};

// ── Health Score Badge ─────────────────────────────────────────────────────────

interface HealthScore {
  healthScore: number;
  churnRisk: string;
}

function HealthScoreBadge({ accountId }: { accountId: string }) {
  const tenantId = localStorage.getItem("tenantId") ?? undefined;
  const { data, isLoading } = useQuery<HealthScore>({
    queryKey: ["health-score", accountId],
    queryFn: async () => {
      const headers: Record<string, string> = {};
      if (tenantId) headers["x-tenant-id"] = tenantId;
      const res = await fetch(`/api/crm/accounts/${accountId}/health-score`, { headers });
      if (res.status === 404) throw new Error("not_found");
      if (!res.ok) throw new Error("fetch_error");
      return res.json() as Promise<HealthScore>;
    },
    enabled: !!accountId,
    retry: false,
  });

  if (isLoading || !data) return <span style={{ color: "var(--op-muted)" }}>—</span>;

  const score = data.healthScore;
  const bg = score >= 70 ? "var(--op-success-bg)" : score >= 40 ? "var(--op-warning-bg)" : "var(--op-danger-bg)";
  const color = score >= 70 ? "var(--op-success)" : score >= 40 ? "var(--op-badge-amber)" : "var(--op-danger)";
  const label = score >= 70 ? "Healthy" : score >= 40 ? "At Risk" : "Critical";

  return (
    <span style={{
      display: "inline-flex", alignItems: "center", gap: "0.25rem",
      padding: "0.2rem 0.6rem", borderRadius: "9999px",
      background: bg, color, fontSize: "0.75rem", fontWeight: 600,
    }}>
      {score} · {label}
    </span>
  );
}

// ── Main Component ─────────────────────────────────────────────────────────────

export default function AccountsList() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();

  const { data: accounts, isLoading, refetch } = useListCrmAccounts();
  const createAccount = useCreateCrmAccount({
    onSuccess: () => qc.invalidateQueries({ queryKey: getListCrmAccountsQueryKey() }),
  });
  const bulkDeleteAccounts = useBulkDeleteCrmAccounts();

  const [showForm, setShowForm] = useState(false);
  const [search, setSearch] = useState("");
  const [selectedAccountId, setSelectedAccountId] = useState<string | null>(null);
  const [showImport, setShowImport] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [selectedRows, setSelectedRows] = useState<Set<string>>(new Set());

  const isNewAccountPath = /\/accounts\/new\/?$/.test(location.pathname);
  React.useLayoutEffect(() => {
    setShowForm(/\/accounts\/new\/?$/.test(location.pathname));
  }, [location.pathname]);

  const form = useForm<AccountFormValues>({
    resolver: zodResolver(AccountSchema as unknown as Parameters<typeof zodResolver>[0]),
    defaultValues: EMPTY_FORM,
    mode: "onChange",
  });

  const list = (
    Array.isArray(accounts)
      ? accounts
      : ((accounts as { items?: CrmAccount[] } | undefined)?.items ?? [])
  ) as CrmAccount[];

  const filtered = list.filter(a => {
    const q = search.toLowerCase();
    return !q || a.companyName?.toLowerCase().includes(q) || a.industry?.toLowerCase().includes(q);
  });

  const paginatedData = filtered.slice((page - 1) * pageSize, page * pageSize);

  // ── Handlers ──────────────────────────────────────────────────────────────

  const handleSelectAll = (checked: boolean) => {
    setSelectedRows(checked ? new Set(paginatedData.map(a => a.id)) : new Set());
  };

  const handleSelectRow = (id: string, checked: boolean) => {
    const next = new Set(selectedRows);
    if (checked) next.add(id); else next.delete(id);
    setSelectedRows(next);
  };

  const handleBulkDelete = () => {
    if (!confirm(`Delete ${selectedRows.size} account(s)?`)) return;
    bulkDeleteAccounts.mutate(Array.from(selectedRows), {
      onSuccess: () => setSelectedRows(new Set()),
    });
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void form.handleSubmit(async (data) => {
      createAccount.mutate(
        { data },
        { onSuccess: () => { setShowForm(false); form.reset(EMPTY_FORM); } },
      );
    })(e);
  };

  // ── Columns ───────────────────────────────────────────────────────────────

  const columns: Column<CrmAccount>[] = [
    {
      key: "select",
      header: "",
      width: "40px",
      render: (_, row) => (
        <input
          type="checkbox"
          checked={selectedRows.has(row.id)}
          onChange={e => handleSelectRow(row.id, e.target.checked)}
          onClick={e => e.stopPropagation()}
          aria-label={`Select ${row.companyName}`}
        />
      ),
    },
    { key: "companyName", header: t("common.company", "Company") },
    { key: "industry",    header: t("common.industry", "Industry"),  width: "140px" },
    { key: "sizeTier",    header: t("crm.sizeTier", "Size"),         width: "100px" },
    { key: "website",     header: t("common.website", "Website") },
    {
      key: "segments",
      header: t("crm.segments", "Segments"),
      render: (v) => {
        const segs = v as string[] | undefined;
        if (!segs?.length) return <span style={{ color: "var(--op-muted)" }}>—</span>;
        return (
          <div style={{ display: "flex", gap: "0.25rem", flexWrap: "wrap" }}>
            {segs.map(s => <span key={s} className="op-badge">{s}</span>)}
          </div>
        );
      },
    },
    {
      key: "id" as keyof CrmAccount,
      header: t("crm.health", "Health"),
      width: "130px",
      render: (_, row) => <HealthScoreBadge accountId={row.id} />,
    },
    {
      key: "id",
      header: t("table.actions", "Actions"),
      width: "160px",
      render: (_, row) => (
        <div style={{ display: "flex", gap: "0.5rem" }}>
          <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => setSelectedAccountId(row.id)}>
            {t("actions.viewDetails", "View")}
          </button>
          <button className="op-btn op-btn--ghost op-btn--sm" onClick={e => { e.stopPropagation(); navigate(`/crm/accounts/${row.id}`); }}>
            {t("actions.fullPage", "Open")}
          </button>
        </div>
      ),
    },
  ];

  // ── Render ────────────────────────────────────────────────────────────────

  const selectedAccount = list.find(a => a.id === selectedAccountId) ?? null;

  return (
    <ListPageLayout
      title={t("crm.accounts", "Accounts")}
      subtitle={t("crm.accountsSubtitle", "Manage your customer accounts")}
      icon={Building2}
      onCreateNew={() => setShowForm(v => !v)}
      createButtonLabel={t("crm.newAccount", "New Account")}
      additionalActions={
        <button className="op-btn op-btn--primary op-btn--sm" style={{ background: "var(--op-gray-100)", color: "var(--op-secondary)", border: "1px solid var(--op-border)" }} onClick={() => setShowImport(true)}>
          ↑ {t("crm.importCsv", "Import CSV")}
        </button>
      }
      actions={selectedRows.size > 0 && (
        <button className="op-btn op-btn--danger" onClick={handleBulkDelete}>
          Delete {selectedRows.size} selected
        </button>
      )}
      searchValue={search}
      onSearchChange={v => { setSearch(v); setPage(1); }}
      searchPlaceholder={t("crm.searchAccounts", "Search accounts…")}
      isLoading={isLoading}
      showEmptyState={list.length === 0 && !showForm}
      emptyState={{
        icon: Building2,
        title: t("crm.noAccounts", "No accounts found"),
        description: t("crm.noAccountsDesc", "Add your first account to get started"),
        actions: (
          <button className="op-btn op-btn--primary op-btn--sm" onClick={() => setShowForm(true)}>
            + {t("crm.newAccount", "New Account")}
          </button>
        ),
      }}
    >
      {/* Create form */}
      {showForm && (
        <form style={{ padding: "1rem", borderBottom: "1px solid var(--op-border)" }} onSubmit={handleFormSubmit}>
          <div className="op-grid--2" style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: "1rem" }}>
            <div>
              <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 600, color: "var(--op-text)", marginBottom: "0.25rem" }}>
                {t("common.company", "Company Name")} *
              </label>
              <input
                style={{ width: "100%", height: "2rem", border: `1px solid ${form.formState.errors.companyName ? "var(--op-danger)" : "var(--op-border)"}`, borderRadius: "4px", padding: "0 0.5rem", fontSize: "0.8125rem", boxSizing: "border-box" }}
                {...form.register("companyName")}
              />
              {form.formState.errors.companyName && (
                <span style={{ fontSize: "0.7rem", color: "var(--op-danger)" }}>{form.formState.errors.companyName.message}</span>
              )}
            </div>
            <div>
              <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 600, color: "var(--op-text)", marginBottom: "0.25rem" }}>
                {t("common.industry", "Industry")}
              </label>
              <input
                style={{ width: "100%", height: "2rem", border: "1px solid var(--op-border)", borderRadius: "4px", padding: "0 0.5rem", fontSize: "0.8125rem", boxSizing: "border-box" }}
                {...form.register("industry")}
              />
            </div>
            <div>
              <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 600, color: "var(--op-text)", marginBottom: "0.25rem" }}>
                {t("crm.sizeTier", "Size Tier")}
              </label>
              <select
                style={{ width: "100%", height: "2rem", border: "1px solid var(--op-border)", borderRadius: "4px", padding: "0 0.5rem", fontSize: "0.8125rem", boxSizing: "border-box" }}
                {...form.register("sizeTier")}
              >
                <option value="">{t("form.selectPlaceholder", "Select…")}</option>
                <option value="small">{t("crm.small", "Small")}</option>
                <option value="mid_market">{t("crm.midMarket", "Mid-Market")}</option>
                <option value="enterprise">{t("crm.enterprise", "Enterprise")}</option>
              </select>
            </div>
            <div>
              <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 600, color: "var(--op-text)", marginBottom: "0.25rem" }}>
                {t("common.website", "Website")}
              </label>
              <input
                style={{ width: "100%", height: "2rem", border: `1px solid ${form.formState.errors.website ? "var(--op-danger)" : "var(--op-border)"}`, borderRadius: "4px", padding: "0 0.5rem", fontSize: "0.8125rem", boxSizing: "border-box" }}
                type="url"
                {...form.register("website")}
              />
              {form.formState.errors.website && (
                <span style={{ fontSize: "0.7rem", color: "var(--op-danger)" }}>{form.formState.errors.website.message}</span>
              )}
            </div>
          </div>
          <div style={{ marginTop: "1rem", display: "flex", gap: "0.5rem" }}>
            <button
              type="submit"
              disabled={createAccount.isPending}
              className="op-btn op-btn--primary op-btn--sm"
            >
              {createAccount.isPending ? t("actions.saving", "Saving…") : t("actions.save", "Save")}
            </button>
            <button
              type="button"
              onClick={() => { setShowForm(false); form.reset(EMPTY_FORM); if (isNewAccountPath) navigate("/crm/accounts"); }}
              style={{ height: "2rem", background: "var(--op-surface)", color: "var(--op-text)", border: "1px solid var(--op-border)", borderRadius: "4px", fontSize: "0.8125rem", padding: "0 1rem", cursor: "pointer", fontWeight: 500 }}
            >
              {t("actions.cancel", "Cancel")}
            </button>
          </div>
        </form>
      )}

      {/* Select-all row */}
      {paginatedData.length > 0 && (
        <div style={{ padding: "0.5rem 1rem", borderBottom: "1px solid var(--op-border)", display: "flex", alignItems: "center", gap: "0.5rem", background: selectedRows.size > 0 ? "var(--op-accent-lt)" : undefined }}>
          <input
            type="checkbox"
            checked={selectedRows.size === paginatedData.length}
            onChange={e => handleSelectAll(e.target.checked)}
            aria-label="Select all on this page"
          />
          <span style={{ fontSize: "0.75rem", color: "var(--op-muted)" }}>
            {selectedRows.size > 0 ? `${selectedRows.size} selected` : `Select all (${paginatedData.length})`}
          </span>
        </div>
      )}

      <DataTable<CrmAccount>
        columns={columns}
        data={paginatedData}
        loading={isLoading}
        emptyMessage={t("crm.noAccountsFound", "No accounts found.")}
      />

      <Pagination
        total={filtered.length}
        page={page}
        pageSize={pageSize}
        onPageChange={setPage}
        onPageSizeChange={size => { setPageSize(size); setPage(1); }}
        label="accounts"
      />

      {/* Account SidePanel */}
      <SidePanel
        open={!!selectedAccount}
        onClose={() => setSelectedAccountId(null)}
        width={720}
        title={selectedAccount?.companyName ?? t("crm.accounts", "Account")}
      >
        {selectedAccount && (
          <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
            <a href={`/crm/accounts/${selectedAccount.id}`} style={{ color: "var(--op-accent)", fontSize: "0.8125rem" }}>
              {t("crm.viewFullDetails", "View Full Details →")}
            </a>
            <div className="op-grid--2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.75rem" }}>
              <div>
                <div style={{ fontSize: "0.75rem", color: "var(--op-muted)", fontWeight: 600 }}>{t("common.industry", "Industry")}</div>
                <div style={{ fontSize: "0.875rem" }}>{selectedAccount.industry ?? "—"}</div>
              </div>
              <div>
                <div style={{ fontSize: "0.75rem", color: "var(--op-muted)", fontWeight: 600 }}>{t("crm.sizeTier", "Size")}</div>
                <div style={{ fontSize: "0.875rem" }}>{selectedAccount.sizeTier ?? "—"}</div>
              </div>
            </div>
            <div style={{ padding: "0.75rem", border: "1px solid var(--op-border)", borderRadius: "6px" }}>
              <div style={{ fontWeight: 600, fontSize: "0.8125rem", marginBottom: "0.5rem" }}>{t("crm.healthScores", "Health Score")}</div>
              <HealthScoreBadge accountId={selectedAccount.id} />
            </div>
            {selectedAccount.website && (
              <div>
                <span style={{ fontWeight: 600, fontSize: "0.8125rem" }}>{t("common.website", "Website")}: </span>
                <a href={selectedAccount.website} target="_blank" rel="noopener noreferrer" style={{ color: "var(--op-accent)", fontSize: "0.8125rem" }}>
                  {selectedAccount.website}
                </a>
              </div>
            )}
            <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => navigate(`/crm/accounts/${selectedAccount.id}`)}>
              {t("actions.fullPage", "Open Full Page")}
            </button>
          </div>
        )}
      </SidePanel>

      <CsvImportPanel
        open={showImport}
        onClose={() => setShowImport(false)}
        importType="accounts"
        onSuccess={() => { setShowImport(false); void refetch(); }}
      />
    </ListPageLayout>
  );
}

