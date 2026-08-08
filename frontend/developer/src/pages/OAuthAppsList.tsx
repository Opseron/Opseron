import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import api from "@shared/lib/apiClient";
import { DataTable } from "@shared/components/data/DataTable";
import type { Column } from "@shared/components/data/DataTable";

interface OAuthApp {
  id: string;
  name: string;
  description?: string;
  clientId: string;
  redirectUris: string[];
  scopes: string[];
  isPublic: boolean;
  installCount: number;
  createdAt: string;
}

const EMPTY_FORM = { name: "", description: "", redirectUris: "", scopes: "", isPublic: false };

export default function OAuthAppsList() {
  useTranslation();
  const qc = useQueryClient();

  const { data: apps = [], isLoading } = useQuery<OAuthApp[]>({
    queryKey: ["developer-oauth-apps"],
    queryFn: () => api.get("/api/developer/oauth/apps").then(r => r.data),
  });

  const createApp = useMutation({
    mutationFn: (data: typeof EMPTY_FORM) =>
      api.post("/api/developer/oauth/apps", {
        name: data.name,
        description: data.description || undefined,
        redirectUris: data.redirectUris.split("\n").map(s => s.trim()).filter(Boolean),
        scopes: data.scopes.split(",").map(s => s.trim()).filter(Boolean),
        isPublic: data.isPublic,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["developer-oauth-apps"] });
      setShowForm(false);
      setForm(EMPTY_FORM);
      setCreatedApp(null);
    },
  });

  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [createdApp, setCreatedApp] = useState<{ clientId: string; clientSecret: string } | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const res = await createApp.mutateAsync(form);
    setCreatedApp({ clientId: res.data.clientId, clientSecret: res.data.clientSecret });
  }

  const columns: Column<OAuthApp>[] = [
    { key: "name", header: "Name" },
    { key: "clientId", header: "Client ID", render: (v) => <code style={{ fontSize: "0.75rem" }}>{v as string}</code> },
    {
      key: "scopes",
      header: "Scopes",
      render: (v) => {
        const scopes = v as string[] | undefined;
        if (!scopes?.length) return <span className="text-muted">—</span>;
        return <div style={{ display: "flex", gap: "var(--op-space-1)", flexWrap: "wrap" }}>
          {scopes.map(s => <span key={s} className="op-badge op-badge--neutral" style={{ fontSize: "0.75rem" }}>{s}</span>)}
        </div>;
      },
    },
    {
      key: "isPublic",
      header: "Public",
      width: "80px",
      render: (v) => <span className={`op-badge ${v ? "op-badge--success" : "op-badge--neutral"}`}>{v ? "Yes" : "No"}</span>,
    },
    {
      key: "installCount",
      header: "Installs",
      width: "80px",
    },
  ];

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">OAuth Apps</h1>
          <p className="op-page-subtitle">Register OAuth 2.0 applications for external services</p>
        </div>
        <div className="op-header-actions">
          <button className="op-btn op-btn--primary" onClick={() => setShowForm(!showForm)}>+ New OAuth App</button>
        </div>
      </div>

      {createdApp && (
        <div className="op-alert op-alert--success" style={{ marginBottom: "var(--op-space-4)" }}>
          <div>
            <p style={{ fontWeight: 600, marginBottom: "0.5rem" }}>OAuth App created — save these credentials now:</p>
            <div style={{ fontSize: "0.8125rem", marginBottom: "var(--op-space-2)" }}>
              <strong>Client ID:</strong> <code>{createdApp.clientId}</code>
            </div>
            <div style={{ fontSize: "0.8125rem" }}>
              <strong>Client Secret:</strong> <code>{createdApp.clientSecret}</code>
            </div>
          </div>
          <button className="op-btn op-btn--ghost op-btn--sm" style={{ marginLeft: "auto", flexShrink: 0 }} onClick={() => setCreatedApp(null)}>Dismiss</button>
        </div>
      )}

      {showForm && (
        <form className="op-section-card" onSubmit={handleSubmit}>
          <div style={{display:"flex",gap:"var(--op-space-3)",flexWrap:"wrap"}}>
            <div className="op-form-group">
              <label className="op-form-label">Name *</label>
              <input className="op-input" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} required />
            </div>
            <div className="op-form-group">
              <label className="op-form-label">Description</label>
              <input className="op-input" value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} />
            </div>
          </div>
          <div className="op-form-group">
            <label className="op-form-label">Redirect URIs (one per line) *</label>
            <textarea className="op-input" rows={3} value={form.redirectUris} onChange={e => setForm(f => ({ ...f, redirectUris: e.target.value }))} placeholder="https://myapp.com/callback&#10;https://myapp.com/oauth-callback" required />
          </div>
          <div style={{display:"flex",gap:"var(--op-space-3)",flexWrap:"wrap"}}>
            <div className="op-form-group">
              <label className="op-form-label">Scopes (comma-separated)</label>
              <input className="op-input" value={form.scopes} onChange={e => setForm(f => ({ ...f, scopes: e.target.value }))} placeholder="read:users, write:users" />
            </div>
            <div className="op-form-group" style={{ display: "flex", alignItems: "center", gap: "var(--op-space-2)", paddingTop: "1.5rem" }}>
              <label className="op-form-label" style={{ margin: 0 }}>
                <input type="checkbox" checked={form.isPublic} onChange={e => setForm(f => ({ ...f, isPublic: e.target.checked }))} /> Public
              </label>
            </div>
          </div>
          <div className="op-form-actions">
            <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={createApp.isPending}>
              {createApp.isPending ? "Creating…" : "Create App"}
            </button>
            <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={() => setShowForm(false)}>Cancel</button>
          </div>
        </form>
      )}

      <DataTable<OAuthApp>
        columns={columns}
        data={Array.isArray(apps) ? apps : (apps as unknown as { items?: OAuthApp[] })?.items ?? []}
        loading={isLoading}
        emptyMessage="No OAuth apps registered."
      />
    </div>
  );
}