import React from "react";
import { useTranslation } from "react-i18next";
import { useParams, useNavigate, Outlet } from "react-router-dom";
import { isUuid } from "@shared/lib/isUuid";
import { useTicket, useUpdateTicket, useDeleteTicket, useEscalateTicket, useUsers } from "../hooks";
import { RecordDetailShell } from "@shared/components/RecordDetailShell";
import { QueryStaleBanner } from "@shared/components/QueryStaleBanner";
import { useCollabStream } from "@shared/hooks/useCollabStream";
import { customFetch } from "@workspace/api-client-react";
import { toast } from "sonner";
import SlaCountdown from "../components/SlaCountdown";

const STATUS_CFG: Record<string, { label: string; color: "blue" | "yellow" | "gray" | "green" | "red"; textColor: string; bg: string }> = {
  open:             { label: "Open",             color: "blue",   bg: "var(--op-badge-blue-bg)",   textColor: "var(--op-badge-blue)" },
  in_progress:      { label: "In Progress",      color: "yellow", bg: "var(--op-badge-amber-bg)",  textColor: "var(--op-warning)" },
  pending_customer: { label: "Pending Customer", color: "yellow", bg: "var(--op-badge-amber-bg)",  textColor: "var(--op-warning)" },
  pending_vendor:   { label: "Pending Vendor",   color: "gray",   bg: "var(--op-badge-gray-bg)",   textColor: "var(--op-badge-gray)" },
  resolved:         { label: "Resolved",         color: "green",  bg: "var(--op-badge-green-bg)",  textColor: "var(--op-success)" },
  closed:           { label: "Closed",           color: "gray",   bg: "var(--op-badge-gray-bg)",   textColor: "var(--op-badge-gray)" },
};

const PRIORITY_CFG: Record<string, { label: string; color: string; bg: string }> = {
  critical: { label: "Critical", color: "var(--op-danger)", bg: "var(--op-badge-red-bg)" },
  high:     { label: "High",     color: "var(--op-chart-2)", bg: "var(--op-badge-amber-bg)" },
  medium:   { label: "Medium",   color: "var(--op-info)", bg: "var(--op-badge-blue-bg)" },
  low:      { label: "Low",      color: "var(--op-muted)", bg: "var(--op-badge-gray-bg)" },
};

const VALID_TRANSITIONS: Record<string, string[]> = {
  open:             ["in_progress", "resolved"],
  in_progress:      ["pending_customer", "pending_vendor", "resolved"],
  pending_customer: ["in_progress", "resolved"],
  pending_vendor:   ["in_progress", "resolved"],
  resolved:         ["closed"],
  closed:           [],
};

const STATUS_OPTIONS = ["open", "in_progress", "pending_customer", "pending_vendor", "resolved", "closed"];
const PRIORITY_OPTIONS = ["low", "medium", "high", "critical"];
const TYPE_OPTIONS = ["incident", "problem", "request", "question", "task"];

