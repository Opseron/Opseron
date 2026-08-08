import React from "react";
import { useQuery } from "@tanstack/react-query";
import api from "@shared/lib/apiClient";
import { useAuth } from "@shared/contexts/AuthContext";

// ── Types ────────────────────────────────────────────────────────────────────

interface Subscription {
  id: string;
  status: "active" | "past_due" | "trialing" | "canceled";
  planId: string;
  planName: string;
  seatCount: number;
  billingCycle: "monthly" | "annual";
  currentPeriodEnd: string;
  trialActive: boolean;
  trialEndsAt: string | null;
}

interface Invoice {
  id: string;
  number: string;
  status: string;
  amountDue: number;
  amountPaid: number;
  currency: string;
  created: number;
  hostedInvoiceUrl: string | null;
  invoicePdf: string | null;
}

interface Plan {
  id: string;
  name: string;
  monthlyPricePerSeat: number;
  annualPricePerSeat: number;
  maxSeats: number | null;
  features: string[];
}

interface UsageData {
  activeUsers?: number;
  totalUsers?: number;
  storageUsedMb?: number;
  storageLimitMb?: number;
}

// ── Helpers ──────────────────────────────────────────────────────────────────

function formatCurrency(amountCents: number, currency: string) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: currency.toUpperCase() }).format(amountCents / 100);
}

function formatDate(ts: number | string) {
  const d = typeof ts === "number" ? new Date(ts * 1000) : new Date(ts);
  return d.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" });
}

function daysUntil(dateStr: string) {
  const diff = new Date(dateStr).getTime() - Date.now();
  return Math.max(0, Math.ceil(diff / (1000 * 60 * 60 * 24)));
}

function statusBadge(status: string) {
  if (status === "active") return <span className="op-badge badge-green">Active</span>;
  if (status === "trialing") return <span className="op-badge" style={{ background: "var(--op-warning-bg)", color: "var(--op-chart-2)", border: "1px solid var(--op-warning-bg)" }}>Trialing</span>;
  if (status === "past_due") return <span className="op-badge" style={{ background: "var(--op-warning-bg)", color: "var(--op-danger)", border: "1px solid var(--op-danger-bg)" }}>Past Due</span>;
  if (status === "canceled") return <span className="op-badge" style={{ background: "var(--op-danger-bg)", color: "var(--op-danger)", border: "1px solid var(--op-danger-bg)" }}>Canceled</span>;
  return <span className="op-badge">{status}</span>;
}

function invoiceStatusBadge(status: string) {
  if (status === "paid") return <span className="op-badge badge-green">Paid</span>;
  if (status === "open") return <span className="op-badge" style={{ background: "var(--op-warning-bg)", color: "var(--op-chart-2)", border: "1px solid var(--op-warning-bg)" }}>Open</span>;
  return <span className="op-badge" style={{ background: "var(--op-gray-100)", color: "var(--op-muted)", border: "1px solid var(--op-border)" }}>{status}</span>;
}

// ── Component ────────────────────────────────────────────────────────────────

