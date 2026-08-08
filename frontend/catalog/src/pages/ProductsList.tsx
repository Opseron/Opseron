import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import {
  useListProducts,
  getListProductsQueryKey,
  useCreateProduct,
  useUpdateProduct,
} from "@workspace/api-client-react";
import type { Product } from "@workspace/api-client-react";
import { DataTable } from "@shared/components/data/DataTable";
import type { Column } from "@shared/components/data/DataTable";

const LIFECYCLE_BADGE: Record<string, string> = {
  concept:       "op-badge--neutral",
  active:        "op-badge--success",
  end_of_life:   "op-badge--warning",
  discontinued:  "op-badge--danger",
};

const EMPTY_FORM = {
  name: "",
  description: "",
  category: "",
  unitOfMeasure: "each",
  lifecycleStatus: "active" as Product["lifecycleStatus"],
};

export default function ProductsList() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { data: products, isLoading } = useListProducts();
  const createProduct = useCreateProduct({
    mutation: { onSuccess: () => qc.invalidateQueries({ queryKey: getListProductsQueryKey() }) },
  });
  const updateProduct = useUpdateProduct({
    mutation: { onSuccess: () => qc.invalidateQueries({ queryKey: getListProductsQueryKey() }) },
  });

  const [showForm, setShowForm] = useState(false);
  const [search, setSearch] = useState("");
  const [lifecycleFilter, setLifecycleFilter] = useState("");
  const [form, setForm] = useState(EMPTY_FORM);

  const list: Product[] = Array.isArray(products) ? products as Product[] : (products as unknown as { items?: Product[] })?.items ?? [];
  const filtered = list.filter((p: Product) => {
    const q = search.toLowerCase();
    const matchSearch = !q || p.name?.toLowerCase().includes(q) || p.category?.toLowerCase().includes(q);
    const matchLifecycle = !lifecycleFilter || p.lifecycleStatus === lifecycleFilter;
    return matchSearch && matchLifecycle;
  });

  const activeCount = list.filter((p: Product) => p.isActive).length;
  const eolCount = list.filter((p: Product) => p.lifecycleStatus === "end_of_life" || p.lifecycleStatus === "discontinued").length;

  const columns: Column<Product>[] = [
    { key: "name",          header: t('common.name') },
    { key: "category",      header: t('common.category'),  width: "130px" },
    { key: "unitOfMeasure", header: t("catalog.uom", "UoM"),        width: "80px" },
    {
      key: "lifecycleStatus",
      header: t("catalog.lifecycle", "Lifecycle"),
      width: "120px",
      render: (v) => {
        const s = v as string;
        return <span className={`op-badge ${LIFECYCLE_BADGE[s] ?? "op-badge--neutral"}`}>{s.replace(/_/g, " ")}</span>;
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
      header: t("table.actions", "Actions"),
      width: "180px",
      render: (_, row) => (
        <div style={{ display: "flex", gap: "0.5rem" }}>
          <button
            className="op-btn op-btn--ghost op-btn--sm"
            onClick={() => navigate(`products/${row.id}`)}
          >
            {t("actions.view", "View")}
          </button>
          <button
            className="op-btn op-btn--ghost op-btn--sm"
            onClick={() => updateProduct.mutate({ id: row.id, data: { name: row.name, isActive: !row.isActive } })}
          >
            {row.isActive ? t('actions.deactivate') : t('actions.activate')}
          </button>
        </div>
      ),
    },
  ];

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    createProduct.mutate(
      { data: form },
      { onSuccess: () => { setShowForm(false); setForm(EMPTY_FORM); } },
    );
  }

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">{t('catalog.products')}</h1>
          <p className="op-page-subtitle">{t("catalog.productsSubtitle", "Manage products, SKUs, and pricing tiers")}</p>
        </div>
        <div className="op-header-actions">
          <button className="op-btn op-btn--primary" onClick={() => setShowForm(!showForm)}>{t("catalog.newProduct", "+ New Product")}</button>
        </div>
      </div>

      <div className="op-stats-grid">
        <div className="op-stat-card"><div className="op-stat-card__label">{t("catalog.totalProducts", "Total Products")}</div><div className="op-stat-card__value">{list.length}</div></div>
        <div className="op-stat-card"><div className="op-stat-card__label">{t('status.active')}</div><div className="op-stat-card__value">{activeCount}</div></div>
        <div className="op-stat-card"><div className="op-stat-card__label">{t("catalog.endOfLife", "End of Life")}</div><div className="op-stat-card__value">{eolCount}</div></div>
      </div>

      <div className="op-filter-bar">
        <input className="op-input" style={{ flex: "1 1 220px", maxWidth: 320 }} placeholder={t("catalog.searchProducts", "Search by name or category…")} value={search} onChange={e => setSearch(e.target.value)} />
        <select className="op-select" style={{ width: "12rem" }} value={lifecycleFilter} onChange={e => setLifecycleFilter(e.target.value)}>
          <option value="">{t("catalog.allLifecycle", "All Lifecycle")}</option>
          <option value="concept">{t("catalog.concept", "Concept")}</option>
          <option value="active">{t('status.active')}</option>
          <option value="end_of_life">{t("catalog.endOfLife", "End of Life")}</option>
          <option value="discontinued">{t("catalog.discontinued", "Discontinued")}</option>
        </select>
      </div>

      <div className="op-inline op-inline--justify-between op-inline--align-center" style={{ marginBottom: "var(--op-space-3)" }}>
        <h2 className="op-text-base op-font-semibold" style={{ margin: 0 }}>{t('catalog.products')}</h2>
      </div>

      {showForm && (
        <form className="op-section-card" onSubmit={handleSubmit}>
          <div className="op-form-grid op-form-grid--2" style={{ padding: "var(--op-space-5)" }}>
            <div className="op-form-field">
              <label className="op-form-field__label">{t('common.name')}</label>
              <input className="op-input" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} required />
            </div>
            <div className="op-form-field">
              <label className="op-form-field__label">{t('common.category')}</label>
              <input className="op-input" value={form.category} onChange={e => setForm(f => ({ ...f, category: e.target.value }))} />
            </div>
            <div className="op-form-field">
              <label className="op-form-field__label">{t("catalog.unitOfMeasure", "Unit of Measure")}</label>
              <select className="op-select" value={form.unitOfMeasure} onChange={e => setForm(f => ({ ...f, unitOfMeasure: e.target.value }))}>
                <option value="each">{t("catalog.each", "Each")}</option>
                <option value="kg">{t("catalog.kg", "Kg")}</option>
                <option value="liter">{t("catalog.liter", "Liter")}</option>
                <option value="meter">{t("catalog.meter", "Meter")}</option>
                <option value="hour">{t("catalog.hour", "Hour")}</option>
              </select>
            </div>
            <div className="op-form-field">
              <label className="op-form-field__label">{t("catalog.lifecycleStatus", "Lifecycle Status")}</label>
              <select className="op-select" value={form.lifecycleStatus} onChange={e => setForm(f => ({ ...f, lifecycleStatus: e.target.value as Product["lifecycleStatus"] }))}>
                <option value="concept">{t("catalog.concept", "Concept")}</option>
                <option value="active">{t('status.active')}</option>
                <option value="end_of_life">{t("catalog.endOfLife", "End of Life")}</option>
                <option value="discontinued">{t("catalog.discontinued", "Discontinued")}</option>
              </select>
            </div>
            <div className="op-form-field" style={{ gridColumn: "1 / -1" }}>
              <label className="op-form-field__label">{t('common.description')}</label>
              <textarea className="op-input" rows={2} value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} />
            </div>
          </div>
          <div className="op-form-actions" style={{ padding: "0 var(--op-space-5) var(--op-space-5)" }}>
            <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={createProduct.isPending}>
              {createProduct.isPending ? t('actions.saving', "Saving…") : t('actions.save')}
            </button>
            <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={() => setShowForm(false)}>{t('actions.cancel')}</button>
          </div>
        </form>
      )}

      <DataTable<Product>
        columns={columns}
        data={filtered}
        loading={isLoading}
        emptyMessage={t("catalog.noProducts", "No products found. Create your first product above.")}
      />
    </div>
  );
}

