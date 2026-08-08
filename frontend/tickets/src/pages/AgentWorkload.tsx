import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useTicketAgentWorkload } from "@workspace/api-client-react";

interface AgentWorkloadEntry {
  agentId: string;
  agentName: string;
  email?: string;
  openCount: number;
  inProgressCount: number;
  pendingCount: number;
  resolvedTodayCount: number;
  avgResponseHours?: number;
}

function WorkloadBar({ value, max, color }: { value: number; max: number; color: string }) {
  const pct = max > 0 ? Math.min((value / max) * 100, 100) : 0;
  return (
    <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
      <div style={{ flex: 1, height: 8, background: "var(--op-bg)", borderRadius: 4, overflow: "hidden" }}>
        <div style={{ width: `${pct}%`, height: "100%", background: color, borderRadius: 4, transition: "width 0.3s" }} />
      </div>
      <span style={{ fontSize: "0.8rem", fontWeight: 600, minWidth: "1.5rem", textAlign: "right" }}>{value}</span>
    </div>
  );
}

type SortField = "name" | "open" | "inProgress" | "total";

function SortButton({ field, label, sortBy, setSortBy }: { field: SortField; label: string; sortBy: SortField; setSortBy: (f: SortField) => void }) {
  return (
    <button
      onClick={() => setSortBy(field)}
      style={{
        background: "none", border: "none", cursor: "pointer", fontWeight: sortBy === field ? 700 : 400,
        color: sortBy === field ? "var(--op-accent)" : "inherit",
        padding: "0.25rem 0.5rem", borderRadius: 4, fontSize: "0.875rem",
      }}
    >
      {label} {sortBy === field ? "↓" : ""}
    </button>
  );
}

