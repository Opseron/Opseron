import React, { useCallback, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { importLeads } from "../api";
import { Check } from "lucide-react";

// ── Types ─────────────────────────────────────────────────────────────────────
interface ParsedRow {
  [col: string]: string;
}

interface ValidatedRow {
  index: number;
  data: Record<string, string>;
  errors: string[];
}

interface ImportResult {
  imported: number;
  skipped: number;
  errors: number;
  errorDetails?: Array<{ row: number; reason: string }>;
}

// ── Constants ─────────────────────────────────────────────────────────────────
const LEAD_FIELDS: Array<{ value: string; label: string; required?: boolean }> = [
  { value: "contactName",  label: "Contact Name",  required: true },
  { value: "contactEmail", label: "Email",          required: true },
  { value: "contactPhone", label: "Phone" },
  { value: "companyName",  label: "Company" },
  { value: "jobTitle",     label: "Job Title" },
  { value: "source",       label: "Source" },
  { value: "status",       label: "Status" },
  { value: "owner",        label: "Owner" },
  { value: "notes",        label: "Notes" },
  { value: "estimatedValue", label: "Est. Value" },
  { value: "website",      label: "Website" },
  { value: "industry",     label: "Industry" },
  { value: "__skip__",     label: "— Skip column —" },
];

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PREVIEW_ROWS = 10;

// ── CSV Parser ────────────────────────────────────────────────────────────────
function parseCSV(text: string): { headers: string[]; rows: ParsedRow[] } {
  const lines = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n").filter(l => l.trim());
  if (lines.length === 0) return { headers: [], rows: [] };

  function parseLine(line: string): string[] {
    const result: string[] = [];
    let cur = "";
    let inQuote = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuote && line[i + 1] === '"') { cur += '"'; i++; }
        else { inQuote = !inQuote; }
      } else if (ch === "," && !inQuote) {
        result.push(cur.trim());
        cur = "";
      } else {
        cur += ch;
      }
    }
    result.push(cur.trim());
    return result;
  }

  const headers = parseLine(lines[0]);
  const rows = lines.slice(1).map(line => {
    const vals = parseLine(line);
    const row: ParsedRow = {};
    headers.forEach((h, i) => { row[h] = vals[i] ?? ""; });
    return row;
  });
  return { headers, rows };
}

// ── Auto-map headers to lead fields ──────────────────────────────────────────
function autoMap(headers: string[]): Record<string, string> {
  const mapping: Record<string, string> = {};
  const normalize = (s: string) => s.toLowerCase().replace(/[\s_-]/g, "");
  const fieldAliases: Record<string, string[]> = {
    contactName:   ["name", "contactname", "fullname", "contact"],
    contactEmail:  ["email", "emailaddress", "contactemail", "mail"],
    contactPhone:  ["phone", "phonenumber", "mobile", "tel", "contactphone"],
    companyName:   ["company", "companyname", "organization", "org", "account"],
    jobTitle:      ["title", "jobtitle", "position", "role"],
    source:        ["source", "leadsource"],
    status:        ["status", "leadstatus"],
    owner:         ["owner", "assignedto", "rep", "salesperson"],
    notes:         ["notes", "note", "comments", "description"],
    estimatedValue:["value", "estimatedvalue", "dealvalue", "amount"],
    website:       ["website", "url", "web"],
    industry:      ["industry", "sector"],
  };
  headers.forEach(h => {
    const norm = normalize(h);
    let matched = "__skip__";
    for (const [field, aliases] of Object.entries(fieldAliases)) {
      if (aliases.includes(norm)) { matched = field; break; }
    }
    mapping[h] = matched;
  });
  return mapping;
}

