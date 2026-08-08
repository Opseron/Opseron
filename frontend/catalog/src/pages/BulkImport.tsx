import { customFetch } from "@workspace/api-client-react";
import { useTranslation } from "react-i18next";
import React, { useRef, useState } from "react";
import { DataTable } from "@shared/components/data/DataTable";
import type { Column } from "@shared/components/data/DataTable";

interface ImportError {
  [key: string]: unknown;
  id: string; // synthetic key for DataTable
  row: number;
  field: string;
  message: string;
}

interface ImportSuccess {
  jobId: string;
  created: number;
  updated: number;
}

type UploadState =
  | { status: "idle" }
  | { status: "uploading" }
  | { status: "error"; errors: ImportError[] }
  | { status: "success"; result: ImportSuccess };

const ERROR_COLUMNS: Column<ImportError>[] = [
  { key: "row",     header: "Row",     width: "80px" },
  { key: "field",   header: "Field",   width: "160px" },
  { key: "message", header: "Message" },
];

export default function BulkImport() {
  const { t } = useTranslation();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploadState, setUploadState] = useState<UploadState>({ status: "idle" });

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0] ?? null;
    setSelectedFile(file);
    setUploadState({ status: "idle" });
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedFile) return;

    setUploadState({ status: "uploading" });

    try {
      const formData = new FormData();
      formData.append("file", selectedFile);

      const data = await customFetch("/api/catalog/bulk-import", {
        method: "POST",
        body: formData,
      });

      const d = data as Record<string, unknown>;
      if (d?.errors) {
        const rawErrors: { row: number; field: string; message: string }[] = d.errors as { row: number; field: string; message: string }[];
        const errors: ImportError[] = rawErrors.map((err, i) => ({ ...err, id: String(i) }));
        setUploadState({ status: "error", errors });
        return;
      }
      if (d?.error) {
        const errors: ImportError[] = [{ id: "0", row: 0, field: "—", message: String(d.error) }];
        setUploadState({ status: "error", errors });
        return;
      }

      setUploadState({
        status: "success",
        result: { jobId: String(d.jobId ?? ""), created: Number(d.created ?? 0), updated: Number(d.updated ?? 0) },
      });
      // Reset file input
      if (fileInputRef.current) fileInputRef.current.value = "";
      setSelectedFile(null);
    } catch {
      setUploadState({
        status: "error",
        errors: [{ id: "0", row: 0, field: "—", message: "Network error — please try again." }],
      });
    }
  }

  function reset() {
    setUploadState({ status: "idle" });
    setSelectedFile(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">{t('catalog.bulkImport')}</h1>
          <p className="op-page-subtitle">Upload a CSV or JSON file to import products and SKUs in bulk</p>
        </div>
      </div>

      <div className="op-section-card" style={{ padding: "1.5rem", maxWidth: "600px" }}>
        <form onSubmit={handleSubmit}>
          <div className="op-form-field">
            <label className="op-form-field__label" htmlFor="bulk-import-file">
              Select file <span style={{ color: "var(--op-muted)", fontWeight: 400 }}>(CSV or JSON)</span>
            </label>
            <input
              id="bulk-import-file"
              ref={fileInputRef}
              className="op-input"
              type="file"
              accept=".csv,.json,text/csv,application/json"
              onChange={handleFileChange}
              required
            />
          </div>

          <div className="op-form-actions">
            <button
              type="submit"
              className="op-btn op-btn--primary"
              disabled={!selectedFile || uploadState.status === "uploading"}
            >
              {uploadState.status === "uploading" ? "Uploading…" : t('actions.import')}
            </button>
            {uploadState.status !== "idle" && (
              <button type="button" className="op-btn op-btn--ghost" onClick={reset}>Reset</button>
            )}
          </div>
        </form>
      </div>

      {/* Success summary */}
      {uploadState.status === "success" && (
        <div className="op-section-card" style={{ padding: "1.5rem", marginTop: "1.5rem", maxWidth: "600px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "0.75rem", marginBottom: "1rem" }}>
            <span className="op-badge op-badge--success" style={{ fontSize: "1rem", padding: "0.4rem 0.75rem" }}>
              Import Successful
            </span>
          </div>
          <div className="op-stats-grid op-grid op-grid--2">
            <div className="op-stat-card op-card op-card--pad-md">
              <div>
                <div className="op-stat-card__label">Records Created</div>
                <div className="op-stat-card__value">{uploadState.result.created}</div>
              </div>
            </div>
            <div className="op-stat-card op-card op-card--pad-md">
              <div>
                <div className="op-stat-card__label">Records Updated</div>
                <div className="op-stat-card__value">{uploadState.result.updated}</div>
              </div>
            </div>
          </div>
          {uploadState.result.jobId && (
            <p style={{ marginTop: "0.75rem", fontSize: "0.85rem", color: "var(--op-muted)" }}>
              Job ID: {uploadState.result.jobId}
            </p>
          )}
        </div>
      )}

      {/* Validation error table */}
      {uploadState.status === "error" && uploadState.errors.length > 0 && (
        <div style={{ marginTop: "1.5rem" }}>
          <div className="op-section__header">
            <h2 className="op-section__title" style={{ color: "var(--op-danger)" }}>
              Import Failed — {uploadState.errors.length} {uploadState.errors.length !== 1 ? "errors" : "error"}
            </h2>
          </div>
          <p style={{ marginBottom: "0.75rem", color: "var(--op-muted)" }}>
            No records were imported. Fix the errors below and re-upload the file.
          </p>
          <DataTable<ImportError>
            columns={ERROR_COLUMNS}
            data={uploadState.errors}
            emptyMessage="No errors."
          />
        </div>
      )}
    </div>
  );
}

