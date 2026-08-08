import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import {
  useListSkus,
  getListSkusQueryKey,
  useCreateSku,
  useDeactivateSku,
} from "@workspace/api-client-react";
import type { Sku } from "@workspace/api-client-react";
import { DataTable } from "@shared/components/data/DataTable";
import type { Column } from "@shared/components/data/DataTable";

const EMPTY_FORM = {
  productId: "",
  skuCode: "",
  stockStatus: "in_stock" as Sku["stockStatus"],
};

export default function SkusList() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { data: skus, isLoading } = useListSkus();
  const createSku = useCreateSku({
    mutation: { onSuccess: () => qc.invalidateQueries({ queryKey: getListSkusQueryKey() }) },
  });
  const deactivateSku = useDeactivateSku({
    mutation: { onSuccess: () => qc.invalidateQueries({ queryKey: getListSkusQueryKey() }) },
  });

  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);

  const columns: Column<Sku>[] = [
    { key: "skuCode",   header: t('catalog.skuCode'),  width: "140px" },
    { key: "productId", header: "Product ID" },
    {
      key: "stockStatus",
      header: "Stock",
      width: "110px",
      render: (v) => {
        const s = v as string;
        const cls = s === "in_stock" ? "op-badge--success" : s === "low_stock" ? "op-badge--warning" : "op-badge--danger";
        return <span className={`op-badge ${cls}`}>{s.replace(/_/g, " ")}</span>;
      },
    },
    {
      key: "isActive",
      header: t('common.status'),
      width: "80px",
      render: (v) => (
        <span className={`op-badge ${v ? "op-badge--success" : "op-badge--neutral"}`}>{v ? t('status.active') : t('status.inactive')}</span>
      ),
    },
    {
      key: "id",
      header: "Actions",
      width: "120px",
      render: (_, row) =>
        row.isActive ? (
          <button
            className="op-btn op-btn--ghost op-btn--sm"
            onClick={() => {
              if (confirm(`Deactivate SKU ${row.skuCode}? This will block new orders.`)) {
                deactivateSku.mutate({ id: row.id });
              }
            }}
          >
            {t('actions.deactivate')}
          </button>
        ) : null,
    },
  ];

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    createSku.mutate(
      { data: form },
      { onSuccess: () => { setShowForm(false); setForm(EMPTY_FORM); } },
    );
  }

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">{t('catalog.skus')}</h1>
          <p className="op-page-subtitle">Manage stock keeping units and variant attributes</p>
        </div>
        <div className="op-header-actions">
          <button className="op-btn op-btn--primary" onClick={() => setShowForm(!showForm)}>+ New SKU</button>
        </div>
      </div>

      <div className="op-section-card__header">
        <h2 className="op-section-card__title">Stock Keeping Units</h2>
      </div>

      {showForm && (
        <form className="op-section-card" onSubmit={handleSubmit}>
          <div style={{display:"flex",gap:"var(--op-space-3)",flexWrap:"wrap"}}>
            <div className="op-form-group">
              <label className="op-form-label">Product ID</label>
              <input className="op-input" value={form.productId} onChange={e => setForm(f => ({ ...f, productId: e.target.value }))} required placeholder="Product UUID" />
            </div>
            <div className="op-form-group">
              <label className="op-form-label">{t('catalog.skuCode')}</label>
              <input className="op-input" value={form.skuCode} onChange={e => setForm(f => ({ ...f, skuCode: e.target.value }))} required />
            </div>
            <div className="op-form-group">
              <label className="op-form-label">Stock Status</label>
              <select className="op-input" value={form.stockStatus} onChange={e => setForm(f => ({ ...f, stockStatus: e.target.value as Sku["stockStatus"] }))}>
                <option value="in_stock">In Stock</option>
                <option value="low_stock">Low Stock</option>
                <option value="out_of_stock">Out of Stock</option>
              </select>
            </div>
          </div>
          <div className="op-form-actions">
            <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={createSku.isPending}>
              {createSku.isPending ? "Saving…" : t('actions.save')}
            </button>
            <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={() => setShowForm(false)}>{t('actions.cancel')}</button>
          </div>
        </form>
      )}

      <DataTable<Sku>
        columns={columns}
        data={Array.isArray(skus) ? skus as Sku[] : (skus as unknown as { items?: Sku[] })?.items ?? []}
        loading={isLoading}
        emptyMessage="No SKUs found. Create your first SKU above."
      />
    </div>
  );
}

