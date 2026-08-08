/**
 * CommandPalette — triggered by Ctrl+K / Cmd+K (R10)
 * Searches platform actions from all registered modules.
 */
import React, { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useCommandRegistry } from "../contexts/CommandRegistryContext";
import type { CommandDefinition } from "@shared/lib/commandBridge";
import { resolveShortcut } from "@shared/lib/shortcutStorage";
import { recordCommandUsage } from "@shared/lib/commandUsageStorage";
import { trackCommandUsage } from "../services/analytics";

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
}

const SYSTEM_ACTIONS: Record<string, () => void> = {
  "theme:toggle": () => {
    const current = document.documentElement.getAttribute("data-theme");
    const next = current === "night-shift" ? "light" : "night-shift";
    document.documentElement.setAttribute("data-theme", next);
    localStorage.setItem("Opseron-theme", next);
  },
  "screen:lock": () => {
    window.dispatchEvent(new CustomEvent("op:shell:lock"));
  },
  "sidebar:toggle": () => {
    const current = localStorage.getItem("shell:sidebar:visible") !== "false";
    localStorage.setItem("shell:sidebar:visible", String(!current));
    window.dispatchEvent(new CustomEvent("op:shell:sidebar-toggle", { detail: { visible: !current } }));
  },
};

export function CommandPalette({ open, onClose }: CommandPaletteProps) {
  const { t } = useTranslation();
  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();
  const { search, shortcutOverrides } = useCommandRegistry();

  const results = useMemo(() => search(query), [search, query]);

  useEffect(() => {
    if (open) {
      const id = setTimeout(() => { setQuery(""); inputRef.current?.focus(); }, 0);
      return () => clearTimeout(id);
    }
  }, [open]);

  const execute = useCallback((cmd: CommandDefinition) => {
    onClose();
    recordCommandUsage(cmd.id, cmd.label);
    trackCommandUsage(cmd.id, cmd.module);
    if (cmd.id === "_internal:search-global") {
      navigate(`/search?q=${encodeURIComponent(query)}`);
      return;
    }
    if (cmd.category === "system" && cmd.id) {
      SYSTEM_ACTIONS[cmd.id]?.();
      return;
    }
    if (cmd.href) {
      if (cmd.href.startsWith("?")) {
        navigate(window.location.pathname + cmd.href);
      } else {
        navigate(cmd.href);
      }
    }
  }, [navigate, onClose, query]);

  const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelectedIndex((i) => Math.min(i + 1, results.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelectedIndex((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const cmd = results[selectedIndex];
      if (cmd) execute(cmd);
    } else if (e.key === "Escape") {
      onClose();
    }
  }, [results, selectedIndex, execute, onClose]);

  // Group results by category
  const grouped = useMemo(() => {
    const groups: { label: string; commands: CommandDefinition[] }[] = [];
    const order: { key: string; label: string }[] = [
      { key: "navigation", label: t("commandPalette.navigate", "Navigate") },
      { key: "action", label: t("commandPalette.actions", "Actions") },
      { key: "system", label: t("commandPalette.system", "System") },
    ];
    for (const { key, label } of order) {
      const cmds = results.filter((c) => c.category === key);
      if (cmds.length) groups.push({ label, commands: cmds });
    }
    return groups;
  }, [results, t]);

  if (!open) return null;

  return (
    <>
      {/* Backdrop */}
      <div
        style={{
          position: "fixed", inset: 0, background: "rgba(0,0,0,0.4)",
          zIndex: 9998, backdropFilter: "blur(2px)" }}
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Palette panel */}
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t("commandPalette.dialogAria", "Command palette")}
        style={{
          position: "fixed",
          top: "15%",
          left: "50%",
          transform: "translateX(-50%)",
          width: "min(640px, 90vw)",
          background: "var(--op-surface, #fff)",
          border: "1px solid var(--op-border, var(--op-gray-200))",
          borderRadius: "0.75rem",
          boxShadow: "0 20px 60px rgba(0,0,0,0.25)",
          zIndex: 9999,
          overflow: "hidden" }}
      >
        {/* Search input */}
        <div style={{ display: "flex", alignItems: "center", padding: "0.75rem 1rem", borderBottom: "1px solid var(--op-border, var(--op-gray-200))", gap: "0.5rem" }}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ color: "var(--op-muted, var(--op-gray-400))", flexShrink: 0 }} aria-hidden="true">
            <circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" />
          </svg>
          <input
            ref={inputRef}
            type="text"
            placeholder={t("commandPalette.searchPlaceholder", "Search actions, pages, settings...")}
            value={query}
            onChange={(e) => { setQuery(e.target.value); setSelectedIndex(0); }}
            onKeyDown={handleKeyDown}
            style={{
              flex: 1, border: "none", outline: "none",
              background: "transparent",
              fontSize: "1rem",
              color: "var(--op-text, var(--op-brand))" }}
            aria-label={t("commandPalette.searchInputAria", "Search commands")}
            aria-autocomplete="list"
            aria-controls="command-palette-results"
            aria-activedescendant={results[selectedIndex] ? `cmd-${results[selectedIndex].id}` : undefined}
          />
          <kbd style={{ fontSize: "0.75rem", padding: "0.125rem 0.375rem", borderRadius: "0.25rem", border: "1px solid var(--op-border, var(--op-gray-200))", color: "var(--op-muted, var(--op-gray-400))", background: "var(--op-bg, var(--op-bg))" }}>
            Esc
          </kbd>
        </div>

        {/* Results list */}
        <ul
          id="command-palette-results"
          role="listbox"
          aria-label={t("commandPalette.resultsAria", "Command results")}
          style={{ listStyle: "none", margin: 0, padding: "0.375rem 0", maxHeight: "360px", overflowY: "auto" }}
        >
          {results.length === 0 && query.trim() && (
            <li
              role="option"
              aria-selected={false}
              onClick={() => {
                onClose();
                navigate(`/search?q=${encodeURIComponent(query)}`);
              }}
              style={{
                display: "flex",
                alignItems: "center",
                gap: "0.75rem",
                padding: "0.625rem 1rem",
                cursor: "pointer",
                transition: "background 0.1s",
              }}
              onMouseEnter={(e) => { e.currentTarget.style.background = "var(--op-bg-hover, var(--op-gray-100))"; }}
              onMouseLeave={(e) => { e.currentTarget.style.background = "transparent"; }}
            >
              <span style={{
                width: "1.75rem", height: "1.75rem",
                borderRadius: "0.375rem",
                background: "var(--op-bg, var(--op-bg))",
                border: "1px solid var(--op-border, var(--op-gray-200))",
                display: "flex", alignItems: "center", justifyContent: "center",
                flexShrink: 0,
                fontSize: "0.75rem",
                color: "var(--op-muted, var(--op-muted))" }}>
                <CmdGlyph><circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" /></CmdGlyph>
              </span>
              <span style={{ flex: 1, fontSize: "0.875rem", color: "var(--op-text, var(--op-brand))" }}>
                {t("commandPalette.searchFor", { query })}
              </span>
            </li>
          )}
          {results.length === 0 && !query.trim() && (
            <li style={{ padding: "1.5rem", textAlign: "center", color: "var(--op-muted, var(--op-gray-400))", fontSize: "0.875rem" }}>
              {t("commandPalette.noResults", "No commands found")}
            </li>
          )}
          {grouped.map((group, gi) => (
            <li key={group.label} role="presentation">
              {gi > 0 && <div style={{ borderTop: "1px solid var(--op-border, var(--op-gray-200))", margin: "0.25rem 0" }} />}
              <div style={{ padding: "0.375rem 1rem", fontSize: "0.6875rem", fontWeight: 700, color: "var(--op-muted, var(--op-gray-400))", textTransform: "uppercase", letterSpacing: "0.08em" }}>
                {group.label}
              </div>
              {group.commands.map((cmd) => {
                const absIdx = results.indexOf(cmd);
                return (
                  <li
                    key={cmd.id}
                    id={`cmd-${cmd.id}`}
                    role="option"
                    aria-selected={absIdx === selectedIndex}
                    onClick={() => execute(cmd)}
                    onMouseEnter={() => setSelectedIndex(absIdx)}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "0.75rem",
                      padding: "0.625rem 1rem",
                      cursor: "pointer",
                      background: absIdx === selectedIndex ? "var(--op-bg-hover, var(--op-gray-100))" : "transparent",
                      transition: "background 0.1s" }}
                  >
                    <span style={{
                      width: "1.75rem", height: "1.75rem",
                      borderRadius: "0.375rem",
                      background: "var(--op-bg, var(--op-bg))",
                      border: "1px solid var(--op-border, var(--op-gray-200))",
                      display: "flex", alignItems: "center", justifyContent: "center",
                      flexShrink: 0,
                      fontSize: "0.75rem",
                      color: "var(--op-muted, var(--op-muted))" }}>
                      {getCommandIcon(cmd.icon)}
                    </span>
                    <span style={{ flex: 1, fontSize: "0.875rem", color: "var(--op-text, var(--op-brand))" }}>
                      {cmd.label}
                    </span>
                    {(() => {
                      const shortcut = resolveShortcut(cmd, shortcutOverrides);
                      const isOverridden = Boolean(shortcut && shortcutOverrides[cmd.id]);
                      return shortcut ? (
                        <kbd style={{
                          fontSize: "0.7rem",
                          padding: "0.1rem 0.3rem",
                          borderRadius: "0.2rem",
                          border: `1px solid ${isOverridden ? "var(--op-accent)" : "var(--op-border, var(--op-gray-200))"}`,
                          color: isOverridden ? "var(--op-accent)" : "var(--op-muted, var(--op-gray-400))",
                          background: "var(--op-bg, var(--op-bg))",
                        }}>
                          {shortcut}
                        </kbd>
                      ) : null;
                    })()}
                    {cmd.module && !cmd.shortcut && (
                      <span style={{ fontSize: "0.75rem", color: "var(--op-muted, var(--op-gray-400))", textTransform: "capitalize" }}>
                        {cmd.module}
                      </span>
                    )}
                  </li>
                );
              })}
            </li>
          ))}
        </ul>

        {/* Footer hint */}
        <div style={{ padding: "0.5rem 1rem", borderTop: "1px solid var(--op-border, var(--op-gray-200))", display: "flex", gap: "1rem", fontSize: "0.75rem", color: "var(--op-muted, var(--op-gray-400))" }}>
          <span><kbd style={{ padding: "0.1rem 0.3rem", borderRadius: "0.2rem", border: "1px solid currentColor" }}>↑↓</kbd> {t("commandPalette.navigate", "navigate")}</span>
          <span><kbd style={{ padding: "0.1rem 0.3rem", borderRadius: "0.2rem", border: "1px solid currentColor" }}>↵</kbd> {t("commandPalette.open", "open")}</span>
          <span><kbd style={{ padding: "0.1rem 0.3rem", borderRadius: "0.2rem", border: "1px solid currentColor" }}>Esc</kbd> {t("commandPalette.close", "close")}</span>
        </div>
      </div>
    </>
  );
}

