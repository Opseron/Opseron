import { useTranslation } from "react-i18next";
import React, { useState } from "react";

interface ExportFilters {
  category: string;
  status: string;
  dateFrom: string;
  dateTo: string;
  format: "csv" | "json";
}

const EMPTY_FILTERS: ExportFilters = {
  category: "",
  status: "",
  dateFrom: "",
  dateTo: "",
  format: "csv",
};

export default function BulkExport() {
  const { t } = useTranslation();
  const [filters, setFilters] = useState<ExportFilters>(EMPTY_FILTERS);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function setFilter<K extends keyof ExportFilters>(key: K, value: ExportFilters[K]) {
    setFilters((f) => ({ ...f, [key]: value }));
    setError(null);
  }

  async function handleExport(e: React.FormEvent) {
    e.preventDefault();
    setExporting(true);
    setError(null);

    try {
      const params = new URLSearchParams();
      if (filters.category) params.set("category", filters.category);
      if (filters.status)   params.set("status",   filters.status);
      if (filters.dateFrom) params.set("dateFrom", filters.dateFrom);
      if (filters.dateTo)   params.set("dateTo",   filters.dateTo);
      params.set("format", filters.format);

      const res = await fetch(`/api/catalog/bulk-export?${params}`, {
        headers: { "x-tenant-id": sessionStorage.getItem("tenantId") ?? localStorage.getItem("tenantId") ?? "" },
      });
      if (!res.ok) { setError(`Export failed (${res.status})`); return; }

      const disposition = res.headers.get("Content-Disposition") ?? "";
      const match = disposition.match(/filename="?([^";\n]+)"?/);
      const filename = match?.[1] ?? `catalog-export.${filters.format}`;

      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      setError("Network error — please try again.");
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">{t('catalog.bulkExport')}</h1>
          <p className="op-page-subtitle">Export products and SKUs as CSV or JSON</p>
        </div>
      </div>

      <div className="op-section-card" style={{ padding: "1.5rem", maxWidth: "640px" }}>
        <form onSubmit={handleExport}>
          <div style={{display:"flex",gap:"var(--op-space-3)",flexWrap:"wrap"}}>
            <div className="op-form-group">
              <label className="op-form-label" htmlFor="be-category">{t('common.category')}</label>
              <input
                id="be-category"
                className="op-input"
                placeholder="All categories"
                value={filters.category}
                onChange={(e) => setFilter("category", e.target.value)}
              />
            </div>

            <div className="op-form-group">
              <label className="op-form-label" htmlFor="be-status">Lifecycle Status</label>
              <select
                id="be-status"
                className="op-input"
                value={filters.status}
                onChange={(e) => setFilter("status", e.target.value)}
              >
                <option value="">All statuses</option>
                <option value="concept">Concept</option>
                <option value="active">{t('status.active')}</option>
                <option value="end_of_life">End of Life</option>
                <option value="discontinued">Discontinued</option>
              </select>
            </div>

            <div className="op-form-group">
              <label className="op-form-label" htmlFor="be-date-from">Created From</label>
              <input
                id="be-date-from"
                className="op-input"
                type="date"
                value={filters.dateFrom}
                onChange={(e) => setFilter("dateFrom", e.target.value)}
              />
            </div>

            <div className="op-form-group">
              <label className="op-form-label" htmlFor="be-date-to">Created To</label>
              <input
                id="be-date-to"
                className="op-input"
                type="date"
                value={filters.dateTo}
                onChange={(e) => setFilter("dateTo", e.target.value)}
              />
            </div>

            <div className="op-form-group">
              <label className="op-form-label" htmlFor="be-format">Export Format</label>
              <select
                id="be-format"
                className="op-input"
                value={filters.format}
                onChange={(e) => setFilter("format", e.target.value as "csv" | "json")}
              >
                <option value="csv">CSV</option>
                <option value="json">JSON</option>
              </select>
            </div>
          </div>

          {error && (
            <div className="op-alert op-alert--danger" role="alert" style={{ marginBottom: "1rem" }}>
              {error}
            </div>
          )}

          <div className="op-form-actions">
            <button type="submit" className="op-btn op-btn--primary" disabled={exporting}>
              {exporting ? "Exporting…" : `${t('actions.export')} as ${filters.format.toUpperCase()}`}
            </button>
            <button
              type="button"
              className="op-btn op-btn--ghost"
              onClick={() => { setFilters(EMPTY_FILTERS); setError(null); }}
            >
              Reset Filters
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

