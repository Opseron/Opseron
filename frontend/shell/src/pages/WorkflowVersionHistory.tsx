import React, { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, RotateCcw, GitCompare } from "lucide-react";
import api from "@shared/lib/apiClient";
import { toast } from "sonner";

/* ─── Data shapes ─── */
interface VersionRow {
  id: string;
  versionNumber: number;
  savedAt: string;
  savedById: string;
  isActive: boolean;
}

interface VersionDetail extends VersionRow {
  definitionSnapshot: Record<string, unknown>;
}

/* ─── Helpers ─── */
function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleString(undefined, {
      year: "numeric", month: "short", day: "numeric",
      hour: "2-digit", minute: "2-digit", second: "2-digit" });
  } catch {
    return iso;
  }
}

/* ─── Shared styles ─── */
const fieldStyle: React.CSSProperties = {
  height: 32, border: "1px solid var(--op-gray-200)", borderRadius: 6,
  padding: "0 10px", fontSize: 12, fontFamily: "inherit",
  color: "var(--op-gray-900)", background: "#fff", outline: "none" };

/* ─── Active badge ─── */
function ActiveBadge() {
  return (
    <span style={{
      display: "inline-block", padding: "2px 8px", borderRadius: 12,
      fontSize: 11, fontWeight: 600,
      background: "var(--op-success-bg)", color: "var(--op-badge-green)",
      whiteSpace: "nowrap" }}>
      Active
    </span>
  );
}

/* ─── Simple line-by-line JSON diff ─── */
interface DiffLine {
  type: "same" | "added" | "removed" | "changed-a" | "changed-b";
  text: string;
}

function computeDiff(
  snapshotA: Record<string, unknown>,
  snapshotB: Record<string, unknown>,
): DiffLine[] {
  const linesA = JSON.stringify(snapshotA, null, 2).split("\n");
  const linesB = JSON.stringify(snapshotB, null, 2).split("\n");
  const result: DiffLine[] = [];
  const maxLen = Math.max(linesA.length, linesB.length);

  for (let i = 0; i < maxLen; i++) {
    const a = linesA[i];
    const b = linesB[i];
    if (a === undefined) {
      result.push({ type: "added", text: b });
    } else if (b === undefined) {
      result.push({ type: "removed", text: a });
    } else if (a === b) {
      result.push({ type: "same", text: a });
    } else {
      result.push({ type: "changed-a", text: a });
      result.push({ type: "changed-b", text: b });
    }
  }
  return result;
}

const DIFF_COLORS: Record<DiffLine["type"], { bg: string; color: string; prefix: string }> = {
  same:      { bg: "transparent", color: "var(--op-gray-700)", prefix: "  " },
  added:     { bg: "var(--op-success-bg)",     color: "var(--op-badge-green)", prefix: "+ " },
  removed:   { bg: "var(--op-danger-bg)",     color: "var(--op-badge-red)", prefix: "- " },
  "changed-a": { bg: "var(--op-warning-bg)",   color: "var(--op-warning)", prefix: "~ " },
  "changed-b": { bg: "var(--op-warning-bg)",   color: "var(--op-badge-amber)", prefix: "~ " } };