function CmdGlyph({ children }: { children: React.ReactNode }) {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {children}
    </svg>
  );
}

function getCommandIcon(icon?: string): React.ReactNode {
  const i = icon ?? "";
  const m: Record<string, React.ReactNode> = {
    users: <CmdGlyph><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></CmdGlyph>,
    user: <CmdGlyph><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></CmdGlyph>,
    plus: <CmdGlyph><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></CmdGlyph>,
    kanban: <CmdGlyph><rect x="3" y="3" width="7" height="9"/><rect x="14" y="3" width="7" height="5"/><rect x="14" y="12" width="7" height="9"/><rect x="3" y="16" width="7" height="5"/></CmdGlyph>,
    brain: <CmdGlyph><path d="M12 5a3 3 0 1 0-5.997.125 4 4 0 0 0-2.526 5.77 4 4 0 0 0 .556 6.588A4 4 0 1 0 12 18Z"/><path d="M12 5a3 3 0 1 1 5.997.125 4 4 0 0 1 2.526 5.77 4 4 0 0 1-.556 6.588A4 4 0 1 1 12 18Z"/><path d="M15 13a4.5 4.5 0 0 1-3-4 4.5 4.5 0 0 1-3 4"/><path d="M12 18v4"/></CmdGlyph>,
    dollar: <CmdGlyph><line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></CmdGlyph>,
    file: <CmdGlyph><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></CmdGlyph>,
    chart: <CmdGlyph><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></CmdGlyph>,
    money: <CmdGlyph><rect x="2" y="5" width="20" height="14" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/></CmdGlyph>,
    calendar: <CmdGlyph><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></CmdGlyph>,
    folder: <CmdGlyph><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></CmdGlyph>,
    gantt: <CmdGlyph><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></CmdGlyph>,
    clock: <CmdGlyph><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></CmdGlyph>,
    ticket: <CmdGlyph><path d="M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v2z"/></CmdGlyph>,
    alert: <CmdGlyph><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></CmdGlyph>,
    globe: <CmdGlyph><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></CmdGlyph>,
    cart: <CmdGlyph><circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/><path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"/></CmdGlyph>,
    box: <CmdGlyph><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/></CmdGlyph>,
    layers: <CmdGlyph><polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/></CmdGlyph>,
    check: <CmdGlyph><polyline points="20 6 9 17 4 12"/></CmdGlyph>,
    wrench: <CmdGlyph><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.8-3.8a6 6 0 0 1-8 8l-6.9 6.9a2 2 0 1 1-2.8-2.8l6.9-6.9a6 6 0 0 1 8-8z"/></CmdGlyph>,
    shopping: <CmdGlyph><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/></CmdGlyph>,
    book: <CmdGlyph><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></CmdGlyph>,
    tag: <CmdGlyph><path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/><line x1="7" y1="7" x2="7.01" y2="7"/></CmdGlyph>,
    search: <CmdGlyph><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></CmdGlyph>,
    edit: <CmdGlyph><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></CmdGlyph>,
    pen: <CmdGlyph><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></CmdGlyph>,
    star: <CmdGlyph><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></CmdGlyph>,
    upload: <CmdGlyph><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></CmdGlyph>,
    map: <CmdGlyph><polygon points="1 6 1 22 8 18 16 22 23 18 23 2 16 6 8 2 1 6"/><line x1="8" y1="2" x2="8" y2="18"/><line x1="16" y1="6" x2="16" y2="22"/></CmdGlyph>,
    building: <CmdGlyph><path d="M3 21h18"/><path d="M5 21V7l8-4v18"/><path d="M19 21V11l-6-4"/></CmdGlyph>,
    briefcase: <CmdGlyph><rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2"/></CmdGlyph>,
    list: <CmdGlyph><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></CmdGlyph>,
    percent: <CmdGlyph><line x1="19" y1="5" x2="5" y2="19"/><circle cx="6.5" cy="6.5" r="2.5"/><circle cx="17.5" cy="17.5" r="2.5"/></CmdGlyph>,
    credit: <CmdGlyph><rect x="2" y="5" width="20" height="14" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/></CmdGlyph>,
    receipt: <CmdGlyph><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></CmdGlyph>,
    target: <CmdGlyph><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/></CmdGlyph>,
    undo: <CmdGlyph><path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13"/></CmdGlyph>,
    truck: <CmdGlyph><rect x="1" y="3" width="15" height="13"/><polygon points="16 8 20 8 23 11 23 16 16 16 16 8"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/></CmdGlyph>,
    mail: <CmdGlyph><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/><polyline points="22,6 12,13 2,6"/></CmdGlyph>,
    play: <CmdGlyph><polygon points="5 3 19 12 5 21 5 3"/></CmdGlyph>,
    gear: <CmdGlyph><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></CmdGlyph>,
    palette: <CmdGlyph><circle cx="13.5" cy="6.5" r=".5"/><circle cx="17.5" cy="10.5" r=".5"/><circle cx="8.5" cy="7.5" r=".5"/><circle cx="6.5" cy="12.5" r=".5"/><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2z"/></CmdGlyph>,
    lock: <CmdGlyph><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></CmdGlyph>,
    bell: <CmdGlyph><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></CmdGlyph>,
    keyboard: <CmdGlyph><rect x="2" y="4" width="20" height="16" rx="2"/><path d="M6 8h.01M10 8h.01M14 8h.01M18 8h.01M8 12h.01M12 12h.01M16 12h.01M7 16h10"/></CmdGlyph>,
    flow: <CmdGlyph><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/><line x1="7" y1="12" x2="10" y2="12"/><line x1="14" y1="12" x2="17" y2="12"/></CmdGlyph>,
    arrow: <CmdGlyph><line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/></CmdGlyph> };
  return m[i] ?? <CmdGlyph><circle cx="12" cy="12" r="2"/></CmdGlyph>;
}

