import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { customFetch, useCommerceSubscriptions } from "@workspace/api-client-react";

interface Subscription {
  id: string;
  customerId?: string;
  planName: string;
  seats: number;
  mrr: string;
  currency: string;
  billingCycle: "monthly" | "quarterly" | "annual";
  status: string;
  currentPeriodStart: string;
  currentPeriodEnd: string;
  cancelledAt?: string;
  trialEndsAt?: string;
}


async function upgradeSubscription(id: string, body: { planName: string; seats?: number; mrr?: string }) {
  return customFetch<Subscription>(`/api/commerce/subscriptions/${id}/upgrade`, {
    method: "POST",
    body: JSON.stringify(body),
  });
}

function formatCurrency(value: string | number, currency = "USD"): string {
  const num = typeof value === "string" ? parseFloat(value) : value;
  return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(num);
}

function StatusBadge({ status }: { status: string }) {
  const badgeClass: Record<string, string> = {
    active:   "op-badge--success",
    trialing: "op-badge--info",
    past_due: "op-badge--warning",
    cancelled:"op-badge--danger",
    paused:   "op-badge--neutral",
  };
  return (
    <span className={`op-badge ${badgeClass[status] ?? "op-badge--neutral"}`}>
      {status.replace("_", " ")}
    </span>
  );
}

interface UpgradeModalProps {
  subscription: Subscription;
  onClose: () => void;
  onSuccess: () => void;
}

function UpgradeModal({ subscription, onClose, onSuccess }: UpgradeModalProps) {
  const { t } = useTranslation();
  const [planName, setPlanName] = useState(subscription.planName);
  const [seats, setSeats] = useState(subscription.seats);
  const [mrr, setMrr] = useState(subscription.mrr);
  const [error, setError] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: () => upgradeSubscription(subscription.id, { planName, seats, mrr }),
    onSuccess: () => { onSuccess(); onClose(); },
    onError: (err: Error) => setError(err.message),
  });

  return (
    <div className="op-overlay">
      <div className="op-section-card" style={{ maxWidth: 480, width: "100%" }}>
        <div className="op-section-card__header">
          <h2 className="op-section-card__title">{t("subscriptions.upgradeTitle", "Upgrade / Downgrade Subscription")}</h2>
        </div>
        <div className="op-section-card__body">
          <div className="op-form-grid op-grid--3">
            <div className="op-form-field">
              <label className="op-form-field__label">{t("subscriptions.planName", "Plan Name")}</label>
              <input className="op-input" value={planName} onChange={e => setPlanName(e.target.value)} />
            </div>
            <div className="op-form-field">
              <label className="op-form-field__label">{t("subscriptions.seats", "Seats")}</label>
              <input className="op-input" type="number" min={1} value={seats} onChange={e => setSeats(parseInt(e.target.value, 10))} />
            </div>
            <div className="op-form-field">
              <label className="op-form-field__label">{t("subscriptions.mrr", "MRR ({{currency}})", { currency: subscription.currency })}</label>
              <input className="op-input" value={mrr} onChange={e => setMrr(e.target.value)} />
            </div>
          </div>
          {error && <p className="op-form-error">{error}</p>}
        </div>
        <div className="op-section-card__footer">
          <button onClick={onClose} className="op-btn op-btn--ghost">{t("actions.cancel", "Cancel")}</button>
          <button onClick={() => mutation.mutate()} disabled={mutation.isPending} className="op-btn op-btn--primary">
            {mutation.isPending ? t("actions.saving", "Saving…") : t("subscriptions.saveChanges", "Save Changes")}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function SubscriptionManagement() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [upgradeTarget, setUpgradeTarget] = useState<Subscription | null>(null);

  const { data: rawSubscriptions, isLoading, isError } = useCommerceSubscriptions();
  const subscriptions: Subscription[] = Array.isArray(rawSubscriptions)
    ? (rawSubscriptions as Subscription[])
    : ((rawSubscriptions as { items?: Subscription[] } | undefined)?.items ?? []);

  if (isLoading) {
    return (
      <div className="op-page" style={{ alignItems: "center", paddingTop: "4rem" }}>
        <div className="op-spinner" />
      </div>
    );
  }

  if (isError) {
    return <div className="op-alert op-alert--danger">{t("subscriptions.loadError", "Failed to load subscriptions.")}</div>;
  }

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div className="op-page-header-left">
          <h1 className="op-page-title">{t("subscriptions.title", "Subscription Management")}</h1>
        </div>
        <span className="op-page-subtitle" style={{ alignSelf: "flex-start" }}>
          {t("subscriptions.count", "{{count}} subscription", { count: subscriptions.length })}
        </span>
      </div>

      {subscriptions.length === 0 ? (
        <div className="op-empty-state">
          <div className="op-empty-state__title">{t("subscriptions.noSubscriptions", "No subscriptions found.")}</div>
        </div>
      ) : (
        <div className="op-table-wrapper">
          <table className="op-table">
            <thead>
              <tr>
                {[t("subscriptions.plan", "Plan"), t("subscriptions.seats", "Seats"), t("subscriptions.mrrShort", "MRR"), t("subscriptions.billingCycle", "Billing Cycle"), t("subscriptions.nextRenewal", "Next Renewal"), t("common.status", "Status"), t("table.actions", "Actions")].map(h => (
                  <th key={h}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {subscriptions.map(sub => (
                <tr key={sub.id}>
                  <td style={{ fontWeight: 500 }}>{sub.planName}</td>
                  <td>{sub.seats}</td>
                  <td style={{ fontWeight: 600 }}>
                    {formatCurrency(sub.mrr, sub.currency)}
                  </td>
                  <td style={{ textTransform: "capitalize" }}>{sub.billingCycle}</td>
                  <td>{new Date(sub.currentPeriodEnd).toLocaleDateString()}</td>
                  <td><StatusBadge status={sub.status} /></td>
                  <td>
                    {sub.status !== "cancelled" && (
                      <button onClick={() => setUpgradeTarget(sub)} className="op-btn op-btn--primary op-btn--sm">
                        {t("subscriptions.upgradeDowngrade", "Upgrade / Downgrade")}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {upgradeTarget && (
        <UpgradeModal
          subscription={upgradeTarget}
          onClose={() => setUpgradeTarget(null)}
          onSuccess={() => queryClient.invalidateQueries({ queryKey: ["commerce", "subscriptions"] })}
        />
      )}
    </div>
  );
}

