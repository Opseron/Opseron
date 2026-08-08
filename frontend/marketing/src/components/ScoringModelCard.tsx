import React from "react";

// ── Types ─────────────────────────────────────────────────────────────────────

export interface ScoringModel {
  id: string;
  name: string;
  description?: string;
  isDefault: boolean;
  ruleCount?: number;
  createdAt?: string;
}

interface ScoringModelCardProps {
  model: ScoringModel;
  isSelected?: boolean;
  onSelect: (model: ScoringModel) => void;
  onSetDefault?: (model: ScoringModel) => void;
  onDuplicate?: (model: ScoringModel) => void;
  onDelete?: (model: ScoringModel) => void;
}

// ── Component ─────────────────────────────────────────────────────────────────

export default function ScoringModelCard({
  model,
  isSelected,
  onSelect,
  onSetDefault,
  onDuplicate,
  onDelete,
}: ScoringModelCardProps) {
  function handleAction(e: React.MouseEvent, fn?: () => void) {
    e.stopPropagation();
    fn?.();
  }

  return (
    <div
      className="op-section-card"
      onClick={() => onSelect(model)}
      style={{
        padding: "14px 16px",
        cursor: "pointer",
        border: isSelected
          ? "2px solid var(--op-accent)"
          : "2px solid var(--op-border)",
        transition: "border-color 0.15s, box-shadow 0.15s",
        boxShadow: isSelected ? "0 0 0 3px var(--op-accent-lt, #e8f0fe)" : undefined,
      }}
      role="button"
      tabIndex={0}
      aria-pressed={isSelected}
      onKeyDown={(e) => e.key === "Enter" && onSelect(model)}
    >
      {/* Header row */}
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 8 }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
            <span
              style={{
                fontWeight: 700,
                fontSize: 14,
                color: "var(--op-text)",
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              {model.name}
            </span>
            {model.isDefault && (
              <span className="op-badge op-badge--info" style={{ fontSize: 10 }}>Default</span>
            )}
          </div>
          {model.description && (
            <p
              style={{
                fontSize: 12,
                color: "var(--op-muted)",
                marginTop: 3,
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              {model.description}
            </p>
          )}
        </div>

        {/* Actions dropdown */}
        <div className="row-actions" style={{ display: "flex", gap: 4, flexShrink: 0 }}>
          {!model.isDefault && onSetDefault && (
            <button
              className="op-btn op-btn--ghost op-btn--icon op-btn--sm"
              title="Set as default"
              aria-label="Set as default"
              onClick={(e) => handleAction(e, () => onSetDefault(model))}
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
              </svg>
            </button>
          )}
          {onDuplicate && (
            <button
              className="op-btn op-btn--ghost op-btn--icon op-btn--sm"
              title="Duplicate model"
              aria-label="Duplicate model"
              onClick={(e) => handleAction(e, () => onDuplicate(model))}
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
              </svg>
            </button>
          )}
          {onDelete && !model.isDefault && (
            <button
              className="op-btn op-btn--ghost op-btn--icon op-btn--sm"
              title="Delete model"
              aria-label="Delete model"
              onClick={(e) => handleAction(e, () => onDelete(model))}
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="var(--op-danger)" strokeWidth="2">
                <polyline points="3 6 5 6 21 6" />
                <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
                <path d="M10 11v6M14 11v6" />
                <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
              </svg>
            </button>
          )}
        </div>
      </div>

      {/* Footer row */}
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 10 }}>
        <span className="op-badge op-badge--neutral" style={{ fontSize: 11 }}>
          {model.ruleCount ?? 0} {model.ruleCount === 1 ? "rule" : "rules"}
        </span>
        {model.createdAt && (
          <span style={{ fontSize: 11, color: "var(--op-muted)", marginLeft: "auto" }}>
            {new Date(model.createdAt).toLocaleDateString()}
          </span>
        )}
      </div>
    </div>
  );
}
