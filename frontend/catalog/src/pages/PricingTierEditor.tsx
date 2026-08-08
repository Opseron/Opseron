import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import api from "@shared/lib/apiClient";
import { useListProducts } from "@workspace/api-client-react";
import type { Product } from "@workspace/api-client-react";

interface VolumeTier {
  id: string;
  productId: string;
  productName?: string;
  minQty: number;
  maxQty?: number;
  pricePerUnit: number;
  currency: string;
  label?: string;
}

const EMPTY_FORM = {
  productId: "",
  minQty: 1,
  maxQty: "",
  pricePerUnit: "",
  currency: "USD",
  label: "",
};

export default function PricingTierEditor() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { data: products } = useListProducts();
  const productList = Array.isArray(products) ? products as Product[] : [];

  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [filterProductId, setFilterProductId] = useState("");

  const { data: tiers = [], isLoading } = useQuery<VolumeTier[]>({
    queryKey: ["volume-pricing-tiers"],
    queryFn: () => api.get("/api/catalog/volume-pricing").then(r => {
      const d = r.data;
      return Array.isArray(d) ? d : (d?.tiers ?? []);
    }),
  });

  const createTier = useMutation({
    mutationFn: (data: typeof EMPTY_FORM) =>
      api.post("/api/catalog/volume-pricing", {
        ...data,
        minQty: Number(data.minQty),
        maxQty: data.maxQty ? Number(data.maxQty) : null,
        pricePerUnit: String(data.pricePerUnit),
      }).then(r => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["volume-pricing-tiers"] });
      toast.success(t("catalog.tierAdded", "Pricing tier added"));
      setForm(EMPTY_FORM);
      setShowForm(false);
    },
    onError: () => toast.error(t("catalog.tierAddError", "Failed to add pricing tier")),
  });

  const deleteTier = useMutation({
    mutationFn: (id: string) => api.delete(`/api/catalog/volume-pricing/${id}`).then(r => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["volume-pricing-tiers"] });
      toast.success(t("catalog.tierRemoved", "Tier removed"));
    },
    onError: () => toast.error(t("catalog.tierRemoveError", "Failed to remove tier")),
  });

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.productId) { toast.error(t("catalog.selectProduct", "Select a product")); return; }
    if (!form.pricePerUnit || Number(form.pricePerUnit) <= 0) { toast.error(t("catalog.enterValidPrice", "Enter a valid price")); return; }
    if (form.maxQty && Number(form.maxQty) <= Number(form.minQty)) {
      toast.error(t("catalog.maxQtyError", "Max quantity must be greater than min quantity"));
      return;
    }
    createTier.mutate(form);
  }

  const filteredTiers = filterProductId
    ? tiers.filter(t => t.productId === filterProductId)
    : tiers;

  // Group tiers by product for display
  const tiersByProduct = filteredTiers.reduce<Record<string, VolumeTier[]>>((acc, tier) => {
    const key = tier.productId;
    if (!acc[key]) acc[key] = [];
    acc[key].push(tier);
    return acc;
  }, {});

  const getProductName = (productId: string) => {
    const p = productList.find(p => p.id === productId);
    return p?.name ?? productId.slice(0, 8);
  };

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">{t("catalog.volumePricingTiers", "Volume Pricing Tiers")}</h1>
          <p className="op-page-subtitle">{t("catalog.volumePricingSubtitle", "Define quantity-based pricing tiers for products")}</p>
        </div>
        <div className="op-header-actions">
          <button className="op-btn op-btn--primary" onClick={() => setShowForm(!showForm)}>
            {showForm ? t("actions.cancel", "Cancel") : t("catalog.addTier", "+ Add Tier")}
          </button>
        </div>
      </div>

      {/* Add tier form */}
      {showForm && (
        <form onSubmit={handleSubmit} style={{ background: "#fff", border: "1px solid var(--op-border)", borderRadius: "12px", overflow: "hidden", marginBottom: "1.5rem" }}>
          <div style={{ padding: "1rem 1.25rem", borderBottom: "1px solid var(--op-bg)", background: "var(--op-bg)", display: "flex", alignItems: "center", gap: "0.625rem" }}>
            <div style={{ width: 3, height: 16, background: "var(--op-accent)", borderRadius: 2 }} />
            <span style={{ fontSize: "0.8125rem", fontWeight: 700, color: "var(--op-text)", textTransform: "uppercase", letterSpacing: "0.04em" }}>{t("catalog.newVolumePricingTier", "New Volume Pricing Tier")}</span>
          </div>
          <div style={{ padding: "1.25rem" }}>
            <div style={{display:"flex",gap:"var(--op-space-3)",flexWrap:"wrap"}}>
              <div className="op-form-group" style={{ gridColumn: "1 / -1" }}>
                <label className="op-form-label">{t("catalog.productRequired", "Product *")}</label>
                <select
                  className="op-input"
                  value={form.productId}
                  onChange={e => setForm(f => ({ ...f, productId: e.target.value }))}
                  required
                >
                  <option value="">{t("catalog.selectProductPlaceholder", "Select a product…")}</option>
                  {productList.map(p => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </select>
              </div>
              <div className="op-form-group">
                <label className="op-form-label">{t("catalog.minQuantity", "Min Quantity *")}</label>
                <input
                  className="op-input"
                  type="number"
                  min={1}
                  value={form.minQty}
                  onChange={e => setForm(f => ({ ...f, minQty: Number(e.target.value) }))}
                  required
                />
              </div>
              <div className="op-form-group">
                <label className="op-form-label">{t("catalog.maxQuantity", "Max Quantity")}</label>
                <input
                  className="op-input"
                  type="number"
                  min={1}
                  value={form.maxQty}
                  onChange={e => setForm(f => ({ ...f, maxQty: e.target.value }))}
                  placeholder={t("catalog.maxQuantityPlaceholder", "Leave blank for unlimited")}
                />
              </div>
              <div className="op-form-group">
                <label className="op-form-label">{t("catalog.pricePerUnit", "Price Per Unit *")}</label>
                <input
                  className="op-input"
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={form.pricePerUnit}
                  onChange={e => setForm(f => ({ ...f, pricePerUnit: e.target.value }))}
                  required
                />
              </div>
              <div className="op-form-group">
                <label className="op-form-label">{t("common.currency", "Currency")}</label>
                <select
                  className="op-input"
                  value={form.currency}
                  onChange={e => setForm(f => ({ ...f, currency: e.target.value }))}
                >
                  <option value="USD">USD</option>
                  <option value="EUR">EUR</option>
                  <option value="GBP">GBP</option>
                  <option value="MAD">MAD</option>
                </select>
              </div>
              <div className="op-form-group">
                <label className="op-form-label">{t("common.label", "Label")}</label>
                <input
                  className="op-input"
                  value={form.label}
                  onChange={e => setForm(f => ({ ...f, label: e.target.value }))}
                  placeholder={t("catalog.labelPlaceholder", "e.g. Bulk, Wholesale")}
                />
              </div>
            </div>
            <div className="op-form-actions">
              <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={createTier.isPending}>
                {createTier.isPending ? t("actions.saving", "Saving…") : t("catalog.saveTier", "Save Tier")}
              </button>
              <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={() => { setShowForm(false); setForm(EMPTY_FORM); }}>
                {t("actions.cancel", "Cancel")}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Filter */}
      <div style={{ marginBottom: "1rem" }}>
        <select
          className="op-input"
          style={{ maxWidth: "280px" }}
          value={filterProductId}
          onChange={e => setFilterProductId(e.target.value)}
        >
          <option value="">{t("catalog.allProducts", "All Products")}</option>
          {productList.map(p => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </select>
      </div>

      {/* Tiers grouped by product */}
      {isLoading ? (
        <div className="op-spinner" style={{ margin: "4rem auto" }} />
      ) : Object.keys(tiersByProduct).length === 0 ? (
        <div style={{ background: "#fff", border: "1px solid var(--op-border)", borderRadius: "12px", padding: "3rem", textAlign: "center", color: "var(--op-muted)", fontSize: "0.875rem" }}>
          {t("catalog.noTiers", "No volume pricing tiers defined. Add your first tier above.")}
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
          {Object.entries(tiersByProduct).map(([productId, productTiers]) => {
            const sorted = [...productTiers].sort((a, b) => a.minQty - b.minQty);
            return (
              <div key={productId} style={{ background: "#fff", border: "1px solid var(--op-border)", borderRadius: "12px", overflow: "hidden" }}>
                <div style={{ padding: "0.875rem 1.25rem", borderBottom: "1px solid var(--op-bg)", background: "var(--op-bg)", display: "flex", alignItems: "center", gap: "0.625rem" }}>
                  <div style={{ width: 3, height: 16, background: "var(--op-accent)", borderRadius: 2 }} />
                  <span style={{ fontSize: "0.875rem", fontWeight: 700, color: "var(--op-text)" }}>{getProductName(productId)}</span>
                  <span style={{ fontSize: "0.75rem", color: "var(--op-muted)", marginLeft: "auto" }}>{t("catalog.tierCount", "{{count}} tier", { count: sorted.length })}</span>
                </div>
                <div style={{ overflowX: "auto" }}>
                  <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.8125rem" }}>
                    <thead>
                      <tr style={{ background: "var(--op-bg)" }}>
                        {[t("catalog.minQty", "Min Qty"), t("catalog.maxQty", "Max Qty"), t("catalog.pricePerUnitShort", "Price / Unit"), t("common.currency", "Currency"), t("common.label", "Label"), ""].map(h => (
                          <th key={h} style={{ padding: "0.5rem 1rem", textAlign: "left", fontWeight: 700, fontSize: "0.6875rem", color: "var(--op-muted)", textTransform: "uppercase", letterSpacing: "0.05em", borderBottom: "1px solid var(--op-border)" }}>{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {sorted.map((tier, i) => (
                        <tr key={tier.id} style={{ borderBottom: i < sorted.length - 1 ? "1px solid var(--op-border)" : "none" }}>
                          <td style={{ padding: "0.625rem 1rem", fontWeight: 600, color: "var(--op-text)" }}>{tier.minQty.toLocaleString()}</td>
                          <td style={{ padding: "0.625rem 1rem", color: "var(--op-secondary)" }}>{tier.maxQty ? tier.maxQty.toLocaleString() : "∞"}</td>
                          <td style={{ padding: "0.625rem 1rem", fontWeight: 700, color: "var(--op-success)" }}>
                            {Number(tier.pricePerUnit).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </td>
                          <td style={{ padding: "0.625rem 1rem", color: "var(--op-muted)" }}>{tier.currency}</td>
                          <td style={{ padding: "0.625rem 1rem", color: "var(--op-secondary)" }}>{tier.label ?? "—"}</td>
                          <td style={{ padding: "0.625rem 1rem" }}>
                            <button
                              className="op-btn op-btn--ghost op-btn--sm"
                              onClick={() => deleteTier.mutate(tier.id)}
                              disabled={deleteTier.isPending}
                              style={{ color: "var(--op-danger)", fontSize: "0.75rem" }}
                            >
                              {t("actions.remove", "Remove")}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

