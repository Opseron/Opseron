import React, { useState, useCallback, useEffect, useRef } from "react";

type ItemType = "quickAction" | "plugin";

interface ItemForm {
  label: string;
  icon: string;
  route: string;
  name?: string;
  entryPoint?: string;
}

interface SidebarCrudModalProps {
  type: ItemType;
  mode: "create" | "edit";
  initial?: Partial<ItemForm>;
  onConfirm: (data: ItemForm) => void;
  onClose: () => void;
}

export function SidebarCrudModal({ type, mode, initial, onConfirm, onClose }: SidebarCrudModalProps) {
  const [form, setForm] = useState<ItemForm>({
    label: initial?.label ?? "",
    icon: initial?.icon ?? "list",
    route: initial?.route ?? "/",
    name: initial?.name ?? "",
    entryPoint: initial?.entryPoint ?? "",
  });
  const overlayRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [onClose]);

  const handleSubmit = useCallback(() => {
    if (type === "quickAction") {
      if (!form.label.trim() || !form.route.trim()) return;
    } else {
      if (!form.name?.trim() || !form.entryPoint?.trim()) return;
    }
    onConfirm(form);
  }, [form, type, onConfirm]);

  const inputStyle: React.CSSProperties = {
    width: "100%", padding: "8px 12px", fontSize: 14,
    border: "1px solid var(--op-border, #e2e8f0)", borderRadius: 6,
    background: "var(--op-surface, #fff)", color: "var(--op-text-primary, #0f172a)",
    outline: "none", boxSizing: "border-box",
  };

  const labelStyle: React.CSSProperties = {
    display: "block", fontSize: 12, fontWeight: 600,
    color: "var(--op-text-secondary, #475569)", marginBottom: 4,
  };

  const title = mode === "create"
    ? (type === "quickAction" ? "Add Quick Action" : "Add Plugin")
    : (type === "quickAction" ? "Edit Quick Action" : "Edit Plugin");

  return (
    <div
      ref={overlayRef}
      onClick={(e) => { if (e.target === overlayRef.current) onClose(); }}
      style={{
        position: "fixed", inset: 0, zIndex: 10001,
        background: "rgba(0,0,0,0.4)", backdropFilter: "blur(2px)",
        display: "flex", alignItems: "center", justifyContent: "center",
      }}
      role="dialog" aria-modal="true" aria-label={title}
    >
      <div style={{
        background: "var(--op-surface, #fff)", borderRadius: 12,
        border: "1px solid var(--op-border, #e2e8f0)",
        boxShadow: "0 20px 60px rgba(0,0,0,0.25)",
        width: "min(420px, 90vw)", padding: "24px",
        display: "flex", flexDirection: "column", gap: 16,
      }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <h3 style={{ margin: 0, fontSize: 16, fontWeight: 600, color: "var(--op-text-primary, #0f172a)" }}>{title}</h3>
          <button onClick={onClose} style={{ background: "none", border: "none", cursor: "pointer", fontSize: 18, color: "var(--op-text-tertiary, #64748b)", padding: 4 }} aria-label="Close">&times;</button>
        </div>

        {type === "quickAction" ? (
          <>
            <div>
              <label style={labelStyle}>Label</label>
              <input style={inputStyle} value={form.label} onChange={(e) => setForm((f) => ({ ...f, label: e.target.value }))} placeholder="e.g. New Lead" autoFocus />
            </div>
            <div>
              <label style={labelStyle}>Route</label>
              <input style={inputStyle} value={form.route} onChange={(e) => setForm((f) => ({ ...f, route: e.target.value }))} placeholder="e.g. /leads/new" />
            </div>
            <div>
              <label style={labelStyle}>Icon</label>
              <select style={inputStyle} value={form.icon} onChange={(e) => setForm((f) => ({ ...f, icon: e.target.value }))}>
                {["pipeline", "accounts", "contacts", "import", "scoring", "billing", "dashboard", "list", "document", "reports"].map((id) => (
                  <option key={id} value={id}>{id}</option>
                ))}
              </select>
            </div>
          </>
        ) : (
          <>
            <div>
              <label style={labelStyle}>Plugin Name</label>
              <input style={inputStyle} value={form.name ?? ""} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} placeholder="e.g. My Plugin" autoFocus />
            </div>
            <div>
              <label style={labelStyle}>Entry Point URL</label>
              <input style={inputStyle} value={form.entryPoint ?? ""} onChange={(e) => setForm((f) => ({ ...f, entryPoint: e.target.value }))} placeholder="https://..." />
            </div>
          </>
        )}

        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 4 }}>
          <button
            onClick={onClose}
            style={{
              padding: "8px 16px", fontSize: 14, fontWeight: 500,
              border: "1px solid var(--op-border, #e2e8f0)", borderRadius: 6,
              background: "var(--op-surface, #fff)", color: "var(--op-text-primary, #0f172a)",
              cursor: "pointer",
            }}
          >
            Cancel
          </button>
          <button
            onClick={handleSubmit}
            style={{
              padding: "8px 16px", fontSize: 14, fontWeight: 600,
              border: "none", borderRadius: 6,
              background: "var(--op-accent, #0ea5a4)", color: "#fff",
              cursor: "pointer",
            }}
          >
            {mode === "create" ? "Add" : "Save"}
          </button>
        </div>
      </div>
    </div>
  );
}