// ── Validate rows ─────────────────────────────────────────────────────────────
function validateRows(
  rows: ParsedRow[],
  mapping: Record<string, string>,
  seenEmails: Set<string>,
): ValidatedRow[] {
  const localEmails = new Set<string>();
  return rows.map((row, index) => {
    const data: Record<string, string> = {};
    Object.entries(mapping).forEach(([col, field]) => {
      if (field !== "__skip__") data[field] = row[col] ?? "";
    });
    const errors: string[] = [];
    const hasName = (data.contactName ?? "").trim().length > 0;
    const hasEmail = (data.contactEmail ?? "").trim().length > 0;
    if (!hasName && !hasEmail) errors.push("Name or email is required");
    if (hasEmail && !EMAIL_RE.test(data.contactEmail.trim())) errors.push("Invalid email format");
    if (hasEmail) {
      const em = data.contactEmail.trim().toLowerCase();
      if (seenEmails.has(em)) errors.push("Duplicate email (exists in system)");
      if (localEmails.has(em)) errors.push("Duplicate email (in this file)");
      localEmails.add(em);
    }
    return { index, data, errors };
  });
}

// ── Step indicator ────────────────────────────────────────────────────────────
function StepIndicator({ step }: { step: number }) {
  const { t } = useTranslation();
  const steps = [
    t("actions.upload", "Upload"),
    t("actions.configure", "Map Columns"),
    t("actions.preview", "Preview"),
    t("leads.import", "Import"),
  ];
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 0, marginBottom: "var(--space-6)" }}>
      {steps.map((label, i) => {
        const num = i + 1;
        const active = step === num;
        const done = step > num;
        return (
          <React.Fragment key={num}>
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "var(--space-1)" }}>
              <div style={{
                width: "2rem", height: "2rem", borderRadius: "50%",
                display: "flex", alignItems: "center", justifyContent: "center",
                fontWeight: 700, fontSize: "var(--text-sm)",
                background: done ? "var(--op-badge-green)" : active ? "var(--op-accent)" : "var(--op-gray-200)",
                color: done || active ? "var(--op-white)" : "var(--op-muted)",
                transition: "background 0.2s",
              }}>
                {done ? <Check size={14} /> : num}
              </div>
              <span style={{
                fontSize: "var(--text-xs)", fontWeight: active ? 600 : 400,
                color: active ? "var(--op-accent)" : done ? "var(--op-badge-green)" : "var(--op-muted)",
                whiteSpace: "nowrap",
              }}>
                {label}
              </span>
            </div>
            {i < steps.length - 1 && (
              <div style={{
                flex: 1, height: "2px", margin: "0 var(--space-2)", marginBottom: "var(--space-4)",
                background: done ? "var(--op-badge-green)" : "var(--op-gray-200)",
                transition: "background 0.2s",
              }} />
            )}
          </React.Fragment>
        );
      })}
    </div>
  );
}

