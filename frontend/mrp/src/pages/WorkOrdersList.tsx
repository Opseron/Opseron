import { customFetch } from "@workspace/api-client-react";
import { useTranslation } from "react-i18next";
import React, { useState, useEffect } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { ClipboardList } from "lucide-react";
import { ListPageLayout } from "@shared/components/ListPageLayout";
import { DataTable } from "@shared/components/data/DataTable";
import type { Column } from "@shared/components/data/DataTable";
import { useCurrentUserId } from "../hooks/useCurrentUserId";

interface WorkOrder {
  id: string;
  productSkuId: string;
  bomId: string;
  plannedQuantity: number;
  status: string;
  scheduledStart: string;
  scheduledEnd: string;
  workCenter?: string;
}

interface SkuOption {
  id: string;
  skuCode: string;
  productId: string;
  isActive: boolean;
}

interface BomOption {
  id: string;
  parentSkuId: string;
  version: string;
  status: string;
}

interface RoutingOption {
  id: string;
  name: string;
  productSkuId: string;
  isActive: boolean;
}

interface WorkCenterOption {
  id: string;
  name: string;
}

interface BomBySkuResponse {
  boms: BomOption[];
  applicableBomId: string | null;
}

const STATUS_BADGE: Record<string, string> = {
  draft: "op-badge--neutral",
  planned: "op-badge--neutral",
  approved: "op-badge--info",
  released: "op-badge--info",
  in_progress: "op-badge--warning",
  paused: "op-badge--secondary",
  blocked: "op-badge--danger",
  completed: "op-badge--success",
  closed: "op-badge--success",
  cancelled: "op-badge--danger",
};

const ALL_STATUSES = ["draft", "planned", "approved", "released", "in_progress", "paused", "blocked", "completed", "closed", "cancelled"];

const EMPTY_FORM = {
  productSkuId: "",
  bomId: "",
  routingId: "",
  plannedQuantity: "1",
  scheduledStart: "",
  scheduledEnd: "",
  batchNumber: "",
  priority: "5",
  workCenter: "",
  status: "planned",
};

async function fetchWorkOrders(status?: string): Promise<WorkOrder[]> {
  const url = status ? `/api/mrp/work-orders?status=${encodeURIComponent(status)}` : "/api/mrp/work-orders";
  const res = await customFetch<WorkOrder[] | { items?: WorkOrder[] }>(url);
  return Array.isArray(res) ? res : res?.items ?? [];
}

async function fetchSkus(): Promise<SkuOption[]> {
  const res = await customFetch<SkuOption[] | { items?: SkuOption[] }>("/api/catalog/skus");
  return Array.isArray(res) ? res : res?.items ?? [];
}

async function fetchBomsForSku(skuId: string): Promise<BomBySkuResponse> {
  const res = await customFetch<BomBySkuResponse>(`/api/mrp/boms/by-product/${skuId}`);
  return { boms: Array.isArray(res?.boms) ? res.boms : [], applicableBomId: res?.applicableBomId ?? null };
}

async function fetchRoutings(): Promise<RoutingOption[]> {
  const res = await customFetch<RoutingOption[] | { items?: RoutingOption[] }>("/api/mrp/routings");
  return Array.isArray(res) ? res : res?.items ?? [];
}

async function fetchWorkCenters(): Promise<WorkCenterOption[]> {
  const res = await customFetch<WorkCenterOption[] | { items?: WorkCenterOption[] }>("/api/mrp/work-centers");
  return Array.isArray(res) ? res : res?.items ?? [];
}

