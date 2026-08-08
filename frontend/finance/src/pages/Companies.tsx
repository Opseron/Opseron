import React, { useState, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useQueryClient, useQuery, useMutation } from "@tanstack/react-query";
import { customFetch } from "@workspace/api-client-react";
import { DataTable } from "@shared/components/data/DataTable";
import type { Column } from "@shared/components/data/DataTable";
import { ListPageLayout } from "@shared/components/ListPageLayout";

interface Company {
  id: string;
  name: string;
  legalName: string | null;
  registrationNumber: string | null;
  taxId: string | null;
  country: string | null;
  baseCurrency: string;
  accountingStandard: string;
  fiscalYearEndMonth: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

interface CompanyConfig {
  branchId?: string | null;
  arControlAccountId?: string | null;
  apControlAccountId?: string | null;
  bankAccountId?: string | null;
  cashAccountId?: string | null;
  taxOutputAccountId?: string | null;
  taxInputAccountId?: string | null;
  retainedEarningsAccountId?: string | null;
  paymentTermsDays: number;
}

interface FinanceAccount {
  id: string;
  code: string;
  name: string;
  type: string;
  isActive: boolean;
}

interface Currency {
  id: string;
  code: string;
  name: string | null;
  isActive: boolean;
}

const ACCOUNTING_STANDARDS = ["local", "ifrs", "gaap", "gaap_us", "other"];

const MONTH_NAMES = Array.from({ length: 12 }, (_, i) =>
  new Date(2000, i, 1).toLocaleString("default", { month: "long" })
);

function fmtDate(iso: string | null | undefined) {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" });
}

interface CompanyFormProps {
  initial?: Partial<Company>;
  currencies: Currency[];
  onSave: (data: {
    name: string;
    legalName?: string;
    registrationNumber?: string;
    taxId?: string;
    country?: string;
    baseCurrency: string;
    accountingStandard: string;
    fiscalYearEndMonth: number;
  }) => void;
  onCancel: () => void;
  isPending: boolean;
}

function CompanyForm({ initial, currencies, onSave, onCancel, isPending }: CompanyFormProps) {
  const { t } = useTranslation();
  const [form, setForm] = useState({
    name: initial?.name ?? "",
    legalName: initial?.legalName ?? "",
    registrationNumber: initial?.registrationNumber ?? "",
    taxId: initial?.taxId ?? "",
    country: initial?.country ?? "",
    baseCurrency: initial?.baseCurrency ?? "USD",
    accountingStandard: initial?.accountingStandard ?? "local",
    fiscalYearEndMonth: initial?.fiscalYearEndMonth ?? 12,
  });

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    onSave({
      name: form.name,
      legalName: form.legalName || undefined,
      registrationNumber: form.registrationNumber || undefined,
      taxId: form.taxId || undefined,
      country: form.country || undefined,
      baseCurrency: form.baseCurrency,
      accountingStandard: form.accountingStandard,
      fiscalYearEndMonth: Number(form.fiscalYearEndMonth),
    });
  }

