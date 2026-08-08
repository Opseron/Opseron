import { customFetch } from "@workspace/api-client-react";
import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";

type WorkOrderStatus = "draft" | "planned" | "approved" | "released" | "in_progress" | "paused" | "blocked" | "completed" | "closed" | "cancelled";

interface WorkOrder {
  id: string;
  productSkuId: string;
  bomId: string;
  plannedQuantity: number;
  status: WorkOrderStatus;
  scheduledStart: string;
  scheduledEnd: string;
  workCenter?: string;
}

const COLUMNS: Array<{ status: WorkOrderStatus; label: string; colorClass: string }> = [
  { status: "draft", label: "Draft", colorClass: "op-badge--neutral" },
  { status: "planned", label: "Planned", colorClass: "op-badge--neutral" },
  { status: "approved", label: "Approved", colorClass: "op-badge--info" },
  { status: "released", label: "Released", colorClass: "op-badge--info" },
  { status: "in_progress", label: "In Progress", colorClass: "op-badge--warning" },
  { status: "paused", label: "Paused", colorClass: "op-badge--secondary" },
  { status: "blocked", label: "Blocked", colorClass: "op-badge--danger" },
  { status: "completed", label: "Completed", colorClass: "op-badge--success" },
  { status: "closed", label: "Closed", colorClass: "op-badge--success" },
  { status: "cancelled", label: "Cancelled", colorClass: "op-badge--danger" },
];

// Mirrors the backend state machine (ALLOWED_TRANSITIONS in work-orders.ts).
// Board quick-moves skip targets that need extra input (block → reason, complete
// → actualQuantity); those are handled on the detail page.
const ALLOWED: Record<WorkOrderStatus, WorkOrderStatus[]> = {
  draft: ["approved", "cancelled"],
  planned: ["approved", "released", "cancelled"],
  approved: ["released", "cancelled"],
  released: ["in_progress", "cancelled"],
  in_progress: ["paused", "blocked", "completed"],
  paused: ["in_progress", "blocked", "cancelled"],
  blocked: ["in_progress", "cancelled"],
  completed: ["closed"],
  closed: [],
  cancelled: [],
};

const COLUMN_HEADER_BG: Record<string, string> = {
  draft: "var(--op-gray-50)",
  planned: "var(--op-gray-50)",
  approved: "var(--op-accent-lt)",
  released: "var(--op-accent-lt)",
  in_progress: "var(--op-warning-bg)",
  paused: "var(--op-warning-bg)",
  blocked: "var(--op-danger-bg)",
  completed: "var(--op-success-bg)",
  closed: "var(--op-success-bg)",
  cancelled: "var(--op-danger-bg)",
};

const COLUMN_HEADER_BORDER: Record<string, string> = {
  draft: "var(--op-gray-300)",
  planned: "var(--op-gray-300)",
  approved: "var(--op-accent-lt)",
  released: "var(--op-accent-lt)",
  in_progress: "var(--op-warning-bg)",
  paused: "var(--op-warning-bg)",
  blocked: "var(--op-danger-bg)",
  completed: "var(--op-success-bg)",
  closed: "var(--op-success-bg)",
  cancelled: "var(--op-danger-bg)",
};

async function fetchWorkOrders(): Promise<WorkOrder[]> {
  const res = await customFetch<WorkOrder[] | { items?: WorkOrder[] }>("/api/mrp/work-orders");
  return Array.isArray(res) ? res : res?.items ?? [];
}

async function updateWorkOrderStatus(id: string, status: WorkOrderStatus): Promise<WorkOrder> {
  return customFetch<WorkOrder>(`/api/mrp/work-orders/${id}/transitions`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ to: status }),
  });
}

interface WorkOrderCardProps {
  order: WorkOrder;
  onStatusChange: (id: string, status: WorkOrderStatus) => void;
  isUpdating: boolean;
}