function DiffView({
  versionA,
  versionB,
  snapshotA,
  snapshotB }: {
  versionA: number;
  versionB: number;
  snapshotA: Record<string, unknown>;
  snapshotB: Record<string, unknown>;
}) {
  const lines = computeDiff(snapshotA, snapshotB);

  return (
    <div style={{ border: "1px solid var(--op-gray-200)", borderRadius: 8, overflow: "hidden", marginTop: 16 }}>
      {/* Header */}
      <div className="grid-2" style={{
        display: "grid", gridTemplateColumns: "1fr 1fr",
        background: "var(--op-gray-50)", borderBottom: "1px solid var(--op-gray-200)" }}>
        <div style={{ padding: "8px 14px", fontSize: 12, fontWeight: 600, color: "var(--op-gray-700)", borderRight: "1px solid var(--op-gray-200)" }}>
          v{versionA} (A)
        </div>
        <div style={{ padding: "8px 14px", fontSize: 12, fontWeight: 600, color: "var(--op-gray-700)" }}>
          v{versionB} (B)
        </div>
      </div>

      {/* Legend */}
      <div style={{ display: "flex", gap: 16, padding: "6px 14px", background: "var(--op-bg)", borderBottom: "1px solid var(--op-gray-100)", flexWrap: "wrap" }}>
        {[
          { label: "Only in A", bg: "var(--op-danger-bg)", color: "var(--op-badge-red)" },
          { label: "Only in B", bg: "var(--op-success-bg)", color: "var(--op-badge-green)" },
          { label: "Changed",   bg: "var(--op-warning-bg)", color: "var(--op-warning)" },
        ].map(({ label, bg, color: _color }) => (
          <span key={label} style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 11, color: "var(--op-gray-500)" }}>
            <span style={{ display: "inline-block", width: 12, height: 12, borderRadius: 2, background: bg, border: "1px solid var(--op-gray-200)" }} />
            {label}
          </span>
        ))}
      </div>

      {/* Diff lines */}
      <pre style={{
        margin: 0, fontSize: 11, lineHeight: 1.6,
        overflowX: "auto", maxHeight: 480, overflowY: "auto",
        fontFamily: "monospace" }}>
        {lines.map((line, i) => {
          const c = DIFF_COLORS[line.type];
          return (
            <div
              key={i}
              style={{
                background: c.bg,
                color: c.color,
                padding: "0 14px",
                whiteSpace: "pre" }}
            >
              {c.prefix}{line.text}
            </div>
          );
        })}
      </pre>
    </div>
  );
}