  return (
    <div className="op-overlay" onClick={onCancel}>
      <div className="op-section-card" onClick={e => e.stopPropagation()} style={{ maxWidth: 640, position: "relative", margin: "8vh auto", padding: 0 }}>
        <div className="op-section-card__header">
          <h3 style={{ margin: 0, fontSize: 16 }}>{initial?.id ? "Edit Company" : "New Company"}</h3>
          <button className="op-btn op-btn--ghost op-btn--sm" onClick={onCancel}>{t("actions.close", "Close")}</button>
        </div>
        <form onSubmit={handleSubmit} style={{ padding: "1.25rem" }}>
          <div className="op-form-grid op-grid--2">
            <div className="op-form-field">
              <label className="op-form-field__label">Name *</label>
              <input className="op-input" required value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} placeholder="e.g. Acme Corp" />
            </div>
            <div className="op-form-field">
              <label className="op-form-field__label">Legal Name</label>
              <input className="op-input" value={form.legalName} onChange={(e) => setForm((f) => ({ ...f, legalName: e.target.value }))} placeholder="Optional registered name" />
            </div>
            <div className="op-form-field">
              <label className="op-form-field__label">Registration Number</label>
              <input className="op-input" value={form.registrationNumber} onChange={(e) => setForm((f) => ({ ...f, registrationNumber: e.target.value }))} />
            </div>
            <div className="op-form-field">
              <label className="op-form-field__label">Tax ID</label>
              <input className="op-input" value={form.taxId} onChange={(e) => setForm((f) => ({ ...f, taxId: e.target.value }))} />
            </div>
            <div className="op-form-field">
              <label className="op-form-field__label">Country</label>
              <input className="op-input" value={form.country} onChange={(e) => setForm((f) => ({ ...f, country: e.target.value }))} placeholder="e.g. US, MA, FR" />
            </div>
            <div className="op-form-field">
              <label className="op-form-field__label">Base Currency *</label>
              <select className="op-input" value={form.baseCurrency} onChange={(e) => setForm((f) => ({ ...f, baseCurrency: e.target.value }))}>
                {currencies.length === 0 && <option value="USD">USD</option>}
                {currencies.map((c) => (
                  <option key={c.id} value={c.code} disabled={!c.isActive}>{c.code}{c.name ? ` — ${c.name}` : ""}</option>
                ))}
              </select>
            </div>
            <div className="op-form-field">
              <label className="op-form-field__label">Accounting Standard</label>
              <select className="op-input" value={form.accountingStandard} onChange={(e) => setForm((f) => ({ ...f, accountingStandard: e.target.value }))}>
                {ACCOUNTING_STANDARDS.map((s) => <option key={s} value={s}>{s.toUpperCase()}</option>)}
              </select>
            </div>
            <div className="op-form-field">
              <label className="op-form-field__label">Fiscal Year End Month</label>
              <select className="op-input" value={form.fiscalYearEndMonth} onChange={(e) => setForm((f) => ({ ...f, fiscalYearEndMonth: Number(e.target.value) }))}>
                {MONTH_NAMES.map((m, i) => <option key={i + 1} value={i + 1}>{m}</option>)}
              </select>
            </div>
          </div>
          <div className="op-form-actions" style={{ marginTop: 16 }}>
            <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={isPending}>{isPending ? "Saving…" : "Save"}</button>
            <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={onCancel}>{t("actions.cancel", "Cancel")}</button>
          </div>
        </form>
      </div>
    </div>
  );
}

const CONFIG_FIELDS: { key: keyof CompanyConfig; label: string }[] = [
  { key: "arControlAccountId", label: "AR Control Account" },
  { key: "apControlAccountId", label: "AP Control Account" },
  { key: "bankAccountId", label: "Bank Account" },
  { key: "cashAccountId", label: "Cash Account" },
  { key: "taxOutputAccountId", label: "Tax Output Account" },
  { key: "taxInputAccountId", label: "Tax Input Account" },
  { key: "retainedEarningsAccountId", label: "Retained Earnings Account" },
];

