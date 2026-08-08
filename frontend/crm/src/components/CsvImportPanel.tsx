import React, { useState, useRef } from "react";
import { useTranslation } from "react-i18next";
import { useMutation } from "@tanstack/react-query";
import { customFetch } from "@workspace/api-client-react";
import SidePanel from "@shared/components/SidePanel";
import { toast } from "sonner";

type ImportType = "accounts" | "contacts";

interface ImportResult {
  created: number;
  updated: number;
  total: number;
}

interface ImportError {
  row: number;
  message: string;
}

const ACCOUNT_TEMPLATE = `companyName,industry,sizeTier,website,billingAddress
Acme Corp,Technology,enterprise,https://example.com,"123 Main St, San Francisco, CA"
Beta Inc,Finance,medium,https://beta.com,"456 Oak Ave, New York, NY"`;

const CONTACT_TEMPLATE = `firstName,lastName,email,phone,jobTitle
John,Doe,john.doe@acme.com,+1-555-0100,VP of Sales
Jane,Smith,jane.smith@beta.com,+1-555-0200,CTO`;

interface CsvImportPanelProps {
  open: boolean;
  onClose: () => void;
  importType: ImportType;
  onSuccess?: () => void;
}

export function CsvImportPanel({ open, onClose, importType, onSuccess }: CsvImportPanelProps) {
  useTranslation();
  const [csvText, setCsvText] = useState("");
  const [preview, setPreview] = useState<{ headers: string[]; rows: string[][] } | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [errors, setErrors] = useState<ImportError[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const importMutation = useMutation({
    mutationFn: (data: Record<string, string>[]) => {
      const path = importType === "accounts" ? "customers" : "contacts";
      return customFetch<ImportResult>(`/api/crm/csv-import/${path}`, {
        method: "POST",
        body: JSON.stringify(data),
        headers: { "Content-Type": "application/json" },
      });
    },
    onSuccess: (data) => {
      setResult(data as ImportResult);
      setErrors([]);
      toast.success(`Imported ${(data as ImportResult).created} ${importType}`);
      onSuccess?.();
    },
    onError: async (err: unknown) => {
      const e = err as { response?: { data?: { message?: string } } };
      const msg = e.response?.data?.message || "Import failed";
      setErrors([{ row: 0, message: msg }]);
      toast.error(msg);
    },
  });

  function downloadTemplate() {
    const template = importType === "accounts" ? ACCOUNT_TEMPLATE : CONTACT_TEMPLATE;
    const filename = importType === "accounts" ? "accounts-template.csv" : "contacts-template.csv";
    const blob = new Blob([template], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  function parseCsvPreview(text: string): { headers: string[]; rows: string[][] } {
    const lines = text.trim().split(/\r?\n/).filter((l) => l.trim());
    if (lines.length === 0) return { headers: [], rows: [] };
    const headers = lines[0]!.split(",").map((h) => h.trim().replace(/^"|"$/g, ""));
    const rows = lines.slice(1, 6).map((line) =>
      line.split(",").map((v) => v.trim().replace(/^"|"$/g, ""))
    );
    return { headers, rows };
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (evt) => {
      const text = evt.target?.result as string;
      setCsvText(text);
      setPreview(parseCsvPreview(text));
      setResult(null);
      setErrors([]);
    };
    reader.readAsText(file);
  }

  function handleTextChange(e: React.ChangeEvent<HTMLTextAreaElement>) {
    const text = e.target.value;
    setCsvText(text);
    setPreview(parseCsvPreview(text));
    setResult(null);
    setErrors([]);
  }

  async function parseAndImport() {
    if (!csvText.trim()) return;
    const parsed = parseCsvPreview(csvText);
    if (parsed.headers.length === 0) {
      setErrors([{ row: 0, message: "Invalid CSV format" }]);
      return;
    }
    const rows: Record<string, string>[] = parsed.rows.map((row) => {
      const obj: Record<string, string> = {};
      parsed.headers.forEach((h, i) => {
        obj[h] = row[i] || "";
      });
      return obj;
    });
    importMutation.mutate(rows);
  }

  function resetForm() {
    setCsvText("");
    setPreview(null);
    setResult(null);
    setErrors([]);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  return (
    <SidePanel open={open} onClose={onClose} width={600} title={`Import ${importType === "accounts" ? "Accounts" : "Contacts"}`}>
      <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
        {/* Type indicator */}
        <div style={{ padding: "0.75rem", background: "var(--op-accent-lt, #e3f2fd)", borderRadius: 6, fontSize: "0.875rem" }}>
          <strong>Importing:</strong> {importType === "accounts" ? "Accounts" : "Contacts"}
          <button
            onClick={downloadTemplate}
            style={{ marginLeft: "1rem", background: "none", border: "none", color: "var(--op-accent)", cursor: "pointer", fontSize: "0.8125rem", textDecoration: "underline" }}
          >
            Download Template
          </button>
        </div>

        {/* File upload */}
        <div>
          <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 600, marginBottom: "0.5rem" }}>Upload CSV File</label>
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,text/csv"
            onChange={handleFileChange}
            style={{ width: "100%", padding: "0.5rem", border: "1px solid var(--op-border)", borderRadius: 4 }}
          />
          <div style={{ marginTop: "0.75rem" }}>
            <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 600, marginBottom: "0.5rem" }}>Or paste CSV content:</label>
            <textarea
              rows={6}
              value={csvText}
              onChange={handleTextChange}
              placeholder={importType === "accounts"
                ? "companyName,industry,sizeTier,website\nAcme Corp,Technology,enterprise,https://acme.com"
                : "firstName,lastName,email,phone,jobTitle\nJohn,Doe,john@acme.com,+1-555-0100,VP Sales"
              }
              style={{
                width: "100%",
                padding: "0.5rem",
                border: "1px solid var(--op-border)",
                borderRadius: 4,
                fontFamily: "monospace",
                fontSize: "0.75rem",
                resize: "vertical",
              }}
            />
          </div>
        </div>

        {/* Preview */}
        {preview && preview.headers.length > 0 && !result && errors.length === 0 && (
          <div>
            <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 600, marginBottom: "0.5rem" }}>
              Preview (first 5 rows)
            </label>
            <div style={{ overflowX: "auto", maxHeight: 150, border: "1px solid var(--op-border)", borderRadius: 4 }}>
              <table style={{ width: "100%", fontSize: "0.75rem", borderCollapse: "collapse" }}>
                <thead style={{ background: "var(--op-gray-50)" }}>
                  <tr>
                    {preview.headers.map((h) => (
                      <th key={h} style={{ textAlign: "left", padding: "0.5rem", borderBottom: "1px solid var(--op-border)" }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {preview.rows.map((row, i) => (
                    <tr key={i}>
                      {row.map((cell, j) => (
                        <td key={j} style={{ padding: "0.5rem", borderBottom: "1px solid var(--op-border)" }}>{cell || <span style={{ color: "#aaa" }}>—</span>}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Results */}
        {result && (
          <div style={{ padding: "0.75rem", background: "var(--op-success-bg, #e8f5e9)", borderRadius: 6, fontSize: "0.875rem" }}>
            <strong>Import successful!</strong>
            <div style={{ marginTop: "0.25rem" }}>
              Created: {result.created} | Updated: {result.updated} | Total: {result.total}
            </div>
          </div>
        )}

        {errors.length > 0 && (
          <div style={{ padding: "0.75rem", background: "var(--op-danger-bg, #ffebee)", borderRadius: 6, fontSize: "0.875rem" }}>
            <strong style={{ color: "var(--op-danger)" }}>Import failed:</strong>
            <ul style={{ margin: "0.5rem 0 0", paddingLeft: "1rem", color: "var(--op-danger)" }}>
              {errors.map((err, i) => (
                <li key={i}>Row {err.row}: {err.message}</li>
              ))}
            </ul>
          </div>
        )}

        {/* Actions */}
        <div style={{ display: "flex", gap: "0.5rem", justifyContent: "flex-end", marginTop: "0.5rem" }}>
          <button
            className="op-btn op-btn--ghost op-btn--sm"
            onClick={resetForm}
            disabled={!csvText || importMutation.isPending}
          >
            Clear
          </button>
          <button
            className="op-btn op-btn--primary op-btn--sm"
            onClick={parseAndImport}
            disabled={!csvText.trim() || importMutation.isPending}
          >
            {importMutation.isPending ? "Importing..." : `Import ${preview?.rows.length || 0} rows`}
          </button>
        </div>
      </div>
    </SidePanel>
  );
}

export default CsvImportPanel;
