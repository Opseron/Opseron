import React, { useState, useCallback, useMemo } from "react";
import { useCommandRegistry } from "../contexts/CommandRegistryContext";
import { usePermissions } from "@shared/hooks/usePermissions";
import {
  loadAllShortcutOverrides,
  saveShortcutOverride,
  resolveShortcut,
  clearShortcutOverrides,
} from "@shared/lib/shortcutStorage";
import type { CommandDefinition } from "@shared/lib/commandBridge";

export function ShortcutCustomizer() {
  const { commands } = useCommandRegistry();
  const { can } = usePermissions();
  const [overrides, setOverrides] = useState<Record<string, string>>(() => loadAllShortcutOverrides());
  const [editingId, setEditingId] = useState<string | null>(null);
  const [captured, setCaptured] = useState("");

  const visibleCommands = useMemo(
    () => commands.filter((c: CommandDefinition) => !c.requiredPermission || can(c.requiredPermission)),
    [commands, can],
  );

  const grouped = useMemo(() => {
    const g: Record<string, CommandDefinition[]> = {};
    for (const cmd of visibleCommands) {
      const cat = cmd.category ?? "action";
      if (!g[cat]) g[cat] = [];
      g[cat].push(cmd);
    }
    return g;
  }, [visibleCommands]);

  const handleCapture = useCallback(
    (commandId: string) => {
      setEditingId(commandId);
      setCaptured("");
    },
    [],
  );

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();

      const parts: string[] = [];
      // Use a neutral modifier order for display consistency
      if (e.ctrlKey) parts.push("Ctrl");
      if (e.metaKey) parts.push("Cmd");
      if (e.altKey) parts.push("Alt");
      if (e.shiftKey) parts.push("Shift");

      // Ignore modifier-only presses
      if (["Control", "Meta", "Alt", "Shift"].includes(e.key)) return;

      // Map special key names to display-friendly versions
      const keyMap: Record<string, string> = {
        " ": "Space",
        "ArrowUp": "Up",
        "ArrowDown": "Down",
        "ArrowLeft": "Left",
        "ArrowRight": "Right",
        "Escape": "Esc",
        "Delete": "Del",
      };
      parts.push(keyMap[e.key] ?? (e.key.length === 1 ? e.key.toUpperCase() : e.key));

      const shortcut = parts.join("+");
      setCaptured(shortcut);
    },
    [],
  );

  const handleSave = useCallback(
    (commandId: string) => {
      if (captured) {
        saveShortcutOverride(commandId, captured);
        setOverrides((prev) => ({ ...prev, [commandId]: captured }));
      } else {
        saveShortcutOverride(commandId, null);
        setOverrides((prev) => {
          const next = { ...prev };
          delete next[commandId];
          return next;
        });
      }
      setEditingId(null);
      setCaptured("");
    },
    [captured],
  );

  const handleReset = useCallback(() => {
    clearShortcutOverrides();
    setOverrides({});
  }, []);

  const handleCancel = useCallback(() => {
    setEditingId(null);
    setCaptured("");
  }, []);

  const containerStyle: React.CSSProperties = {
    display: "flex",
    flexDirection: "column",
    gap: "var(--op-space-3)",
  };

  const headerStyle: React.CSSProperties = {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    paddingBottom: "var(--op-space-2)",
    borderBottom: "1px solid var(--op-border)",
  };

  const titleStyle: React.CSSProperties = {
    fontSize: "var(--op-text-lg)",
    fontWeight: 600,
    color: "var(--op-text-primary)",
  };

  const resetBtnStyle: React.CSSProperties = {
    padding: "var(--op-space-1) var(--op-space-3)",
    fontSize: "var(--op-text-sm)",
    border: "1px solid var(--op-border)",
    borderRadius: 4,
    background: "var(--op-surface)",
    color: "var(--op-text-danger, #e53e3e)",
    cursor: "pointer",
  };

  const categoryStyle: React.CSSProperties = {
    display: "flex",
    flexDirection: "column",
    gap: "var(--op-space-1)",
  };

  const catLabelStyle: React.CSSProperties = {
    fontSize: "var(--op-text-xs)",
    fontWeight: 600,
    textTransform: "uppercase",
    letterSpacing: "0.05em",
    color: "var(--op-text-tertiary)",
    padding: "var(--op-space-1) 0",
  };

  const rowStyle: React.CSSProperties = {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    padding: "var(--op-space-1) var(--op-space-2)",
    borderRadius: 4,
    gap: "var(--op-space-2)",
  };

  const cmdLabelStyle: React.CSSProperties = {
    fontSize: "var(--op-text-sm)",
    color: "var(--op-text-primary)",
    flex: 1,
  };

  const shortcutBoxStyle: React.CSSProperties = {
    padding: "2px 8px",
    fontSize: "var(--op-text-xs)",
    fontFamily: "monospace",
    background: "var(--op-surface-raised, var(--op-surface))",
    border: "1px solid var(--op-border)",
    borderRadius: 4,
    color: "var(--op-text-secondary)",
    minWidth: 80,
    textAlign: "center",
    cursor: "pointer",
  };

  const captureInputStyle: React.CSSProperties = {
    padding: "2px 8px",
    fontSize: "var(--op-text-xs)",
    fontFamily: "monospace",
    border: "2px solid var(--op-accent)",
    borderRadius: 4,
    background: "var(--op-surface)",
    color: "var(--op-text-primary)",
    minWidth: 80,
    textAlign: "center",
    outline: "none",
  };

  const actionRowStyle: React.CSSProperties = {
    display: "flex",
    gap: "var(--op-space-1)",
  };

  const btnStyle: React.CSSProperties = {
    padding: "2px 8px",
    fontSize: "var(--op-text-xs)",
    border: "1px solid var(--op-border)",
    borderRadius: 4,
    background: "var(--op-surface)",
    color: "var(--op-text-primary)",
    cursor: "pointer",
  };

  return (
    <div style={containerStyle}>
      <div style={headerStyle}>
        <span style={titleStyle}>Keyboard Shortcuts</span>
        <button style={resetBtnStyle} onClick={handleReset}>
          Reset All
        </button>
      </div>

      {Object.entries(grouped).map(([category, cmds]) => (
        <div key={category} style={categoryStyle}>
          <div style={catLabelStyle}>{category}</div>
          {cmds.map((cmd) => {
            const shortcut = resolveShortcut(cmd, overrides);
            const isEditing = editingId === cmd.id;

            return (
              <div key={cmd.id} style={rowStyle}>
                <span style={cmdLabelStyle}>
                  {cmd.label}
                  {cmd.description && (
                    <span style={{ fontSize: "var(--op-text-xs)", color: "var(--op-text-tertiary)", marginLeft: 8 }}>
                      {cmd.description}
                    </span>
                  )}
                </span>
                <div style={actionRowStyle}>
                  {isEditing ? (
                    <>
                      <input
                        style={captureInputStyle}
                        onKeyDown={handleKeyDown}
                        value={captured}
                        readOnly
                        placeholder="Press keys..."
                        autoFocus
                        aria-label="Capture shortcut"
                      />
                      <button
                        style={{ ...btnStyle, background: "var(--op-accent)", color: "#fff", border: "none" }}
                        onClick={() => handleSave(cmd.id)}
                        disabled={!captured}
                      >
                        Save
                      </button>
                      <button style={btnStyle} onClick={handleCancel}>
                        Cancel
                      </button>
                    </>
                  ) : (
                    <>
                      <span
                        style={{
                          ...shortcutBoxStyle,
                          borderColor: overrides[cmd.id] ? "var(--op-accent)" : "var(--op-border)",
                        }}
                        onClick={() => handleCapture(cmd.id)}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => { if (e.key === "Enter") handleCapture(cmd.id); }}
                        aria-label={`Set shortcut for ${cmd.label}`}
                      >
                        {shortcut ?? <span style={{ opacity: 0.4 }}>—</span>}
                      </span>
                      {overrides[cmd.id] && (
                        <button
                          style={btnStyle}
                          onClick={() => {
                            saveShortcutOverride(cmd.id, null);
                            setOverrides((prev) => {
                              const next = { ...prev };
                              delete next[cmd.id];
                              return next;
                            });
                          }}
                          aria-label={`Remove override for ${cmd.label}`}
                        >
                          &times;
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ))}

      {visibleCommands.length === 0 && (
        <div style={{ padding: "var(--op-space-4)", textAlign: "center", color: "var(--op-text-tertiary)" }}>
          No commands available.
        </div>
      )}
    </div>
  );
}
