import React, { memo, useRef, useCallback, useMemo } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import type { DataGridColumn, SortState, FilterState, SelectionState, ColumnState, SortDirection, FilterValue } from "../hooks/useDataGrid";

export interface DataGridProps<T extends Record<string, unknown>> {
  columns: DataGridColumn<T>[];
  data: T[];
  getId: (row: T) => string;
  sortState?: SortState[];
  onSort?: (state: SortState[]) => void;
  filterState?: FilterState;
  onFilter?: (key: string, value: unknown) => void;
  selectionState?: SelectionState;
  onSelect?: (id: string) => void;
  onSelectAll?: () => void;
  columnState?: ColumnState[];
  onColumnWidthChange?: (key: string, width: number) => void;
  loading?: boolean;
  error?: Error | null;
  emptyMessage?: string;
  onRowClick?: (row: T) => void;
  onRowDoubleClick?: (row: T) => void;
  showFilters?: boolean;
  multiSort?: boolean;
  bulkActions?: React.ReactNode;
  rowHeight?: number;
}

const HEADER_HEIGHT = 36;
const FILTER_HEIGHT = 32;
const MIN_COL_WIDTH = 60;
const CHECKBOX_WIDTH = 40;

const SortIndicator = memo(function SortIndicator({ direction }: { direction?: SortDirection }) {
  const style: React.CSSProperties = { marginLeft: 4, fontSize: 10 };
  if (!direction) return <span style={{ ...style, opacity: 0.3 }}>&#8597;</span>;
  const dirStyle: React.CSSProperties = { ...style, color: "var(--op-accent)" };
  return <span style={dirStyle}>{direction === "asc" ? "\u2191" : "\u2193"}</span>;
});

