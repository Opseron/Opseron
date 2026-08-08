import { useState, useCallback, useMemo } from "react";

export type SortDirection = "asc" | "desc";

export interface SortState {
  columnKey: string;
  direction: SortDirection;
  priority: number;
}

export interface FilterState {
  [columnKey: string]: FilterValue;
}

export type FilterValue = 
  | { type: "text"; value: string }
  | { type: "select"; value: string[] }
  | { type: "dateRange"; start?: string; end?: string }
  | { type: "numberRange"; min?: number; max?: number };

export interface SelectionState {
  selectedIds: Set<string>;
  lastSelectedId?: string;
}

export interface ColumnState {
  key: string;
  width: number;
  hidden: boolean;
  pinned: "left" | "right" | false;
  order: number;
}

export interface DataGridColumn<T> {
  key: string;
  label: string;
  sortable?: boolean;
  filterable?: boolean;
  filterType?: "text" | "select" | "date" | "number";
  width?: number;
  minWidth?: number;
  maxWidth?: number;
  resizable?: boolean;
  pinned?: "left" | "right";
  hidden?: boolean;
  render?: (value: unknown, row: T) => React.ReactNode;
  cellAlign?: "left" | "center" | "right";
  valueFormatter?: (value: unknown) => string;
}

export interface DataGridConfig<T> {
  columns: DataGridColumn<T>[];
  data: T[];
  totalItems: number;
  getId: (row: T) => string;
  initialSort?: SortState[];
  initialFilters?: FilterState;
  initialColumnState?: ColumnState[];
  pageSize?: number;
}

export interface DataGridState {
  sort: SortState[];
  filters: FilterState;
  selection: SelectionState;
  columns: ColumnState[];
  page: number;
  pageSize: number;
}

export function useDataGrid<T extends Record<string, unknown>>(config: DataGridConfig<T>) {
  const [sort, setSort] = useState<SortState[]>(config.initialSort ?? []);
  const [filters, setFilters] = useState<FilterState>(config.initialFilters ?? {});
  const [selection, setSelection] = useState<SelectionState>({ selectedIds: new Set() });
  const [columns, setColumns] = useState<ColumnState[]>(
    config.initialColumnState ??
    config.columns.map((c, i) => ({
      key: c.key,
      width: c.width ?? 150,
      hidden: c.hidden ?? false,
      pinned: c.pinned ?? false,
      order: i,
    })),
  );
  const [page, setPage] = useState(1);
  const pageSize = config.pageSize ?? 25;

  const toggleSort = useCallback((columnKey: string) => {
    setSort((prev) => {
      const existing = prev.find((s) => s.columnKey === columnKey);
      if (existing) {
        if (existing.direction === "asc") {
          return [{ columnKey, direction: "desc", priority: 0 }];
        }
        return [];
      }
      return [{ columnKey, direction: "asc", priority: 0 }];
    });
  }, []);

  const setFilter = useCallback((columnKey: string, value: FilterValue | null) => {
    setFilters((prev) => {
      const next = { ...prev };
      if (value === null) {
        delete next[columnKey];
      } else {
        next[columnKey] = value;
      }
      return next;
    });
  }, []);

  const clearFilters = useCallback(() => setFilters({}), []);

  const toggleSelect = useCallback((id: string) => {
    setSelection((prev) => {
      const next = new Set(prev.selectedIds);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return { selectedIds: next, lastSelectedId: id };
    });
  }, []);

  const toggleSelectAll = useCallback(() => {
    setSelection((prev) => {
      if (prev.selectedIds.size === config.data.length) {
        return { selectedIds: new Set() };
      }
      return { selectedIds: new Set(config.data.map(config.getId)) };
    });
  }, [config.data, config.getId]);

  const clearSelection = useCallback(() => {
    setSelection({ selectedIds: new Set() });
  }, []);

  const updateColumnWidth = useCallback((key: string, width: number) => {
    setColumns((prev) =>
      prev.map((c) => (c.key === key ? { ...c, width: Math.max(width, 50) } : c)),
    );
  }, []);

  const toggleColumnVisibility = useCallback((key: string) => {
    setColumns((prev) =>
      prev.map((c) => (c.key === key ? { ...c, hidden: !c.hidden } : c)),
    );
  }, []);

  const reorderColumns = useCallback((fromIndex: number, toIndex: number) => {
    setColumns((prev) => {
      const next = [...prev];
      const [moved] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, moved);
      return next.map((c, i) => ({ ...c, order: i }));
    });
  }, []);

  const sortedData = useMemo(() => {
    if (sort.length === 0) return config.data;
    return [...config.data].sort((a, b) => {
      for (const s of sort) {
        const aVal = a[s.columnKey];
        const bVal = b[s.columnKey];
        if (aVal == null && bVal == null) continue;
        if (aVal == null) return 1;
        if (bVal == null) return -1;
        let cmp: number;
        if (typeof aVal === "string" && typeof bVal === "string") {
          cmp = aVal.localeCompare(bVal);
        } else if (typeof aVal === "number" && typeof bVal === "number") {
          cmp = aVal - bVal;
        } else {
          cmp = String(aVal).localeCompare(String(bVal));
        }
        if (cmp !== 0) return s.direction === "asc" ? cmp : -cmp;
      }
      return 0;
    });
  }, [config.data, sort]);

  const filteredData = useMemo(() => {
    const filterKeys = Object.keys(filters);
    if (filterKeys.length === 0) return sortedData;
    return sortedData.filter((row) => {
      return filterKeys.every((key) => {
        const filter = filters[key];
        const value = row[key];
        if (!filter) return true;
        switch (filter.type) {
          case "text":
            return String(value ?? "").toLowerCase().includes(filter.value.toLowerCase());
          case "select":
            return filter.value.length === 0 || filter.value.includes(String(value ?? ""));
          case "numberRange": {
            const num = Number(value);
            if (!isNaN(filter.min!) && num < filter.min!) return false;
            if (!isNaN(filter.max!) && num > filter.max!) return false;
            return true;
          }
          case "dateRange": {
            const date = new Date(String(value ?? ""));
            if (filter.start && date < new Date(filter.start)) return false;
            if (filter.end && date > new Date(filter.end)) return false;
            return true;
          }
          default:
            return true;
        }
      });
    });
  }, [sortedData, filters]);

  const visibleColumns = useMemo(() => {
    return config.columns
      .filter((c) => !columns.find((cs) => cs.key === c.key)?.hidden)
      .sort((a, b) => {
        const aOrder = columns.find((cs) => cs.key === a.key)?.order ?? 0;
        const bOrder = columns.find((cs) => cs.key === b.key)?.order ?? 0;
        return aOrder - bOrder;
      });
  }, [config.columns, columns]);

  const paginatedData = useMemo(() => {
    const start = (page - 1) * pageSize;
    return filteredData.slice(start, start + pageSize);
  }, [filteredData, page, pageSize]);

  const totalPages = Math.ceil(filteredData.length / pageSize);

  return {
    sort,
    setSort,
    toggleSort,
    filters,
    setFilter,
    clearFilters,
    selection,
    toggleSelect,
    toggleSelectAll,
    clearSelection,
    columns: columns,
    updateColumnWidth,
    toggleColumnVisibility,
    reorderColumns,
    visibleColumns,
    sortedData,
    filteredData,
    paginatedData,
    page,
    setPage,
    pageSize,
    totalPages,
    totalItems: config.totalItems,
    totalFiltered: filteredData.length,
  };
}
