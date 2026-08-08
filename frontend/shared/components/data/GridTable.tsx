import React, { useCallback, useMemo } from "react";
import { DataGrid } from "../../ui-kit/patterns/DataGrid";
import type { DataGridColumn } from "../../ui-kit/hooks/useDataGrid";

export interface GridTableColumn<T extends Record<string, unknown>> {
  key: keyof T | string;
  header: string;
  width?: string;
  sortable?: boolean;
  render?: (value: unknown, row: T) => React.ReactNode;
  colorScale?: { min: number; max: number };
  filterable?: boolean;
  resizable?: boolean;
}

export interface GridTableProps<T extends Record<string, unknown>> {
  columns: GridTableColumn<T>[];
  rows?: T[] | { items?: T[] } | unknown;
  data?: T[] | { items?: T[] } | unknown;
  getId: (row: T) => string;
  isLoading?: boolean;
  loading?: boolean;
  emptyMessage?: string;
  onRowClick?: (row: T) => void;
  selectedIds?: Set<string>;
  onSelectIds?: (ids: Set<string>) => void;
  showFilters?: boolean;
  rowHeight?: number;
}

function cssWidthToPx(width: string | undefined, fallback: number): number {
  if (!width) return fallback;
  const match = width.match(/^(\d+(?:\.\d+)?)(px|rem|em|ch)?$/);
  if (!match) return fallback;
  const val = parseFloat(match[1]);
  const unit = match[2] ?? "px";
  if (unit === "px") return val;
  if (unit === "rem" || unit === "em") return val * 16;
  if (unit === "ch") return val * 8;
  return fallback;
}

export function GridTable<T extends Record<string, unknown>>({
  columns: gridColumns,
  rows, data,
  getId,
  isLoading = false, loading = false,
  emptyMessage,
  onRowClick,
  selectedIds, onSelectIds,
  showFilters = false,
  rowHeight,
}: GridTableProps<T>) {
  const resolvedRows = useMemo(() => {
    const raw = rows ?? data;
    if (!raw) return [];
    if (Array.isArray(raw)) return raw as T[];
    const paginated = raw as { items?: T[] };
    return Array.isArray(paginated.items) ? paginated.items : [];
  }, [rows, data]);

  const resolvedLoading = isLoading || loading;

  const dgColumns = useMemo((): DataGridColumn<T>[] => {
    return gridColumns.map((col) => ({
      key: String(col.key),
      label: col.header,
      width: cssWidthToPx(col.width, 150),
      sortable: col.sortable ?? false,
      filterable: col.filterable ?? false,
      resizable: col.resizable ?? false,
      render: col.render
        ? (value: unknown, row: T) => col.render!(value, row)
        : undefined,
    }));
  }, [gridColumns]);

  const sortState = useMemo(() => [], []);
  const filterState = useMemo(() => ({}), []);

  const selectionState = useMemo(
    () => (selectedIds && onSelectIds ? { selectedIds, lastSelectedId: undefined } : undefined),
    [selectedIds, onSelectIds],
  );

  const handleSelect = useCallback(
    (id: string) => {
      if (!onSelectIds || !selectedIds) return;
      const next = new Set(selectedIds);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      onSelectIds(next);
    },
    [onSelectIds, selectedIds],
  );

  const handleSelectAll = useCallback(() => {
    if (!onSelectIds || !selectedIds) return;
    if (selectedIds.size === resolvedRows.length) {
      onSelectIds(new Set());
    } else {
      onSelectIds(new Set(resolvedRows.map(getId)));
    }
  }, [onSelectIds, selectedIds, resolvedRows, getId]);

  return (
    <DataGrid
      columns={dgColumns}
      data={resolvedRows}
      getId={getId}
      sortState={sortState}
      filterState={filterState}
      selectionState={selectionState}
      onSelect={handleSelect}
      onSelectAll={handleSelectAll}
      loading={resolvedLoading}
      emptyMessage={emptyMessage}
      onRowClick={onRowClick}
      showFilters={showFilters}
      rowHeight={rowHeight}
    />
  );
}
