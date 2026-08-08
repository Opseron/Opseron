import React from "react";
import { PageHeader } from "./PageHeader";

interface RecordDetailShellProps {
  title: string;
  subtitle?: string;
  breadcrumbs?: Array<{ label: string; href?: string }>;
  actions?: React.ReactNode;
  children: React.ReactNode;
  sidebar?: React.ReactNode;
  loading?: boolean;
  onBack?: () => void;
  tabs?: React.ReactNode;
}

export function RecordDetailShell({
  title,
  subtitle,
  breadcrumbs,
  actions,
  children,
  sidebar,
  loading,
  onBack,
  tabs,
}: RecordDetailShellProps) {
  if (loading) {
    return (
      <div style={{ padding: "var(--op-space-6)", display: "flex", flexDirection: "column", gap: "var(--op-space-4)" }}>
        {Array.from({ length: 6 }).map((_, i) => (
          <div
            key={i}
            style={{
              height: i === 0 ? "2rem" : "1rem",
              width: i === 0 ? "16rem" : "100%",
              borderRadius: "var(--op-radius-md)",
              background: "linear-gradient(90deg, var(--op-bg) 25%, var(--op-border-light) 50%, var(--op-bg) 75%)",
              backgroundSize: "200% 100%",
              animation: "op-shimmer 1.5s ease-in-out infinite",
            }}
          />
        ))}
      </div>
    );
  }

  return (
    <div style={{
      display: "flex",
      flexDirection: "column",
      height: "100%",
      background: "var(--op-bg)",
    }}>
      <PageHeader
        title={title}
        subtitle={subtitle}
        breadcrumbs={breadcrumbs}
        actions={actions}
        onBack={onBack}
      />
      {tabs && (
        <div style={{
          padding: "0 var(--op-space-6)",
          background: "var(--op-surface)",
          borderBottom: "1px solid var(--op-border-light)",
        }}>
          {tabs}
        </div>
      )}
      <div style={{
        flex: 1,
        display: "flex",
        gap: "var(--op-space-4)",
        padding: "var(--op-space-4) var(--op-space-6)",
        overflow: "auto",
      }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          {children}
        </div>
        {sidebar && (
          <div style={{
            width: "20rem",
            flexShrink: 0,
            display: "flex",
            flexDirection: "column",
            gap: "var(--op-space-3)",
          }}>
            {sidebar}
          </div>
        )}
      </div>
    </div>
  );
}
