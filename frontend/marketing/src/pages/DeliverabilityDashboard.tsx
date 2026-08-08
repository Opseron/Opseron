import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import api from "@shared/lib/apiClient";
import DeliverabilityGauge from "../components/DeliverabilityGauge";
import SuppressionListTable, { type SuppressionEntry } from "../components/SuppressionListTable";

// ── Types ─────────────────────────────────────────────────────────────────────

interface DeliverabilityStats {
  deliveryRate: number;
  bounceRate: number;
  hardBounces: number;
  softBounces: number;
  spamRate: number;
  reputationScore: number;
}

// ── Skeleton ──────────────────────────────────────────────────────────────────

function Skeleton({ width = "100%", height = 16 }: { width?: string | number; height?: number }) {
  return (
    <div
      className="op-skeleton"
      style={{ width, height, borderRadius: 6, display: "inline-block" }}
    />
  );
}

function GaugeSkeleton() {
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 8,
        padding: "20px 16px",
      }}
    >
      <Skeleton width={110} height={110} />
      <Skeleton width={80} height={10} />
    </div>
  );
}

// ── Reputation Score Card ─────────────────────────────────────────────────────

function ReputationCard({ score, loading }: { score?: number; loading: boolean }) {
  function reputationLabel(s: number) {
    if (s >= 90) return { label: "Excellent", color: "var(--op-success)" };
    if (s >= 75) return { label: "Good",      color: "var(--op-accent)"   };
    if (s >= 60) return { label: "Fair",       color: "var(--op-warning)" };
    return              { label: "Poor",       color: "var(--op-danger)"  };
  }

  const rep = score != null ? reputationLabel(score) : null;

  return (
    <div
      className="op-stat-card"
      style={{ flexDirection: "column", alignItems: "flex-start", gap: 8, padding: "20px 24px" }}
    >
      <div className="op-stat-card__label">Sender Reputation</div>
      {loading ? (
        <>
          <Skeleton width={60} height={36} />
          <Skeleton width={80} height={12} />
        </>
      ) : score != null && rep ? (
        <>
          <div
            style={{
              fontSize: "2.25rem",
              fontWeight: 700,
              color: rep.color,
              lineHeight: 1,
            }}
          >
            {score}
            <span style={{ fontSize: "1rem", fontWeight: 500, color: "var(--op-muted)", marginLeft: 4 }}>
              / 100
            </span>
          </div>
          <span
            className={`op-badge ${
              rep.label === "Excellent" ? "op-badge--success" :
              rep.label === "Good"      ? "op-badge--info"    :
              rep.label === "Fair"      ? "op-badge--warning" :
              "op-badge--danger"
            }`}
          >
            {rep.label}
          </span>
          <p style={{ fontSize: 11, color: "var(--op-muted)", marginTop: 4, lineHeight: 1.5 }}>
            Based on bounce rate, spam complaints, and sending history.
          </p>
        </>
      ) : (
        <div style={{ fontSize: 13, color: "var(--op-muted)" }}>No data available</div>
      )}
    </div>
  );
}

// ── Gauge Card ────────────────────────────────────────────────────────────────

