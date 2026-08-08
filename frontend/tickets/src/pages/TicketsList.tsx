import { useState, useMemo, useCallback, useRef, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "@shared/contexts/AuthContext";
import { useTickets, useUsers } from "../hooks";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { format, formatDistanceToNow } from "date-fns";
import { customFetch } from "@workspace/api-client-react";
import { toast } from "sonner";
import { ListPageLayout } from "@shared/components/ListPageLayout";
import { Ticket as TicketIcon, Search, X, ArrowUpDown } from "lucide-react";

const STATUS_CFG: Record<string, { label: string; color: string; bg: string; textColor: string }> = {
  open:             { label: "Open",             color: "var(--op-info)", bg: "var(--op-badge-blue-bg)",  textColor: "var(--op-badge-blue)" },
  in_progress:      { label: "In Progress",      color: "var(--op-warning)", bg: "var(--op-badge-amber-bg)",  textColor: "var(--op-warning)" },
  pending_customer: { label: "Pending Customer", color: "var(--op-badge-purple)", bg: "var(--op-badge-purple-bg)",  textColor: "var(--op-badge-purple)" },
  pending_vendor:   { label: "Pending Vendor",   color: "var(--op-chart-6)", bg: "var(--op-accent-lt)",  textColor: "var(--op-chart-6)" },
  resolved:         { label: "Resolved",         color: "var(--op-success)", bg: "var(--op-badge-green-bg)",  textColor: "var(--op-success)" },
  closed:           { label: "Closed",           color: "var(--op-muted)", bg: "var(--op-badge-gray-bg)",  textColor: "var(--op-badge-gray)" },
};

const PRIORITY_CFG: Record<string, { label: string; color: string; bg: string }> = {
  critical: { label: "Critical", color: "var(--op-danger)", bg: "var(--op-badge-red-bg)" },
  high:     { label: "High",     color: "var(--op-chart-2)", bg: "var(--op-badge-amber-bg)" },
  medium:   { label: "Medium",   color: "var(--op-info)", bg: "var(--op-badge-blue-bg)" },
  low:      { label: "Low",      color: "var(--op-muted)", bg: "var(--op-badge-gray-bg)" },
};

const PRIORITY_ORDER: Record<string, number> = { critical: 0, high: 1, medium: 2, low: 3 };
const STATUSES = Object.keys(STATUS_CFG);
const PRIORITIES = ["critical", "high", "medium", "low"];
const TYPES = ["incident", "problem", "request", "question", "task"];

type ViewMode = "list" | "kanban";
type Ticket = Record<string, unknown>;
type SortField = "ticketNumber" | "title" | "status" | "priority" | "type" | "createdAt" | "slaDeadline";
type SortDir = "asc" | "desc";

interface ColumnDef {
  field: SortField | "assignee";
  label: string;
  width: string;
  sortable: boolean;
}

function PriorityBadge({ priority }: { priority: string }) {
  const cfg = PRIORITY_CFG[priority] ?? PRIORITY_CFG.medium;
  return (
    <span className="op-badge" style={{ background: cfg.bg, color: cfg.color, gap: 4 }}>
      <span style={{ width: 6, height: 6, borderRadius: "50%", background: cfg.color, flexShrink: 0 }} />
      {cfg.label}
    </span>
  );
}

function StatusBadge({ status }: { status: string }) {
  const cfg = STATUS_CFG[status] ?? { label: status, color: "#888", bg: "var(--op-bg)", textColor: "var(--op-secondary)" };
  return (
    <span className="op-badge" style={{ background: cfg.bg, color: cfg.textColor }}>
      {cfg.label}
    </span>
  );
}

function SlaChip({ ticket, now }: { ticket: Ticket; now: number }) {
  const slaDue = ticket.slaDeadline ? new Date(String(ticket.slaDeadline)) : null;
  const isOpen = !["resolved", "closed"].includes(String(ticket.status));
  if (!slaDue || !isOpen) return <span style={{ color: "var(--op-muted)", fontSize: "0.7rem" }}>—</span>;
  const breached = Boolean(ticket.slaBreached) || slaDue < new Date();
  const warning = !breached && slaDue.getTime() - now < 2 * 3600 * 1000;
  const color = breached ? "var(--op-danger)" : warning ? "var(--op-warning)" : "var(--op-success)";
  return (
    <span style={{ fontSize: "0.7rem", fontWeight: 600, color }}>
      {breached ? "Breached" : formatDistanceToNow(slaDue, { addSuffix: true })}
    </span>
  );
}

function UserAvatar({ name, size = 20 }: { name: string; size?: number }) {
  const initials = name.split(" ").map(w => w[0]).filter(Boolean).slice(0, 2).join("").toUpperCase() || "?";
  const hue = name.split("").reduce((acc, c) => acc + c.charCodeAt(0), 0) % 360;
  return (
    <span
      style={{
        width: size, height: size, borderRadius: "50%",
        background: `hsl(${hue}, 55%, 75%)`, color: `hsl(${hue}, 40%, 25%)`,
        display: "inline-flex", alignItems: "center", justifyContent: "center",
        fontSize: size * 0.4, fontWeight: 700, flexShrink: 0,
      }}
      title={name}
    >
      {initials}
    </span>
  );
}

function SortIcon({ active, dir }: { active: boolean; dir: SortDir }) {
  return (
    <ArrowUpDown
      size={12}
      strokeWidth={2.5}
      style={{
        color: active ? "var(--op-accent)" : "var(--op-muted)",
        transform: active && dir === "desc" ? "rotate(180deg)" : undefined,
        transition: "transform 0.15s",
      }}
    />
  );
}

function KanbanCard({ ticket, onClick, onDragStart }: { ticket: Ticket; onClick: () => void; onDragStart?: (t: Ticket) => void }) {
  const [now] = useState(() => Date.now());
  const slaDue = ticket.slaDeadline ? new Date(String(ticket.slaDeadline)) : null;
  const isOpen = !["resolved", "closed"].includes(String(ticket.status));
  const slaBreached = Boolean(ticket.slaBreached) || (slaDue && slaDue < new Date() && isOpen);
  const assigneeName = String(ticket.assignedToName ?? ticket.assignedTo ?? "");

  return (
    <div
      draggable
      onDragStart={() => onDragStart?.(ticket)}
      onClick={onClick}
      className="op-kanban-card"
      style={{
        borderLeft: `3px solid ${slaBreached ? "var(--op-danger)" : PRIORITY_CFG[String(ticket.priority ?? "medium")]?.color ?? "var(--op-border)"}`,
      }}
    >
      <div className="op-kanban-card__header">
        <span style={{ fontFamily: "monospace", fontSize: "0.65rem", color: "var(--op-muted)" }}>
          {String(ticket.ticketNumber ?? "")}
        </span>
        <PriorityBadge priority={String(ticket.priority ?? "medium")} />
      </div>
      <div className="op-kanban-card__name" style={{ fontSize: "0.8rem", marginBottom: 8 }}>
        {String(ticket.title ?? ticket.subject ?? "—")}
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
          <span className="op-badge" style={{ background: "var(--op-bg)", color: "var(--op-muted)", fontSize: "0.6rem" }}>
            {String(ticket.type ?? "—")}
          </span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
          {assigneeName ? <UserAvatar name={assigneeName} size={18} /> : null}
          <SlaChip ticket={ticket} now={now} />
        </div>
      </div>
    </div>
  );
}

function KanbanColumn({ statusKey, tickets, onCardClick, onDragStart, onDrop, onDragOver }: {
  statusKey: string; tickets: Ticket[];
  onCardClick: (t: Ticket) => void;
  onDragStart: (t: Ticket) => void;
  onDrop: (status: string) => void;
  onDragOver: (e: React.DragEvent) => void;
}) {
  const cfg = STATUS_CFG[statusKey] ?? { label: statusKey, color: "#888", bg: "var(--op-bg)", textColor: "var(--op-secondary)" };
  return (
    <div
      className="op-kanban-col"
      onDragOver={onDragOver}
      onDrop={() => onDrop(statusKey)}
      style={{ minHeight: 200 }}
    >
      <div className="op-kanban-col__header">
        <div className="op-kanban-col__header-left">
          <span className="op-kanban-col__dot" style={{ background: cfg.color }} />
          <h3 className="op-kanban-col__title">{cfg.label}</h3>
        </div>
        <span className="op-kanban-col__count">{tickets.length}</span>
      </div>
      <div className="op-kanban-col__drop-zone">
        {tickets.length === 0 ? (
          <div className="op-kanban-col__empty">No tickets</div>
        ) : (
          tickets.map(t => (
            <KanbanCard key={String(t.id)} ticket={t} onClick={() => onCardClick(t)} onDragStart={onDragStart} />
          ))
        )}
      </div>
    </div>
  );
}

export default function TicketsList() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user } = useAuth();
  const qc = useQueryClient();

  const statusFromUrl = searchParams.get("status") ?? "";
  const assignedParam = searchParams.get("assignedToId") ?? "";
  const assigneeIdFromUrl = assignedParam === "me" ? (user?.id ?? "") : assignedParam;
  const { data: usersData } = useUsers();
  const users: Record<string, unknown>[] = Array.isArray(usersData)
    ? usersData
    : ((usersData as { users?: Record<string, unknown>[] } | undefined)?.users
      ?? (usersData as { data?: Record<string, unknown>[] } | undefined)?.data
      ?? []);

  const [view, setView] = useState<ViewMode>("list");
  const [statusFilter, setStatusFilter] = useState(statusFromUrl);
  const [assigneeIdFilter, setAssigneeIdFilter] = useState(assigneeIdFromUrl);
  const [priority, setPriority] = useState("");
  const [type, setType] = useState("");
  const [search, setSearch] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [now] = useState(() => Date.now());
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkAction, setBulkAction] = useState("");
  const [bulkAssignId, setBulkAssignId] = useState("");
  const [sortField, setSortField] = useState<SortField>("createdAt");
  const [sortDir, setSortDir] = useState<SortDir>("desc");
  const [draggedTicket, setDraggedTicket] = useState<Ticket | null>(null);
  const [_dragOverCol, setDragOverCol] = useState<string | null>(null);
  const searchTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    setStatusFilter(statusFromUrl);
  }, [statusFromUrl]);

  useEffect(() => {
    setAssigneeIdFilter(assigneeIdFromUrl);
  }, [assigneeIdFromUrl]);

  useEffect(() => {
    if (searchParams.get("bulk") === "1") setView("list");
  }, [searchParams]);

  const syncFilterToUrl = useCallback((key: string, value: string) => {
    setSearchParams(prev => {
      const next = new URLSearchParams(prev);
      if (value) next.set(key, value);
      else next.delete(key);
      return next;
    }, { replace: true });
  }, [setSearchParams]);

  const handleSearchChange = useCallback((value: string) => {
    setSearchInput(value);
    clearTimeout(searchTimerRef.current);
    searchTimerRef.current = setTimeout(() => {
      setSearch(value);
      syncFilterToUrl("q", value);
    }, 300);
  }, [syncFilterToUrl]);

  const params: Record<string, string> = {};
  if (statusFilter) params.status = statusFilter;
  if (assigneeIdFilter) params.assignedToId = assigneeIdFilter;
  if (priority) params.priority = priority;
  if (type) params.type = type;

  const { data: ticketsRaw, isLoading } = useTickets(params);
  const allTickets = useMemo<Ticket[]>(() => {
    if (Array.isArray(ticketsRaw)) return ticketsRaw;
    return ((ticketsRaw as { items?: Ticket[] } | undefined)?.items
      ?? (ticketsRaw as { tickets?: Ticket[] } | undefined)?.tickets
      ?? (ticketsRaw as { data?: Ticket[] } | undefined)?.data
      ?? []);
  }, [ticketsRaw]);

  const tickets = useMemo(() => {
    let list = [...allTickets];
    if (search) {
      const q = search.toLowerCase();
      list = list.filter(t =>
        String(t.title ?? t.subject ?? "").toLowerCase().includes(q) ||
        String(t.ticketNumber ?? "").toLowerCase().includes(q)
      );
    }
    list.sort((a, b) => {
      const aVal = sortField === "priority" ? (PRIORITY_ORDER[String(a.priority)] ?? 99)
        : sortField === "status" ? (STATUSES.indexOf(String(a.status)) ?? 99)
        : sortField === "slaDeadline" ? (a.slaDeadline ? new Date(String(a.slaDeadline)).getTime() : 0)
        : String(a[sortField] ?? "");
      const bVal = sortField === "priority" ? (PRIORITY_ORDER[String(b.priority)] ?? 99)
        : sortField === "status" ? (STATUSES.indexOf(String(b.status)) ?? 99)
        : sortField === "slaDeadline" ? (b.slaDeadline ? new Date(String(b.slaDeadline)).getTime() : 0)
        : String(b[sortField] ?? "");
      const cmp = typeof aVal === "number" && typeof bVal === "number" ? aVal - bVal : String(aVal).localeCompare(String(bVal));
      return sortDir === "asc" ? cmp : -cmp;
    });
    return list;
  }, [allTickets, search, sortField, sortDir]);

  const toggleSort = useCallback((field: SortField) => {
    setSortField(prev => {
      if (prev === field) {
        setSortDir(d => d === "asc" ? "desc" : "asc");
        return prev;
      }
      setSortDir("asc");
      return field;
    });
  }, []);

  const openCount     = allTickets.filter(t => !["resolved","closed"].includes(String(t.status))).length;
  const criticalCount = allTickets.filter(t => t.priority === "critical" && !["resolved","closed"].includes(String(t.status))).length;
  const breachedCount = allTickets.filter(t => t.slaBreached).length;
  const resolvedToday = allTickets.filter(t => {
    const s = String(t.status);
    if (!["resolved","closed"].includes(s)) return false;
    const resolvedAt = String(t.resolvedAt ?? t.updatedAt ?? "");
    return resolvedAt ? new Date(resolvedAt).toDateString() === new Date().toDateString() : false;
  }).length;

  const byStatus = useMemo(() => {
    const map: Record<string, Ticket[]> = Object.fromEntries(STATUSES.map(s => [s, []]));
    for (const t of tickets) {
      const s = String(t.status ?? "open");
      if (map[s]) map[s].push(t); else map[s] = [t];
    }
    return map;
  }, [tickets]);

  const allSelected = tickets.length > 0 && tickets.every(t => selected.has(String(t.id)));
  const someSelected = selected.size > 0;
  function toggleAll() {
    if (allSelected) { setSelected(new Set()); return; }
    setSelected(new Set(tickets.map(t => String(t.id))));
  }
  function toggleOne(id: string) {
    setSelected(prev => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  }

  const updateMutation = useMutation({
    mutationFn: ({ id, ...data }: { id: string } & Record<string, unknown>) =>
      customFetch<unknown>(`/api/tickets/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["tickets"] });
      toast.success("Ticket updated");
    },
    onError: () => toast.error("Failed to update ticket"),
  });

  const bulkMutation = useMutation({
    mutationFn: (payload: { action: string; ticketIds: string[]; payload?: Record<string, unknown> }) =>
      customFetch<{ updatedCount?: number }>("/api/tickets/bulk", { method: "POST", body: JSON.stringify(payload) }),
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: ["tickets"] });
      toast.success(`${(data as { updatedCount?: number }).updatedCount ?? selected.size} tickets updated`);
      setSelected(new Set()); setBulkAction(""); setBulkAssignId("");
    },
    onError: () => toast.error("Bulk action failed"),
  });

  function executeBulk() {
    const ticketIds = [...selected];
    if (bulkAction === "assign") {
      if (!bulkAssignId) { toast.error("Select an agent to assign"); return; }
      bulkMutation.mutate({ action: "assign", ticketIds, payload: { assignedToId: bulkAssignId } });
    } else if (bulkAction === "close") {
      bulkMutation.mutate({ action: "change_status", ticketIds, payload: { status: "closed" } });
    } else if (bulkAction === "resolve") {
      bulkMutation.mutate({ action: "change_status", ticketIds, payload: { status: "resolved" } });
    } else if (bulkAction === "delete") {
      if (!confirm(`Delete ${ticketIds.length} ticket(s)? This cannot be undone.`)) return;
      bulkMutation.mutate({ action: "delete", ticketIds });
    }
  }

  function handleKanbanDrop(targetStatus: string) {
    if (!draggedTicket || String(draggedTicket.status) === targetStatus) return;
    const id = String(draggedTicket.id);
    if (!id) return;
    updateMutation.mutate({ id, status: targetStatus });
    setDraggedTicket(null);
    setDragOverCol(null);
  }

  const hasFilters = !!(search || statusFilter || assigneeIdFilter || priority || type);

  const subtitle = `${openCount} open \u00B7 ${allTickets.length} total${criticalCount > 0 ? ` \u00B7 ${criticalCount} critical` : ""}${breachedCount > 0 ? ` \u00B7 ${breachedCount} SLA breached` : ""}`;

  const COLUMNS: ColumnDef[] = [
    { field: "ticketNumber", label: "#",          width: "7rem", sortable: true },
    { field: "title",        label: "Subject",    width: "",     sortable: true },
    { field: "status",       label: "Status",     width: "9rem", sortable: true },
    { field: "priority",     label: "Priority",   width: "7rem", sortable: true },
    { field: "type",         label: "Type",       width: "7rem", sortable: false },
    { field: "assignee",     label: "Assignee",   width: "9rem", sortable: false },
    { field: "slaDeadline",  label: "SLA",        width: "8rem", sortable: true },
    { field: "createdAt",    label: "Created",    width: "6rem", sortable: true },
  ];

  return (
    <ListPageLayout
      title={t("tickets.list", "Support Tickets")}
      subtitle={subtitle}
      icon={TicketIcon}
      onCreateNew={() => navigate("/tickets/new")}
      createButtonLabel={t("tickets.new", "New Ticket")}
      isLoading={isLoading}
      showEmptyState={!isLoading && tickets.length === 0}
      emptyState={{
        icon: TicketIcon,
        title: hasFilters ? t("tickets.noMatch", "No tickets match your filters") : t("tickets.noTickets", "No tickets yet"),
        description: hasFilters ? t("tickets.tryAdjusting", "Try adjusting or clearing your filters") : t("tickets.createFirst", "Create your first support ticket to get started"),
        actions: hasFilters ? (
          <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => { setSearch(""); setSearchInput(""); setStatusFilter(""); setAssigneeIdFilter(""); setPriority(""); setType(""); }}>
            {t("common.clearFilters", "Clear filters")}
          </button>
        ) : (
          <button className="op-btn op-btn--primary" onClick={() => navigate("/tickets/new")}>
            + {t("tickets.createTicket", "Create ticket")}
          </button>
        ),
      }}
      additionalActions={
        <div className="op-flex-gap-2" style={{ alignItems: "center" }}>
          <button
            onClick={() => setView("list")}
            className={`op-btn op-btn--sm ${view === "list" ? "op-btn--primary" : "op-btn--ghost"}`}
            style={{ fontSize: "0.75rem" }}
          >
            List
          </button>
          <button
            onClick={() => setView("kanban")}
            className={`op-btn op-btn--sm ${view === "kanban" ? "op-btn--primary" : "op-btn--ghost"}`}
            style={{ fontSize: "0.75rem" }}
          >
            Board
          </button>
        </div>
      }
    >
      <div className="op-stats-grid" style={{ marginBottom: "var(--op-space-4)" }}>
        {[
          { label: t("tickets.open", "Open"), value: openCount, color: "var(--op-info)", onClick: () => { setStatusFilter("open"); syncFilterToUrl("status", "open"); } },
          { label: t("tickets.critical", "Critical"), value: criticalCount, color: "var(--op-danger)", onClick: () => { setPriority("critical"); syncFilterToUrl("priority", "critical"); } },
          { label: t("tickets.slaBreached", "SLA Breached"), value: breachedCount, color: "var(--op-warning)", onClick: () => {} },
          { label: t("tickets.resolvedToday", "Resolved Today"), value: resolvedToday, color: "var(--op-success)", onClick: () => { setStatusFilter("resolved"); syncFilterToUrl("status", "resolved"); } },
        ].map(s => (
          <div
            className="op-stat-card"
            key={s.label}
            onClick={s.onClick}
            style={{ cursor: "pointer", borderLeft: `3px solid ${s.color}`, transition: "box-shadow 0.15s" }}
          >
            <div className="op-stat-card__label">{s.label}</div>
            <div className="op-stat-card__value" style={{ color: s.color }}>{s.value}</div>
          </div>
        ))}
      </div>

      {hasFilters && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: "var(--op-space-2)", marginBottom: "var(--op-space-3)" }}>
          {statusFilter && (
            <span className="op-filter-bar__chip">
              Status: {STATUS_CFG[statusFilter]?.label ?? statusFilter}
              <button className="op-filter-bar__x" onClick={() => { setStatusFilter(""); syncFilterToUrl("status", ""); }} aria-label="Remove status filter"><X size={12} /></button>
            </span>
          )}
          {priority && (
            <span className="op-filter-bar__chip">
              Priority: {PRIORITY_CFG[priority]?.label ?? priority}
              <button className="op-filter-bar__x" onClick={() => { setPriority(""); syncFilterToUrl("priority", ""); }} aria-label="Remove priority filter"><X size={12} /></button>
            </span>
          )}
          {type && (
            <span className="op-filter-bar__chip">
              Type: {type}
              <button className="op-filter-bar__x" onClick={() => setType("")} aria-label="Remove type filter"><X size={12} /></button>
            </span>
          )}
          {search && (
            <span className="op-filter-bar__chip">
              Search: &quot;{search}&quot;
              <button className="op-filter-bar__x" onClick={() => { setSearch(""); setSearchInput(""); }} aria-label="Clear search"><X size={12} /></button>
            </span>
          )}
        </div>
      )}

      <div className="op-filter-bar" style={{ marginBottom: "var(--op-space-4)" }}>
        <div className="op-filter-bar__group" style={{ flex: "1 1 200px", minWidth: 180 }}>
          <Search size={14} style={{ color: "var(--op-muted)", flexShrink: 0 }} />
          <input
            className="op-filter-bar__field"
            style={{ minWidth: 0, width: "100%", border: "none", background: "transparent", padding: "var(--op-space-2) 0" }}
            placeholder={t("tickets.search", "Search by ticket# or title\u2026")}
            value={searchInput}
            onChange={e => handleSearchChange(e.target.value)}
          />
          {searchInput && (
            <button style={{ background: "none", border: "none", color: "var(--op-muted)", cursor: "pointer", padding: 4 }} onClick={() => { setSearchInput(""); setSearch(""); }}>
              <X size={14} />
            </button>
          )}
        </div>
        <select className="op-filter-bar__field" style={{ width: "10rem" }} value={statusFilter}
          onChange={e => { setStatusFilter(e.target.value); syncFilterToUrl("status", e.target.value); }}>
          <option value="">{t("tickets.allStatuses", "All Statuses")}</option>
          {STATUSES.map(s => <option key={s} value={s}>{STATUS_CFG[s]?.label ?? s}</option>)}
        </select>
        <select className="op-filter-bar__field" style={{ width: "8rem" }} value={priority}
          onChange={e => { setPriority(e.target.value); syncFilterToUrl("priority", e.target.value); }}>
          <option value="">{t("tickets.allPriorities", "All Priorities")}</option>
          {PRIORITIES.map(p => <option key={p} value={p}>{PRIORITY_CFG[p]?.label ?? p}</option>)}
        </select>
        <select className="op-filter-bar__field" style={{ width: "8rem" }} value={type} onChange={e => setType(e.target.value)}>
          <option value="">{t("tickets.allTypes", "All Types")}</option>
          {TYPES.map(tp => <option key={tp} value={tp}>{tp.charAt(0).toUpperCase() + tp.slice(1)}</option>)}
        </select>
        <select className="op-filter-bar__field" style={{ width: "10rem" }} value={assigneeIdFilter}
          onChange={e => { setAssigneeIdFilter(e.target.value); syncFilterToUrl("assignedToId", e.target.value); }}>
          <option value="">{t("tickets.allAssignees", "All Assignees")}</option>
          <option value="me">{t("tickets.assignedToMe", "Assigned to me")}</option>
          {users.map(u => (
            <option key={String(u.id ?? u.userId)} value={String(u.id ?? u.userId)}>
              {`${u.firstName ?? ""} ${u.lastName ?? ""}`.trim() || String(u.email ?? "")}
            </option>
          ))}
        </select>
        <span style={{ fontSize: "0.75rem", color: "var(--op-muted)", whiteSpace: "nowrap", marginLeft: "auto" }}>
          {tickets.length} ticket{tickets.length !== 1 ? "s" : ""}
        </span>
      </div>

      {someSelected && (
        <div className="op-flex-gap-3" style={{
          alignItems: "center", padding: "0.75rem 1rem",
          background: "var(--op-accent-lt)", borderBottom: "1px solid var(--op-border)",
          flexWrap: "wrap", borderRadius: "var(--op-radius-md) 0 0 0",
        }}>
          <span style={{ fontWeight: 700, fontSize: "0.8rem", color: "var(--op-text)" }}>
            {selected.size} {t("common.selected", "selected")}
          </span>
          <select className="op-input" style={{ width: "11rem", fontSize: "0.75rem", height: "1.75rem" }} value={bulkAction} onChange={e => setBulkAction(e.target.value)}>
            <option value="">{t("tickets.bulkAction", "Bulk action\u2026")}</option>
            <option value="assign">{t("tickets.assignToAgent", "Assign to agent")}</option>
            <option value="resolve">{t("tickets.markResolved", "Mark resolved")}</option>
            <option value="close">{t("tickets.markClosed", "Mark closed")}</option>
            <option value="delete">{t("common.delete", "Delete")}</option>
          </select>
          {bulkAction === "assign" && (
            <select className="op-input" style={{ width: "13rem", fontSize: "0.75rem", height: "1.75rem" }} value={bulkAssignId} onChange={e => setBulkAssignId(e.target.value)}>
              <option value="">{t("tickets.selectAgent", "Select agent\u2026")}</option>
              {users.map(u => (
                <option key={String(u.id ?? u.userId)} value={String(u.id ?? u.userId)}>
                  {`${u.firstName ?? ""} ${u.lastName ?? ""}`.trim() || String(u.email ?? "")}
                </option>
              ))}
            </select>
          )}
          {bulkAction && (
            <button className="op-btn op-btn--primary op-btn--sm" style={{ height: "1.75rem", fontSize: "0.75rem" }} disabled={bulkMutation.isPending} onClick={executeBulk}>
              {bulkMutation.isPending ? t("common.processing", "Processing\u2026") : t("common.apply", "Apply")}
            </button>
          )}
          <button className="op-btn op-btn--ghost op-btn--sm" style={{ height: "1.75rem", fontSize: "0.75rem" }} onClick={() => { setSelected(new Set()); setBulkAction(""); }}>
            {t("common.cancel", "Cancel")}
          </button>
        </div>
      )}

      {view === "kanban" && tickets.length > 0 && (
        <div style={{ display: "flex", gap: "var(--op-space-4)", overflowX: "auto", paddingBottom: "var(--op-space-3)" }}>
          {STATUSES.map(s => (
            <KanbanColumn
              key={s}
              statusKey={s}
              tickets={byStatus[s] ?? []}
              onCardClick={t => navigate(`/tickets/list/${t.id}`)}
              onDragStart={t => setDraggedTicket(t)}
              onDrop={handleKanbanDrop}
              onDragOver={e => { e.preventDefault(); setDragOverCol(s); }}
            />
          ))}
        </div>
      )}

      {view === "list" && tickets.length > 0 && (
        <div className="op-table-container">
          <table className="op-table">
            <thead>
              <tr>
                <th style={{ width: "2.5rem" }}>
                  <input type="checkbox" checked={allSelected} onChange={toggleAll} style={{ cursor: "pointer" }} aria-label="Select all" />
                </th>
                {COLUMNS.map(col => (
                  col.sortable ? (
                    <th
                      key={col.field}
                      style={{ width: col.width, cursor: "pointer", userSelect: "none" }}
                      onClick={() => toggleSort(col.field as SortField)}
                    >
                      <span className="op-flex-gap-1" style={{ alignItems: "center" }}>
                        {col.label}
                        <SortIcon active={sortField === col.field} dir={sortDir} />
                      </span>
                    </th>
                  ) : (
                    <th key={col.field} style={{ width: col.width }}>{col.label}</th>
                  )
                ))}
              </tr>
            </thead>
            <tbody>
              {tickets.map(ticket => {
                const ticketId = String(ticket.id);
                const isSelected = selected.has(ticketId);
                const assigneeName = String(ticket.assignedToName ?? ticket.assignedTo ?? "");
                return (
                  <tr
                    key={ticketId}
                    style={{ background: isSelected ? "var(--op-accent-lt)" : undefined, cursor: "pointer" }}
                    onClick={e => { if ((e.target as HTMLElement).tagName === "INPUT") return; navigate(`/tickets/list/${ticket.id}`); }}
                  >
                    <td onClick={e => e.stopPropagation()}>
                      <input type="checkbox" checked={isSelected} onChange={() => toggleOne(ticketId)} style={{ cursor: "pointer" }} />
                    </td>
                    <td>
                      <span style={{ fontFamily: "monospace", fontSize: "0.7rem", color: "var(--op-muted)" }}>
                        {String(ticket.ticketNumber ?? "—")}
                      </span>
                    </td>
                    <td>
                      <div style={{ fontWeight: 600, color: "var(--op-accent)", fontSize: "0.875rem" }}>
                        {String(ticket.title ?? ticket.subject ?? "—")}
                      </div>
                      {Boolean(ticket.description) && (
                        <div style={{ fontSize: "0.7rem", color: "var(--op-muted)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: "24rem" }}>
                          {String(ticket.description).slice(0, 80)}
                        </div>
                      )}
                    </td>
                    <td><StatusBadge status={String(ticket.status ?? "open")} /></td>
                    <td><PriorityBadge priority={String(ticket.priority ?? "medium")} /></td>
                    <td>
                      <span style={{ fontSize: "0.7rem", color: "var(--op-muted)", background: "var(--op-bg)", padding: "1px 7px", borderRadius: 4 }}>
                        {String(ticket.type ?? "—")}
                      </span>
                    </td>
                    <td>
                      <span className="op-flex-gap-2" style={{ alignItems: "center" }}>
                        {assigneeName ? <UserAvatar name={assigneeName} size={18} /> : null}
                        <span style={{ fontSize: "0.8rem", color: "var(--op-text)" }}>
                          {assigneeName || t("tickets.unassigned", "Unassigned")}
                        </span>
                      </span>
                    </td>
                    <td><SlaChip ticket={ticket} now={now} /></td>
                    <td style={{ color: "var(--op-muted)", fontSize: "0.7rem", whiteSpace: "nowrap" }}>
                      {ticket.createdAt ? format(new Date(String(ticket.createdAt)), "MMM d") : "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </ListPageLayout>
  );
}
