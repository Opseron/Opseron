import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import api from "@shared/lib/apiClient";
import { formatNumber, formatDate } from "@shared/src/lib/formatters";
import {
  Plus,
  Pencil,
  Trash2,
  X,
  Play,
  Bell,
  RefreshCw,
  Eye,
} from "lucide-react";

// ── Types ──────────────────────────────────────────────────────────────────────

export interface KpiRow {
  id: string;
  code: string;
  name: string;
  category?: string | null;
  description?: string | null;
  calculation_type?: string;
  formula?: unknown;
  source_module?: string | null;
  unit?: string | null;
  currency?: string | null;
  target?: number | string | null;
  targets?: unknown;
  thresholds?: unknown;
  owner_id?: string | null;
  is_active?: boolean;
  version?: number | string | null;
  created_at?: string | null;
  updated_at?: string | null;
  current_value?: number | string | null;
  history_currency?: string | null;
  last_computed_at?: string | null;
  calculationType?: string;
  sourceModule?: string | null;
  isActive?: boolean;
  createdAt?: string | null;
  updatedAt?: string | null;
}

export interface CatalogMetric {
  key: string;
  label: string;
  category: string;
  description: string;
  computable?: boolean;
}

export interface CalculationType {
  key: string;
  label: string;
  description: string;
}

export interface HistoryPoint {
  id?: string;
  value: number | string;
  currency?: string | null;
  branch_id?: string | null;
  period_start?: string | null;
  period_end?: string | null;
  computed_at?: string | null;
}

export interface AlertRule {
  id: string;
  kpi_id?: string;
  level: string;
  operator: string;
  threshold: number;
  notify_emails?: string[] | null;
  workflow_trigger?: string | null;
  is_enabled?: boolean;
  last_triggered_at?: string | null;
  trigger_count?: number;
  created_at?: string | null;
}

export interface RecentAlert {
  id: string;
  kpi_id?: string;
  level: string;
  operator: string;
  threshold?: number;
  notify_emails?: string[] | null;
  workflow_trigger?: string | null;
  last_triggered_at?: string | null;
  trigger_count?: number;
  kpi_name?: string | null;
  kpi_code?: string | null;
  unit?: string | null;
  currency?: string | null;
}

export interface ThresholdRule {
  level: "warning" | "critical";
  operator: "lt" | "gt" | "lte" | "gte" | "eq" | "neq";
  value: number;
}

const KPI_CATEGORIES = ["finance", "sales", "operations", "hr", "customers", "exec"] as const;
const UNIT_OPTIONS = ["currency", "%", "count", "days", "ratio"] as const;

const FORMULA_PLACEHOLDERS: Record<string, string> = {
  sum: `{
  "sourceObject": "leads",
  "field": "estimated_value",
  "filters": [{ "field": "status", "operator": "eq", "value": "won" }]
}`,
  average: `{
  "sourceObject": "leads",
  "field": "estimated_value",
  "filters": []
}`,
  count: `{
  "sourceObject": "leads",
  "filters": []
}`,
  min: `{
  "sourceObject": "leads",
  "field": "estimated_value",
  "filters": []
}`,
  max: `{
  "sourceObject": "leads",
  "field": "estimated_value",
  "filters": []
}`,
  ratio: `{
  "numerator": { "metric": "revenue" },
  "denominator": { "metric": "pipeline" }
}`,
  percentage: `{
  "numerator": { "metric": "quote_win_rate" },
  "denominator": { "metric": "revenue" }
}`,
  growth: `{
  "metric": "revenue"
}`,
  rolling: `{
  "metric": "revenue",
  "window": 3
}`,
  moving: `{
  "metric": "revenue",
  "window": 3
}`,
  trend: `{
  "metric": "revenue",
  "window": 12
}`,
  yoy: `{
  "metric": "revenue"
}`,
  mom: `{
  "metric": "revenue"
}`,
  qoq: `{
  "metric": "revenue"
}`,
  custom: `{
  "expression": "revenue / (pipeline + 1)"
}`,
  cross_module: `{
  "op": "add",
  "metrics": ["revenue", "pipeline"]
}`,
};

// ── Row accessors (backend returns snake_case; tolerate camelCase) ─────────────

function kpiCalcType(k: KpiRow): string {
  return k.calculation_type ?? k.calculationType ?? "sum";
}

function kpiActive(k: KpiRow): boolean {
  return k.is_active ?? k.isActive ?? true;
}

function kpiVersion(k: KpiRow): number {
  const raw = k.version ?? 1;
  const n = typeof raw === "number" ? raw : parseInt(String(raw), 10);
  return Number.isFinite(n) ? n : 1;
}

function kpiUpdatedAt(k: KpiRow): string {
  return k.updated_at ?? k.updatedAt ?? k.created_at ?? k.createdAt ?? "";
}

function kpiUnit(k: KpiRow): string {
  return k.unit ?? "count";
}

function kpiCurrency(k: KpiRow): string {
  return k.currency ?? "USD";
}

function kpiTargetNumber(k: KpiRow): number | null {
  const raw = k.target;
  if (raw === null || raw === undefined || raw === "") return null;
  const n = typeof raw === "number" ? raw : parseFloat(String(raw));
  return Number.isFinite(n) ? n : null;
}

function formatKpiValue(value: number | string | null | undefined, unit: string, currency: string): string {
  if (value === null || value === undefined || value === "") return "—";
  const n = typeof value === "number" ? value : parseFloat(String(value));
  if (Number.isNaN(n)) return String(value);
  if (unit === "currency") {
    return new Intl.NumberFormat(undefined, { style: "currency", currency, maximumFractionDigits: 2 }).format(n);
  }
  if (unit === "%") return `${formatNumber(n, { maximumFractionDigits: 1 })}%`;
  return formatNumber(n, { maximumFractionDigits: 2 });
}

