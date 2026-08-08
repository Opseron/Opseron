import React, { useState, useEffect, useCallback } from "react";
import { usePermissions } from "../../hooks/usePermissions";
import { Check, X } from "lucide-react";

const TOGGLE_SHORTCUT = "Ctrl+Shift+P";

interface PermissionCheckResult {
  action: string;
  module?: string;
  result: boolean;
}

export function PermissionDebugOverlay() {
  const { can, user } = usePermissions();
  const [visible, setVisible] = useState(false);
  const [testAction, setTestAction] = useState("");
  const [testModule, setTestModule] = useState("");
  const [testResult, setTestResult] = useState<PermissionCheckResult | null>(null);
  const [liveChecks, setLiveChecks] = useState<PermissionCheckResult[]>([]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.shiftKey && e.key === "P") {
        e.preventDefault();
        setVisible((v) => !v);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  // Collect all [data-permission] elements on the current page
  useEffect(() => {
    if (!visible) return;

    const collect = () => {
      const elements = document.querySelectorAll("[data-permission]");
      const checks: PermissionCheckResult[] = [];
      elements.forEach((el) => {
        const action = el.getAttribute("data-permission") ?? "";
        const mod = el.getAttribute("data-permission-module") ?? undefined;
        const result = can(action, mod ? { module: mod } : undefined);
        checks.push({ action, module: mod, result });
      });
      setLiveChecks(checks);
    };

    collect();
    // Re-collect on mutation (dynamic content)
    const observer = new MutationObserver(collect);
    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [visible, can]);

  const handleTest = useCallback(() => {
    if (!testAction.trim()) return;
    const result = can(testAction.trim(), testModule.trim() ? { module: testModule.trim() } : undefined);
    setTestResult({ action: testAction.trim(), module: testModule.trim() || undefined, result });
  }, [testAction, testModule, can]);

  const dismiss = useCallback(() => setVisible(false), []);

  if (!visible) return null;

  const overlayStyle: React.CSSProperties = {
    position: "fixed",
    top: 0,
    right: 0,
    bottom: 0,
    width: 380,
    background: "var(--op-surface, #fff)",
    borderLeft: "1px solid var(--op-border, #e2e8f0)",
    boxShadow: "-4px 0 24px rgba(0,0,0,0.12)",
    zIndex: 10000,
    display: "flex",
    flexDirection: "column",
    fontSize: "var(--op-text-sm, 0.875rem)",
    color: "var(--op-text-primary, #0f172a)",
    overflow: "hidden",
  };

  const headerStyle: React.CSSProperties = {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    padding: "var(--op-space-3, 12px)",
    borderBottom: "1px solid var(--op-border, #e2e8f0)",
    fontWeight: 600,
  };

  const sectionStyle: React.CSSProperties = {
    padding: "var(--op-space-2, 8px) var(--op-space-3, 12px)",
    borderBottom: "1px solid var(--op-border, #e2e8f0)",
  };

  const sectionTitleStyle: React.CSSProperties = {
    fontSize: "var(--op-text-xs, 0.75rem)",
    fontWeight: 700,
    textTransform: "uppercase",
    letterSpacing: "0.05em",
    color: "var(--op-text-tertiary, #64748b)",
    marginBottom: "var(--op-space-1, 4px)",
  };

  const tagStyle: React.CSSProperties = {
    display: "inline-block",
    padding: "1px 6px",
    borderRadius: 3,
    fontSize: "var(--op-text-xs, 0.75rem)",
    fontFamily: "monospace",
    margin: "1px 2px",
  };

  const passStyle: React.CSSProperties = { ...tagStyle, background: "var(--op-success-bg)", color: "var(--op-success)" };
  const failStyle: React.CSSProperties = { ...tagStyle, background: "var(--op-danger-bg)", color: "var(--op-danger)" };

  const inputStyle: React.CSSProperties = {
    padding: "4px 8px",
    fontSize: "var(--op-text-sm, 0.875rem)",
    border: "1px solid var(--op-border, #e2e8f0)",
    borderRadius: 4,
    background: "var(--op-bg, #f8fafc)",
    color: "var(--op-text-primary, #0f172a)",
    width: "100%",
    boxSizing: "border-box",
  };

  const buttonStyle: React.CSSProperties = {
    padding: "4px 12px",
    fontSize: "var(--op-text-sm, 0.875rem)",
    border: "none",
    borderRadius: 4,
    background: "var(--op-accent, #0ea5a4)",
    color: "#fff",
    cursor: "pointer",
  };

  return (
    <div style={overlayStyle} role="dialog" aria-label="Permission Debug Overlay">
      <div style={headerStyle}>
        <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
          Permissions Debug
        </span>
        <button onClick={dismiss} style={{ background: "none", border: "none", cursor: "pointer", fontSize: "var(--op-text-lg, 1.25rem)", color: "var(--op-text-tertiary, #64748b)", padding: "0 4px" }} aria-label="Close debug overlay">&times;</button>
      </div>

      <div style={{ flex: 1, overflowY: "auto" }}>
        {/* Current user info */}
        <div style={sectionStyle}>
          <div style={sectionTitleStyle}>Current User</div>
          <div style={{ display: "flex", flexDirection: "column", gap: "2px" }}>
            <div><strong>Role:</strong> {user?.role ?? <span style={{ color: "var(--op-text-tertiary)" }}>null</span>}</div>
            <div><strong>Module Roles:</strong></div>
            {user?.moduleRoles && Object.keys(user.moduleRoles).length > 0 ? (
              <div style={{ display: "flex", flexWrap: "wrap", gap: 2 }}>
                {Object.entries(user.moduleRoles).map(([mod, role]) => (
                  <span key={mod} style={tagStyle}>{mod}: {role}</span>
                ))}
              </div>
            ) : (
              <span style={{ color: "var(--op-text-tertiary)" }}>none</span>
            )}
          </div>
        </div>

        {/* Permission list */}
        <div style={sectionStyle}>
          <div style={sectionTitleStyle}>Permissions ({user?.permissions?.length ?? 0})</div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 2, maxHeight: 120, overflowY: "auto" }}>
            {user?.permissions?.length ? user.permissions.map((p) => (
              <span key={p} style={tagStyle}>{p}</span>
            )) : <span style={{ color: "var(--op-text-tertiary)" }}>no permissions</span>}
          </div>
        </div>

        {/* Test permission */}
        <div style={sectionStyle}>
          <div style={sectionTitleStyle}>Test Permission</div>
          <div style={{ display: "flex", flexDirection: "column", gap: "var(--op-space-1, 4px)" }}>
            <input
              style={inputStyle}
              placeholder="e.g. crm:write"
              value={testAction}
              onChange={(e) => setTestAction(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") handleTest(); }}
              aria-label="Permission action to test"
            />
            <input
              style={inputStyle}
              placeholder="Module (optional)"
              value={testModule}
              onChange={(e) => setTestModule(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") handleTest(); }}
              aria-label="Module context"
            />
            <button style={buttonStyle} onClick={handleTest}>Check</button>
            {testResult && (
              <div style={{ marginTop: 4 }}>
                <span style={testResult.result ? passStyle : failStyle}>
                  {testResult.action}{testResult.module ? ` (${testResult.module})` : ""}: {testResult.result ? "ALLOWED" : "DENIED"}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Live checks on page */}
        {liveChecks.length > 0 && (
          <div style={sectionStyle}>
            <div style={sectionTitleStyle}>Page Permission Checks ({liveChecks.length})</div>
            <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
              {liveChecks.map((c, i) => (
                <div key={i} style={{ display: "flex", alignItems: "center", gap: 4 }}>
                  <span style={c.result ? passStyle : failStyle}>
                    {c.result ? <Check size={12} /> : <X size={12} />}
                  </span>
                  <span style={{ fontFamily: "monospace", fontSize: "var(--op-text-xs, 0.75rem)" }}>
                    {c.action}{c.module ? ` (${c.module})` : ""}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <div style={{ padding: "var(--op-space-2, 8px) var(--op-space-3, 12px)", borderTop: "1px solid var(--op-border, #e2e8f0)", fontSize: "var(--op-text-xs, 0.75rem)", color: "var(--op-text-tertiary, #64748b)" }}>
        Toggle: {TOGGLE_SHORTCUT}
      </div>
    </div>
  );
}
