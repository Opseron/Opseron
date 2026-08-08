import { useState, useEffect, useCallback, useRef } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import api from "@shared/lib/apiClient";
import { X } from "lucide-react";

// ── Types ──────────────────────────────────────────────────────────────────────

interface FieldDef {
  key: string;
  label: string;
  type: "string" | "number" | "date" | "boolean" | "uuid";
}

interface SourceObject {
  key: string;
  label: string;
  fields: FieldDef[];
}

interface CustomSchema {
  sourceObjects: SourceObject[];
  operators: { key: string; label: string; valueRequired: boolean }[];
  aggregates: string[];
}

interface AggregateField {
  field: string;
  aggregate: string;
  alias: string;
}

interface ReportFilter {
  field: string;
  operator: string;
  value: string;
}

interface OrderByClause {
  field: string;
  direction: "asc" | "desc";
}

interface ReportRow {
  [key: string]: unknown;
}

interface CustomReportResult {
  rows: ReportRow[];
  rowCount: number;
  executedAt: string;
}

type SortDir = "asc" | "desc" | null;

// ── API helpers ────────────────────────────────────────────────────────────────

async function fetchCustomSchema(): Promise<CustomSchema> {
  const { data } = await api.get("/api/reports/reports/custom/schema");
  return data;
}

async function runCustomReport(payload: {
  sourceObject: string;
  fields: string[];
  aggregates: AggregateField[];
  filters: ReportFilter[];
  groupBy: string[];
  orderBy: OrderByClause[];
  limit: number;
}): Promise<CustomReportResult> {
  const { data } = await api.post("/api/reports/reports/custom", payload);
  return data;
}

async function saveCustomReport(payload: {
  name: string;
  description?: string;
  sourceObject: string;
  fields: string[];
  aggregates: AggregateField[];
  filters: ReportFilter[];
  groupBy: string[];
  orderBy: OrderByClause[];
  limit: number;
}): Promise<{ id: string }> {
  const { data } = await api.post("/api/reports/reports/custom/save", payload);
  return data;
}

// ── Drag-and-drop field list ───────────────────────────────────────────────────

