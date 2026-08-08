import React, { useState, useMemo } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft, ChevronDown, ChevronRight, RefreshCw, AlertCircle } from "lucide-react";
import api from "@shared/lib/apiClient";
import { toast } from "sonner";
import { useTranslation } from "react-i18next";

/* ─── Data shapes ─── */
interface ExecutionRow {
  id: string;
  status: "running" | "success" | "failed" | "conditions_not_met";
  triggeredAt: string;
  completedAt?: string;
  durationMs?: number;
  versionNumber: number;
}

interface ExecutionStep {
  id: string;
  actionType: string;
  actionName: string;
  status: "success" | "failed" | "skipped";
  inputPayload?: Record<string, unknown>;
  outputPayload?: Record<string, unknown>;
  errorMessage?: string;
  attemptCount: number;
  executedAt: string;
}

interface ExecutionDetail extends ExecutionRow {
  steps: ExecutionStep[];
  triggerPayload?: Record<string, unknown>;
}

/* ─── Status badge colors ─── */
const STATUS_COLORS: Record<string, { bg: string; fg: string }> = {
  success:            { bg: "var(--op-success-bg)", fg: "var(--op-badge-green)" },
  failed:             { bg: "var(--op-danger-bg)", fg: "var(--op-badge-red)" },
  running:            { bg: "var(--op-info-bg)", fg: "var(--op-badge-blue)" },
  conditions_not_met: { bg: "var(--op-warning-bg)", fg: "var(--op-warning)" },
  skipped:            { bg: "var(--op-gray-100)", fg: "var(--op-gray-500)" } };

const STEP_STATUS_COLORS: Record<string, { bg: string; fg: string }> = {
  success: { bg: "var(--op-success-bg)", fg: "var(--op-badge-green)" },
  failed:  { bg: "var(--op-danger-bg)", fg: "var(--op-badge-red)" },
  skipped: { bg: "var(--op-gray-100)", fg: "var(--op-gray-500)" } };

/* ─── Shared styles ─── */
const fieldStyle: React.CSSProperties = {
  height: 32, border: "1px solid var(--op-gray-200)", borderRadius: 6,
  padding: "0 10px", fontSize: 12, fontFamily: "inherit",
  color: "var(--op-gray-900)", background: "#fff", outline: "none", cursor: "pointer" };

/* ─── Helpers ─── */
function StatusBadge({ status, colors }: { status: string; colors: Record<string, { bg: string; fg: string }> }) {
  const c = colors[status] ?? { bg: "var(--op-gray-100)", fg: "var(--op-gray-500)" };
  return (
    <span style={{
      display: "inline-block", padding: "2px 8px", borderRadius: 12,
      fontSize: 11, fontWeight: 600, background: c.bg, color: c.fg,
      whiteSpace: "nowrap" }}>
      {status.replace(/_/g, " ")}
    </span>
  );
}

function formatDuration(ms?: number): string {
  if (ms == null) return "—";
  if (ms < 1000) return `${ms}ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)}s`;
  return `${Math.floor(ms / 60_000)}m ${Math.floor((ms % 60_000) / 1000)}s`;
}

function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleString(undefined, {
      year: "numeric", month: "short", day: "numeric",
      hour: "2-digit", minute: "2-digit", second: "2-digit" });
  } catch {
    return iso;
  }
}

function JsonBlock({ data }: { data?: Record<string, unknown> }) {
  if (!data || Object.keys(data).length === 0) {
    return <span style={{ fontSize: 11, color: "var(--op-gray-400)", fontStyle: "italic" }}>empty</span>;
  }
  return (
    <pre style={{
      margin: 0, fontSize: 11, background: "var(--op-gray-50)", border: "1px solid var(--op-gray-200)",
      borderRadius: 6, padding: "8px 10px", overflowX: "auto", color: "var(--op-gray-700)",
      lineHeight: 1.5, maxHeight: 160, overflowY: "auto" }}>
      {JSON.stringify(data, null, 2)}
    </pre>
  );
}

