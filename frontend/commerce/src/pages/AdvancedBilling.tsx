import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { customFetch } from "@workspace/api-client-react";

interface UsageAggregate {
  subscriptionId: string;
  metricName: string;
  totalQuantity: number;
  events: UsageEvent[];
}

interface UsageEvent {
  id: string;
  subscriptionId: string;
  metricName: string;
  quantity: string;
  unitPrice?: string;
  recordedAt: string;
  billingPeriodStart: string;
  billingPeriodEnd: string;
  invoiceId?: string;
}

interface CloseCycleResult {
  invoice: { id: string; invoiceNumber: string; total: string };
  baseCharge: number;
  usageTotal: string;
  totalCharge: string;
  usageEventsCount: number;
}


async function closeBillingCycle(body: {
  subscriptionId: string;
  periodStart: string;
  periodEnd: string;
}): Promise<CloseCycleResult> {
  return customFetch<CloseCycleResult>("/api/commerce/billing/close-cycle", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

function formatQuantity(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(2)}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)}K`;
  return value.toFixed(2);
}

interface CloseCycleModalProps {
  subscriptionId: string;
  onClose: () => void;
  onSuccess: (result: CloseCycleResult) => void;
}

function CloseCycleModal({ subscriptionId, onClose, onSuccess }: CloseCycleModalProps) {
  const now = new Date();
  const firstOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const lastOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59);

  const [periodStart, setPeriodStart] = useState(firstOfMonth.toISOString().slice(0, 10));
  const [periodEnd, setPeriodEnd] = useState(lastOfMonth.toISOString().slice(0, 10));
  const [error, setError] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: () =>
      closeBillingCycle({
        subscriptionId,
        periodStart: new Date(periodStart).toISOString(),
        periodEnd: new Date(periodEnd + "T23:59:59Z").toISOString(),
      }),
    onSuccess: (result) => { onSuccess(result); onClose(); },
    onError: (err: Error) => setError(err.message),
  });

  return (
    <div className="op-overlay">
      <div className="op-section-card" style={{ maxWidth: 480, width: "100%" }}>
        <div className="op-section-card__header">
          <h2 className="op-section-card__title">Close Billing Cycle</h2>
        </div>
        <div className="op-section-card__body">
          <p style={{ fontSize: "0.875rem", color: "var(--op-muted)", marginBottom: "1rem" }}>
            This will aggregate all unbilled usage events and generate an invoice.
          </p>
          <div className="op-form-grid op-grid--2">
            <div className="op-form-field">
              <label className="op-form-field__label">Period Start</label>
              <input type="date" className="op-input" value={periodStart} onChange={e => setPeriodStart(e.target.value)} />
            </div>
            <div className="op-form-field">
              <label className="op-form-field__label">Period End</label>
              <input type="date" className="op-input" value={periodEnd} onChange={e => setPeriodEnd(e.target.value)} />
            </div>
          </div>
          {error && <p className="op-form-error">{error}</p>}
        </div>
        <div className="op-section-card__footer">
          <button onClick={onClose} className="op-btn op-btn--ghost">{mutation.isPending ? "Processing…" : "Cancel"}</button>
          <button onClick={() => mutation.mutate()} disabled={mutation.isPending} className="op-btn op-btn--primary">
            {mutation.isPending ? "Processing…" : "Close Cycle & Generate Invoice"}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function AdvancedBilling() {
  const queryClient = useQueryClient();
  const [closeCycleTarget, setCloseCycleTarget] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<CloseCycleResult | null>(null);

  const { data: aggregates = [], isLoading, isError } = useQuery<UsageAggregate[]>({
    queryKey: ["commerce", "usage-aggregates"],
    queryFn: async () => {
      const data = await customFetch<UsageAggregate[] | { items?: UsageAggregate[] }>("/api/commerce/usage-events");
      return Array.isArray(data) ? data : (data as { items?: UsageAggregate[] } | undefined)?.items ?? [];
    },
    staleTime: 30_000,
  });

  // Group by subscription
  const bySubscription = aggregates.reduce<Record<string, UsageAggregate[]>>((acc, agg) => {
    if (!acc[agg.subscriptionId]) acc[agg.subscriptionId] = [];
    acc[agg.subscriptionId]!.push(agg);
    return acc;
  }, {});

  if (isLoading) {
    return (
      <div className="op-page" style={{ alignItems: "center", paddingTop: "4rem" }}>
        <div className="op-spinner" />
      </div>
    );
  }

  if (isError) {
    return <div className="op-alert op-alert--danger">Failed to load usage data.</div>;
  }

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div className="op-page-header-left">
          <h1 className="op-page-title">Advanced Billing</h1>
          <p className="op-page-subtitle">
            Usage-based billing dashboard — track consumption per subscription and close billing cycles.
          </p>
        </div>
      </div>

      {lastResult && (
        <div className="op-alert op-alert--success" style={{ marginBottom: "1.5rem" }}>
          Invoice <strong>{lastResult.invoice.invoiceNumber}</strong> generated for{" "}
          <strong>${lastResult.totalCharge}</strong> (base: ${lastResult.baseCharge.toFixed(2)}, usage: ${lastResult.usageTotal}).
          <button onClick={() => setLastResult(null)} className="op-btn op-btn--ghost op-btn--sm" style={{ marginLeft: "1rem" }}>
            Dismiss
          </button>
        </div>
      )}

      {Object.keys(bySubscription).length === 0 ? (
        <div className="op-empty-state">
          <div className="op-empty-state__title">No usage events recorded yet.</div>
        </div>
      ) : (
        Object.entries(bySubscription).map(([subscriptionId, metrics]) => (
          <div key={subscriptionId} className="op-section-card" style={{ marginBottom: "1.25rem" }}>
            <div className="op-section-card__header">
              <div>
                <div style={{ fontWeight: 600, fontSize: "0.9rem" }}>
                  Subscription {subscriptionId.slice(0, 8)}…
                </div>
                <div style={{ fontSize: "0.75rem", color: "var(--op-muted)", marginTop: "0.1rem" }}>
                  {metrics.length} metric{metrics.length !== 1 ? "s" : ""} tracked
                </div>
              </div>
              <button onClick={() => setCloseCycleTarget(subscriptionId)} className="op-btn op-btn--primary op-btn--sm">
                Close Billing Cycle
              </button>
            </div>

            <div className="op-section-card__body" style={{ padding: "0.75rem 1.25rem" }}>
              <div className="op-table-wrapper">
                <table className="op-table">
                  <thead>
                    <tr>
                      {["Metric", "Total Usage", "Events", "Billing Period"].map(h => (
                        <th key={h}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {metrics.map(agg => {
                      const latestEvent = agg.events[agg.events.length - 1];
                      return (
                        <tr key={agg.metricName}>
                          <td style={{ fontWeight: 500 }}>{agg.metricName}</td>
                          <td style={{ fontWeight: 600 }}>
                            {formatQuantity(agg.totalQuantity)}
                          </td>
                          <td>{agg.events.length}</td>
                          <td>
                            {latestEvent
                              ? `${new Date(latestEvent.billingPeriodStart).toLocaleDateString()} – ${new Date(latestEvent.billingPeriodEnd).toLocaleDateString()}`
                              : "—"}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        ))
      )}

      {closeCycleTarget && (
        <CloseCycleModal
          subscriptionId={closeCycleTarget}
          onClose={() => setCloseCycleTarget(null)}
          onSuccess={(result) => {
            setLastResult(result);
            queryClient.invalidateQueries({ queryKey: ["commerce", "usage-aggregates"] });
          }}
        />
      )}
    </div>
  );
}

