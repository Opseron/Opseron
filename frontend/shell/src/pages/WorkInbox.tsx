import React from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import api from "@shared/lib/apiClient";

type WorkItemStatus = "open" | "in_progress" | "done";

interface WorkItem {
  id: string;
  type: "execution_failure" | "execution_running" | "run_failure";
  title: string;
  description: string;
  status: WorkItemStatus;
  priority: "low" | "medium" | "high" | "critical";
  workflowId: string;
  workflowName: string;
  executionId?: string;
  dueAt: string | null;
  createdAt: string;
}

interface TimelineItem {
  id: string;
  kind: "execution" | "step";
  workflowId: string;
  workflowName: string;
  executionId: string;
  action: string;
  status: string;
  message: string;
  timestamp: string;
}

const priorityColor: Record<WorkItem["priority"], string> = {
  critical: "var(--op-danger)",
  high: "var(--op-chart-2)",
  medium: "var(--op-info)",
  low: "var(--op-muted)" };

export default function WorkInbox() {
  const navigate = useNavigate();
  const [status, setStatus] = React.useState<"open" | "in_progress" | "all">("open");

  const { data: workData, isLoading: workLoading } = useQuery({
    queryKey: ["flow-work-items", status],
    queryFn: () =>
      api.get("/api/workflows/work-items", { params: { status, limit: 100 } }).then((r) => r.data as { items: WorkItem[] }) });

  const { data: timelineData, isLoading: timelineLoading } = useQuery({
    queryKey: ["flow-work-timeline"],
    queryFn: () => api.get("/api/workflows/timeline", { params: { limit: 60 } }).then((r) => r.data as { items: TimelineItem[] }) });

  const workItems = workData?.items ?? [];
  const timeline = timelineData?.items ?? [];

  return (
    <div className="op-page" style={{ display: "grid", gap: "1rem" }}>
      <div style={{ background: "#fff", border: "1px solid var(--op-border)", borderRadius: 4, padding: "1rem 1.25rem" }}>
        <h1 style={{ margin: 0, fontSize: "1.125rem", color: "var(--op-text)" }}>Work Inbox</h1>
        <p style={{ margin: "0.375rem 0 0", color: "var(--op-muted)", fontSize: "0.8125rem" }}>
          Unified operational queue across workflow failures, in-progress executions, and urgent follow-ups.
        </p>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1.2fr) minmax(0, 1fr)", gap: "1rem" }}>
        <section style={{ background: "#fff", border: "1px solid var(--op-border)", borderRadius: 4 }}>
          <div style={{ padding: "0.75rem 1rem", borderBottom: "1px solid var(--op-border)", display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <strong style={{ fontSize: "0.875rem", color: "var(--op-text)" }}>Action Queue</strong>
            <div style={{ marginLeft: "auto", display: "flex", gap: "0.375rem" }}>
              {(["open", "in_progress", "all"] as const).map((s) => (
                <button
                  key={s}
                  onClick={() => setStatus(s)}
                  style={{
                    height: "1.75rem",
                    padding: "0 0.625rem",
                    border: "1px solid var(--op-border)",
                    borderRadius: 4,
                    background: status === s ? "var(--op-accent-lt)" : "#fff",
                    color: status === s ? "var(--op-accent)" : "var(--op-gray-700)",
                    cursor: "pointer",
                    fontSize: "0.75rem",
                    fontWeight: 600 }}
                >
                  {s === "in_progress" ? "In Progress" : s === "all" ? "All" : "Open"}
                </button>
              ))}
            </div>
          </div>

          <div style={{ maxHeight: 560, overflow: "auto" }}>
            {workLoading ? (
              <div style={{ padding: "1rem", color: "var(--op-muted)", fontSize: "0.8125rem" }}>Loading work queue...</div>
            ) : workItems.length === 0 ? (
              <div style={{ padding: "1rem", color: "var(--op-muted)", fontSize: "0.8125rem" }}>No work items in this filter.</div>
            ) : (
              workItems.map((item) => (
                <button
                  key={item.id}
                  onClick={() =>
                    navigate(
                      item.executionId
                        ? `/workflows/${item.workflowId}/runs?execution=${encodeURIComponent(item.executionId)}`
                        : `/workflows/${item.workflowId}`,
                    )
                  }
                  style={{
                    width: "100%",
                    textAlign: "left",
                    background: "#fff",
                    border: "none",
                    borderBottom: "1px solid var(--op-bg)",
                    padding: "0.75rem 1rem",
                    cursor: "pointer" }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                    <span
                      style={{
                        display: "inline-block",
                        padding: "2px 8px",
                        borderRadius: 10,
                        fontSize: "0.625rem",
                        fontWeight: 700,
                        color: "#fff",
                        background: priorityColor[item.priority],
                        textTransform: "uppercase" }}
                    >
                      {item.priority}
                    </span>
                    <span style={{ fontSize: "0.6875rem", color: "var(--op-muted)", textTransform: "capitalize" }}>{item.status.replace("_", " ")}</span>
                  </div>
                  <div style={{ marginTop: 6, fontWeight: 600, color: "var(--op-brand)", fontSize: "0.875rem" }}>{item.title}</div>
                  <div style={{ marginTop: 4, color: "var(--op-muted)", fontSize: "0.75rem" }}>{item.description}</div>
                </button>
              ))
            )}
          </div>
        </section>

        <section style={{ background: "#fff", border: "1px solid var(--op-border)", borderRadius: 4 }}>
          <div style={{ padding: "0.75rem 1rem", borderBottom: "1px solid var(--op-border)" }}>
            <strong style={{ fontSize: "0.875rem", color: "var(--op-text)" }}>Operational Timeline</strong>
          </div>
          <div style={{ maxHeight: 560, overflow: "auto" }}>
            {timelineLoading ? (
              <div style={{ padding: "1rem", color: "var(--op-muted)", fontSize: "0.8125rem" }}>Loading timeline...</div>
            ) : timeline.length === 0 ? (
              <div style={{ padding: "1rem", color: "var(--op-muted)", fontSize: "0.8125rem" }}>No timeline activity yet.</div>
            ) : (
              timeline.map((row) => (
                <button
                  key={row.id}
                  onClick={() =>
                    navigate(
                      `/workflows/${row.workflowId}/runs?execution=${encodeURIComponent(row.executionId)}`,
                    )
                  }
                  style={{
                    width: "100%",
                    textAlign: "left",
                    background: "#fff",
                    border: "none",
                    borderBottom: "1px solid var(--op-bg)",
                    padding: "0.75rem 1rem",
                    cursor: "pointer" }}
                >
                  <div style={{ fontSize: "0.6875rem", color: "var(--op-muted)" }}>{new Date(row.timestamp).toLocaleString()}</div>
                  <div style={{ marginTop: 4, fontSize: "0.8125rem", color: "var(--op-brand)", fontWeight: 600 }}>{row.workflowName}</div>
                  <div style={{ marginTop: 2, fontSize: "0.75rem", color: "var(--op-gray-700)" }}>{row.message}</div>
                </button>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

