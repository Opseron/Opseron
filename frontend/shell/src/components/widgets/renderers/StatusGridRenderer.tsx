import React from "react";
import { useTranslation } from "react-i18next";

interface StatusCell { name: string; status: string; detail?: string }
interface StatusGridData { cells: StatusCell[]; columns?: number }

const STATUS_META: Record<string, { color: string; bg: string; dot: string }> = {
  active:      { color: "var(--op-badge-green)", bg: "var(--op-success-bg)", dot: "var(--op-success)" },
  online:      { color: "var(--op-badge-green)", bg: "var(--op-success-bg)", dot: "var(--op-success)" },
  healthy:     { color: "var(--op-badge-green)", bg: "var(--op-success-bg)", dot: "var(--op-success)" },
  operational: { color: "var(--op-badge-green)", bg: "var(--op-success-bg)", dot: "var(--op-success)" },
  warning:     { color: "var(--op-warning)", bg: "var(--op-warning-bg)", dot: "var(--op-warning)" },
  degraded:    { color: "var(--op-warning)", bg: "var(--op-warning-bg)", dot: "var(--op-warning)" },
  error:       { color: "var(--op-badge-red)", bg: "var(--op-danger-bg)", dot: "var(--op-danger)" },
  down:        { color: "var(--op-badge-red)", bg: "var(--op-danger-bg)", dot: "var(--op-danger)" },
  critical:    { color: "var(--op-badge-red)", bg: "var(--op-danger-bg)", dot: "var(--op-danger)" },
  inactive:    { color: "var(--op-gray-700)", bg: "var(--op-gray-50)", dot: "var(--op-gray-400)" },
  paused:      { color: "var(--op-gray-700)", bg: "var(--op-gray-50)", dot: "var(--op-gray-400)" },
  maintenance: { color: "var(--op-badge-blue)", bg: "var(--op-info-bg)", dot: "var(--op-info)" } };

function getStatus(s: string) {
  return STATUS_META[s.toLowerCase()] ?? { color: "var(--op-gray-700)", bg: "var(--op-gray-50)", dot: "var(--op-gray-400)" };
}

export function StatusGridRenderer({ data, isLoading }: { data: unknown; isLoading: boolean; error: Error | null }) {
  const { t } = useTranslation("widgets");

  if (isLoading) return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(110px, 1fr))", gap: 8 }}>
      {Array.from({ length: 6 }).map((_, i) => (
        <div key={i} style={{ height: 58, borderRadius: 12, background: "var(--op-gray-100)" }} />
      ))}
    </div>
  );

  const d = data as StatusGridData | undefined;
  const cells = d?.cells ?? [];

  if (!cells.length) return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "100%", color: "var(--op-gray-400)", fontSize: 12 }}>
      {t("noServices", "No services")}
    </div>
  );

  const cols = d?.columns ? `repeat(${d.columns}, 1fr)` : "repeat(auto-fill, minmax(110px, 1fr))";

  return (
    <div style={{ display: "grid", gridTemplateColumns: cols, gap: 8, height: "100%", overflowY: "auto", alignContent: "start" }}>
      {cells.map((cell, i) => {
        const meta = getStatus(cell.status);
        return (
          <div key={i} style={{
            display: "flex", flexDirection: "column", gap: 5,
            padding: "10px 12px", borderRadius: 10,
            background: meta.bg, border: `1px solid ${meta.dot}20`,
            transition: "transform 0.1s" }}
            onMouseEnter={e => (e.currentTarget as HTMLDivElement).style.transform = "translateY(-1px)"}
            onMouseLeave={e => (e.currentTarget as HTMLDivElement).style.transform = ""}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <span style={{ width: 7, height: 7, borderRadius: "50%", background: meta.dot, flexShrink: 0, boxShadow: `0 0 0 2px ${meta.dot}30` }} />
              <span style={{ fontSize: 11, fontWeight: 700, color: meta.color, textTransform: "capitalize" }}>{cell.status}</span>
            </div>
            <span style={{ fontSize: 12, fontWeight: 600, color: "var(--op-gray-900)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {cell.name}
            </span>
            {cell.detail && (
              <span style={{ fontSize: 10, color: "var(--op-gray-400)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {cell.detail}
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}