function NewWorkOrderModal({
  error,
  pending,
  skus,
  boms,
  routings,
  workCenters,
  onSkuChange,
  onSave,
  onCancel,
}: {
  error: string | null;
  pending: boolean;
  skus: SkuOption[];
  boms: BomOption[];
  routings: RoutingOption[];
  workCenters: WorkCenterOption[];
  onSkuChange?: (skuId: string) => void;
  onSave: (payload: Record<string, unknown>) => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const [form, setForm] = useState(EMPTY_FORM);
  const set = (k: keyof typeof EMPTY_FORM, v: string) => setForm((f) => ({ ...f, [k]: v }));

  const availableRoutings = routings.filter((r) => r.productSkuId === form.productSkuId);

  React.useEffect(() => {
    if (!form.bomId && boms.length > 0) set("bomId", boms[0]?.id ?? "");
  }, [boms]);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const bomId = form.bomId || (boms.length > 0 ? (boms[0]?.id ?? "") : "");
    if (!form.productSkuId || !bomId || !form.scheduledStart || !form.scheduledEnd) return;
    const payload: Record<string, unknown> = {
      productSkuId: form.productSkuId,
      bomId,
      plannedQuantity: parseInt(form.plannedQuantity, 10),
      scheduledStart: new Date(form.scheduledStart).toISOString(),
      scheduledEnd: new Date(form.scheduledEnd).toISOString(),
      status: form.status,
      priority: parseInt(form.priority, 10) || 5,
    };
    if (form.routingId) payload.routingId = form.routingId;
    if (form.batchNumber) payload.batchNumber = form.batchNumber;
    if (form.workCenter) payload.workCenter = form.workCenter;
    onSave(payload);
  }

  return (
    <div className="op-overlay">
      <div className="op-card" style={{ maxWidth: "640px", width: "90vw", margin: "auto" }}>
        <div className="op-card op-card--pad-md">
          <h3 className="op-section__title" style={{ marginBottom: "1rem" }}>{t("mrp.newWorkOrder", "New Work Order")}</h3>
          <form className="op-form" onSubmit={submit}>
            <div className="op-form-grid op-grid--2">
              <div className="op-form-field">
                <label className="op-form-field__label op-form-field__label--required">{t("mrp.productSku", "Product SKU")}</label>
                <select
                  className="op-select"
                  value={form.productSkuId}
                  onChange={(e) => {
                    const v = e.target.value;
                    set("productSkuId", v);
                    set("bomId", "");
                    set("routingId", "");
                    onSkuChange?.(v);
                  }}
                  required
                >
                  <option value="">{t("common.select", "Select…")}</option>
                  {skus.filter((s) => s.isActive).map((s) => <option key={s.id} value={s.id}>{s.skuCode}</option>)}
                </select>
              </div>
              <div className="op-form-field">
                <label className="op-form-field__label op-form-field__label--required">{t("mrp.bom", "BOM")}</label>
                <select
                  className="op-select"
                  value={form.bomId}
                  onChange={(e) => set("bomId", e.target.value)}
                  disabled={!form.productSkuId}
                  required
                >
                  <option value="">{t("common.select", "Select…")}</option>
                  {boms.map((b) => <option key={b.id} value={b.id}>v{b.version} · {b.status}</option>)}
                </select>
                {!form.productSkuId && <div className="op-text-xs op-text-muted" style={{ marginTop: "2px" }}>{t("mrp.selectSkuFirst", "Select a product SKU to load BOMs")}</div>}
                {form.productSkuId && boms.length === 0 && <div className="op-text-xs op-text-muted" style={{ marginTop: "2px" }}>{t("mrp.noBomsForSku", "No active BOMs for this SKU")}</div>}
              </div>
              <div className="op-form-field">
                <label className="op-form-field__label">{t("mrp.routing", "Routing (optional)")}</label>
                <select
                  className="op-select"
                  value={form.routingId}
                  onChange={(e) => set("routingId", e.target.value)}
                  disabled={!form.productSkuId}
                >
                  <option value="">{t("common.none", "None")}</option>
                  {availableRoutings.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                </select>
              </div>
              <div className="op-form-field">
                <label className="op-form-field__label op-form-field__label--required">{t("mrp.plannedQuantity", "Planned Quantity")}</label>
                <input className="op-input" type="number" min="1" value={form.plannedQuantity} onChange={(e) => set("plannedQuantity", e.target.value)} required />
              </div>
              <div className="op-form-field">
                <label className="op-form-field__label op-form-field__label--required">{t("mrp.scheduledStart", "Scheduled Start")}</label>
                <input className="op-input" type="datetime-local" value={form.scheduledStart} onChange={(e) => set("scheduledStart", e.target.value)} required />
              </div>
              <div className="op-form-field">
                <label className="op-form-field__label op-form-field__label--required">{t("mrp.scheduledEnd", "Scheduled End")}</label>
                <input className="op-input" type="datetime-local" value={form.scheduledEnd} onChange={(e) => set("scheduledEnd", e.target.value)} required />
              </div>
              <div className="op-form-field">
                <label className="op-form-field__label">{t("mrp.workCenter", "Work Center")}</label>
                <input
                  className="op-input"
                  list="wo-work-center-options"
                  value={form.workCenter}
                  onChange={(e) => set("workCenter", e.target.value)}
                  placeholder="optional"
                />
                <datalist id="wo-work-center-options">
                  {workCenters.map((w) => <option key={w.id} value={w.name} />)}
                </datalist>
              </div>
              <div className="op-form-field">
                <label className="op-form-field__label">{t("mrp.batchNumber", "Batch Number")}</label>
                <input className="op-input" value={form.batchNumber} onChange={(e) => set("batchNumber", e.target.value)} placeholder="optional" />
              </div>
              <div className="op-form-field">
                <label className="op-form-field__label">{t("mrp.priority", "Priority (1-10)")}</label>
                <input className="op-input" type="number" min="1" max="10" value={form.priority} onChange={(e) => set("priority", e.target.value)} />
              </div>
              <div className="op-form-field">
                <label className="op-form-field__label">{t("common.status", "Status")}</label>
                <select className="op-select" value={form.status} onChange={(e) => set("status", e.target.value)}>
                  <option value="draft">draft</option>
                  <option value="planned">planned</option>
                </select>
              </div>
            </div>
            {error && <div className="op-alert op-alert--danger" style={{ marginTop: "0.75rem" }}>{error}</div>}
            <div className="op-form-actions op-form-actions--right" style={{ marginTop: "1rem" }}>
              <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={pending}>
                {pending ? t("actions.saving", "Saving…") : t("actions.save", "Save")}
              </button>
              <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={onCancel}>
                {t("actions.cancel", "Cancel")}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}

export default function WorkOrdersList() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const userId = useCurrentUserId();
  const [searchParams] = useSearchParams();
  const [statusFilter, setStatusFilter] = useState("");
  const [showForm, setShowForm] = useState(() => searchParams.get("new") === "1");
  const [formError, setFormError] = useState<string | null>(null);
  const [selectedSku, setSelectedSku] = useState("");

  const { data: workOrders, isLoading } = useQuery({ queryKey: ["mrp", "work-orders", statusFilter], queryFn: () => fetchWorkOrders(statusFilter || undefined) });
  const skusQuery = useQuery({ queryKey: ["mrp", "skus"], queryFn: fetchSkus, retry: false });
  const routingsQuery = useQuery({ queryKey: ["mrp", "routings"], queryFn: fetchRoutings, retry: false });
  const workCentersQuery = useQuery({ queryKey: ["mrp", "work-centers"], queryFn: fetchWorkCenters, retry: false });
  const bomsForSkuQuery = useQuery({
    queryKey: ["mrp", "boms", "by-product", selectedSku],
    queryFn: () => fetchBomsForSku(selectedSku),
    enabled: !!selectedSku,
    retry: false,
  });

  const createMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) => {
      if (!userId) return Promise.reject(new Error("Not authenticated — x-user-id required"));
      return customFetch<WorkOrder>("/api/mrp/work-orders", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-user-id": userId },
        body: JSON.stringify(payload),
      });
    },
    onSuccess: (created) => {
      setShowForm(false);
      setFormError(null);
      setSelectedSku("");
      qc.invalidateQueries({ queryKey: ["mrp", "work-orders"] });
      navigate(`/mrp/work-orders/${created.id}`);
    },
    onError: (e: Error) => setFormError(e.message),
  });

  const list = Array.isArray(workOrders) ? workOrders : [];
  const inProgressCount = list.filter((w: WorkOrder) => w.status === "in_progress").length;
  const completedCount = list.filter((w: WorkOrder) => w.status === "completed").length;
  const skus = skusQuery.data ?? [];
  const boms = bomsForSkuQuery.data?.boms ?? [];
  const routings = routingsQuery.data ?? [];
  const workCenters = workCentersQuery.data ?? [];

  const columns: Column<WorkOrder>[] = [
    { key: "id", header: t("mrp.orderNumber", "Order #"), width: "120px", render: (v) => <span className="op-text-xs op-font-mono op-text-muted">{(v as string).slice(0, 8)}…</span> },
    { key: "productSkuId", header: t("mrp.productSku", "Product SKU") },
    { key: "plannedQuantity", header: t("common.quantity", "Quantity"), width: "100px", render: (v) => Number(v).toLocaleString() },
    { key: "status", header: t("common.status", "Status"), width: "120px", render: (v) => <span className={`op-badge ${STATUS_BADGE[v as string] ?? "op-badge--neutral"}`}>{String(v ?? "").replace(/_/g, " ")}</span> },
    { key: "scheduledStart", header: t("mrp.scheduledStart", "Scheduled Start"), width: "150px", render: (v) => new Date(v as string).toLocaleDateString() },
    { key: "workCenter", header: t("mrp.workCenter", "Work Center"), render: (v) => (v as string) || "—" },
    { key: "actions", header: t("table.actions", "Actions"), width: "100px", render: (_, row) => <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => navigate(`work-orders/${row.id}`)}>{t("actions.view", "View")}</button> },
  ];

  return (
    <ListPageLayout title={t("mrp.workOrders", "Work Orders")} subtitle={t("mrp.workOrdersSubtitle", "Track production work orders and their status")} icon={ClipboardList} onCreateNew={() => { setFormError(null); setShowForm(true); }} createButtonLabel={t("mrp.newWorkOrder", "New Work Order")} isLoading={isLoading} showEmptyState={list.length === 0 && !showForm} emptyState={{ icon: ClipboardList, title: t("mrp.noWorkOrders", "No work orders found"), description: t("mrp.noWorkOrdersDesc", "No work orders match your filters") }}>
      <div className="op-stats-bar">
        <div className="op-stats-grid op-grid op-grid--3">
          <div className="op-stat-card op-card op-card--pad-md"><div className="op-stat-card__label">{t("mrp.totalOrders", "Total Orders")}</div><div className="op-stat-card__value">{list.length}</div></div>
          <div className="op-stat-card op-card op-card--pad-md"><div className="op-stat-card__label">{t("mrp.inProgress", "In Progress")}</div><div className="op-stat-card__value">{inProgressCount}</div></div>
          <div className="op-stat-card op-card op-card--pad-md"><div className="op-stat-card__label">{t("status.completed", "Completed")}</div><div className="op-stat-card__value">{completedCount}</div></div>
        </div>
      </div>
      <div className="op-filter-bar">
        <select className="op-filter-bar__field" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
          <option value="">{t("common.all", "All")} {t("common.status", "Statuses")}</option>
          {ALL_STATUSES.map((s) => <option key={s} value={s}>{s.replace(/_/g, " ")}</option>)}
        </select>
      </div>
      {showForm && (
        <NewWorkOrderModal
          error={formError}
          pending={createMutation.isPending}
          skus={skus}
          boms={boms}
          routings={routings}
          workCenters={workCenters}
          onSkuChange={setSelectedSku}
          onSave={(payload) => {
            setFormError(null);
            createMutation.mutate(payload);
          }}
          onCancel={() => setShowForm(false)}
        />
      )}
      <DataTable<WorkOrder> columns={columns} data={list} loading={isLoading} emptyMessage={t("mrp.noWorkOrdersFound", "No work orders found.")} />
    </ListPageLayout>
  );
}
