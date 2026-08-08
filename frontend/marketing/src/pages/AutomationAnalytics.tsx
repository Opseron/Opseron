import React from "react";
import { useTranslation } from "react-i18next";
import { useParams, Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import api from "@shared/lib/apiClient";
import AutomationStepFunnel from "../components/AutomationStepFunnel";

// ── Types ─────────────────────────────────────────────────────────────────────

interface AutomationAnalyticsData {
  enrolled: number;
  active: number;
  completed: number;
  exited: number;
  conversionRate: number;
  stepFunnel: Array<{ step: string; count: number }>;
}

// ── Skeleton ──────────────────────────────────────────────────────────────────

function Skeleton({ width = "100%", height = 16 }: { width?: string | number; height?: number }) {
  return (
    <div
      className="op-skeleton-bar"
      style={{ width, height, display: "inline-block" }}
    />
  );
}

// ── Stat Card ─────────────────────────────────────────────────────────────────

function StatCard({
  label,
  value,
  color,
}: {
  label: string;
  value: string | number;
  color?: string;
}) {
  return (
    <div className="op-stat-card">
      <div className="op-stat-card__label">{label}</div>
      <div className="op-stat-card__value" style={{ color: color ?? "inherit", fontSize: "1.25rem" }}>
        {value}
      </div>
    </div>
  );
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default function AutomationAnalytics() {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();

  const { data, isLoading, isError, refetch } = useQuery<AutomationAnalyticsData, Error>({
    queryKey: ["automation-analytics", id],
    queryFn: (): Promise<AutomationAnalyticsData> =>
      api.get(`/api/marketing/automation/${id}/analytics`).then((r) => r.data),
    staleTime: 60_000,
    retry: 1,
    throwOnError: false,
  });

  const hasFunnel = (data?.stepFunnel?.length ?? 0) > 0;

  return (
    <div className="op-page">
      {/* Header */}
      <div className="op-page-header" style={{ marginBottom: 20 }}>
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
            <Link
              to="/marketing/automation"
              style={{ fontSize: 13, color: "var(--op-muted)", textDecoration: "none" }}
            >
              ← Automation Workflows
            </Link>
          </div>
          <h1 className="op-page-title">{t("marketing.automationAnalytics", "Automation Analytics")}</h1>
          <p className="op-page-subtitle">
            Enrollment stats and step-by-step funnel for this automation workflow.
          </p>
        </div>
      </div>

      {/* Enrollment stats */}
      <div className="op-stats-grid" style={{ marginBottom: 20 }}>
        {isLoading ? (
          Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="op-stat-card">
              <Skeleton width="60%" height={10} />
              <div style={{ marginTop: 8 }}>
                <Skeleton width="50%" height={24} />
              </div>
            </div>
          ))
        ) : isError ? null : (
          <>
            <StatCard
              label="Enrolled"
              value={data?.enrolled.toLocaleString() ?? "—"}
              color="var(--op-accent)"
            />
            <StatCard
              label="Active"
              value={data?.active.toLocaleString() ?? "—"}
              color="var(--op-success)"
            />
            <StatCard
              label="Completed"
              value={data?.completed.toLocaleString() ?? "—"}
              color="var(--op-success)"
            />
            <StatCard
              label="Exited"
              value={data?.exited.toLocaleString() ?? "—"}
              color="var(--op-muted)"
            />
            <StatCard
              label="Conversion Rate"
              value={
                data != null
                  ? `${(data.conversionRate * 100).toFixed(1)}%`
                  : "—"
              }
              color="var(--op-accent)"
            />
          </>
        )}
      </div>

      {/* Funnel chart */}
      {isLoading ? (
        <div className="op-section-card" style={{ padding: 24 }}>
          <Skeleton width="30%" height={18} />
          <div style={{ marginTop: 20, display: "flex", flexDirection: "column", gap: 16 }}>
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i}>
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
                  <Skeleton width="35%" height={13} />
                  <Skeleton width="15%" height={13} />
                </div>
                <Skeleton width="100%" height={12} />
              </div>
            ))}
          </div>
        </div>
      ) : isError ? (
        <div className="op-section-card" style={{ padding: "48px 24px", textAlign: "center" }}>
          <div className="op-empty-state">
            <div className="op-empty-state__icon">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="var(--op-danger)" strokeWidth="2">
                <circle cx="12" cy="12" r="10" />
                <line x1="12" y1="8" x2="12" y2="12" />
                <line x1="12" y1="16" x2="12.01" y2="16" />
              </svg>
            </div>
            <div className="op-empty-state__title">Failed to load analytics</div>
            <div className="op-empty-state__description">
              There was an error fetching the workflow analytics. Please try again.
            </div>
            <button
              className="op-btn op-btn--primary op-btn--sm"
              style={{ marginTop: 16 }}
              onClick={() => refetch()}
            >
              Retry
            </button>
          </div>
        </div>
      ) : !hasFunnel ? (
        <div className="op-section-card" style={{ padding: "64px 24px", textAlign: "center" }}>
          <div className="op-empty-state">
            <div className="op-empty-state__icon">
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="var(--op-accent)" strokeWidth="1.5">
                <path d="M22 3H2l8 9.46V19l4 2v-8.54L22 3z" />
              </svg>
            </div>
            <div className="op-empty-state__title">No funnel data yet</div>
            <div className="op-empty-state__description">
              Contacts haven&apos;t moved through this workflow yet. Check back once the automation is running.
            </div>
          </div>
        </div>
      ) : (
        <div className="op-section-card" style={{ padding: 24 }}>
          <div className="op-section-card__title" style={{ marginBottom: 20 }}>Step Funnel</div>
          <AutomationStepFunnel steps={data!.stepFunnel} />
        </div>
      )}
    </div>
  );
}
