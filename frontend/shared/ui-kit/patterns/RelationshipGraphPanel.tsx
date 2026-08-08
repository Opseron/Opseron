import React, { useState, useCallback } from "react";
import { useRelationship } from "../../hooks/useRelationship";
import { RelationshipPanel } from "./RelationshipPanel";
import { RelationshipGraph } from "./RelationshipGraph";
import { Spinner } from "../primitives/Spinner";

export interface RelationshipGraphPanelProps {
  sourceType: string;
  sourceId: string;
  relationshipType?: string;
  title?: string;
  /** Callback when user clicks a related item */
  onNavigate?: (targetType: string, targetId: string) => void;
  /** Available target types for linking (static list when registry unavailable) */
  linkTargets?: Array<{ type: string; label: string }>;
  /** Initial view mode */
  defaultView?: "graph" | "list";
}

export function RelationshipGraphPanel({
  sourceType,
  sourceId,
  relationshipType,
  title = "Relationships",
  onNavigate,
  linkTargets,
  defaultView = "graph",
}: RelationshipGraphPanelProps) {
  const { relationships, loading, error, refresh, availableTypes } = useRelationship({
    sourceType,
    sourceId,
    relationshipType,
  });
  const [view, setView] = useState<"graph" | "list">(defaultView);

  const handleNavigate = useCallback(
    (targetType: string, targetId: string) => onNavigate?.(targetType, targetId),
    [onNavigate],
  );

  const containerStyle: React.CSSProperties = {
    display: "flex",
    flexDirection: "column",
    gap: "var(--op-space-2)",
  };

  const headerStyle: React.CSSProperties = {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    fontSize: "var(--op-text-sm)",
    fontWeight: 600,
    color: "var(--op-text-primary)",
    paddingBottom: "var(--op-space-1)",
    borderBottom: "1px solid var(--op-border)",
  };

  const toggleStyle = (active: boolean): React.CSSProperties => ({
    fontSize: "var(--op-text-xs)",
    padding: "2px 8px",
    borderRadius: 4,
    border: "1px solid var(--op-border)",
    background: active ? "var(--op-accent)" : "var(--op-surface)",
    color: active ? "var(--op-accent-contrast, #fff)" : "var(--op-text-secondary)",
    cursor: "pointer",
  });

  if (error) {
    return (
      <div style={containerStyle}>
        <div style={headerStyle}>{title}</div>
        <div style={{ fontSize: "var(--op-text-sm)", color: "var(--op-action-danger)" }}>{error}</div>
      </div>
    );
  }

  return (
    <div style={containerStyle}>
      <div style={headerStyle}>
        <span>{title} ({relationships.length})</span>
        <div style={{ display: "flex", alignItems: "center", gap: "var(--op-space-1)" }}>
          <button onClick={refresh} disabled={loading}
            style={{ fontSize: "var(--op-text-xs)", cursor: "pointer", background: "none", border: "none", color: "var(--op-accent)" }}>
            {loading ? <Spinner size="sm" /> : "Refresh"}
          </button>
          <div style={{ display: "flex", gap: 4 }}>
            <button style={toggleStyle(view === "graph")} onClick={() => setView("graph")} disabled={loading && relationships.length === 0}>
              Graph
            </button>
            <button style={toggleStyle(view === "list")} onClick={() => setView("list")} disabled={loading && relationships.length === 0}>
              List
            </button>
          </div>
        </div>
      </div>

      {view === "graph" ? (
        <RelationshipGraph
          sourceType={sourceType}
          sourceId={sourceId}
          relationships={relationships}
          loading={loading}
          error={error}
          onNavigate={handleNavigate}
          width={640}
          height={420}
        />
      ) : (
        <RelationshipPanel
          sourceType={sourceType}
          sourceId={sourceId}
          relationshipType={relationshipType}
          title=""
          onNavigate={handleNavigate}
          linkTargets={linkTargets ?? availableTypes.map((t) => ({ type: t.type, label: t.label }))}
        />
      )}
    </div>
  );
}