function WorkOrderCard({ order, onStatusChange, isUpdating }: WorkOrderCardProps) {
  const navigate = useNavigate();
  const [showMenu, setShowMenu] = useState(false);

  // Only offer backend-valid transitions that don't need extra input here
  // (block/complete/unblock require a reason or quantity — use the detail page).
  const nextStatuses = (ALLOWED[order.status] ?? []).filter(
    (s) => s !== "blocked" && s !== "completed",
  );

  return (
    <div
      className="op-section-card op-section-card--pad-sm op-mb-xs"
      style={{
        opacity: isUpdating ? 0.6 : 1,
        transition: "opacity 0.15s",
      }}
    >
      <div className="op-inline op-inline--justify-between op-inline--align-start">
        <div className="op-text-xs op-font-mono op-text-muted">
          {order.id.slice(0, 8)}…
        </div>
        <div className="op-relative">
          <button
            className="op-btn op-btn--ghost op-btn--sm op-px-xs"
            onClick={() => setShowMenu((v) => !v)}
            aria-label="Move to status"
            disabled={isUpdating}
          >
            ⋯
          </button>
          {showMenu && (
            <div className="op-absolute op-right-0 op-top-full op-mt-xs" style={{ maxWidth: "var(--op-space-35)" }}>
              <div className="op-section-card" style={{ padding: 0, borderRadius: "var(--op-radius-md)", boxShadow: "var(--op-shadow-md)" }}>
                {nextStatuses.map((s) => (
                  <button
                    key={s}
                    className="op-btn op-btn--ghost op-btn--block op-text-sm op-rounded-none op-py-xs op-px-md op-text-left"
                    onClick={() => {
                      setShowMenu(false);
                      onStatusChange(order.id, s);
                    }}
                  >
                    Move to {s.replace(/_/g, " ")}
                  </button>
                ))}
                <div className="op-border-t">
                  <button
                    className="op-btn op-btn--ghost op-btn--block op-text-sm op-rounded-none op-py-xs op-px-md op-text-left"
                    onClick={() => {
                      setShowMenu(false);
                      navigate(`work-orders/${order.id}`);
                    }}
                  >
                    View details
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="op-font-semibold op-text-sm op-mt-xs">
        {order.productSkuId}
      </div>

      <div className="op-text-xs op-text-muted op-mt-xs">
        Qty: {order.plannedQuantity.toLocaleString()}
      </div>

      {order.workCenter && (
        <div className="op-inline op-inline--align-center op-inline--gap-xs op-text-xs op-text-muted op-mt-xs">
          <svg width="10" height="13" viewBox="0 0 10 13" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" className="op-shrink-0">
            <path d="M5 0C2.239 0 0 2.239 0 5c0 3.5 5 8 5 8s5-4.5 5-8c0-2.761-2.239-5-5-5zm0 7a2 2 0 1 1 0-4 2 2 0 0 1 0 4z" fill="currentColor"/>
          </svg>
          {order.workCenter}
        </div>
      )}

      <div className="op-text-xs op-text-muted op-mt-sm">
        {new Date(order.scheduledStart).toLocaleDateString()} →{" "}
        {new Date(order.scheduledEnd).toLocaleDateString()}
      </div>
    </div>
  );
}

export default function WorkOrderBoard() {
  const qc = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const { data: workOrders = [], isLoading } = useQuery({
    queryKey: ["mrp", "work-orders"],
    queryFn: fetchWorkOrders,
  });

  const statusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: WorkOrderStatus }) =>
      updateWorkOrderStatus(id, status),
    onMutate: ({ id }) => setUpdatingId(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["mrp", "work-orders"] });
      setError(null);
    },
    onError: (err: Error) => setError(err.message),
    onSettled: () => setUpdatingId(null),
  });

  const grouped = React.useMemo(() => {
    const map: Record<string, WorkOrder[]> = {};
    for (const col of COLUMNS) map[col.status] = [];
    for (const wo of workOrders ?? []) {
      if (map[wo.status]) map[wo.status].push(wo);
      else map["planned"].push(wo);
    }
    return map;
  }, [workOrders]);

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">Work Order Board</h1>
          <p className="op-page-subtitle">Kanban view of work orders by production status</p>
        </div>
      </div>

      {error && (
        <div className="op-alert op-alert--danger op-mb-md">
          {error}
        </div>
      )}

      {isLoading && <div className="op-spinner op-spinner--lg op-mx-auto op-my-4xl" />}

      {!isLoading && (
          <div
            className="op-grid"
            style={{
              gridTemplateColumns: "repeat(10, minmax(200px, 1fr))",
              gap: "var(--op-space-3)",
              overflowX: "auto",
              paddingBottom: "var(--op-space-4)",
            }}
        >
          {COLUMNS.map((col) => {
            const orders = grouped[col.status] ?? [];
            return (
              <div key={col.status} className="op-min-w-sm">
                {/* Column header */}
                <div
                  className="op-p-sm op-mb-xs"
                  style={{
                    background: COLUMN_HEADER_BG[col.status],
                    border: `1px solid ${COLUMN_HEADER_BORDER[col.status]}`,
                    borderRadius: "var(--op-radius-md)",
                  }}
                >
                  <span className="op-font-semibold op-text-sm">{col.label}</span>
                  <span className={`op-badge ${col.colorClass} op-badge--sm`}>
                    {orders.length}
                  </span>
                </div>

                {/* Cards */}
                <div style={{ minHeight: "100px" }}>
                  {orders.map((order) => (
                    <WorkOrderCard
                      key={order.id}
                      order={order}
                      onStatusChange={(id, status) => statusMutation.mutate({ id, status })}
                      isUpdating={updatingId === order.id}
                    />
                  ))}
                  {orders.length === 0 && (
                    <div className="op-empty-state" style={{ padding: "var(--op-space-4)" }}>
                      <p className="op-empty-state__description" style={{ margin: 0 }}>No orders</p>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}