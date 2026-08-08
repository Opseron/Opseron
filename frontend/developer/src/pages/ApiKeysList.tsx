import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import {
  useListApiKeys,
  getListApiKeysQueryKey,
  useCreateApiKey,
  useRevokeApiKey,
} from "@workspace/api-client-react";
import type { ApiKey } from "@workspace/api-client-react";
import { DataTable } from "@shared/components/data/DataTable";
import type { Column } from "@shared/components/data/DataTable";

const PLATFORM_SCOPES = [
  "read:catalog", "write:catalog",
  "read:orders", "write:orders",
  "read:compliance", "write:compliance",
  "read:reports", "write:reports",
  "read:developer", "write:developer",
  "read:mrp", "write:mrp",
  "read:config", "write:config",
  "read:workflows", "write:workflows",
];

const EMPTY_FORM = { name: "", description: "", scopes: [] as string[], rateLimit: 60 };

export default function ApiKeysList() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { data: keys, isLoading } = useListApiKeys();
  const createKey = useCreateApiKey({
    mutation: { onSuccess: () => qc.invalidateQueries({ queryKey: getListApiKeysQueryKey() }) },
  });
  const revokeKey = useRevokeApiKey({
    mutation: { onSuccess: () => qc.invalidateQueries({ queryKey: getListApiKeysQueryKey() }) },
  });

  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [scopeError, setScopeError] = useState(false);
  const [createdKey, setCreatedKey] = useState<string | null>(null);

  function toggleScope(scope: string) {
    setForm(f => ({
      ...f,
      scopes: f.scopes.includes(scope)
        ? f.scopes.filter(s => s !== scope)
        : [...f.scopes, scope],
    }));
    setScopeError(false);
  }

  const columns: Column<ApiKey>[] = [
    { key: "name",        header: t("common.name", "Name") },
    { key: "description", header: t("common.description", "Description") },
    {
      key: "scopes",
      header: t("developer.scopes", "Scopes"),
      render: (v) => {
        const scopes = v as string[] | undefined;
        if (!scopes?.length) return <span className="text-muted">—</span>;
        return (
          <div style={{ display: "flex", gap: "var(--op-space-1)", flexWrap: "wrap" }}>
            {scopes.map((s) => <span key={s} className="op-badge op-badge--neutral">{s}</span>)}
          </div>
        );
      },
    },
    {
      key: "expiresAt",
      header: t("status.expired", "Expires"),
      width: "140px",
      render: (v) => v ? new Date(v as string).toLocaleDateString() : <span className="text-muted">{t("developer.never", "Never")}</span>,
    },
    {
      key: "id",
      header: t("table.actions", "Actions"),
      width: "160px",
      render: (_, row) => (
        <div style={{ display: "flex", gap: "var(--op-space-1)" }}>
          <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => navigate(`/developer/api-keys/${row.id}`)}>{t("actions.viewDetails", "View")}</button>
          <button className="op-btn op-btn--ghost op-btn--sm" style={{ color: "var(--op-danger)" }} onClick={() => revokeKey.mutate({ id: row.id })}>
            {t("developer.revoke", "Revoke")}
          </button>
        </div>
      ),
    },
  ];

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (form.scopes.length === 0) {
      setScopeError(true);
      return;
    }
    createKey.mutate(
      {
        data: {
          name: form.name,
          description: form.description,
          scopes: form.scopes,
        } as Parameters<typeof createKey.mutate>[0]["data"],
      },
      {
        onSuccess: (res) => {
          setCreatedKey((res as { key?: string }).key ?? null);
          setShowForm(false);
          setForm(EMPTY_FORM);
          setScopeError(false);
          qc.invalidateQueries({ queryKey: getListApiKeysQueryKey() });
        },
      },
    );
  }

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">{t("developer.apiKeys", "API Keys")}</h1>
          <p className="op-page-subtitle">{t("developer.apiKeysSubtitle", "Manage programmatic access credentials for external integrations")}</p>
        </div>
        <div className="op-header-actions">
          <button className="op-btn op-btn--primary" onClick={() => setShowForm(!showForm)}>+ {t("developer.newKey", "New Key")}</button>
        </div>
      </div>

      {createdKey && (
        <div className="op-alert op-alert--success">
          <div>
          <p style={{ fontWeight: 600, marginBottom: "0.5rem" }}>{t("developer.keyCreated", "API key created — copy it now, it won't be shown again:")}
          </p>
            <code style={{ wordBreak: "break-all", fontSize: "0.8125rem" }}>{createdKey}</code>
          </div>
          <button className="op-btn op-btn--ghost op-btn--sm" style={{ marginLeft: "auto", flexShrink: 0 }} onClick={() => setCreatedKey(null)}>{t("actions.close", "Dismiss")}</button>
        </div>
      )}

      <div className="op-section-card__header">
        <h2 className="op-section-card__title">{t("developer.keys", "Keys")}</h2>
      </div>

      {showForm && (
        <form className="op-section-card" onSubmit={handleSubmit}>
          <div style={{display:"flex",gap:"var(--op-space-3)",flexWrap:"wrap"}}>
            <div className="op-form-group">
              <label className="op-form-label">{t("common.name", "Name")}</label>
              <input className="op-input" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} required />
            </div>
            <div className="op-form-group">
              <label className="op-form-label">{t("common.description", "Description")}</label>
              <input className="op-input" value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} />
            </div>
            <div className="op-form-group">
              <label className="op-form-label">{t("developer.rateLimit", "Rate Limit (requests/min)")}</label>
              <input className="op-input" type="number" min={1} value={form.rateLimit} onChange={e => setForm(f => ({ ...f, rateLimit: Number(e.target.value) }))} required />
            </div>
          </div>
          <div className="op-form-group" style={{ marginTop: "var(--op-space-3)" }}>
            <label className="op-form-label">{t("developer.scopes", "Scopes")}</label>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(180px, 1fr))", gap: "var(--op-space-2)", padding: "var(--op-space-3)", border: `1px solid ${scopeError ? "var(--op-danger)" : "var(--op-border)"}`, borderRadius: "var(--op-radius-md)", background: "var(--op-surface)" }}>
              {PLATFORM_SCOPES.map(scope => (
                <label key={scope} style={{ display: "flex", alignItems: "center", gap: "var(--op-space-2)", cursor: "pointer", fontSize: "0.875rem" }}>
                  <input type="checkbox" checked={form.scopes.includes(scope)} onChange={() => toggleScope(scope)} />
                  {scope}
                </label>
              ))}
            </div>
            {scopeError && <p style={{ color: "var(--op-danger)", fontSize: "0.8125rem", marginTop: "var(--op-space-1)" }}>{t("developer.selectScope", "Select at least one scope.")}</p>}
          </div>
          <div className="op-form-actions">
            <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={createKey.isPending}>
              {createKey.isPending ? t("actions.saving", "Creating…") : t("actions.create", "Create")}
            </button>
            <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={() => { setShowForm(false); setScopeError(false); }}>{t("actions.cancel", "Cancel")}</button>
          </div>
        </form>
      )}

      <DataTable<ApiKey>
        columns={columns}
        data={Array.isArray(keys) ? keys as ApiKey[] : (keys as unknown as { items?: ApiKey[] })?.items ?? []}
        loading={isLoading}
        emptyMessage="No API keys found. Create your first key above."
      />
    </div>
  );
}
