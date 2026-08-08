import React, { useState, useRef, useEffect } from "react";
import { Badge } from "../primitives/Badge";
import { Button } from "../primitives/Button";

export interface ObjectHeaderAction {
  id: string;
  label: string;
  icon?: string;
  variant?: "primary" | "secondary" | "destructive";
  onClick: () => void;
  disabled?: boolean;
  loading?: boolean;
}

export interface BreadcrumbItem {
  label: string;
  href?: string;
  onClick?: () => void;
}

export interface ObjectHeaderProps {
  icon?: string;
  name: string;
  objectId: string;
  status?: { label: string; color?: string };
  owner?: string;
  createdDate?: string;
  updatedDate?: string;
  breadcrumbs?: BreadcrumbItem[];
  primaryAction?: ObjectHeaderAction;
  overflowActions?: ObjectHeaderAction[];
  parentLabel?: string;
}

const STATUS_COLOR_MAP: Record<string, "green" | "yellow" | "red" | "blue" | "gray"> = {
  active: "green",
  inactive: "gray",
  draft: "yellow",
  pending: "yellow",
  approved: "green",
  rejected: "red",
  archived: "gray",
  closed: "gray",
  open: "blue",
  new: "blue",
  won: "green",
  lost: "red",
  critical: "red",
};

function OverflowMenu({ actions }: { actions: ObjectHeaderAction[] }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [open]);

  if (actions.length === 0) return null;

  return (
    <div ref={ref} style={{ position: "relative" }}>
      <Button variant="ghost" size="sm" onClick={() => setOpen(!open)}>
        &#8942;
      </Button>
      {open && (
        <div style={{
          position: "absolute", right: 0, top: "100%", zIndex: 50,
          minWidth: "10rem", background: "var(--op-surface)",
          border: "1px solid var(--op-border)", borderRadius: "var(--op-radius-md)",
          boxShadow: "var(--op-shadow-lg)", overflow: "hidden",
        }}>
          {actions.map((action) => (
            <button
              key={action.id}
              onClick={() => { action.onClick(); setOpen(false); }}
              disabled={action.disabled}
              style={{
                display: "flex", alignItems: "center", gap: "var(--op-space-2)",
                width: "100%", padding: "var(--op-space-2) var(--op-space-3)",
                fontSize: "var(--op-text-sm)", border: "none", background: "none",
                cursor: "pointer", color: action.variant === "destructive" ? "var(--op-action-danger)" : "var(--op-text-primary)",
                textAlign: "left", transition: "background 0.1s",
              }}
              onMouseEnter={(e) => (e.currentTarget.style.background = "var(--op-bg)")}
              onMouseLeave={(e) => (e.currentTarget.style.background = "none")}
            >
              {action.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function Breadcrumbs({ items }: { items: BreadcrumbItem[] }) {
  if (items.length === 0) return null;
  return (
    <nav aria-label="Breadcrumbs" style={{ display: "flex", alignItems: "center", gap: "var(--op-space-1)", fontSize: "var(--op-text-xs)", color: "var(--op-text-tertiary)", marginBottom: "var(--op-space-1)" }}>
      {items.map((item, i) => (
        <React.Fragment key={item.label}>
          {i > 0 && <span style={{ color: "var(--op-border)" }}>/</span>}
          {item.onClick ? (
            <button onClick={item.onClick} style={{ background: "none", border: "none", cursor: "pointer", color: "var(--op-accent)", fontSize: "inherit", padding: 0 }}>{item.label}</button>
          ) : item.href ? (
            <a href={item.href} style={{ color: "var(--op-accent)", textDecoration: "none" }}>{item.label}</a>
          ) : (
            <span>{item.label}</span>
          )}
        </React.Fragment>
      ))}
    </nav>
  );
}

export function ObjectHeader({
  icon, name, objectId, status, owner, createdDate, updatedDate,
  breadcrumbs, primaryAction, overflowActions, parentLabel,
}: ObjectHeaderProps) {
  const containerStyle: React.CSSProperties = {
    display: "flex", flexDirection: "column",
    padding: "var(--op-space-4) var(--op-space-6)",
    borderBottom: "1px solid var(--op-border-light)",
    background: "var(--op-surface)",
  };

  const rowStyle: React.CSSProperties = {
    display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: "var(--op-space-4)",
  };

  const leftStyle: React.CSSProperties = {
    display: "flex", alignItems: "center", gap: "var(--op-space-3)", flex: 1, minWidth: 0,
  };

  const identityStyle: React.CSSProperties = {
    display: "flex", alignItems: "center", gap: "var(--op-space-2)", minWidth: 0,
  };

  const nameStyle: React.CSSProperties = {
    fontSize: "var(--op-text-lg)", fontWeight: 600, color: "var(--op-text-primary)",
    overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
  };

  const idStyle: React.CSSProperties = {
    fontFamily: "var(--op-font-mono, ui-monospace, SFMono-Regular, monospace)",
    fontSize: "var(--op-text-xs)", color: "var(--op-text-tertiary)",
    padding: "1px 6px", borderRadius: "var(--op-radius-sm)",
    background: "var(--op-bg)", border: "1px solid var(--op-border-light)",
  };

  const metaStyle: React.CSSProperties = {
    display: "flex", alignItems: "center", gap: "var(--op-space-3)",
    fontSize: "var(--op-text-xs)", color: "var(--op-text-tertiary)",
    marginTop: "var(--op-space-1)",
  };

  const actionsStyle: React.CSSProperties = {
    display: "flex", alignItems: "center", gap: "var(--op-space-1)", flexShrink: 0,
  };

  return (
    <div style={containerStyle}>
      {breadcrumbs && breadcrumbs.length > 0 && <Breadcrumbs items={breadcrumbs} />}
      <div style={rowStyle}>
        <div style={leftStyle}>
          {icon && <span style={{ fontSize: "var(--op-text-xl)", flexShrink: 0 }}>{icon}</span>}
          <div style={{ minWidth: 0 }}>
            <div style={identityStyle}>
              <span style={nameStyle}>{name}</span>
              <span style={idStyle}>{objectId}</span>
            </div>
            <div style={metaStyle}>
              {status && <Badge color={STATUS_COLOR_MAP[status.color ?? status.label.toLowerCase()] ?? "gray"} size="sm">{status.label}</Badge>}
              {owner && <span>Owner: {owner}</span>}
              {parentLabel && <span>{parentLabel}</span>}
              {createdDate && <span>Created: {new Date(createdDate).toLocaleDateString()}</span>}
              {updatedDate && <span>Updated: {new Date(updatedDate).toLocaleDateString()}</span>}
            </div>
          </div>
        </div>
        <div style={actionsStyle}>
          {primaryAction && (
            <Button
              variant={primaryAction.variant === "destructive" ? "destructive" : "primary"}
              size="sm"
              onClick={primaryAction.onClick}
              disabled={primaryAction.disabled}
              loading={primaryAction.loading}
            >
              {primaryAction.label}
            </Button>
          )}
          {overflowActions && overflowActions.length > 0 && (
            <OverflowMenu actions={overflowActions} />
          )}
        </div>
      </div>
    </div>
  );
}
