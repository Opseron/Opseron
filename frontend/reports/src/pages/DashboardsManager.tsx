import { useState, useMemo, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import api from "@shared/lib/apiClient";
import { formatDate, formatNumber } from "@shared/src/lib/formatters";
import {
  Star,
  StarOff,
  Copy,
  Trash2,
  Pencil,
  Download,
  Upload,
  X,
  Plus,
  History,
  Users,
  Flag,
  ExternalLink,
  Check,
  LayoutGrid,
  Clock,
  RotateCcw,
  RefreshCw,
} from "lucide-react";

// ── Types ──────────────────────────────────────────────────────────────────────

export interface WidgetPlacement {
  instanceId?: string;
  widgetId?: string | null;
  widgetType?: string | null;
  name?: string | null;
  hidden?: boolean;
  col?: number;
  row?: number;
  w?: number;
  h?: number;
}

export interface DashboardRow {
  id: string;
  name: string;
  description: string | null;
  visibility: string;
  owner_id?: string | null;
  branch_id?: string | null;
  layout?: unknown;
  pages?: unknown;
  theme?: string | null;
  is_favorite?: boolean;
  is_default?: boolean;
  template_id?: string | null;
  version?: number | string | null;
  tags?: string[] | null;
  created_at?: string | null;
  updated_at?: string | null;
  is_owner?: boolean;
  can_edit?: boolean;
  ownerId?: string | null;
  branchId?: string | null;
  isFavorite?: boolean;
  isDefault?: boolean;
  templateId?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
}

export interface VersionRow {
  id: string;
  version: number;
  name?: string | null;
  snapshot_by?: string | null;
  snapshot_note?: string | null;
  created_at?: string | null;
}

export interface ShareRow {
  id: string;
  dashboard_id?: string;
  share_with_type?: string;
  share_with_id?: string | null;
  share_with_role?: string | null;
  permission?: string;
  created_at?: string | null;
}

export interface EditDraft {
  id: string;
  name: string;
  description: string;
  visibility: string;
}

const VISIBILITY_OPTIONS = ["private", "team", "branch", "tenant", "public"] as const;
const SHARE_TYPES = ["user", "team", "branch", "role"] as const;
const SHARE_PERMISSIONS = ["view", "edit", "admin"] as const;

const WIDGET_TYPE_LABELS: Record<string, string> = {
  kpi: "KPI",
  "area-chart": "Area Chart",
  "bar-chart": "Bar Chart",
  "line-chart": "Line Chart",
  donut: "Donut",
  pie: "Pie",
  gauge: "Gauge",
  list: "List",
  table: "Table",
  pivot: "Pivot Table",
  heatmap: "Heatmap",
  funnel: "Funnel",
  sankey: "Sankey",
  treemap: "Treemap",
  scatter: "Scatter",
  timeline: "Timeline",
  calendar: "Calendar",
  progress: "Progress",
  "stat-card": "Stat Card",
  "progress-list": "Progress List",
  map: "Map",
  "org-chart": "Org Chart",
  composite: "Composite",
  insight: "Insight",
  custom: "Custom",
};

// ── Row accessors (backend returns snake_case; tolerate camelCase too) ─────────

function dashUpdatedAt(d: DashboardRow): string {
  return d.updated_at ?? d.updatedAt ?? d.created_at ?? d.createdAt ?? "";
}

function dashVersion(d: DashboardRow): number {
  const raw = d.version ?? 1;
  const n = typeof raw === "number" ? raw : parseInt(String(raw), 10);
  return Number.isFinite(n) ? n : 1;
}

function dashFavorite(d: DashboardRow): boolean {
  if (d.is_favorite ?? d.isFavorite) return true;
  return (Array.isArray(d.tags) ? d.tags : []).some((tag) => String(tag).startsWith("fav:"));
}

function dashDefault(d: DashboardRow): boolean {
  return d.is_default ?? d.isDefault ?? false;
}

function dashLayout(d: DashboardRow): WidgetPlacement[] {
  if (Array.isArray(d.layout)) return d.layout as WidgetPlacement[];
  return [];
}

function visibleWidgets(d: DashboardRow): WidgetPlacement[] {
  return dashLayout(d).filter((w) => w && w.hidden !== true);
}

function widgetTypeLabel(type?: string | null): string {
  return (type && WIDGET_TYPE_LABELS[type]) ? WIDGET_TYPE_LABELS[type] : (type ?? "widget");
}

function visibilityBadgeClass(vis: string): string {
  switch (vis) {
    case "private": return "op-badge--neutral";
    case "team": return "op-badge--info";
    case "branch": return "op-badge--purple";
    case "tenant": return "op-badge--teal";
    case "public": return "op-badge--success";
    default: return "op-badge--neutral";
  }
}

function errMsg(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

// ── API helpers ────────────────────────────────────────────────────────────────

async function fetchDashboards(): Promise<DashboardRow[]> {
  const { data } = await api.get("/api/reports/dashboards");
  const rows = Array.isArray(data) ? data : (data as { rows?: unknown })?.rows;
  return (Array.isArray(rows) ? rows : []) as DashboardRow[];
}

async function fetchTemplates(): Promise<DashboardRow[]> {
  const { data } = await api.get("/api/reports/dashboards/templates");
  const rows = Array.isArray(data) ? data : (data as { rows?: unknown })?.rows;
  return (Array.isArray(rows) ? rows : []) as DashboardRow[];
}

async function fetchVersions(id: string): Promise<VersionRow[]> {
  const { data } = await api.get(`/api/reports/dashboards/${id}/versions`);
  const rows = Array.isArray(data) ? data : (data as { versions?: unknown })?.versions;
  return (Array.isArray(rows) ? rows : []) as VersionRow[];
}

async function fetchShares(id: string): Promise<ShareRow[]> {
  const { data } = await api.get(`/api/reports/dashboards/${id}/shares`);
  const rows = Array.isArray(data) ? data : (data as { shares?: unknown })?.shares;
  return (Array.isArray(rows) ? rows : []) as ShareRow[];
}

async function downloadLayout(d: DashboardRow): Promise<void> {
  const { data } = await api.get(`/api/reports/dashboards/${d.id}/layout/export`);
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${d.name.replace(/[^a-z0-9-_]+/gi, "_")}-layout.json`;
  a.click();
  URL.revokeObjectURL(url);
}

function parseLayoutImport(text: string): { layout: unknown[]; pages?: unknown; theme?: string } {
  const parsed = JSON.parse(text) as { layout?: unknown; pages?: unknown; theme?: string } | unknown[];
  if (Array.isArray(parsed)) return { layout: parsed };
  if (parsed && typeof parsed === "object" && Array.isArray((parsed as { layout?: unknown }).layout)) {
    return parsed as { layout: unknown[]; pages?: unknown; theme?: string };
  }
  throw new Error("Imported file must contain a layout array (or an object with a layout array).");
}

// ── DashboardCard ──────────────────────────────────────────────────────────────

export interface DashboardCardProps {
  dashboard: DashboardRow;
  editDraft: EditDraft | null;
  onEditChange: (patch: Partial<EditDraft>) => void;
  onStartEdit: (d: DashboardRow) => void;
  onSaveEdit: (id: string) => void;
  onCancelEdit: () => void;
  onFavorite: (d: DashboardRow, next: boolean) => void;
  onDuplicate: (d: DashboardRow) => void;
  onDelete: (d: DashboardRow) => void;
  onSetDefault: (d: DashboardRow) => void;
  onOpen: (d: DashboardRow) => void;
  busy: boolean;
}

export function DashboardCard({
  dashboard,
  editDraft,
  onEditChange,
  onStartEdit,
  onSaveEdit,
  onCancelEdit,
  onFavorite,
  onDuplicate,
  onDelete,
  onSetDefault,
  onOpen,
  busy,
}: DashboardCardProps) {
  const { t } = useTranslation("reports");
  const isEditing = editDraft?.id === dashboard.id;
  const isFav = dashFavorite(dashboard);
  const widgetCount = visibleWidgets(dashboard).length;
  const fullPath = `/reports/dashboards/${dashboard.id}`;

  return (
    <div className="op-card op-card--pad-md op-stack op-stack--gap-sm">
      <div className="op-inline op-inline--justify-between op-inline--align-start op-inline--gap-sm">
        <div className="op-min-w-0 op-flex-1">
          {isEditing ? (
            <input
              className="op-input op-input--sm"
              value={editDraft?.name ?? ""}
              onChange={(e) => onEditChange({ name: e.target.value })}
              aria-label="Dashboard name"
            />
          ) : (
            <div className="op-inline op-inline--align-center op-inline--gap-sm">
              <h3 className="op-text-base op-font-semibold op-m-0 op-truncate" title={dashboard.name}>
                {dashboard.name}
              </h3>
              {dashDefault(dashboard) && (
                <span className="op-badge op-badge--teal op-badge--sm">
                  <Flag size={11} className="op-mr-1" aria-hidden="true" />
                  {t("default", "Default")}
                </span>
              )}
            </div>
          )}
          <div className="op-inline op-inline--align-center op-inline--gap-sm op-mt-xs">
            <span className={`op-badge op-badge--sm ${visibilityBadgeClass(dashboard.visibility)}`}>
              {dashboard.visibility}
            </span>
            <span className="op-badge op-badge--sm op-badge--gray">v{dashVersion(dashboard)}</span>
            <span className="op-text-xs op-text-muted">
              {formatNumber(widgetCount)} {widgetCount === 1 ? t("widget", "widget") : t("widgets", "widgets")}
            </span>
          </div>
        </div>
        <button
          type="button"
          className={`op-btn op-btn--icon op-btn--sm ${isFav ? "op-btn--secondary" : "op-btn--ghost"}`}
          onClick={() => onFavorite(dashboard, !isFav)}
          disabled={busy}
          title={isFav ? t("removeFavorite", "Remove from favorites") : t("addFavorite", "Add to favorites")}
          aria-label={isFav ? t("removeFavorite", "Remove from favorites") : t("addFavorite", "Add to favorites")}
        >
          {isFav ? <Star size={14} fill="currentColor" /> : <StarOff size={14} />}
        </button>
      </div>

      {isEditing ? (
        <div className="op-stack op-stack--gap-sm">
          <input
            className="op-input op-input--sm"
            value={editDraft?.description ?? ""}
            onChange={(e) => onEditChange({ description: e.target.value })}
            placeholder={t("descriptionPlaceholder", "Description")}
          />
          <select
            className="op-select op-select--sm"
            value={editDraft?.visibility ?? dashboard.visibility}
            onChange={(e) => onEditChange({ visibility: e.target.value })}
            aria-label={t("visibility", "Visibility")}
          >
            {VISIBILITY_OPTIONS.map((v) => (
              <option key={v} value={v}>{v}</option>
            ))}
          </select>
        </div>
      ) : (
        <p className="op-text-sm op-text-muted op-m-0">
          {dashboard.description || t("noDescription", "No description")}
        </p>
      )}

      <div className="op-text-xs op-text-muted">
        <Clock size={12} className="op-inline op-mr-1" aria-hidden="true" />
        {t("updated", "Updated")} {formatDate(dashUpdatedAt(dashboard))}
      </div>

      {isEditing ? (
        <div className="op-inline op-inline--justify-end op-inline--gap-sm">
          <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={onCancelEdit} disabled={busy}>
            <X size={13} className="op-mr-1" aria-hidden="true" />{t("cancel", "Cancel")}
          </button>
          <button
            type="button"
            className="op-btn op-btn--primary op-btn--sm"
            onClick={() => onSaveEdit(dashboard.id)}
            disabled={busy || !(editDraft?.name ?? "").trim()}
          >
            <Check size={13} className="op-mr-1" aria-hidden="true" />{t("save", "Save")}
          </button>
        </div>
      ) : (
        <div className="op-inline op-inline--justify-between op-inline--gap-sm op-pt-sm op-border-t op-border-light">
          <div className="op-inline op-inline--gap-xs">
            <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={() => onStartEdit(dashboard)} disabled={busy}>
              <Pencil size={13} className="op-mr-1" aria-hidden="true" />{t("edit", "Edit")}
            </button>
            <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={() => onDuplicate(dashboard)} disabled={busy}>
              <Copy size={13} className="op-mr-1" aria-hidden="true" />{t("duplicate", "Duplicate")}
            </button>
          </div>
          <div className="op-inline op-inline--gap-xs">
            <button
              type="button"
              className="op-btn op-btn--ghost op-btn--sm"
              onClick={() => onSetDefault(dashboard)}
              disabled={busy || dashDefault(dashboard)}
              title={t("setDefault", "Set as default dashboard")}
            >
              <Flag size={13} className="op-mr-1" aria-hidden="true" />{t("defaultShort", "Default")}
            </button>
            <button type="button" className="op-btn op-btn--ghost op-btn--sm op-btn--danger" onClick={() => onDelete(dashboard)} disabled={busy}>
              <Trash2 size={13} className="op-mr-1" aria-hidden="true" />{t("delete", "Delete")}
            </button>
          </div>
        </div>
      )}

      <div className="op-inline op-inline--justify-between op-inline--align-center">
        <button type="button" className="op-btn op-btn--secondary op-btn--sm" onClick={() => onOpen(dashboard)}>
          <LayoutGrid size={13} className="op-mr-1" aria-hidden="true" />{t("details", "Details")}
        </button>
        <Link to={fullPath} className="op-btn op-btn--ghost op-btn--sm">
          {t("open", "Open")} <ExternalLink size={13} className="op-ml-1" aria-hidden="true" />
        </Link>
      </div>
    </div>
  );
}

// ── VersionHistoryPanel ────────────────────────────────────────────────────────

export interface VersionHistoryPanelProps {
  dashboardId: string;
  onRestored?: () => void;
}

export function VersionHistoryPanel({ dashboardId, onRestored }: VersionHistoryPanelProps) {
  const { t } = useTranslation("reports");
  const qc = useQueryClient();
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);

  const { data: versions = [], isLoading } = useQuery({
    queryKey: ["reports", "dashboard-versions", dashboardId],
    queryFn: () => fetchVersions(dashboardId),
    enabled: !!dashboardId,
  });

  const snapshotMutation = useMutation({
    mutationFn: (snapshotNote: string) =>
      api.post(`/api/reports/dashboards/${dashboardId}/versions`, { note: snapshotNote || undefined }).then((r) => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["reports", "dashboard-versions", dashboardId] });
      setNote("");
      setError(null);
    },
    onError: (err: Error) => setError(errMsg(err)),
  });

  const restoreMutation = useMutation({
    mutationFn: (version: number) =>
      api.post(`/api/reports/dashboards/${dashboardId}/versions/${version}/restore`).then((r) => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["reports", "dashboard-versions", dashboardId] });
      qc.invalidateQueries({ queryKey: ["reports", "dashboards"] });
      setError(null);
      onRestored?.();
    },
    onError: (err: Error) => setError(errMsg(err)),
  });

  return (
    <div className="op-stack op-stack--gap-md">
      <div className="op-inline op-inline--gap-sm op-inline--align-center">
        <input
          className="op-input op-input--sm op-flex-1"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder={t("snapshotNote", "Snapshot note (optional)…")}
        />
        <button
          type="button"
          className="op-btn op-btn--primary op-btn--sm"
          onClick={() => snapshotMutation.mutate(note)}
          disabled={snapshotMutation.isPending}
        >
          <RefreshCw size={13} className="op-mr-1" aria-hidden="true" />
          {snapshotMutation.isPending ? t("snapshotting", "Snapshotting…") : t("snapshotNow", "Snapshot now")}
        </button>
      </div>

      {error && <div className="op-alert op-alert--danger op-text-sm">{error}</div>}
      {isLoading && <div className="op-spinner op-spinner--md op-mx-auto op-my-lg" />}

      {!isLoading && versions.length === 0 && (
        <div className="op-text-center op-text-muted op-text-sm op-py-md">
          {t("noVersions", "No snapshots yet. Create one to capture this dashboard state.")}
        </div>
      )}

      <div className="op-overflow-x-auto">
        <table className="op-table">
          <thead>
            <tr>
              <th className="op-text-xs op-font-semibold op-text-muted op-uppercase">{t("version", "Version")}</th>
              <th className="op-text-xs op-font-semibold op-text-muted op-uppercase">{t("note", "Note")}</th>
              <th className="op-text-xs op-font-semibold op-text-muted op-uppercase">{t("by", "By")}</th>
              <th className="op-text-xs op-font-semibold op-text-muted op-uppercase">{t("created", "Created")}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {versions.map((v) => (
              <tr key={v.id}>
                <td className="op-text-sm op-font-semibold">v{v.version}</td>
                <td className="op-text-sm op-truncate">{v.snapshot_note ?? "—"}</td>
                <td className="op-text-sm">{v.snapshot_by ? v.snapshot_by.slice(0, 8) : "—"}</td>
                <td className="op-text-sm">{formatDate(v.created_at)}</td>
                <td className="op-text-right">
                  <button
                    type="button"
                    className="op-btn op-btn--ghost op-btn--sm"
                    onClick={() => restoreMutation.mutate(v.version)}
                    disabled={restoreMutation.isPending}
                  >
                    <RotateCcw size={13} className="op-mr-1" aria-hidden="true" />{t("restore", "Restore")}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ── Main component ─────────────────────────────────────────────────────────────

type DetailTab = "layout" | "versions" | "shares";

export default function DashboardsManager() {
  const { t } = useTranslation("reports");
  const qc = useQueryClient();

  const [search, setSearch] = useState("");
  const [visibilityFilter, setVisibilityFilter] = useState<string>("all");
  const [showCreate, setShowCreate] = useState(false);
  const [selected, setSelected] = useState<DashboardRow | null>(null);
  const [detailTab, setDetailTab] = useState<DetailTab>("layout");
  const [editDraft, setEditDraft] = useState<EditDraft | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DashboardRow | null>(null);
  const [detailError, setDetailError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const invalidateDashboards = () => {
    qc.invalidateQueries({ queryKey: ["reports", "dashboards"] });
  };

  const { data: dashboards = [], isLoading } = useQuery({
    queryKey: ["reports", "dashboards"],
    queryFn: fetchDashboards,
  });

  const { data: templates = [] } = useQuery({
    queryKey: ["reports", "dashboard-templates"],
    queryFn: fetchTemplates,
  });

  const { data: shares = [] } = useQuery({
    queryKey: ["reports", "dashboard-shares", selected?.id],
    queryFn: () => fetchShares(selected!.id),
    enabled: !!selected,
  });

  const createMutation = useMutation({
    mutationFn: (payload: { name: string; description: string; visibility: string; templateId?: string }) => {
      if (payload.templateId) {
        return api
          .post(`/api/reports/dashboards/templates/${payload.templateId}/instantiate`, {
            name: payload.name,
            description: payload.description || undefined,
          })
          .then((r) => r.data);
      }
      return api
        .post("/api/reports/dashboards", {
          name: payload.name,
          description: payload.description || null,
          visibility: payload.visibility,
        })
        .then((r) => r.data);
    },
    onSuccess: () => {
      invalidateDashboards();
      setShowCreate(false);
    },
  });

  const updateMutation = useMutation({
    mutationFn: (d: EditDraft) =>
      api.patch(`/api/reports/dashboards/${d.id}`, { name: d.name, description: d.description, visibility: d.visibility }).then((r) => r.data),
    onSuccess: () => {
      invalidateDashboards();
      setEditDraft(null);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.delete(`/api/reports/dashboards/${id}`).then((r) => r.data),
    onSuccess: () => {
      invalidateDashboards();
      setDeleteTarget(null);
      setSelected(null);
    },
  });

  const favoriteMutation = useMutation({
    mutationFn: ({ id, favorite }: { id: string; favorite: boolean }) =>
      api.post(`/api/reports/dashboards/${id}/favorite`, { favorite }).then((r) => r.data),
    onSuccess: invalidateDashboards,
  });

  const duplicateMutation = useMutation({
    mutationFn: (id: string) => api.post(`/api/reports/dashboards/${id}/duplicate`).then((r) => r.data),
    onSuccess: invalidateDashboards,
  });

  const setDefaultMutation = useMutation({
    mutationFn: (id: string) => api.post(`/api/reports/dashboards/${id}/default`).then((r) => r.data),
    onSuccess: invalidateDashboards,
  });

  const importLayoutMutation = useMutation({
    mutationFn: ({ id, layout, pages, theme }: { id: string; layout: unknown[]; pages?: unknown; theme?: string }) =>
      api.post(`/api/reports/dashboards/${id}/layout/import`, { layout, pages, theme }).then((r) => r.data),
    onSuccess: () => {
      invalidateDashboards();
      setDetailError(null);
    },
    onError: (err: Error) => setDetailError(errMsg(err)),
  });

  const addShareMutation = useMutation({
    mutationFn: (payload: { id: string; share_with_type: string; share_with_id?: string; share_with_role?: string; permission: string }) =>
      api
        .post(`/api/reports/dashboards/${payload.id}/shares`, {
          share_with_type: payload.share_with_type,
          share_with_id: payload.share_with_id || undefined,
          share_with_role: payload.share_with_role || undefined,
          permission: payload.permission,
        })
        .then((r) => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["reports", "dashboard-shares", selected?.id] });
      setDetailError(null);
    },
    onError: (err: Error) => setDetailError(errMsg(err)),
  });

  const removeShareMutation = useMutation({
    mutationFn: ({ id, shareId }: { id: string; shareId: string }) =>
      api.delete(`/api/reports/dashboards/${id}/shares/${shareId}`).then((r) => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["reports", "dashboard-shares", selected?.id] });
      setDetailError(null);
    },
    onError: (err: Error) => setDetailError(errMsg(err)),
  });

  const busy =
    createMutation.isPending ||
    updateMutation.isPending ||
    deleteMutation.isPending ||
    favoriteMutation.isPending ||
    duplicateMutation.isPending ||
    setDefaultMutation.isPending ||
    importLayoutMutation.isPending;

  const visibleDashboards = useMemo(() => {
    let list = dashboards;
    if (visibilityFilter !== "all") list = list.filter((d) => d.visibility === visibilityFilter);
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      list = list.filter(
        (d) => d.name.toLowerCase().includes(q) || (d.description ?? "").toLowerCase().includes(q)
      );
    }
    return [...list].sort((a, b) => {
      const au = dashUpdatedAt(a);
      const bu = dashUpdatedAt(b);
      if (au < bu) return 1;
      if (au > bu) return -1;
      return 0;
    });
  }, [dashboards, search, visibilityFilter]);

  // ── Create modal state ───────────────────────────────────────────────────────
  const [createName, setCreateName] = useState("");
  const [createDesc, setCreateDesc] = useState("");
  const [createVisibility, setCreateVisibility] = useState<string>("private");
  const [createTemplate, setCreateTemplate] = useState<string>("");

  function openCreate() {
    setCreateName("");
    setCreateDesc("");
    setCreateVisibility("private");
    setCreateTemplate("");
    setShowCreate(true);
  }

  function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!createName.trim()) return;
    createMutation.mutate({
      name: createName,
      description: createDesc,
      visibility: createVisibility,
      templateId: createTemplate || undefined,
    });
  }

  // ── Detail panel share form state ────────────────────────────────────────────
  const [shareType, setShareType] = useState<string>("user");
  const [shareId, setShareId] = useState("");
  const [shareRole, setShareRole] = useState("");
  const [sharePermission, setSharePermission] = useState<string>("view");

  function openDetails(d: DashboardRow) {
    setSelected(d);
    setDetailTab("layout");
    setDetailError(null);
  }

  function handleAddShare(e: React.FormEvent) {
    e.preventDefault();
    if (!selected) return;
    const id = shareType === "role" ? undefined : shareId.trim();
    const role = shareType === "role" ? shareRole.trim() : undefined;
    if (shareType !== "role" && !id) return;
    if (shareType === "role" && !role) return;
    addShareMutation.mutate({ id: selected.id, share_with_type: shareType, share_with_id: id, share_with_role: role, permission: sharePermission });
    setShareId("");
    setShareRole("");
  }

  function handleExport(d: DashboardRow) {
    downloadLayout(d).catch((err: unknown) => setDetailError(errMsg(err)));
  }

  function handleImport(d: DashboardRow, file: File | null) {
    if (!file) return;
    file
      .text()
      .then((text) => parseLayoutImport(text))
      .then((parsed) => importLayoutMutation.mutate({ id: d.id, ...parsed }))
      .catch((err: unknown) => setDetailError(errMsg(err)));
  }

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-header__title">{t("dashboards", "Dashboards")}</h1>
          <p className="op-page-header__sub">{t("dashboardsSubtitle", "Manage, version and share BI dashboards")}</p>
        </div>
        <div className="op-page-header__actions op-inline op-inline--align-center op-inline--gap-md">
          <input
            className="op-input"
            style={{ width: 260 }}
            placeholder={t("searchDashboards", "Search dashboards…")}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <select
            className="op-select op-w-36"
            value={visibilityFilter}
            onChange={(e) => setVisibilityFilter(e.target.value)}
            aria-label={t("filterVisibility", "Filter by visibility")}
          >
            <option value="all">{t("allVisibility", "All visibility")}</option>
            {VISIBILITY_OPTIONS.map((v) => (
              <option key={v} value={v}>{v}</option>
            ))}
          </select>
          <button type="button" className="op-btn op-btn--primary" onClick={openCreate}>
            <Plus size={15} className="op-mr-1" aria-hidden="true" />{t("newDashboard", "New Dashboard")}
          </button>
        </div>
      </div>

      {isLoading && <div className="op-spinner op-spinner--lg op-mx-auto op-my-3xl" />}

      {!isLoading && visibleDashboards.length === 0 && (
        <div className="op-empty-state">
          <div className="op-empty-state__icon">
            <LayoutGrid size={24} aria-hidden="true" />
          </div>
          <p className="op-empty-state__title">{t("noDashboards", "No dashboards found")}</p>
          <p className="op-empty-state__description">{t("noDashboardsDesc", "Create a dashboard or adjust your filters.")}</p>
          <button type="button" className="op-btn op-btn--primary" onClick={openCreate}>
            {t("newDashboard", "New Dashboard")}
          </button>
        </div>
      )}

      {visibleDashboards.length > 0 && (
        <div
          className="op-grid op-grid--2 op-grid--3"
          style={{ gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))" }}
        >
          {visibleDashboards.map((d) => (
            <DashboardCard
              key={d.id}
              dashboard={d}
              editDraft={editDraft}
              onEditChange={(patch) => setEditDraft((prev) => (prev ? { ...prev, ...patch } : prev))}
              onStartEdit={(dash) => setEditDraft({ id: dash.id, name: dash.name, description: dash.description ?? "", visibility: dash.visibility })}
              onSaveEdit={() => { if (editDraft) updateMutation.mutate(editDraft); }}
              onCancelEdit={() => setEditDraft(null)}
              onFavorite={(dash, next) => favoriteMutation.mutate({ id: dash.id, favorite: next })}
              onDuplicate={(dash) => duplicateMutation.mutate(dash.id)}
              onDelete={(dash) => setDeleteTarget(dash)}
              onSetDefault={(dash) => setDefaultMutation.mutate(dash.id)}
              onOpen={openDetails}
              busy={busy}
            />
          ))}
        </div>
      )}

      {/* Create modal */}
      {showCreate && (
        <div className="op-modal-overlay" onClick={(e) => { if (e.target === e.currentTarget) setShowCreate(false); }}>
          <div className="op-modal op-modal--md">
            <div className="op-modal__header">
              <h2 className="op-modal-title">{t("newDashboard", "New Dashboard")}</h2>
              <button type="button" className="op-modal-close" onClick={() => setShowCreate(false)} aria-label="Close">
                <X size={16} />
              </button>
            </div>
            <form onSubmit={handleCreate}>
              <div className="op-modal__body op-stack op-stack--gap-md">
                <div className="op-form-field">
                  <label className="op-form-field__label" htmlFor="dash-name">{t("name", "Name")} *</label>
                  <input
                    id="dash-name"
                    className="op-input"
                    value={createName}
                    onChange={(e) => setCreateName(e.target.value)}
                    placeholder="e.g. Executive Overview"
                    required
                  />
                </div>
                <div className="op-form-field">
                  <label className="op-form-field__label" htmlFor="dash-desc">{t("description", "Description")}</label>
                  <input
                    id="dash-desc"
                    className="op-input"
                    value={createDesc}
                    onChange={(e) => setCreateDesc(e.target.value)}
                    placeholder={t("descriptionPlaceholder", "What does this dashboard show?")}
                  />
                </div>
                <div className="op-form-field">
                  <label className="op-form-field__label" htmlFor="dash-vis">{t("visibility", "Visibility")}</label>
                  <select
                    id="dash-vis"
                    className="op-select"
                    value={createVisibility}
                    onChange={(e) => setCreateVisibility(e.target.value)}
                  >
                    {VISIBILITY_OPTIONS.map((v) => (
                      <option key={v} value={v}>{v}</option>
                    ))}
                  </select>
                </div>
                <div className="op-form-field">
                  <label className="op-form-field__label" htmlFor="dash-template">{t("template", "Start from template (optional)")}</label>
                  <select
                    id="dash-template"
                    className="op-select"
                    value={createTemplate}
                    onChange={(e) => setCreateTemplate(e.target.value)}
                  >
                    <option value="">{t("noTemplate", "— None —")}</option>
                    {templates.map((tp) => (
                      <option key={tp.id} value={tp.id}>{tp.name}</option>
                    ))}
                  </select>
                  {createTemplate && (
                    <div className="op-text-xs op-text-muted op-mt-xs">
                      {t("templateHint", "Templates create a private copy instantiated from the template.")}
                    </div>
                  )}
                </div>
                {createMutation.isError && (
                  <div className="op-alert op-alert--danger op-text-sm">{errMsg(createMutation.error)}</div>
                )}
              </div>
              <div className="op-modal__footer">
                <button type="button" className="op-btn op-btn--ghost" onClick={() => setShowCreate(false)}>{t("cancel", "Cancel")}</button>
                <button type="submit" className="op-btn op-btn--primary" disabled={!createName.trim() || createMutation.isPending}>
                  {createMutation.isPending ? t("creating", "Creating…") : t("create", "Create")}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete confirm */}
      {deleteTarget && (
        <div className="op-modal-overlay" onClick={(e) => { if (e.target === e.currentTarget) setDeleteTarget(null); }}>
          <div className="op-modal op-modal--sm">
            <div className="op-modal__header">
              <h2 className="op-modal-title">{t("deleteDashboard", "Delete dashboard?")}</h2>
              <button type="button" className="op-modal-close" onClick={() => setDeleteTarget(null)} aria-label="Close">
                <X size={16} />
              </button>
            </div>
            <div className="op-modal__body">
              <p className="op-text-sm op-m-0">
                {t("deleteConfirm", "Delete")} <strong>{deleteTarget.name}</strong>? {t("deleteWarning", "This removes the dashboard, its shares and all version snapshots.")}
              </p>
            </div>
            <div className="op-modal__footer">
              <button type="button" className="op-btn op-btn--ghost" onClick={() => setDeleteTarget(null)}>{t("cancel", "Cancel")}</button>
              <button
                type="button"
                className="op-btn op-btn--danger"
                onClick={() => deleteMutation.mutate(deleteTarget.id)}
                disabled={deleteMutation.isPending}
              >
                <Trash2 size={14} className="op-mr-1" aria-hidden="true" />
                {deleteMutation.isPending ? t("deleting", "Deleting…") : t("delete", "Delete")}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Detail slide-over */}
      {selected && (
        <div className="op-slide-over op-slide-over--lg">
          <div className="op-slide-over__header">
            <div className="op-min-w-0">
              <div className="op-inline op-inline--align-center op-inline--gap-sm">
                <h2 className="op-text-base op-font-semibold op-m-0 op-truncate">{selected.name}</h2>
                <span className={`op-badge op-badge--sm ${visibilityBadgeClass(selected.visibility)}`}>{selected.visibility}</span>
              </div>
              <div className="op-text-xs op-text-muted op-mt-xs">
                v{dashVersion(selected)} · {formatDate(dashUpdatedAt(selected))}
              </div>
            </div>
            <button type="button" className="op-btn op-btn--ghost op-btn--sm op-btn--icon" onClick={() => setSelected(null)} aria-label="Close panel">
              <X size={16} />
            </button>
          </div>

          <div className="op-tabs op-px-md" role="tablist">
            <button
              type="button"
              role="tab"
              className={`op-tab ${detailTab === "layout" ? "op-tab--active" : ""}`}
              onClick={() => setDetailTab("layout")}
            >
              <LayoutGrid size={13} className="op-mr-1 op-inline" aria-hidden="true" />{t("layout", "Layout")}
            </button>
            <button
              type="button"
              role="tab"
              className={`op-tab ${detailTab === "versions" ? "op-tab--active" : ""}`}
              onClick={() => setDetailTab("versions")}
            >
              <History size={13} className="op-mr-1 op-inline" aria-hidden="true" />{t("versions", "Versions")}
            </button>
            <button
              type="button"
              role="tab"
              className={`op-tab ${detailTab === "shares" ? "op-tab--active" : ""}`}
              onClick={() => setDetailTab("shares")}
            >
              <Users size={13} className="op-mr-1 op-inline" aria-hidden="true" />{t("shares", "Shares")}
            </button>
          </div>

          <div className="op-slide-over__table">
            {detailError && (
              <div className="op-alert op-alert--danger op-text-sm op-mb-md">{detailError}</div>
            )}

            {detailTab === "layout" && (
              <div className="op-stack op-stack--gap-md">
                <div className="op-inline op-inline--justify-between op-inline--align-center">
                  <div className="op-text-sm op-text-muted">
                    {formatNumber(visibleWidgets(selected).length)} {t("widgets", "widgets")}
                  </div>
                  <div className="op-inline op-inline--gap-sm">
                    <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={() => handleExport(selected)}>
                      <Download size={13} className="op-mr-1" aria-hidden="true" />{t("exportLayout", "Export layout")}
                    </button>
                    <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={() => fileInputRef.current?.click()}>
                      <Upload size={13} className="op-mr-1" aria-hidden="true" />{t("importLayout", "Import layout")}
                    </button>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".json,application/json"
                      style={{ display: "none" }}
                      onChange={(e) => { handleImport(selected, e.target.files?.[0] ?? null); e.target.value = ""; }}
                    />
                  </div>
                </div>

                {visibleWidgets(selected).length === 0 && (
                  <div className="op-text-center op-text-muted op-text-sm op-py-lg">
                    {t("noWidgets", "No widgets in this layout yet.")}
                  </div>
                )}

                <div className="op-overflow-x-auto">
                  <table className="op-table">
                    <thead>
                      <tr>
                        <th className="op-text-xs op-font-semibold op-text-muted op-uppercase">{t("widget", "Widget")}</th>
                        <th className="op-text-xs op-font-semibold op-text-muted op-uppercase">{t("type", "Type")}</th>
                        <th className="op-text-xs op-font-semibold op-text-muted op-uppercase">{t("position", "Position")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visibleWidgets(selected).map((w, i) => (
                        <tr key={w.instanceId ?? w.widgetId ?? `w-${i}`}>
                          <td className="op-text-sm">{w.name ?? w.widgetId ?? `#${i + 1}`}</td>
                          <td>
                            <span className="op-badge op-badge--sm op-badge--info">{widgetTypeLabel(w.widgetType)}</span>
                          </td>
                          <td className="op-text-sm op-text-muted">
                            {w.col !== undefined && w.row !== undefined
                              ? `c${w.col + 1}, r${w.row + 1} · ${w.w}×${w.h}`
                              : "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="op-inline op-inline--justify-end">
                  <Link to={`/reports/dashboards/${selected.id}`} className="op-btn op-btn--secondary op-btn--sm">
                    {t("openFullDashboard", "Open full dashboard")} <ExternalLink size={13} className="op-ml-1" aria-hidden="true" />
                  </Link>
                </div>
              </div>
            )}

            {detailTab === "versions" && (
              <VersionHistoryPanel dashboardId={selected.id} onRestored={() => setSelected((s) => (s ? { ...s, version: (Number(s.version) || 1) + 1 } : s))} />
            )}

            {detailTab === "shares" && (
              <div className="op-stack op-stack--gap-md">
                <form onSubmit={handleAddShare} className="op-stack op-stack--gap-sm">
                  <div className="op-inline op-inline--wrap op-inline--gap-sm">
                    <select className="op-select op-select--sm" value={shareType} onChange={(e) => setShareType(e.target.value)} aria-label="Share with type">
                      {SHARE_TYPES.map((st) => (
                        <option key={st} value={st}>{st}</option>
                      ))}
                    </select>
                    {shareType === "role" ? (
                      <input
                        className="op-input op-input--sm op-flex-1"
                        value={shareRole}
                        onChange={(e) => setShareRole(e.target.value)}
                        placeholder={t("rolePlaceholder", "Role (e.g. manager)…")}
                      />
                    ) : (
                      <input
                        className="op-input op-input--sm op-flex-1"
                        value={shareId}
                        onChange={(e) => setShareId(e.target.value)}
                        placeholder={shareType === "user" ? "User id…" : shareType === "team" ? "Team id…" : "Branch id…"}
                      />
                    )}
                    <select className="op-select op-select--sm" value={sharePermission} onChange={(e) => setSharePermission(e.target.value)} aria-label="Permission">
                      {SHARE_PERMISSIONS.map((p) => (
                        <option key={p} value={p}>{p}</option>
                      ))}
                    </select>
                    <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={addShareMutation.isPending}>
                      <Plus size={13} className="op-mr-1" aria-hidden="true" />{t("addShare", "Add share")}
                    </button>
                  </div>
                  <div className="op-text-xs op-text-muted">
                    {t("shareIdHint", "Enter the recipient UUID for user/team/branch shares; choose a role name for role shares.")}
                  </div>
                </form>

                {shares.length === 0 && (
                  <div className="op-text-center op-text-muted op-text-sm op-py-md">
                    {t("noShares", "No shares yet — this dashboard is not explicitly shared.")}
                  </div>
                )}

                <div className="op-overflow-x-auto">
                  <table className="op-table">
                    <thead>
                      <tr>
                        <th className="op-text-xs op-font-semibold op-text-muted op-uppercase">{t("type", "Type")}</th>
                        <th className="op-text-xs op-font-semibold op-text-muted op-uppercase">{t("recipient", "Recipient")}</th>
                        <th className="op-text-xs op-font-semibold op-text-muted op-uppercase">{t("permission", "Permission")}</th>
                        <th />
                      </tr>
                    </thead>
                    <tbody>
                      {shares.map((s) => (
                        <tr key={s.id}>
                          <td>
                            <span className="op-badge op-badge--sm op-badge--neutral">{s.share_with_type}</span>
                          </td>
                          <td className="op-text-sm">{s.share_with_role ?? (s.share_with_id ? s.share_with_id.slice(0, 8) : "—")}</td>
                          <td className="op-text-sm">{s.permission}</td>
                          <td className="op-text-right">
                            <button
                              type="button"
                              className="op-btn op-btn--ghost op-btn--sm op-btn--danger"
                              onClick={() => removeShareMutation.mutate({ id: selected.id, shareId: s.id })}
                              disabled={removeShareMutation.isPending}
                              aria-label="Remove share"
                            >
                              <Trash2 size={13} />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
