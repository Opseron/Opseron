/**
 * Feature Flags management page — REQ-BE-09
 *
 * Allows admins to create, toggle, and delete per-tenant feature flags.
 * Flags are consumed at runtime by all services via the shared getFeatureFlag() helper.
 */

import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { customFetch } from "@workspace/api-client-react";
import { Plus, X, Check, Loader2, Trash2 } from "lucide-react";

// ── Types ─────────────────────────────────────────────────────────────────────

interface FeatureFlag {
  id: string;
  flagKey: string;
  enabled: boolean;
  description?: string;
  updatedAt: string;
}

interface FlagsResponse {
  flags: FeatureFlag[];
  total: number;
}

// ── API helpers ───────────────────────────────────────────────────────────────

const CONFIG_API = "/api/config";

async function fetchFlags(): Promise<FlagsResponse> {
  return customFetch<FlagsResponse>(`${CONFIG_API}/feature-flags`);
}

async function createFlag(body: { flagKey: string; enabled: boolean; description?: string }): Promise<FeatureFlag> {
  return customFetch<FeatureFlag>(`${CONFIG_API}/feature-flags`, {
    method: "POST",
    body: JSON.stringify(body),
  });
}

async function toggleFlag(flagKey: string, enabled: boolean): Promise<FeatureFlag> {
  return customFetch<FeatureFlag>(`${CONFIG_API}/feature-flags/${encodeURIComponent(flagKey)}`, {
    method: "PATCH",
    body: JSON.stringify({ enabled }),
  });
}

async function deleteFlag(flagKey: string): Promise<void> {
  await customFetch<void>(`${CONFIG_API}/feature-flags/${encodeURIComponent(flagKey)}`, {
    method: "DELETE",
  });
}

// ── Query key ─────────────────────────────────────────────────────────────────

const QUERY_KEY = ["config", "feature-flags"] as const;

// ── Sub-components ────────────────────────────────────────────────────────────

function FlagStatusBadge({ enabled, onToggle, disabled, isPending }: { enabled: boolean; onToggle: () => void; disabled: boolean; isPending: boolean }) {
  return (
    <button
      className={`op-badge ${enabled ? "op-badge--success" : "op-badge--neutral"}`}
      onClick={onToggle}
      disabled={disabled || isPending}
      aria-label={`${enabled ? "Disable" : "Enable"} flag`}
      style={{ cursor: disabled || isPending ? "not-allowed" : "pointer", border: "none", background: "none", padding: 0 }}
    >
      {enabled ? "Enabled" : "Disabled"}
    </button>
  );
}

function DeleteConfirm({ onConfirm, onCancel, isPending }: { onConfirm: () => void; onCancel: () => void; isPending: boolean }) {
  return (
    <div className="op-filter-bar" style={{ justifyContent: "flex-end" }}>
      <button className="op-btn op-btn--danger op-btn--xs" onClick={onConfirm} disabled={isPending}>
        {isPending ? (
          <Loader2 className="w-3 h-3 animate-spin" />
        ) : (
          <>
            <Trash2 className="w-3 h-3 mr-1" />
            Confirm
          </>
        )}
      </button>
      <button className="op-btn op-btn--ghost op-btn--xs" onClick={onCancel}>Cancel</button>
    </div>
  );
}

function EmptyState({ message, icon }: { message: string; icon?: React.ReactNode }) {
  return (
    <div className="op-empty-state">
      {icon}
      <p>{message}</p>
    </div>
  );
}

function LoadingState() {
  return (
    <div className="op-empty-state">
      <Loader2 className="w-8 h-8 animate-spin" style={{ color: "var(--op-accent)" }} />
      <p>Loading flags…</p>
    </div>
  );
}

function AlertBanner({ children, variant = "info", onDismiss }: { children: React.ReactNode; variant?: "success" | "danger" | "info"; onDismiss?: () => void }) {
  const variantClasses = {
    success: "op-alert op-alert--success",
    danger: "op-alert op-alert--danger",
    info: "op-alert op-alert--info",
  };
  const icons = {
    success: <Check className="w-4 h-4" />,
    danger: <X className="w-4 h-4" />,
    info: <X className="w-4 h-4" />,
  };

  return (
    <div className={variantClasses[variant]} role={variant === "danger" ? "alert" : "status"}>
      {icons[variant]} {children}
      {onDismiss && (
        <button className="op-btn op-btn--ghost op-btn--sm op-btn--icon" onClick={onDismiss} aria-label="Dismiss">
          <X className="w-4 h-4" />
        </button>
      )}
    </div>
  );
}

// ── Main component ────────────────────────────────────────────────────────────

const EMPTY_FORM = { flagKey: "", enabled: false, description: "" };

