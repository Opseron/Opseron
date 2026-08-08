import React from "react";
import { useTranslation } from "react-i18next";
import { useParams, Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import api from "@shared/lib/apiClient";
import ABTestSetupForm from "../components/ABTestSetupForm";
import ABTestResultsCard, { type ABTest } from "../components/ABTestResultsCard";

// ── Skeleton ──────────────────────────────────────────────────────────────────

function Skeleton({ width = "100%", height = 16 }: { width?: string | number; height?: number }) {
  return (
    <div
      className="op-skeleton"
      style={{ width, height, borderRadius: 6, display: "inline-block" }}
    />
  );
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default function ABTestManager() {
  const { t } = useTranslation();
  const { id: campaignId } = useParams<{ id: string }>();

  const { data: abTest, isLoading } = useQuery<ABTest | null>({
    queryKey: ["campaign-ab-test", campaignId],
    queryFn: () =>
      api
        .get(`/api/marketing/campaigns/${campaignId}/ab-test`)
        .then((r) => r.data)
        .catch((err) => {
          // 404 means no test exists yet — treat as null
          if (err?.response?.status === 404) return null;
          throw err;
        }),
    enabled: !!campaignId,
    staleTime: 30_000,
    retry: false,
  });

  return (
    <div className="op-page">
      {/* Breadcrumb */}
      <nav
        aria-label="Breadcrumb"
        style={{
          fontSize: 12,
          color: "var(--op-muted)",
          marginBottom: 12,
          display: "flex",
          alignItems: "center",
          gap: 6,
        }}
      >
        <Link to="/marketing" style={{ color: "var(--op-muted)", textDecoration: "none" }}>
          Campaigns
        </Link>
        <span>›</span>
        <Link
          to={`/marketing/campaigns/${campaignId}`}
          style={{ color: "var(--op-muted)", textDecoration: "none" }}
        >
          Campaign
        </Link>
        <span>›</span>
        <span style={{ color: "var(--op-text)" }}>A/B Test</span>
      </nav>

      {/* Header */}
      <div className="op-page-header" style={{ marginBottom: 24 }}>
        <div>
          <h1 className="op-page-title">{t("marketing.abTestManager", "A/B Test Manager")}</h1>
          <p style={{ fontSize: 13, color: "var(--op-muted)", marginTop: 4 }}>
            Compare variants to find what resonates best with your audience.
          </p>
        </div>
      </div>

      {/* Content */}
      {isLoading ? (
        <div className="op-section-card" style={{ padding: 24 }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <Skeleton height={32} width="40%" />
            <div className="grid-2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              <Skeleton height={180} />
              <Skeleton height={180} />
            </div>
            <Skeleton height={80} />
          </div>
        </div>
      ) : abTest ? (
        <div className="op-section-card" style={{ padding: 24 }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              marginBottom: 20,
            }}
          >
            <div className="op-section-card__title">Test Results</div>
            <Link
              to={`/marketing/campaigns/${campaignId}`}
              className="op-btn op-btn--ghost op-btn--sm"
            >
              ← Back to Campaign
            </Link>
          </div>
          <ABTestResultsCard test={abTest} campaignId={campaignId!} />
        </div>
      ) : (
        <div className="op-section-card" style={{ padding: 24 }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              marginBottom: 20,
            }}
          >
            <div>
              <div className="op-section-card__title">Set Up A/B Test</div>
              <p style={{ fontSize: 13, color: "var(--op-muted)", marginTop: 4 }}>
                Define variants, split percentage, and winner criteria.
              </p>
            </div>
            <Link
              to={`/marketing/campaigns/${campaignId}`}
              className="op-btn op-btn--ghost op-btn--sm"
            >
              ← Back to Campaign
            </Link>
          </div>
          <ABTestSetupForm campaignId={campaignId!} />
        </div>
      )}
    </div>
  );
}
