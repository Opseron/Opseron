import { customFetch } from "@workspace/api-client-react";
import { useTranslation } from "react-i18next";
import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { ClipboardCheck } from "lucide-react";
import { ListPageLayout } from "@shared/components/ListPageLayout";
import { DataTable } from "@shared/components/data/DataTable";
import type { Column } from "@shared/components/data/DataTable";

interface InspectionPlan {
  id: string;
  tenantId: string;
  productSkuId: string;
  name: string;
  stage: "incoming" | "in_process" | "final" | "random";
  sampleSize: number;
  acceptanceCriteria: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

interface SkuOption {
  id: string;
  skuCode: string;
  isActive: boolean;
}

const STAGES = ["incoming", "in_process", "final", "random"] as const;

const STAGE_BADGE: Record<string, string> = {
  incoming: "op-badge--info",
  in_process: "op-badge--warning",
  final: "op-badge--success",
  random: "op-badge--neutral",
};

const EMPTY_FORM = {
  productSkuId: "",
  name: "",
  stage: "incoming" as InspectionPlan["stage"],
  sampleSize: "5",
  acceptanceCriteria: "",
  isActive: true,
};

const api = {
  list: async (params: { stage?: string; isActive?: string }): Promise<InspectionPlan[]> => {
    const qs = new URLSearchParams();
    if (params.stage) qs.set("stage", params.stage);
    if (params.isActive) qs.set("isActive", params.isActive);
    const suffix = qs.toString();
    const res = await customFetch<{ data?: InspectionPlan[] }>(`/api/mrp/inspection-plans${suffix ? `?${suffix}` : ""}`);
    return Array.isArray(res.data) ? res.data : [];
  },
  getSkus: async (): Promise<SkuOption[]> => {
    const res = await customFetch<SkuOption[] | { items?: SkuOption[] }>("/api/catalog/skus");
    return Array.isArray(res) ? res : res?.items ?? [];
  },
  create: (payload: Record<string, unknown>): Promise<InspectionPlan> =>
    customFetch<InspectionPlan>("/api/mrp/inspection-plans", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
  update: (id: string, payload: Record<string, unknown>): Promise<InspectionPlan> =>
    customFetch<InspectionPlan>(`/api/mrp/inspection-plans/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
  remove: (id: string): Promise<void> =>
    customFetch<void>(`/api/mrp/inspection-plans/${id}`, { method: "DELETE" }),
};

function PlanFormModal({
  editing,
  skus,
  error,
  pending,
  onSave,
  onCancel,
}: {
  editing: InspectionPlan | null;
  skus: SkuOption[];
  error: string | null;
  pending: boolean;
  onSave: (payload: Record<string, unknown>) => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const [form, setForm] = useState(
    editing
      ? {
          productSkuId: editing.productSkuId,
          name: editing.name,
          stage: editing.stage,
          sampleSize: String(editing.sampleSize),
          acceptanceCriteria: editing.acceptanceCriteria ?? "",
          isActive: editing.isActive,
        }
      : EMPTY_FORM,
  );

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const payload: Record<string, unknown> = {
      name: form.name,
      stage: form.stage,
      sampleSize: parseInt(form.sampleSize, 10) || 5,
      isActive: form.isActive,
    };
    if (!editing) payload.productSkuId = form.productSkuId;
    if (form.acceptanceCriteria) payload.acceptanceCriteria = form.acceptanceCriteria;
    else payload.acceptanceCriteria = null;
    onSave(payload);
  }

  return (
    <div className="op-overlay">
      <div className="op-card" style={{ maxWidth: "560px", width: "90vw", margin: "auto" }}>
        <div className="op-card op-card--pad-md">
          <h3 className="op-section__title" style={{ marginBottom: "1rem" }}>
            {editing ? t("mrp.editPlan", "Edit Inspection Plan") : t("mrp.newPlan", "New Inspection Plan")}
          </h3>
          <form className="op-form" onSubmit={submit}>
            <div className="op-form-grid op-grid--2">
              <div className="op-form-field">
                <label className="op-form-field__label op-form-field__label--required">{t("mrp.planName", "Name")}</label>
                <input className="op-input" value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} required />
              </div>
              <div className="op-form-field">
                <label className="op-form-field__label">{t("mrp.planStage", "Stage")}</label>
                <select className="op-select" value={form.stage} onChange={(e) => setForm((f) => ({ ...f, stage: e.target.value as InspectionPlan["stage"] }))}>
                  {STAGES.map((s) => <option key={s} value={s}>{s.replace(/_/g, " ")}</option>)}
                </select>
              </div>
              {!editing && (
                <div className="op-form-field">
                  <label className="op-form-field__label op-form-field__label--required">{t("mrp.productSku", "Product SKU")}</label>
                  <input
                    className="op-input"
                    list="plan-sku-options"
                    value={form.productSkuId}
                    onChange={(e) => setForm((f) => ({ ...f, productSkuId: e.target.value }))}
                    placeholder="UUID"
                    required
                  />
                  <datalist id="plan-sku-options">
                    {skus.map((s) => <option key={s.id} value={s.id}>{s.skuCode}</option>)}
                  </datalist>
                </div>
              )}
              <div className="op-form-field">
                <label className="op-form-field__label">{t("mrp.sampleSize", "Sample Size")}</label>
                <input className="op-input" type="number" min="1" value={form.sampleSize} onChange={(e) => setForm((f) => ({ ...f, sampleSize: e.target.value }))} />
              </div>
              <div className="op-form-field op-col-span-full">
                <label className="op-form-field__label">{t("mrp.acceptanceCriteria", "Acceptance Criteria")}</label>
                <textarea className="op-input" rows={2} value={form.acceptanceCriteria} onChange={(e) => setForm((f) => ({ ...f, acceptanceCriteria: e.target.value }))} />
              </div>
              <div className="op-form-field">
                <label className="op-inline op-inline--align-center op-inline--gap-sm" style={{ cursor: "pointer" }}>
                  <input type="checkbox" checked={form.isActive} onChange={(e) => setForm((f) => ({ ...f, isActive: e.target.checked }))} />
                  {t("status.active", "Active")}
                </label>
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

export default function InspectionPlansList() {
  const { t } = useTranslation();
  const qc = useQueryClient();

  const [stageFilter, setStageFilter] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<InspectionPlan | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const listQuery = useQuery({
    queryKey: ["mrp", "inspection-plans", stageFilter],
    queryFn: () => api.list({ stage: stageFilter || undefined }),
  });
  const skusQuery = useQuery({ queryKey: ["mrp", "skus"], queryFn: api.getSkus, retry: false });

  const list = listQuery.data ?? [];

  function invalidate() {
    qc.invalidateQueries({ queryKey: ["mrp", "inspection-plans"] });
  }

  const createMut = useMutation({
    mutationFn: (payload: Record<string, unknown>) => api.create(payload),
    onSuccess: () => { invalidate(); setShowForm(false); setFormError(null); },
    onError: (e: Error) => setFormError(e.message),
  });

  const updateMut = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: Record<string, unknown> }) => api.update(id, payload),
    onSuccess: () => { invalidate(); setShowForm(false); setEditing(null); setFormError(null); },
    onError: (e: Error) => setFormError(e.message),
  });

  const deleteMut = useMutation({
    mutationFn: api.remove,
    onSuccess: () => invalidate(),
    onError: (e: Error) => setFormError(e.message),
  });

  const columns: Column<InspectionPlan>[] = [
    { key: "name", header: t("mrp.planName", "Name") },
    { key: "productSkuId", header: t("mrp.productSku", "Product SKU"), render: (v) => <span className="op-text-xs op-font-mono">{(v as string)?.slice(0, 8)}…</span> },
    { key: "stage", header: t("mrp.planStage", "Stage"), width: "130px", render: (v) => <span className={`op-badge ${STAGE_BADGE[v as string] ?? "op-badge--neutral"}`}>{String(v ?? "").replace(/_/g, " ")}</span> },
    { key: "sampleSize", header: t("mrp.sampleSize", "Sample Size"), width: "110px" },
    { key: "isActive", header: t("common.status", "Status"), width: "100px", render: (v) => <span className={`op-badge ${v ? "op-badge--success" : "op-badge--secondary"}`}>{v ? "Active" : "Inactive"}</span> },
    { key: "actions", header: t("table.actions", "Actions"), width: "150px", render: (_, row) => (
      <div className="op-inline op-inline--gap-xs">
        <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => { setEditing(row); setShowForm(true); }}>{t("actions.edit", "Edit")}</button>
        <button className="op-btn op-btn--ghost op-btn--sm op-text-danger" onClick={() => { if (confirm(`Delete plan "${row.name}"?`)) deleteMut.mutate(row.id); }}>
          {t("actions.delete", "Delete")}
        </button>
      </div>
    )},
  ];

  return (
    <ListPageLayout
      title={t("mrp.inspectionPlans", "Inspection Plans")}
      subtitle={t("mrp.inspectionPlansSubtitle", "Define sampling and acceptance rules per product and stage")}
      icon={ClipboardCheck}
      onCreateNew={() => { setEditing(null); setShowForm(true); }}
      createButtonLabel={t("mrp.newPlan", "New Plan")}
      isLoading={listQuery.isLoading}
      showEmptyState={list.length === 0 && !showForm}
      emptyState={{ icon: ClipboardCheck, title: t("mrp.noPlans", "No inspection plans found"), description: t("mrp.createFirstPlan", "Create your first inspection plan above") }}
    >
      <div className="op-filter-bar">
        <select className="op-filter-bar__field" value={stageFilter} onChange={(e) => setStageFilter(e.target.value)}>
          <option value="">{t("common.all", "All")} {t("mrp.planStage", "Stages")}</option>
          {STAGES.map((s) => <option key={s} value={s}>{s.replace(/_/g, " ")}</option>)}
        </select>
      </div>

      {showForm && (
        <PlanFormModal
          editing={editing}
          skus={skusQuery.data ?? []}
          error={formError}
          pending={createMut.isPending || updateMut.isPending}
          onSave={(payload) => {
            setFormError(null);
            if (editing) updateMut.mutate({ id: editing.id, payload });
            else createMut.mutate(payload);
          }}
          onCancel={() => { setShowForm(false); setEditing(null); setFormError(null); }}
        />
      )}

      <DataTable<InspectionPlan> columns={columns} data={list} loading={listQuery.isLoading} emptyMessage={t("mrp.noPlansFound", "No inspection plans found.")} />
    </ListPageLayout>
  );
}