/* ─── Step row (expandable) ─── */
function StepRow({ step }: { step: ExecutionStep }) {
  const [open, setOpen] = useState(false);
  return (
    <div style={{ border: "1px solid var(--op-gray-200)", borderRadius: 8, overflow: "hidden", marginBottom: 6 }}>
      <button
        onClick={() => setOpen(o => !o)}
        style={{
          width: "100%", display: "flex", alignItems: "center", gap: 10,
          padding: "10px 14px", background: open ? "var(--op-gray-50)" : "#fff",
          border: "none", cursor: "pointer", fontFamily: "inherit", textAlign: "left" }}
      >
        {open
          ? <ChevronDown size={14} strokeWidth={2} color="var(--op-gray-500)" />
          : <ChevronRight size={14} strokeWidth={2} color="var(--op-gray-500)" />}
        <span style={{ flex: 1, fontSize: 13, fontWeight: 500, color: "var(--op-gray-900)" }}>
          {step.actionName}
        </span>
        <span style={{ fontSize: 11, color: "var(--op-gray-400)", marginRight: 8 }}>
          {step.actionType}
        </span>
        <StatusBadge status={step.status} colors={STEP_STATUS_COLORS} />
      </button>

      {open && (
        <div style={{ padding: "12px 14px", borderTop: "1px solid var(--op-gray-100)", display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ display: "flex", gap: 16, flexWrap: "wrap" }}>
            <div>
              <span style={{ fontSize: 11, fontWeight: 600, color: "var(--op-gray-500)", textTransform: "uppercase", letterSpacing: "0.05em" }}>Executed at</span>
              <p style={{ margin: "2px 0 0", fontSize: 12, color: "var(--op-gray-700)" }}>{formatDate(step.executedAt)}</p>
            </div>
            <div>
              <span style={{ fontSize: 11, fontWeight: 600, color: "var(--op-gray-500)", textTransform: "uppercase", letterSpacing: "0.05em" }}>Attempts</span>
              <p style={{ margin: "2px 0 0", fontSize: 12, color: "var(--op-gray-700)" }}>{step.attemptCount}</p>
            </div>
          </div>

          <div>
            <p style={{ margin: "0 0 4px", fontSize: 11, fontWeight: 600, color: "var(--op-gray-500)", textTransform: "uppercase", letterSpacing: "0.05em" }}>Input</p>
            <JsonBlock data={step.inputPayload} />
          </div>

          <div>
            <p style={{ margin: "0 0 4px", fontSize: 11, fontWeight: 600, color: "var(--op-gray-500)", textTransform: "uppercase", letterSpacing: "0.05em" }}>Output</p>
            <JsonBlock data={step.outputPayload} />
          </div>

          {step.errorMessage && (
            <div style={{ background: "var(--op-danger-bg)", border: "1px solid var(--op-danger-bg)", borderRadius: 6, padding: "8px 10px", display: "flex", gap: 8, alignItems: "flex-start" }}>
              <AlertCircle size={14} strokeWidth={2} color="var(--op-danger)" style={{ flexShrink: 0, marginTop: 1 }} />
              <p style={{ margin: 0, fontSize: 12, color: "var(--op-badge-red)", lineHeight: 1.5 }}>{step.errorMessage}</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/* ─── Run detail panel ─── */
function RunDetail({ workflowId, execId, status }: { workflowId: string; execId: string; status: string }) {
  const queryClient = useQueryClient();

  const { data, isLoading, isError } = useQuery<ExecutionDetail>({
    queryKey: ["workflow-execution-detail", workflowId, execId],
    queryFn: () =>
      api.get(`/api/workflows/${workflowId}/executions/${execId}`).then(r => r.data) });

  const retryMutation = useMutation({
    mutationFn: () =>
      api.post(`/api/workflows/${workflowId}/executions/${execId}/retry`),
    onSuccess: () => {
      toast.success("Execution retry started");
      queryClient.invalidateQueries({ queryKey: ["workflow-executions", workflowId] });
      queryClient.invalidateQueries({ queryKey: ["workflow-execution-detail", workflowId, execId] });
    },
    onError: (err: unknown) => {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        "Failed to retry execution";
      toast.error(msg);
    } });

  const handleRetry = () => {
    if (status !== "failed") {
      toast.error("Only failed executions can be retried");
      return;
    }
    retryMutation.mutate();
  };

  if (isLoading) {
    return (
      <div style={{ padding: "24px 0", textAlign: "center", color: "var(--op-gray-400)", fontSize: 13 }}>
        Loading run details…
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div style={{ padding: "16px", background: "var(--op-danger-bg)", borderRadius: 8, color: "var(--op-badge-red)", fontSize: 13 }}>
        Failed to load run details.
      </div>
    );
  }

  return (
    <div style={{ padding: "16px 20px 20px", background: "var(--op-gray-50)", borderTop: "1px solid var(--op-gray-200)" }}>
      {/* Meta row */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16, flexWrap: "wrap", gap: 8 }}>
        <div style={{ display: "flex", gap: 20, flexWrap: "wrap" }}>
          <div>
            <span style={{ fontSize: 11, fontWeight: 600, color: "var(--op-gray-500)", textTransform: "uppercase", letterSpacing: "0.05em" }}>Duration</span>
            <p style={{ margin: "2px 0 0", fontSize: 12, color: "var(--op-gray-700)" }}>{formatDuration(data.durationMs)}</p>
          </div>
          <div>
            <span style={{ fontSize: 11, fontWeight: 600, color: "var(--op-gray-500)", textTransform: "uppercase", letterSpacing: "0.05em" }}>Version</span>
            <p style={{ margin: "2px 0 0", fontSize: 12, color: "var(--op-gray-700)" }}>v{data.versionNumber}</p>
          </div>
          {data.completedAt && (
            <div>
              <span style={{ fontSize: 11, fontWeight: 600, color: "var(--op-gray-500)", textTransform: "uppercase", letterSpacing: "0.05em" }}>Completed at</span>
              <p style={{ margin: "2px 0 0", fontSize: 12, color: "var(--op-gray-700)" }}>{formatDate(data.completedAt)}</p>
            </div>
          )}
        </div>

        {status === "failed" && (
          <button
            onClick={handleRetry}
            disabled={retryMutation.isPending}
            style={{
              display: "flex", alignItems: "center", gap: 6,
              height: 32, padding: "0 14px", borderRadius: 6,
              background: "var(--op-gray-900)", color: "#fff", border: "none",
              fontSize: 12, fontWeight: 500, cursor: retryMutation.isPending ? "not-allowed" : "pointer",
              fontFamily: "inherit", opacity: retryMutation.isPending ? 0.7 : 1 }}
          >
            <RefreshCw size={13} strokeWidth={2} />
            {retryMutation.isPending ? "Retrying…" : "Retry"}
          </button>
        )}
      </div>

      {/* Trigger payload */}
      {data.triggerPayload && Object.keys(data.triggerPayload).length > 0 && (
        <div style={{ marginBottom: 16 }}>
          <p style={{ margin: "0 0 6px", fontSize: 11, fontWeight: 700, color: "var(--op-gray-500)", textTransform: "uppercase", letterSpacing: "0.06em" }}>
            Trigger Payload
          </p>
          <JsonBlock data={data.triggerPayload} />
        </div>
      )}

      {/* Steps */}
      <p style={{ margin: "0 0 8px", fontSize: 11, fontWeight: 700, color: "var(--op-gray-500)", textTransform: "uppercase", letterSpacing: "0.06em" }}>
        Steps ({data.steps.length})
      </p>
      {data.steps.length === 0 ? (
        <p style={{ fontSize: 12, color: "var(--op-gray-400)", margin: 0 }}>No steps recorded for this run.</p>
      ) : (
        data.steps.map(step => <StepRow key={step.id} step={step} />)
      )}
    </div>
  );
}

/* ─── Run row ─── */
function RunRow({
  run,
  workflowId,
  expanded,
  onToggle }: {
  run: ExecutionRow;
  workflowId: string;
  expanded: boolean;
  onToggle: () => void;
}) {
  const shortId = `Run #${run.versionNumber}`;

  return (
    <div style={{ border: "1px solid var(--op-gray-200)", borderRadius: 8, overflow: "hidden", marginBottom: 8 }}>
      <button
        onClick={onToggle}
        style={{
          width: "100%", display: "grid",
          gridTemplateColumns: "1fr 140px 200px 100px 32px",
          alignItems: "center", gap: 12,
          padding: "12px 16px", background: expanded ? "var(--op-gray-50)" : "#fff",
          border: "none", cursor: "pointer", fontFamily: "inherit", textAlign: "left" }}
      >
        <span style={{ fontSize: 12, fontFamily: "monospace", color: "var(--op-gray-700)" }} title={run.id}>
          {shortId}
        </span>
        <StatusBadge status={run.status} colors={STATUS_COLORS} />
        <span style={{ fontSize: 12, color: "var(--op-gray-500)" }}>{formatDate(run.triggeredAt)}</span>
        <span style={{ fontSize: 12, color: "var(--op-gray-500)" }}>{formatDuration(run.durationMs)}</span>
        {expanded
          ? <ChevronDown size={14} strokeWidth={2} color="var(--op-gray-400)" />
          : <ChevronRight size={14} strokeWidth={2} color="var(--op-gray-400)" />}
      </button>

      {expanded && (
        <RunDetail workflowId={workflowId} execId={run.id} status={run.status} />
      )}
    </div>
  );
}

/* ─── Main page ─── */
const _ALL_STATUSES = ["", "running", "success", "failed", "conditions_not_met"] as const;
type StatusFilter = typeof _ALL_STATUSES[number];

export default function WorkflowRunHistory() {
  const { t } = useTranslation();
  const { id: workflowId } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const focusExecId = searchParams.get("execution") ?? "";
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("");
  const [userExpandedRunId, setUserExpandedRunId] = useState<string | null>(null);

  const { data: runs = [], isLoading, isError } = useQuery<ExecutionRow[]>({
    queryKey: ["workflow-executions", workflowId],
    queryFn: () =>
      api.get(`/api/workflows/${workflowId}/executions`).then(r => {
        const payload = r.data;
        // Handle both paginated { data: [...] } and plain array responses
        return Array.isArray(payload) ? payload : (payload.data ?? []);
      }),
    enabled: !!workflowId });

  // Client-side filter + descending chronological sort
  const filtered = useMemo(
    () =>
      runs
        .filter((r) => !statusFilter || r.status === statusFilter)
        .sort((a, b) => new Date(b.triggeredAt).getTime() - new Date(a.triggeredAt).getTime()),
    [runs, statusFilter],
  );

  // Derive expandedRunId: auto-expand from URL focusExecId, or respect user toggle
  const expandedRunId = useMemo(() => {
    if (focusExecId && filtered.some(r => r.id === focusExecId)) return focusExecId;
    if (userExpandedRunId && filtered.some(r => r.id === userExpandedRunId)) return userExpandedRunId;
    return null;
  }, [focusExecId, filtered, userExpandedRunId]);

  return (
    <div style={{ maxWidth: 960, margin: "0 auto", padding: "24px 24px 48px", fontFamily: "inherit" }}>
      {/* Header */}
      <div style={{ marginBottom: 24 }}>
        <Link
          to={`/workflows/${workflowId}`}
          style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13, color: "var(--op-gray-500)", textDecoration: "none", marginBottom: 12 }}
        >
          <ArrowLeft size={14} strokeWidth={2} />
          Back to workflow
        </Link>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
          <h1 style={{ margin: 0, fontSize: 20, fontWeight: 700, color: "var(--op-gray-900)" }}>{t("workflows.runHistory", "Run History")}</h1>

          {/* Status filter */}
          <select
            value={statusFilter}
            onChange={e => setStatusFilter(e.target.value as StatusFilter)}
            style={{ ...fieldStyle, width: 180 }}
          >
            <option value="">{t("status.all", "All statuses")}</option>
            <option value="running">{t("status.running", "Running")}</option>
            <option value="success">{t("status.success", "Success")}</option>
            <option value="failed">{t("status.failed", "Failed")}</option>
            <option value="conditions_not_met">{t("workflows.conditionsNotMet", "Conditions not met")}</option>
          </select>
        </div>
      </div>

      {/* Table header */}
      <div style={{
        display: "grid", gridTemplateColumns: "1fr 140px 200px 100px 32px",
        gap: 12, padding: "6px 16px", marginBottom: 4 }}>
        {["Run ID", "Status", "Triggered at", "Duration", ""].map((h, i) => (
          <span key={i} style={{ fontSize: 11, fontWeight: 700, color: "var(--op-gray-400)", textTransform: "uppercase", letterSpacing: "0.05em" }}>
            {h}
          </span>
        ))}
      </div>

      {/* Content */}
      {isLoading && (
        <div style={{ padding: "40px 0", textAlign: "center", color: "var(--op-gray-400)", fontSize: 13 }}>
          Loading runs…
        </div>
      )}

      {isError && (
        <div style={{ padding: "16px", background: "var(--op-danger-bg)", border: "1px solid var(--op-danger-bg)", borderRadius: 8, color: "var(--op-badge-red)", fontSize: 13 }}>
          Failed to load run history.
        </div>
      )}

      {!isLoading && !isError && filtered.length === 0 && (
        <div style={{ padding: "40px 0", textAlign: "center", color: "var(--op-gray-400)", fontSize: 13 }}>
          {statusFilter ? "No runs match the selected filter." : "No runs yet for this workflow."}
        </div>
      )}

      {!isLoading && !isError && filtered.map(run => (
        <RunRow
          key={run.id}
          run={run}
          workflowId={workflowId!}
          expanded={expandedRunId === run.id}
          onToggle={() => setUserExpandedRunId(prev => (prev === run.id ? null : run.id))}
        />
      ))}
    </div>
  );
}
