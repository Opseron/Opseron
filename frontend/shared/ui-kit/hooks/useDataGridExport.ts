import type { DataGridColumn } from "./useDataGrid";

type RowData = Record<string, unknown>;

function escapeCsv(value: string): string {
  if (value.includes(",") || value.includes('"') || value.includes("\n")) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export function exportToCsv<T extends RowData>(
  columns: DataGridColumn<T>[],
  data: T[],
  filename = "export.csv",
): void {
  const headers = columns.map((c) => escapeCsv(c.label)).join(",");
  const rows = data.map((row) =>
    columns
      .map((c) => {
        const val = row[c.key];
        return escapeCsv(String(val ?? ""));
      })
      .join(","),
  );
  const csv = [headers, ...rows].join("\n");
  downloadBlob(csv, filename, "text/csv;charset=utf-8;");
}

export function exportToJson<T extends RowData>(
  data: T[],
  filename = "export.json",
): void {
  const json = JSON.stringify(data, null, 2);
  downloadBlob(json, filename, "application/json;charset=utf-8;");
}

export function exportToHtml<T extends RowData>(
  columns: DataGridColumn<T>[],
  data: T[],
  filename = "export.html",
): void {
  const headers = columns.map((c) => `<th>${c.label}</th>`).join("");
  const rows = data
    .map(
      (row) =>
        `<tr>${columns.map((c) => `<td>${String(row[c.key] ?? "")}</td>`).join("")}</tr>`,
    )
    .join("");
  const html = `<html><body><table><thead><tr>${headers}</tr></thead><tbody>${rows}</tbody></table></body></html>`;
  downloadBlob(html, filename, "text/html;charset=utf-8;");
}

function downloadBlob(content: string, filename: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function useDataGridExport<T extends RowData>() {
  return {
    exportCsv: (columns: DataGridColumn<T>[], data: T[], filename?: string) =>
      exportToCsv(columns, data, filename),
    exportJson: (data: T[], filename?: string) =>
      exportToJson(data, filename),
    exportHtml: (columns: DataGridColumn<T>[], data: T[], filename?: string) =>
      exportToHtml(columns, data, filename),
  };
}
