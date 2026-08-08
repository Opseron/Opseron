import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import api from "@shared/lib/apiClient";

// ── Types ────────────────────────────────────────────────────────────────────

interface ApprovalHistoryEntry {
  id: string;
  approverName: string;
  approverId: string;
  decision: "approved" | "rejected" | "pending";
  comment?: string;
  timestamp: string;
  level?: number;
}

interface PendingQuote {
  id: string;
  quoteNumber: string;
  title: string;
  total: string;
  currency: string;
  status: string;
  updatedAt: string;
  approvalHistory?: ApprovalHistoryEntry[];
  pendingApproval: {
    id: string;
    requestedById: string;
    createdAt: string;
  } | null;
}

// ── API hooks ────────────────────────────────────────────────────────────────

function useApprovalsQueue() {
  return useQuery<PendingQuote[]>({
    queryKey: ["quotations", "approvals"],
    queryFn: () => api.get("/api/quotations/approvals").then(r => r.data),
  });
}

function useQuoteApprovalHistory(quoteId: string) {
  return useQuery<ApprovalHistoryEntry[]>({
    queryKey: ["quotations", quoteId, "approval-history"],
    queryFn: () =>
      api.get(`/api/quotations/${quoteId}`).then(r => {
        const q = r.data;
        return (q.approvalHistory ?? []) as ApprovalHistoryEntry[];
      }),
    enabled: !!quoteId,
  });
}

function useApproveQuote() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, comment }: { id: string; comment?: string }) =>
      api.post(`/api/quotations/${id}/approve`, { comment }).then(r => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["quotations"] });
      toast.success("Quote approved");
    },
    onError: () => toast.error("Failed to approve quote"),
  });
}

function useRejectQuote() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, reason, comment }: { id: string; reason: string; comment?: string }) =>
      api.post(`/api/quotations/${id}/reject`, { reason, comment }).then(r => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["quotations"] });
      toast.success("Quote rejected");
    },
    onError: () => toast.error("Failed to reject quote"),
  });
}

function useBulkApprove() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ ids, comment }: { ids: string[]; comment?: string }) => {
      const results = await Promise.allSettled(
        ids.map(id => api.post(`/api/quotations/${id}/approve`, { comment }).then(r => r.data))
      );
      const failed = results.filter(r => r.status === "rejected").length;
      if (failed > 0) throw new Error(`${failed} approval(s) failed`);
      return results;
    },
    onSuccess: (_data, vars) => {
      qc.invalidateQueries({ queryKey: ["quotations"] });
      toast.success(`${vars.ids.length} quote(s) approved`);
    },
    onError: (err: Error) => toast.error(err.message ?? "Bulk approve failed"),
  });
}

// ── Decision Modal ───────────────────────────────────────────────────────────

interface DecisionModalProps {
  mode: "approve" | "reject";
  quote: PendingQuote;
  onConfirm: (comment: string, reason?: string) => void;
  onClose: () => void;
  isPending: boolean;
}