export default function FeatureFlags() {
  const qc = useQueryClient();
  const { data, isLoading, isError } = useQuery({ queryKey: QUERY_KEY, queryFn: fetchFlags });

  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [deletingKey, setDeletingKey] = useState<string | null>(null);

  const createMutation = useMutation({
    mutationFn: createFlag,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: QUERY_KEY });
      setShowForm(false);
      setForm(EMPTY_FORM);
      setFormError(null);
    },
    onError: (err: Error) => setFormError(err.message),
  });

  const toggleMutation = useMutation({
    mutationFn: ({ flagKey, enabled }: { flagKey: string; enabled: boolean }) => toggleFlag(flagKey, enabled),
    onSuccess: () => void qc.invalidateQueries({ queryKey: QUERY_KEY }),
  });

  const deleteMutation = useMutation({
    mutationFn: deleteFlag,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: QUERY_KEY });
      setDeletingKey(null);
    },
  });

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    createMutation.mutate({
      flagKey: form.flagKey,
      enabled: form.enabled,
      description: form.description || undefined,
    });
  }

  const flags = data?.flags ?? [];

  return (
    <div className="op-page">
      {/* ── Header ── */}
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">Feature Flags</h1>
          <p className="op-page-subtitle">
            Toggle experimental features per tenant. Changes take effect within 60 seconds across
            all services.
          </p>
        </div>
        <div className="op-header-actions">
          <button className="op-btn op-btn--primary" onClick={() => setShowForm((v) => !v)}>
            <Plus className="w-4 h-4 mr-2" />
            New Flag
          </button>
        </div>
      </div>

      {/* ── Create form ── */}
      {showForm && (
        <form className="op-section-card" onSubmit={handleSubmit} style={{ marginBottom: "var(--op-space-4)" }}>
          <div className="op-form-grid op-form-grid--3">
            <div className="op-form-field">
              <label className="op-form-label">Flag Key</label>
              <input
                className="op-input"
                value={form.flagKey}
                onChange={(e) => setForm((f) => ({ ...f, flagKey: e.target.value }))}
                placeholder="enable_new_scoring"
                pattern="^[a-z_][a-z0-9_]*$"
                title="snake_case only (lowercase letters, digits, underscores)"
                required
              />
              <span className="op-form-hint">snake_case, e.g. enable_new_scoring</span>
            </div>
            <div className="op-form-field" style={{ flex: 2 }}>
              <label className="op-form-label">Description</label>
              <input
                className="op-input"
                value={form.description}
                onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                placeholder="What does this flag control?"
              />
            </div>
            <div className="op-form-field op-form-field--checkbox">
              <input
                type="checkbox"
                id="ff-enabled"
                checked={form.enabled}
                onChange={(e) => setForm((f) => ({ ...f, enabled: e.target.checked }))}
              />
              <label htmlFor="ff-enabled" className="op-form-label" style={{ margin: 0 }}>Enabled</label>
            </div>
          </div>
          {formError && (
            <p className="op-form-error" style={{ marginBottom: "var(--op-space-2)" }}>
              {formError}
            </p>
          )}
          <div className="op-modal-footer">
            <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={createMutation.isPending}>
              {createMutation.isPending ? "Saving…" : "Save Flag"}
            </button>
            <button
              type="button"
              className="op-btn op-btn--ghost op-btn--sm"
              onClick={() => { setShowForm(false); setFormError(null); setForm(EMPTY_FORM); }}
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* ── Table ── */}
      <div className="op-section-card" style={{ overflow: "hidden" }}>
        {isLoading && <LoadingState />}
        {isError && <EmptyState message="Failed to load feature flags." />}
        {!isLoading && !isError && flags.length === 0 && (
          <EmptyState message="No feature flags defined. Create your first flag above." />
        )}

        {!isLoading && !isError && flags.length > 0 && (
          <div style={{ overflowX: "auto" }}>
            <table className="op-data-table" style={{ width: "100%" }}>
              <thead>
                <tr>
                  <th style={{ width: "220px" }}>Flag Key</th>
                  <th>Description</th>
                  <th style={{ width: "100px", textAlign: "center" }}>Status</th>
                  <th style={{ width: "160px" }}>Last Updated</th>
                  <th style={{ width: "80px" }} />
                </tr>
              </thead>
              <tbody>
                {flags.map((flag) => (
                  <tr key={flag.id}>
                    <td>
                      <code className="op-code">{flag.flagKey}</code>
                    </td>
                    <td className="op-text-muted">
                      {flag.description || <span style={{ fontStyle: "italic" }}>—</span>}
                    </td>
                    <td style={{ textAlign: "center" }}>
                      <FlagStatusBadge
                        enabled={flag.enabled}
                        onToggle={() => toggleMutation.mutate({ flagKey: flag.flagKey, enabled: !flag.enabled })}
                        disabled={toggleMutation.isPending}
                        isPending={toggleMutation.isPending}
                      />
                    </td>
                    <td className="op-text-muted" style={{ fontSize: "0.85em" }}>
                      {new Date(flag.updatedAt).toLocaleString()}
                    </td>
                    <td style={{ textAlign: "right" }}>
                      {deletingKey === flag.flagKey ? (
                        <DeleteConfirm
                          onConfirm={() => deleteMutation.mutate(flag.flagKey)}
                          onCancel={() => setDeletingKey(null)}
                          isPending={deleteMutation.isPending}
                        />
                      ) : (
                        <button
                          className="op-btn op-btn--ghost op-btn--xs op-btn--destructive"
                          onClick={() => setDeletingKey(flag.flagKey)}
                          aria-label={`Delete ${flag.flagKey}`}
                        >
                          <Trash2 className="w-3 h-3 mr-1" />
                          Delete
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ── Info callout ── */}
      <AlertBanner variant="info">
        <strong>How it works:</strong> Services call{" "}
        <code>getFeatureFlag(tenantId, flagKey)</code> from{" "}
        <code>@Opseron/shared</code>. Results are cached in-process for 60 seconds. Toggling a
        flag here takes effect across all services within one minute.
      </AlertBanner>
    </div>
  );
}