/* ─── Rollback confirmation dialog ─── */
function RollbackDialog({
  targetVersion,
  onConfirm,
  onCancel,
  isPending }: {
  targetVersion: number;
  onConfirm: () => void;
  onCancel: () => void;
  isPending: boolean;
}) {
  return (
    <div style={{
      position: "fixed", inset: 0, background: "rgba(0,0,0,0.4)",
      display: "flex", alignItems: "center", justifyContent: "center",
      zIndex: 1000 }}>
      <div style={{
        background: "#fff", borderRadius: 12, padding: "24px 28px",
        maxWidth: 400, width: "90%", boxShadow: "0 20px 60px rgba(0,0,0,0.15)",
        fontFamily: "inherit" }}>
        <h2 style={{ margin: "0 0 8px", fontSize: 16, fontWeight: 700, color: "var(--op-gray-900)" }}>
          Rollback to v{targetVersion}?
        </h2>
        <p style={{ margin: "0 0 20px", fontSize: 13, color: "var(--op-gray-500)", lineHeight: 1.6 }}>
          This will restore version <strong>v{targetVersion}</strong> as the active version.
          The current active version will be preserved in history.
        </p>
        <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
          <button
            onClick={onCancel}
            disabled={isPending}
            style={{
              height: 34, padding: "0 16px", borderRadius: 6,
              border: "1px solid var(--op-gray-200)", background: "#fff",
              fontSize: 13, fontWeight: 500, cursor: "pointer",
              fontFamily: "inherit", color: "var(--op-gray-700)" }}
          >
            Cancel
          </button>
          <button
            onClick={onConfirm}
            disabled={isPending}
            style={{
              height: 34, padding: "0 16px", borderRadius: 6,
              border: "none", background: "var(--op-gray-900)",
              fontSize: 13, fontWeight: 500, cursor: isPending ? "not-allowed" : "pointer",
              fontFamily: "inherit", color: "#fff",
              opacity: isPending ? 0.7 : 1 }}
          >
            {isPending ? "Rolling back…" : "Confirm Rollback"}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ─── Main page ─── */
export default function WorkflowVersionHistory() {
  const { id: workflowId } = useParams<{ id: string }>();
  const queryClient = useQueryClient();

  // Rollback dialog state
  const [rollbackTarget, setRollbackTarget] = useState<number | null>(null);

  // Diff selection state
  const [selectedForDiff, setSelectedForDiff] = useState<number[]>([]);

  // Fetch version list
  const { data: versions = [], isLoading, isError } = useQuery<VersionRow[]>({
    queryKey: ["workflow-versions", workflowId],
    queryFn: () =>
      api.get(`/api/workflows/${workflowId}/versions`).then(r => {
        const payload = r.data;
        return Array.isArray(payload) ? payload : (payload.data ?? []);
      }),
    enabled: !!workflowId });

  // Fetch snapshots for diff (only when two versions are selected)
  const [diffVersionA, diffVersionB] = selectedForDiff.length === 2
    ? [selectedForDiff[0], selectedForDiff[1]]
    : [null, null];

  const { data: snapshotA, isLoading: loadingA } = useQuery<VersionDetail>({
    queryKey: ["workflow-version-detail", workflowId, diffVersionA],
    queryFn: () =>
      api.get(`/api/workflows/${workflowId}/versions/${diffVersionA}`).then(r => r.data),
    enabled: diffVersionA !== null });

  const { data: snapshotB, isLoading: loadingB } = useQuery<VersionDetail>({
    queryKey: ["workflow-version-detail", workflowId, diffVersionB],
    queryFn: () =>
      api.get(`/api/workflows/${workflowId}/versions/${diffVersionB}`).then(r => r.data),
    enabled: diffVersionB !== null });

  // Rollback mutation
  const rollbackMutation = useMutation({
    mutationFn: (targetVersion: number) =>
      api.post(`/api/workflows/${workflowId}/rollback`, { targetVersion }),
    onSuccess: (_, targetVersion) => {
      toast.success(`Rolled back to v${targetVersion}`);
      setRollbackTarget(null);
      queryClient.invalidateQueries({ queryKey: ["workflow-versions", workflowId] });
    },
    onError: (err: unknown) => {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        "Rollback failed";
      toast.error(msg);
    } });

  const handleCheckboxChange = (versionNumber: number, checked: boolean) => {
    if (checked) {
      if (selectedForDiff.length < 2) {
        setSelectedForDiff(prev => [...prev, versionNumber]);
      }
    } else {
      setSelectedForDiff(prev => prev.filter(v => v !== versionNumber));
    }
  };

  const sorted = [...versions].sort((a, b) => b.versionNumber - a.versionNumber);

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
          <h1 style={{ margin: 0, fontSize: 20, fontWeight: 700, color: "var(--op-gray-900)" }}>Version History</h1>

          {selectedForDiff.length > 0 && (
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span style={{ fontSize: 12, color: "var(--op-gray-500)" }}>
                {selectedForDiff.length === 1
                  ? `v${selectedForDiff[0]} selected — pick one more to compare`
                  : `Comparing v${selectedForDiff[0]} ↔ v${selectedForDiff[1]}`}
              </span>
              <button
                onClick={() => setSelectedForDiff([])}
                style={{ ...fieldStyle, height: 28, padding: "0 10px", cursor: "pointer", fontSize: 11 }}
              >
                Clear
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Table header */}
      <div className="version-list-header" style={{ padding: "6px 16px", marginBottom: 4 }}>
        {["", "Version", "Saved at", "Saved by", "Status", ""].map((h, i) => (
          <span key={i} style={{ fontSize: 11, fontWeight: 700, color: "var(--op-gray-400)", textTransform: "uppercase", letterSpacing: "0.05em" }}>
            {h}
          </span>
        ))}
      </div>

      {/* Loading / error / empty states */}
      {isLoading && (
        <div style={{ padding: "40px 0", textAlign: "center", color: "var(--op-gray-400)", fontSize: 13 }}>
          Loading versions…
        </div>
      )}

      {isError && (
        <div style={{ padding: "16px", background: "var(--op-danger-bg)", border: "1px solid var(--op-danger-bg)", borderRadius: 8, color: "var(--op-badge-red)", fontSize: 13 }}>
          Failed to load version history.
        </div>
      )}

      {!isLoading && !isError && sorted.length === 0 && (
        <div style={{ padding: "40px 0", textAlign: "center", color: "var(--op-gray-400)", fontSize: 13 }}>
          No versions found for this workflow.
        </div>
      )}

      {/* Version rows */}
      {!isLoading && !isError && sorted.map(version => {
        const isChecked = selectedForDiff.includes(version.versionNumber);
        const checkboxDisabled = !isChecked && selectedForDiff.length >= 2;

        return (
          <div
            key={version.id}
            className="version-list-row"
            style={{
              padding: "12px 16px",
              border: "1px solid var(--op-gray-200)",
              borderRadius: 8,
              marginBottom: 8,
              background: version.isActive ? "var(--op-success-bg)" : "#fff",
              fontWeight: version.isActive ? 600 : 400 }}
          >
            {/* Checkbox for diff selection */}
            <input
              type="checkbox"
              checked={isChecked}
              disabled={checkboxDisabled}
              onChange={e => handleCheckboxChange(version.versionNumber, e.target.checked)}
              style={{ cursor: checkboxDisabled ? "not-allowed" : "pointer", width: 14, height: 14 }}
              title={checkboxDisabled ? "Select at most 2 versions to compare" : "Select for comparison"}
            />

            {/* Version number */}
            <span style={{ fontSize: 13, color: "var(--op-gray-900)", fontWeight: version.isActive ? 700 : 500 }}>
              v{version.versionNumber}
            </span>

            {/* Saved at */}
            <span style={{ fontSize: 12, color: "var(--op-gray-500)" }}>{formatDate(version.savedAt)}</span>

            {/* Saved by */}
            <span style={{ fontSize: 12, color: "var(--op-gray-500)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {version.savedById}
            </span>

            {/* Active badge */}
            <div>
              {version.isActive && <ActiveBadge />}
            </div>

            {/* Rollback button */}
            <div style={{ display: "flex", justifyContent: "flex-end" }}>
              {!version.isActive && (
                <button
                  onClick={() => setRollbackTarget(version.versionNumber)}
                  style={{
                    display: "inline-flex", alignItems: "center", gap: 5,
                    height: 28, padding: "0 10px", borderRadius: 6,
                    border: "1px solid var(--op-gray-200)", background: "#fff",
                    fontSize: 11, fontWeight: 500, cursor: "pointer",
                    fontFamily: "inherit", color: "var(--op-gray-700)" }}
                >
                  <RotateCcw size={11} strokeWidth={2} />
                  Rollback
                </button>
              )}
            </div>
          </div>
        );
      })}

      {/* Diff view */}
      {diffVersionA !== null && diffVersionB !== null && (
        <div style={{ marginTop: 32 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
            <GitCompare size={16} strokeWidth={2} color="var(--op-gray-500)" />
            <h2 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: "var(--op-gray-900)" }}>
              Diff: v{diffVersionA} vs v{diffVersionB}
            </h2>
          </div>

          {(loadingA || loadingB) && (
            <div style={{ padding: "24px 0", textAlign: "center", color: "var(--op-gray-400)", fontSize: 13 }}>
              Loading snapshots…
            </div>
          )}

          {!loadingA && !loadingB && snapshotA && snapshotB && (
            <DiffView
              versionA={diffVersionA}
              versionB={diffVersionB}
              snapshotA={snapshotA.definitionSnapshot}
              snapshotB={snapshotB.definitionSnapshot}
            />
          )}
        </div>
      )}

      {/* Rollback confirmation dialog */}
      {rollbackTarget !== null && (
        <RollbackDialog
          targetVersion={rollbackTarget}
          onConfirm={() => rollbackMutation.mutate(rollbackTarget)}
          onCancel={() => setRollbackTarget(null)}
          isPending={rollbackMutation.isPending}
        />
      )}
    </div>
  );
}
