import { customFetch } from "@workspace/api-client-react";
import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { DataTable } from "@shared/components/data/DataTable";
import type { Column } from "@shared/components/data/DataTable";

interface MrpRunSummary {
  id: string;
  status: "pending" | "running" | "completed" | "failed";
  componentCount: number;
  plannedOrderCount: number;
  forecastInputCount?: number;
  capacityConflicts: Array<{
    period: string;
    requiredHours: number;
    availableHours: number;
    overloadedBy: number;
  }>;
  createdAt: string;
  completedAt?: string;
}

interface PlannedOrder {
  [key: string]: unknown;
  id: string;
  materialSkuId: string;
  quantity: string;
  dueDate: string;
  estimatedCost?: string;
  costStaleness: boolean;
  status: "pending" | "converted";
  purchaseRequestId?: string;
}

interface DemandForecastInput {
  [key: string]: unknown;
  id: string;
  skuId: string;
  forecastPeriod: string;
  forecastedQuantity: number;
  manualOverride: number | null;
  effectiveQuantity: number;
  receivedAt: string;
}

async function fetchMrpRuns(): Promise<MrpRunSummary[]> {
  return customFetch<MrpRunSummary[]>("/api/mrp/mrp-runs");
}

async function fetchPlannedOrders(runId: string, page: number): Promise<{ data: PlannedOrder[]; items?: PlannedOrder[]; total: number; page: number; limit: number; totalPages: number }> {
  const params = new URLSearchParams({ page: String(page), limit: "50" });
  return customFetch<{ data: PlannedOrder[]; items?: PlannedOrder[]; total: number; page: number; limit: number; totalPages: number }>(`/api/mrp/mrp-runs/${runId}/planned-orders?${params.toString()}`);
}

async function fetchDemandForecastInputs(): Promise<DemandForecastInput[]> {
  return customFetch<DemandForecastInput[]>("/api/mrp/mrp-runs/demand-forecast-inputs");
}

async function convertToPR(runId: string, orderId: string): Promise<{ purchaseRequestId: string }> {
  return customFetch<{ purchaseRequestId: string }>(`/api/mrp/mrp-runs/${runId}/planned-orders/${orderId}/convert`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
  });
}

const STATUS_BADGE: Record<string, string> = {
  pending: "op-badge--neutral",
  running: "op-badge--info",
  completed: "op-badge--success",
  failed: "op-badge--danger",
};