function categoryBadgeClass(category: string | null | undefined): string {
  switch (category) {
    case "finance": return "op-badge--success";
    case "sales": return "op-badge--info";
    case "operations": return "op-badge--warning";
    case "hr": return "op-badge--purple";
    case "customers": return "op-badge--teal";
    case "exec": return "op-badge--danger";
    default: return "op-badge--neutral";
  }
}

function levelBadgeClass(level: string): string {
  return level === "critical" ? "op-badge--danger" : "op-badge--warning";
}

function errMsg(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

// ── API helpers ────────────────────────────────────────────────────────────────

async function fetchKpis(): Promise<KpiRow[]> {
  const { data } = await api.get("/api/reports/kpis");
  const rows = Array.isArray(data) ? data : (data as { rows?: unknown })?.rows;
  return (Array.isArray(rows) ? rows : []) as KpiRow[];
}

async function fetchCatalog(): Promise<{ metrics: CatalogMetric[]; calculationTypes: CalculationType[] }> {
  const { data } = await api.get("/api/reports/kpis/catalog");
  return {
    metrics: Array.isArray(data?.metrics) ? (data.metrics as CatalogMetric[]) : [],
    calculationTypes: Array.isArray(data?.calculationTypes) ? (data.calculationTypes as CalculationType[]) : [],
  };
}

async function fetchHistory(id: string): Promise<HistoryPoint[]> {
  const { data } = await api.get(`/api/reports/kpis/${id}/history?limit=60`);
  const rows = Array.isArray(data) ? data : (data as { rows?: unknown })?.rows;
  return (Array.isArray(rows) ? rows : []) as HistoryPoint[];
}

async function fetchAlerts(kpiId: string): Promise<AlertRule[]> {
  const { data } = await api.get(`/api/reports/kpis/${kpiId}/alerts`);
  return (Array.isArray(data) ? data : (data as { alerts?: unknown })?.alerts ?? []) as AlertRule[];
}

async function fetchRecentAlerts(): Promise<RecentAlert[]> {
  const { data } = await api.get("/api/reports/kpis/alerts/recent");
  return (Array.isArray(data) ? data : (data as { alerts?: unknown })?.alerts ?? []) as RecentAlert[];
}

// ── SVG sparkline ──────────────────────────────────────────────────────────────

function HistorySparkline({ points }: { points: Array<{ label: string; value: number }> }) {
  const { t } = useTranslation("reports");
  const values = points.map((p) => p.value);
  if (values.length === 0) {
    return <div className="op-text-center op-text-muted op-text-xs op-py-md">{t("noHistory", "No history yet")}</div>;
  }
  const max = Math.max(...values, 1);
  const min = Math.min(...values, 0);
  const range = max - min || 1;
  const width = 260;
  const height = 48;
  const step = width / Math.max(values.length - 1, 1);
  const coords = values.map((v, i) => ({
    x: i * step,
    y: height - ((v - min) / range) * (height - 6) - 3,
  }));
  const line = coords.map((c, i) => `${i === 0 ? "M" : "L"}${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(" ");
  const area = `${line} L${(values.length - 1) * step},${height} L0,${height} Z`;

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="op-block op-w-full" preserveAspectRatio="none" style={{ height: 48 }} aria-hidden="true">
      <path d={area} fill="var(--op-accent-lt)" stroke="none" />
      <path d={line} fill="none" stroke="var(--op-accent)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

// ── Main component ─────────────────────────────────────────────────────────────

type ModalMode = "create" | "edit";

export default function KpiManager() {
  const { t } = useTranslation("reports");
  const qc = useQueryClient();

  // List state
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [sortNameDir, setSortNameDir] = useState<"asc" | "desc" | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Form state
  const [modalMode, setModalMode] = useState<ModalMode>("create");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [category, setCategory] = useState<string>("finance");
  const [description, setDescription] = useState("");
  const [calcType, setCalcType] = useState<string>("sum");
  const [formula, setFormula] = useState("");
  const [sourceModule, setSourceModule] = useState("");
  const [unit, setUnit] = useState<string>("count");
  const [currency, setCurrency] = useState("USD");
  const [target, setTarget] = useState("");
  const [thresholds, setThresholds] = useState("");
  const [isActive, setIsActive] = useState(true);

  // Evaluation state
  const [evaluatingId, setEvaluatingId] = useState<string | null>(null);
  const [evaluateError, setEvaluateError] = useState<{ kpiId: string; message: string } | null>(null);
  const [evaluateResult, setEvaluateResult] = useState<{ kpiId: string; value: number; currency: string | null; status: string } | null>(null);

  // Alert form state
  const [alertFormKpi, setAlertFormKpi] = useState<string | null>(null);
  const [alertLevel, setAlertLevel] = useState<string>("warning");
  const [alertOperator, setAlertOperator] = useState<string>("lt");
  const [alertThreshold, setAlertThreshold] = useState("");
  const [alertEmails, setAlertEmails] = useState("");
  const [alertWorkflow, setAlertWorkflow] = useState("");
  const [alertEnabled, setAlertEnabled] = useState(true);

  const invalidate = () => qc.invalidateQueries({ queryKey: ["reports", "kpis"] });

  const { data: kpis = [], isLoading } = useQuery({
    queryKey: ["reports", "kpis"],
    queryFn: fetchKpis,
  });

  const { data: catalog } = useQuery({
    queryKey: ["reports", "kpi-catalog"],
    queryFn: fetchCatalog,
  });

  const { data: recentAlerts = [] } = useQuery({
    queryKey: ["reports", "kpi-recent-alerts"],
    queryFn: fetchRecentAlerts,
    refetchInterval: 60_000,
  });

  const { data: history = [] } = useQuery({
    queryKey: ["reports", "kpi-history", expandedId],
    queryFn: () => fetchHistory(expandedId!),
    enabled: !!expandedId,
  });

  const { data: alertRules = [] } = useQuery({
    queryKey: ["reports", "kpi-alerts", expandedId],
    queryFn: () => fetchAlerts(expandedId!),
    enabled: !!expandedId,
  });

  // ── Mutations ────────────────────────────────────────────────────────────────

  const saveKpiMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) => {
      if (modalMode === "edit" && editingId) {
        return api.patch(`/api/reports/kpis/${editingId}`, payload).then((r) => r.data);
      }
      return api.post("/api/reports/kpis", payload).then((r) => r.data);
    },
    onSuccess: () => {
      invalidate();
      qc.invalidateQueries({ queryKey: ["reports", "kpi-catalog"] });
      setShowForm(false);
      setFormError(null);
    },
    onError: (err: Error) => setFormError(errMsg(err)),
  });

  const deleteKpiMutation = useMutation({
    mutationFn: (id: string) => api.delete(`/api/reports/kpis/${id}`).then((r) => r.data),
    onSuccess: () => {
      invalidate();
      setExpandedId((id) => (id === deletingId ? null : id));
      setDeletingId(null);
    },
  });

  const toggleActiveMutation = useMutation({
    mutationFn: ({ id, active }: { id: string; active: boolean }) =>
      api.patch(`/api/reports/kpis/${id}`, { is_active: active }).then((r) => r.data),
    onSuccess: invalidate,
  });

  const evaluateMutation = useMutation({
    mutationFn: (id: string) =>
      api.post(`/api/reports/kpis/${id}/evaluate`, { period: "month" }).then((r) => r.data),
    onSuccess: (data: unknown, id: string) => {
      const d = data as { value?: unknown; currency?: string | null; definition?: { unit?: string | null; currency?: string | null } };
      const value = typeof d.value === "number" ? d.value : Number(d.value ?? 0);
      const kpi = kpis.find((k) => k.id === id);
      const unitName = kpi?.unit ?? d.definition?.unit ?? "count";
      const cur = d.currency ?? d.definition?.currency ?? (unitName === "currency" ? kpi?.currency : null) ?? "USD";
      const thresholdsArr = readThresholds(kpi?.thresholds);
      const status = evaluateStatus(value, thresholdsArr);
      setEvaluateResult({ kpiId: id, value, currency: cur, status });
      invalidate();
      qc.invalidateQueries({ queryKey: ["reports", "kpi-history", id] });
      setEvaluateError(null);
    },
    onError: (err: Error) => setEvaluateError({ kpiId: evaluatingId ?? "", message: errMsg(err) }),
  });

  const saveAlertMutation = useMutation({
    mutationFn: (payload: { kpiId: string; level: string; operator: string; threshold: number; notifyEmails: string[]; workflowTrigger: string; isEnabled: boolean }) =>
      api
        .post(`/api/reports/kpis/${payload.kpiId}/alerts`, {
          level: payload.level,
          operator: payload.operator,
          threshold: payload.threshold,
          notify_emails: payload.notifyEmails,
          workflow_trigger: payload.workflowTrigger || null,
          is_enabled: payload.isEnabled,
        })
        .then((r) => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["reports", "kpi-alerts", alertFormKpi] });
      setAlertFormKpi(null);
      setFormError(null);
    },
    onError: (err: Error) => setFormError(errMsg(err)),
  });

  const toggleAlertMutation = useMutation({
    mutationFn: ({ id, isEnabled }: { id: string; isEnabled: boolean }) =>
      api.patch(`/api/reports/kpi-alerts/${id}`, { is_enabled: isEnabled }).then((r) => r.data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["reports", "kpi-alerts", expandedId] }),
  });

  const deleteAlertMutation = useMutation({
    mutationFn: (id: string) => api.delete(`/api/reports/kpi-alerts/${id}`).then((r) => r.data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["reports", "kpi-alerts", expandedId] }),
  });

  // ── Derived ──────────────────────────────────────────────────────────────────

  const calcTypeOptions = catalog?.calculationTypes ?? [];

  const visibleKpis = useMemo(() => {
    let list = kpis;
    if (categoryFilter !== "all") list = list.filter((k) => (k.category ?? "") === categoryFilter);
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      list = list.filter(
        (k) => k.name.toLowerCase().includes(q) || k.code.toLowerCase().includes(q) || (k.source_module ?? "").toLowerCase().includes(q)
      );
    }
    if (sortNameDir) {
      list = [...list].sort((a, b) =>
        sortNameDir === "asc" ? a.name.localeCompare(b.name) : b.name.localeCompare(a.name)
      );
    }
    return list;
  }, [kpis, search, categoryFilter, sortNameDir]);

  const historyPoints = useMemo(
    () =>
      history
        .filter((h) => h.value !== null && h.value !== undefined)
        .map((h) => ({
          label: h.period_start ? formatDate(h.period_start, { month: "short", day: "2-digit" }) : (h.computed_at ? formatDate(h.computed_at) : ""),
          value: typeof h.value === "number" ? h.value : parseFloat(String(h.value)) || 0,
        }))
        .slice(-30),
    [history]
  );

  // ── Form helpers ─────────────────────────────────────────────────────────────

  function openCreate() {
    setModalMode("create");
    setEditingId(null);
    setCode("");
    setName("");
    setCategory("finance");
    setDescription("");
    setCalcType("sum");
    setFormula("");
    setSourceModule("");
    setUnit("count");
    setCurrency("USD");
    setTarget("");
    setThresholds("");
    setIsActive(true);
    setFormError(null);
    setShowForm(true);
  }

  function openEdit(k: KpiRow) {
    setModalMode("edit");
    setEditingId(k.id);
    setCode(k.code);
    setName(k.name);
    setCategory(k.category ?? "finance");
    setDescription(k.description ?? "");
    setCalcType(kpiCalcType(k));
    setFormula(k.formula ? JSON.stringify(k.formula, null, 2) : "");
    setSourceModule(k.source_module ?? k.sourceModule ?? "");
    setUnit(k.unit ?? "count");
    setCurrency(k.currency ?? "USD");
    setTarget(k.target === null || k.target === undefined ? "" : String(k.target));
    setThresholds(k.thresholds ? JSON.stringify(k.thresholds, null, 2) : "");
    setIsActive(kpiActive(k));
    setFormError(null);
    setShowForm(true);
  }

  function validateFormulaJson(): unknown | null {
    if (!formula.trim()) return {};
    try {
      return JSON.parse(formula);
    } catch {
      setFormError(t("invalidFormulaJson", "Formula must be valid JSON."));
      return null;
    }
  }

  function validateThresholdsJson(): unknown {
    if (!thresholds.trim()) return [];
    try {
      const parsed = JSON.parse(thresholds);
      if (!Array.isArray(parsed)) throw new Error("not array");
      return parsed;
    } catch {
      setFormError(t("invalidThresholdsJson", "Thresholds must be a JSON array of { level, operator, value }."));
      return null;
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    if (!code.trim() || !name.trim()) {
      setFormError(t("requiredFields", "Code and name are required."));
      return;
    }
    const formulaJson = validateFormulaJson();
    if (formulaJson === null) return;
    const thresholdsJson = validateThresholdsJson();
    if (thresholdsJson === null) return;

    const payload: Record<string, unknown> = {
      code: code.trim(),
      name: name.trim(),
      category: category || null,
      description: description || null,
      calculation_type: calcType,
      formula: formulaJson,
      source_module: sourceModule.trim() || null,
      unit: unit || null,
      currency: unit === "currency" ? currency.trim() || "USD" : null,
      target: target === "" ? null : Number(target),
      thresholds: thresholdsJson,
      is_active: isActive,
    };
    saveKpiMutation.mutate(payload);
  }

  function handleEvaluate(k: KpiRow) {
    setEvaluatingId(k.id);
    setEvaluateResult(null);
    setEvaluateError(null);
    evaluateMutation.mutate(k.id);
  }
  function handleAddAlert(e: React.FormEvent) {
    e.preventDefault();
    if (!alertFormKpi) return;
    const threshold = Number(alertThreshold);
    if (!Number.isFinite(threshold)) {
      setFormError(t("invalidAlertThreshold", "Threshold must be a number."));
      return;
    }
    setFormError(null);
    saveAlertMutation.mutate({
      kpiId: alertFormKpi,
      level: alertLevel,
      operator: alertOperator,
      threshold,
      notifyEmails: alertEmails.split(",").map((em) => em.trim()).filter(Boolean),
      workflowTrigger: alertWorkflow.trim(),
      isEnabled: alertEnabled,
    });
  }

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-header__title">{t("kpis", "KPIs")}</h1>
          <p className="op-page-header__sub">{t("kpisSubtitle", "Define, evaluate and monitor key performance indicators")}</p>
        </div>
        <div className="op-page-header__actions op-inline op-inline--align-center op-inline--gap-md">
          <input
            className="op-input"
            style={{ width: 260 }}
            placeholder={t("searchKpis", "Search KPIs…")}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <select
            className="op-select op-w-36"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label={t("filterCategory", "Filter by category")}
          >
            <option value="all">{t("allCategories", "All categories")}</option>
            {KPI_CATEGORIES.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
          <button type="button" className="op-btn op-btn--primary" onClick={openCreate}>
            <Plus size={15} className="op-mr-1" aria-hidden="true" />{t("newKpi", "New KPI")}
          </button>
        </div>
      </div>

      {isLoading && <div className="op-spinner op-spinner--lg op-mx-auto op-my-3xl" />}

      {!isLoading && visibleKpis.length === 0 && (
        <div className="op-empty-state">
          <div className="op-empty-state__icon">
            <Eye size={24} aria-hidden="true" />
          </div>
          <p className="op-empty-state__title">{t("noKpis", "No KPIs found")}</p>
          <p className="op-empty-state__description">{t("noKpisDesc", "Define a KPI or adjust your filters.")}</p>
          <button type="button" className="op-btn op-btn--primary" onClick={openCreate}>
            {t("newKpi", "New KPI")}
          </button>
        </div>
      )}

      {visibleKpis.length > 0 && (
        <div className="op-overflow-x-auto">
          <table className="op-table">
            <thead>
              <tr>
                <th className="op-text-xs op-font-semibold op-text-muted op-uppercase">{t("code", "Code")}</th>
                <th
                  className="op-text-xs op-font-semibold op-text-muted op-uppercase op-table-th--sortable"
                  onClick={() => setSortNameDir((d) => (d === "asc" ? "desc" : d === "desc" ? null : "asc"))}
                >
                  {t("name", "Name")}{sortNameDir ? (sortNameDir === "asc" ? " ↑" : " ↓") : ""}
                </th>
                <th className="op-text-xs op-font-semibold op-text-muted op-uppercase">{t("category", "Category")}</th>
                <th className="op-text-xs op-font-semibold op-text-muted op-uppercase">{t("calculation", "Calculation")}</th>
                <th className="op-text-xs op-font-semibold op-text-muted op-uppercase">{t("unit", "Unit")}</th>
                <th className="op-text-xs op-font-semibold op-text-muted op-uppercase op-text-right">{t("target", "Target")}</th>
                <th className="op-text-xs op-font-semibold op-text-muted op-uppercase">{t("active", "Active")}</th>
                <th className="op-text-xs op-font-semibold op-text-muted op-uppercase">{t("version", "Version")}</th>
                <th className="op-text-xs op-font-semibold op-text-muted op-uppercase">{t("updated", "Updated")}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {visibleKpis.map((k) => {
                const isExpanded = expandedId === k.id;
                return (
                  <KpiRowView
                    key={k.id}
                    kpi={k}
                    expanded={isExpanded}
                    calcTypeOptions={calcTypeOptions}
                    historyPoints={historyPoints}
                    alertRules={alertRules}
                    evaluating={evaluatingId === k.id}
                    evaluateResult={evaluateResult?.kpiId === k.id ? evaluateResult : null}
                    evaluateError={evaluateError?.kpiId === k.id ? evaluateError.message : null}
                    onToggleExpand={() => setExpandedId(isExpanded ? null : k.id)}
                    onEdit={() => openEdit(k)}
                    onDelete={() => { setDeletingId(k.id); deleteKpiMutation.mutate(k.id); }}
                    onToggleActive={() => toggleActiveMutation.mutate({ id: k.id, active: !kpiActive(k) })}
                    onEvaluate={() => handleEvaluate(k)}
                    onOpenAlertForm={() => setAlertFormKpi(k.id)}
                    onToggleAlert={(id, enabled) => toggleAlertMutation.mutate({ id, isEnabled: enabled })}
                    onDeleteAlert={(id) => deleteAlertMutation.mutate(id)}
                    deleting={deleteKpiMutation.isPending && deletingId === k.id}
                    busy={toggleActiveMutation.isPending}
                  />
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* KPI create/edit form modal */}
      {showForm && (
        <div className="op-modal-overlay" onClick={(e) => { if (e.target === e.currentTarget) setShowForm(false); }}>
          <div className="op-modal op-modal--lg">
            <div className="op-modal__header">
              <h2 className="op-modal-title">
                {modalMode === "edit" ? t("editKpi", "Edit KPI") : t("newKpi", "New KPI")}
              </h2>
              <button type="button" className="op-modal-close" onClick={() => setShowForm(false)} aria-label="Close">
                <X size={16} />
              </button>
            </div>
            <form onSubmit={handleSubmit}>
              <div className="op-modal__body op-stack op-stack--gap-md">
                {formError && <div className="op-alert op-alert--danger op-text-sm">{formError}</div>}
                <div className="op-grid op-grid--2">
                  <div className="op-form-field">
                    <label className="op-form-field__label" htmlFor="kpi-code">{t("code", "Code")} *</label>
                    <input
                      id="kpi-code"
                      className="op-input"
                      value={code}
                      onChange={(e) => setCode(e.target.value)}
                      placeholder="e.g. monthly_revenue"
                      required
                    />
                    <div className="op-text-xs op-text-muted op-mt-xs">
                      {t("codeHint", "Unique identifier — letters, numbers, dashes and underscores.")}
                    </div>
                  </div>
                  <div className="op-form-field">
                    <label className="op-form-field__label" htmlFor="kpi-name">{t("name", "Name")} *</label>
                    <input
                      id="kpi-name"
                      className="op-input"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="e.g. Monthly Revenue"
                      required
                    />
                  </div>
                  <div className="op-form-field">
                    <label className="op-form-field__label" htmlFor="kpi-category">{t("category", "Category")}</label>
                    <select id="kpi-category" className="op-select" value={category} onChange={(e) => setCategory(e.target.value)}>
                      {KPI_CATEGORIES.map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                  </div>
                  <div className="op-form-field">
                    <label className="op-form-field__label" htmlFor="kpi-calc">{t("calculation", "Calculation type")}</label>
                    <select id="kpi-calc" className="op-select" value={calcType} onChange={(e) => setCalcType(e.target.value)}>
                      {calcTypeOptions.length === 0 ? (
                        <option value="sum">sum</option>
                      ) : (
                        calcTypeOptions.map((ct) => (
                          <option key={ct.key} value={ct.key}>{ct.label} ({ct.key})</option>
                        ))
                      )}
                    </select>
                  </div>
                  <div className="op-form-field">
                    <label className="op-form-field__label" htmlFor="kpi-module">{t("sourceModule", "Source module")}</label>
                    <input
                      id="kpi-module"
                      className="op-input"
                      value={sourceModule}
                      onChange={(e) => setSourceModule(e.target.value)}
                      placeholder="e.g. sales, operations"
                    />
                  </div>
                  <div className="op-form-field">
                    <label className="op-form-field__label" htmlFor="kpi-unit">{t("unit", "Unit")}</label>
                    <select id="kpi-unit" className="op-select" value={unit} onChange={(e) => setUnit(e.target.value)}>
                      {UNIT_OPTIONS.map((u) => (
                        <option key={u} value={u}>{u}</option>
                      ))}
                    </select>
                  </div>
                  {unit === "currency" && (
                    <div className="op-form-field">
                      <label className="op-form-field__label" htmlFor="kpi-currency">{t("currency", "Currency")}</label>
                      <input
                        id="kpi-currency"
                        className="op-input"
                        value={currency}
                        onChange={(e) => setCurrency(e.target.value)}
                        placeholder="USD"
                      />
                    </div>
                  )}
                  <div className="op-form-field">
                    <label className="op-form-field__label" htmlFor="kpi-target">{t("target", "Target")}</label>
                    <input
                      id="kpi-target"
                      className="op-input"
                      type="number"
                      value={target}
                      onChange={(e) => setTarget(e.target.value)}
                      placeholder="0"
                    />
                  </div>
                  <div className="op-form-field">
                    <label className="op-form-field__label" htmlFor="kpi-desc">{t("description", "Description")}</label>
                    <input
                      id="kpi-desc"
                      className="op-input"
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                    />
                  </div>
                </div>

                <div className="op-form-field op-m-0">
                  <div className="op-inline op-inline--justify-between op-inline--align-center">
                    <label className="op-form-field__label op-m-0" htmlFor="kpi-formula">{t("formula", "Formula (JSON)")}</label>
                    {catalog?.metrics && catalog.metrics.length > 0 && (
                      <span className="op-text-xs op-text-muted">
                        {t("namedMetrics", "Named metrics")}: {catalog.metrics.map((m) => m.key).slice(0, 6).join(", ")}…
                      </span>
                    )}
                  </div>
                  <textarea
                    id="kpi-formula"
                    className="op-textarea"
                    value={formula}
                    onChange={(e) => setFormula(e.target.value)}
                    placeholder={FORMULA_PLACEHOLDERS[calcType]}
                    rows={7}
                    spellCheck={false}
                    style={{ fontFamily: "var(--op-font-mono, ui-monospace, SFMono-Regular, monospace)" }}
                  />
                  <div className="op-text-xs op-text-muted op-mt-xs">
                    {t("formulaHint", "Shape depends on calculation type.")}
                  </div>
                </div>

                <div className="op-form-field op-m-0">
                  <label className="op-form-field__label" htmlFor="kpi-thresholds">{t("thresholds", "Thresholds (JSON array)")}</label>
                  <textarea
                    id="kpi-thresholds"
                    className="op-textarea"
                    value={thresholds}
                    onChange={(e) => setThresholds(e.target.value)}
                    placeholder={`[\n  { "level": "warning", "operator": "lt", "value": 100000 }\n]`}
                    rows={4}
                    spellCheck={false}
                    style={{ fontFamily: "var(--op-font-mono, ui-monospace, SFMono-Regular, monospace)" }}
                  />
                  <div className="op-text-xs op-text-muted op-mt-xs">
                    {t("thresholdsHint", "Each entry: { level: warning|critical, operator: lt|gt|lte|gte|eq|neq, value: number }.")}
                  </div>
                </div>

                <div className="op-inline op-inline--align-center op-inline--gap-sm">
                  <label className="op-inline op-inline--align-center op-inline--gap-xs op-text-sm op-cursor-pointer">
                    <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
                    {t("active", "Active")}
                  </label>
                </div>
              </div>
              <div className="op-modal__footer">
                <button type="button" className="op-btn op-btn--ghost" onClick={() => setShowForm(false)}>{t("cancel", "Cancel")}</button>
                <button type="submit" className="op-btn op-btn--primary" disabled={saveKpiMutation.isPending}>
                  {saveKpiMutation.isPending ? t("saving", "Saving…") : t("save", "Save")}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add alert form */}
      {alertFormKpi && (
        <div className="op-modal-overlay" onClick={(e) => { if (e.target === e.currentTarget) setAlertFormKpi(null); }}>
          <div className="op-modal op-modal--md">
            <div className="op-modal__header">
              <h2 className="op-modal-title">{t("addAlert", "Add alert rule")}</h2>
              <button type="button" className="op-modal-close" onClick={() => setAlertFormKpi(null)} aria-label="Close">
                <X size={16} />
              </button>
            </div>
            <form onSubmit={handleAddAlert}>
              <div className="op-modal__body op-stack op-stack--gap-md">
                {formError && <div className="op-alert op-alert--danger op-text-sm">{formError}</div>}
                <div className="op-grid op-grid--2">
                  <div className="op-form-field">
                    <label className="op-form-field__label" htmlFor="alert-level">{t("level", "Level")}</label>
                    <select id="alert-level" className="op-select" value={alertLevel} onChange={(e) => setAlertLevel(e.target.value)}>
                      <option value="warning">warning</option>
                      <option value="critical">critical</option>
                    </select>
                  </div>
                  <div className="op-form-field">
                    <label className="op-form-field__label" htmlFor="alert-op">{t("operator", "Operator")}</label>
                    <select id="alert-op" className="op-select" value={alertOperator} onChange={(e) => setAlertOperator(e.target.value)}>
                      {["lt", "gt", "lte", "gte", "eq", "neq"].map((op) => (
                        <option key={op} value={op}>{op}</option>
                      ))}
                    </select>
                  </div>
                  <div className="op-form-field">
                    <label className="op-form-field__label" htmlFor="alert-threshold">{t("threshold", "Threshold")}</label>
                    <input
                      id="alert-threshold"
                      className="op-input"
                      type="number"
                      value={alertThreshold}
                      onChange={(e) => setAlertThreshold(e.target.value)}
                      placeholder="0"
                      required
                    />
                  </div>
                  <div className="op-form-field">
                    <label className="op-form-field__label" htmlFor="alert-enabled">{t("enabled", "Enabled")}</label>
                    <div className="op-inline op-inline--align-center op-inline--gap-xs op-mt-xs">
                      <input id="alert-enabled" type="checkbox" checked={alertEnabled} onChange={(e) => setAlertEnabled(e.target.checked)} />
                      <span className="op-text-sm">{t("enabled", "Enabled")}</span>
                    </div>
                  </div>
                  <div className="op-form-field" style={{ gridColumn: "1 / -1" }}>
                    <label className="op-form-field__label" htmlFor="alert-emails">{t("notifyEmails", "Notify emails (comma-separated)")}</label>
                    <input
                      id="alert-emails"
                      className="op-input"
                      value={alertEmails}
                      onChange={(e) => setAlertEmails(e.target.value)}
                      placeholder="ops@example.com, sales@example.com"
                    />
                  </div>
                  <div className="op-form-field" style={{ gridColumn: "1 / -1" }}>
                    <label className="op-form-field__label" htmlFor="alert-workflow">{t("workflowTrigger", "Workflow trigger")}</label>
                    <input
                      id="alert-workflow"
                      className="op-input"
                      value={alertWorkflow}
                      onChange={(e) => setAlertWorkflow(e.target.value)}
                      placeholder={t("workflowPlaceholder", "e.g. notify_sales_manager (optional)")}
                    />
                  </div>
                </div>
              </div>
              <div className="op-modal__footer">
                <button type="button" className="op-btn op-btn--ghost" onClick={() => setAlertFormKpi(null)}>{t("cancel", "Cancel")}</button>
                <button type="submit" className="op-btn op-btn--primary" disabled={saveAlertMutation.isPending}>
                  {saveAlertMutation.isPending ? t("saving", "Saving…") : t("addAlert", "Add alert")}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Recent alerts panel */}
      <div className="op-section-card op-mt-xl">
        <div className="op-section-card__header">
          <div className="op-inline op-inline--align-center op-inline--gap-sm">
            <Bell size={15} className="op-text-muted" aria-hidden="true" />
            <h3 className="op-section-card__title">{t("recentAlerts", "Recent alerts")}</h3>
          </div>
          <span className="op-text-xs op-text-muted">{t("last50", "Last 50 triggered rules")}</span>
        </div>
        <div className="op-section-card__body">
          {recentAlerts.length === 0 ? (
            <div className="op-text-center op-text-muted op-text-sm op-py-md">
              {t("noRecentAlerts", "No alerts have fired yet.")}
            </div>
          ) : (
            <div className="op-overflow-x-auto">
              <table className="op-table">
                <thead>
                  <tr>
                    <th className="op-text-xs op-font-semibold op-text-muted op-uppercase">{t("code", "Code")}</th>
                    <th className="op-text-xs op-font-semibold op-text-muted op-uppercase">{t("level", "Level")}</th>
                    <th className="op-text-xs op-font-semibold op-text-muted op-uppercase">{t("condition", "Condition")}</th>
                    <th className="op-text-xs op-font-semibold op-text-muted op-uppercase">{t("lastTriggered", "Last triggered")}</th>
                    <th className="op-text-xs op-font-semibold op-text-muted op-uppercase op-text-right">{t("triggers", "Triggers")}</th>
                  </tr>
                </thead>
                <tbody>
                  {recentAlerts.map((a) => (
                    <tr key={a.id}>
                      <td>
                        <span className="op-text-sm op-font-semibold">{a.kpi_code ?? "—"}</span>
                        {a.kpi_name && <div className="op-text-xs op-text-muted">{a.kpi_name}</div>}
                      </td>
                      <td><span className={`op-badge op-badge--sm ${levelBadgeClass(a.level)}`}>{a.level}</span></td>
                      <td className="op-text-sm">
                        value {a.operator} {a.threshold !== undefined ? formatNumber(a.threshold, { maximumFractionDigits: 2 }) : "—"}
                      </td>
                      <td className="op-text-sm">{formatDate(a.last_triggered_at)}</td>
                      <td className="op-text-sm op-text-right">{formatNumber(a.trigger_count ?? 0)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ── Helper functions used by KpiRowView ────────────────────────────────────────

function readThresholds(raw: unknown): ThresholdRule[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((t): t is ThresholdRule => !!t && typeof t === "object" && "level" in (t as ThresholdRule) && "value" in (t as ThresholdRule))
    .map((t) => t as ThresholdRule);
}

function evaluateStatus(value: number, thresholds: ThresholdRule[]): string {
  const critical = thresholds.find((th) => th.level === "critical" && matchesOp(value, th.operator, th.value));
  if (critical) return "critical";
  const warning = thresholds.find((th) => th.level === "warning" && matchesOp(value, th.operator, th.value));
  if (warning) return "warning";
  return "ok";
}

function matchesOp(value: number, operator: string, threshold: number): boolean {
  switch (operator) {
    case "lt": return value < threshold;
    case "gt": return value > threshold;
    case "lte": return value <= threshold;
    case "gte": return value >= threshold;
    case "eq": return value === threshold;
    case "neq": return value !== threshold;
    default: return false;
  }
}

function statusBadgeClass(status: string): string {
  switch (status) {
    case "critical": return "op-badge--danger";
    case "warning": return "op-badge--warning";
    case "ok": return "op-badge--success";
    default: return "op-badge--neutral";
  }
}

interface KpiRowViewProps {
  kpi: KpiRow;
  expanded: boolean;
  calcTypeOptions: CalculationType[];
  historyPoints: Array<{ label: string; value: number }>;
  alertRules: AlertRule[];
  evaluating: boolean;
  evaluateResult: { value: number; currency: string | null; status: string } | null;
  evaluateError: string | null;
  onToggleExpand: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onToggleActive: () => void;
  onEvaluate: () => void;
  onOpenAlertForm: () => void;
  onToggleAlert: (id: string, enabled: boolean) => void;
  onDeleteAlert: (id: string) => void;
  deleting: boolean;
  busy: boolean;
}

function KpiRowView({
  kpi,
  expanded,
  calcTypeOptions,
  historyPoints,
  alertRules,
  evaluating,
  evaluateResult,
  evaluateError,
  onToggleExpand,
  onEdit,
  onDelete,
  onToggleActive,
  onEvaluate,
  onOpenAlertForm,
  onToggleAlert,
  onDeleteAlert,
  deleting,
  busy,
}: KpiRowViewProps) {
  const { t } = useTranslation("reports");
  const unitName = kpiUnit(kpi);
  const currency = kpiCurrency(kpi);
  const targetValue = kpiTargetNumber(kpi);
  const calcLabel = calcTypeOptions.find((c) => c.key === kpiCalcType(kpi))?.label ?? kpiCalcType(kpi);

  return (
    <>
      <tr className="op-table-tr--clickable">
        <td className="op-text-sm op-font-semibold">{kpi.code}</td>
        <td className="op-text-sm" onClick={onToggleExpand}>
          <span className="op-inline op-inline--align-center op-inline--gap-xs">
            {kpi.name}
            {expanded && <span className="op-text-xs op-text-muted">▾</span>}
          </span>
        </td>
        <td>
          <span className={`op-badge op-badge--sm ${categoryBadgeClass(kpi.category)}`}>{kpi.category ?? "—"}</span>
        </td>
        <td className="op-text-sm">{calcLabel}</td>
        <td className="op-text-sm">{unitName}{unitName === "currency" && ` · ${currency}`}</td>
        <td className="op-text-sm op-text-right">{targetValue !== null ? formatKpiValue(targetValue, unitName, currency) : "—"}</td>
        <td>
          <button
            type="button"
            className={`op-badge op-badge--sm ${kpiActive(kpi) ? "op-badge--success" : "op-badge--neutral"} op-cursor-pointer`}
            onClick={onToggleActive}
            disabled={busy}
            title={kpiActive(kpi) ? t("deactivate", "Deactivate") : t("activate", "Activate")}
          >
            {kpiActive(kpi) ? t("active", "Active") : t("inactive", "Inactive")}
          </button>
        </td>
        <td className="op-text-sm op-text-muted">v{kpiVersion(kpi)}</td>
        <td className="op-text-sm op-text-muted">{formatDate(kpiUpdatedAt(kpi))}</td>
        <td className="op-text-right">
          <div className="op-inline op-inline--gap-xs op-inline--justify-end">
            <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={onToggleExpand} aria-label="Expand row">
              <Eye size={13} />
            </button>
            <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={onEdit} aria-label="Edit KPI">
              <Pencil size={13} />
            </button>
            <button
              type="button"
              className="op-btn op-btn--ghost op-btn--sm op-btn--danger"
              onClick={onDelete}
              disabled={deleting}
              aria-label="Delete KPI"
            >
              {deleting ? <RefreshCw size={13} /> : <Trash2 size={13} />}
            </button>
          </div>
        </td>
      </tr>
      {expanded && (
        <tr>
          <td colSpan={10}>
            <div className="op-p-sm op-stack op-stack--gap-md">
              <div className="op-grid op-grid--2 op-grid-weighted">
                <div className="op-section-card op-section-card--pad-md">
                  <div className="op-inline op-inline--justify-between op-inline--align-center op-mb-md">
                    <h4 className="op-text-sm op-font-semibold op-m-0">{t("evaluate", "Evaluate")}</h4>
                    <button type="button" className="op-btn op-btn--primary op-btn--sm" onClick={onEvaluate} disabled={evaluating}>
                      <Play size={13} className="op-mr-1" aria-hidden="true" />
                      {evaluating ? t("evaluating", "Evaluating…") : t("evaluateNow", "Evaluate now")}
                    </button>
                  </div>
                  {evaluateError && <div className="op-alert op-alert--danger op-text-sm op-mb-md">{evaluateError}</div>}
                  {evaluateResult ? (
                    <div className="op-inline op-inline--gap-lg">
                      <div>
                        <div className="op-kpi__label">{t("value", "Value")}</div>
                        <div className="op-kpi__value op-text-2xl">
                          {formatKpiValue(evaluateResult.value, unitName, evaluateResult.currency ?? currency)}
                        </div>
                      </div>
                      <div>
                        <div className="op-kpi__label">{t("status", "Status")}</div>
                        <span className={`op-badge op-badge--sm ${statusBadgeClass(evaluateResult.status)}`}>
                          {evaluateResult.status}
                        </span>
                      </div>
                    </div>
                  ) : (
                    !evaluating && (
                      <div className="op-text-sm op-text-muted">{t("evaluateHint", "Compute the current value and run threshold checks.")}</div>
                    )
                  )}
                  {evaluating && <div className="op-spinner op-spinner--md op-mx-auto op-my-lg" />}

                  <div className="op-mt-md">
                    <div className="op-text-xs op-font-semibold op-text-muted op-uppercase op-mb-sm">{t("history", "History")}</div>
                    <HistorySparkline points={historyPoints} />
                    {historyPoints.length > 0 && (
                      <div className="op-text-xs op-text-muted op-mt-xs">
                        {historyPoints[0]?.label} → {historyPoints[historyPoints.length - 1]?.label}
                      </div>
                    )}
                  </div>
                </div>

                <div className="op-section-card op-section-card--pad-md">
                  <div className="op-inline op-inline--justify-between op-inline--align-center op-mb-md">
                    <h4 className="op-text-sm op-font-semibold op-m-0">{t("alerts", "Alerts")}</h4>
                    <button type="button" className="op-btn op-btn--secondary op-btn--sm" onClick={onOpenAlertForm}>
                      <Plus size={13} className="op-mr-1" aria-hidden="true" />{t("addAlert", "Add alert")}
                    </button>
                  </div>
                  {alertRules.length === 0 ? (
                    <div className="op-text-sm op-text-muted">{t("noAlertRules", "No alert rules for this KPI.")}</div>
                  ) : (
                    <div className="op-overflow-x-auto">
                      <table className="op-table">
                        <thead>
                          <tr>
                            <th className="op-text-xs op-font-semibold op-text-muted op-uppercase">{t("level", "Level")}</th>
                            <th className="op-text-xs op-font-semibold op-text-muted op-uppercase">{t("condition", "Condition")}</th>
                            <th className="op-text-xs op-font-semibold op-text-muted op-uppercase">{t("notify", "Notify")}</th>
                            <th className="op-text-xs op-font-semibold op-text-muted op-uppercase">{t("enabled", "Enabled")}</th>
                            <th />
                          </tr>
                        </thead>
                        <tbody>
                          {alertRules.map((rule) => (
                            <AlertRuleRow
                              key={rule.id}
                              rule={rule}
                              onToggle={() => onToggleAlert(rule.id, !(rule.is_enabled ?? true))}
                              onDelete={() => onDeleteAlert(rule.id)}
                            />
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </td>
        </tr>
      )}
    </>
  );
}

function AlertRuleRow({
  rule,
  onToggle,
  onDelete,
}: {
  rule: AlertRule;
  onToggle: () => void;
  onDelete: () => void;
}) {
  const { t } = useTranslation("reports");
  return (
    <tr>
      <td><span className={`op-badge op-badge--sm ${levelBadgeClass(rule.level)}`}>{rule.level}</span></td>
      <td className="op-text-sm">value {rule.operator} {formatNumber(rule.threshold, { maximumFractionDigits: 2 })}</td>
      <td className="op-text-sm">
        {rule.notify_emails?.length ? rule.notify_emails.join(", ") : (rule.workflow_trigger ?? "—")}
      </td>
      <td>
        <button
          type="button"
          className={`op-badge op-badge--sm ${(rule.is_enabled ?? true) ? "op-badge--success" : "op-badge--neutral"} op-cursor-pointer`}
          onClick={onToggle}
        >
          {(rule.is_enabled ?? true) ? t("active", "Active") : t("inactive", "Inactive")}
        </button>
      </td>
      <td className="op-text-right">
        <button type="button" className="op-btn op-btn--ghost op-btn--sm op-btn--danger" onClick={onDelete} aria-label="Delete alert">
          <Trash2 size={13} />
        </button>
      </td>
    </tr>
  );
}
