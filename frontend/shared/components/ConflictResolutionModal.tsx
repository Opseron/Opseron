import React, { useState } from "react";

interface ConflictResolutionModalProps {
  isOpen: boolean;
  serverVersion: Record<string, unknown>;
  clientVersion: Record<string, unknown>;
  onResolve: (resolved: Record<string, unknown>) => void;
  onClose: () => void;
}

function formatValue(value: unknown): string {
  if (value === null || value === undefined) return "—";
  if (typeof value === "object") return JSON.stringify(value, null, 2);
  return String(value);
}

function getDiffKeys(a: Record<string, unknown>, b: Record<string, unknown>): Set<string> {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  const diff = new Set<string>();
  for (const key of keys) {
    if (JSON.stringify(a[key]) !== JSON.stringify(b[key])) diff.add(key);
  }
  return diff;
}

const SKIP_KEYS = new Set(["id", "tenantId", "createdAt"]);

export function ConflictResolutionModal({
  isOpen,
  serverVersion,
  clientVersion,
  onResolve,
  onClose }: ConflictResolutionModalProps) {
  const [mergeData, setMergeData] = useState<Record<string, unknown>>({ ...serverVersion });
  const [mode, setMode] = useState<"compare" | "merge">("compare");

  if (!isOpen) return null;

  const diffKeys = getDiffKeys(serverVersion, clientVersion);
  const allKeys = Object.keys(serverVersion).filter((k) => !SKIP_KEYS.has(k));

  const handleKeepMine = () => {
    // Use client version but with server's updatedAt to force-save
    onResolve({ ...clientVersion, updatedAt: serverVersion["updatedAt"] });
  };

  const handleUseServer = () => {
    onResolve(serverVersion);
  };

  const handleMerge = () => {
    onResolve(mergeData);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="conflict-modal-title"
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 9999,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: "rgba(0,0,0,0.5)" }}
    >
      <div
        style={{
          background: "#fff",
          borderRadius: 8,
          boxShadow: "0 20px 60px rgba(0,0,0,0.3)",
          width: "min(90vw, 900px)",
          maxHeight: "85vh",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden" }}
      >
        {/* Header */}
        <div
          style={{
            padding: "16px 24px",
            borderBottom: "1px solid var(--op-gray-200)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between" }}
        >
          <div>
            <h2 id="conflict-modal-title" style={{ margin: 0, fontSize: 18, fontWeight: 600, color: "var(--op-text)" }}>
              Conflict Detected
            </h2>
            <p style={{ margin: "4px 0 0", fontSize: 13, color: "var(--op-muted)" }}>
              This record was modified by another user while you were editing it.
            </p>
          </div>
          <button
            onClick={onClose}
            aria-label="Close conflict dialog"
            style={{
              background: "none",
              border: "none",
              cursor: "pointer",
              fontSize: 20,
              color: "var(--op-muted)",
              padding: "4px 8px" }}
          >
            ×
          </button>
        </div>

        {/* Mode tabs */}
        <div style={{ padding: "0 24px", borderBottom: "1px solid var(--op-gray-200)", display: "flex", gap: 0 }}>
          {(["compare", "merge"] as const).map((m) => (
            <button
              key={m}
              onClick={() => setMode(m)}
              style={{
                padding: "10px 16px",
                border: "none",
                borderBottom: mode === m ? "2px solid var(--op-info)" : "2px solid transparent",
                background: "none",
                cursor: "pointer",
                fontSize: 14,
                fontWeight: mode === m ? 600 : 400,
                color: mode === m ? "var(--op-info)" : "var(--op-muted)",
                textTransform: "capitalize" }}
            >
              {m === "compare" ? "Compare Versions" : "Merge Editor"}
            </button>
          ))}
        </div>

        {/* Body */}
        <div style={{ flex: 1, overflow: "auto", padding: 24 }}>
          {mode === "compare" ? (
            <div className="grid-2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
              {/* Your Changes */}
              <div>
                <div
                  style={{
                    padding: "8px 12px",
                    background: "var(--op-badge-amber-bg)",
                    borderRadius: "6px 6px 0 0",
                    fontWeight: 600,
                    fontSize: 13,
                    color: "var(--op-secondary)",
                    borderBottom: "1px solid var(--op-badge-amber-bg)" }}
                >
                  Your Changes
                </div>
                <div style={{ border: "1px solid var(--op-badge-amber-bg)", borderTop: "none", borderRadius: "0 0 6px 6px", overflow: "hidden" }}>
                  {allKeys.map((key) => {
                    const isDiff = diffKeys.has(key);
                    return (
                      <div
                        key={key}
                        style={{
                          display: "grid",
                          gridTemplateColumns: "140px 1fr",
                          borderBottom: "1px solid var(--op-gray-100)",
                          background: isDiff ? "var(--op-badge-amber-bg)" : "#fff" }}
                      >
                        <div style={{ padding: "8px 12px", fontSize: 12, fontWeight: 500, color: "var(--op-secondary)", borderRight: "1px solid var(--op-gray-100)", wordBreak: "break-word" }}>
                          {key}
                        </div>
                        <div style={{ padding: "8px 12px", fontSize: 12, color: isDiff ? "var(--op-secondary)" : "var(--op-secondary)", wordBreak: "break-word", fontWeight: isDiff ? 600 : 400 }}>
                          {formatValue(clientVersion[key])}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Server Version */}
              <div>
                <div
                  style={{
                    padding: "8px 12px",
                    background: "var(--op-badge-blue-bg)",
                    borderRadius: "6px 6px 0 0",
                    fontWeight: 600,
                    fontSize: 13,
                    color: "var(--op-info)",
                    borderBottom: "1px solid var(--op-badge-blue-bg)" }}
                >
                  Server Version (Latest)
                </div>
                <div style={{ border: "1px solid var(--op-badge-blue-bg)", borderTop: "none", borderRadius: "0 0 6px 6px", overflow: "hidden" }}>
                  {allKeys.map((key) => {
                    const isDiff = diffKeys.has(key);
                    return (
                      <div
                        key={key}
                        style={{
                          display: "grid",
                          gridTemplateColumns: "140px 1fr",
                          borderBottom: "1px solid var(--op-gray-100)",
                          background: isDiff ? "var(--op-badge-blue-bg)" : "#fff" }}
                      >
                        <div style={{ padding: "8px 12px", fontSize: 12, fontWeight: 500, color: "var(--op-secondary)", borderRight: "1px solid var(--op-gray-100)", wordBreak: "break-word" }}>
                          {key}
                        </div>
                        <div style={{ padding: "8px 12px", fontSize: 12, color: isDiff ? "var(--op-info)" : "var(--op-secondary)", wordBreak: "break-word", fontWeight: isDiff ? 600 : 400 }}>
                          {formatValue(serverVersion[key])}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : (
            /* Merge editor */
            <div>
              <p style={{ margin: "0 0 16px", fontSize: 13, color: "var(--op-muted)" }}>
                Edit the values below to create a merged version. Highlighted fields differ between versions.
              </p>
              <div style={{ border: "1px solid var(--op-gray-200)", borderRadius: 6, overflow: "hidden" }}>
                {allKeys.map((key) => {
                  const isDiff = diffKeys.has(key);
                  const currentVal = mergeData[key];
                  const isEditable = typeof currentVal !== "object" || currentVal === null;
                  return (
                    <div
                      key={key}
                      style={{
                        display: "grid",
                        gridTemplateColumns: "160px 1fr",
                        borderBottom: "1px solid var(--op-gray-100)",
                        background: isDiff ? "var(--op-badge-green-bg)" : "#fff" }}
                    >
                      <div style={{ padding: "8px 12px", fontSize: 12, fontWeight: 500, color: "var(--op-secondary)", borderRight: "1px solid var(--op-gray-100)", display: "flex", alignItems: "center", gap: 6 }}>
                        {isDiff && <span style={{ width: 6, height: 6, borderRadius: "50%", background: "var(--op-chart-5)", display: "inline-block", flexShrink: 0 }} />}
                        {key}
                      </div>
                      <div style={{ padding: "4px 8px" }}>
                        {isEditable ? (
                          <input
                            type="text"
                            value={currentVal === null || currentVal === undefined ? "" : String(currentVal)}
                            onChange={(e) => setMergeData((prev) => ({ ...prev, [key]: e.target.value }))}
                            style={{
                              width: "100%",
                              border: "1px solid var(--op-gray-300)",
                              borderRadius: 4,
                              padding: "4px 8px",
                              fontSize: 12,
                              outline: "none",
                              boxSizing: "border-box" }}
                            aria-label={`Edit ${key}`}
                          />
                        ) : (
                          <span style={{ fontSize: 12, color: "var(--op-muted)" }}>{formatValue(currentVal)}</span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Footer actions */}
        <div
          style={{
            padding: "16px 24px",
            borderTop: "1px solid var(--op-gray-200)",
            display: "flex",
            justifyContent: "flex-end",
            gap: 12 }}
        >
          <button
            onClick={onClose}
            style={{
              padding: "8px 16px",
              border: "1px solid var(--op-gray-300)",
              borderRadius: 6,
              background: "#fff",
              cursor: "pointer",
              fontSize: 14,
              color: "var(--op-secondary)" }}
          >
            Cancel
          </button>
          <button
            onClick={handleUseServer}
            style={{
              padding: "8px 16px",
              border: "1px solid var(--op-gray-300)",
              borderRadius: 6,
              background: "#fff",
              cursor: "pointer",
              fontSize: 14,
              color: "var(--op-secondary)" }}
          >
            Use Server Version
          </button>
          {mode === "merge" ? (
            <button
              onClick={handleMerge}
              style={{
                padding: "8px 16px",
                border: "none",
                borderRadius: 6,
                background: "var(--op-chart-5)",
                cursor: "pointer",
                fontSize: 14,
                color: "#fff",
                fontWeight: 600 }}
            >
              Apply Merge
            </button>
          ) : (
            <button
              onClick={handleKeepMine}
              style={{
                padding: "8px 16px",
                border: "none",
                borderRadius: 6,
                background: "var(--op-info)",
                cursor: "pointer",
                fontSize: 14,
                color: "#fff",
                fontWeight: 600 }}
            >
              Keep Mine
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export default ConflictResolutionModal;