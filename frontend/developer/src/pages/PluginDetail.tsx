import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useParams, useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useDisablePlugin } from "@workspace/api-client-react";
import { DataTable } from "@shared/components/data/DataTable";
import type { Column } from "@shared/components/data/DataTable";
import api from "@shared/lib/apiClient";

interface PluginData {
  id: string;
  pluginId: string;
  name: string;
  version: string;
  status: string;
  grantedScopes: string[];
  installedAt: string;
  description?: string;
  author?: string;
}

interface PluginEvent {
  id: string;
  eventType: string;
  outcome: string;
  occurredAt: string;
  metadata?: Record<string, unknown>;
}
interface PluginSdkInfo {
  sdkVersion: string;
  documentationUrl: string;
  npmPackage: string;
  changelogUrl: string;
}

type ConfirmAction = "disable" | "uninstall" | null;

export default function PluginDetail() {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const qc = useQueryClient();

  const { data: plugin, isLoading } = useQuery<PluginData>({
    queryKey: [`/api/developer/plugins/${id}`],
    queryFn: () => api.get(`/api/developer/plugins/${id}`).then(r => r.data),
    enabled: !!id,
  });

  const { data: events, isLoading: eventsLoading } = useQuery<PluginEvent[]>({
    queryKey: [`/api/developer/plugins/${id}/events`],
    queryFn: () => api.get(`/api/developer/plugins/${id}/events`).then(r => r.data),
    enabled: !!id,
  });
  const { data: sdk } = useQuery<PluginSdkInfo>({
    queryKey: ["/api/developer/plugins/sdk"],
    queryFn: () => api.get("/api/developer/plugins/sdk").then(r => r.data),
  });

  const disablePlugin = useDisablePlugin({
    mutation: {
      onSuccess: () => {
        qc.invalidateQueries({ queryKey: [`/api/developer/plugins/${id}`] });
        setConfirmAction(null);
      },
    },
  });

  const [confirmAction, setConfirmAction] = useState<ConfirmAction>(null);

  const eventColumns: Column<PluginEvent>[] = [
    { key: "eventType", header: "Event Type" },
    {
      key: "occurredAt",
      header: "Timestamp",
      width: "180px",
      render: (v) => new Date(v as string).toLocaleString(),
    },
    {
      key: "outcome",
      header: "Outcome",
      width: "110px",
      render: (v) => (
        <span className={`op-badge ${v === "success" ? "op-badge--success" : "op-badge--danger"}`}>{v as string}</span>
      ),
    },
  ];

  if (isLoading) return <div className="op-spinner op-spinner--md" style={{ margin: "4rem auto" }} />;
  if (!plugin) return <div className="op-page"><p className="text-muted">Plugin not found.</p></div>;

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => navigate(-1)} style={{ marginBottom: "var(--op-space-2)" }}>
            ← Back
          </button>
          <h1 className="op-page-title">{plugin.name}</h1>
          <p className="op-page-subtitle">v{plugin.version}{plugin.author ? ` · by ${plugin.author}` : ""}</p>
        </div>
        <div className="op-header-actions" style={{ display: "flex", gap: "var(--op-space-2)", alignItems: "center" }}>
          <span className={`op-badge ${plugin.status === "installed" ? "op-badge--success" : "op-badge--danger"}`}>
            {plugin.status}
          </span>
          {plugin.status === "installed" && (
            <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => setConfirmAction("disable")} style={{ color: "var(--op-danger)" }}>
              Disable
            </button>
          )}
          <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => setConfirmAction("uninstall")} style={{ color: "var(--op-danger)" }}>
            Uninstall
          </button>
        </div>
      </div>

      {/* Scopes */}
      <div className="op-section-card" style={{ padding: "var(--op-space-4)", marginBottom: "var(--op-space-4)" }}>
        <div className="op-section-card__header">
          <h2 className="op-section-card__title">{t("developer.scopes")}</h2>
        </div>
        {(plugin.grantedScopes ?? []).length === 0 ? (
          <p className="text-muted">No scopes granted.</p>
        ) : (
          <div style={{ display: "flex", gap: "var(--op-space-2)", flexWrap: "wrap", marginTop: "var(--op-space-2)" }}>
            {(plugin.grantedScopes ?? []).map(scope => (
              <span key={scope} className="op-badge op-badge--neutral" style={{ fontSize: "0.875rem", padding: "0.25rem 0.625rem" }}>
                {scope}
              </span>
            ))}
          </div>
        )}
        <p style={{ fontSize: "0.8125rem", color: "var(--op-secondary)", marginTop: "var(--op-space-3)" }}>
          Installed {new Date(plugin.installedAt).toLocaleString()}
        </p>
      </div>

      {/* Activity Log */}
      <div className="op-section-card__header">
        <h2 className="op-section-card__title">Activity Log</h2>
      </div>
      <DataTable<PluginEvent>
        columns={eventColumns}
        data={(events ?? []).slice(0, 100)}
        loading={eventsLoading}
        emptyMessage="No events recorded for this plugin."
      />
      {sdk && (
        <div className="op-section-card" style={{ marginTop: 16, padding: 16 }}>
          <h3 style={{ marginTop: 0 }}>{t("developer.plugins.sdk_resources_heading")}</h3>
          <div style={{ display: "flex", gap: 12 }}>
            <a href={sdk.documentationUrl} target="_blank" rel="noreferrer">{t("developer.plugins.sdk_docs_link")}</a>
            <a href={`https://www.npmjs.com/package/${sdk.npmPackage}`} target="_blank" rel="noreferrer">{t("developer.plugins.sdk_npm_link")}</a>
          </div>
        </div>
      )}

      {/* Confirmation Dialog */}
      {confirmAction && (
        <div
          style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000 }}
          onClick={e => { if (e.target === e.currentTarget) setConfirmAction(null); }}
        >
          <div style={{ background: "var(--op-surface)", borderRadius: "var(--op-radius-lg)", padding: "var(--op-space-6)", width: "min(440px, 90vw)" }}>
            <h2 style={{ fontSize: "1.125rem", fontWeight: 600, marginBottom: "var(--op-space-3)" }}>
              {confirmAction === "disable" ? "Disable Plugin" : "Uninstall Plugin"}
            </h2>
            <p style={{ fontSize: "0.875rem", color: "var(--op-secondary)", marginBottom: "var(--op-space-4)" }}>
              {confirmAction === "disable"
                ? <>Are you sure you want to disable <strong>{plugin.name}</strong>? All webhook deliveries and API key permissions associated with this plugin will be suspended.</>
                : <>Are you sure you want to uninstall <strong>{plugin.name}</strong>? This will permanently remove the plugin and all its associated data, including webhook configurations and API key permissions.</>
              }
            </p>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: "var(--op-space-2)" }}>
              <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => setConfirmAction(null)}>Cancel</button>
              <button
                className="op-btn op-btn--sm"
                style={{ background: "var(--op-danger)", color: "#fff", border: "none" }}
                onClick={() => {
                  if (id) disablePlugin.mutate({ id });
                }}
                disabled={disablePlugin.isPending}
              >
                {disablePlugin.isPending
                  ? (confirmAction === "disable" ? "Disabling…" : "Uninstalling…")
                  : (confirmAction === "disable" ? "Disable" : "Uninstall")}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
