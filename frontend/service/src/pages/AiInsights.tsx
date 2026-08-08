import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { customFetch } from "@workspace/api-client-react";
import { Sparkles, Clock, CheckCircle, AlertTriangle, RefreshCw } from "lucide-react";

export default function AiInsights() {
  const { t } = useTranslation();

  const { data: slaData, isLoading: _slaLoading, refetch: refetchSla } = useQuery({
    queryKey: ["service-ai-sla"],
    queryFn: () => customFetch<Record<string, unknown>>("/api/service/stats/sla"),
  });

  const { data: csatData, isLoading: _csatLoading } = useQuery({
    queryKey: ["service-ai-csat"],
    queryFn: () => customFetch<Record<string, unknown>>("/api/service/stats/csat"),
  });

  const { data: fcrData } = useQuery({
    queryKey: ["service-ai-fcr"],
    queryFn: () => customFetch<Record<string, unknown>>("/api/service/stats/first-contact-resolution"),
  });

  const { data: resolutionData } = useQuery({
    queryKey: ["service-ai-resolution"],
    queryFn: () => customFetch<Record<string, unknown>>("/api/service/stats/avg-resolution-time"),
  });

  const sla = (slaData ?? {}) as Record<string, unknown>;
  const csat = (csatData ?? {}) as Record<string, unknown>;
  const fcr = (fcrData ?? {}) as Record<string, unknown>;
  const resolution = (resolutionData ?? {}) as Record<string, unknown>;

  const complianceRate = Number(sla["rate"] ?? 0);
  const csatScore = Number(csat["score"] ?? csat["value"] ?? 0);
  const fcrRate = Number(fcr["rate"] ?? 0);
  const avgHours = Number(resolution["hours"] ?? resolution["avgResolutionTime"] ?? 0);

  const metrics = [
    { label: "SLA Compliance", value: `${complianceRate.toFixed(1)}%`, status: complianceRate >= 90 ? "good" : complianceRate >= 70 ? "warning" : "critical", icon: <Clock size={16} /> },
    { label: "CSAT Score", value: `${csatScore.toFixed(1)}/5`, status: csatScore >= 4 ? "good" : csatScore >= 3 ? "warning" : "critical", icon: <Sparkles size={16} /> },
    { label: "First Contact Resolution", value: `${fcrRate.toFixed(1)}%`, status: fcrRate >= 70 ? "good" : fcrRate >= 50 ? "warning" : "critical", icon: <CheckCircle size={16} /> },
    { label: "Avg Resolution Time", value: avgHours >= 24 ? `${(avgHours / 24).toFixed(1)}d` : `${avgHours.toFixed(1)}h`, status: avgHours <= 8 ? "good" : avgHours <= 24 ? "warning" : "critical", icon: <AlertTriangle size={16} /> },
  ];

  const insights = [
    {
      title: "SLA Performance",
      body: complianceRate >= 90
        ? `SLA compliance at ${complianceRate.toFixed(0)}% — well above target. Keep up the performance.`
        : complianceRate >= 70
          ? `SLA compliance at ${complianceRate.toFixed(0)}% — below the 90% target. Review breached orders.`
          : `SLA compliance critically low at ${complianceRate.toFixed(0)}%. Immediate action required.`,
      severity: complianceRate >= 90 ? "info" : complianceRate >= 70 ? "warning" : "critical",
    },
    {
      title: "Customer Satisfaction",
      body: csatScore >= 4
        ? `CSAT score of ${csatScore.toFixed(1)}/5 — customers are satisfied with service quality.`
        : `CSAT score of ${csatScore.toFixed(1)}/5 — below the 4.0 target. Review recent feedback.`,
      severity: csatScore >= 4 ? "info" : csatScore >= 3 ? "warning" : "critical",
    },
    {
      title: "Resolution Efficiency",
      body: avgHours <= 8
        ? `Average resolution time of ${avgHours.toFixed(1)}h — within the 8-hour target. Team is efficient.`
        : avgHours <= 24
          ? `Average resolution time of ${avgHours.toFixed(1)}h — above the 8-hour target. Identify bottlenecks.`
          : `Average resolution time of ${(avgHours / 24).toFixed(1)}d — significantly over target. Process review needed.`,
      severity: avgHours <= 8 ? "info" : avgHours <= 24 ? "warning" : "critical",
    },
  ];

  const severityColors: Record<string, string> = {
    info: "var(--op-info)",
    warning: "var(--op-warning)",
    critical: "var(--op-danger)",
  };

  const severityBgs: Record<string, string> = {
    info: "var(--op-info-bg)",
    warning: "var(--op-warning-bg)",
    critical: "var(--op-danger-bg)",
  };

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">{t("service.aiInsights", "AI Insights")}</h1>
          <p className="op-page-subtitle">Real-time intelligence on your service operations</p>
        </div>
        <div className="op-header-actions">
          <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => refetchSla()}>
            <RefreshCw size={14} /> Refresh
          </button>
        </div>
      </div>

      {/* Metric Cards */}
      <div className="op-grid op-grid--4 op-gap-md op-mb-lg">
        {metrics.map(m => (
          <div key={m.label} className="op-section-card" style={{ padding: "1.25rem" }}>
            <div className="op-inline op-inline--align-center op-inline--gap-sm op-text-sm op-text-muted op-mb-sm">
              <span style={{ color: m.status === "good" ? "var(--op-success)" : m.status === "warning" ? "var(--op-warning)" : "var(--op-danger)" }}>{m.icon}</span>
              {m.label}
            </div>
            <div className="op-text-lg op-font-bold">{m.value}</div>
          </div>
        ))}
      </div>

      {/* Insight Cards */}
      <h2 style={{ fontSize: "1rem", fontWeight: 600, marginBottom: "1rem" }}>Key Insights</h2>
      <div className="op-stack op-stack--gap-md">
        {insights.map((insight, i) => (
          <div key={i} className="op-section-card" style={{ padding: "1.25rem", borderLeft: `4px solid ${severityColors[insight.severity]}` }}>
            <div className="op-inline op-inline--align-center op-inline--gap-sm op-mb-sm">
              <span className="op-badge" style={{ background: severityBgs[insight.severity], color: severityColors[insight.severity], border: `1px solid ${severityColors[insight.severity]}` }}>
                {insight.severity.charAt(0).toUpperCase() + insight.severity.slice(1)}
              </span>
              <span style={{ fontWeight: 600, fontSize: "0.9375rem" }}>{insight.title}</span>
            </div>
            <p style={{ fontSize: "0.875rem", color: "var(--op-secondary)", lineHeight: 1.6 }}>{insight.body}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