export function DataGrid<T extends Record<string, unknown>>({
  columns, data, getId,
  sortState = [], onSort,
  filterState = {},
  onFilter,
  selectionState,
  onSelect, onSelectAll,
  columnState,
  onColumnWidthChange,
  loading, error, emptyMessage = "No data",
  onRowClick, onRowDoubleClick,
  rowHeight = 36,
  showFilters = false,
  multiSort = false,
  bulkActions,
}: DataGridProps<T>) {
  const parentRef = useRef<HTMLDivElement>(null);

  const getColumnWidth = useCallback(
    (key: string, defaultWidth: number) => {
      if (!columnState) return defaultWidth;
      return columnState.find((c) => c.key === key)?.width ?? defaultWidth;
    },
    [columnState],
  );

  // TanStack Virtual's useVirtualizer cannot be memoized by the compiler (documented
  // false positive); the hook is required for virtualization and its values are only
  // consumed inside JSX in this component.
  // eslint-disable-next-line react-hooks/incompatible-library -- required virtualization hook
  const virtualizer = useVirtualizer({
    count: data.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => rowHeight,
    overscan: 10,
  });

  const handleSort = useCallback(
    (columnKey: string) => {
      if (!onSort) return;
      const existing = sortState.find((s) => s.columnKey === columnKey);
      if (existing) {
        if (existing.direction === "asc") {
          onSort([{ columnKey, direction: "desc", priority: 0 }]);
        } else {
          onSort([]);
        }
      } else {
        if (multiSort) {
          onSort([
            { columnKey, direction: "asc" as SortDirection, priority: sortState.length },
            ...sortState,
          ]);
        } else {
          onSort([{ columnKey, direction: "asc" as SortDirection, priority: 0 }]);
        }
      }
    },
    [onSort, sortState, multiSort],
  );

  const handleResize = useCallback(
    (key: string, e: React.MouseEvent) => {
      if (!onColumnWidthChange) return;
      const startX = e.clientX;
      const startWidth = getColumnWidth(key, columns.find((c) => c.key === key)?.width ?? 150);

      const onMouseMove = (moveEvent: MouseEvent) => {
        const diff = moveEvent.clientX - startX;
        onColumnWidthChange(key, Math.max(MIN_COL_WIDTH, startWidth + diff));
      };
      const onMouseUp = () => {
        document.removeEventListener("mousemove", onMouseMove);
        document.removeEventListener("mouseup", onMouseUp);
      };
      document.addEventListener("mousemove", onMouseMove);
      document.addEventListener("mouseup", onMouseUp);
    },
    [onColumnWidthChange, getColumnWidth, columns],
  );

  const allSelected = selectionState?.selectedIds.size === data.length && data.length > 0;

  const gridTemplateColumns = useMemo(() => {
    const parts: string[] = [];
    if (selectionState) parts.push(`${CHECKBOX_WIDTH}px`);
    for (const col of columns) {
      parts.push(`${getColumnWidth(col.key, col.width ?? 150)}px`);
    }
    return parts.join(" ");
  }, [columns, selectionState, getColumnWidth]);

  if (error) {
    return (
      <div style={{ padding: "var(--op-space-8)", textAlign: "center" }}>
        <div style={{ color: "var(--op-action-danger)", fontWeight: 600, marginBottom: 4 }}>Failed to load data</div>
        <div style={{ fontSize: "var(--op-text-sm)", color: "var(--op-text-tertiary)" }}>{error.message}</div>
      </div>
    );
  }

  if (loading) {
    return (
      <div ref={parentRef} style={{ overflow: "auto", height: "100%" }}>
        <div style={{ padding: "var(--op-space-4)", display: "flex", flexDirection: "column", gap: 8 }}>
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} style={{
              height: rowHeight, borderRadius: 4,
              background: "linear-gradient(90deg, var(--op-bg) 25%, var(--op-border-light) 50%, var(--op-bg) 75%)",
              backgroundSize: "200% 100%",
              animation: "op-shimmer 1.5s ease-in-out infinite",
            }} />
          ))}
        </div>
      </div>
    );
  }

  if (data.length === 0) {
    return (
      <div style={{ padding: "var(--op-space-8)", textAlign: "center" }}>
        <div style={{ color: "var(--op-text-secondary)", fontWeight: 500 }}>{emptyMessage}</div>
      </div>
    );
  }

  const headerStyle: React.CSSProperties = {
    display: "grid",
    gridTemplateColumns,
    borderBottom: "2px solid var(--op-border)",
    background: "var(--op-bg)",
    position: "sticky",
    top: 0,
    zIndex: 2,
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", position: "relative" }}>
      {bulkActions && selectionState && selectionState.selectedIds.size > 0 && (
        <div style={{
          display: "flex", alignItems: "center", gap: "var(--op-space-2)",
          padding: "var(--op-space-2) var(--op-space-3)",
          background: "var(--op-accent-lt)", borderBottom: "1px solid var(--op-border)",
          fontSize: "var(--op-text-sm)", fontWeight: 500,
        }}>
          <span>{selectionState.selectedIds.size} selected</span>
          {bulkActions}
        </div>
      )}

      <div style={headerStyle}>
        {selectionState && (
          <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: HEADER_HEIGHT }}>
            <input type="checkbox" checked={allSelected} onChange={onSelectAll} aria-label="Select all rows" style={{ cursor: "pointer" }} />
          </div>
        )}
        {columns.map((col) => {
          const sortDir = sortState.find((s) => s.columnKey === col.key)?.direction;
          return (
            <div key={col.key} style={{
              position: "relative", display: "flex", alignItems: "center", gap: 2,
              padding: "0 var(--op-space-2)", height: HEADER_HEIGHT,
              fontWeight: 600, fontSize: "var(--op-text-xs)", color: "var(--op-text-secondary)",
              textTransform: "uppercase", letterSpacing: "0.04em",
              cursor: col.sortable ? "pointer" : "default", userSelect: "none",
              justifyContent: col.cellAlign === "right" ? "flex-end" : "flex-start",
              overflow: "hidden", whiteSpace: "nowrap", textOverflow: "ellipsis",
            }} onClick={col.sortable ? () => handleSort(col.key) : undefined}>
              {col.label}
              {col.sortable && <SortIndicator direction={sortDir} />}
              {col.resizable && onColumnWidthChange && (
                <div
                  onMouseDown={(e) => handleResize(col.key, e)}
                  style={{ position: "absolute", right: 0, top: 0, bottom: 0, width: 4, cursor: "col-resize", background: "transparent" }}
                />
              )}
            </div>
          );
        })}
      </div>

      {showFilters && (
        <div style={{ ...headerStyle, borderBottom: "1px solid var(--op-border)", background: "var(--op-surface)" }}>
          {selectionState && <div style={{ width: CHECKBOX_WIDTH }} />}
          {columns.map((col) => (
            <div key={col.key} style={{ padding: "2px var(--op-space-1)", height: FILTER_HEIGHT }}>
              {col.filterable && onFilter && (
                <input
                  aria-label={`Filter by ${col.label}`}
                  placeholder="Filter..."
                  value={((filterState?.[col.key] as FilterValue | undefined)?.type === "text" ? (filterState[col.key] as { value: string })?.value : "") ?? ""}
                  onChange={(e) => onFilter(col.key, { type: "text", value: e.target.value })}
                  style={{
                    width: "100%", height: "100%", border: "1px solid var(--op-border)",
                    borderRadius: 4, padding: "0 4px", fontSize: "var(--op-text-xs)",
                    background: "var(--op-surface-input)", color: "var(--op-text-primary)",
                    outline: "none",
                  }}
                  onClick={(e) => e.stopPropagation()}
                />
              )}
            </div>
          ))}
        </div>
      )}

      <div ref={parentRef} style={{ flex: 1, overflow: "auto" }}>
        <div style={{ height: virtualizer.getTotalSize(), position: "relative" }}>
          {virtualizer.getVirtualItems().map((virtualRow) => {
            const row = data[virtualRow.index];
            const rowId = getId(row);
            const isSelected = selectionState?.selectedIds.has(rowId);
            return (
              <div
                key={rowId}
                style={{
                  display: "grid",
                  gridTemplateColumns,
                  position: "absolute",
                  top: 0,
                  left: 0,
                  width: "100%",
                  height: rowHeight,
                  transform: `translateY(${virtualRow.start}px)`,
                  background: isSelected ? "var(--op-accent-lt)" : virtualRow.index % 2 === 0 ? "transparent" : "var(--op-bg)",
                  borderBottom: "1px solid var(--op-border-light)",
                  cursor: onRowClick ? "pointer" : "default",
                }}
                onClick={() => onRowClick?.(row)}
                onDoubleClick={() => onRowDoubleClick?.(row)}
              >
                {selectionState && (
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "center" }}>
                    <input
                      type="checkbox"
                      checked={isSelected ?? false}
                      onChange={() => onSelect?.(rowId)}
                      onClick={(e) => e.stopPropagation()}
                      aria-label={`Select row ${virtualRow.index + 1}`}
                      style={{ cursor: "pointer" }}
                    />
                  </div>
                )}
                {columns.map((col) => (
                  <div key={col.key} style={{
                    display: "flex", alignItems: "center",
                    padding: "0 var(--op-space-2)",
                    overflow: "hidden", whiteSpace: "nowrap", textOverflow: "ellipsis",
                    fontSize: "var(--op-text-sm)", color: "var(--op-text-primary)",
                    justifyContent: col.cellAlign === "right" ? "flex-end" : "flex-start",
                  }}>
                    {col.render
                      ? col.render(row[col.key], row)
                      : col.valueFormatter
                        ? col.valueFormatter(row[col.key])
                        : (row[col.key] as React.ReactNode) ?? "\u2014"}
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