export default function MrpRunDetail() {
  const qc = useQueryClient();
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [convertingId, setConvertingId] = useState<string | null>(null);
  const [convertError, setConvertError] = useState<string | null>(null);

  const { data: runs, isLoading: loadingRuns } = useQuery({
    queryKey: ["mrp", "mrp-runs"],
    queryFn: fetchMrpRuns,
  });

  React.useEffect(() => {
    if (runs && !selectedRunId) {
      const completed = runs.find((r) => r.status === "completed") ?? runs[0];
      if (completed) setSelectedRunId(completed.id);
    }
  }, [runs, selectedRunId]);

  const selectedRun = runs?.find((r) => r.id === selectedRunId) ?? null;

  const { data: ordersData, isLoading: loadingOrders } = useQuery({
    queryKey: ["mrp", "mrp-runs", selectedRunId, "planned-orders", page],
    queryFn: () => fetchPlannedOrders(selectedRunId!, page),
    enabled: !!selectedRunId && selectedRun?.status === "completed",
  });

  const { data: forecastInputs, isLoading: loadingForecasts } = useQuery({
    queryKey: ["mrp", "demand-forecast-inputs"],
    queryFn: fetchDemandForecastInputs,
  });

  const convertMutation = useMutation({
    mutationFn: ({ orderId }: { orderId: string }) => convertToPR(selectedRunId!, orderId),
    onMutate: ({ orderId }) => setConvertingId(orderId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["mrp", "mrp-runs", selectedRunId, "planned-orders"] });
      setConvertError(null);
    },
    onError: (err: Error) => setConvertError(err.message),
    onSettled: () => setConvertingId(null),
  });

  const orders = ordersData?.items ?? ordersData?.data ?? [];
  const totalOrders = ordersData?.total ?? 0;
  const totalPages = ordersData?.totalPages ?? Math.max(1, Math.ceil(totalOrders / 50));

  const orderColumns: Column<PlannedOrder>[] = [
    {
      key: "materialSkuId",
      header: "Material SKU",
      render: (v) => (
        <span className="op-text-xs op-font-mono">{v as string}</span>
      ),
    },
    {
      key: "quantity",
      header: "Quantity",
      width: "100px",
      render: (v) => Number(v).toLocaleString(),
    },
    {
      key: "dueDate",
      header: "Due Date",
      width: "120px",
      render: (v) => new Date(v as string).toLocaleDateString(),
    },
    {
      key: "estimatedCost",
      header: "Est. Cost",
      width: "140px",
      render: (v, row) =>
        v ? (
          <span className="op-inline op-inline--gap-xs">
            ${Number(v).toLocaleString("en-US", { minimumFractionDigits: 2 })}
            {row.costStaleness && (
              <span
                className="op-badge op-badge--warning op-badge--sm"
                title="Cost data may be outdated"
              >
                stale
              </span>
            )}
          </span>
        ) : (
          <span className="op-text-muted">—</span>
        ),
    },
    {
      key: "status",
      header: "Status",
      width: "110px",
      render: (v) => (
        <span className={`op-badge ${v === "converted" ? "op-badge--success" : "op-badge--secondary"}`}>
          {v as string}
        </span>
      ),
    },
    {
      key: "id",
      header: "Action",
      width: "180px",
      render: (_v, row) =>
        row.status === "converted" ? (
          <span className="op-text-xs op-text-muted">
            PR: {row.purchaseRequestId?.slice(0, 8)}…
          </span>
        ) : (
          <button
            className="op-btn op-btn--secondary op-btn--sm"
            disabled={convertingId === row.id}
            onClick={() => convertMutation.mutate({ orderId: row.id })}
          >
            {convertingId === row.id ? "Converting…" : "Convert to PR"}
          </button>
        ),
    },
  ];

  const forecastColumns: Column<DemandForecastInput>[] = [
    {
      key: "skuId",
      header: "SKU",
      render: (v) => <span className="op-text-xs op-font-mono">{v as string}</span>,
    },
    { key: "forecastPeriod", header: "Period", width: "110px" },
    {
      key: "forecastedQuantity",
      header: "Forecasted Qty",
      width: "140px",
      render: (v) => Number(v).toLocaleString(),
    },
    {
      key: "manualOverride",
      header: "Override",
      width: "120px",
      render: (v) =>
        v != null ? (
          <span className="op-badge op-badge--info">{Number(v).toLocaleString()}</span>
        ) : (
          <span className="op-text-muted">—</span>
        ),
    },
    {
      key: "effectiveQuantity",
      header: "Effective Qty",
      width: "130px",
      render: (v, row) => (
        <strong title={row.manualOverride != null ? "Manual override applied" : "Computed forecast"}>
          {Number(v).toLocaleString()}
        </strong>
      ),
    },
    {
      key: "receivedAt",
      header: "Last Updated",
      width: "160px",
      render: (v) => new Date(v as string).toLocaleString(),
    },
  ];

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">MRP Run Results</h1>
          <p className="op-page-subtitle">View planned orders and capacity conflicts from MRP calculations</p>
        </div>
      </div>

      {/* Run selector */}
      <div className="op-filter-bar" style={{ marginBottom: "1.5rem" }}>
        <div className="op-form-group" style={{ margin: 0 }}>
          <label className="op-form-label" htmlFor="run-select">MRP Run</label>
          <select
            id="run-select"
            className="op-input"
            style={{ width: "20rem" }}
            value={selectedRunId ?? ""}
            onChange={(e) => {
              setSelectedRunId(e.target.value);
              setPage(1);
            }}
            disabled={loadingRuns}
          >
            {loadingRuns && <option>Loading…</option>}
            {(Array.isArray(runs) ? runs : []).map((r) => (
              <option key={r.id} value={r.id}>
                {new Date(r.createdAt).toLocaleString()} — {r.status}
              </option>
            ))}
          </select>
        </div>
      </div>

      {!loadingRuns && (!runs || runs.length === 0) && (
        <div className="op-alert op-alert--info" role="status">
          No MRP runs found. Trigger a run from the MRP Run page.
        </div>
      )}

      {/* Run summary */}
      {selectedRun && (
        <div className="op-card op-card--pad-md" style={{ marginBottom: "1.5rem" }}>
          <h2 className="op-section-card__title" style={{ marginBottom: "1rem" }}>Run Summary</h2>
          <div className="op-grid op-grid--2 op-grid--3 op-grid--4 op-grid--5">
            <div>
              <div className="op-form-label">Status</div>
              <span className={`op-badge ${STATUS_BADGE[selectedRun.status] ?? "op-badge--neutral"}`}>
                {selectedRun.status}
              </span>
            </div>
            <div>
              <div className="op-form-label">Started</div>
              <div className="op-text-sm">{new Date(selectedRun.createdAt).toLocaleString()}</div>
            </div>
            {selectedRun.completedAt && (
              <div>
                <div className="op-form-label">Completed</div>
                <div className="op-text-sm">{new Date(selectedRun.completedAt).toLocaleString()}</div>
              </div>
            )}
            <div>
              <div className="op-form-label">Components</div>
              <div className="op-font-semibold">{selectedRun.componentCount}</div>
            </div>
            <div>
              <div className="op-form-label">Planned Orders</div>
              <div className="op-font-semibold">{selectedRun.plannedOrderCount}</div>
            </div>
            <div>
              <div className="op-form-label">Forecast Inputs</div>
              <div className="op-font-semibold op-inline op-inline--gap-xs">
                {forecastInputs?.length ?? selectedRun.forecastInputCount ?? 0}
                {(forecastInputs?.length ?? 0) > 0 && (
                  <span
                    className="op-badge op-badge--info op-badge--sm"
                    title="Procurement demand forecasts merged into this run"
                  >
                    from procurement
                  </span>
                )}
              </div>
            </div>
            <div>
              <div className="op-form-label">Capacity Conflicts</div>
              {selectedRun.capacityConflicts.length > 0 ? (
                <span className="op-badge op-badge--warning">{selectedRun.capacityConflicts.length}</span>
              ) : (
                <span className="op-badge op-badge--success">None</span>
              )}
            </div>
          </div>

          {selectedRun.capacityConflicts.length > 0 && (
            <div className="op-stack op-stack--gap-sm" style={{ marginTop: "1rem" }}>
              <div className="op-form-label">Capacity Conflicts</div>
              <div className="op-stack op-stack--gap-xs">
                {selectedRun.capacityConflicts.map((c) => (
                  <div
                    key={c.period}
                    className="op-alert op-alert--warning"
                    style={{ padding: "0.4rem 0.75rem", margin: 0, fontSize: "0.875rem" }}
                  >
                    <strong>{c.period}</strong> — required {c.requiredHours}h, available{" "}
                    {c.availableHours}h, overloaded by{" "}
                    <strong style={{ color: "var(--op-warning)" }}>{c.overloadedBy}h</strong>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Demand Forecast Inputs — from procurement-service via Kafka (REQ-BE-12) */}
      <div className="op-card op-card--pad-md" style={{ marginBottom: "1.5rem" }}>
        <div className="op-inline op-inline--justify-between op-inline--align-center" style={{ marginBottom: "0.75rem" }}>
          <div>
            <h2 className="op-section-card__title" style={{ marginBottom: "0.25rem" }}>
              Demand Forecast Inputs
              {forecastInputs && forecastInputs.length > 0 && (
                <span className="op-badge op-badge--neutral op-badge--sm" style={{ marginLeft: "0.5rem" }}>
                  {forecastInputs.length}
                </span>
              )}
            </h2>
            <p className="op-text-xs op-text-muted" style={{ margin: 0 }}>
              Procurement demand forecasts received via Kafka — used as additional MRP demand inputs.
              Current and next-period forecasts are merged into gross requirements before BOM explosion.
            </p>
          </div>
          <a
            href="/procurement/demand-forecast"
            className="op-link op-text-sm"
          >
            Manage forecasts →
          </a>
        </div>

        {loadingForecasts ? (
          <div className="op-alert op-alert--info" role="status" style={{ margin: 0 }}>
            Loading forecast inputs…
          </div>
        ) : !forecastInputs || forecastInputs.length === 0 ? (
          <div className="op-alert op-alert--info" role="status" style={{ margin: 0 }}>
            No demand forecast inputs received yet. Run a demand forecast computation in{" "}
            <a href="/procurement/demand-forecast" className="op-link">
              Procurement → Demand Forecasts
            </a>{" "}
            to populate this list.
          </div>
        ) : (
          <DataTable<DemandForecastInput>
            columns={forecastColumns}
            data={forecastInputs}
            loading={loadingForecasts}
            emptyMessage="No demand forecast inputs found."
          />
        )}
      </div>

      {/* Planned orders */}
      {selectedRun?.status === "completed" && (
        <>
          <div className="op-section__header" style={{ marginBottom: "0.75rem" }}>
            <h2 className="op-section__title op-inline op-inline--gap-sm">
              Planned Orders
              {totalOrders > 0 && (
                <span className="op-badge op-badge--neutral op-badge--sm">{totalOrders}</span>
              )}
            </h2>
          </div>

          {convertError && (
            <div className="op-alert op-alert--danger" role="alert" style={{ marginBottom: "0.75rem" }}>
              {convertError}
            </div>
          )}

          <DataTable<PlannedOrder>
            columns={orderColumns}
            data={orders}
            loading={loadingOrders}
            emptyMessage="No planned orders for this run."
          />

          {totalPages > 1 && (
            <div className="op-inline op-inline--justify-end op-inline--align-center op-inline--gap-sm" style={{ marginTop: "0.75rem" }}>
              <button
                className="op-btn op-btn--ghost op-btn--sm"
                disabled={page === 1}
                onClick={() => setPage((p) => p - 1)}
              >
                ← Previous
              </button>
              <span className="op-text-sm">Page {page} of {totalPages}</span>
              <button
                className="op-btn op-btn--ghost op-btn--sm"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => p + 1)}
              >
                Next →
              </button>
            </div>
          )}
        </>
      )}

      {selectedRun?.status === "failed" && (
        <div className="op-alert op-alert--danger" role="alert">
          This MRP run failed. Please trigger a new run from the MRP Run page.
        </div>
      )}

      {selectedRun?.status === "running" && (
        <div className="op-alert op-alert--info" role="status">
          MRP calculation is in progress. Refresh the page to check for updates.
        </div>
      )}
    </div>
  );
}