function normalizeShortcut(e: KeyboardEvent): string {
  const parts: string[] = [];
  if (e.ctrlKey || e.metaKey) parts.push("Ctrl");
  if (e.altKey) parts.push("Alt");
  if (e.shiftKey) parts.push("Shift");
  const key = e.key === "\\" ? "\\" : e.key.length === 1 ? e.key.toUpperCase() : e.key;
  if (key !== "Control" && key !== "Shift" && key !== "Alt" && key !== "Meta") {
    parts.push(key);
  }
  return parts.join("+");
}

/**
 * Hook to wire up Ctrl+K / Cmd+K and registered command shortcuts.
 */
export function useCommandPalette() {
  const [open, setOpen] = useState(false);
  const { getByShortcut } = useCommandRegistry();

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "k") {
        e.preventDefault();
        setOpen((prev) => !prev);
        return;
      }
      const shortcut = normalizeShortcut(e);
      if (!shortcut) return;
      const cmd = getByShortcut(shortcut);
      if (cmd) {
        e.preventDefault();
        const isSystem = (cmd.id && cmd.id.startsWith("theme:")) || cmd.id?.startsWith("screen:") || cmd.id?.startsWith("sidebar:");
        if (isSystem) {
          const action = SYSTEM_ACTIONS[cmd.id!];
          if (action) action();
        } else if (cmd.href) {
          window.location.href = cmd.href;
        } else {
          window.dispatchEvent(new CustomEvent("op:command:shortcut", { detail: cmd }));
        }
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [getByShortcut]);

  return { open, setOpen };
}