function DecisionModal({ mode, quote, onConfirm, onClose, isPending }: DecisionModalProps) {
  const [comment, setComment] = useState("");
  const [reason, setReason] = useState("");

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    onConfirm(comment, reason);
  }

  const isApprove = mode === "approve";

  return (
    <div
      style={{
        position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)",
        zIndex: 1000, display: "flex", alignItems: "center", justifyContent: "center",
      }}
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="op-section-card" style={{ width: "min(480px, 95vw)" }}>
        <div className="op-section-card__header" style={{ justifyContent: "space-between" }}>
          <span className="op-section-card__title">
            {isApprove ? "Approve quote" : "Reject quote"}
          </span>
          <button className="op-btn op-btn--ghost" onClick={onClose}>Close</button>
        </div>
        <form onSubmit={handleSubmit}>
          <div className="op-section-card__body" style={{ display: "flex", flexDirection: "column", gap: "var(--op-space-4)" }}>
            <p className="text-sm">
              {isApprove ? "Approving" : "Rejecting"}:{" "}
              <strong>{quote.title}</strong>{" "}
              <span className="text-muted">#{quote.quoteNumber}</span>
            </p>

            {!isApprove && (
              <div>
                <label className="op-input__label">
                  Reason <span style={{ color: "var(--op-danger)" }}>*</span>
                </label>
                <textarea
                  className="op-input"
                  rows={2}
                  value={reason}
                  onChange={e => setReason(e.target.value)}
                  placeholder="Why is this quote being rejected?"
                  required
                  style={{ resize: "vertical" }}
                />
              </div>
            )}

            <div>
              <label className="op-input__label">Comment (optional)</label>
              <textarea
                className="op-input"
                rows={3}
                value={comment}
                onChange={e => setComment(e.target.value)}
                placeholder={
                  isApprove
                    ? "Add a note for the record..."
                    : "Additional context for the requester..."
                }
                style={{ resize: "vertical" }}
              />
            </div>
          </div>
          <div className="op-section-card__footer" style={{ justifyContent: "flex-end", gap: "var(--op-space-2)" }}>
            <button type="button" className="op-btn op-btn--secondary" onClick={onClose}>
              Cancel
            </button>
            <button
              type="submit"
              className="op-btn op-btn--primary"
              disabled={isPending || (!isApprove && !reason.trim())}
              style={
                !isApprove
                  ? { background: "var(--op-danger)", borderColor: "var(--op-danger)" }
                  : undefined
              }
            >
              {isPending
                ? isApprove ? "Approving..." : "Rejecting..."
                : isApprove ? "Confirm Approve" : "Confirm Reject"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ── Bulk Approve Confirmation Dialog ─────────────────────────────────────────

interface BulkConfirmProps {
  count: number;
  onConfirm: (comment: string) => void;
  onClose: () => void;
  isPending: boolean;
}

function BulkApproveDialog({ count, onConfirm, onClose, isPending }: BulkConfirmProps) {
  const [comment, setComment] = useState("");

  return (
    <div
      style={{
        position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)",
        zIndex: 1000, display: "flex", alignItems: "center", justifyContent: "center",
      }}
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="op-section-card" style={{ width: "min(440px, 95vw)" }}>
        <div className="op-section-card__header" style={{ justifyContent: "space-between" }}>
          <span className="op-section-card__title">Bulk Approve {count} Quote{count !== 1 ? "s" : ""}</span>
          <button className="op-btn op-btn--ghost" onClick={onClose}>Close</button>
        </div>
        <div className="op-section-card__body" style={{ display: "flex", flexDirection: "column", gap: "var(--op-space-4)" }}>
          <p className="text-sm text-muted">
            You are about to approve <strong>{count}</strong> quote{count !== 1 ? "s" : ""} at once.
            This action cannot be undone.
          </p>
          <div>
            <label className="op-input__label">Comment (optional)</label>
            <textarea
              className="op-input"
              rows={3}
              value={comment}
              onChange={e => setComment(e.target.value)}
              placeholder="Add a note applied to all approvals..."
              style={{ resize: "vertical" }}
            />
          </div>
        </div>
        <div className="op-section-card__footer" style={{ justifyContent: "flex-end", gap: "var(--op-space-2)" }}>
          <button className="op-btn op-btn--secondary" onClick={onClose}>Cancel</button>
          <button
            className="op-btn op-btn--primary"
            onClick={() => onConfirm(comment)}
            disabled={isPending}
          >
            {isPending ? "Approving..." : `Approve ${count} Quote${count !== 1 ? "s" : ""}`}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Approval History Timeline ─────────────────────────────────────────────────

interface ApprovalTimelineProps {
  quoteId: string;
}

function ApprovalTimeline({ quoteId }: ApprovalTimelineProps) {
  const { data: history = [], isLoading } = useQuoteApprovalHistory(quoteId);

  const DECISION_STYLES: Record<string, { color: string; bg: string; icon: string }> = {
    approved: { color: "var(--op-success)", bg: "var(--op-success-bg)", icon: "A" },
    rejected: { color: "var(--op-danger)", bg: "var(--op-danger-bg)", icon: "R" },
    pending:  { color: "var(--op-warning)", bg: "var(--op-warning-bg)", icon: "…" },
  };

  if (isLoading) {
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: "var(--op-space-2)", padding: "var(--op-space-3) 0" }}>
        {[1, 2].map(i => (
          <div key={i} className="op-skeleton" style={{ height: "48px", borderRadius: "var(--op-radius-lg)" }} />
        ))}
      </div>
    );
  }

  if (history.length === 0) {
    return (
      <p className="text-muted text-sm" style={{ padding: "var(--op-space-3) 0" }}>
        No approval history yet.
      </p>
    );
  }

  return (
    <div style={{ position: "relative", paddingLeft: "var(--op-space-6)" }}>
      {/* Vertical line */}
      <div
        style={{
          position: "absolute", left: "11px", top: "8px",
          bottom: "8px", width: "2px",
          background: "var(--op-border)",
        }}
      />
      <div style={{ display: "flex", flexDirection: "column", gap: "var(--op-space-4)" }}>
        {history.map((entry, idx) => {
          const style = DECISION_STYLES[entry.decision] ?? DECISION_STYLES.pending;
          return (
            <div key={entry.id ?? idx} style={{ position: "relative", display: "flex", gap: "var(--op-space-3)" }}>
              {/* Dot */}
              <div
                style={{
                  position: "absolute", left: "-22px", top: "2px",
                  width: "22px", height: "22px", borderRadius: "50%",
                  background: style.bg, border: `2px solid ${style.color}`,
                  display: "flex", alignItems: "center", justifyContent: "center",
                  fontSize: "0.65rem", flexShrink: 0,
                }}
              >
                {style.icon}
              </div>
              {/* Content */}
              <div style={{ flex: 1 }}>
                <div style={{ display: "flex", alignItems: "center", gap: "var(--op-space-2)", flexWrap: "wrap" }}>
                  <span style={{ fontWeight: 600, fontSize: "0.875rem" }}>{entry.approverName}</span>
                  <span
                    style={{
                      fontSize: "0.75rem", fontWeight: 600,
                      color: style.color, background: style.bg,
                      padding: "0.1rem 0.5rem", borderRadius: "9999px",
                    }}
                  >
                    {entry.decision.charAt(0).toUpperCase() + entry.decision.slice(1)}
                  </span>
                  {entry.level !== undefined && (
                    <span className="text-muted" style={{ fontSize: "0.75rem" }}>
                      Level {entry.level}
                    </span>
                  )}
                  <span className="text-muted" style={{ fontSize: "0.75rem", marginLeft: "auto" }}>
                    {new Date(entry.timestamp).toLocaleString()}
                  </span>
                </div>
                {entry.comment && (
                  <p
                    className="text-sm text-muted"
                    style={{
                      marginTop: "var(--op-space-1)",
                      padding: "var(--op-space-2) var(--op-space-3)",
                      background: "var(--op-gray-50)",
                      borderRadius: "var(--op-radius-lg)",
                      borderLeft: `3px solid ${style.color}`,
                    }}
                  >
                    &quot;{entry.comment}&quot;
                  </p>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ── Quote Row ─────────────────────────────────────────────────────────────────

interface QuoteRowProps {
  quote: PendingQuote;
  selected: boolean;
  onToggle: () => void;
  onApprove: (q: PendingQuote) => void;
  onReject: (q: PendingQuote) => void;
  onNavigate: (id: string) => void;
}

function QuoteRow({ quote, selected, onToggle, onApprove, onReject, onNavigate }: QuoteRowProps) {
  const [expanded, setExpanded] = useState(false);

  return (
    <div
      className="op-section-card"
      style={{
        padding: "var(--op-space-4)",
        border: selected ? "2px solid var(--op-accent)" : undefined,
        transition: "border-color 0.15s",
      }}
    >
      <div style={{ display: "flex", alignItems: "flex-start", gap: "var(--op-space-3)", flexWrap: "wrap" }}>
        {/* Checkbox */}
        <input
          type="checkbox"
          checked={selected}
          onChange={onToggle}
          style={{ marginTop: "3px", cursor: "pointer", width: "16px", height: "16px", flexShrink: 0 }}
          aria-label={`Select ${quote.title}`}
        />

        {/* Info */}
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: "var(--op-space-2)", marginBottom: "var(--op-space-1)" }}>
            <span style={{ fontWeight: 600 }}>{quote.title}</span>
            <span className="text-muted text-sm">#{quote.quoteNumber}</span>
          </div>
          <div style={{ display: "flex", gap: "var(--op-space-4)", fontSize: "0.875rem", color: "var(--op-muted)" }}>
            <span>
              Value:{" "}
              <strong style={{ color: "var(--op-text)" }}>
                {quote.currency} {parseFloat(quote.total).toLocaleString()}
              </strong>
            </span>
            <span>Submitted: {new Date(quote.updatedAt).toLocaleDateString()}</span>
          </div>
        </div>

        {/* Actions */}
        <div style={{ display: "flex", gap: "var(--op-space-2)", flexShrink: 0, alignItems: "center" }}>
          <button
            className="op-btn op-btn--ghost"
            style={{ fontSize: "0.8rem", padding: "0.25rem 0.5rem" }}
            onClick={() => setExpanded(v => !v)}
            aria-expanded={expanded}
          >
            {expanded ? "▲ History" : "▼ History"}
          </button>
          <button
            className="op-btn op-btn--secondary"
            style={{ fontSize: "0.875rem" }}
            onClick={() => onNavigate(quote.id)}
          >
            View
          </button>
          <button
            className="op-btn op-btn--secondary"
            style={{ fontSize: "0.875rem", color: "var(--op-danger)" }}
            onClick={() => onReject(quote)}
          >
            Reject
          </button>
          <button
            className="op-btn op-btn--primary"
            style={{ fontSize: "0.875rem" }}
            onClick={() => onApprove(quote)}
          >
            Approve
          </button>
        </div>
      </div>

      {/* Expandable approval history */}
      {expanded && (
        <div
          style={{
            marginTop: "var(--op-space-4)",
            paddingTop: "var(--op-space-4)",
            borderTop: "1px solid var(--op-border)",
          }}
        >
          <p style={{ fontSize: "0.8rem", fontWeight: 600, marginBottom: "var(--op-space-3)", color: "var(--op-muted)" }}>
            APPROVAL HISTORY
          </p>
          <ApprovalTimeline quoteId={quote.id} />
        </div>
      )}
    </div>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────────

export default function QuotationApprovals() {
  const { t: _t } = useTranslation();
  const navigate = useNavigate();
  const { data: quotes = [], isLoading } = useApprovalsQueue();
  const approve = useApproveQuote();
  const reject = useRejectQuote();
  const bulkApprove = useBulkApprove();

  // Selection state
  const [selected, setSelected] = useState<Set<string>>(new Set());

  // Decision modal state
  const [decisionModal, setDecisionModal] = useState<{
    mode: "approve" | "reject";
    quote: PendingQuote;
  } | null>(null);

  // Bulk confirm dialog
  const [showBulkDialog, setShowBulkDialog] = useState(false);

  // ── Selection helpers ──────────────────────────────────────────────────────
  const allSelected = quotes.length > 0 && selected.size === quotes.length;
  const someSelected = selected.size > 0 && !allSelected;

  function toggleAll() {
    if (allSelected) {
      setSelected(new Set());
    } else {
      setSelected(new Set(quotes.map(q => q.id)));
    }
  }

  function toggleOne(id: string) {
    setSelected(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  // ── Decision handlers ──────────────────────────────────────────────────────
  function handleDecisionConfirm(comment: string, reason?: string) {
    if (!decisionModal) return;
    const { mode, quote } = decisionModal;

    if (mode === "approve") {
      approve.mutate({ id: quote.id, comment }, {
        onSuccess: () => setDecisionModal(null),
      });
    } else {
      reject.mutate({ id: quote.id, reason: reason ?? "", comment }, {
        onSuccess: () => setDecisionModal(null),
      });
    }
  }

  function handleBulkApproveConfirm(comment: string) {
    bulkApprove.mutate(
      { ids: Array.from(selected), comment },
      {
        onSuccess: () => {
          setSelected(new Set());
          setShowBulkDialog(false);
        },
      }
    );
  }

  // ── Render ─────────────────────────────────────────────────────────────────
  return (
    <div style={{ padding: "var(--op-space-6)" }}>
      {/* Header */}
      <div
        style={{
          display: "flex", alignItems: "center", justifyContent: "space-between",
          marginBottom: "var(--op-space-6)", flexWrap: "wrap", gap: "var(--op-space-3)",
        }}
      >
        <div>
          <h1 style={{ fontSize: "1.5rem", fontWeight: 700, margin: 0 }}>Approval Queue</h1>
          <p className="text-muted text-sm" style={{ marginTop: "var(--op-space-1)" }}>
            Quotes pending your review
          </p>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: "var(--op-space-3)" }}>
          {selected.size > 0 && (
            <button
              className="op-btn op-btn--primary"
              onClick={() => setShowBulkDialog(true)}
              disabled={bulkApprove.isPending}
            >
              Bulk approve ({selected.size})
            </button>
          )}
          <span
            style={{
              background: "var(--op-warning-bg)",
              color: "var(--op-warning)",
              padding: "0.25rem 0.75rem",
              borderRadius: "9999px",
              fontSize: "0.875rem",
              fontWeight: 600,
            }}
          >
            {quotes.length} pending
          </span>
        </div>
      </div>

      {/* Loading skeletons */}
      {isLoading ? (
        <div style={{ display: "flex", flexDirection: "column", gap: "var(--op-space-3)" }}>
          {[1, 2, 3].map(i => (
            <div key={i} className="op-section-card op-skeleton" style={{ height: "80px" }} />
          ))}
        </div>
      ) : quotes.length === 0 ? (
        /* Empty state */
        <div className="op-section-card" style={{ textAlign: "center", padding: "var(--op-space-12)" }}>
          <p style={{ fontWeight: 600, marginBottom: "var(--op-space-1)" }}>All caught up</p>
          <p className="text-muted text-sm">No quotes are pending approval.</p>
        </div>
      ) : (
        <>
          {/* Select-all toolbar */}
          <div
            style={{
              display: "flex", alignItems: "center", gap: "var(--op-space-3)",
              marginBottom: "var(--op-space-3)",
              padding: "var(--op-space-2) var(--op-space-3)",
              background: "var(--op-gray-50)",
              borderRadius: "var(--op-radius-lg)",
              border: "1px solid var(--op-border)",
            }}
          >
            <input
              type="checkbox"
              checked={allSelected}
              ref={el => { if (el) el.indeterminate = someSelected; }}
              onChange={toggleAll}
              style={{ cursor: "pointer", width: "16px", height: "16px" }}
              aria-label="Select all quotes"
            />
            <span className="text-sm text-muted">
              {selected.size === 0
                ? `Select all ${quotes.length} quotes`
                : `${selected.size} of ${quotes.length} selected`}
            </span>
            {selected.size > 0 && (
              <button
                className="op-btn op-btn--ghost"
                style={{ fontSize: "0.8rem", padding: "0.2rem 0.5rem", marginLeft: "auto" }}
                onClick={() => setSelected(new Set())}
              >
                Clear selection
              </button>
            )}
          </div>

          {/* Quote list */}
          <div style={{ display: "flex", flexDirection: "column", gap: "var(--op-space-3)" }}>
            {quotes.map(q => (
              <QuoteRow
                key={q.id}
                quote={q}
                selected={selected.has(q.id)}
                onToggle={() => toggleOne(q.id)}
                onApprove={quote => setDecisionModal({ mode: "approve", quote })}
                onReject={quote => setDecisionModal({ mode: "reject", quote })}
                onNavigate={id => navigate(`/quotations/list/${id}`)}
              />
            ))}
          </div>
        </>
      )}

      {/* Decision modal (approve / reject with comment) */}
      {decisionModal && (
        <DecisionModal
          mode={decisionModal.mode}
          quote={decisionModal.quote}
          onConfirm={handleDecisionConfirm}
          onClose={() => setDecisionModal(null)}
          isPending={approve.isPending || reject.isPending}
        />
      )}

      {/* Bulk approve confirmation dialog */}
      {showBulkDialog && (
        <BulkApproveDialog
          count={selected.size}
          onConfirm={handleBulkApproveConfirm}
          onClose={() => setShowBulkDialog(false)}
          isPending={bulkApprove.isPending}
        />
      )}
    </div>
  );
}