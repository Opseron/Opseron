import React, { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import api from "@shared/lib/apiClient";
import { useTranslation } from "react-i18next";
import { Check } from "lucide-react";

interface AuditEntry {
  id: string;
  userId?: string;
  userEmail?: string;
  action: string;
  resource?: string;
  resourceId?: string;
  outcome?: string;
  serviceName?: string;
  contentHash?: string;
  metadata?: Record<string, unknown>;
  createdAt: string;
  ipAddress?: string;
}

interface VerifyResult {
  totalChecked: number;
  verified: number;
  tampered: number;
  missing: number;
  integrityStatus: "ok" | "compromised";
  tamperedEntries: { id: string; action: string; createdAt: string; reason: string }[];
  nextCursor?: string | null;
}

const OUTCOME_COLORS: Record<string, string> = {
  success: "op-badge-green",
  failure: "op-badge-red" };

const ACTION_COLORS: Record<string, string> = {
  CREATE: "op-badge-green",
  UPDATE: "op-badge-blue",
  DELETE: "op-badge-red",
  APPROVE: "op-badge-yellow",
  MARK_PAID: "op-badge-yellow" };

function getActionColor(action: string): string {
  const verb = action.split(" ")[0]?.toUpperCase() ?? action.toUpperCase();
  return ACTION_COLORS[verb] ?? "op-badge-neutral";
}

export default function AuditLogSettings() {
  const { t } = useTranslation();
  const [page, setPage] = useState(1);
  
  const [search, setSearch] = useState("");
  
  const [actionFilter, setActionFilter] = useState("");
  
  const [verifyResult, setVerifyResult] = useState<VerifyResult | null>(null);
  
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const limit = 50;

  const { data, isLoading } = useQuery<{ entries: AuditEntry[]; total: number }>({
    queryKey: ["audit-log", page, search, actionFilter],
    queryFn: () => {
      const params = new URLSearchParams({ page: String(page), limit: String(limit) });
      if (search) params.set("q", search);
      if (actionFilter) params.set("action", actionFilter);
      return api.get(`/api/auth/audit?${params}`).then(r => r.data);
    } });

  const verifyMutation = useMutation<VerifyResult>({
    mutationFn: () => api.get("/api/auth/audit/verify").then(r => r.data),
    onSuccess: (result) => {
      setVerifyResult(result);
      setVerifyError(null);
    },
    onError: () => {
      setVerifyError("Failed to verify audit log integrity. Please try again.");
      setVerifyResult(null);
    } });

  const handleExport = async () => {
    try {
      const response = await api.get("/api/auth/audit/export", { responseType: "blob" });
      const url = URL.createObjectURL(new Blob([response.data], { type: "application/json" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = `audit-export-${Date.now()}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      // silently fail — user can retry
    }
  };

  const entries = data?.entries ?? [];
  const total = data?.total ?? 0;
  const totalPages = Math.ceil(total / limit);

  return (
    <div style={{ display: "grid", gap: "1.25rem" }}>
      {/* Integrity verification result banner */}
      {verifyResult && (
        <div
          className={`op-section-card`}
          style={{
            borderLeft: `4px solid ${verifyResult.integrityStatus === "ok" ? "var(--op-success)" : "var(--op-danger)"}`,
            padding: "1rem 1.25rem" }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "1rem" }}>
            <div>
              <div style={{ fontWeight: 600, marginBottom: "0.25rem", color: verifyResult.integrityStatus === "ok" ? "var(--op-success)" : "var(--op-danger)" }}>
                {verifyResult.integrityStatus === "ok" ? "Audit log integrity verified" : "Tampered entries detected"}
              </div>
              <div style={{ fontSize: "0.8125rem", color: "var(--op-text-muted)" }}>
                Checked {verifyResult.totalChecked} entries — {verifyResult.verified} verified, {verifyResult.tampered} tampered, {verifyResult.missing} without hash
              </div>
              {verifyResult.tamperedEntries.length > 0 && (
                <div style={{ marginTop: "0.5rem" }}>
                  {verifyResult.tamperedEntries.slice(0, 3).map(e => (
                    <div key={e.id} style={{ fontSize: "0.75rem", color: "var(--op-danger)", fontFamily: "monospace" }}>
                      {e.action} at {new Date(e.createdAt).toLocaleString()}
                    </div>
                  ))}
                  {verifyResult.tamperedEntries.length > 3 && (
                    <div style={{ fontSize: "0.75rem", color: "var(--op-text-muted)" }}>
                      +{verifyResult.tamperedEntries.length - 3} more
                    </div>
                  )}
                </div>
              )}
            </div>
            <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => setVerifyResult(null)} style={{ flexShrink: 0 }}>
              Dismiss
            </button>
          </div>
        </div>
      )}

      {verifyError && (
        <div className="op-section-card" style={{ borderLeft: "4px solid var(--op-danger)", padding: "1rem 1.25rem" }}>
          <span style={{ color: "var(--op-danger)", fontSize: "0.875rem" }}>{verifyError}</span>
        </div>
      )}

      <div className="op-section-card">
        <div className="op-section-card__header" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.75rem" }}>
          <h3 className="op-section-card__title">Audit Log</h3>
          <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap", alignItems: "center" }}>
            <input
              className="op-input"
              placeholder="Search action or resource…"
              value={search}
              onChange={e => { setSearch(e.target.value); setPage(1); }}
              style={{ width: "14rem" }}
            />
            <select
              className="op-select"
              value={actionFilter}
              onChange={e => { setActionFilter(e.target.value); setPage(1); }}
              style={{ width: "10rem" }}
            >
              <option value="">All actions</option>
              {["CREATE", "UPDATE", "DELETE", "APPROVE", "MARK_PAID", "login", "logout", "invite"].map(a => (
                <option key={a} value={a}>{a}</option>
              ))}
            </select>
            <button
              className="op-btn op-btn--secondary op-btn--sm"
              onClick={() => verifyMutation.mutate()}
              disabled={verifyMutation.isPending}
              title="Recompute SHA-256 hashes and verify no entries have been tampered with"
            >
              {verifyMutation.isPending ? (
                <span style={{ display: "flex", alignItems: "center", gap: "0.375rem" }}>
                  <span className="op-spinner" style={{ width: "0.875rem", height: "0.875rem" }} />
                  Verifying…
                </span>
              ) : (
                "Verify Integrity"
              )}
            </button>
            <button
              className="op-btn op-btn--ghost op-btn--sm"
              onClick={handleExport}
              title="Download tamper-evident signed JSON export"
            >
              Export
            </button>
          </div>
        </div>

        <div className="op-section-card__body" style={{ padding: 0 }}>
          {isLoading ? (
            <div className="op-spinner" style={{ margin: "2rem auto" }} />
          ) : (
            <table className="op-table">
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Service</th>
                  <th>{t("table.actions", "Action")}</th>
                  <th>{t("common.reference", "Resource")}</th>
                  <th>Outcome</th>
                  <th>IP</th>
                  <th style={{ width: "2rem" }} title="Hash present">
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" aria-label="Hash present" style={{ display: "block", margin: "0 auto" }}>
                      <path d="M18 8h-1V6c0-2.76-2.24-5-5-5S7 3.24 7 6v2H6c-1.1 0-2 .9-2 2v10c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V10c0-1.1-.9-2-2-2zm-6 9c-1.1 0-2-.9-2-2s.9-2 2-2 2 .9 2 2-.9 2-2 2zm3.1-9H8.9V6c0-1.71 1.39-3.1 3.1-3.1 1.71 0 3.1 1.39 3.1 3.1v2z" fill="currentColor"/>
                    </svg>
                  </th>
                </tr>
              </thead>
              <tbody>
                {entries.length === 0 && (
                  <tr>
                    <td colSpan={7} style={{ textAlign: "center", color: "var(--op-text-muted)", padding: "2rem" }}>
                      No audit entries found
                    </td>
                  </tr>
                )}
                {entries.map(e => (
                  <tr key={e.id}>
                    <td style={{ fontSize: "0.8125rem", color: "var(--op-text-muted)", whiteSpace: "nowrap" }}>
                      {new Date(e.createdAt).toLocaleString()}
                    </td>
                    <td style={{ fontSize: "0.8125rem", color: "var(--op-text-muted)" }}>
                      {e.serviceName ?? "auth-service"}
                    </td>
                    <td>
                      <span className={`op-badge ${getActionColor(e.action)}`} style={{ fontSize: "0.65rem" }}>
                        {e.action}
                      </span>
                    </td>
                    <td style={{ fontSize: "0.8125rem", color: "var(--op-text-muted)" }}>
                      {e.resource
                        ? `${e.resource}${e.resourceId ? ` #${e.resourceId.slice(0, 8)}` : ""}`
                        : "—"}
                    </td>
                    <td>
                      {e.outcome ? (
                        <span className={`op-badge ${OUTCOME_COLORS[e.outcome] ?? "op-badge-neutral"}`} style={{ fontSize: "0.65rem" }}>
                          {e.outcome}
                        </span>
                      ) : "—"}
                    </td>
                    <td style={{ fontSize: "0.8125rem", color: "var(--op-text-muted)" }}>
                      {e.ipAddress ?? "—"}
                    </td>
                    <td style={{ textAlign: "center", fontSize: "0.75rem" }} title={e.contentHash ? `Hash: ${e.contentHash.slice(0, 16)}…` : "No hash"}>
                      {e.contentHash ? <Check size={14} /> : <span style={{ color: "var(--op-text-muted)" }}>—</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {totalPages > 1 && (
          <div style={{ padding: "0.75rem 1rem", borderTop: "1px solid var(--op-border)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontSize: "0.8125rem", color: "var(--op-text-muted)" }}>
              {total} total entries
            </span>
            <div style={{ display: "flex", gap: "0.5rem" }}>
              <button className="op-btn op-btn--ghost op-btn--sm" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>Previous</button>
              <span style={{ fontSize: "0.8125rem", padding: "0.25rem 0.5rem" }}>{page} / {totalPages}</span>
              <button className="op-btn op-btn--ghost op-btn--sm" disabled={page >= totalPages} onClick={() => setPage(p => p + 1)}>Next</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}


