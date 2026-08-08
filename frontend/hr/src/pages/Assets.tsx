import React, { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Laptop } from "lucide-react";
import { ListPageLayout } from "@shared/components/ListPageLayout";
import { DataTable } from "@shared/components/data/DataTable";
import type { Column } from "@shared/components/data/DataTable";
import api from "@shared/lib/apiClient";
import { toast } from "sonner";
import { useHrEmployees, employeeDisplayName } from "../lib/useHrEmployees";

// ── Types ─────────────────────────────────────────────────────────────────────

interface EmployeeAsset {
  id: string;
  employeeId: string;
  assetType: string;
  assetName: string;
  serialNumber: string | null;
  provider: string | null;
  status: string;
  assignedAt: string | null;
  returnedAt: string | null;
  condition: string | null;
  damageReport: unknown;
  notes: string | null;
  createdAt: string;
}

interface AssetAssignmentHistory {
  id: string;
  assetId: string;
  employeeId: string;
  assignedAt: string;
  returnedAt: string | null;
  conditionOnAssign: string | null;
  conditionOnReturn: string | null;
  createdBy: string | null;
}

interface AssetForm {
  employeeId: string;
  assetType: string;
  assetName: string;
  serialNumber: string;
  provider: string;
  status: string;
  condition: string;
  notes: string;
}

interface AssetStats {
  assigned: number;
  transferred: number;
  returned: number;
  damaged: number;
  maintenance: number;
  total: number;
}

const ASSET_TYPES = ["laptop", "phone", "badge", "vehicle", "software_license", "other"] as const;
const ASSET_STATUSES = ["assigned", "transferred", "returned", "damaged", "maintenance"] as const;
const DAMAGE_SEVERITIES = ["minor", "moderate", "severe", "total_loss"] as const;

const ASSET_TYPE_LABELS: Record<string, string> = {
  laptop: "Laptop",
  phone: "Phone",
  badge: "Badge",
  vehicle: "Vehicle",
  software_license: "Software License",
  other: "Other",
};

const STATUS_BADGE: Record<string, string> = {
  assigned: "op-badge--success",
  transferred: "op-badge--info",
  returned: "op-badge--neutral",
  damaged: "op-badge--danger",
  maintenance: "op-badge--warning",
};

const EMPTY_FORM: AssetForm = {
  employeeId: "",
  assetType: "laptop",
  assetName: "",
  serialNumber: "",
  provider: "",
  status: "assigned",
  condition: "",
  notes: "",
};

function asArray(raw: unknown): unknown[] {
  return Array.isArray(raw) ? raw : [];
}

type PendingAction =
  | { kind: "transfer"; asset: EmployeeAsset }
  | { kind: "return"; asset: EmployeeAsset }
  | { kind: "damage"; asset: EmployeeAsset }
  | { kind: "history"; asset: EmployeeAsset }
  | null;

// ── Assets page ───────────────────────────────────────────────────────────────