// ── Step 1: Upload ────────────────────────────────────────────────────────────
function StepUpload({
  onParsed,
}: {
  onParsed: (headers: string[], rows: ParsedRow[], fileName: string) => void;
}) {
  const { t } = useTranslation();
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  const processFile = useCallback((file: File) => {
    setError("");
    if (!file.name.endsWith(".csv") && file.type !== "text/csv") {
      setError(t("form.invalidFormat", "Please upload a CSV file."));
      return;
    }
    const reader = new FileReader();
    reader.onload = e => {
      const text = e.target?.result as string;
      const { headers, rows } = parseCSV(text);
      if (headers.length === 0) { setError(t("errors.loadFailed", "The CSV file appears to be empty.")); return; }
      onParsed(headers, rows, file.name);
    };
    reader.readAsText(file);
  }, [onParsed, t]);

  const onDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files[0];
    if (file) processFile(file);
  }, [processFile]);

  return (
    <div className="op-section-card">
      <div className="op-section-card__header">
        <span className="op-section-card__title">{t("actions.upload", "Upload")} CSV</span>
      </div>
      <div className="op-section-card__body">
        <div
          onDragOver={e => { e.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
          onClick={() => inputRef.current?.click()}
          style={{
            border: `2px dashed ${dragging ? "var(--op-accent)" : "var(--op-border)"}`,
            borderRadius: "var(--radius-lg)",
            padding: "var(--space-12)",
            textAlign: "center",
            cursor: "pointer",
            background: dragging ? "var(--op-info-bg)" : "var(--op-bg)",
            transition: "border-color 0.15s, background 0.15s",
          }}
        >
          <div style={{ fontSize: "3rem", marginBottom: "var(--space-3)", opacity: 0.5 }}>
            <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" style={{ margin: "0 auto" }}>
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>
            </svg>
          </div>
          <p style={{ fontWeight: 600, marginBottom: "var(--space-1)" }}>
            {t("form.dragDrop", "Drag & drop your CSV file here")}
          </p>
          <p style={{ fontSize: "var(--text-sm)", color: "var(--op-muted)", marginBottom: "var(--space-4)" }}>
            {t("form.or", "or")} {t("form.browseFiles", "click to browse")}
          </p>
          <button className="op-btn op-btn--primary" type="button" onClick={e => { e.stopPropagation(); inputRef.current?.click(); }}>
            {t("actions.upload", "Choose File")}
          </button>
          <input
            ref={inputRef}
            type="file"
            accept=".csv,text/csv"
            style={{ display: "none" }}
            onChange={e => { const f = e.target.files?.[0]; if (f) processFile(f); }}
          />
        </div>
        {error && (
          <div className="op-alert op-alert--danger" style={{ marginTop: "var(--space-3)" }}>{error}</div>
        )}
        <div style={{ marginTop: "var(--space-4)", fontSize: "var(--text-xs)", color: "var(--op-muted)" }}>
          <strong>{t("form.supportedFormats", "Supported formats")}: CSV</strong> — {t("form.required", "Required")}: {t("common.name", "name")} {t("common.or", "or")} {t("common.email", "email")}
        </div>
      </div>
    </div>
  );
}

// ── Step 2: Column Mapping ────────────────────────────────────────────────────
function StepMapping({
  headers,
  rows,
  fileName,
  mapping,
  onMappingChange,
  onNext,
  onBack,
}: {
  headers: string[];
  rows: ParsedRow[];
  fileName: string;
  mapping: Record<string, string>;
  onMappingChange: (m: Record<string, string>) => void;
  onNext: () => void;
  onBack: () => void;
}) {
  const usedFields = new Set(Object.values(mapping).filter(v => v !== "__skip__"));

  function setField(col: string, field: string) {
    // If field already mapped to another column, unmap it first
    const updated = { ...mapping };
    if (field !== "__skip__") {
      Object.keys(updated).forEach(k => { if (updated[k] === field && k !== col) updated[k] = "__skip__"; });
    }
    updated[col] = field;
    onMappingChange(updated);
  }

  const mappedCount = Object.values(mapping).filter(v => v !== "__skip__").length;

  return (
    <div className="op-section-card">
      <div className="op-section-card__header">
        <div>
          <span className="op-section-card__title">Map Columns</span>
          <p style={{ fontSize: "var(--text-xs)", color: "var(--op-muted)", marginTop: "var(--space-1)" }}>
            {fileName} · {rows.length} rows · {headers.length} columns detected · {mappedCount} mapped
          </p>
        </div>
      </div>
      <div className="op-section-card__body" style={{ padding: 0 }}>
        <table className="op-table">
          <thead>
            <tr>
              <th style={{ width: "40%" }}>CSV Column</th>
              <th style={{ width: "30%" }}>Sample Values</th>
              <th style={{ width: "30%" }}>Map to Lead Field</th>
            </tr>
          </thead>
          <tbody>
            {headers.map(col => {
              const samples = rows.slice(0, 3).map(r => r[col]).filter(Boolean).join(", ");
              const currentField = mapping[col] ?? "__skip__";
              const isRequired = LEAD_FIELDS.find(f => f.value === currentField)?.required;
              return (
                <tr key={col}>
                  <td>
                    <div style={{ fontWeight: 600, fontSize: "var(--text-sm)" }}>{col}</div>
                    {isRequired && <span className="op-badge op-badge--blue" style={{ fontSize: "0.6rem", marginTop: "2px" }}>required</span>}
                  </td>
                  <td style={{ fontSize: "var(--text-xs)", color: "var(--op-muted)", maxWidth: "12rem", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {samples || <em>empty</em>}
                  </td>
                  <td>
                    <select
                      className="op-input"
                      style={{ width: "100%", fontSize: "var(--text-sm)" }}
                      value={currentField}
                      onChange={e => setField(col, e.target.value)}
                    >
                      {LEAD_FIELDS.map(f => (
                        <option
                          key={f.value}
                          value={f.value}
                          disabled={f.value !== "__skip__" && f.value !== currentField && usedFields.has(f.value)}
                        >
                          {f.label}{f.required ? " *" : ""}
                        </option>
                      ))}
                    </select>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div style={{ padding: "var(--space-4)", display: "flex", justifyContent: "space-between", borderTop: "1px solid var(--op-border)" }}>
        <button className="op-btn op-btn--ghost" onClick={onBack}>← Back</button>
        <button className="op-btn op-btn--primary" onClick={onNext} disabled={mappedCount === 0}>
          Preview Validation →
        </button>
      </div>
    </div>
  );
}

// ── Step 3: Validation Preview ────────────────────────────────────────────────
function StepPreview({
  headers,
  validatedRows,
  mapping,
  onNext,
  onBack,
}: {
  headers: string[];
  validatedRows: ValidatedRow[];
  mapping: Record<string, string>;
  onNext: () => void;
  onBack: () => void;
}) {
  const { t } = useTranslation();
  const mappedCols = headers.filter(h => mapping[h] !== "__skip__");
  const validCount = validatedRows.filter(r => r.errors.length === 0).length;
  const errorCount = validatedRows.filter(r => r.errors.length > 0).length;
  const preview = validatedRows.slice(0, PREVIEW_ROWS);

  return (
    <div className="op-section-card">
      <div className="op-section-card__header">
        <div>
          <span className="op-section-card__title">Validation Preview</span>
          <p style={{ fontSize: "var(--text-xs)", color: "var(--op-muted)", marginTop: "var(--space-1)" }}>
            Showing first {Math.min(PREVIEW_ROWS, validatedRows.length)} of {validatedRows.length} rows
          </p>
        </div>
        <div style={{ display: "flex", gap: "var(--space-3)", alignItems: "center" }}>
          <span className="op-badge op-badge--green">{validCount} valid</span>
          {errorCount > 0 && <span className="op-badge op-badge--red">{errorCount} with errors</span>}
        </div>
      </div>

      {/* Summary bar */}
      <div style={{ padding: "var(--space-3) var(--space-4)", background: "var(--op-bg)", borderBottom: "1px solid var(--op-border)", display: "flex", gap: "var(--space-6)", fontSize: "var(--text-sm)" }}>
        <div>
          <span style={{ fontWeight: 700, color: "var(--op-badge-green)" }}>{validCount}</span>
          <span style={{ color: "var(--op-muted)", marginLeft: "var(--space-1)" }}>rows ready to import</span>
        </div>
        <div>
          <span style={{ fontWeight: 700, color: "var(--op-badge-red)" }}>{errorCount}</span>
          <span style={{ color: "var(--op-muted)", marginLeft: "var(--space-1)" }}>rows with errors (will be skipped)</span>
        </div>
        <div>
          <span style={{ fontWeight: 700 }}>{validatedRows.length}</span>
          <span style={{ color: "var(--op-muted)", marginLeft: "var(--space-1)" }}>total rows</span>
        </div>
      </div>

      <div className="op-section-card__body" style={{ padding: 0, overflowX: "auto" }}>
        <table className="op-table" style={{ fontSize: "var(--text-xs)" }}>
          <thead>
            <tr>
              <th style={{ width: "2.5rem" }}>#</th>
              {mappedCols.map(col => (
                <th key={col}>
                  <div>{col}</div>
                  <div style={{ fontWeight: 400, color: "var(--op-muted)", fontSize: "0.65rem" }}>
                    → {LEAD_FIELDS.find(f => f.value === mapping[col])?.label ?? mapping[col]}
                  </div>
                </th>
              ))}
              <th>Validation</th>
            </tr>
          </thead>
          <tbody>
            {preview.map(row => {
              const hasError = row.errors.length > 0;
              return (
                <tr
                  key={row.index}
                  style={{
                    background: hasError ? "var(--op-danger-bg)" : undefined,
                    borderLeft: hasError ? "3px solid var(--op-danger)" : "3px solid transparent",
                  }}
                >
                  <td style={{ color: "var(--op-muted)", fontWeight: 600 }}>{row.index + 1}</td>
                  {mappedCols.map(col => {
                    const field = mapping[col];
                    const val = row.data[field] ?? "";
                    const isEmailField = field === "contactEmail";
                    const emailInvalid = isEmailField && val && !EMAIL_RE.test(val);
                    return (
                      <td
                        key={col}
                        style={{
                          color: emailInvalid ? "var(--op-badge-red)" : undefined,
                          fontWeight: emailInvalid ? 600 : undefined,
                          maxWidth: "10rem", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
                        }}
                        title={val}
                      >
                        {val || <span style={{ color: "var(--op-muted)", fontStyle: "italic" }}>empty</span>}
                      </td>
                    );
                  })}
                  <td>
                    {hasError ? (
                      <div style={{ color: "var(--op-badge-red)", fontWeight: 600 }}>
                        {row.errors.map((e, i) => <div key={i}>Warning: {e}</div>)}
                      </div>
                    ) : (
                      <span style={{ color: "var(--op-badge-green)" }}>{t("common.ok", "OK")}</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {validatedRows.length > PREVIEW_ROWS && (
          <div style={{ padding: "var(--space-3) var(--space-4)", fontSize: "var(--text-xs)", color: "var(--op-muted)", borderTop: "1px solid var(--op-border)" }}>
            … and {validatedRows.length - PREVIEW_ROWS} more rows (not shown in preview)
          </div>
        )}
      </div>

      <div style={{ padding: "var(--space-4)", display: "flex", justifyContent: "space-between", borderTop: "1px solid var(--op-border)" }}>
        <button className="op-btn op-btn--ghost" onClick={onBack}>← Back</button>
        <button
          className="op-btn op-btn--primary"
          onClick={onNext}
          disabled={validCount === 0}
        >
          Import {validCount} Lead{validCount !== 1 ? "s" : ""} →
        </button>
      </div>
    </div>
  );
}

// ── Step 4: Import ────────────────────────────────────────────────────────────
function StepImport({
  validatedRows,
  mapping,
  onBack,
  onDone,
}: {
  validatedRows: ValidatedRow[];
  mapping: Record<string, string>;
  onBack: () => void;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const [status, setStatus] = useState<"idle" | "loading" | "done" | "error">("idle");
  const [result, setResult] = useState<ImportResult | null>(null);
  const [progress, setProgress] = useState(0);

  const validRows = validatedRows.filter(r => r.errors.length === 0);

  async function handleImport() {
    setStatus("loading");
    setProgress(0);

    // Simulate progress ticks
    const ticker = setInterval(() => {
      setProgress(p => Math.min(p + 10, 90));
    }, 200);

    try {
      const rows = validRows.map(r => r.data);
      const res = await importLeads({ rows, fieldMapping: mapping }) as ImportResult;
      clearInterval(ticker);
      setProgress(100);
      setResult(res);
      setStatus("done");
      toast.success(`${t("leads.import", "Import")}: ${res.imported ?? validRows.length} ${t("leads.list", "leads")} ${t("status.success", "imported successfully")}`);
    } catch {
      clearInterval(ticker);
      setStatus("error");
      toast.error("Import failed — please try again");
    }
  }

  return (
    <div className="op-section-card">
      <div className="op-section-card__header">
        <span className="op-section-card__title">Import Leads</span>
      </div>
      <div className="op-section-card__body">
        {status === "idle" && (
          <div style={{ textAlign: "center", padding: "var(--space-8)" }}>
            <div style={{ marginBottom: "var(--space-4)" }}>
              <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="var(--op-accent, var(--op-accent))" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" style={{ margin: "0 auto" }}>
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>
              </svg>
            </div>
            <h3 style={{ fontWeight: 700, marginBottom: "var(--space-2)" }}>{t("actions.confirm", "Ready to import")}</h3>
            <p style={{ color: "var(--op-muted)", marginBottom: "var(--space-6)" }}>
              <strong>{validRows.length}</strong> {t("leads.list", "lead")}{validRows.length !== 1 ? "s" : ""} {t("actions.confirm", "will be imported")}.
              {validatedRows.length - validRows.length > 0 && (
                <> <strong>{validatedRows.length - validRows.length}</strong> {t("table.noResults", "rows with errors will be skipped")}.</>
              )}
            </p>
            <div style={{ display: "flex", gap: "var(--space-3)", justifyContent: "center" }}>
              <button className="op-btn op-btn--ghost" onClick={onBack}>← {t("actions.back", "Back")}</button>
              <button className="op-btn op-btn--primary" onClick={handleImport}>
                {t("actions.import", "Start Import")}
              </button>
            </div>
          </div>
        )}

        {status === "loading" && (
          <div style={{ textAlign: "center", padding: "var(--space-8)" }}>
            <div className="op-spinner op-spinner--md" style={{ margin: "0 auto var(--space-4)" }} />
            <h3 style={{ fontWeight: 700, marginBottom: "var(--space-4)" }}>{t("actions.loading", "Importing leads…")}</h3>
            <div style={{ maxWidth: "20rem", margin: "0 auto", background: "var(--op-gray-200)", borderRadius: "var(--radius-full)", height: "8px", overflow: "hidden" }}>
              <div style={{
                height: "100%", width: `${progress}%`,
                background: "var(--op-accent)",
                borderRadius: "var(--radius-full)",
                transition: "width 0.2s",
              }} />
            </div>
            <p style={{ marginTop: "var(--space-2)", fontSize: "var(--text-sm)", color: "var(--op-muted)" }}>{progress}%</p>
          </div>
        )}

        {status === "done" && result && (
          <div style={{ textAlign: "center", padding: "var(--space-8)" }}>
            <div style={{ marginBottom: "var(--space-4)" }}>
              <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="var(--op-success, var(--op-chart-5))" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ margin: "0 auto" }}>
                <polyline points="20 6 9 17 4 12"/>
              </svg>
            </div>
            <h3 style={{ fontWeight: 700, marginBottom: "var(--space-4)" }}>{t("status.completed", "Import Complete")}</h3>
            <div style={{ display: "flex", gap: "var(--space-4)", justifyContent: "center", marginBottom: "var(--space-6)" }}>
              <div className="op-section-card" style={{ padding: "var(--space-4) var(--space-6)", minWidth: "7rem" }}>
                <div style={{ fontSize: "1.75rem", fontWeight: 800, color: "var(--op-badge-green)" }}>{result.imported}</div>
                <div style={{ fontSize: "var(--text-xs)", color: "var(--op-muted)", marginTop: "var(--space-1)" }}>{t("status.success", "Imported")}</div>
              </div>
              <div className="op-section-card" style={{ padding: "var(--space-4) var(--space-6)", minWidth: "7rem" }}>
                <div style={{ fontSize: "1.75rem", fontWeight: 800, color: "var(--op-badge-amber)" }}>{result.skipped}</div>
                <div style={{ fontSize: "var(--text-xs)", color: "var(--op-muted)", marginTop: "var(--space-1)" }}>{t("status.warning", "Skipped")}</div>
              </div>
              {result.errors > 0 && (
                <div className="op-section-card" style={{ padding: "var(--space-4) var(--space-6)", minWidth: "7rem" }}>
                  <div style={{ fontSize: "1.75rem", fontWeight: 800, color: "var(--op-badge-red)" }}>{result.errors}</div>
                  <div style={{ fontSize: "var(--text-xs)", color: "var(--op-muted)", marginTop: "var(--space-1)" }}>{t("status.error", "Errors")}</div>
                </div>
              )}
            </div>
            {result.errorDetails && result.errorDetails.length > 0 && (
              <details style={{ textAlign: "left", marginBottom: "var(--space-4)", maxWidth: "30rem", margin: "0 auto var(--space-4)" }}>
                <summary style={{ cursor: "pointer", fontSize: "var(--text-sm)", color: "var(--op-badge-red)", fontWeight: 600 }}>
                  {t("actions.viewDetails", "View error details")} ({result.errorDetails.length})
                </summary>
                <div style={{ marginTop: "var(--space-2)", maxHeight: "10rem", overflowY: "auto", fontSize: "var(--text-xs)", background: "var(--op-danger-bg)", borderRadius: "var(--radius-md)", padding: "var(--space-3)" }}>
                  {result.errorDetails.map((e, i) => (
                    <div key={i}>Row {e.row}: {e.reason}</div>
                  ))}
                </div>
              </details>
            )}
            <button className="op-btn op-btn--primary" onClick={onDone}>{t("actions.viewAll", "View Leads")} →</button>
          </div>
        )}

        {status === "error" && (
          <div style={{ textAlign: "center", padding: "var(--space-8)" }}>
            <div style={{ marginBottom: "var(--space-4)" }}>
              <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="var(--op-danger, var(--op-danger))" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ margin: "0 auto" }}>
                <circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>
              </svg>
            </div>
            <h3 style={{ fontWeight: 700, marginBottom: "var(--space-2)" }}>{t("errors.generic", "Import Failed")}</h3>
            <p style={{ color: "var(--op-muted)", marginBottom: "var(--space-6)" }}>
              {t("errors.serverError", "Something went wrong. Please check your connection and try again.")}
            </p>
            <div style={{ display: "flex", gap: "var(--space-3)", justifyContent: "center" }}>
              <button className="op-btn op-btn--ghost" onClick={onBack}>← {t("actions.back", "Back")}</button>
              <button className="op-btn op-btn--primary" onClick={handleImport}>{t("actions.retry", "Retry")}</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────────
export default function LeadImport() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [step, setStep] = useState(1);
  const [headers, setHeaders] = useState<string[]>([]);
  const [rows, setRows] = useState<ParsedRow[]>([]);
  const [fileName, setFileName] = useState("");
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [validatedRows, setValidatedRows] = useState<ValidatedRow[]>([]);

  function handleParsed(h: string[], r: ParsedRow[], name: string) {
    setHeaders(h);
    setRows(r);
    setFileName(name);
    setMapping(autoMap(h));
    setStep(2);
  }

  function handleMappingNext() {
    // Validate with empty existing-email set (real duplicate check happens server-side)
    const validated = validateRows(rows, mapping, new Set());
    setValidatedRows(validated);
    setStep(3);
  }

  return (
    <div className="op-page">
      {/* Breadcrumb */}
      <nav style={{ fontSize: "var(--text-xs)", color: "var(--op-muted)", marginBottom: "var(--space-3)", display: "flex", gap: "var(--space-1)", alignItems: "center" }}>
        <button className="op-btn op-btn--ghost op-btn--xs" style={{ padding: 0, fontWeight: 400 }} onClick={() => navigate("/leads")}>Leads</button>
        <span>/</span>
        <span style={{ color: "var(--op-text)" }}>Import</span>
      </nav>

      {/* Page Header */}
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">{t("leads.import", "Import Leads")}</h1>
          <p className="op-page-subtitle">Upload a CSV file and map columns to lead fields</p>
        </div>
        <div className="op-header-actions">
          <button className="op-btn op-btn--ghost" onClick={() => navigate("/leads/list")}>← Back to Leads</button>
        </div>
      </div>

      <StepIndicator step={step} />

      {step === 1 && (
        <StepUpload onParsed={handleParsed} />
      )}

      {step === 2 && (
        <StepMapping
          headers={headers}
          rows={rows}
          fileName={fileName}
          mapping={mapping}
          onMappingChange={setMapping}
          onNext={handleMappingNext}
          onBack={() => setStep(1)}
        />
      )}

      {step === 3 && (
        <StepPreview
          headers={headers}
          validatedRows={validatedRows}
          mapping={mapping}
          onNext={() => setStep(4)}
          onBack={() => setStep(2)}
        />
      )}

      {step === 4 && (
        <StepImport
          validatedRows={validatedRows}
          mapping={mapping}
          onBack={() => setStep(3)}
          onDone={() => navigate("/leads/list")}
        />
      )}
    </div>
  );
}