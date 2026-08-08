import React, { useState } from "react";

export interface TableColumn<T> {
  key: keyof T | string;
  header: string;
  width?: string;
  sortable?: boolean;
  colorScale?: { min: number; max: number };
  render?: (value: unknown, row: T) => React.ReactNode;
}

export type Column<T> = TableColumn<T>;

export interface TableProps<T> {
  columns: TableColumn<T>[];
  rows?: T[] | { items?: T[] } | unknown;
  data?: T[] | { items?: T[] } | unknown;
  isLoading?: boolean;
  loading?: boolean;
  emptyMessage?: string;
  onRowClick?: (row: T) => void;
  selectedIds?: Set<string>;
  onSelectIds?: (ids: Set<string>) => void;
  getId?: (row: T) => string;
}

type SortDir = "asc" | "desc";

export function getColorScaleStyle(value: number, min: number, max: number): React.CSSProperties {
  const range = max - min;
  const ratio = range === 0 ? 0 : Math.min(1, Math.max(0, (value - min) / range));
  const r = Math.round(46 + (194 - 46) * ratio);
  const g = Math.round(132 + (57 - 132) * ratio);
  const b = Math.round(74 + (52 - 74) * ratio);
  return { backgroundColor: `rgba(${r},${g},${b},0.18)` };
}

function SkeletonRows({ cols }: { cols: number }) {
  return (
    <>
      {Array.from({ length: 5 }).map((_, i) => (
        <tr key={i}>
          {Array.from({ length: cols }).map((_, j) => (
            <td key={j} style={{ padding: "0.625rem 1rem", borderBottom: "1px solid var(--op-border)" }}>
              <div className="op-skeleton" style={{ width: j === 0 ? "60%" : "80%" }} />
            </td>
          ))}
        </tr>
      ))}
    </>
  );
}

export function Table<T>({
  columns, rows, data, isLoading = false, loading = false,
  emptyMessage = "No data found.", onRowClick,
  selectedIds, onSelectIds, getId,
}: TableProps<T>) {
  const [sortKey, setSortKey] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<SortDir>("asc");

  const resolvedRows: T[] = React.useMemo(() => {
    const raw = rows ?? data;
    if (!raw) return [];
    if (Array.isArray(raw)) return raw as T[];
    const paginated = raw as { items?: T[] };
    return Array.isArray(paginated.items) ? paginated.items : [];
  }, [rows, data]);

  const resolvedLoading = isLoading || loading;
  const hasSelection = !!selectedIds && !!onSelectIds && !!getId;

  function handleSort(col: TableColumn<T>) {
    if (!col.sortable) return;
    const colKey = String(col.key);
    if (sortKey === colKey) {
      setSortDir(d => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(colKey);
      setSortDir("asc");
    }
  }

  const sorted = React.useMemo(() => {
    if (!sortKey) return resolvedRows;
    return [...resolvedRows].sort((a, b) => {
      const av = typeof a === "object" && a !== null ? (a as Record<string, unknown>)[String(sortKey)] : undefined;
      const bv = typeof b === "object" && b !== null ? (b as Record<string, unknown>)[String(sortKey)] : undefined;
      if (av === bv) return 0;
      const aCmp = typeof av === "number" ? av : String(av ?? "");
      const bCmp = typeof bv === "number" ? bv : String(bv ?? "");
      const cmp = aCmp < bCmp ? -1 : 1;
      return sortDir === "asc" ? cmp : -cmp;
    });
  }, [resolvedRows, sortKey, sortDir]);

  const allSelected = sorted.length > 0 && hasSelection && selectedIds!.size === sorted.length;

  const toggleAll = () => {
    if (!hasSelection) return;
    if (allSelected) {
      onSelectIds!(new Set());
    } else {
      onSelectIds!(new Set(sorted.map(r => getId!(r))));
    }
  };

  const toggleOne = (id: string) => {
    if (!hasSelection) return;
    const next = new Set(selectedIds!);
    if (next.has(id)) next.delete(id); else next.add(id);
    onSelectIds!(next);
  };

  return (
    <div className="op-table-wrapper">
      <table className="op-table">
        <thead>
          <tr>
            {hasSelection && (
              <th style={{ width: "2.5rem", textAlign: "center" }}>
                <input type="checkbox" checked={allSelected} onChange={toggleAll} style={{ cursor: "pointer" }} />
              </th>
            )}
            {columns.map(col => (
              <th
                key={String(col.key)}
                className={col.sortable ? "op-table-th--sortable" : undefined}
                style={{ width: col.width, cursor: col.sortable ? "pointer" : undefined }}
                onClick={() => handleSort(col)}
                aria-sort={sortKey === String(col.key) ? (sortDir === "asc" ? "ascending" : "descending") : undefined}
              >
                <span style={{ display: "inline-flex", alignItems: "center", gap: "0.25rem" }}>
                  {col.header}
                  {col.sortable && (
                    <span style={{ color: "var(--op-muted)", fontSize: "0.625rem", opacity: sortKey === String(col.key) ? 1 : 0.35 }}>
                      {sortKey === String(col.key) ? (sortDir === "asc" ? "▲" : "▼") : "▲▼"}
                    </span>
                  )}
                </span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {resolvedLoading ? (
            <SkeletonRows cols={columns.length + (hasSelection ? 1 : 0)} />
          ) : sorted.length === 0 ? (
            <tr>
              <td colSpan={columns.length + (hasSelection ? 1 : 0)} style={{ textAlign: "center", padding: "var(--op-space-8)", color: "var(--op-muted)" }}>
                {emptyMessage}
              </td>
            </tr>
          ) : (
            sorted.map((row, i) => {
              const rowId = getId && hasSelection ? getId(row) : String(i);
              const isSelected = hasSelection && selectedIds!.has(rowId);
              return (
                <tr
                  key={rowId}
                  className={[
                    onRowClick ? "op-table tr--clickable" : "",
                    isSelected ? "op-table tr--selected" : "",
                  ].filter(Boolean).join(" ")}
                  onClick={() => onRowClick?.(row)}
                >
                  {hasSelection && (
                    <td style={{ textAlign: "center", width: "2.5rem" }}>
                      <input type="checkbox" checked={isSelected} onChange={() => toggleOne(rowId)} style={{ cursor: "pointer" }} />
                    </td>
                  )}
                  {columns.map(col => {
                    const raw = typeof row === "object" && row !== null ? (row as Record<string, unknown>)[String(col.key)] : undefined;
                    const cellStyle: React.CSSProperties = col.colorScale && typeof raw === "number"
                      ? getColorScaleStyle(raw, col.colorScale.min, col.colorScale.max) : {};
                    return (
                      <td key={String(col.key)} style={cellStyle}>
                        {col.render ? col.render(raw, row) : raw == null ? "—" : String(raw)}
                      </td>
                    );
                  })}
                </tr>
              );
            })
          )}
        </tbody>
      </table>
    </div>
  );
}

export default Table;
