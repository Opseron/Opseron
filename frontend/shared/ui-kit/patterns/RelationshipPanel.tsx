import React, { useState, useCallback } from "react";
import { useRelationship } from "../../hooks/useRelationship";
import { Spinner } from "../primitives/Spinner";
import { Badge } from "../primitives/Badge";

export interface RelationshipPanelProps {
  sourceType: string;
  sourceId: string;
  relationshipType?: string;
  title?: string;
  /** Callback when user clicks a related item */
  onNavigate?: (targetType: string, targetId: string) => void;
  /** Available target types for linking (static list when registry unavailable) */
  linkTargets?: Array<{ type: string; label: string }>;
}

export function RelationshipPanel({
  sourceType, sourceId, relationshipType,
  title = "Relationships",
  onNavigate,
  linkTargets,
}: RelationshipPanelProps) {
  const { relationships, loading, error, link, unlink, refresh, availableTypes } = useRelationship({
    sourceType, sourceId, relationshipType,
  });
  const [showLinkForm, setShowLinkForm] = useState(false);
  const [linkType, setLinkType] = useState("");
  const [linkTargetId, setLinkTargetId] = useState("");
  const [linking, setLinking] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const extractError = (err: unknown): string => {
    const data = (err as { response?: { data?: { message?: string; error?: string } } }).response?.data;
    if (data?.message) return data.message;
    if (data?.error) return data.error;
    return (err as Error).message ?? "Operation failed";
  };

  const types = linkTargets ?? availableTypes.map((t) => ({ type: t.type, label: t.label }));

  const handleLink = useCallback(async () => {
    if (!linkType || !linkTargetId.trim()) return;
    setLinking(true);
    setActionError(null);
    try {
      const typeDef = availableTypes.find((t) => t.type === linkType);
      if (!typeDef) return;
      await link(typeDef.targetType, linkTargetId.trim(), linkType);
      setShowLinkForm(false);
      setLinkTargetId("");
    } catch (err) {
      setActionError(extractError(err));
    } finally {
      setLinking(false);
    }
  }, [linkType, linkTargetId, link, availableTypes]);

  const handleUnlink = useCallback(
    async (relId: string) => {
      setActionError(null);
      try { await unlink(relId); } catch (err) { setActionError(extractError(err)); }
    },
    [unlink],
  );

  const containerStyle: React.CSSProperties = {
    display: "flex", flexDirection: "column", gap: "var(--op-space-2)",
  };

  const headerStyle: React.CSSProperties = {
    display: "flex", alignItems: "center", justifyContent: "space-between",
    fontSize: "var(--op-text-sm)", fontWeight: 600,
    color: "var(--op-text-primary)", paddingBottom: "var(--op-space-1)",
    borderBottom: "1px solid var(--op-border)",
  };

  const listStyle: React.CSSProperties = {
    display: "flex", flexDirection: "column", gap: "var(--op-space-1)",
  };

  const itemStyle: React.CSSProperties = {
    display: "flex", alignItems: "center", justifyContent: "space-between",
    padding: "var(--op-space-1) var(--op-space-2)",
    borderRadius: 4, fontSize: "var(--op-text-sm)",
    background: "var(--op-surface)",
    cursor: onNavigate ? "pointer" : "default",
  };

  const emptyStyle: React.CSSProperties = {
    fontSize: "var(--op-text-sm)", color: "var(--op-text-tertiary)",
    fontStyle: "italic", padding: "var(--op-space-2) 0",
  };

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
        <div style={{ display: "flex", gap: "var(--op-space-1)" }}>
          <button onClick={refresh} disabled={loading}
            style={{ fontSize: "var(--op-text-xs)", cursor: "pointer", background: "none", border: "none", color: "var(--op-accent)" }}>
            {loading ? <Spinner size="sm" /> : "Refresh"}
          </button>
          {types.length > 0 && (
            <button onClick={() => { setShowLinkForm(!showLinkForm); setActionError(null); }}
              style={{ fontSize: "var(--op-text-xs)", cursor: "pointer", background: "none", border: "none", color: "var(--op-accent)" }}>
              + Link
            </button>
          )}
        </div>
      </div>

      {showLinkForm && (
        <div style={{ display: "flex", flexDirection: "column", gap: "var(--op-space-1)", padding: "var(--op-space-2)", background: "var(--op-surface)", borderRadius: 6 }}>
          <select value={linkType} onChange={(e) => setLinkType(e.target.value)}
            style={{ padding: "var(--op-space-1)", fontSize: "var(--op-text-sm)", border: "1px solid var(--op-border)", borderRadius: 4, background: "var(--op-surface-input)", color: "var(--op-text-primary)" }}>
            <option value="">Select type...</option>
            {types.map((t) => <option key={t.type} value={t.type}>{t.label}</option>)}
          </select>
          <input
            placeholder="Target ID"
            value={linkTargetId}
            onChange={(e) => setLinkTargetId(e.target.value)}
            style={{ padding: "var(--op-space-1)", fontSize: "var(--op-text-sm)", border: "1px solid var(--op-border)", borderRadius: 4, background: "var(--op-surface-input)", color: "var(--op-text-primary)" }}
          />
          {actionError && (
            <div style={{ fontSize: "var(--op-text-xs)", color: "var(--op-action-danger)" }}>{actionError}</div>
          )}
          <div style={{ display: "flex", gap: "var(--op-space-1)" }}>
            <button onClick={handleLink} disabled={!linkType || !linkTargetId.trim() || linking}
              style={{ padding: "var(--op-space-1) var(--op-space-2)", fontSize: "var(--op-text-xs)", cursor: "pointer" }}>
              {linking ? <Spinner size="sm" /> : "Link"}
            </button>
            <button onClick={() => setShowLinkForm(false)}
              style={{ padding: "var(--op-space-1) var(--op-space-2)", fontSize: "var(--op-text-xs)", cursor: "pointer" }}>
              Cancel
            </button>
          </div>
        </div>
      )}

      <div style={listStyle}>
        {loading && relationships.length === 0 && (
          <div style={{ padding: "var(--op-space-2)", display: "flex", justifyContent: "center" }}>
            <Spinner size="sm" />
          </div>
        )}
        {!loading && relationships.length === 0 && (
          <div style={emptyStyle}>No relationships found</div>
        )}
        {!showLinkForm && actionError && (
          <div style={{ fontSize: "var(--op-text-xs)", color: "var(--op-action-danger)", padding: "var(--op-space-1) 0" }}>{actionError}</div>
        )}
        {relationships.map((rel) => {
          const isSource = rel.sourceId === sourceId && rel.sourceType === sourceType;
          const relatedType = isSource ? rel.targetType : rel.sourceType;
          const relatedId = isSource ? rel.targetId : rel.sourceId;
          return (
            <div
              key={rel.id}
              style={itemStyle}
              onClick={() => onNavigate?.(relatedType, relatedId)}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "var(--op-space-1)", overflow: "hidden" }}>
                <Badge color="gray">{relatedType}</Badge>
                <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {rel.label ?? relatedId}
                </span>
              </div>
              <button
                onClick={(e) => { e.stopPropagation(); handleUnlink(rel.id); }}
                style={{ fontSize: "var(--op-text-xs)", cursor: "pointer", background: "none", border: "none", color: "var(--op-action-danger)", padding: 2 }}
                title="Unlink"
              >
                &times;
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
