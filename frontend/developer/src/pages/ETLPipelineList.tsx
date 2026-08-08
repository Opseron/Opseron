import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import api from "@shared/lib/apiClient";
import { useAuth } from "@shared/contexts/AuthContext";

interface Pipeline {
  id: string;
  name: string;
  description?: string;
  status: "draft" | "active" | "archived";
  lastRunAt?: string;
  lastRunStatus?: string;
  updatedAt: string;
  nodes: unknown[];
  edges: unknown[];
}

const STATUS_COLORS: Record<string, { bg: string; color: string }> = {
  draft:    { bg: "var(--op-gray-50)", color: "var(--op-muted)" },
  active:   { bg: "var(--op-accent-lt)", color: "var(--op-success)" },
  archived: { bg: "var(--op-warning-bg)", color: "var(--op-warning)" },
};

const RUN_STATUS_COLORS: Record<string, { bg: string; color: string }> = {
  completed: { bg: "var(--op-accent-lt)", color: "var(--op-success)" },
  failed:    { bg: "var(--op-danger-bg)", color: "var(--op-danger)" },
};

export default function ETLPipelineList() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const tenantId = (user as { tenantId?: string })?.tenantId ?? "";
  const navigate = useNavigate();
  const qc = useQueryClient();

  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState("");
  const [newDesc, setNewDesc] = useState("");

  const { data: pipelines = [], isLoading } = useQuery<Pipeline[]>({
    queryKey: ["etl-pipelines", tenantId],
    queryFn: () =>
      api.get("/api/integrations/pipelines", { headers: { "x-tenant-id": tenantId } }).then(r => Array.isArray(r.data) ? r.data : r.data?.pipelines ?? r.data?.items ?? []),
    enabled: !!tenantId,
  });

  const createPipeline = useMutation({
    mutationFn: (payload: { name: string; description?: string }) =>
      api.post("/api/integrations/pipelines", payload, { headers: { "x-tenant-id": tenantId } }),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ["etl-pipelines", tenantId] });
      setShowCreate(false);
      setNewName("");
      setNewDesc("");
      navigate(`/developer/etl/${res.data.id}`);
    },
  });

  const deletePipeline = useMutation({
    mutationFn: (id: string) =>
      api.delete(`/api/integrations/pipelines/${id}`, { headers: { "x-tenant-id": tenantId } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["etl-pipelines", tenantId] }),
  });

  function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!newName.trim()) return;
    createPipeline.mutate({ name: newName.trim(), description: newDesc.trim() || undefined });
  }

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">{t("developer.etlPipelines", "ETL Pipelines")}</h1>
          <p className="op-page-subtitle">{t("developer.etlPipelinesSubtitle", "Build and manage visual data pipelines")}</p>
        </div>
        <button className="op-btn op-btn--primary op-btn--sm" onClick={() => setShowCreate(true)}>
          + {t("developer.newPipeline", "New Pipeline")}
        </button>
      </div>

      {isLoading && <div className="op-spinner op-spinner--md" style={{ margin: "4rem auto" }} />}

      {!isLoading && pipelines.length === 0 && (
        <div
          style={{
            textAlign: "center",
            padding: "4rem 2rem",
            color: "var(--op-muted)",
          }}
        >
          <div style={{ fontSize: "3rem", marginBottom: "1rem" }}>{t("developer.etlLabel", "ETL")}</div>
          <p style={{ fontWeight: 600, marginBottom: "0.5rem" }}>{t("developer.noPipelines", "No pipelines yet")}</p>
          <p style={{ fontSize: "0.875rem" }}>{t("developer.noPipelinesSubtitle", "Create your first ETL pipeline to start moving data")}</p>
          <button
            className="op-btn op-btn--primary op-btn--sm"
            style={{ marginTop: "1.5rem" }}
            onClick={() => setShowCreate(true)}
          >
            {t("developer.createPipeline", "Create Pipeline")}
          </button>
        </div>
      )}

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))",
          gap: "var(--op-space-4)",
        }}
      >
        {pipelines.map(p => {
          const statusStyle = STATUS_COLORS[p.status] ?? STATUS_COLORS["draft"]!;
          const runStyle = p.lastRunStatus ? (RUN_STATUS_COLORS[p.lastRunStatus] ?? {}) : null;
          return (
            <div
              key={p.id}
              className="op-section-card"
              style={{
                padding: "var(--op-space-4)",
                cursor: "pointer",
                borderTop: p.status === "active" ? "3px solid var(--op-chart-5)" : "3px solid transparent",
                transition: "box-shadow 0.15s",
              }}
              onClick={() => navigate(`/developer/etl/${p.id}`)}
            >
              <div style={{ display: "flex", alignItems: "flex-start", gap: "var(--op-space-3)" }}>
                <div
                  style={{
                    width: 40, height: 40, borderRadius: 8,
                    background: "linear-gradient(135deg, var(--op-chart-1), var(--op-chart-3))",
                    display: "flex", alignItems: "center", justifyContent: "center",
                    flexShrink: 0, fontSize: "1.25rem",
                  }}
                >
                  ETL
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "var(--op-space-2)", flexWrap: "wrap" }}>
                    <span style={{ fontWeight: 600, fontSize: "0.9375rem" }}>{p.name}</span>
                    <span
                      style={{
                        fontSize: "0.6875rem", fontWeight: 600,
                        padding: "2px 7px", borderRadius: 99,
                        background: statusStyle.bg, color: statusStyle.color,
                      }}
                    >
                      {p.status}
                    </span>
                  </div>
                  {p.description && (
                    <p style={{ fontSize: "0.8125rem", color: "var(--op-muted)", margin: "4px 0 0", lineHeight: 1.4 }}>
                      {p.description}
                    </p>
                  )}
                  <div style={{ display: "flex", gap: "var(--op-space-3)", marginTop: "var(--op-space-2)", fontSize: "0.75rem", color: "var(--op-muted)" }}>
                    <span>{(p.nodes ?? []).length} nodes</span>
                    <span>{(p.edges ?? []).length} edges</span>
                    {p.lastRunAt && (
                      <span style={{ display: "flex", alignItems: "center", gap: 4 }}>
                        Last run:
                        {runStyle && (
                          <span style={{ padding: "1px 6px", borderRadius: 99, background: runStyle.bg, color: runStyle.color, fontWeight: 600 }}>
                            {p.lastRunStatus}
                          </span>
                        )}
                      </span>
                    )}
                  </div>
                </div>
              </div>
              <div
                style={{ display: "flex", gap: "var(--op-space-2)", marginTop: "var(--op-space-3)" }}
                onClick={e => e.stopPropagation()}
              >
                <button
                  className="op-btn op-btn--ghost op-btn--sm"
                  onClick={() => navigate(`/developer/etl/${p.id}`)}
                >
                  Open Builder
                </button>
                <button
                  className="op-btn op-btn--ghost op-btn--sm"
                  style={{ color: "var(--op-danger)", marginLeft: "auto" }}
                  onClick={() => {
                    if (confirm(`Delete "${p.name}"?`)) deletePipeline.mutate(p.id);
                  }}
                >
                  Delete
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Create modal */}
      {showCreate && (
        <div
          style={{
            position: "fixed", inset: 0,
            background: "rgba(0,0,0,0.55)",
            zIndex: 1000,
            display: "flex", alignItems: "center", justifyContent: "center",
            padding: "var(--op-space-4)",
          }}
          onClick={e => { if (e.target === e.currentTarget) setShowCreate(false); }}
        >
          <div className="op-section-card" style={{ width: "100%", maxWidth: 440, padding: "var(--op-space-5)" }}>
            <div style={{ display: "flex", alignItems: "center", marginBottom: "var(--op-space-4)" }}>
              <h2 style={{ fontWeight: 700, fontSize: "1rem", margin: 0 }}>New ETL Pipeline</h2>
              <button className="op-btn op-btn--ghost op-btn--sm" style={{ marginLeft: "auto" }} onClick={() => setShowCreate(false)}>{t("actions.close", "Close")}</button>
            </div>
            <form onSubmit={handleCreate}>
              <div className="op-form-group" style={{ marginBottom: "var(--op-space-3)" }}>
                <label className="op-form-label">Pipeline Name</label>
                <input
                  className="op-input"
                  placeholder="e.g. Sync Leads from Salesforce"
                  value={newName}
                  onChange={e => setNewName(e.target.value)}
                  required
                  autoFocus
                />
              </div>
              <div className="op-form-group" style={{ marginBottom: "var(--op-space-4)" }}>
                <label className="op-form-label">Description (optional)</label>
                <input
                  className="op-input"
                  placeholder="What does this pipeline do?"
                  value={newDesc}
                  onChange={e => setNewDesc(e.target.value)}
                />
              </div>
              <div className="op-form-actions">
                <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={createPipeline.isPending}>
                  {createPipeline.isPending ? "Creating…" : "Create & Open Builder"}
                </button>
                <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={() => setShowCreate(false)}>
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
