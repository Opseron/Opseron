import React, { useMemo } from "react";
import { ListPageLayout } from "../layout/ListPageLayout";
import { DataGrid } from "./DataGrid";
import { EmptyState } from "./EmptyState";
import { FilterBar } from "./FilterBar";
import { Button } from "../primitives/Button";
import { useServiceData } from "../../hooks/useServiceData";
import type { DataGridColumn, SortState, FilterState, FilterValue } from "../hooks/useDataGrid";
import type { ObjectTypeConfig } from "./ObjectWorkspace";
import type { BreadcrumbItem } from "./ObjectHeader";
import type { ObjectHeaderAction } from "./ObjectHeader";

type ListPageAction = Omit<ObjectHeaderAction, "onClick"> & { onClick: () => void };

export interface ListColumnConfig {
  key: string;
  label: string;
  sortable?: boolean;
  filterable?: boolean;
  width?: number;
  render?: (value: unknown, row: Record<string, unknown>) => React.ReactNode;
}

export interface BulkActionConfig {
  id: string;
  label: string;
  variant?: "primary" | "secondary" | "destructive";
  onClick: (selectedIds: string[]) => void;
}

export interface ObjectListWorkspaceProps {
  objectType: string;
  config: ObjectTypeConfig;
  columns: ListColumnConfig[];
  breadcrumbs?: BreadcrumbItem[];
  pageActions?: ListPageAction[];
  bulkActions?: BulkActionConfig[];
  sortState?: SortState[];
  onSort?: (state: SortState[]) => void;
  filterState?: FilterState;
  onFilter?: (key: string, value: unknown) => void;
  searchQuery?: string;
  onSearchChange?: (query: string) => void;
  onRowClick?: (row: Record<string, unknown>) => void;
  getId?: (row: Record<string, unknown>) => string;
  emptyStateTitle?: string;
  emptyStateDescription?: string;
}