export default function BillingSettings() {
  const { user } = useAuth();

  const { data: subData } = useQuery<{ subscription: Subscription | null }>({
    queryKey: ["billing-subscription"],
    queryFn: () => api.get("/api/auth/billing/subscription").then(r => r.data).catch(() => ({ subscription: null })),
    enabled: !!user });

  const { data: invoicesData } = useQuery<{ invoices: Invoice[] }>({
    queryKey: ["billing-invoices"],
    queryFn: () => api.get("/api/auth/billing/invoices").then(r => {
      const data = r.data;
      return Array.isArray(data) ? { invoices: data } : (data ?? { invoices: [] });
    }).catch(() => ({ invoices: [] })),
    enabled: !!user });

  const { data: plansData } = useQuery<Plan[]>({
    queryKey: ["billing-plans"],
    queryFn: () => api.get("/api/auth/billing/plans").then(r => {
      const data = r.data;
      return Array.isArray(data) ? data : (data?.plans ?? []);
    }).catch(() => []),
    enabled: !!user });

  const { data: usage } = useQuery<UsageData>({
    queryKey: ["billing-usage"],
    queryFn: () => api.get("/api/users/usage").then(r => r.data).catch(() => ({})),
    enabled: !!user });

  const sub = subData?.subscription ?? null;
  const invoices = invoicesData?.invoices ?? [];
  const plans = plansData ?? [];

  const storageUsed = usage?.storageUsedMb ?? 0;
  const storageLimit = usage?.storageLimitMb ?? 10240;
  const storagePct = storageLimit > 0 ? Math.min((storageUsed / storageLimit) * 100, 100) : 0;

  const activeUsers = usage?.activeUsers ?? 0;
  const seatLimit = sub?.seatCount ?? null;
  const seatPct = seatLimit ? Math.min((activeUsers / seatLimit) * 100, 100) : 0;

  const isEnterprise = sub?.planId === "enterprise";
  const isPastDue = sub?.status === "past_due";

  // Find current plan index to determine which plans are "higher tier"
  const currentPlanIdx = plans.findIndex(p => p.id === sub?.planId);

  return (
    <div style={{ display: "grid", gap: "1.25rem", maxWidth: "52rem" }}>

      {/* ── Grace period warning ─────────────────────────────────────────── */}
      {isPastDue && (
        <div style={{
          padding: "0.875rem 1rem",
          background: "var(--op-warning-bg)",
          border: "1px solid var(--op-danger-bg)",
          borderLeft: "4px solid var(--op-danger)",
          borderRadius: "8px",
          display: "flex",
          alignItems: "flex-start",
          gap: "0.75rem" }}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--op-danger)" strokeWidth="2" style={{ flexShrink: 0, marginTop: "1px" }}>
            <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/>
            <line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>
          </svg>
          <div>
            <div style={{ fontWeight: 600, color: "var(--op-danger)", fontSize: "0.875rem" }}>Payment failed</div>
            <div style={{ fontSize: "0.8125rem", color: "var(--op-muted)", marginTop: "0.25rem" }}>
              Your account will become read-only in{" "}
              {sub?.currentPeriodEnd ? `${daysUntil(sub.currentPeriodEnd)} days` : "a few days"}.
              Update your payment method to continue uninterrupted access.
            </div>
          </div>
        </div>
      )}

      {/* ── Plan card ────────────────────────────────────────────────────── */}
      <div className="op-section-card">
        <div className="op-section-card__header">
          <h3 className="op-section-card__title">Current Plan</h3>
          {sub ? statusBadge(sub.status) : <span className="op-badge" style={{ background: "var(--op-gray-100)", color: "var(--op-muted)" }}>No plan</span>}
        </div>
        <div className="op-section-card__body">
          {sub ? (
            <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", flexWrap: "wrap", gap: "1rem" }}>
              <div>
                <div style={{ fontSize: "1.375rem", fontWeight: 700, color: "var(--op-text)" }}>{sub.planName}</div>
                <div style={{ fontSize: "0.8125rem", color: "var(--op-muted)", marginTop: "0.375rem", display: "flex", flexDirection: "column", gap: "0.2rem" }}>
                  <span>Billing cycle: <strong style={{ color: "var(--op-gray-700)" }}>{sub.billingCycle === "annual" ? "Annual" : "Monthly"}</strong></span>
                  <span>
                    {sub.status === "trialing" && sub.trialEndsAt
                      ? `Trial ends: ${formatDate(sub.trialEndsAt)}`
                      : sub.currentPeriodEnd
                        ? `Renews: ${formatDate(sub.currentPeriodEnd)}`
                        : null}
                  </span>
                  <span>Seats: <strong style={{ color: "var(--op-gray-700)" }}>{sub.seatCount ?? "Unlimited"}</strong></span>
                </div>
              </div>
              {!isEnterprise && (
                <button style={{ height: "1.75rem", background: "var(--op-accent)", color: "#fff", border: "none", borderRadius: "4px", fontSize: "0.75rem", padding: "0 0.75rem", cursor: "pointer", fontWeight: 600, fontFamily: "inherit" }}>Upgrade Plan</button>
              )}
            </div>
          ) : (
            <div style={{ color: "var(--op-muted)", fontSize: "0.875rem" }}>No active subscription found.</div>
          )}
        </div>
      </div>

      {/* ── Usage meters ─────────────────────────────────────────────────── */}
      <div className="op-section-card">
        <div className="op-section-card__header">
          <h3 className="op-section-card__title">Usage</h3>
          <span style={{ fontSize: "0.75rem", color: "var(--op-muted)" }}>Current billing period</span>
        </div>
        <div className="op-section-card__body" style={{ display: "grid", gap: "1.25rem" }}>

          {/* Active users meter */}
          <div>
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "0.5rem" }}>
              <span style={{ fontSize: "0.8125rem", fontWeight: 600, color: "var(--op-gray-700)" }}>Active Users</span>
              <span style={{ fontSize: "0.8125rem", color: "var(--op-muted)" }}>
                {activeUsers} / {seatLimit != null ? seatLimit : "Unlimited"}
              </span>
            </div>
            {seatLimit != null ? (
              <div style={{ height: 6, background: "var(--op-border-light)", borderRadius: 99, overflow: "hidden" }}>
                <div style={{
                  width: `${seatPct}%`, height: "100%",
                  background: seatPct > 90 ? "var(--op-danger)" : seatPct > 70 ? "var(--op-warning)" : "var(--op-accent)",
                  borderRadius: 99, transition: "width 0.4s" }} />
              </div>
            ) : (
              <div style={{ height: 6, background: "var(--op-border-light)", borderRadius: 99 }}>
                <div style={{ width: "100%", height: "100%", background: "var(--op-success)", borderRadius: 99 }} />
              </div>
            )}
          </div>

          {/* Storage meter */}
          <div>
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "0.5rem" }}>
              <span style={{ fontSize: "0.8125rem", fontWeight: 600, color: "var(--op-gray-700)" }}>Storage</span>
              <span style={{ fontSize: "0.8125rem", color: "var(--op-muted)" }}>
                {storageUsed < 1024 ? `${storageUsed} MB` : `${(storageUsed / 1024).toFixed(1)} GB`}
                {" / "}
                {storageLimit < 1024 ? `${storageLimit} MB` : `${(storageLimit / 1024).toFixed(0)} GB`}
              </span>
            </div>
            <div style={{ height: 6, background: "var(--op-border-light)", borderRadius: 99, overflow: "hidden" }}>
              <div style={{
                width: `${storagePct}%`, height: "100%",
                background: storagePct > 80 ? "var(--op-danger)" : "var(--op-accent)",
                borderRadius: 99, transition: "width 0.4s" }} />
            </div>
          </div>

        </div>
      </div>

      {/* ── Invoices ─────────────────────────────────────────────────────── */}
      <div className="op-section-card">
        <div className="op-section-card__header">
          <h3 className="op-section-card__title">Invoices</h3>
        </div>
        <div className="op-section-card__body" style={{ padding: 0 }}>
          {invoices.length === 0 ? (
            <div className="op-empty-state" style={{ padding: "2rem" }}>
              <div className="op-empty-state__icon">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--op-accent)" strokeWidth="2">
                  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
                  <polyline points="14 2 14 8 20 8"/>
                  <line x1="16" y1="13" x2="8" y2="13"/>
                  <line x1="16" y1="17" x2="8" y2="17"/>
                </svg>
              </div>
              <div className="op-empty-state__title">No invoices yet</div>
              <div className="op-empty-state__description">Invoices will appear here after your first billing cycle.</div>
            </div>
          ) : (
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.8125rem" }}>
              <thead>
                <tr style={{ borderBottom: "1px solid var(--op-border)" }}>
                  {["Invoice", "Date", "Amount", "Status", ""].map(h => (
                    <th key={h} style={{ padding: "0.625rem 1.25rem", textAlign: "left", fontWeight: 600, color: "var(--op-muted)", fontSize: "0.75rem", textTransform: "uppercase", letterSpacing: "0.04em" }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {invoices.slice(0, 12).map((inv, i) => (
                  <tr key={inv.id} style={{ borderBottom: i < invoices.length - 1 ? "1px solid var(--op-gray-100)" : "none" }}>
                    <td style={{ padding: "0.75rem 1.25rem", color: "var(--op-gray-700)", fontWeight: 500 }}>{inv.number}</td>
                    <td style={{ padding: "0.75rem 1.25rem", color: "var(--op-muted)" }}>{formatDate(inv.created)}</td>
                    <td style={{ padding: "0.75rem 1.25rem", color: "var(--op-gray-700)" }}>{formatCurrency(inv.amountDue, inv.currency)}</td>
                    <td style={{ padding: "0.75rem 1.25rem" }}>{invoiceStatusBadge(inv.status)}</td>
                    <td style={{ padding: "0.75rem 1.25rem", textAlign: "right" }}>
                      {inv.invoicePdf && (
                        <a href={inv.invoicePdf} target="_blank" rel="noopener noreferrer"
                          style={{ fontSize: "0.75rem", color: "var(--op-accent)", textDecoration: "none", fontWeight: 500 }}>
                          PDF ↓
                        </a>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* ── Plans comparison ─────────────────────────────────────────────── */}
      {!isEnterprise && plans.length > 0 && (
        <div className="op-section-card">
          <div className="op-section-card__header">
            <h3 className="op-section-card__title">Available Plans</h3>
          </div>
          <div className="op-section-card__body" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: "1rem" }}>
            {plans.map((plan, idx) => {
              const isCurrent = plan.id === sub?.planId;
              const isHigher = idx > currentPlanIdx && currentPlanIdx >= 0;
              return (
                <div key={plan.id} style={{
                  padding: "1rem",
                  borderRadius: "8px",
                  border: isCurrent ? "2px solid var(--op-accent)" : "1px solid var(--op-border)",
                  background: isCurrent ? "var(--op-accent-lt)" : "var(--op-bg)",
                  display: "flex",
                  flexDirection: "column",
                  gap: "0.75rem" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <div style={{ fontWeight: 700, color: "var(--op-text)", fontSize: "1rem" }}>{plan.name}</div>
                    {isCurrent && <span className="op-badge badge-green" style={{ fontSize: "0.6875rem" }}>Current</span>}
                  </div>
                  <div>
                    <span style={{ fontSize: "1.25rem", fontWeight: 700, color: "var(--op-brand-dk)" }}>
                      ${(plan.monthlyPricePerSeat / 100).toFixed(0)}
                    </span>
                    <span style={{ fontSize: "0.75rem", color: "var(--op-muted)" }}> /seat/mo</span>
                  </div>
                  <ul style={{ margin: 0, padding: "0 0 0 1rem", fontSize: "0.8125rem", color: "var(--op-gray-700)", display: "flex", flexDirection: "column", gap: "0.25rem" }}>
                    {(plan.features ?? []).map(f => <li key={f}>{f}</li>)}
                  </ul>
                  {isHigher && (
                    <button className="op-btn op-btn--primary op-btn--sm" style={{ marginTop: "auto" }}>
                      Upgrade to {plan.name}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

    </div>
  );
}