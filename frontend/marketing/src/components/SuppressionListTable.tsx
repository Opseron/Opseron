import React, { useState, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import api from "@shared/lib/apiClient";

// ── Types ─────────────────────────────────────────────────────────────────────

export type SuppressionReason = "hard_bounce" | "unsubscribe" | "manual" | "spam_complaint";

export interface SuppressionEntry {
  id: string;
  email: string;
  reason: SuppressionReason;
  addedAt: string;
}

interface SuppressionListTableProps {
  entries: SuppressionEntry[];
  onAdd?: () => void;
  onDelete?: (email: string) => void;
  /** If provided, delete calls this API path instead of the default */
  deleteEndpoint?: (email: string) => string;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

const REASON_LABELS: Record<SuppressionReason, string> = {
  hard_bounce:    "Hard Bounce",
  unsubscribe:    "Unsubscribed",
  manual:         "Manual",
  spam_complaint: "Spam Complaint",
};

const REASON_BADGE: Record<SuppressionReason, string> = {
  hard_bounce:    "op-badge--danger",
  unsubscribe:    "op-badge--warning",
  manual:         "op-badge--neutral",
  spam_complaint: "op-badge--red",
};

function fmtDate(iso: string) {
  try {
    return new Date(iso).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
  } catch {
    return iso;
  }
}

const PAGE_SIZE = 20;

// ── Add Dialog ────────────────────────────────────────────────────────────────

function AddDialog({ onClose, onAdded }: { onClose: () => void; onAdded: () => void }) {
  const { t } = useTranslation("marketing");
  const [email, setEmail] = useState("");
  const [reason, setReason] = useState<SuppressionReason>("manual");
  const [error, setError] = useState("");

  const addMutation = useMutation({
    mutationFn: () =>
      api.post("/api/marketing/deliverability/suppression-list", { email, reason }).then((r) => r.data),
    onSuccess: () => {
      toast.success(t("suppression.addedToSuppression", { email }));
      onAdded();
      onClose();
    },
    onError: () => {
      toast.error(t("suppression.failedToAdd", "Failed to add address. It may already be suppressed."));
    },
  });

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = email.trim().toLowerCase();
    if (!trimmed || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setError(t("suppression.validEmailRequired", "Please enter a valid email address."));
      return;
    }
    setError("");
    addMutation.mutate();
  }

  return (
    <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="add-suppression-title">
      <div className="modal" style={{ maxWidth: 420 }}>
        <div className="modal-header">
          <h2 id="add-suppression-title">{t("suppression.addToList", "Add to Suppression List")}</h2>
          <button className="op-btn op-btn--ghost op-btn--icon op-btn--sm" onClick={onClose} aria-label="Close">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>
        <form onSubmit={handleSubmit}>
          <div className="modal-body" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <div className="op-form-group">
              <label className="op-form-label form-label-required" htmlFor="supp-email">Email Address</label>
              <input
                id="supp-email"
                type="email"
                className={`op-input${error ? " op-input--error" : ""}`}
                placeholder="contact@example.com"
                value={email}
                onChange={(e) => { setEmail(e.target.value); setError(""); }}
                autoFocus
              />
              {error && <span className="op-form-error">{error}</span>}
            </div>
            <div className="op-form-group">
              <label className="op-form-label" htmlFor="supp-reason">Reason</label>
              <select
                id="supp-reason"
                className="op-input"
                value={reason}
                onChange={(e) => setReason(e.target.value as SuppressionReason)}
              >
                {(Object.keys(REASON_LABELS) as SuppressionReason[]).map((r) => (
                  <option key={r} value={r}>{REASON_LABELS[r]}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="modal-footer">
            <button type="button" className="op-btn op-btn--secondary" onClick={onClose}>Cancel</button>
            <button type="submit" className="op-btn op-btn--primary" disabled={addMutation.isPending}>
              {addMutation.isPending ? t("actions.saving", "Saving…") : "Add to List"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ── Confirm Delete Dialog ─────────────────────────────────────────────────────

function ConfirmDeleteDialog({
  email,
  onClose,
  onConfirm,
  isDeleting,
}: {
  email: string;
  onClose: () => void;
  onConfirm: () => void;
  isDeleting: boolean;
}) {
  return (
    <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="confirm-delete-title">
      <div className="modal" style={{ maxWidth: 380 }}>
        <div className="modal-header">
          <h2 id="confirm-delete-title">Remove from Suppression List</h2>
          <button className="op-btn op-btn--ghost op-btn--icon op-btn--sm" onClick={onClose} aria-label="Close">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>
        <div className="modal-body">
          <p style={{ fontSize: 13, color: "var(--op-text)", lineHeight: 1.6 }}>
            Are you sure you want to remove <strong>{email}</strong> from the suppression list?
            This address may receive emails again.
          </p>
        </div>
        <div className="modal-footer">
          <button className="op-btn op-btn--secondary" onClick={onClose}>Cancel</button>
          <button className="op-btn op-btn--destructive" onClick={onConfirm} disabled={isDeleting}>
            {isDeleting ? "Removing…" : "Remove"}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Main Component ────────────────────────────────────────────────────────────

export default function SuppressionListTable({
  entries,
  onAdd,
  onDelete,
}: SuppressionListTableProps) {
  const { t: _t } = useTranslation();
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [reasonFilter, setReasonFilter] = useState<SuppressionReason | "">("");
  const [page, setPage] = useState(1);
  const [showAddDialog, setShowAddDialog] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);

  const deleteMutation = useMutation({
    mutationFn: (email: string) =>
      api.delete(`/api/marketing/deliverability/suppression-list/${encodeURIComponent(email)}`).then((r) => r.data),
    onSuccess: (_data, email) => {
      toast.success(`${email} removed from suppression list`);
      qc.invalidateQueries({ queryKey: ["suppression-list"] });
      onDelete?.(email);
      setDeleteTarget(null);
    },
    onError: () => {
      toast.error("Failed to remove address. Please try again.");
    },
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return entries.filter((e) => {
      const matchSearch = !q || (e.email ?? "").toLowerCase().includes(q);
      const matchReason = !reasonFilter || e.reason === reasonFilter;
      return matchSearch && matchReason;
    });
  }, [entries, search, reasonFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageEntries = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  function handleSearchChange(e: React.ChangeEvent<HTMLInputElement>) {
    setSearch(e.target.value);
    setPage(1);
  }

  function handleReasonChange(e: React.ChangeEvent<HTMLSelectElement>) {
    setReasonFilter(e.target.value as SuppressionReason | "");
    setPage(1);
  }

  return (
    <>
      {/* Toolbar */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 10,
          marginBottom: 14,
          flexWrap: "wrap",
        }}
      >
        {/* Search */}
        <div className="op-filter-bar" style={{ flex: "1 1 200px", minWidth: 160 }}>
          <span className="op-filter-bar__field">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
          </span>
          <input
            type="search"
            className="op-input"
            placeholder="Search by email…"
            value={search}
            onChange={handleSearchChange}
            style={{ paddingLeft: "2rem" }}
          />
        </div>

        {/* Reason filter */}
        <select
          className="op-input"
          style={{ width: "auto", minWidth: 150 }}
          value={reasonFilter}
          onChange={handleReasonChange}
          aria-label="Filter by reason"
        >
          <option value="">All Reasons</option>
          {(Object.keys(REASON_LABELS) as SuppressionReason[]).map((r) => (
            <option key={r} value={r}>{REASON_LABELS[r]}</option>
          ))}
        </select>

        <span style={{ fontSize: 12, color: "var(--op-muted)", marginLeft: "auto" }}>
          {filtered.length.toLocaleString()} {filtered.length === 1 ? "entry" : "entries"}
        </span>

        <button
          className="op-btn op-btn--primary op-btn--sm"
          onClick={() => { setShowAddDialog(true); onAdd?.(); }}
        >
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
            <line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" />
          </svg>
          Add Address
        </button>
      </div>

      {/* Table */}
      {pageEntries.length === 0 ? (
        <div className="op-empty-state" style={{ padding: "3rem 1rem" }}>
          <div className="op-empty-state__icon">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="var(--op-accent)" strokeWidth="1.5">
              <path d="M3 8l7.89 5.26a2 2 0 0 0 2.22 0L21 8M5 19h14a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2z" />
            </svg>
          </div>
          <div className="op-empty-state__title">
            {search || reasonFilter ? "No matching entries" : "Suppression list is empty"}
          </div>
          <div className="op-empty-state__description">
            {search || reasonFilter
              ? "Try adjusting your search or filter."
              : "Hard-bounced and unsubscribed addresses will appear here automatically."}
          </div>
        </div>
      ) : (
        <div className="op-table-container">
          <table className="op-table">
            <thead>
              <tr>
                <th>Email</th>
                <th>Reason</th>
                <th>Added</th>
                <th style={{ width: 60 }} />
              </tr>
            </thead>
            <tbody>
              {pageEntries.map((entry) => (
                <tr key={entry.id} style={{ cursor: "default" }}>
                  <td style={{ fontWeight: 500 }}>{entry.email}</td>
                  <td>
                    <span className={`op-badge ${REASON_BADGE[entry.reason]}`}>
                      {REASON_LABELS[entry.reason]}
                    </span>
                  </td>
                  <td style={{ color: "var(--op-muted)", fontSize: 12 }}>{fmtDate(entry.addedAt)}</td>
                  <td>
                    <button
                      className="op-btn op-btn--ghost op-btn--icon op-btn--sm"
                      title="Remove from suppression list"
                      aria-label={`Remove ${entry.email}`}
                      onClick={() => setDeleteTarget(entry.email)}
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--op-danger)" strokeWidth="2">
                        <polyline points="3 6 5 6 21 6" />
                        <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
                        <path d="M10 11v6M14 11v6" />
                        <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
                      </svg>
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Pagination */}
      {totalPages > 1 && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            marginTop: 12,
            fontSize: 12,
            color: "var(--op-muted)",
          }}
        >
          <span>
            Page {safePage} of {totalPages}
          </span>
          <div style={{ display: "flex", gap: 6 }}>
            <button
              className="op-btn op-btn--secondary op-btn--sm"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => p - 1)}
            >
              ← Prev
            </button>
            <button
              className="op-btn op-btn--secondary op-btn--sm"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => p + 1)}
            >
              Next →
            </button>
          </div>
        </div>
      )}

      {/* Dialogs */}
      {showAddDialog && (
        <AddDialog
          onClose={() => setShowAddDialog(false)}
          onAdded={() => qc.invalidateQueries({ queryKey: ["suppression-list"] })}
        />
      )}
      {deleteTarget && (
        <ConfirmDeleteDialog
          email={deleteTarget}
          onClose={() => setDeleteTarget(null)}
          onConfirm={() => deleteMutation.mutate(deleteTarget)}
          isDeleting={deleteMutation.isPending}
        />
      )}
    </>
  );
}