export default function Assets() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { data: employees } = useHrEmployees();
  const empList = employees ?? [];

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [employeeFilter, setEmployeeFilter] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<AssetForm>(EMPTY_FORM);
  const [action, setAction] = useState<PendingAction>(null);
  const [transferEmpId, setTransferEmpId] = useState("");
  const [returnCondition, setReturnCondition] = useState("");
  const [damageDesc, setDamageDesc] = useState("");
  const [damageSeverity, setDamageSeverity] = useState<string>("moderate");

  const { data: assets = [], isLoading } = useQuery<EmployeeAsset[]>({
    queryKey: ["hr-assets"],
    queryFn: () => api.get("/api/hr/employee-assets").then(r => asArray(r.data) as EmployeeAsset[]),
  });

  const { data: stats } = useQuery<AssetStats>({
    queryKey: ["hr-asset-stats"],
    queryFn: () => api.get("/api/hr/stats/assets").then(r => r.data as AssetStats),
  });

  const empMap = useMemo(() => {
    const m = new Map<string, { firstName?: string; lastName?: string; email?: string }>();
    for (const e of empList) m.set(e.id, e);
    return m;
  }, [empList]);

  const invalidation = [
    { queryKey: ["hr-assets"] },
    { queryKey: ["hr-asset-stats"] },
  ];

  const createAsset = useMutation({
    mutationFn: (payload: AssetForm) => api.post("/api/hr/employee-assets", {
      employeeId: payload.employeeId,
      assetType: payload.assetType,
      assetName: payload.assetName,
      serialNumber: payload.serialNumber || null,
      provider: payload.provider || null,
      status: payload.status || "assigned",
      condition: payload.condition || null,
      notes: payload.notes || null,
    }),
    onSuccess: () => {
      toast.success("Asset created");
      qc.invalidateQueries({ queryKey: ["hr-assets"] });
      qc.invalidateQueries({ queryKey: ["hr-asset-stats"] });
      setShowForm(false);
      setForm(EMPTY_FORM);
    },
    onError: () => toast.error("Failed to create asset"),
  });

  const archiveAsset = useMutation({
    mutationFn: (id: string) => api.delete(`/api/hr/employee-assets/${id}`),
    onSuccess: () => {
      toast.success("Asset archived");
      qc.invalidateQueries({ queryKey: ["hr-assets"] });
      qc.invalidateQueries({ queryKey: ["hr-asset-stats"] });
    },
    onError: (err: unknown) => {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(msg ?? "Cannot archive an asset with an active assignment");
    },
  });

  const transferAsset = useMutation({
    mutationFn: ({ id, toEmployeeId }: { id: string; toEmployeeId: string }) =>
      api.post(`/api/hr/employee-assets/${id}/transfer`, { toEmployeeId }),
    onSuccess: () => {
      toast.success("Asset transferred");
      invalidateAssets();
      setAction(null);
      setTransferEmpId("");
    },
    onError: () => toast.error("Transfer failed — asset must be currently assigned"),
  });

  const returnAsset = useMutation({
    mutationFn: ({ id, condition }: { id: string; condition: string }) =>
      api.post(`/api/hr/employee-assets/${id}/return`, { conditionOnReturn: condition || null }),
    onSuccess: () => {
      toast.success("Asset returned");
      invalidateAssets();
      setAction(null);
      setReturnCondition("");
    },
    onError: () => toast.error("Return failed — asset must be currently assigned"),
  });

  const reportDamage = useMutation({
    mutationFn: ({ id, description, severity }: { id: string; description: string; severity: string }) =>
      api.post(`/api/hr/employee-assets/${id}/damage`, { description, severity }),
    onSuccess: () => {
      toast.success("Damage reported");
      invalidateAssets();
      setAction(null);
      setDamageDesc("");
    },
    onError: () => toast.error("Failed to report damage"),
  });

  function invalidateAssets() {
    for (const k of invalidation) qc.invalidateQueries(k);
  }

  function startCreate() {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setShowForm(true);
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.employeeId || !form.assetName.trim()) {
      toast.error("Employee and asset name are required");
      return;
    }
    createAsset.mutate(form);
  }

  const filtered = assets.filter(a => {
    if (search && ![a.assetName, a.serialNumber ?? "", a.assetType].join(" ").toLowerCase().includes(search.toLowerCase())) return false;
    if (statusFilter && a.status !== statusFilter) return false;
    if (typeFilter && a.assetType !== typeFilter) return false;
    if (employeeFilter && a.employeeId !== employeeFilter) return false;
    return true;
  });

  const columns: Column<EmployeeAsset>[] = [
    {
      key: "assetName",
      header: t("assets.name", "Asset"),
      render: (v, row) => (
        <div>
          <div style={{ fontWeight: 500 }}>{v as string}</div>
          <div style={{ fontSize: "var(--op-text-xs)", color: "var(--op-muted)" }}>
            {row.serialNumber ? `SN: ${row.serialNumber}` : "No serial"}
          </div>
        </div>
      ),
    },
    {
      key: "assetType",
      header: t("assets.type", "Type"),
      width: "150px",
      render: (v) => ASSET_TYPE_LABELS[v as string] ?? (v as string),
    },
    {
      key: "employeeId",
      header: t("assets.assignedTo", "Assigned To"),
      render: (v) => employeeDisplayName(empMap.get(v as string)),
    },
    {
      key: "provider",
      header: t("assets.provider", "Provider"),
      width: "140px",
      render: (v) => (v ? (v as string) : "—"),
    },
    {
      key: "status",
      header: t("common.status", "Status"),
      width: "130px",
      render: (v) => (
        <span className={`op-badge ${STATUS_BADGE[v as string] ?? "op-badge--neutral"}`}>
          {v as string}
        </span>
      ),
    },
    {
      key: "assignedAt",
      header: t("assets.assignedAt", "Assigned"),
      width: "120px",
      render: (v) => (v ? new Date(v as string).toLocaleDateString() : "—"),
    },
    {
      key: "actions",
      header: "",
      width: "240px",
      render: (_, row) => (
        <div style={{ display: "flex", gap: "var(--op-space-1)", flexWrap: "wrap" }}>
          <button className="op-btn op-btn--ghost op-btn--xs" onClick={() => setAction({ kind: "transfer", asset: row })} disabled={row.status !== "assigned"}>
            Transfer
          </button>
          <button className="op-btn op-btn--ghost op-btn--xs" onClick={() => setAction({ kind: "return", asset: row })} disabled={row.status !== "assigned"}>
            Return
          </button>
          <button className="op-btn op-btn--ghost op-btn--xs" onClick={() => setAction({ kind: "damage", asset: row })} disabled={row.status !== "assigned"}>
            Damage
          </button>
          <button className="op-btn op-btn--ghost op-btn--xs" onClick={() => setAction({ kind: "history", asset: row })}>
            History
          </button>
          <button className="op-btn op-btn--ghost op-btn--xs op-btn--danger" onClick={() => archiveAsset.mutate(row.id)}>
            Archive
          </button>
        </div>
      ),
    },
  ];

  return (
    <ListPageLayout<"all" | "assigned" | "returned" | "damaged" | "maintenance">
      title={t("hr.assets", "Assets")}
      subtitle={t("hr.assetsSubtitle", "Equipment and asset assignments")}
      icon={Laptop}
      onCreateNew={startCreate}
      createButtonLabel={t("assets.new", "Assign Asset")}
      searchValue={search}
      onSearchChange={setSearch}
      searchPlaceholder={t("assets.search", "Search by name, serial or type…")}
      tabs={[
        { key: "all", label: "All", count: assets.length },
        { key: "assigned", label: "Assigned", count: assets.filter(a => a.status === "assigned").length },
        { key: "returned", label: "Returned", count: assets.filter(a => a.status === "returned").length },
        { key: "damaged", label: "Damaged", count: assets.filter(a => a.status === "damaged").length },
        { key: "maintenance", label: "Maintenance", count: assets.filter(a => a.status === "maintenance").length },
      ]}
      activeTab={statusFilter === "" ? "all" : statusFilter as "all" | "assigned" | "returned" | "damaged" | "maintenance"}
      onTabChange={(tab) => setStatusFilter(tab === "all" ? "" : tab)}
      additionalActions={
        <>
          <select className="op-input op-input--sm" value={typeFilter} onChange={e => setTypeFilter(e.target.value)}>
            <option value="">All types</option>
            {ASSET_TYPES.map(tp => (
              <option key={tp} value={tp}>{ASSET_TYPE_LABELS[tp] ?? tp}</option>
            ))}
          </select>
          <select className="op-input op-input--sm" value={employeeFilter} onChange={e => setEmployeeFilter(e.target.value)}>
            <option value="">All employees</option>
            {empList.map(e => (
              <option key={e.id} value={e.id}>{employeeDisplayName(e)}</option>
            ))}
          </select>
        </>
      }
      isLoading={isLoading}
      showEmptyState={!isLoading && assets.length === 0}
      emptyState={{
        icon: Laptop,
        title: t("assets.empty", "No assets yet"),
        description: t("assets.emptyDesc", "Assign your first piece of equipment to an employee."),
        actions: (
          <button className="op-btn op-btn--primary op-btn--sm" onClick={startCreate}>
            {t("assets.new", "Assign Asset")}
          </button>
        ),
      }}
    >
      {/* KPI row */}
      <div className="op-stats-grid" style={{ marginBottom: "var(--op-space-4)" }}>
        {[
          { label: "Total", value: stats?.total ?? "—" },
          { label: "Assigned", value: stats?.assigned ?? "—" },
          { label: "Maintenance", value: stats?.maintenance ?? "—" },
          { label: "Damaged", value: stats?.damaged ?? "—" },
          { label: "Returned", value: stats?.returned ?? "—" },
        ].map(stat => (
          <div className="op-stat-card" key={stat.label}>
            <div className="op-stat-card__icon" style={{ background: "var(--op-bg)" }}>
              <Laptop size={18} color="var(--op-muted)" />
            </div>
            <div>
              <div className="op-stat-card__label">{stat.label}</div>
              <div className="op-stat-card__value">{stat.value}</div>
            </div>
          </div>
        ))}
      </div>

      {showForm && (
        <form className="op-section-card" onSubmit={handleSubmit} style={{ marginBottom: "var(--op-space-6)" }}>
          <h3 style={{ margin: "0 0 var(--op-space-4)", fontWeight: 600 }}>
            {editingId ? "Edit Asset" : "Assign New Asset"}
          </h3>
          <div className="op-grid--2">
            <div className="op-form-group">
              <label className="op-form-label">Employee *</label>
              <select
                className="op-input"
                value={form.employeeId}
                onChange={e => setForm(f => ({ ...f, employeeId: e.target.value }))}
                required
              >
                <option value="">Select employee…</option>
                {empList.map(e => (
                  <option key={e.id} value={e.id}>{employeeDisplayName(e)}</option>
                ))}
              </select>
            </div>
            <div className="op-form-group">
              <label className="op-form-label">Type</label>
              <select
                className="op-input"
                value={form.assetType}
                onChange={e => setForm(f => ({ ...f, assetType: e.target.value }))}
              >
                {ASSET_TYPES.map(tp => (
                  <option key={tp} value={tp}>{ASSET_TYPE_LABELS[tp] ?? tp}</option>
                ))}
              </select>
            </div>
            <div className="op-form-group">
              <label className="op-form-label">Asset Name *</label>
              <input
                className="op-input"
                value={form.assetName}
                onChange={e => setForm(f => ({ ...f, assetName: e.target.value }))}
                required
                placeholder="e.g. MacBook Pro 14"
              />
            </div>
            <div className="op-form-group">
              <label className="op-form-label">Serial Number</label>
              <input
                className="op-input"
                value={form.serialNumber}
                onChange={e => setForm(f => ({ ...f, serialNumber: e.target.value }))}
                placeholder="Optional"
              />
            </div>
            <div className="op-form-group">
              <label className="op-form-label">Provider / Vendor</label>
              <input
                className="op-input"
                value={form.provider}
                onChange={e => setForm(f => ({ ...f, provider: e.target.value }))}
                placeholder="Optional"
              />
            </div>
            <div className="op-form-group">
              <label className="op-form-label">Status</label>
              <select
                className="op-input"
                value={form.status}
                onChange={e => setForm(f => ({ ...f, status: e.target.value }))}
              >
                {ASSET_STATUSES.map(s => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>
            <div className="op-form-group">
              <label className="op-form-label">Condition</label>
              <input
                className="op-input"
                value={form.condition}
                onChange={e => setForm(f => ({ ...f, condition: e.target.value }))}
                placeholder="e.g. New, Good"
              />
            </div>
            <div className="op-form-group">
              <label className="op-form-label">Notes</label>
              <input
                className="op-input"
                value={form.notes}
                onChange={e => setForm(f => ({ ...f, notes: e.target.value }))}
                placeholder="Optional"
              />
            </div>
          </div>
          <div className="op-form-actions" style={{ marginTop: "var(--op-space-4)" }}>
            <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={createAsset.isPending}>
              {createAsset.isPending ? "Saving…" : "Save"}
            </button>
            <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={() => setShowForm(false)}>
              Cancel
            </button>
          </div>
        </form>
      )}

      {action && (
        <ActionPanel
          action={action}
          empList={empList}
          empMap={empMap}
          transferEmpId={transferEmpId}
          setTransferEmpId={setTransferEmpId}
          returnCondition={returnCondition}
          setReturnCondition={setReturnCondition}
          damageDesc={damageDesc}
          setDamageDesc={setDamageDesc}
          damageSeverity={damageSeverity}
          setDamageSeverity={setDamageSeverity}
          transferAsset={transferAsset}
          returnAsset={returnAsset}
          reportDamage={reportDamage}
          onClose={() => setAction(null)}
        />
      )}

      <DataTable<EmployeeAsset>
        columns={columns}
        data={filtered}
        loading={isLoading}
        emptyMessage={t("assets.noAssets", "No assets match the current filters.")}
      />
    </ListPageLayout>
  );
}

// ── ActionPanel (transfer / return / damage / history) ───────────────────────

function ActionPanel({
  action,
  empList,
  empMap,
  transferEmpId,
  setTransferEmpId,
  returnCondition,
  setReturnCondition,
  damageDesc,
  setDamageDesc,
  damageSeverity,
  setDamageSeverity,
  transferAsset,
  returnAsset,
  reportDamage,
  onClose,
}: {
  action: NonNullable<PendingAction>;
  empList: { id: string; firstName: string; lastName: string; email: string }[];
  empMap: Map<string, { firstName?: string; lastName?: string; email?: string }>;
  transferEmpId: string;
  setTransferEmpId: (v: string) => void;
  returnCondition: string;
  setReturnCondition: (v: string) => void;
  damageDesc: string;
  setDamageDesc: (v: string) => void;
  damageSeverity: string;
  setDamageSeverity: (v: string) => void;
  transferAsset: { mutate: (p: { id: string; toEmployeeId: string }) => void; isPending: boolean };
  returnAsset: { mutate: (p: { id: string; condition: string }) => void; isPending: boolean };
  reportDamage: { mutate: (p: { id: string; description: string; severity: string }) => void; isPending: boolean };
  onClose: () => void;
}) {
  const asset = action.asset;
  return (
    <div className="op-section-card" style={{ marginBottom: "var(--op-space-6)" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "var(--op-space-3)" }}>
        <h3 style={{ margin: 0, fontWeight: 600, textTransform: "capitalize" }}>
          {action.kind === "history" ? `History — ${asset.assetName}` : `${action.kind} — ${asset.assetName}`}
        </h3>
        <button className="op-btn op-btn--ghost op-btn--xs" onClick={onClose}>Close</button>
      </div>

      {action.kind === "transfer" && (
        <div className="op-grid--2">
          <div className="op-form-group">
            <label className="op-form-label">Transfer To *</label>
            <select className="op-input" value={transferEmpId} onChange={e => setTransferEmpId(e.target.value)}>
              <option value="">Select employee…</option>
              {empList.filter(e => e.id !== asset.employeeId).map(e => (
                <option key={e.id} value={e.id}>{employeeDisplayName(e)}</option>
              ))}
            </select>
          </div>
          <div className="op-form-group">
            <label className="op-form-label">Current holder</label>
            <input className="op-input" value={employeeDisplayName(empMap.get(asset.employeeId))} disabled />
          </div>
          <div className="op-form-actions" style={{ marginTop: "var(--op-space-2)" }}>
            <button
              className="op-btn op-btn--primary op-btn--sm"
              disabled={!transferEmpId || transferAsset.isPending}
              onClick={() => transferEmpId && transferAsset.mutate({ id: asset.id, toEmployeeId: transferEmpId })}
            >
              {transferAsset.isPending ? "Transferring…" : "Transfer"}
            </button>
          </div>
        </div>
      )}

      {action.kind === "return" && (
        <div className="op-grid--2">
          <div className="op-form-group">
            <label className="op-form-label">Condition on return</label>
            <input className="op-input" value={returnCondition} onChange={e => setReturnCondition(e.target.value)} placeholder="e.g. Good" />
          </div>
          <div className="op-form-actions" style={{ marginTop: "var(--op-space-2)" }}>
            <button
              className="op-btn op-btn--primary op-btn--sm"
              disabled={returnAsset.isPending}
              onClick={() => returnAsset.mutate({ id: asset.id, condition: returnCondition })}
            >
              {returnAsset.isPending ? "Returning…" : "Confirm Return"}
            </button>
          </div>
        </div>
      )}

      {action.kind === "damage" && (
        <div className="op-grid--2">
          <div className="op-form-group">
            <label className="op-form-label">Description *</label>
            <input className="op-input" value={damageDesc} onChange={e => setDamageDesc(e.target.value)} placeholder="What happened?" required />
          </div>
          <div className="op-form-group">
            <label className="op-form-label">Severity</label>
            <select className="op-input" value={damageSeverity} onChange={e => setDamageSeverity(e.target.value)}>
              {DAMAGE_SEVERITIES.map(s => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </div>
          <div className="op-form-actions" style={{ marginTop: "var(--op-space-2)" }}>
            <button
              className="op-btn op-btn--danger op-btn--sm"
              disabled={!damageDesc.trim() || reportDamage.isPending}
              onClick={() => reportDamage.mutate({ id: asset.id, description: damageDesc, severity: damageSeverity })}
            >
              {reportDamage.isPending ? "Reporting…" : "Report Damage"}
            </button>
          </div>
        </div>
      )}

      {action.kind === "history" && <AssetHistory assetId={asset.id} />}
    </div>
  );
}

// ── AssetHistory ──────────────────────────────────────────────────────────────

function AssetHistory({ assetId }: { assetId: string }) {
  const { data: history = [], isLoading } = useQuery<AssetAssignmentHistory[]>({
    queryKey: ["hr-asset-history", assetId],
    queryFn: () => api.get(`/api/hr/employee-assets/${assetId}/history`).then(r => asArray(r.data) as AssetAssignmentHistory[]),
  });
  const { data: employees } = useHrEmployees();
  const empMap = new Map((employees ?? []).map(e => [e.id, e]));

  if (isLoading) return <div className="op-loading"><span className="op-spinner" /></div>;
  if (history.length === 0) return <p style={{ color: "var(--op-muted)", fontSize: "var(--op-text-sm)" }}>No assignment history yet.</p>;

  return (
    <DataTable<AssetAssignmentHistory>
      columns={[
        { key: "employeeId", header: "Employee", render: (v) => employeeDisplayName(empMap.get(v as string)) },
        { key: "assignedAt", header: "Assigned", render: (v) => new Date(v as string).toLocaleDateString() },
        { key: "returnedAt", header: "Returned", render: (v) => (v ? new Date(v as string).toLocaleDateString() : "—") },
        { key: "conditionOnAssign", header: "Condition (in)", render: (v) => (v ? (v as string) : "—") },
        { key: "conditionOnReturn", header: "Condition (out)", render: (v) => (v ? (v as string) : "—") },
      ]}
      data={history}
      loading={isLoading}
      emptyMessage="No history"
    />
  );
}
