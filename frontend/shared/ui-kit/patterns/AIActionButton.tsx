import React, { useState, useCallback, useRef, useEffect } from "react";
import { useAIAction } from "../../hooks/useAIAction";
import { Spinner } from "../primitives/Spinner";

export interface AIActionButtonProps {
  actionId: string;
  /** Pre-filled input when action doesn't require user input */
  defaultInput?: string;
  /** Context data passed to the AI action */
  context?: Record<string, unknown>;
  /** Optional label override (defaults to the action's label) */
  label?: string;
  variant?: "primary" | "secondary" | "ghost";
  size?: "sm" | "md" | "lg";
  className?: string;
  onComplete?: (text: string) => void;
  onError?: (error: string) => void;
}

const sizeStyles: Record<string, React.CSSProperties> = {
  sm: { padding: "var(--op-space-1) var(--op-space-2)", fontSize: "var(--op-text-xs)" },
  md: { padding: "var(--op-space-2) var(--op-space-3)", fontSize: "var(--op-text-sm)" },
  lg: { padding: "var(--op-space-3) var(--op-space-4)", fontSize: "var(--op-text-base)" },
};

const variantStyles: Record<string, React.CSSProperties> = {
  primary: { background: "var(--op-accent)", color: "#fff", border: "none" },
  secondary: { background: "transparent", color: "var(--op-accent)", border: "1px solid var(--op-border)" },
  ghost: { background: "transparent", color: "var(--op-text-secondary)", border: "none" },
};

export function AIActionButton({
  actionId,
  defaultInput,
  context,
  label,
  variant = "secondary",
  size = "sm",
  onComplete,
  onError,
}: AIActionButtonProps) {
  const { action, execute, state, reset } = useAIAction(actionId);
  const [showInput, setShowInput] = useState(false);
  const [inputValue, setInputValue] = useState(defaultInput ?? "");
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (showInput && inputRef.current) inputRef.current.focus();
  }, [showInput]);

  useEffect(() => {
    if (state.status === "success") {
      onComplete?.(state.text);
    }
  }, [state.status, state.text, onComplete]);

  useEffect(() => {
    if (state.status === "error" && state.error) {
      onError?.(state.error);
    }
  }, [state.status, state.error, onError]);

  const handleClick = useCallback(() => {
    if (state.status === "streaming" || state.status === "loading") return;
    reset();

    if (action?.requiresInput && !defaultInput) {
      setShowInput(true);
      return;
    }

    execute(defaultInput ?? inputValue, context);
  }, [state.status, reset, action, defaultInput, execute, context, inputValue]);

  const handleSubmitInput = useCallback(() => {
    setShowInput(false);
    execute(inputValue, context);
  }, [execute, inputValue, context]);

  const handleCancel = useCallback(() => {
    setShowInput(false);
    setInputValue(defaultInput ?? "");
  }, [defaultInput]);

  if (!action) return null;

  const isBusy = state.status === "loading" || state.status === "streaming";

  const containerStyle: React.CSSProperties = {
    display: "inline-flex",
    flexDirection: "column",
    gap: "var(--op-space-1)",
  };

  const buttonStyle: React.CSSProperties = {
    ...sizeStyles[size],
    ...variantStyles[variant],
    borderRadius: 6,
    cursor: isBusy ? "wait" : "pointer",
    display: "inline-flex",
    alignItems: "center",
    gap: "var(--op-space-1)",
    fontWeight: 500,
    opacity: isBusy ? 0.7 : 1,
    transition: "opacity 0.15s",
  };

  const resultStyle: React.CSSProperties = {
    padding: "var(--op-space-2) var(--op-space-3)",
    fontSize: "var(--op-text-sm)",
    color: "var(--op-text-primary)",
    background: "var(--op-surface)",
    borderRadius: 6,
    border: "1px solid var(--op-border)",
    whiteSpace: "pre-wrap",
    maxHeight: 200,
    overflow: "auto",
  };

  return (
    <div style={containerStyle}>
      {showInput && (
        <div style={{ display: "flex", gap: "var(--op-space-1)" }}>
          <textarea
            ref={inputRef}
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            placeholder={action.inputPlaceholder ?? "Enter context..."}
            rows={2}
            style={{
              flex: 1, fontSize: "var(--op-text-sm)", padding: "var(--op-space-1) var(--op-space-2)",
              border: "1px solid var(--op-border)", borderRadius: 4, resize: "none",
              background: "var(--op-surface-input)", color: "var(--op-text-primary)",
            }}
          />
          <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
            <button onClick={handleSubmitInput} disabled={!inputValue.trim() || isBusy}
              style={{ padding: "var(--op-space-1) var(--op-space-2)", fontSize: "var(--op-text-xs)", cursor: "pointer" }}>
              Go
            </button>
            <button onClick={handleCancel}
              style={{ padding: "var(--op-space-1) var(--op-space-2)", fontSize: "var(--op-text-xs)", cursor: "pointer" }}>
              X
            </button>
          </div>
        </div>
      )}
      <button onClick={handleClick} disabled={isBusy} style={buttonStyle}>
        {isBusy && <Spinner size="sm" />}
        {label ?? action.label}
      </button>
      {state.text && state.status === "streaming" && (
        <div style={resultStyle}>{state.text}</div>
      )}
      {state.status === "error" && (
        <div style={{ ...resultStyle, color: "var(--op-action-danger)", borderColor: "var(--op-action-danger)" }}>
          {state.error}
        </div>
      )}
    </div>
  );
}
