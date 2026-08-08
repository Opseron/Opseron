import React, { useState, useRef } from "react";
import { useTranslation } from "react-i18next";
import { useMutation } from "@tanstack/react-query";
import api from "@shared/lib/apiClient";
import { toast } from "sonner";

const IMPORT_TYPES = [
  { value: "accounts", label: "Accounts / Companies" },
  { value: "contacts", label: "Contacts" },
  { value: "products", label: "Products" },
  { value: "employees", label: "Employees" },
];

interface ImportError {
  row: number;
  field: string;
  message: string;
}

interface ImportResult {
  importJobId: string;
  status: string;
  totalRows: number;
  imported: number;
  skipped: number;
  errorCount: number;
  errors?: ImportError[];
}

interface FieldMapping {
  sourceField: string;
  targetField: string;
}

interface UploadPreview {
  entityType: string;
  totalRows: number;
  headers: string[];
  suggestedMappings: FieldMapping[];
}

export default function DataImportSettings() {
  const { t: _t } = useTranslation();
  const [type, setType] = useState("accounts");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<UploadPreview | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [importing, setImporting] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const uploadMutation = useMutation({
    mutationFn: async (f: File): Promise<UploadPreview> => {
      const form = new FormData();
      form.append("file", f);
      return api.post(`/api/import/${type}/upload`, form).then(r => r.data);
    },
    onSuccess: (data) => {
      setPreview(data);
      setResult(null);
      toast.success(`File parsed: ${data.totalRows} rows, ${data.suggestedMappings.length} columns auto-mapped`);
    },
    onError: () => toast.error("Failed to parse file — check the CSV format"),
  });

  const executeImport = async () => {
    if (!file) return;
    setImporting(true);
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("fieldMappings", JSON.stringify(preview?.suggestedMappings ?? []));
      const data = await api.post(`/api/import/${type}/execute`, form).then(r => r.data as ImportResult);
      setResult(data);
      setFile(null);
      setPreview(null);
      if (fileRef.current) fileRef.current.value = "";
      toast.success(`Import complete: ${data.imported} records imported`);
    } catch {
      toast.error("Import failed — check your CSV format and field mappings");
    } finally {
      setImporting(false);
    }
  };

  return (
    <div style={{ display: "grid", gap: "1.25rem", maxWidth: "40rem" }}>
      <div className="op-section-card">
        <div className="op-section-card__header"><h3 className="op-section-card__title">Import CSV Data</h3></div>
        <div className="op-section-card__body" style={{ display: "grid", gap: "1rem" }}>
          <div style={{ display: "flex", flexDirection: "column", gap: "0.25rem", flex: 1, minWidth: "10rem" }}>
            <label className="op-form-label">Data type</label>
            <select className="op-select" value={type} onChange={e => { setType(e.target.value); setResult(null); setPreview(null); }}>
              {IMPORT_TYPES.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
            </select>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: "0.25rem", flex: 1, minWidth: "10rem" }}>
            <label className="op-form-label">CSV file</label>
            <input ref={fileRef} type="file" accept=".csv,.xlsx" className="op-input" style={{ padding: "0.375rem" }}
              onChange={e => { setFile(e.target.files?.[0] ?? null); setResult(null); setPreview(null); }} />
            <span className="form-hint">UTF-8 encoded CSV (or XLSX) with header row — download a template below</span>
          </div>
          <div style={{ display: "flex", gap: "0.5rem" }}>
            <button className="op-btn op-btn--ghost" disabled={!file || uploadMutation.isPending} onClick={() => file && uploadMutation.mutate(file)}>
              {uploadMutation.isPending ? "Parsing…" : "Parse & preview"}
            </button>
            <button className="op-btn op-btn--primary" disabled={!file || importing} onClick={executeImport}>
              {importing ? "Importing…" : "Import"}
            </button>
          </div>
        </div>
      </div>

      {preview && (
        <div className="op-section-card">
          <div className="op-section-card__header"><h3 className="op-section-card__title">Preview</h3></div>
          <div className="op-section-card__body" style={{ display: "grid", gap: "0.5rem", fontSize: "0.8125rem" }}>
            <div>{preview.totalRows} rows · detected columns: <code style={{ fontFamily: "var(--font-mono)", fontSize: "0.75rem" }}>{preview.headers.join(", ")}</code></div>
            {preview.suggestedMappings.length > 0 && (
              <div>Auto-mapped columns: <code style={{ fontFamily: "var(--font-mono)", fontSize: "0.75rem" }}>{preview.suggestedMappings.map(m => `${m.sourceField} → ${m.targetField}`).join(", ")}</code></div>
            )}
          </div>
        </div>
      )}

      {result && (
        <div className="op-section-card">
          <div className="op-section-card__header"><h3 className="op-section-card__title">Import Result</h3></div>
          <div className="op-section-card__body" style={{ display: "grid", gap: "0.5rem" }}>
            <div style={{ display: "flex", gap: "1rem" }}>
              <span className="op-badge badge-green">{result.imported} imported</span>
              {result.skipped > 0 && <span className="op-badge badge-neutral">{result.skipped} skipped</span>}
              {result.errorCount > 0 && <span className="op-badge badge-red">{result.errorCount} errors</span>}
            </div>
            {result.errors && result.errors.length > 0 && (
              <div style={{ marginTop: "0.5rem" }}>
                <div style={{ fontSize: "0.75rem", fontWeight: 600, color: "var(--op-text-muted)", marginBottom: "0.25rem" }}>Errors</div>
                <ul style={{ margin: 0, paddingLeft: "1.25rem", fontSize: "0.8125rem", color: "var(--op-danger-500)" }}>
                  {result.errors.slice(0, 10).map((e, i) => <li key={i}>Row {e.row} · {e.field}: {e.message}</li>)}
                  {result.errors.length > 10 && <li>…and {result.errors.length - 10} more</li>}
                </ul>
              </div>
            )}
          </div>
        </div>
      )}

      <div className="op-section-card">
        <div className="op-section-card__header"><h3 className="op-section-card__title">Download Templates</h3></div>
        <div className="op-section-card__body" style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem" }}>
          {IMPORT_TYPES.map(t => (
            <a key={t.value} href={`/api/import/${t.value}/template`} className="op-btn op-btn--ghost op-btn--sm" download>
              {t.label} template
            </a>
          ))}
        </div>
      </div>
    </div>
  );
}
