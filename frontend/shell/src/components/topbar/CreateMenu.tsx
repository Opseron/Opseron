import React, { useState, useEffect, useRef, useCallback } from "react";
import { useTranslation } from "react-i18next";
import { useLocation } from "react-router-dom";
import api from "@shared/lib/apiClient";
import type { AuthUser } from "@shared/contexts/AuthContext";
import { X } from "lucide-react";

// ── Design tokens ─────────────────────────────────────────────────────────────
const C = {
  navy:   "var(--op-text)",
  brand:  "var(--op-accent)",
  white:  "var(--op-white)",
  border: "var(--op-border)",
  bg:     "var(--op-bg)",
  muted:  "var(--op-muted)" };

// ── Types ─────────────────────────────────────────────────────────────────────
export interface CreateAction {
  id: string;
  label: string;
  entityType: string;
  requiredPermission: string;
  moduleContext?: string; // only show when in this module route prefix
  formRoute: string;      // route to open creation form
}

interface CreateActionsResponse {
  actions: CreateAction[];
}

export interface CreateMenuProps {
  user: AuthUser;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

/** Returns the top-level route prefix for the current path (e.g. "/crm" from "/crm/contacts/123"). */
function getModulePrefix(pathname: string): string {
  const parts = pathname.split("/").filter(Boolean);
  return parts.length > 0 ? `/${parts[0]}` : "/";
}

/** Checks whether the user has write/create permission for a given action. */
function isPermitted(action: CreateAction, user: AuthUser): boolean {
  const permissions = user.permissions ?? [];
  if (permissions.includes("*:*") || permissions.includes("admin:access")) return true;
  return permissions.includes(action.requiredPermission);
}

/** Filters actions by user permissions and current module context (Req 7.2). */
function filterActions(
  actions: CreateAction[],
  user: AuthUser,
  modulePrefix: string
): CreateAction[] {
  return actions.filter(a => {
    if (!isPermitted(a, user)) return false;
    // If the action specifies a moduleContext, only show it when in that module (Req 7.2)
    if (a.moduleContext && !modulePrefix.startsWith(a.moduleContext)) return false;
    return true;
  });
}

// ── CreationModal ─────────────────────────────────────────────────────────────
/**
 * Slide-over panel that renders the creation form in an iframe-like overlay
 * so the user never leaves the current page (Req 7.3).
 */
interface CreationModalProps {
  action: CreateAction;
  onClose: () => void;
}

function CreationModal({ action, onClose }: CreationModalProps) {
  const { t } = useTranslation();
  // Close on Escape key
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, [onClose]);

