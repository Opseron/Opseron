import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useComputeLeadScore } from "@workspace/api-client-react";
import { ListPageLayout } from "@shared/components/ListPageLayout";
import { DataTable } from "@shared/components/data/DataTable";
import type { Column } from "@shared/components/data/DataTable";
import { Check, X, TrendingUp } from "lucide-react";

interface BreakdownRow {
  id: string; // ruleId used as id for DataTable key
  ruleId: string;
  ruleName: string;
  signalType?: string;
  matched: boolean;
  points: number;
}

interface LeadScoreRow {
  id: string; // leadId used as id for DataTable key
  leadId: string;
  score: number;
  qualificationThreshold: number;
  isQualified: boolean;
  computedAt: string;
  breakdown: BreakdownRow[];
}

export default function LeadScoresList() {
  const { t: _t } = useTranslation();
  const computeScore = useComputeLeadScore();
  const [leadId, setLeadId] = useState("");
  const [scores, setScores] = useState<LeadScoreRow[]>([]);
  const [selectedLeadId, setSelectedLeadId] = useState<string | null>(null);

  const scoreColumns: Column<LeadScoreRow>[] = [
    {
      key: "leadId",
      header: "Lead ID",
      render: (v) => (
        <button
          className="op-btn op-btn--ghost op-btn--sm"
          style={{ fontFamily: "monospace", fontSize: "0.75rem" }}
          onClick={() => setSelectedLeadId(v as string)}
        >
          {(v as string).slice(0, 8)}…
        </button>
      ),
    },
    {
      key: "score",
      header: "Score",
      width: "90px",
      render: (v) => <strong>{v as number}</strong>,
    },
    {
      key: "qualificationThreshold",
      header: "Threshold",
      width: "100px",
    },
    {
      key: "isQualified",
      header: "Qualified",
      width: "100px",
      render: (v) => (
        <span className={`op-badge ${v ? "op-badge--success" : "op-badge--neutral"}`}>
          {v ? "Yes" : "No"}
        </span>
      ),
    },
    {
      key: "computedAt",
      header: "Computed At",
      width: "160px",
      render: (v) => new Date(v as string).toLocaleString(),
    },
  ];

  const breakdownColumns: Column<BreakdownRow>[] = [
    { key: "ruleName", header: "Rule" },
    {
      key: "signalType",
      header: "Signal",
      width: "120px",
      render: (v) => v ? <span className="op-badge op-badge--neutral">{String(v).replace("_", " ")}</span> : null,
    },
    {
      key: "matched",
      header: "Matched",
      width: "90px",
      render: (v) => (
        <span className={`op-badge ${v ? "op-badge--success" : "op-badge--neutral"}`}>
          {v ? <Check size={14} /> : <X size={14} />}
        </span>
      ),
    },
    {
      key: "points",
      header: "Points",
      width: "80px",
      render: (v, row) => (
        <strong style={{ color: (row as BreakdownRow).matched ? "var(--op-success)" : "inherit" }}>
          {(row as BreakdownRow).matched ? `+${v as number}` : "0"}
        </strong>
      ),
    },
  ];

  function handleCompute(e: React.FormEvent) {
    e.preventDefault();
    if (!leadId.trim()) return;
    computeScore.mutate(
      { data: { leadId: leadId.trim() } },
      {
        onSuccess: (result) => {
          const row = result as unknown as LeadScoreRow;
          const breakdown: BreakdownRow[] = (row.breakdown ?? []).map((b) => ({
            ...b,
            id: b.ruleId,
          }));
          setScores(prev => [
            {
              id: row.leadId,
              leadId: row.leadId,
              score: row.score,
              qualificationThreshold: row.qualificationThreshold ?? 100,
              isQualified: row.isQualified,
              computedAt: row.computedAt ?? new Date().toISOString(),
              breakdown,
            },
            ...prev.filter(s => s.leadId !== row.leadId),
          ]);
          setSelectedLeadId(row.leadId);
          setLeadId("");
        },
      },
    );
  }

  const selectedScore = scores.find(s => s.leadId === selectedLeadId);

  return (
    <ListPageLayout
      title="Lead Scores"
      subtitle="Compute and track lead qualification scores based on scoring rules"
      icon={TrendingUp}
      isLoading={false}
      showEmptyState={false}
    >
      {/* Compute Form */}
      <div style={{ padding: "1rem", borderBottom: "1px solid var(--op-border)" }}>
        <h2 style={{ fontSize: "0.875rem", fontWeight: 600, marginBottom: "0.75rem", color: "var(--op-text)" }}>
          Compute Lead Score
        </h2>
        <form onSubmit={handleCompute} style={{ display: "flex", gap: "0.75rem", alignItems: "flex-end" }}>
          <div style={{ flex: 1 }}>
            <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 600, marginBottom: "0.25rem", color: "var(--op-muted)" }}>
              Lead ID
            </label>
            <input
              className="op-input"
              value={leadId}
              onChange={e => setLeadId(e.target.value)}
              placeholder="Enter lead UUID"
              required
              style={{ width: "100%", height: "2rem", fontSize: "0.8125rem" }}
            />
          </div>
          <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={computeScore.isPending} style={{ height: "2rem" }}>
            {computeScore.isPending ? "Computing…" : "Compute"}
          </button>
        </form>
        {computeScore.isError && (
          <p style={{ marginTop: "0.5rem", fontSize: "0.75rem", color: "var(--op-danger)" }}>
            Failed to compute score. Check the lead ID and try again.
          </p>
        )}
      </div>

      {/* Recent Scores Table */}
      <div>
        <div style={{ padding: "0.75rem 1rem", background: "var(--op-bg)", borderBottom: "1px solid var(--op-border)" }}>
          <h2 style={{ fontSize: "0.75rem", fontWeight: 700, color: "var(--op-muted)", textTransform: "uppercase", letterSpacing: "0.05em" }}>
            Recent Scores
          </h2>
        </div>
        <DataTable<LeadScoreRow>
          columns={scoreColumns}
          data={scores}
          loading={false}
          emptyMessage="No scores computed yet. Enter a lead ID above to compute."
        />
      </div>

      {/* Score Breakdown */}
      {selectedScore && (
        <div style={{ marginTop: "1rem", border: "1px solid var(--op-border)", borderRadius: "4px", overflow: "hidden" }}>
          <div style={{ padding: "0.75rem 1rem", background: "var(--op-bg)", borderBottom: "1px solid var(--op-border)", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <h2 style={{ fontSize: "0.875rem", fontWeight: 600, color: "var(--op-text)" }}>
              Score Breakdown
              <span style={{ marginLeft: "0.5rem", fontFamily: "monospace", fontSize: "0.75rem", fontWeight: "normal", color: "var(--op-muted)" }}>
                {selectedScore.leadId}
              </span>
            </h2>
            <div style={{ display: "flex", gap: "0.75rem", alignItems: "center" }}>
              <span style={{ fontSize: "1rem", fontWeight: 700, color: "var(--op-text)" }}>
                Total: {selectedScore.score} / {selectedScore.qualificationThreshold}
              </span>
              <span className={`op-badge ${selectedScore.isQualified ? "op-badge--success" : "op-badge--neutral"}`}>
                {selectedScore.isQualified ? "Qualified" : "Not Qualified"}
              </span>
              <button
                className="op-btn op-btn--ghost op-btn--sm"
                onClick={() => setSelectedLeadId(null)}
                style={{ padding: "0.25rem" }}
              >
                <X size={14} />
              </button>
            </div>
          </div>

          <DataTable<BreakdownRow>
            columns={breakdownColumns}
            data={selectedScore.breakdown}
            loading={false}
            emptyMessage="No scoring rules configured."
          />
        </div>
      )}
    </ListPageLayout>
  );
}