function CompanyConfigPanel({ company, onClose }: { company: Company; onClose: () => void }) {
  const { t } = useTranslation();
  const qc = useQueryClient();

  const { data: rawAccounts, isLoading: accountsLoading } = useQuery<FinanceAccount[]>({
    queryKey: ["finance-accounts"],
    queryFn: () => customFetch<FinanceAccount[]>("/api/finance/accounts"),
  });

  const { data: config, isLoading: configLoading } = useQuery<CompanyConfig>({
    queryKey: ["finance-company-config", company.id],
    queryFn: () => customFetch<CompanyConfig>(`/api/finance/companies/${company.id}/config`),
  });

  const saveConfig = useMutation({
    mutationFn: (body: Partial<CompanyConfig>) =>
      customFetch(`/api/finance/companies/${company.id}/config`, { method: "PUT", body: JSON.stringify(body) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["finance-company-config", company.id] });
      onClose();
    },
  });

  const accounts = useMemo(() => Array.isArray(rawAccounts) ? rawAccounts : [], [rawAccounts]);
  const accountOptions = accounts.filter((a) => a.isActive);

  const [form, setForm] = useState<CompanyConfig>({
    paymentTermsDays: config?.paymentTermsDays ?? 30,
  });

  React.useEffect(() => {
    if (config) setForm(config);
  }, [config]);

  if (configLoading) {
    return <div className="op-spinner" style={{ margin: "2rem auto" }} />;
  }

  function accountLabel(id: string | null | undefined) {
    const acc = accountOptions.find((a) => a.id === id);
    return acc ? `${acc.code} — ${acc.name}` : (id ? `${id.slice(0, 8)}…` : "");
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const body: Partial<CompanyConfig> = { paymentTermsDays: Number(form.paymentTermsDays) };
    for (const field of CONFIG_FIELDS) {
      const value = form[field.key];
      if (value) (body as Record<string, unknown>)[field.key] = value;
    }
    saveConfig.mutate(body);
  }

  return (
    <div className="op-section-card" style={{ marginTop: 12, padding: 20, border: "1px solid var(--op-border)" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
        <h3 style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>
          Company Configuration — {company.name}
        </h3>
        <button className="op-btn op-btn--ghost op-btn--xs" onClick={onClose}>{t("actions.close", "Close")}</button>
      </div>
      {accountsLoading ? (
        <div className="op-spinner" style={{ margin: "1rem auto" }} />
      ) : (
        <form onSubmit={handleSubmit}>
          <div className="op-form-grid op-grid--2">
            {CONFIG_FIELDS.map((field) => (
              <div className="op-form-field" key={field.key}>
                <label className="op-form-field__label">{field.label}</label>
                <select
                  className="op-input"
                  value={String(form[field.key] ?? "")}
                  onChange={(e) => setForm((f) => ({ ...f, [field.key]: e.target.value || undefined }))}
                >
                  <option value="">— None —</option>
                  {accountOptions.map((a) => (
                    <option key={a.id} value={a.id}>{a.code} — {a.name}</option>
                  ))}
                </select>
              </div>
            ))}
            <div className="op-form-field">
              <label className="op-form-field__label">Payment Terms (days)</label>
              <input
                className="op-input"
                type="number"
                min={0}
                max={365}
                value={form.paymentTermsDays}
                onChange={(e) => setForm((f) => ({ ...f, paymentTermsDays: Number(e.target.value) }))}
              />
            </div>
          </div>
          {form.arControlAccountId && (
            <div style={{ fontSize: 12, color: "var(--op-muted)", marginTop: 8 }}>
              AR Control: {accountLabel(form.arControlAccountId)}
            </div>
          )}
          <div className="op-form-actions" style={{ marginTop: 16 }}>
            <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={saveConfig.isPending}>
              {saveConfig.isPending ? "Saving…" : "Save Config"}
            </button>
            <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={onClose}>{t("actions.cancel", "Cancel")}</button>
          </div>
        </form>
      )}
    </div>
  );
}

export default function Companies() {
  const { t } = useTranslation();
  const qc = useQueryClient();

  const { data, isLoading } = useQuery<Company[]>({
    queryKey: ["finance-companies"],
    queryFn: () => customFetch<Company[]>("/api/finance/companies"),
  });

  const { data: rawCurrencies } = useQuery<Currency[]>({
    queryKey: ["finance-currencies"],
    queryFn: () => customFetch<Currency[]>("/api/finance/currencies"),
  });

  const companies = useMemo(() => Array.isArray(data) ? data : [], [data]);
  const currencies = useMemo(() => Array.isArray(rawCurrencies) ? rawCurrencies : [], [rawCurrencies]);

  const createCompany = useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      customFetch("/api/finance/companies", { method: "POST", body: JSON.stringify(body) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["finance-companies"] });
      setShowForm(false);
    },
  });

  const updateCompany = useMutation({
    mutationFn: ({ id, data }: { id: string; data: Record<string, unknown> }) =>
      customFetch(`/api/finance/companies/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["finance-companies"] });
      setEditing(null);
    },
  });

  const archiveCompany = useMutation({
    mutationFn: (id: string) => customFetch(`/api/finance/companies/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["finance-companies"] }),
  });

  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Company | null>(null);
  const [configCompanyId, setConfigCompanyId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");

  const filtered = useMemo(() => {
    if (!searchQuery) return companies;
    const q = searchQuery.toLowerCase();
    return companies.filter((c) =>
      c.name.toLowerCase().includes(q) ||
      (c.legalName ?? "").toLowerCase().includes(q) ||
      (c.country ?? "").toLowerCase().includes(q)
    );
  }, [companies, searchQuery]);

  const configCompany = configCompanyId ? companies.find((c) => c.id === configCompanyId) ?? null : null;

  const columns: Column<Company>[] = [
    { key: "name", header: t("common.name", "Name") },
    {
      key: "legalName",
      header: "Legal Name",
      render: (v) => <span style={{ color: v ? undefined : "var(--op-muted)" }}>{(v as string) || "—"}</span>,
    },
    {
      key: "country",
      header: "Country",
      width: "100px",
      render: (v) => v ? <span className="op-badge op-badge--neutral">{v as string}</span> : "—",
    },
    {
      key: "baseCurrency",
      header: "Base Currency",
      width: "110px",
      render: (v) => <span className="op-badge op-badge--primary">{v as string}</span>,
    },
    {
      key: "accountingStandard",
      header: "Standard",
      width: "100px",
      render: (v) => <code style={{ fontSize: 12 }}>{(v as string) || "local"}</code>,
    },
    {
      key: "fiscalYearEndMonth",
      header: "FY End",
      width: "90px",
      render: (v) => MONTH_NAMES[(Number(v) || 12) - 1] ?? String(v),
    },
    {
      key: "isActive",
      header: "Status",
      width: "90px",
      render: (v) => <span className={`op-badge ${v ? "op-badge--success" : "op-badge--neutral"}`}>{v ? "Active" : "Inactive"}</span>,
    },
    {
      key: "id",
      header: t("common.actions", "Actions"),
      width: "230px",
      render: (_, row) => (
        <div style={{ display: "flex", gap: 4 }}>
          <button className="op-btn op-btn--ghost op-btn--xs" onClick={() => { setConfigCompanyId(configCompanyId === row.id ? null : row.id); }}>Config</button>
          <button className="op-btn op-btn--ghost op-btn--xs" onClick={() => { setEditing(row); setShowForm(false); }}>Edit</button>
          {row.isActive && (
            <button
              className="op-btn op-btn--ghost op-btn--xs"
              style={{ color: "var(--op-danger)" }}
              onClick={() => { if (confirm(`Archive "${row.name}"? This marks the company inactive.`)) archiveCompany.mutate(row.id); }}
              disabled={archiveCompany.isPending}
            >
              Archive
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <ListPageLayout
      title={t("finance.companies", "Companies")}
      subtitle="Manage legal entities, base currencies and default posting configuration"
      onCreateNew={() => { setShowForm(!showForm); setEditing(null); }}
      createButtonLabel={t("finance.newCompany", "New Company")}
      searchValue={searchQuery}
      onSearchChange={setSearchQuery}
      searchPlaceholder="Search companies…"
      isLoading={isLoading}
      showEmptyState={filtered.length === 0 && !isLoading}
      emptyState={{
        title: "No companies found",
        description: "Create a company to define the entity used for bookkeeping",
      }}
    >
      {showForm && !editing && (
        <div style={{ padding: "1rem", borderBottom: "1px solid var(--op-border)" }}>
          <CompanyForm
            currencies={currencies}
            onSave={(data) => createCompany.mutate(data as unknown as Record<string, unknown>)}
            onCancel={() => setShowForm(false)}
            isPending={createCompany.isPending}
          />
        </div>
      )}
      {editing && (
        <div style={{ padding: "1rem", borderBottom: "1px solid var(--op-border)" }}>
          <CompanyForm
            initial={editing}
            currencies={currencies}
            onSave={(data) => updateCompany.mutate({ id: editing.id, data: data as unknown as Record<string, unknown> })}
            onCancel={() => setEditing(null)}
            isPending={updateCompany.isPending}
          />
        </div>
      )}

      <DataTable<Company>
        columns={columns}
        data={filtered}
        loading={isLoading}
        emptyMessage="No companies match your filters."
      />

      {configCompany && (
        <div style={{ padding: "1rem", borderTop: "1px solid var(--op-border)" }}>
          <CompanyConfigPanel company={configCompany} onClose={() => setConfigCompanyId(null)} />
        </div>
      )}
    </ListPageLayout>
  );
}