function isRecordRow(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export function ObjectListWorkspace({
  config, columns,
  breadcrumbs, pageActions, bulkActions,
  sortState, onSort, filterState, onFilter,
  searchQuery, onSearchChange,
  onRowClick,
  getId: getIdProp,
  emptyStateTitle, emptyStateDescription,
}: ObjectListWorkspaceProps) {
  const { data: rawData, isLoading, error } = useServiceData<unknown>(config.apiEndpoint);

  const data: Record<string, unknown>[] = useMemo(() => {
    if (!rawData) return [];
    if (Array.isArray(rawData)) return rawData.filter(isRecordRow);
    if (isRecordRow(rawData)) {
      const maybeArray = (rawData as Record<string, unknown>).data ?? (rawData as Record<string, unknown>).items ?? (rawData as Record<string, unknown>).results;
      if (Array.isArray(maybeArray)) return maybeArray.filter(isRecordRow);
    }
    return [];
  }, [rawData]);

  const getId = getIdProp ?? ((row: Record<string, unknown>) => String(row.id ?? row._id ?? ""));

  const datagridColumns: DataGridColumn<Record<string, unknown>>[] = useMemo(() => {
    return columns.map((col) => ({
      key: col.key,
      label: col.label,
      sortable: col.sortable ?? true,
      filterable: col.filterable ?? false,
      width: col.width,
      render: col.render,
      valueFormatter: (value: unknown) => {
        if (value === null || value === undefined) return "\u2014";
        return String(value);
      },
    }));
  }, [columns]);

  const datagridBulkActions = useMemo(() => {
    if (!bulkActions || bulkActions.length === 0) return undefined;
    return (
      <div style={{ display: "flex", gap: "var(--op-space-1)" }}>
        {bulkActions.map((action) => (
          <Button
            key={action.id}
            variant={action.variant === "destructive" ? "destructive" : "secondary"}
            size="xs"
          >
            {action.label}
          </Button>
        ))}
      </div>
    );
  }, [bulkActions]);

  function filterValueToString(v: FilterValue): string {
    if (v.type === "text") return v.value;
    if (v.type === "select") return v.value.join(", ");
    if (v.type === "dateRange") return [v.start, v.end].filter(Boolean).join(" - ");
    if (v.type === "numberRange") return [v.min, v.max].filter((n) => n !== undefined).join(" - ");
    return "";
  }

  function isFilterActive(v: FilterValue): boolean {
    if (v.type === "text") return v.value !== "";
    if (v.type === "select") return v.value.length > 0;
    if (v.type === "dateRange") return !!v.start || !!v.end;
    if (v.type === "numberRange") return v.min !== undefined || v.max !== undefined;
    return false;
  }

  const activeFilters = useMemo(() => {
    if (!filterState) return [];
    return Object.entries(filterState)
      .filter(([, v]) => isFilterActive(v))
      .map(([key, v]) => {
        const col = columns.find((c) => c.key === key);
        return { key, label: col?.label ?? key, value: filterValueToString(v) };
      });
  }, [filterState, columns]);

  const pageActionsNode = useMemo(() => {
    if (!pageActions || pageActions.length === 0) return undefined;
    return (
      <>
        {pageActions.map((action) => (
          <Button key={action.id} variant={action.variant === "primary" ? "primary" : "secondary"} size="sm" onClick={action.onClick}>
            {action.label}
          </Button>
        ))}
      </>
    );
  }, [pageActions]);

  const searchBar = useMemo(() => {
    if (!onSearchChange) return undefined;
    return (
      <input
        aria-label="Search"
        placeholder="Search..."
        value={searchQuery ?? ""}
        onChange={(e) => onSearchChange(e.target.value)}
        style={{
          padding: "var(--op-space-1) var(--op-space-2)",
          fontSize: "var(--op-text-sm)", border: "1px solid var(--op-border)",
          borderRadius: "var(--op-radius-md)", background: "var(--op-surface-input)",
          color: "var(--op-text-primary)", outline: "none", width: "16rem",
        }}
      />
    );
  }, [onSearchChange, searchQuery]);

  const filterBar = useMemo(() => {
    if (activeFilters.length === 0 && !searchBar) return undefined;
    return (
      <div style={{ display: "flex", alignItems: "center", gap: "var(--op-space-2)", flexWrap: "wrap" }}>
        {searchBar}
        {activeFilters.length > 0 && (
          <FilterBar filters={activeFilters} onRemove={() => {}} onClear={() => {}} />
        )}
      </div>
    );
  }, [activeFilters, searchBar]);

  const emptyStateNode = useMemo(() => {
    if (!emptyStateTitle) return undefined;
    return (
      <EmptyState
        title={emptyStateTitle}
        description={emptyStateDescription}
        action={
          pageActions && pageActions.length > 0 ? (
            <Button variant="primary" size="sm" onClick={pageActions[0].onClick}>
              {pageActions[0].label}
            </Button>
          ) : undefined
        }
      />
    );
  }, [emptyStateTitle, emptyStateDescription, pageActions]);

  return (
    <ListPageLayout
      title={config.pluralLabel}
      subtitle={`${data.length} ${config.label.toLowerCase()}${data.length !== 1 ? "s" : ""}`}
      breadcrumbs={breadcrumbs}
      actions={pageActionsNode}
      filters={filterBar}
      loading={isLoading}
      empty={!isLoading && !error && data.length === 0}
      emptyState={emptyStateNode}
    >
      <DataGrid<Record<string, unknown>>
        columns={datagridColumns}
        data={data}
        getId={getId}
        sortState={sortState}
        onSort={onSort}
        filterState={filterState}
        onFilter={onFilter}
        bulkActions={datagridBulkActions}
        onRowClick={onRowClick}
        loading={isLoading}
        error={error ?? undefined}
        emptyMessage={`No ${config.pluralLabel.toLowerCase()} found`}
      />
    </ListPageLayout>
  );
}