function GaugeCard({
  rate,
  label,
  invertColors,
  loading,
  target,
}: {
  rate?: number;
  label: string;
  invertColors?: boolean;
  loading: boolean;
  target?: string;
}) {
  return (
    <div
      className="op-stat-card"
      style={{
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        padding: "20px 16px",
        gap: 4,
      }}
    >
      {loading ? (
        <GaugeSkeleton />
      ) : rate != null ? (
        <>
          <DeliverabilityGauge
            rate={rate}
            label={label}
            invertColors={invertColors}
            size="md"
          />
          {target && (
            <div style={{ fontSize: 10, color: "var(--op-muted)", marginTop: 4 }}>
              Target: {target}
            </div>
          )}
        </>
      ) : (
        <div style={{ fontSize: 13, color: "var(--op-muted)", textAlign: "center" }}>
          No data
        </div>
      )}
    </div>
  );
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default function DeliverabilityDashboard() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [showAddForm, setShowAddForm] = useState(false);
  const [addEmail, setAddEmail] = useState("");
  const [addReason, setAddReason] = useState("");

  const {
    data: stats,
    isLoading: statsLoading,
    isError: statsError,
    refetch: refetchStats,
  } = useQuery<DeliverabilityStats, Error>({
    queryKey: ["deliverability-stats"],
    queryFn: (): Promise<DeliverabilityStats> =>
      api.get("/api/marketing/deliverability/stats").then((r) => r.data),
    staleTime: 60_000,
    retry: 1,
    throwOnError: false,
  });

  const {
    data: suppressionList,
    isLoading: suppressionLoading,
    isError: suppressionError,
  } = useQuery<SuppressionEntry[], Error>({
    queryKey: ["suppression-list"],
    queryFn: (): Promise<SuppressionEntry[]> =>
      api.get("/api/marketing/deliverability/suppression-list").then((r) => r.data),
    staleTime: 60_000,
    retry: 1,
    throwOnError: false,
  });

  const addToSuppression = useMutation({
    mutationFn: ({ email, reason }: { email: string; reason: string }) =>
      api.post("/api/marketing/suppression", { email, reason }).then(r => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["suppression-list"] });
      toast.success(t("marketing.suppression.addSuccess", "Address added to suppression list"));
      setShowAddForm(false);
      setAddEmail("");
      setAddReason("");
    },
    onError: () => toast.error(t("marketing.suppression.addError", "Failed to add address")),
  });

  // Derived: hard bounce rate as a percentage of total sent
  // The API gives hardBounces + softBounces as counts; bounceRate is the combined %
  // We approximate hard bounce rate from the ratio if both counts are available
  const hardBounceRate =
    stats && stats.hardBounces + stats.softBounces > 0
      ? (stats.hardBounces / (stats.hardBounces + stats.softBounces)) * stats.bounceRate
      : stats?.bounceRate ?? 0;

  return (
    <div className="op-page">
      {/* Header */}
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">Email Deliverability</h1>
          <p className="op-page-subtitle">
            Monitor delivery health, bounce rates, spam complaints, and manage your suppression list.
          </p>
        </div>
        <button
          className="op-btn op-btn--secondary op-btn--sm"
          onClick={() => {
            refetchStats();
            qc.invalidateQueries({ queryKey: ["suppression-list"] });
          }}
          title="Refresh data"
        >
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <polyline points="23 4 23 10 17 10" />
            <polyline points="1 20 1 14 7 14" />
            <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" />
          </svg>
          Refresh
        </button>
      </div>

      {/* Stats error */}
      {statsError && (
        <div className="op-alert op-alert--danger">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <circle cx="12" cy="12" r="10" />
            <line x1="12" y1="8" x2="12" y2="12" />
            <line x1="12" y1="16" x2="12.01" y2="16" />
          </svg>
          <span>Failed to load deliverability stats. <button className="op-btn op-btn--ghost op-btn--sm" style={{ padding: "0 4px" }} onClick={() => refetchStats()}>Retry</button></span>
        </div>
      )}

      {/* Gauge cards row */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))",
          gap: 16,
        }}
      >
        <GaugeCard
          rate={stats?.deliveryRate}
          label="Delivery Rate"
          loading={statsLoading}
          target=">95%"
        />
        <GaugeCard
          rate={stats?.bounceRate}
          label="Bounce Rate"
          invertColors
          loading={statsLoading}
          target="<2%"
        />
        <GaugeCard
          rate={hardBounceRate}
          label="Hard Bounce Rate"
          invertColors
          loading={statsLoading}
          target="<1%"
        />
        <GaugeCard
          rate={stats?.spamRate}
          label="Spam Complaint Rate"
          invertColors
          loading={statsLoading}
          target="<0.1%"
        />
        <ReputationCard score={stats?.reputationScore} loading={statsLoading} />
      </div>

      {/* Bounce breakdown */}
      {(statsLoading || stats) && (
        <div className="op-section-card" style={{ padding: 20 }}>
          <div className="op-section-card__title" style={{ marginBottom: 16 }}>Bounce Breakdown</div>
          {statsLoading ? (
            <div style={{ display: "flex", gap: 32 }}>
              <Skeleton width={120} height={40} />
              <Skeleton width={120} height={40} />
            </div>
          ) : stats ? (
            <div style={{ display: "flex", gap: 32, flexWrap: "wrap" }}>
              <div>
                <div className="op-stat-card__label">Hard Bounces</div>
                <div style={{ fontSize: "1.5rem", fontWeight: 700, color: "var(--op-danger)" }}>
                  {stats.hardBounces.toLocaleString()}
                </div>
                <div style={{ fontSize: 11, color: "var(--op-muted)", marginTop: 2 }}>
                  Permanent delivery failures — auto-suppressed
                </div>
              </div>
              <div>
                <div className="op-stat-card__label">Soft Bounces</div>
                <div style={{ fontSize: "1.5rem", fontWeight: 700, color: "var(--op-warning)" }}>
                  {stats.softBounces.toLocaleString()}
                </div>
                <div style={{ fontSize: 11, color: "var(--op-muted)", marginTop: 2 }}>
                  Temporary delivery failures — retried automatically
                </div>
              </div>
            </div>
          ) : null}
        </div>
      )}

      {/* Suppression list */}
      <div className="op-section-card" style={{ padding: 20 }}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            marginBottom: 16,
            flexWrap: "wrap",
            gap: 8,
          }}
        >
          <div>
            <div className="op-section-card__title">{t("marketing.suppression.sectionTitle", "Suppression List")}</div>
            <p style={{ fontSize: 12, color: "var(--op-muted)", marginTop: 4 }}>
              {t("marketing.suppression.sectionDesc", "Addresses that will not receive marketing emails — hard bounces, unsubscribes, and manual entries.")}
            </p>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            {!suppressionLoading && suppressionList && (
              <span className="op-badge op-badge--neutral">
                {suppressionList.length.toLocaleString()} {suppressionList.length === 1 ? "address" : "addresses"}
              </span>
            )}
            <button
              className="op-btn op-btn--primary op-btn--sm"
              onClick={() => setShowAddForm(v => !v)}
            >
              {t("marketing.suppression.addButton", "Add to Suppression")}
            </button>
          </div>
        </div>

        {/* Inline add form */}
        {showAddForm && (
          <div className="op-section-card" style={{ padding: 16, marginBottom: 16, background: "var(--op-bg, #F9F8F8)", border: "1px solid var(--op-border, var(--op-border))" }}>
            <div className="grid-weighted" style={{ display: "grid", gridTemplateColumns: "1fr 1fr auto", gap: 8, alignItems: "flex-end" }}>
              <div className="op-form-field" style={{ margin: 0 }}>
                <label className="op-form-field__label" htmlFor="suppress-email" style={{ marginBottom: 4 }}>
                  {t("common.email", "Email Address")} *
                </label>
                <input
                  id="suppress-email"
                  className="op-input"
                  type="email"
                  value={addEmail}
                  onChange={e => setAddEmail(e.target.value)}
                  placeholder="user@example.com"
                />
              </div>
              <div className="op-form-field" style={{ margin: 0 }}>
                <label className="op-form-field__label" htmlFor="suppress-reason" style={{ marginBottom: 4 }}>
                  {t("common.reason", "Reason")}
                </label>
                <input
                  id="suppress-reason"
                  className="op-input"
                  value={addReason}
                  onChange={e => setAddReason(e.target.value)}
                  placeholder={t("marketing.suppression.reasonPlaceholder", "e.g. hard bounce, manual")}
                />
              </div>
              <div style={{ display: "flex", gap: 6 }}>
                <button
                  className="op-btn op-btn--primary op-btn--sm"
                  disabled={!addEmail || addToSuppression.isPending}
                  onClick={() => addToSuppression.mutate({ email: addEmail, reason: addReason })}
                >
                  {addToSuppression.isPending ? t("actions.saving", "Saving…") : t("actions.add", "Add")}
                </button>
                <button
                  className="op-btn op-btn--ghost op-btn--sm"
                  onClick={() => { setShowAddForm(false); setAddEmail(""); setAddReason(""); }}
                >
                  {t("actions.cancel", "Cancel")}
                </button>
              </div>
            </div>
          </div>
        )}

        {suppressionError ? (
          <div className="op-alert op-alert--danger">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="12" cy="12" r="10" />
              <line x1="12" y1="8" x2="12" y2="12" />
              <line x1="12" y1="16" x2="12.01" y2="16" />
            </svg>
            <span>Failed to load suppression list.</span>
          </div>
        ) : suppressionLoading ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {/* Toolbar op-skeleton */}
            <div style={{ display: "flex", gap: 10 }}>
              <Skeleton width="40%" height={32} />
              <Skeleton width={140} height={32} />
              <div style={{ marginLeft: "auto" }}><Skeleton width={100} height={32} /></div>
            </div>
            {/* Table op-skeleton */}
            {Array.from({ length: 5 }).map((_, i) => (
              <div
                key={i}
                style={{
                  display: "flex",
                  gap: 16,
                  padding: "10px 0",
                  borderBottom: "1px solid var(--op-border)",
                }}
              >
                <Skeleton width="35%" height={14} />
                <Skeleton width="15%" height={14} />
                <Skeleton width="20%" height={14} />
              </div>
            ))}
          </div>
        ) : (
          <SuppressionListTable entries={suppressionList ?? []} />
        )}
      </div>
    </div>
  );
}