function DraggableFieldList({
  fields,
  selectedFields,
  onAdd,
}: {
  fields: FieldDef[];
  selectedFields: string[];
  onAdd: (field: string) => void;
}) {
  const [search, setSearch] = useState("");

  const filtered = fields.filter(
    (f) =>
      f.label.toLowerCase().includes(search.toLowerCase()) &&
      !selectedFields.includes(f.key),
  );

  return (
    <div className="op-stack op-stack--gap-sm">
      <input
        className="op-input"
        placeholder="Search fields…"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />
      <div className="op-field-list">
        {filtered.length === 0 && (
          <div className="op-field-list__empty">No fields available</div>
        )}
        {filtered.map((f) => (
          <div
            key={f.key}
            draggable
            onDragStart={(e) => e.dataTransfer.setData("fieldKey", f.key)}
            onClick={() => onAdd(f.key)}
            className="op-field-list__item"
            title="Click or drag to add"
          >
            <span>{f.label}</span>
            <span className="op-field-list__type">{f.type}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

// ── Selected fields drop zone ──────────────────────────────────────────────────

function SelectedFieldsZone({
  fields,
  selectedKeys,
  onRemove,
  onDrop,
  label,
}: {
  fields: FieldDef[];
  selectedKeys: string[];
  onRemove: (key: string) => void;
  onDrop: (key: string) => void;
  label: string;
}) {
  const [dragOver, setDragOver] = useState(false);

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        const key = e.dataTransfer.getData("fieldKey");
        if (key) onDrop(key);
      }}
      className={`op-drop-zone ${dragOver ? "op-drop-zone--active" : ""}`}
    >
      {selectedKeys.length === 0 && (
        <div className="op-drop-zone__empty">
          Drag {label} here or click from the list
        </div>
      )}
      <div className="op-inline op-inline--wrap op-inline--gap-sm">
        {selectedKeys.map((key) => {
          const field = fields.find((f) => f.key === key);
          return (
            <span key={key} className="op-chip op-chip--selected">
              {field?.label ?? key}
              <button
                type="button"
                onClick={() => onRemove(key)}
                className="op-chip__remove"
                aria-label={`Remove ${field?.label ?? key}`}
              >
                ×
              </button>
            </span>
          );
        })}
      </div>
    </div>
  );
}

// ── Filter builder ─────────────────────────────────────────────────────────────

function FilterBuilder({
  filters,
  fields,
  operators,
  onChange,
}: {
  filters: ReportFilter[];
  fields: FieldDef[];
  operators: { key: string; label: string; valueRequired: boolean }[];
  onChange: (filters: ReportFilter[]) => void;
}) {
  function add() {
    onChange([
      ...filters,
      { field: fields[0]?.key ?? "", operator: "eq", value: "" },
    ]);
  }
  function remove(i: number) {
    onChange(filters.filter((_, idx) => idx !== i));
  }
  function update(i: number, patch: Partial<ReportFilter>) {
    onChange(filters.map((f, idx) => (idx === i ? { ...f, ...patch } : f)));
  }

  return (
    <div className="op-stack op-stack--gap-sm">
      {filters.map((f, i) => {
        const op = operators.find((o) => o.key === f.operator);
        return (
          <div key={i} className="op-inline op-inline--wrap op-inline--align-center op-inline--gap-sm">
            <select
              className="op-select op-select--sm"
              value={f.field}
              onChange={(e) => update(i, { field: e.target.value })}
            >
              {fields.map((fd) => (
                <option key={fd.key} value={fd.key}>
                  {fd.label}
                </option>
              ))}
            </select>
            <select
              className="op-select op-select--sm"
              value={f.operator}
              onChange={(e) => update(i, { operator: e.target.value })}
            >
              {operators.map((o) => (
                <option key={o.key} value={o.key}>
                  {o.label}
                </option>
              ))}
            </select>
            {op?.valueRequired !== false && (
              <input
                className="op-input op-input--sm"
                value={f.value}
                onChange={(e) => update(i, { value: e.target.value })}
                placeholder={
                  f.operator === "in"
                    ? "val1,val2,val3"
                    : f.operator === "between"
                    ? "min,max"
                    : "value"
                }
              />
            )}
            <button
              type="button"
              className="op-btn op-btn--ghost op-btn--sm op-btn--icon op-btn--danger"
              onClick={() => remove(i)}
            >
              <X size={14} />
            </button>
          </div>
        );
      })}
      <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={add}>
        + Add Filter
      </button>
    </div>
  );
}

// ── Aggregate builder ──────────────────────────────────────────────────────────

function AggregateBuilder({
  aggregates,
  fields,
  availableAggregates,
  onChange,
}: {
  aggregates: AggregateField[];
  fields: FieldDef[];
  availableAggregates: string[];
  onChange: (aggs: AggregateField[]) => void;
}) {
  function add() {
    const f = fields[0]?.key ?? "";
    onChange([
      ...aggregates,
      { field: f, aggregate: "count", alias: `count_${f}` },
    ]);
  }
  function remove(i: number) {
    onChange(aggregates.filter((_, idx) => idx !== i));
  }
  function update(i: number, patch: Partial<AggregateField>) {
    onChange(
      aggregates.map((a, idx) => {
        if (idx !== i) return a;
        const updated = { ...a, ...patch };
        if (!patch.alias) updated.alias = `${updated.aggregate}_${updated.field}`;
        return updated;
      })
    );
  }

  return (
    <div className="op-stack op-stack--gap-sm">
      {aggregates.map((agg, i) => (
        <div key={i} className="op-inline op-inline--wrap op-inline--align-center op-inline--gap-sm">
          <select
            className="op-select op-select--sm"
            value={agg.aggregate}
            onChange={(e) => update(i, { aggregate: e.target.value })}
          >
            {availableAggregates.map((ag) => (
              <option key={ag} value={ag}>
                {ag.toUpperCase()}
              </option>
            ))}
          </select>
          <select
            className="op-select op-select--sm"
            value={agg.field}
            onChange={(e) => update(i, { field: e.target.value })}
          >
            {fields.map((f) => (
              <option key={f.key} value={f.key}>
                {f.label}
              </option>
            ))}
          </select>
          <input
            className="op-input op-input--sm"
            value={agg.alias}
            onChange={(e) => update(i, { alias: e.target.value })}
            placeholder="alias"
          />
          <button
            type="button"
            className="op-btn op-btn--ghost op-btn--sm op-btn--icon op-btn--danger"
            onClick={() => remove(i)}
          >
            <X size={14} />
          </button>
        </div>
      ))}
      <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={add}>
        + Add Aggregate
      </button>
    </div>
  );
}

// ── Results table ──────────────────────────────────────────────────────────────

function ResultsTable({ rows }: { rows: ReportRow[] }) {
  const [sortKey, setSortKey] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<SortDir>(null);

  if (rows.length === 0) {
    return <div className="op-text-center op-text-muted op-py-md op-text-sm">No results</div>;
  }

  const columns = Object.keys(rows[0]!);

  function handleSort(col: string) {
    if (sortKey === col) {
      if (sortDir === "asc") setSortDir("desc");
      else if (sortDir === "desc") {
        setSortKey(null);
        setSortDir(null);
      } else setSortDir("asc");
    } else {
      setSortKey(col);
      setSortDir("asc");
    }
  }

  const sorted = sortKey && sortDir
    ? [...rows].sort((a, b) => {
        const av = a[sortKey] ?? "";
        const bv = b[sortKey] ?? "";
        const cmp = String(av).localeCompare(String(bv), undefined, { numeric: true });
        return sortDir === "asc" ? cmp : -cmp;
      })
    : rows;

  return (
    <div className="op-overflow-x-auto">
      <table className="op-table">
        <thead>
          <tr>
            {columns.map((col) => (
              <th
                key={col}
                onClick={() => handleSort(col)}
                className="op-table-th--sortable"
              >
                {col.replace(/_/g, " ")}
                {sortKey === col ? (sortDir === "asc" ? " ↑" : " ↓") : ""}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sorted.slice(0, 200).map((row, i) => (
            <tr key={i}>
              {columns.map((col) => (
                <td key={col} className="op-text-sm op-truncate op-px-md op-w-200">
                  {String(row[col] ?? "—")}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length > 200 && (
        <div className="op-px-md op-py-xs op-text-xs op-text-muted">
          Showing first 200 of {rows.length} rows
        </div>
      )}
    </div>
  );
}

// ── Main component ─────────────────────────────────────────────────────────────

export default function ReportBuilder() {
  const { t: _t } = useTranslation();
  const navigate = useNavigate();

  // Report definition state
  const [sourceObject, setSourceObject] = useState<string>("");
  const [selectedFields, setSelectedFields] = useState<string[]>([]);
  const [aggregates, setAggregates] = useState<AggregateField[]>([]);
  const [filters, setFilters] = useState<ReportFilter[]>([]);
  const [groupBy, setGroupBy] = useState<string[]>([]);
  const [orderBy, setOrderBy] = useState<OrderByClause[]>([]);
  const [limit, setLimit] = useState(1000);

  // Save state
  const [showSaveModal, setShowSaveModal] = useState(false);
  const [reportName, setReportName] = useState("");
  const [reportDesc, setReportDesc] = useState("");
  const [saveError, setSaveError] = useState<string | null>(null);

  // Live preview debounce
  const previewTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [autoPreview, setAutoPreview] = useState(false);

  const { data: schema, isLoading: schemaLoading } = useQuery({
    queryKey: ["reports", "custom-schema"],
    queryFn: fetchCustomSchema,
  });

  const currentSource = (schema?.sourceObjects ?? []).find((s) => s.key === sourceObject);
  const currentFields = currentSource?.fields ?? [];

  // Reset fields when source changes
  useEffect(() => {
    setSelectedFields([]);
    setAggregates([]);
    setFilters([]);
    setGroupBy([]);
    setOrderBy([]);
  }, [sourceObject]);

  // Initialize source object once schema loads
  useEffect(() => {
    if (schema && !sourceObject && schema.sourceObjects.length > 0) {
      setSourceObject(schema.sourceObjects[0]!.key);
    }
  }, [schema, sourceObject]);

  const previewMutation = useMutation({
    mutationFn: runCustomReport,
  });

  const saveMutation = useMutation({
    mutationFn: saveCustomReport,
    onSuccess: (data: { id: string }) => {
      setShowSaveModal(false);
      navigate(`../reports/${data.id}`);
    },
    onError: (err: Error) => setSaveError(err.message),
  });

  const buildPayload = useCallback(() => ({
    sourceObject,
    fields: selectedFields,
    aggregates,
    filters: filters.map((f) => ({
      ...f,
      value: f.operator === "in"
        ? f.value.split(",").map((v) => v.trim())
        : f.operator === "between"
        ? f.value.split(",").map((v) => v.trim())
        : f.value,
    })),
    groupBy,
    orderBy,
    limit,
  }), [sourceObject, selectedFields, aggregates, filters, groupBy, orderBy, limit]);

  function runPreview() {
    if (!sourceObject || (selectedFields.length === 0 && aggregates.length === 0)) return;
    previewMutation.mutate(buildPayload() as Parameters<typeof runCustomReport>[0]);
  }

  // Auto-preview with debounce
  useEffect(() => {
    if (!autoPreview) return;
    if (previewTimerRef.current) clearTimeout(previewTimerRef.current);
    previewTimerRef.current = setTimeout(runPreview, 800);
    return () => { if (previewTimerRef.current) clearTimeout(previewTimerRef.current); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoPreview, sourceObject, selectedFields, aggregates, filters, groupBy, orderBy, limit]);

  function handleExport(format: "csv" | "xlsx" | "pdf") {
    const payload = buildPayload();
    api.post(`/api/reports/reports/custom/export?format=${format}`, payload, { responseType: "blob" })
      .then(({ data }) => {
        const url = URL.createObjectURL(data as Blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `report-${sourceObject}.${format}`;
        a.click();
        URL.revokeObjectURL(url);
      })
      // eslint-disable-next-line no-console
      .catch(console.error);
  }

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!reportName.trim()) { setSaveError("Report name is required."); return; }
    setSaveError(null);
    saveMutation.mutate({ ...buildPayload() as Parameters<typeof saveCustomReport>[0], name: reportName, description: reportDesc });
  }

  if (schemaLoading) {
    return <div className="op-page"><div className="op-spinner op-spinner--lg op-mx-auto op-my-3xl" /></div>;
  }

  const canPreview = sourceObject && (selectedFields.length > 0 || aggregates.length > 0);

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-header__title">Report Builder</h1>
          <p className="op-page-header__sub">Build custom reports with drag-and-drop fields, filters, and aggregates</p>
        </div>
        <div className="op-page-header__actions op-inline op-inline--align-center op-inline--gap-sm">
          <label className="op-inline op-inline--align-center op-inline--gap-xs op-text-sm op-cursor-pointer">
            <input type="checkbox" checked={autoPreview} onChange={(e) => setAutoPreview(e.target.checked)} />
            Auto-preview
          </label>
          <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={runPreview} disabled={!canPreview || previewMutation.isPending}>
            {previewMutation.isPending ? "Running…" : "▶ Run"}
          </button>
          <button type="button" className="op-btn op-btn--primary op-btn--sm" onClick={() => setShowSaveModal(true)} disabled={!canPreview}>
            Save Report
          </button>
        </div>
      </div>

      <div className="op-grid-weighted">
        {/* Left panel: source + field list */}
        <div className="op-stack op-stack--gap-md">
          <div className="op-card op-card--pad-md">
            <div className="op-form-field op-mb-0">
              <label className="op-form-field__label">Source Object</label>
              <select
                className="op-select"
                value={sourceObject}
                onChange={(e) => setSourceObject(e.target.value)}
              >
                {(schema?.sourceObjects ?? []).map((s) => (
                  <option key={s.key} value={s.key}>{s.label}</option>
                ))}
              </select>
            </div>
          </div>

          {currentFields.length > 0 && (
            <div className="op-card op-card--pad-md">
              <div className="op-text-xs op-font-semibold op-text-muted op-mb-sm">
                AVAILABLE FIELDS
              </div>
              <DraggableFieldList
                fields={currentFields}
                selectedFields={[...selectedFields, ...groupBy]}
                onAdd={(key) => {
                  if (!selectedFields.includes(key)) setSelectedFields((p) => [...p, key]);
                }}
              />
            </div>
          )}
        </div>

        {/* Right panel: builder + preview */}
        <div className="op-stack op-stack--gap-md">
          {/* Fields */}
          <div className="op-card op-card--pad-md">
            <div className="op-text-xs op-font-semibold op-text-muted op-mb-sm">
              SELECTED FIELDS
            </div>
            <SelectedFieldsZone
              fields={currentFields}
              selectedKeys={selectedFields}
              onRemove={(key) => setSelectedFields((p) => p.filter((k) => k !== key))}
              onDrop={(key) => { if (!selectedFields.includes(key)) setSelectedFields((p) => [...p, key]); }}
              label="fields"
            />
          </div>

          {/* Aggregates */}
          <div className="op-card op-card--pad-md">
            <div className="op-text-xs op-font-semibold op-text-muted op-mb-sm">
              AGGREGATES
            </div>
<AggregateBuilder
              aggregates={aggregates}
              fields={currentFields}
              availableAggregates={schema?.aggregates ?? []}
              onChange={setAggregates}
            />
          </div>

          {/* Group By */}
          <div className="op-card op-card--pad-md">
            <div className="op-text-xs op-font-semibold op-text-muted op-mb-sm">
              GROUP BY
            </div>
            <SelectedFieldsZone
              fields={currentFields}
              selectedKeys={groupBy}
              onRemove={(key) => setGroupBy((p) => p.filter((k) => k !== key))}
              onDrop={(key) => { if (!groupBy.includes(key)) setGroupBy((p) => [...p, key]); }}
              label="group-by fields"
            />
          </div>

          {/* Filters */}
          <div className="op-card op-card--pad-md">
            <div className="op-text-xs op-font-semibold op-text-muted op-mb-sm">
              FILTERS
            </div>
            <FilterBuilder
              filters={filters}
              fields={currentFields}
              operators={schema?.operators ?? []}
              onChange={setFilters}
            />
          </div>

          {/* Limit */}
          <div className="op-card op-card--pad-md">
            <div className="op-inline op-inline--align-center op-inline--gap-md">
              <label className="op-form-field__label op-m-0 op-whitespace-nowrap">Row Limit</label>
              <input
                type="number"
                className="op-input op-w-100"
                value={limit}
                min={1}
                max={10000}
                onChange={(e) => setLimit(Math.min(10000, Math.max(1, parseInt(e.target.value) || 1000)))}
              />
            </div>
          </div>

          {/* Preview results */}
          <div className="op-card op-card--pad-md">
            <div className="op-inline op-inline--align-center op-inline--justify-between op-mb-md">
              <div className="op-text-xs op-font-semibold op-text-muted">
                PREVIEW
                {previewMutation.data && (
                  <span className="op-font-normal op-ml-sm">
                    — {previewMutation.data.rowCount} rows
                  </span>
                )}
              </div>
              {previewMutation.data && (
                <div className="op-inline op-inline--gap-sm">
                  {(["csv", "xlsx", "pdf"] as const).map((fmt) => (
                    <button key={fmt} type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={() => handleExport(fmt)}>
                      {fmt.toUpperCase()}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {previewMutation.isPending && (
              <div className="op-spinner op-spinner--md op-mx-auto op-my-lg" />
            )}
            {previewMutation.isError && (
              <div className="op-alert op-alert--danger op-text-sm">
                {(previewMutation.error as Error).message}
              </div>
            )}
            {!previewMutation.isPending && previewMutation.data && (
              <ResultsTable rows={previewMutation.data.rows} />
            )}
            {!previewMutation.isPending && !previewMutation.data && !previewMutation.isError && (
              <div className="op-text-center op-text-muted op-text-sm op-py-lg">
                Select fields and click Run to preview results
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Save modal */}
      {showSaveModal && (
        <div
          className="op-overlay"
          onClick={(e) => { if (e.target === e.currentTarget) setShowSaveModal(false); }}
        >
          <div className="op-card op-card--pad-lg op-w-400 op-max-w-full">
            <h2 className="op-text-base op-font-semibold op-mb-md">Save Report</h2>
            <form onSubmit={handleSave}>
              <div className="op-form-field">
                <label className="op-form-field__label" htmlFor="report-name">Name</label>
                <input
                  id="report-name"
                  className="op-input"
                  value={reportName}
                  onChange={(e) => setReportName(e.target.value)}
                  placeholder="e.g. Monthly Revenue by Stage"
                  required
                />
              </div>
              <div className="op-form-field">
                <label className="op-form-field__label" htmlFor="report-desc">Description (optional)</label>
                <input
                  id="report-desc"
                  className="op-input"
                  value={reportDesc}
                  onChange={(e) => setReportDesc(e.target.value)}
                  placeholder="What does this report show?"
                />
              </div>
              {saveError && <div className="op-alert op-alert--danger op-text-sm op-mb-md">{saveError}</div>}
              <div className="op-form-actions op-form-actions--right">
                <button type="button" className="op-btn op-btn--ghost" onClick={() => setShowSaveModal(false)}>Cancel</button>
                <button type="submit" className="op-btn op-btn--primary" disabled={saveMutation.isPending}>
                  {saveMutation.isPending ? "Saving…" : "Save"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}