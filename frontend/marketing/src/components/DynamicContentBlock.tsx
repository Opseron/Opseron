import React, { useState } from "react";
import { Check, X } from "lucide-react";

// ── Types ─────────────────────────────────────────────────────────────────────

export interface DynamicContentBlockProps {
  /** The contact attribute field to evaluate (e.g. "title", "company") */
  condition: string;
  /** The value to match against (leave empty to check for any truthy value) */
  conditionValue?: string;
  /** Content shown when condition matches */
  trueContent?: React.ReactNode;
  /** Content shown when condition does not match */
  falseContent?: React.ReactNode;
  /** If provided, used to preview which branch is shown */
  previewState?: "true" | "false";
  /** Called when the condition field changes */
  onConditionChange?: (field: string) => void;
  /** Called when the condition value changes */
  onConditionValueChange?: (value: string) => void;
  /** Whether to show the condition editor UI */
  showEditor?: boolean;
  /** Available condition fields */
  conditionFields?: Array<{ value: string; label: string }>;
}

// ── Default condition fields ──────────────────────────────────────────────────

const DEFAULT_CONDITION_FIELDS = [
  { value: "title",     label: "Job Title" },
  { value: "company",   label: "Company" },
  { value: "firstName", label: "First Name" },
  { value: "lastName",  label: "Last Name" },
  { value: "industry",  label: "Industry" },
  { value: "country",   label: "Country" },
];

// ── Component ─────────────────────────────────────────────────────────────────

export default function DynamicContentBlock({
  condition,
  conditionValue,
  trueContent,
  falseContent,
  previewState,
  onConditionChange,
  onConditionValueChange,
  showEditor = false,
  conditionFields = DEFAULT_CONDITION_FIELDS,
}: DynamicContentBlockProps) {
  const [localPreview, setLocalPreview] = useState<"true" | "false">("true");
  const activePreview = previewState ?? localPreview;

  const conditionLabel =
    conditionFields.find((f) => f.value === condition)?.label ?? condition;

  const conditionSummary = conditionValue
    ? `${conditionLabel} = "${conditionValue}"`
    : `${conditionLabel} is set`;

  return (
    <div
      style={{
        border: "1px dashed var(--op-accent)",
        borderRadius: 8,
        overflow: "hidden",
      }}
    >
      {/* Header bar */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 8,
          padding: "6px 12px",
          background: "var(--op-accent-lt, #e8f0fe)",
          borderBottom: "1px dashed var(--op-accent)",
          flexWrap: "wrap",
        }}
      >
        <svg
          width="13"
          height="13"
          viewBox="0 0 24 24"
          fill="none"
          stroke="var(--op-accent)"
          strokeWidth="2"
          style={{ flexShrink: 0 }}
        >
          <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />
        </svg>
        <span
          style={{
            fontSize: 11,
            fontWeight: 700,
            color: "var(--op-accent)",
            textTransform: "uppercase",
            letterSpacing: "0.05em",
          }}
        >
          Dynamic Block
        </span>
        <span
          style={{
            fontSize: 11,
            color: "var(--op-text)",
            background: "rgba(255,255,255,0.7)",
            padding: "1px 7px",
            borderRadius: 99,
            border: "1px solid var(--op-accent)",
          }}
        >
          IF {conditionSummary}
        </span>

        {/* Preview toggle */}
        <div style={{ marginLeft: "auto", display: "flex", gap: 4 }}>
          <button
            type="button"
            onClick={() => setLocalPreview("true")}
            style={{
              fontSize: 11,
              padding: "2px 8px",
              borderRadius: 4,
              border: "1px solid var(--op-accent)",
              background: activePreview === "true" ? "var(--op-accent)" : "transparent",
              color: activePreview === "true" ? "#fff" : "var(--op-accent)",
              cursor: "pointer",
              fontWeight: 600,
            }}
          >
            <Check size={14} /> Match
          </button>
          <button
            type="button"
            onClick={() => setLocalPreview("false")}
            style={{
              fontSize: 11,
              padding: "2px 8px",
              borderRadius: 4,
              border: "1px solid var(--op-border)",
              background: activePreview === "false" ? "var(--op-muted)" : "transparent",
              color: activePreview === "false" ? "#fff" : "var(--op-muted)",
              cursor: "pointer",
              fontWeight: 600,
            }}
          >
            <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}><X size={11} /> Default</span>
          </button>
        </div>
      </div>

      {/* Condition editor */}
      {showEditor && (
        <div
          className="grid-2"
          style={{
            padding: "10px 12px",
            background: "var(--op-bg)",
            borderBottom: "1px solid var(--op-border)",
            display: "grid",
            gridTemplateColumns: "1fr 1fr",
            gap: 10,
          }}
        >
          <div className="op-form-group" style={{ margin: 0 }}>
            <label className="op-form-label" style={{ fontSize: 11 }}>
              Condition Field
            </label>
            <select
              className="op-input"
              value={condition}
              onChange={(e) => onConditionChange?.(e.target.value)}
              style={{ fontSize: 12 }}
            >
              {conditionFields.map((f) => (
                <option key={f.value} value={f.value}>
                  {f.label}
                </option>
              ))}
            </select>
          </div>
          <div className="op-form-group" style={{ margin: 0 }}>
            <label className="op-form-label" style={{ fontSize: 11 }}>
              Equals (blank = any value)
            </label>
            <input
              className="op-input"
              value={conditionValue ?? ""}
              onChange={(e) => onConditionValueChange?.(e.target.value)}
              placeholder="e.g. Manager"
              style={{ fontSize: 12 }}
            />
          </div>
        </div>
      )}

      {/* Content area */}
      <div style={{ padding: 12 }}>
        {activePreview === "true" ? (
          <div>
            <div
              style={{
                fontSize: 10,
                fontWeight: 700,
                color: "var(--op-success-600, var(--op-badge-green))",
                textTransform: "uppercase",
                letterSpacing: "0.05em",
                marginBottom: 6,
              }}
            >
              <Check size={14} /> Shown when condition matches
            </div>
            {trueContent ?? (
              <div
                style={{
                  fontSize: 12,
                  color: "var(--op-muted)",
                  fontStyle: "italic",
                  padding: "8px",
                  background: "var(--op-bg)",
                  borderRadius: 4,
                }}
              >
                No content defined for match state.
              </div>
            )}
          </div>
        ) : (
          <div>
            <div
              style={{
                fontSize: 10,
                fontWeight: 700,
                color: "var(--op-danger-600, var(--op-badge-red))",
                textTransform: "uppercase",
                letterSpacing: "0.05em",
                marginBottom: 6,
              }}
            >
              <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}><X size={11} /> Default content (condition not met)</span>
            </div>
            {falseContent ?? (
              <div
                style={{
                  fontSize: 12,
                  color: "var(--op-muted)",
                  fontStyle: "italic",
                  padding: "8px",
                  background: "var(--op-bg)",
                  borderRadius: 4,
                }}
              >
                No default content defined.
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}