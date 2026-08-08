import React from "react";
import { useQuery } from "@tanstack/react-query";
import { customFetch } from "@workspace/api-client-react";
import { ListPageLayout } from "@shared/components/ListPageLayout";

const reportQueries = [
  { key: "pipeline", label: "Pipeline value", path: "/api/crm/stats/pipeline", read: (d: Record<string, unknown>) => d.pipelineValue ?? d.totalValue ?? 0 },
  { key: "win-rate", label: "Win rate", path: "/api/crm/stats/win-rate", read: (d: Record<string, unknown>) => `${d.rate ?? 0}%` },
  { key: "closed", label: "Closed deals", path: "/api/crm/stats/closed-deals", read: (d: Record<string, unknown>) => d.count ?? d.total ?? 0 },
  { key: "revenue", label: "Revenue growth", path: "/api/crm/stats/revenue", read: (d: Record<string, unknown>) => `${d.growthRate ?? 0}%` },
];

export default function Reports() {
  const { data = [], isLoading, refetch } = useQuery({
    queryKey: ["crm-reports-summary"],
    queryFn: async () => Promise.all(reportQueries.map(async report => ({ ...report, data: await customFetch<Record<string, unknown>>(report.path) }))),
  });

  return (
    <ListPageLayout
      title="Reports"
      subtitle="Analytics and performance reports"
      createButtonLabel="Refresh"
      onCreateNew={() => void refetch()}
    >
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(12rem,1fr))", gap: "var(--op-space-3)", marginBottom: "var(--op-space-4)" }}>
        {(isLoading ? reportQueries : data).map((report) => (
          <div key={report.key} className="op-section-card" style={{ padding: "var(--op-space-4)", borderRadius: 8 }}>
            <div style={{ fontSize: "var(--op-text-xs)", color: "var(--op-muted)", fontWeight: 700, textTransform: "uppercase" }}>{report.label}</div>
            <div style={{ marginTop: 4, fontSize: "var(--op-text-2xl)", fontWeight: 800, color: "var(--op-accent)" }}>
              {"data" in report ? String(report.read(report.data as Record<string, unknown>)) : "…"}
            </div>
          </div>
        ))}
      </div>
      <div className="op-section-card" style={{ padding: "var(--op-space-4)", borderRadius: 8 }}>
        <div style={{ fontWeight: 700, marginBottom: "var(--op-space-2)" }}>CRM performance reports</div>
        <div style={{ color: "var(--op-muted)", fontSize: "var(--op-text-sm)" }}>
          Metrics are loaded from CRM analytics endpoints and reflect the current tenant and branch context.
        </div>
      </div>
    </ListPageLayout>
  );
}
