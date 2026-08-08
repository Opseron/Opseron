/**
 * KeyboardShortcutsPanel — displays top 10 keyboard shortcuts for a module (R10).
 * Triggered by pressing "?" or via a help button.
 */
import React, { useEffect } from "react";
import { Keyboard } from "lucide-react";

export interface KeyboardShortcut {
  keys: string[];   // e.g. ["Ctrl", "K"] or ["?"]
  description: string;
}

export interface KeyboardShortcutsPanelProps {
  open: boolean;
  onClose: () => void;
  moduleName: string;
  shortcuts: KeyboardShortcut[];
}

export function KeyboardShortcutsPanel({ open, onClose, moduleName, shortcuts }: KeyboardShortcutsPanelProps) {
  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <>
      <div
        style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.35)", zIndex: 8998, backdropFilter: "blur(2px)" }}
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`${moduleName} keyboard shortcuts`}
        style={{
          position: "fixed",
          top: "50%",
          left: "50%",
          transform: "translate(-50%, -50%)",
          width: "min(480px, 90vw)",
          background: "var(--op-surface, #fff)",
          border: "1px solid var(--op-border, #e2e8f0)",
          borderRadius: "0.75rem",
          boxShadow: "0 16px 48px rgba(0,0,0,0.2)",
          zIndex: 8999,
          overflow: "hidden" }}
      >
        <div style={{ padding: "1rem 1.25rem", borderBottom: "1px solid var(--op-border, #e2e8f0)", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <h2 style={{ margin: 0, fontSize: "1rem", fontWeight: 600, color: "var(--op-text, var(--op-brand))" }}>
            <Keyboard size={16} /> {moduleName} Keyboard Shortcuts
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close shortcuts panel"
            style={{ background: "none", border: "none", cursor: "pointer", fontSize: "1.25rem", color: "var(--op-muted, #64748b)", lineHeight: 1 }}
          >
            ×
          </button>
        </div>
        <ul style={{ listStyle: "none", margin: 0, padding: "0.5rem 0" }}>
          {shortcuts.map((shortcut, idx) => (
            <li
              key={idx}
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                padding: "0.625rem 1.25rem",
                borderBottom: idx < shortcuts.length - 1 ? "1px solid var(--op-border, #f1f5f9)" : "none" }}
            >
              <span style={{ fontSize: "0.875rem", color: "var(--op-text, var(--op-brand))" }}>
                {shortcut.description}
              </span>
              <span style={{ display: "flex", gap: "0.25rem", alignItems: "center" }}>
                {shortcut.keys.map((key, ki) => (
                  <React.Fragment key={ki}>
                    {ki > 0 && <span style={{ fontSize: "0.75rem", color: "var(--op-muted, var(--op-muted))" }}>+</span>}
                    <kbd style={{
                      padding: "0.2rem 0.5rem",
                      borderRadius: "0.3rem",
                      border: "1px solid var(--op-border, #e2e8f0)",
                      background: "var(--op-bg, #f8fafc)",
                      fontSize: "0.75rem",
                      fontFamily: "monospace",
                      color: "var(--op-text, var(--op-brand))",
                      boxShadow: "0 1px 2px rgba(0,0,0,0.08)" }}>
                      {key}
                    </kbd>
                  </React.Fragment>
                ))}
              </span>
            </li>
          ))}
        </ul>
        <div style={{ padding: "0.75rem 1.25rem", borderTop: "1px solid var(--op-border, #e2e8f0)", fontSize: "0.75rem", color: "var(--op-muted, var(--op-muted))", textAlign: "center" }}>
          Press <kbd style={{ padding: "0.1rem 0.3rem", borderRadius: "0.2rem", border: "1px solid currentColor" }}>?</kbd> to toggle this panel
        </div>
      </div>
    </>
  );
}

/**
 * Hook to wire up "?" key to open/close the shortcuts panel.
 */
export function useKeyboardShortcutsPanel() {
  const [open, setOpen] = React.useState(false);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      // Only trigger when not in an input/textarea
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key === "?") {
        e.preventDefault();
        setOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  return { open, setOpen };
}