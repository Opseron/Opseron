import React from "react";

export interface CPQViolation {
  ruleId?: string;
  ruleName?: string;
  message: string;
  severity?: "error" | "warning";
  suggestedFix?: string;
}

interface Props {
  violations: CPQViolation[];
  onDismiss?: () => void;
}

export function CPQRuleViolationAlert({ violations, onDismiss }: Props) {
  if (!violations || violations.length === 0) return null;

  const errors = violations.filter(v => !v.severity || v.severity === "error");
  const warnings = violations.filter(v => v.severity === "warning");

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
      {errors.length > 0 && (
        <div
          role="alert"
          style={{
            background: "var(--op-danger-50, var(--op-danger-bg))",
            border: "1px solid var(--op-danger-200, var(--op-danger-bg))",
            borderRadius: 8,
            padding: "0.75rem 1rem",
          }}
        >
          <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: "0.5rem" }}>
            <div style={{ display: "flex", alignItems: "flex-start", gap: "0.5rem", flex: 1 }}>
              <span style={{ fontSize: "0.75rem", fontWeight: 700, flexShrink: 0, color: "var(--op-danger, var(--op-badge-red))" }}>!</span>
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 600, fontSize: "0.875rem", color: "var(--op-danger-700, var(--op-badge-red))", marginBottom: "0.25rem" }}>
                  {errors.length} Rule Violation{errors.length > 1 ? "s" : ""}
                </div>
                <ul style={{ margin: 0, paddingLeft: "1.25rem", display: "flex", flexDirection: "column", gap: "0.25rem" }}>
                  {errors.map((v, i) => (
                    <li key={i} style={{ fontSize: "0.8rem", color: "var(--op-danger-700, var(--op-badge-red))" }}>
                      {v.ruleName && <strong>{v.ruleName}: </strong>}
                      {v.message}
                      {v.suggestedFix && (
                        <span style={{ color: "var(--op-danger-600, var(--op-badge-red))", fontStyle: "italic" }}>
                          {" "}— {v.suggestedFix}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
            {onDismiss && (
              <button
                onClick={onDismiss}
                style={{ background: "none", border: "none", cursor: "pointer", color: "var(--op-danger-400, var(--op-danger))", fontSize: "1rem", padding: 0, flexShrink: 0 }}
                aria-label="Dismiss"
              >
                ×
              </button>
            )}
          </div>
        </div>
      )}
      {warnings.length > 0 && (
        <div
          role="alert"
          style={{
            background: "var(--op-warning-50, var(--op-warning-bg))",
            border: "1px solid var(--op-warning-200, var(--op-warning-bg))",
            borderRadius: 8,
            padding: "0.75rem 1rem",
          }}
        >
          <div style={{ display: "flex", alignItems: "flex-start", gap: "0.5rem" }}>
            <span style={{ fontSize: "0.75rem", fontWeight: 700, flexShrink: 0, color: "var(--op-warning-600, var(--op-badge-amber))" }}>!</span>
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 600, fontSize: "0.875rem", color: "var(--op-warning-700, var(--op-warning))", marginBottom: "0.25rem" }}>
                {warnings.length} Warning{warnings.length > 1 ? "s" : ""}
              </div>
              <ul style={{ margin: 0, paddingLeft: "1.25rem", display: "flex", flexDirection: "column", gap: "0.25rem" }}>
                {warnings.map((v, i) => (
                  <li key={i} style={{ fontSize: "0.8rem", color: "var(--op-warning-700, var(--op-warning))" }}>
                    {v.ruleName && <strong>{v.ruleName}: </strong>}
                    {v.message}
                    {v.suggestedFix && (
                      <span style={{ fontStyle: "italic" }}> — {v.suggestedFix}</span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