  return (
    <>
      {/* Backdrop */}
      <div
        onClick={onClose}
        aria-hidden="true"
        style={{
          position: "fixed", inset: 0,
          background: "var(--op-overlay)",
          zIndex: 400 }}
        data-testid="creation-modal-backdrop"
      />

      {/* Slide-over panel */}
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Create ${action.label}`}
        style={{
          position: "fixed", top: 0, right: 0, bottom: 0,
          width: "min(480px, 100vw)",
          background: C.white,
          boxShadow: "var(--op-shadow-modal)",
          zIndex: 401,
          display: "flex", flexDirection: "column",
          animation: "slideInRight 0.2s ease-out" }}
        data-testid="creation-modal"
      >
        {/* Header */}
        <div
          style={{
            display: "flex", alignItems: "center", justifyContent: "space-between",
            padding: "1rem 1.25rem",
            borderBottom: `1px solid ${C.border}`,
            background: C.bg }}
        >
          <h2
            style={{
              margin: 0, fontSize: "1rem", fontWeight: 700,
              color: "var(--op-brand-dk)" }}
          >
            {t("actions.create", "Create")} {action.label}
          </h2>
          <button
            type="button"
            aria-label={t("createMenu.close", "Close")}
            onClick={onClose}
            style={{
              background: "none", border: "none", cursor: "pointer",
              color: C.muted, fontSize: "1.25rem", lineHeight: 1,
              padding: "0.25rem",
              borderRadius: "4px",
              display: "flex", alignItems: "center", justifyContent: "center" }}
            onMouseEnter={e => (e.currentTarget.style.background = C.border)}
            onMouseLeave={e => (e.currentTarget.style.background = "none")}
            data-testid="creation-modal-close"
          >
            <X size={14} />
          </button>
        </div>

        {/* Body — embeds the form route in an iframe to avoid full navigation (Req 7.3) */}
        <div style={{ flex: 1, overflow: "hidden" }}>
          <iframe
            src={action.formRoute}
            title={`${t("actions.create", "Create")} ${action.label}`}
            style={{
              width: "100%", height: "100%",
              border: "none" }}
            data-testid="creation-modal-iframe"
          />
        </div>
      </div>

      {/* Slide-in animation */}
      <style>{`
        @keyframes slideInRight {
          from { transform: translateX(100%); }
          to   { transform: translateX(0); }
        }
      `}</style>
    </>
  );
}

// ── CreateMenu ────────────────────────────────────────────────────────────────
/**
 * CreateMenu — the "+ Create" button in the TopBar.
 *
 * Fetches /api/nav/create-actions, filters by user write permissions and
 * current module route prefix, then opens a slide-over creation form on
 * entity type selection — without full page navigation.
 *
 * Requirements: 7.1, 7.2, 7.3, 7.4
 */
export function CreateMenu({ user }: CreateMenuProps) {
  const { t } = useTranslation();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [actions, setActions] = useState<CreateAction[]>([]);
  const [activeAction, setActiveAction] = useState<CreateAction | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const modulePrefix = getModulePrefix(location.pathname);

  // Fetch create actions from API (Req 7.4)
  const fetchActions = useCallback(() => {
    api
      .get<CreateActionsResponse | CreateActionsResponse["actions"]>("/api/nav/create-actions")
      .then(r => {
        const raw = r.data;
        const items = Array.isArray(raw) ? raw : (raw as CreateActionsResponse)?.actions ?? (raw as { data?: { actions?: CreateAction[] } })?.data?.actions ?? [];
        setActions(items);
      })
      .catch(() => setActions([]));
  }, []);

  useEffect(() => {
    fetchActions();
  }, [fetchActions]);

  // Close dropdown on outside click
  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  // Filter by permissions + module context (Req 7.2)
  const permitted = filterActions(actions, user, modulePrefix);

  const handleSelect = (action: CreateAction) => {
    setOpen(false);
    setActiveAction(action); // opens slide-over (Req 7.3)
  };

  return (
    <>
      <div
        ref={menuRef}
        style={{ position: "relative", flexShrink: 0 }}
        data-testid="create-menu"
      >
        {/* + Create button (Req 7.1) */}
        <button
          type="button"
          aria-label={t("createMenu.createNew", "Create new")}
          aria-expanded={open}
          aria-haspopup="menu"
          onClick={() => setOpen(o => !o)}
          style={{
            display: "flex", alignItems: "center", gap: "0.25rem",
            height: "1.75rem", padding: "0 0.625rem",
            background: "rgba(255,255,255,0.15)",
            border: "1px solid rgba(255,255,255,0.3)",
            borderRadius: "4px", color: C.white,
            fontSize: "0.8125rem", fontWeight: 600,
            cursor: "pointer", transition: "background 0.1s" }}
          onMouseEnter={e =>
            (e.currentTarget.style.background = "rgba(255,255,255,0.25)")
          }
          onMouseLeave={e =>
            (e.currentTarget.style.background = "rgba(255,255,255,0.15)")
          }
          data-testid="create-button"
        >
          <span style={{ fontSize: "1rem", lineHeight: 1 }}>+</span>
          <span>{t("actions.create", "Create")}</span>
        </button>

        {/* Dropdown menu (Req 7.2) */}
        {open && (
          <div
            role="menu"
            aria-label={t("createMenu.createActions", "Create actions")}
            style={{
              position: "absolute",
              top: "calc(100% + 0.5rem)",
              left: 0,
              background: C.white,
              border: `1px solid ${C.border}`,
              borderRadius: "4px",
              boxShadow: "0 8px 16px rgba(0,0,0,0.15)",
              zIndex: 300,
              minWidth: "12rem",
              overflow: "hidden" }}
            data-testid="create-menu-dropdown"
          >
            {permitted.length === 0 ? (
              <div
                style={{
                  padding: "0.75rem 1rem",
                  color: C.muted,
                  fontSize: "0.8125rem" }}
                data-testid="create-menu-empty"
              >
                {t("topbar.noActionsAvailable", "No actions available")}
              </div>
            ) : (
              permitted.map(a => (
                <button
                  key={a.id}
                  type="button"
                  role="menuitem"
                  onClick={() => handleSelect(a)}
                  style={{
                    display: "flex", alignItems: "center", gap: "0.5rem",
                    width: "100%", padding: "0.5rem 1rem",
                    background: "none", border: "none",
                    cursor: "pointer", textAlign: "left",
                    color: "var(--op-brand-dk)", fontSize: "0.8125rem" }}
                  onMouseEnter={e =>
                    (e.currentTarget.style.background = C.bg)
                  }
                  onMouseLeave={e =>
                    (e.currentTarget.style.background = "none")
                  }
                  data-testid={`create-action-${a.id}`}
                >
                  {a.label}
                </button>
              ))
            )}
          </div>
        )}
      </div>

      {/* Slide-over creation form — no full page navigation (Req 7.3) */}
      {activeAction && (
        <CreationModal
          action={activeAction}
          onClose={() => setActiveAction(null)}
        />
      )}
    </>
  );
}

export default CreateMenu;
