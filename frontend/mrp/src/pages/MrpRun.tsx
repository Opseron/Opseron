import { customFetch } from "@workspace/api-client-react";
import { useTranslation } from "react-i18next";
import React, { useState, useRef } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { DataTable } from "@shared/components/data/DataTable";
import type { Column } from "@shared/components/data/DataTable";

interface GrossRequirement {
  skuId: string;
  quantity: number;
}

interface MrpRunResult {
  runId: string;
  status: string;
  componentCount: number;
  plannedOrderCount: number;
  capacityConflicts: Array<{
    period: string;
    requiredHours: number;
    availableHours: number;
    overloadedBy: number;
  }>;
}

interface PlannedOrder {
  [key: string]: unknown;
  id: string;
  materialSkuId: string;
  quantity: string;
  dueDate: string;
  estimatedCost?: string;
  costStaleness: boolean;
  status: string;
  purchaseRequestId?: string;
}

interface PlannedOrdersResponse {
  data: PlannedOrder[];
  items?: PlannedOrder[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

const PAGE_SIZE = 50;

async function triggerRun(requirements: GrossRequirement[] | null): Promise<MrpRunResult> {
  const body = requirements && requirements.length > 0
    ? { grossRequirements: requirements }
    : {};
  return customFetch<MrpRunResult>("/api/mrp/mrp-runs", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

async function fetchPlannedOrders(runId: string, page: number): Promise<PlannedOrdersResponse> {
  const params = new URLSearchParams({ page: String(page), limit: String(PAGE_SIZE) });
  return customFetch<PlannedOrdersResponse>(`/api/mrp/mrp-runs/${runId}/planned-orders?${params.toString()}`);
}

async function convertToPR(runId: string, orderId: string): Promise<{ purchaseRequestId: string }> {
  return customFetch<{ purchaseRequestId: string }>(`/api/mrp/mrp-runs/${runId}/planned-orders/${orderId}/convert`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
  });
}

const EMPTY_REQ: GrossRequirement = { skuId: "", quantity: 1 };

export default function MrpRun() {
  const { t: _t } = useTranslation();
  const queryClient = useQueryClient();
  const [useOpenOrders, setUseOpenOrders] = useState(true);
  const [requirements, setRequirements] = useState<GrossRequirement[]>([{ ...EMPTY_REQ }]);
  const [runResult, setRunResult] = useState<MrpRunResult | null>(null);
  const [runError, setRunError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [convertingId, setConvertingId] = useState<string | null>(null);
  const [convertError, setConvertError] = useState<string | null>(null);
  const resultsRef = useRef<HTMLDivElement>(null);

  const runMutation = useMutation({
    mutationFn: (reqs: GrossRequirement[] | null) => triggerRun(reqs),
    onSuccess: (data: MrpRunResult) => {
      setRunResult(data);
      setRunError(null);
      setPage(1);
      setTimeout(() => resultsRef.current?.scrollIntoView({ behavior: "smooth" }), 100);
    },
    onError: (err: Error) => setRunError(err.message),
  });

  const plannedOrdersQuery = useQuery({
    queryKey: ["mrp", "mrp-runs", runResult?.runId, "planned-orders", page],
    queryFn: () => fetchPlannedOrders(runResult!.runId, page),
    enabled: !!runResult?.runId && runResult.status === "completed",
  });

  const convertMutation = useMutation({
    mutationFn: ({ orderId }: { orderId: string }) =>
      convertToPR(runResult!.runId, orderId),
    onMutate: ({ orderId }) => setConvertingId(orderId),
    onSuccess: () => {
      setConvertError(null);
      queryClient.invalidateQueries({
        queryKey: ["mrp", "mrp-runs", runResult?.runId, "planned-orders"],
      });
    },
    onError: (err: Error) => setConvertError(err.message),
    onSettled: () => setConvertingId(null),
  });

  function addRequirement() {
    setRequirements((prev) => [...prev, { ...EMPTY_REQ }]);
  }

  function removeRequirement(index: number) {
    setRequirements((prev) => prev.filter((_, i) => i !== index));
  }

  function updateRequirement(index: number, field: keyof GrossRequirement, value: string | number) {
    setRequirements((prev) =>
      prev.map((r, i) => (i === index ? { ...r, [field]: value } : r)),
    );
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setRunError(null);
    if (useOpenOrders) {
      runMutation.mutate(null);
    } else {
      const valid = requirements.filter((r) => r.skuId.trim() && r.quantity > 0);
      if (valid.length === 0) {
        setRunError("Add at least one gross requirement with a valid SKU ID and quantity.");
        return;
      }
      runMutation.mutate(valid);
    }
  }

  const orders = plannedOrdersQuery.data?.items ?? plannedOrdersQuery.data?.data ?? [];
  const totalOrders = plannedOrdersQuery.data?.total ?? orders.length;
  const totalPages = Math.max(1, Math.ceil(totalOrders / PAGE_SIZE));
  const hasMore = page < totalPages;

  const orderColumns: Column<PlannedOrder>[] = [
    { key: "materialSkuId", header: "Material SKU" },
    {
      key: "quantity",
      header: "Qty",
      width: "90px",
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
      width: "130px",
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

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">MRP Calculation Run</h1>
          <p className="op-page-subtitle">
            Trigger a material requirements planning calculation and view the resulting plan
          </p>
        </div>
      </div>

      <form
        className="op-card op-card--pad-md op-mb-lg"
        onSubmit={handleSubmit}
      >
        <h2 className="op-section__title op-mb-md">Demand Source</h2>

        <div className="op-inline op-inline--gap-lg op-mb-md">
          <label className="op-inline op-inline--align-center op-inline--gap-xs" style={{ cursor: "pointer" }}>
            <input
              type="radio"
              checked={useOpenOrders}
              onChange={() => setUseOpenOrders(true)}
            />
            Fetch open sales orders automatically
          </label>
          <label className="op-inline op-inline--align-center op-inline--gap-xs" style={{ cursor: "pointer" }}>
            <input
              type="radio"
              checked={!useOpenOrders}
              onChange={() => setUseOpenOrders(false)}
            />
            Enter gross requirements manually
          </label>
        </div>

        {!useOpenOrders && (
          <>
            <h2 className="op-section__title op-mb-sm">
              Gross Requirements
            </h2>
            <div className="op-stack op-stack--gap-sm op-mb-md">
              {requirements.map((req, i) => (
                <div key={i} className="op-inline op-inline--align-end op-inline--gap-md">
                  <div className="op-form-field" style={{ flex: 2 }}>
                    {i === 0 && <label className="op-form-field__label">SKU ID</label>}
                    <input
                      className="op-input"
                      placeholder="UUID of the finished good SKU"
                      value={req.skuId}
                      onChange={(e) => updateRequirement(i, "skuId", e.target.value)}
                    />
                  </div>
                  <div className="op-form-field" style={{ flex: 1 }}>
                    {i === 0 && <label className="op-form-field__label">Quantity</label>}
                    <input
                      className="op-input"
                      type="number"
                      min="1"
                      value={req.quantity}
                      onChange={(e) =>
                        updateRequirement(i, "quantity", parseFloat(e.target.value) || 1)
                      }
                    />
                  </div>
                  {requirements.length > 1 && (
                    <button
                      type="button"
                      className="op-btn op-btn--ghost op-btn--sm op-text-danger"
                      onClick={() => removeRequirement(i)}
                    >
                      Remove
                    </button>
                  )}
                </div>
              ))}
            </div>
            <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={addRequirement}>
              + Add Requirement
            </button>
          </>
        )}

        <div className="op-inline op-inline--align-center op-inline--gap-sm op-mt-md">
          <button type="submit" className="op-btn op-btn--primary" disabled={runMutation.isPending}>
            {runMutation.isPending ? "Running MRP…" : "Run MRP Calculation"}
          </button>
        </div>

        {runError && (
          <div className="op-alert op-alert--danger" role="alert" style={{ marginTop: "1rem" }}>
            {runError}
          </div>
        )}
      </form>

      {/* Results */}
      {runResult && (
        <div ref={resultsRef}>
          <div className="op-card op-card--pad-md op-mb-lg">
            <h2 className="op-section__title op-mb-md">Run Summary</h2>
            <div className="op-grid op-grid--2 op-grid--3 op-grid--4">
              <div>
                <div className="op-form-field__label">Status</div>
                <span
                  className={`op-badge ${runResult.status === "completed" ? "op-badge--success" : "op-badge--danger"}`}
                >
                  {runResult.status}
                </span>
              </div>
              <div>
                <div className="op-form-field__label">Components Processed</div>
                <div>{runResult.componentCount}</div>
              </div>
              <div>
                <div className="op-form-field__label">Planned Orders</div>
                <div>{runResult.plannedOrderCount}</div>
              </div>
              <div>
                <div className="op-form-field__label">Capacity Conflicts</div>
                {runResult.capacityConflicts.length > 0 ? (
                  <span className="op-badge op-badge--warning">
                    {runResult.capacityConflicts.length}
                  </span>
                ) : (
                  <span className="op-badge op-badge--success">None</span>
                )}
              </div>
            </div>

            {runResult.capacityConflicts.length > 0 && (
              <div className="op-stack op-stack--gap-sm op-mt-md">
                <div className="op-form-field__label">Capacity Conflicts</div>
                <div className="op-stack op-stack--gap-xs">
                  {runResult.capacityConflicts.map((c) => (
                    <div
                      key={c.period}
                      className="op-alert op-alert--warning"
                      style={{ padding: "0.5rem 0.75rem", margin: 0 }}
                    >
                      {c.period} — required {c.requiredHours}h, available {c.availableHours}h,
                      overloaded by {c.overloadedBy}h
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="op-section__header op-mb-sm">
            <h2 className="op-section__title">Requirements Plan</h2>
          </div>

          {convertError && (
            <div className="op-alert op-alert--danger" role="alert" style={{ marginBottom: "0.75rem" }}>
              {convertError}
            </div>
          )}

          <DataTable<PlannedOrder>
            columns={orderColumns}
            data={orders}
            loading={plannedOrdersQuery.isLoading}
            emptyMessage="No planned orders generated for this run."
          />

          {/* Pagination */}
          {(page > 1 || hasMore) && (
            <div className="op-inline op-inline--justify-end op-inline--align-center op-inline--gap-sm op-mt-md">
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
                disabled={!hasMore}
                onClick={() => setPage((p) => p + 1)}
              >
                Next →
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}