export default function AgentWorkload() {
  const { t } = useTranslation();
  const [sortBy, setSortBy] = useState<SortField>("total");

  const { data: workload = [], isLoading } = useTicketAgentWorkload() as {
    data: AgentWorkloadEntry[];
    isLoading: boolean;
  };

  const sorted = [...workload].sort((a, b) => {
    if (sortBy === "name") return a.agentName.localeCompare(b.agentName);
    if (sortBy === "open") return b.openCount - a.openCount;
    if (sortBy === "inProgress") return b.inProgressCount - a.inProgressCount;
    return (b.openCount + b.inProgressCount) - (a.openCount + a.inProgressCount);
  });

  const maxTotal = Math.max(...workload.map(a => a.openCount + a.inProgressCount), 1);
  const totalOpen = workload.reduce((s, a) => s + a.openCount, 0);
  const totalInProgress = workload.reduce((s, a) => s + a.inProgressCount, 0);
  const avgLoad = workload.length > 0
    ? Math.round((totalOpen + totalInProgress) / workload.length)
    : 0;

  function getLoadColor(total: number): string {
    if (total >= maxTotal * 0.8) return "var(--op-danger)";
    if (total >= maxTotal * 0.5) return "var(--op-warning)";
    return "var(--op-success)";
  }

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">{t("tickets.agentWorkload.title", "Agent Workload")}</h1>
          <p className="op-page-subtitle">
            {t("tickets.agentWorkload.subtitle", "{{count}} agents · {{active}} active tickets", { count: workload.length, active: totalOpen + totalInProgress })}
          </p>
        </div>
      </div>

      {/* Summary stats */}
      <div className="op-stats-grid" style={{ marginBottom: "1.5rem" }}>
        <div className="op-stat-card">
          <div>
            <div className="op-stat-card__label">{t("tickets.agentWorkload.totalOpen", "Total Open")}</div>
            <div className="op-stat-card__value">{totalOpen}</div>
            <div className="stat-sublabel">{t("tickets.agentWorkload.acrossAllAgents", "Across all agents")}</div>
          </div>
        </div>
        <div className="op-stat-card">
          <div>
            <div className="op-stat-card__label">{t("tickets.agentWorkload.inProgress", "In Progress")}</div>
            <div className="op-stat-card__value" style={{ color: "var(--op-warning)" }}>{totalInProgress}</div>
            <div className="stat-sublabel">{t("tickets.agentWorkload.beingWorkedOn", "Being worked on")}</div>
          </div>
        </div>
        <div className="op-stat-card">
          <div>
            <div className="op-stat-card__label">{t("tickets.agentWorkload.avgLoadPerAgent", "Avg Load / Agent")}</div>
            <div className="op-stat-card__value">{avgLoad}</div>
            <div className="stat-sublabel">{t("tickets.agentWorkload.openAndInProgress", "Open + in-progress")}</div>
          </div>
        </div>
        <div className="op-stat-card">
          <div>
            <div className="op-stat-card__label">{t("tickets.agentWorkload.activeAgents", "Active Agents")}</div>
            <div className="op-stat-card__value">{workload.filter(a => a.openCount + a.inProgressCount > 0).length}</div>
            <div className="stat-sublabel">{t("tickets.agentWorkload.withAssignedTickets", "With assigned tickets")}</div>
          </div>
        </div>
      </div>

      {/* Sort controls */}
      <div style={{ display: "flex", alignItems: "center", gap: "0.25rem", marginBottom: "0.75rem", fontSize: "0.875rem", color: "var(--op-secondary)" }}>
        <span>{t("common.sortBy", "Sort by:")}</span>
        <SortButton field="total" label={t("tickets.agentWorkload.totalLoad", "Total Load")} sortBy={sortBy} setSortBy={setSortBy} />
        <SortButton field="open" label={t("common.open", "Open")} sortBy={sortBy} setSortBy={setSortBy} />
        <SortButton field="inProgress" label={t("tickets.agentWorkload.inProgress", "In Progress")} sortBy={sortBy} setSortBy={setSortBy} />
        <SortButton field="name" label={t("common.name", "Name")} sortBy={sortBy} setSortBy={setSortBy} />
      </div>

      {isLoading ? (
        <div className="op-spinner" style={{ margin: "4rem auto" }} />
      ) : sorted.length === 0 ? (
        <div className="op-section-card">
          <div className="card-body" style={{ textAlign: "center", padding: "3rem", color: "var(--op-muted)" }}>
            {t("tickets.agentWorkload.noData", "No agent workload data available.")}
          </div>
        </div>
      ) : (
        <div className="op-table-container">
          <table className="op-table">
            <thead>
              <tr>
                <th>{t("common.agent", "Agent")}</th>
                <th>{t("common.open", "Open")}</th>
                <th>{t("common.inProgress", "In Progress")}</th>
                <th>{t("common.pending", "Pending")}</th>
                <th>{t("tickets.agentWorkload.resolvedToday", "Resolved Today")}</th>
                <th>{t("tickets.agentWorkload.avgResponse", "Avg Response")}</th>
                <th style={{ minWidth: "12rem" }}>{t("common.workload", "Workload")}</th>
              </tr>
            </thead>
            <tbody>
              {sorted.map(agent => {
                const total = agent.openCount + agent.inProgressCount;
                const loadColor = getLoadColor(total);
                return (
                  <tr key={agent.agentId}>
                    <td>
                      <div style={{ fontWeight: 600 }}>{agent.agentName}</div>
                      {agent.email && (
                        <div style={{ fontSize: "0.75rem", color: "var(--op-muted)" }}>{agent.email}</div>
                      )}
                    </td>
                    <td>
                      <span style={{ fontWeight: 600, color: agent.openCount > 0 ? "var(--op-info)" : "inherit" }}>
                        {agent.openCount}
                      </span>
                    </td>
                    <td>
                      <span style={{ fontWeight: 600, color: agent.inProgressCount > 0 ? "var(--op-warning)" : "inherit" }}>
                        {agent.inProgressCount}
                      </span>
                    </td>
                    <td style={{ color: "var(--op-secondary)" }}>{agent.pendingCount}</td>
                    <td>
                      <span style={{ color: "var(--op-success)", fontWeight: agent.resolvedTodayCount > 0 ? 600 : 400 }}>
                        {agent.resolvedTodayCount}
                      </span>
                    </td>
                    <td style={{ color: "var(--op-secondary)", fontSize: "0.875rem" }}>
                      {agent.avgResponseHours != null ? `${agent.avgResponseHours.toFixed(1)}h` : "—"}
                    </td>
                    <td style={{ minWidth: "12rem" }}>
                      <WorkloadBar value={total} max={maxTotal} color={loadColor} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
