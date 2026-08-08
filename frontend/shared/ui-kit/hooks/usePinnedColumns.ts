import { useMemo } from "react";
import type { DataGridColumn, ColumnState } from "./useDataGrid";

/**
 * Partition columns into pinned-left, pinned-right, and scrollable groups
 * based on column state. Returns ordered arrays for rendering.
 */
export function usePinnedColumns<T>(
  columns: DataGridColumn<T>[],
  columnState: ColumnState[],
) {
  return useMemo(() => {
    const left: DataGridColumn<T>[] = [];
    const center: DataGridColumn<T>[] = [];
    const right: DataGridColumn<T>[] = [];

    const ordered = [...columns].sort((a, b) => {
      const aCs = columnState.find((cs) => cs.key === a.key);
      const bCs = columnState.find((cs) => cs.key === b.key);
      return (aCs?.order ?? 0) - (bCs?.order ?? 0);
    });

    for (const col of ordered) {
      const state = columnState.find((cs) => cs.key === col.key);
      const pin = state?.pinned ?? col.pinned ?? false;
      if (pin === "left") left.push(col);
      else if (pin === "right") right.push(col);
      else center.push(col);
    }

    return { left, center, right };
  }, [columns, columnState]);
}

export function getPinnedGridTemplate(
  leftWidths: string[],
  centerWidths: string[],
  rightWidths: string[],
  checkboxWidth: string | null,
): string {
  const parts: string[] = [];
  if (checkboxWidth) parts.push(checkboxWidth);
  parts.push(...leftWidths, ...centerWidths, ...rightWidths);
  return parts.join(" ");
}
