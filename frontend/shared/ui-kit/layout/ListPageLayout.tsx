import React from "react";
import { PageHeader } from "./PageHeader";

interface ListPageLayoutProps {
  title: string;
  subtitle?: string;
  breadcrumbs?: Array<{ label: string; href?: string }>;
  actions?: React.ReactNode;
  children: React.ReactNode;
  filters?: React.ReactNode;
  loading?: boolean;
  empty?: boolean;
  emptyState?: React.ReactNode;
  onBack?: () => void;
}

export function ListPageLayout({
  title,
  subtitle,
  breadcrumbs,
  actions,
  children,
  filters,
  loading,
  empty,
  emptyState,
  onBack,
}: ListPageLayoutProps) {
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
      {filters && (
        <div style={{
          padding: "var(--op-space-3) var(--op-space-6)",
          background: "var(--op-surface)",
          borderBottom: "1px solid var(--op-border-light)",
          display: "flex",
          alignItems: "center",
          gap: "var(--op-space-3)",
          flexWrap: "wrap",
        }}>
          {filters}
        </div>
      )}
      <div style={{
        flex: 1,
        padding: "var(--op-space-4) var(--op-space-6)",
        overflow: "auto",
      }}>
        {loading ? (
          <div style={{ display: "flex", flexDirection: "column", gap: "var(--op-space-3)" }}>
            {Array.from({ length: 5 }).map((_, i) => (
              <div
                key={i}
                style={{
                  height: "var(--op-density-table)",
                  borderRadius: "var(--op-radius-md)",
                  background: "linear-gradient(90deg, var(--op-bg) 25%, var(--op-border-light) 50%, var(--op-bg) 75%)",
                  backgroundSize: "200% 100%",
                  animation: "op-shimmer 1.5s ease-in-out infinite",
                }}
              />
            ))}
          </div>
        ) : empty && emptyState ? (
          <div style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            height: "100%",
            minHeight: "16rem",
          }}>
            {emptyState}
          </div>
        ) : (
          children
        )}
      </div>
    </div>
  );
}
