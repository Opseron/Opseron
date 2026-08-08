import { customFetch } from "@workspace/api-client-react";
import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { FileText } from "lucide-react";
import { ListPageLayout } from "@shared/components/ListPageLayout";
import { DataTable } from "@shared/components/data/DataTable";
import type { Column } from "@shared/components/data/DataTable";

interface Bom {
  [key: string]: unknown;
  id: string;
  parentSkuId: string;
  version: string;
  status: "draft" | "active" | "archived" | "obsolete";
  description?: string;
  createdAt: string;
}

const STATUS_BADGE: Record<string, string> = { draft: "op-badge--neutral", active: "op-badge--success", archived: "op-badge--warning", obsolete: "op-badge--warning" };

async function fetchBoms(): Promise<Bom[]> { return customFetch<Bom[]>("/api/mrp/boms"); }
async function createBom(payload: { parentSkuId: string; version: string; description?: string }): Promise<Bom> {
  return customFetch<Bom>("/api/mrp/boms", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
}

const EMPTY_FORM = { parentSkuId: "", version: "1.0", description: "" };

export default function BomsList() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const { data: boms, isLoading } = useQuery({ queryKey: ["mrp", "boms"], queryFn: fetchBoms });
  const createMutation = useMutation({ mutationFn: createBom, onSuccess: () => { qc.invalidateQueries({ queryKey: ["mrp", "boms"] }); setShowForm(false); setForm(EMPTY_FORM); } });

  const list = boms ?? [];
  const activeCount = list.filter(b => b.status === "active").length;

  const columns: Column<Bom>[] = [
    { key: "parentSkuId", header: t("mrp.parentSkuId", "Parent SKU ID") },
    { key: "version", header: t("common.version", "Version"), width: "100px" },
    { key: "status", header: t("common.status", "Status"), width: "110px", render: (v) => <span className={`op-badge ${STATUS_BADGE[v as string] ?? "op-badge--neutral"}`}>{v as string}</span> },
    { key: "description", header: t("common.description", "Description"), render: (v) => (v as string) || "—" },
    { key: "createdAt", header: t("common.createdAt", "Created"), width: "140px", render: (v) => new Date(v as string).toLocaleDateString() },
    { key: "id", header: t("table.actions", "Actions"), width: "100px", render: (_, row) => <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => navigate(`boms/${row.id}`)}>{t("actions.view", "View")}</button> },
  ];

  return (
    <ListPageLayout title={t("mrp.billsOfMaterials", "Bills of Materials")} subtitle={t("mrp.bomSubtitle", "Manage product BOMs and component structures")} icon={FileText} onCreateNew={() => setShowForm(true)} createButtonLabel={t("mrp.newBom", "New BOM")} isLoading={isLoading} showEmptyState={list.length === 0 && !showForm} emptyState={{ icon: FileText, title: t("mrp.noBoms", "No BOMs found"), description: t("mrp.createFirstBom", "Create your first BOM above") }}>
      <div className="op-stats-grid op-grid op-grid--2">
        <div className="op-stat-card op-card op-card--pad-md"><div className="op-stat-card__label">{t("mrp.totalBoms", "Total BOMs")}</div><div className="op-stat-card__value">{list.length}</div></div>
        <div className="op-stat-card op-card op-card--pad-md"><div className="op-stat-card__label">{t("status.active", "Active")}</div><div className="op-stat-card__value">{activeCount}</div></div>
      </div>
      {showForm && (
        <form onSubmit={(e) => { e.preventDefault(); createMutation.mutate({ parentSkuId: form.parentSkuId, version: form.version, description: form.description || undefined }); }} className="op-card op-card--pad-md op-form">
          <div className="op-form-grid op-grid--2">
            <div className="op-form-field"><label className="op-form-field__label op-form-field__label--required">{t("mrp.parentSkuId", "Parent SKU ID")}</label><input className="op-input" placeholder={t("mrp.parentSkuIdPlaceholder", "UUID of the parent SKU")} value={form.parentSkuId} onChange={(e) => setForm((f) => ({ ...f, parentSkuId: e.target.value }))} required /></div>
            <div className="op-form-field"><label className="op-form-field__label op-form-field__label--required">{t("common.version", "Version")}</label><input className="op-input" value={form.version} onChange={(e) => setForm((f) => ({ ...f, version: e.target.value }))} required /></div>
            <div className="op-form-field op-col-span-full"><label className="op-form-field__label">{t("common.description", "Description")}</label><input className="op-input" value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} /></div>
          </div>
          {createMutation.isError && <div className="op-alert op-alert--danger op-mt-sm">{(createMutation.error as Error)?.message}</div>}
          <div className="op-form-actions op-form-actions--right op-mt-md">
            <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={createMutation.isPending}>{createMutation.isPending ? t("actions.saving", "Saving…") : t("actions.save", "Save")}</button>
            <button type="button" className="op-btn op-btn--secondary op-btn--sm" onClick={() => setShowForm(false)}>{t("actions.cancel", "Cancel")}</button>
          </div>
        </form>
      )}
      <DataTable<Bom> columns={columns} data={list} loading={isLoading} emptyMessage={t("mrp.noBomsFound", "No BOMs found. Create your first BOM above.")} />
    </ListPageLayout>
  );
}