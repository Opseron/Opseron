import { customFetch } from "@workspace/api-client-react";
import { useTranslation } from "react-i18next";
import React, { useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { DataTable } from "@shared/components/data/DataTable";
import type { Column } from "@shared/components/data/DataTable";
import VariantForm from "../components/VariantForm";

// ── Types ────────────────────────────────────────────────────────────────────

interface Product {
  id: string;
  name: string;
  description?: string;
  category?: string;
  unitOfMeasure?: string;
  lifecycleStatus?: string;
  isActive?: boolean;
}

interface Variant {
  id: string;
  skuCode: string;
  stockStatus: string;
  variantAttributes?: Record<string, unknown>;
  isActive?: boolean;
}

interface PricingHistoryEntry {
  id: string;
  previousPrice: string;
  newPrice: string;
  currency: string;
  changedById: string;
  changedAt: string;
}

// ── Fetchers ─────────────────────────────────────────────────────────────────

async function fetchProduct(id: string): Promise<Product> {
  return customFetch(`/api/catalog/products/${id}`);
}

async function fetchVariants(productId: string): Promise<Variant[]> {
  return customFetch(`/api/catalog/products/${productId}/variants`);
}

async function fetchPricingHistory(
  productId: string,
  dateFrom?: string,
  dateTo?: string,
): Promise<PricingHistoryEntry[]> {
  const params = new URLSearchParams();
  if (dateFrom) params.set("dateFrom", dateFrom);
  if (dateTo) params.set("dateTo", dateTo);
  const qs = params.toString() ? `?${params}` : "";
  return customFetch(`/api/catalog/products/${productId}/pricing-history${qs}`, {
  });
}

async function deleteVariant(productId: string, variantId: string): Promise<void> {
  const _data = await customFetch(`/api/catalog/products/${productId}/variants/${variantId}`, {
    method: "DELETE",
  });
}

// ── Component ─────────────────────────────────────────────────────────────────

type Tab = "variants" | "pricing-history";

const STOCK_BADGE: Record<string, string> = {
  in_stock:     "op-badge--success",
  low_stock:    "op-badge--warning",
  out_of_stock: "op-badge--danger",
  backordered:  "op-badge--warning",
  discontinued: "op-badge--neutral",
};

const LIFECYCLE_BADGE: Record<string, string> = {
  concept:      "op-badge--neutral",
  active:       "op-badge--success",
  end_of_life:  "op-badge--warning",
  discontinued: "op-badge--danger",
};

export default function ProductDetail() {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const qc = useQueryClient();

  const [activeTab, setActiveTab] = useState<Tab>("variants");
  const [variantFormOpen, setVariantFormOpen] = useState(false);
  const [editingVariant, setEditingVariant] = useState<Variant | null>(null);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [appliedDateFrom, setAppliedDateFrom] = useState("");
  const [appliedDateTo, setAppliedDateTo] = useState("");

  const productQuery = useQuery({
    queryKey: ["catalog", "products", id],
    queryFn: () => fetchProduct(id!),
    enabled: !!id,
  });

  const variantsQuery = useQuery({
    queryKey: ["catalog", "products", id, "variants"],
    queryFn: () => fetchVariants(id!),
    enabled: !!id && activeTab === "variants",
  });

  const pricingHistoryQuery = useQuery({
    queryKey: ["catalog", "products", id, "pricing-history", appliedDateFrom, appliedDateTo],
    queryFn: () => fetchPricingHistory(id!, appliedDateFrom || undefined, appliedDateTo || undefined),
    enabled: !!id && activeTab === "pricing-history",
  });

  const deleteVariantMutation = useMutation({
    mutationFn: ({ variantId }: { variantId: string }) => deleteVariant(id!, variantId),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["catalog", "products", id, "variants"] }),
  });

  function handleVariantSaved() {
    setVariantFormOpen(false);
    setEditingVariant(null);
    qc.invalidateQueries({ queryKey: ["catalog", "products", id, "variants"] });
  }

  function openAddVariant() {
    setEditingVariant(null);
    setVariantFormOpen(true);
  }

  function openEditVariant(v: Variant) {
    setEditingVariant(v);
    setVariantFormOpen(true);
  }

  function applyDateFilter() {
    setAppliedDateFrom(dateFrom);
    setAppliedDateTo(dateTo);
  }

  function clearDateFilter() {
    setDateFrom("");
    setDateTo("");
    setAppliedDateFrom("");
    setAppliedDateTo("");
  }

  const variantColumns: Column<Variant>[] = [
    { key: "skuCode", header: t('catalog.skuCode'), width: "160px" },
    {
      key: "stockStatus",
      header: t("catalog.stock", "Stock"),
      width: "130px",
      render: (v) => {
        const s = v as string;
        return <span className={`op-badge ${STOCK_BADGE[s] ?? "op-badge--neutral"}`}>{s.replace(/_/g, " ")}</span>;
      },
    },
    {
      key: "variantAttributes",
      header: t("catalog.attributes", "Attributes"),
      render: (v) => {
        const attrs = v as Record<string, unknown> | undefined;
        if (!attrs || !Object.keys(attrs).length) return <span style={{ color: "var(--op-muted)" }}>—</span>;
        return (
          <span style={{ fontSize: "0.8rem" }}>
            {Object.entries(attrs)
              .map(([k, val]) => `${k}: ${val}`)
              .join(", ")}
          </span>
        );
      },
    },
    {
      key: "id",
      header: t("table.actions", "Actions"),
      width: "160px",
      render: (_, row) => (
        <div style={{ display: "flex", gap: "0.5rem" }}>
          <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => openEditVariant(row)}>{t("actions.edit", "Edit")}</button>
          <button
            className="op-btn op-btn--ghost op-btn--sm"
            style={{ color: "var(--op-danger)" }}
            onClick={() => {
              if (confirm(t("catalog.confirmDeleteVariant", "Delete variant {{sku}}?", { sku: row.skuCode }))) {
                deleteVariantMutation.mutate({ variantId: row.id });
              }
            }}
          >
            {t("actions.delete", "Delete")}
          </button>
        </div>
      ),
    },
  ];

  const pricingColumns: Column<PricingHistoryEntry>[] = [
    {
      key: "changedAt",
      header: t("common.date", "Date"),
      width: "160px",
      render: (v) => new Date(v as string).toLocaleString(),
    },
    {
      key: "previousPrice",
      header: t("catalog.previousPrice", "Previous Price"),
      width: "140px",
      render: (v, row) =>
        `${row.currency} ${Number(v).toLocaleString("en-US", { minimumFractionDigits: 2 })}`,
    },
    {
      key: "newPrice",
      header: t("catalog.newPrice", "New Price"),
      width: "140px",
      render: (v, row) =>
        `${row.currency} ${Number(v).toLocaleString("en-US", { minimumFractionDigits: 2 })}`,
    },
    { key: "changedById", header: t("catalog.changedBy", "Changed By") },
  ];

  if (productQuery.isLoading) {
    return (
      <div className="op-page">
        <div className="op-spinner" style={{ margin: "4rem auto" }} />
      </div>
    );
  }

  if (productQuery.isError || !productQuery.data) {
    return (
      <div className="op-page">
        <div className="op-alert op-alert--danger" role="alert">
          {t("catalog.loadError", "Failed to load product.")} <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => navigate(-1)}>{t("actions.goBack", "Go back")}</button>
        </div>
      </div>
    );
  }

  const product = productQuery.data;

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => navigate(-1)} style={{ marginBottom: "0.5rem" }}>
            {t("actions.back", "← Back")}
          </button>
          <h1 className="op-page-title">{product.name}</h1>
          {product.description && <p className="op-page-subtitle">{product.description}</p>}
        </div>
      </div>

      {/* Product fields */}
      <div className="op-section-card" style={{ marginBottom: "1.5rem", padding: "1.25rem" }}>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(180px, 1fr))", gap: "1rem" }}>
          <div>
            <div className="op-form-label">{t("common.category", "Category")}</div>
            <div>{product.category || "—"}</div>
          </div>
          <div>
            <div className="op-form-label">{t("catalog.unitOfMeasure", "Unit of Measure")}</div>
            <div>{product.unitOfMeasure || "—"}</div>
          </div>
          <div>
            <div className="op-form-label">{t("catalog.lifecycle", "Lifecycle")}</div>
            <div>
              {product.lifecycleStatus ? (
                <span className={`op-badge ${LIFECYCLE_BADGE[product.lifecycleStatus] ?? "op-badge--neutral"}`}>
                  {product.lifecycleStatus.replace(/_/g, " ")}
                </span>
              ) : "—"}
            </div>
          </div>
          <div>
            <div className="op-form-label">{t("common.active", "Active")}</div>
            <div>
              <span className={`op-badge ${product.isActive ? "op-badge--success" : "op-badge--neutral"}`}>
                {product.isActive ? t("common.yes", "Yes") : t("common.no", "No")}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div style={{ display: "flex", gap: "0", borderBottom: "1px solid var(--op-border)", marginBottom: "1rem" }}>
        {(["variants", "pricing-history"] as Tab[]).map((tab) => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            className="op-btn op-btn--ghost"
            style={{
              borderRadius: 0,
              borderBottom: activeTab === tab ? "2px solid var(--op-accent)" : "2px solid transparent",
              fontWeight: activeTab === tab ? 600 : 400,
              paddingBottom: "0.6rem",
            }}
          >
            {tab === "variants" ? t("catalog.variants", "Variants") : t("catalog.pricingHistory", "Pricing History")}
          </button>
        ))}
      </div>

      {/* Variants tab */}
      {activeTab === "variants" && (
        <>
          <div className="op-section-card__header">
            <h2 className="op-section-card__title">{t("catalog.variants", "Variants")}</h2>
            <button className="op-btn op-btn--primary op-btn--sm" onClick={openAddVariant}>{t("catalog.addVariant", "+ Add Variant")}</button>
          </div>
          <DataTable<Variant>
            columns={variantColumns}
            data={variantsQuery.data ?? []}
            loading={variantsQuery.isLoading}
            emptyMessage={t("catalog.noVariants", "No variants found. Add the first variant above.")}
          />
        </>
      )}

      {/* Pricing history tab */}
      {activeTab === "pricing-history" && (
        <>
          <div className="op-section-card__header">
            <h2 className="op-section-card__title">{t("catalog.pricingHistory", "Pricing History")}</h2>
          </div>
          <div className="op-filter-bar" style={{ marginBottom: "1rem" }}>
            <div className="op-form-group" style={{ margin: 0 }}>
              <label className="op-form-label" htmlFor="ph-date-from">{t("common.from", "From")}</label>
              <input
                id="ph-date-from"
                className="op-input"
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
              />
            </div>
            <div className="op-form-group" style={{ margin: 0 }}>
              <label className="op-form-label" htmlFor="ph-date-to">{t("common.to", "To")}</label>
              <input
                id="ph-date-to"
                className="op-input"
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
              />
            </div>
            <div style={{ display: "flex", gap: "0.5rem", alignItems: "flex-end" }}>
              <button className="op-btn op-btn--primary op-btn--sm" onClick={applyDateFilter}>{t("actions.apply", "Apply")}</button>
              {(appliedDateFrom || appliedDateTo) && (
                <button className="op-btn op-btn--ghost op-btn--sm" onClick={clearDateFilter}>{t("actions.clear", "Clear")}</button>
              )}
            </div>
          </div>
          <DataTable<PricingHistoryEntry>
            columns={pricingColumns}
            data={pricingHistoryQuery.data ?? []}
            loading={pricingHistoryQuery.isLoading}
            emptyMessage={t("catalog.noPricingHistory", "No pricing history found for this product.")}
          />
        </>
      )}

      {/* Variant form modal */}
      {variantFormOpen && (
        <VariantForm
          productId={id!}
          variant={editingVariant}
          onClose={() => { setVariantFormOpen(false); setEditingVariant(null); }}
          onSaved={handleVariantSaved}
        />
      )}
    </div>
  );
}