function UserPicker({ value, onChange, label }: { value: string; onChange: (id: string) => void; label: string }) {
  const { t } = useTranslation();
  const [search, setSearch] = React.useState("");
  const [open, setOpen] = React.useState(false);
  const { data } = useUsers();
  const users: Record<string, unknown>[] = Array.isArray(data)
    ? data : ((data as { users?: Record<string, unknown>[] } | undefined)?.users ?? (data as { data?: Record<string, unknown>[] } | undefined)?.data ?? []);
  const filtered = users.filter(u => {
    const name = `${String(u.firstName ?? "")} ${String(u.lastName ?? "")}`.trim().toLowerCase();
    const email = String(u.email ?? "").toLowerCase();
    const q = search.toLowerCase();
    return !q || name.includes(q) || email.includes(q);
  }).slice(0, 8);
  const selected = users.find(u => String(u.id) === value);
  const displayName = selected ? `${selected.firstName ?? ""} ${selected.lastName ?? ""}`.trim() || String(selected.email ?? "") : "";

  return (
    <div style={{ position: "relative" }}>
      <label style={{ fontSize: 11, fontWeight: 700, color: "var(--op-muted)", textTransform: "uppercase", letterSpacing: "0.04em", display: "block", marginBottom: 2 }}>
        {label}
      </label>
      <input
        className="op-input"
        style={{ fontSize: "0.8rem", padding: "var(--op-space-1) var(--op-space-2)" }}
        value={open ? search : (displayName || t("tickets.unassigned", "Unassigned"))}
        placeholder={t("tickets.searchUser", "Search user\u2026")}
        onFocus={() => { setOpen(true); setSearch(""); }}
        onBlur={() => setTimeout(() => setOpen(false), 180)}
        onChange={e => { setSearch(e.target.value); setOpen(true); }}
      />
      {open && filtered.length > 0 && (
        <div style={{
          position: "absolute", top: "100%", left: 0, right: 0, zIndex: 50,
          background: "var(--op-bg-card)", border: "1px solid var(--op-border)",
          borderRadius: "var(--op-radius-md)", boxShadow: "var(--op-shadow-md)",
          maxHeight: 200, overflow: "auto", marginTop: 2,
        }}>
          <button
            type="button"
            style={{ width: "100%", textAlign: "left", padding: "6px 10px", fontSize: "0.8rem", background: "none", border: "none", cursor: "pointer", color: "var(--op-muted)" }}
            onMouseDown={() => { onChange(""); setOpen(false); setSearch(""); }}
          >
            {t("tickets.unassigned", "Unassigned")}
          </button>
          {filtered.map(u => {
            const name = `${u.firstName ?? ""} ${u.lastName ?? ""}`.trim() || String(u.email ?? "Unknown");
            return (
              <button
                key={String(u.id)}
                type="button"
                style={{
                  width: "100%", textAlign: "left", padding: "6px 10px", fontSize: "0.8rem",
                  background: String(u.id) === value ? "var(--op-accent-lt)" : "transparent",
                  border: "none", cursor: "pointer", color: "var(--op-text)",
                  display: "flex", alignItems: "center", gap: 6,
                }}
                onMouseDown={() => { onChange(String(u.id)); setOpen(false); setSearch(""); }}
              >
                <span style={{
                  width: 20, height: 20, borderRadius: "50%",
                  background: `hsl(${name.split("").reduce((a, c) => a + c.charCodeAt(0), 0) % 360}, 55%, 75%)`,
                  color: "#333", display: "inline-flex", alignItems: "center", justifyContent: "center",
                  fontSize: 9, fontWeight: 700, flexShrink: 0,
                }}>
                  {name.split(" ").map(w => w[0]).filter(Boolean).slice(0, 2).join("").toUpperCase() || "?"}
                </span>
                <span style={{ flex: 1 }}>{name}</span>
                {Boolean(u.email) && <span style={{ fontSize: "0.65rem", color: "var(--op-muted)" }}>{String(u.email)}</span>}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function EscalationModal({ open, onClose, ticketId }: { open: boolean; onClose: () => void; ticketId: string }) {
  const { t } = useTranslation();
  const [escalatedToId, setEscalatedToId] = React.useState("");
  const [reason, setReason] = React.useState("");
  const { data } = useUsers();
  const [submitting, setSubmitting] = React.useState(false);
  const users: Record<string, unknown>[] = Array.isArray(data)
    ? data : ((data as { users?: Record<string, unknown>[] } | undefined)?.users ?? (data as { data?: Record<string, unknown>[] } | undefined)?.data ?? []);

  if (!open) return null;

  const handleEscalate = async () => {
    if (!reason.trim()) { toast.error("Reason is required"); return; }
    setSubmitting(true);
    try {
      await customFetch(`/api/tickets/${ticketId}/escalate`, {
        method: "POST",
        body: JSON.stringify({ escalatedToId: escalatedToId || undefined, reason: reason.trim() }),
      });
      toast.success(t("tickets.escalated", "Ticket escalated"));
      onClose();
    } catch {
      toast.error(t("tickets.escalateFailed", "Failed to escalate ticket"));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <div className="op-backdrop" onClick={onClose} />
      <div style={{
        position: "fixed", top: "50%", left: "50%", transform: "translate(-50%, -50%)",
        zIndex: 1000, width: "90%", maxWidth: 420,
        background: "var(--op-bg-card)", border: "1px solid var(--op-border)",
        borderRadius: "var(--op-radius-lg)", boxShadow: "var(--op-shadow-xl)",
        padding: "var(--op-space-6)",
      }}>
        <h2 style={{ fontSize: "var(--op-text-lg)", fontWeight: 700, marginBottom: "var(--op-space-4)" }}>
          {t("tickets.escalateTicket", "Escalate Ticket")}
        </h2>
        <div style={{ display: "flex", flexDirection: "column", gap: "var(--op-space-4)" }}>
          <div>
            <label style={{ fontSize: 11, fontWeight: 700, color: "var(--op-muted)", textTransform: "uppercase", letterSpacing: "0.04em", display: "block", marginBottom: 2 }}>
              {t("tickets.assignTo", "Assign to (optional)")}
            </label>
            <select className="op-input" style={{ fontSize: "0.8rem" }} value={escalatedToId} onChange={e => setEscalatedToId(e.target.value)}>
              <option value="">{t("tickets.unassigned", "Unassigned")}</option>
              {users.map(u => (
                <option key={String(u.id ?? u.userId)} value={String(u.id ?? u.userId)}>
                  {`${u.firstName ?? ""} ${u.lastName ?? ""}`.trim() || String(u.email ?? "")}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label style={{ fontSize: 11, fontWeight: 700, color: "var(--op-muted)", textTransform: "uppercase", letterSpacing: "0.04em", display: "block", marginBottom: 2 }}>
              {t("tickets.reason", "Reason")} *
            </label>
            <textarea
              className="op-input"
              rows={3}
              placeholder={t("tickets.reasonPlaceholder", "Why is this ticket being escalated?")}
              value={reason}
              onChange={e => setReason(e.target.value)}
            />
          </div>
        </div>
        <div className="op-flex-gap-3" style={{ justifyContent: "flex-end", marginTop: "var(--op-space-5)" }}>
          <button className="op-btn op-btn--ghost op-btn--sm" onClick={onClose}>{t("actions.cancel", "Cancel")}</button>
          <button className="op-btn op-btn--primary op-btn--sm" disabled={submitting || !reason.trim()} onClick={handleEscalate}>
            {submitting ? t("actions.sending", "Escalating\u2026") : t("tickets.escalate", "Escalate")}
          </button>
        </div>
      </div>
    </>
  );
}

export default function TicketDetail() {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const idSafe = id ?? "";
  const idOk = !!id && isUuid(id);

  const { data: ticket, isLoading, dataUpdatedAt, refetch, isFetching } = useTicket(idSafe);
  const updateTicket = useUpdateTicket();
  const deleteTicket = useDeleteTicket();
  const isPinResetTicket = String(ticket?.title ?? "").includes("Lock Screen PIN Reset Request");
  const [clearingPin, setClearingPin] = React.useState(false);
  const [escModalOpen, setEscModalOpen] = React.useState(false);

  useCollabStream("ticket", idSafe, {
    enabled: idOk,
    onEvent: (e) => { if (e.type === "update") void refetch(); },
  });

  if (!idOk) {
    return (
      <div className="op-alert op-alert--warning" style={{ margin: "1rem" }}>
        {t("common.invalidLink", "This link is not valid.")}{" "}
        <button type="button" className="op-btn op-btn--neutral op-btn--sm" onClick={() => navigate("/tickets/list")}>
          {t("actions.backToList", "Back to list")}
        </button>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="op-page" style={{ alignItems: "center", justifyContent: "center", minHeight: "12rem" }}>
        <div className="op-spinner" />
      </div>
    );
  }

  if (!ticket) return <div className="op-alert op-alert--danger">{t("tickets.notFound", "Ticket not found")}</div>;

  const base = `/tickets/list/${id}`;
  const status = String(ticket.status ?? "open");
  const priority = String(ticket.priority ?? "medium");
  const statusCfg = STATUS_CFG[status] ?? { label: status, color: "gray" as const, bg: "var(--op-bg)", textColor: "var(--op-secondary)" };
  const validTransitions = VALID_TRANSITIONS[status] ?? [];
  const isOpen = !["resolved", "closed"].includes(status);
  const _canClose = status === "resolved";

  const handleFieldChange = (field: string, value: string) => {
    updateTicket.mutate({ id: id!, [field]: field === "assignedToId" && !value ? null : value });
  };

  const handleDelete = () => {
    if (!confirm(t("tickets.deleteConfirm", "Are you sure you want to delete this ticket? This cannot be undone."))) return;
    deleteTicket.mutate(id!, {
      onSuccess: () => { toast.success(t("tickets.deleted", "Ticket deleted")); navigate("/tickets/list"); },
      onError: () => toast.error(t("tickets.deleteFailed", "Failed to delete ticket")),
    });
  };

  const handleClearPin = async () => {
    if (!ticket?.reportedById) return;
    setClearingPin(true);
    try {
      await customFetch("/api/auth/lock-screen/clear-pin", {
        method: "POST",
        body: JSON.stringify({ userId: ticket.reportedById }),
      });
      toast.success(t("common.success", "PIN reset successfully"));
      void refetch();
    } catch {
      toast.error(t("common.error", "Failed to reset PIN"));
    } finally {
      setClearingPin(false);
    }
  };

  const actions = [
    ...(isPinResetTicket
      ? [{ label: clearingPin ? t("actions.sending", "Resetting\u2026") : t("tickets.resetPin", "Reset User's PIN"), onClick: handleClearPin, variant: "secondary" as const }]
      : []),
    ...(isOpen && priority === "critical"
      ? [{ label: t("tickets.escalate", "Escalate"), onClick: () => setEscModalOpen(true), variant: "secondary" as const }]
      : isOpen
        ? [{ label: t("tickets.escalate", "Escalate"), onClick: () => setEscModalOpen(true), variant: "secondary" as const }]
        : []),
    ...(validTransitions.length > 0
      ? validTransitions.map(s => ({
          label: s === "in_progress" ? t("tickets.start", "Start")
            : s === "resolved" ? t("tickets.resolve", "Resolve")
            : s === "pending_customer" ? t("tickets.pendingCustomer", "Pending Customer")
            : s === "pending_vendor" ? t("tickets.pendingVendor", "Pending Vendor")
            : s === "closed" ? t("actions.close", "Close")
            : s.replace(/_/g, " "),
          onClick: () => updateTicket.mutate({ id: id!, status: s }),
          variant: (s === "resolved" || s === "closed" ? "primary" : "secondary") as "primary" | "secondary",
        }))
      : []),
    { label: t("common.delete", "Delete"), onClick: handleDelete, variant: "danger" as const },
  ];

  const tabs = [
    { id: "overview",           label: t("common.overview", "Overview"),                   href: `${base}/overview` },
    { id: "comments",           label: t("tickets.comments", "Comments"),                  href: `${base}/comments` },
    { id: "related",            label: t("common.related", "Related"),                     href: `${base}/related` },
    { id: "suggested-articles", label: t("tickets.suggestedArticles", "Suggested Articles"), href: `${base}/suggested-articles` },
    { id: "sla",                label: t("tickets.sla", "SLA"),                            href: `${base}/sla` },
    { id: "files",              label: t("common.files", "Files"),                         href: `${base}/files` },
    { id: "activity",           label: t("common.activity", "Activity"),                   href: `${base}/activity` },
  ];

  const priorityCfg = PRIORITY_CFG[priority] ?? PRIORITY_CFG.medium;

  return (
    <>
      <QueryStaleBanner dataUpdatedAt={dataUpdatedAt} onRefresh={() => void refetch()} isFetching={isFetching} />

      <RecordDetailShell
        breadcrumbs={[
          { label: t("nav.tickets", "Tickets"), href: "/tickets" },
          { label: t("tickets.list", "Tickets List"), href: "/tickets/list" },
          { label: String(ticket.title ?? ticket.subject ?? id), href: base },
        ]}
        title={String(ticket.title ?? ticket.subject ?? "—")}
        subtitle={ticket.ticketNumber ? String(ticket.ticketNumber) : undefined}
        status={{ label: statusCfg.label, color: statusCfg.color }}
        actions={actions}
        tabs={tabs}
      >
        <div className="layout-sidebar">
          <div style={{ minWidth: 0 }}>
            <Outlet />
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: "var(--op-space-4)" }}>
            <div className="op-section-card" style={{ padding: "var(--op-space-4)" }}>
              <div style={{ fontSize: "0.75rem", fontWeight: 700, color: "var(--op-muted)", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: "var(--op-space-3)" }}>
                {t("tickets.properties", "Properties")}
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: "var(--op-space-3)" }}>
                {/* Status */}
                <div>
                  <label style={{ fontSize: 11, fontWeight: 700, color: "var(--op-muted)", textTransform: "uppercase", letterSpacing: "0.04em", display: "block", marginBottom: 2 }}>
                    {t("common.status", "Status")}
                  </label>
                  <select
                    className="op-input"
                    style={{ fontSize: "0.8rem", padding: "var(--op-space-1) var(--op-space-2)" }}
                    value={status}
                    onChange={e => handleFieldChange("status", e.target.value)}
                  >
                    {STATUS_OPTIONS.map(s => (
                      <option key={s} value={s}>{STATUS_CFG[s]?.label ?? s.replace(/_/g, " ")}</option>
                    ))}
                  </select>
                </div>
                {/* Priority */}
                <div>
                  <label style={{ fontSize: 11, fontWeight: 700, color: "var(--op-muted)", textTransform: "uppercase", letterSpacing: "0.04em", display: "block", marginBottom: 2 }}>
                    {t("common.priority", "Priority")}
                  </label>
                  <div style={{ display: "flex", gap: 4 }}>
                    <span className="op-badge" style={{ background: priorityCfg.bg, color: priorityCfg.color, gap: 4, alignSelf: "flex-start" }}>
                      <span style={{ width: 6, height: 6, borderRadius: "50%", background: priorityCfg.color }} />
                      {priorityCfg.label}
                    </span>
                  </div>
                  <select
                    className="op-input"
                    style={{ fontSize: "0.8rem", padding: "var(--op-space-1) var(--op-space-2)", marginTop: 4 }}
                    value={priority}
                    onChange={e => handleFieldChange("priority", e.target.value)}
                  >
                    {PRIORITY_OPTIONS.map(p => (
                      <option key={p} value={p}>{p.charAt(0).toUpperCase() + p.slice(1)}</option>
                    ))}
                  </select>
                </div>
                {/* Assignee */}
                <UserPicker
                  label={t("common.assignee", "Assignee")}
                  value={String(ticket.assignedToId ?? ticket.assigneeId ?? "")}
                  onChange={id => handleFieldChange("assignedToId", id)}
                />
                {/* Type */}
                <div>
                  <label style={{ fontSize: 11, fontWeight: 700, color: "var(--op-muted)", textTransform: "uppercase", letterSpacing: "0.04em", display: "block", marginBottom: 2 }}>
                    {t("common.type", "Type")}
                  </label>
                  <select
                    className="op-input"
                    style={{ fontSize: "0.8rem", padding: "var(--op-space-1) var(--op-space-2)" }}
                    value={String(ticket.type ?? "")}
                    onChange={e => handleFieldChange("type", e.target.value)}
                  >
                    <option value="">—</option>
                    {TYPE_OPTIONS.map(tp => (
                      <option key={tp} value={tp}>{tp.charAt(0).toUpperCase() + tp.slice(1)}</option>
                    ))}
                  </select>
                </div>
                {/* Category */}
                <div>
                  <label style={{ fontSize: 11, fontWeight: 700, color: "var(--op-muted)", textTransform: "uppercase", letterSpacing: "0.04em", display: "block", marginBottom: 2 }}>
                    {t("common.category", "Category")}
                  </label>
                  <div style={{ fontSize: "0.8rem", color: "var(--op-text)" }}>
                    {String(ticket.category ?? t("common.none", "—"))}
                  </div>
                </div>
                {/* Source */}
                <div>
                  <label style={{ fontSize: 11, fontWeight: 700, color: "var(--op-muted)", textTransform: "uppercase", letterSpacing: "0.04em", display: "block", marginBottom: 2 }}>
                    {t("tickets.source", "Source")}
                  </label>
                  <div style={{ fontSize: "0.8rem", color: "var(--op-text)" }}>
                    {String(ticket.source ?? "—")}
                  </div>
                </div>
              </div>
            </div>

            <div className="op-section-card" style={{ padding: "var(--op-space-4)" }}>
              <div style={{ fontSize: "0.75rem", fontWeight: 700, color: "var(--op-muted)", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: "var(--op-space-3)" }}>
                {t("tickets.dates", "Dates")}
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: "var(--op-space-2)" }}>
                <div>
                  <div style={{ fontSize: 11, fontWeight: 700, color: "var(--op-muted)", textTransform: "uppercase", letterSpacing: "0.04em" }}>
                    {t("common.created", "Created")}
                  </div>
                  <div style={{ fontSize: "0.8rem", color: "var(--op-text)" }}>
                    {ticket.createdAt ? new Date(String(ticket.createdAt)).toLocaleString() : "—"}
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: 11, fontWeight: 700, color: "var(--op-muted)", textTransform: "uppercase", letterSpacing: "0.04em" }}>
                    {t("common.updated", "Updated")}
                  </div>
                  <div style={{ fontSize: "0.8rem", color: "var(--op-text)" }}>
                    {ticket.updatedAt ? new Date(String(ticket.updatedAt)).toLocaleString() : "—"}
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: 11, fontWeight: 700, color: "var(--op-muted)", textTransform: "uppercase", letterSpacing: "0.04em" }}>
                    {t("common.reporter", "Reporter")}
                  </div>
                  <div style={{ fontSize: "0.8rem", color: "var(--op-text)" }}>
                    {String(ticket.reporterName ?? ticket.reporterId ?? t("common.unknown", "Unknown"))}
                  </div>
                </div>
              </div>
            </div>

            {ticket.slaDeadline && isOpen && (
              <div className="op-section-card" style={{ padding: "var(--op-space-4)" }}>
                <div style={{ fontSize: "0.75rem", fontWeight: 700, color: "var(--op-muted)", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: "var(--op-space-3)" }}>
                  {t("tickets.sla", "SLA")}
                </div>
                <SlaCountdown
                  deadline={String(ticket.slaDeadline)}
                  createdAt={String(ticket.createdAt ?? new Date().toISOString())}
                />
              </div>
            )}
          </div>
        </div>
      </RecordDetailShell>

      <EscalationModal open={escModalOpen} onClose={() => setEscModalOpen(false)} ticketId={idSafe} />
    </>
  );
}
