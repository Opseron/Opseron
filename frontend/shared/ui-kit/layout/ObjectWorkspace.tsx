import React from "react";
import { NavLink } from "react-router-dom";
import { PageHeader } from "../layout/PageHeader";

export type LifecycleState = "active" | "inactive" | "draft" | "pending" | "approved" | "rejected" | "archived" | string;

export interface ObjectTabConfig {
  id: string;
  label: string;
  href: string;
  icon?: string;
}

export interface ObjectWorkspaceProps {
  title: string;
  subtitle?: string;
  breadcrumbs?: Array<{ label: string; href?: string }>;
  status?: { label: string; color: "green" | "yellow" | "red" | "blue" | "gray" };
  actions?: React.ReactNode;
  tabs: ObjectTabConfig[];
  children: React.ReactNode;
  loading?: boolean;
  error?: Error | null;
  empty?: boolean;
  onBack?: () => void;
  /** Relationship summary card content, shown in the header area */
  relationshipSummary?: React.ReactNode;
}

const STATUS_STYLES: Record<string, { bg: string; text: string; border: string }> = {
  green:  { bg: "var(--op-badge-green-bg)", text: "var(--op-badge-green)", border: "var(--op-badge-green-bg)" },
  yellow: { bg: "var(--op-badge-amber-bg)", text: "var(--op-warning)", border: "var(--op-badge-amber-bg)" },
  red:    { bg: "var(--op-badge-red-bg)", text: "var(--op-danger)", border: "var(--op-badge-red-bg)" },
  blue:   { bg: "var(--op-badge-blue-bg)", text: "var(--op-info)", border: "var(--op-badge-blue-bg)" },
  gray:   { bg: "var(--op-gray-50)", text: "var(--op-secondary)", border: "var(--op-gray-200)" },
};

export function ObjectWorkspace({
  title, subtitle, breadcrumbs, status, actions, tabs, children,
  loading, error, empty, onBack, relationshipSummary,
}: ObjectWorkspaceProps) {
  if (loading) {
    return (
      <div style={{ padding: "var(--op-space-6)", display: "flex", flexDirection: "column", gap: "var(--op-space-4)" }}>
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} style={{
            height: i === 0 ? "2rem" : "1rem",
            width: i === 0 ? "16rem" : "100%",
            borderRadius: "var(--op-radius-md)",
            background: "linear-gradient(90deg, var(--op-bg) 25%, var(--op-border-light) 50%, var(--op-bg) 75%)",
            backgroundSize: "200% 100%",
            animation: "op-shimmer 1.5s ease-in-out infinite",
          }} />
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <div style={{ padding: "var(--op-space-8)", textAlign: "center" }}>
        <div style={{ fontSize: "var(--op-text-lg)", fontWeight: 600, color: "var(--op-danger)", marginBottom: "var(--op-space-2)" }}>
          Failed to load
        </div>
        <div style={{ fontSize: "var(--op-text-sm)", color: "var(--op-muted)" }}>
          {error.message ?? "An unexpected error occurred"}
        </div>
      </div>
    );
  }

  if (empty) {
    return (
      <div style={{ padding: "var(--op-space-8)", textAlign: "center" }}>
        <div style={{ fontSize: "var(--op-text-lg)", fontWeight: 600, color: "var(--op-secondary)", marginBottom: "var(--op-space-2)" }}>
          Not found
        </div>
      </div>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", background: "var(--op-bg)" }}>
      <PageHeader title={title} subtitle={subtitle} breadcrumbs={breadcrumbs} actions={actions} onBack={onBack} />

      {/* Status + Relationship summary row */}
      {(status || relationshipSummary) && (
        <div style={{
          display: "flex", alignItems: "center", gap: "var(--op-space-3)",
          padding: "var(--op-space-2) var(--op-space-6)",
          background: "var(--op-surface)",
          borderBottom: "1px solid var(--op-border-light)",
        }}>
          {status && (() => {
            const s = STATUS_STYLES[status.color] ?? STATUS_STYLES.gray;
            return (
              <span style={{
                fontSize: "var(--op-text-xs)", fontWeight: 600,
                background: s.bg, color: s.text,
                padding: "2px 8px", borderRadius: "var(--op-radius-badge)",
                border: `1px solid ${s.bg}`,
              }}>
                {status.label}
              </span>
            );
          })()}
          {relationshipSummary && (
            <div style={{ flex: 1 }}>{relationshipSummary}</div>
          )}
        </div>
      )}

      {/* Tabs */}
      {tabs.length > 0 && (
        <div style={{
          display: "flex", gap: 0,
          padding: "0 var(--op-space-6)",
          background: "var(--op-surface)",
          borderBottom: "1px solid var(--op-border-light)",
          overflowX: "auto",
        }}>
          {tabs.map((tab) => (
            <NavLink
              key={tab.id}
              to={tab.href}
              end
              style={({ isActive }) => ({
                display: "inline-flex", alignItems: "center", gap: "var(--op-space-1-5)",
                padding: "var(--op-space-2-5) var(--op-space-3)",
                fontSize: "var(--op-text-sm)", fontWeight: isActive ? 600 : 400,
                color: isActive ? "var(--op-accent)" : "var(--op-secondary)",
                borderBottom: isActive ? "2px solid var(--op-accent)" : "2px solid transparent",
                textDecoration: "none", whiteSpace: "nowrap",
                transition: "color 0.15s, border-color 0.15s",
              })}
            >
              {tab.label}
            </NavLink>
          ))}
        </div>
      )}

      {/* Content */}
      <div style={{ flex: 1, padding: "var(--op-space-4) var(--op-space-6)", overflow: "auto" }}>
        {children}
      </div>
    </div>
  );
}
