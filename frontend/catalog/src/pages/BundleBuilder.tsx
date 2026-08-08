import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useListProducts } from "@workspace/api-client-react";
import type { Product } from "@workspace/api-client-react";
import api from "@shared/lib/apiClient";

interface BundleComponent {
  productId: string;
  productName: string;
  quantity: number;
}

interface Bundle {
  id: string;
  name: string;
  description?: string;
  components: BundleComponent[];
  totalPrice?: number;
  createdAt?: string;
}

export default function BundleBuilder() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { data: products } = useListProducts();
  const productList = Array.isArray(products) ? products as Product[] : [];

  const { data: bundles = [] } = useQuery<Bundle[]>({
    queryKey: ["product-bundles"],
    queryFn: () => api.get("/api/catalog/bundles").then(r => {
      const d = r.data;
      return Array.isArray(d) ? d : (d?.bundles ?? []);
    }),
  });

  const createBundle = useMutation({
    mutationFn: (data: { name: string; description: string; skuCode: string; components: BundleComponent[] }) =>
      api.post("/api/catalog/bundles", data).then(r => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["product-bundles"] });
      toast.success("Bundle created");
      resetForm();
    },
    onError: () => toast.error("Failed to create bundle"),
  });

  const [bundleName, setBundleName] = useState("");
  const [bundleDesc, setBundleDesc] = useState("");
  const [bundleSkuCode, setBundleSkuCode] = useState("");
  const [components, setComponents] = useState<BundleComponent[]>([]);
  const [search, setSearch] = useState("");
  const [showForm, setShowForm] = useState(false);

  function resetForm() {
    setBundleName("");
    setBundleDesc("");
    setBundleSkuCode("");
    setComponents([]);
    setSearch("");
    setShowForm(false);
  }

  function addComponent(product: Product) {
    if (components.find(c => c.productId === product.id)) {
      toast.info("Product already in bundle");
      return;
    }
    setComponents(prev => [...prev, { productId: product.id, productName: product.name, quantity: 1 }]);
    setSearch("");
  }

  function updateQty(productId: string, qty: number) {
    setComponents(prev => prev.map(c => c.productId === productId ? { ...c, quantity: Math.max(1, qty) } : c));
  }

  function removeComponent(productId: string) {
    setComponents(prev => prev.filter(c => c.productId !== productId));
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!bundleName.trim()) { toast.error("Bundle name is required"); return; }
    if (!bundleSkuCode.trim()) { toast.error("SKU code is required"); return; }
    if (components.length === 0) { toast.error("Add at least one component"); return; }
    createBundle.mutate({ name: bundleName, description: bundleDesc, skuCode: bundleSkuCode, components });
  }

  const filteredProducts = search.length > 1
    ? productList.filter(p =>
        p.name?.toLowerCase().includes(search.toLowerCase()) ||
        p.category?.toLowerCase().includes(search.toLowerCase())
      ).slice(0, 8)
    : [];

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">{t("catalog.bundleBuilder", "Bundle Builder")}</h1>
          <p className="op-page-subtitle">{t("catalog.bundleBuilderSubtitle", "Create product bundles by combining multiple components")}</p>
        </div>
        <div className="op-header-actions">
          <button className="op-btn op-btn--primary" onClick={() => setShowForm(!showForm)}>
            {showForm ? t("actions.cancel", "Cancel") : t("catalog.newBundle", "+ New Bundle")}
          </button>
        </div>
      </div>

      {/* Bundle creation form */}
      {showForm && (
        <form onSubmit={handleSubmit} className="op-section-card" style={{ marginBottom: "1.5rem" }}>
          <div className="op-card__header" style={{ display: "flex", alignItems: "center", gap: "0.625rem", padding: "var(--op-space-4)" }}>
            <div style={{ width: 3, height: 16, background: "var(--op-accent)", borderRadius: 2 }} />
            <span style={{ fontSize: "0.8125rem", fontWeight: 700, color: "var(--op-text)", textTransform: "uppercase", letterSpacing: "0.04em" }}>{t("catalog.newBundle", "New Bundle")}</span>
          </div>

          <div style={{ padding: "0 var(--op-space-4) var(--op-space-4)" }}>
            {/* Bundle name, SKU code & description */}
            <div className="op-form-grid op-grid--3">
              <div className="op-form-field">
                <label className="op-form-field__label">{t("catalog.bundleName", "Bundle Name *")}</label>
                <input
                  className="op-input"
                  value={bundleName}
                  onChange={e => setBundleName(e.target.value)}
                  placeholder={t("catalog.bundleNamePlaceholder", "e.g. Starter Kit")}
                  required
                />
              </div>
              <div className="op-form-field">
                <label className="op-form-field__label">SKU Code *</label>
                <input
                  className="op-input"
                  value={bundleSkuCode}
                  onChange={e => setBundleSkuCode(e.target.value)}
                  placeholder="e.g. SKU-STARTER-001"
                  required
                />
              </div>
              <div className="op-form-field">
                <label className="op-form-field__label">{t("common.description", "Description")}</label>
                <input
                  className="op-input"
                  value={bundleDesc}
                  onChange={e => setBundleDesc(e.target.value)}
                  placeholder={t("catalog.optionalDescription", "Optional description")}
                />
              </div>
            </div>

            {/* Product search */}
            <div>
              <label className="op-form-field__label">{t("catalog.addComponents", "Add Components")}</label>
              <div style={{ position: "relative" }}>
                <input
                  className="op-input"
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  placeholder={t("catalog.searchProductsPlaceholder", "Search products to add…")}
                />
                {filteredProducts.length > 0 && (
                  <div style={{ position: "absolute", top: "100%", left: 0, right: 0, zIndex: 10, maxHeight: "240px", overflowY: "auto", background: "var(--op-surface)", border: "1px solid var(--op-border)", borderRadius: "var(--op-radius-md)" }}>
                    {filteredProducts.map(p => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => addComponent(p)}
                        style={{ justifyContent: "space-between", fontSize: "0.875rem", width: "100%", background: "none", border: "none", padding: "0.5rem 0.75rem", cursor: "pointer", display: "flex" }}
                      >
                        <span style={{ fontWeight: 500, color: "var(--op-text)" }}>{p.name}</span>
                        <span style={{ fontSize: "0.75rem", color: "var(--op-muted)" }}>{p.category ?? p.unitOfMeasure}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Components list */}
            {components.length > 0 && (
              <div>
                <label className="op-form-field__label">{t("catalog.bundleComponents", "Bundle Components")} ({components.length})</label>
                <div style={{ border: "1px solid var(--op-border)", borderRadius: "8px", overflow: "hidden" }}>
                  {components.map((comp, i) => (
                    <div
                      key={comp.productId}
                      style={{ display: "flex", alignItems: "center", gap: "0.75rem", padding: "0.625rem 1rem", borderBottom: i < components.length - 1 ? "1px solid var(--op-border)" : "none", background: "var(--op-surface)" }}
                    >
                      <div style={{ flex: 1, fontWeight: 500, fontSize: "0.875rem", color: "var(--op-text)" }}>{comp.productName}</div>
                      <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                        <label style={{ fontSize: "0.75rem", color: "var(--op-muted)" }}>{t("catalog.qty", "Qty")}:</label>
                        <input
                          type="number"
                          min={1}
                          value={comp.quantity}
                          onChange={e => updateQty(comp.productId, Number(e.target.value))}
                          style={{ width: "64px", padding: "0.25rem 0.5rem", border: "1px solid var(--op-border)", borderRadius: "6px", fontSize: "0.875rem", textAlign: "center" }}
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => removeComponent(comp.productId)}
                        style={{ background: "none", border: "none", cursor: "pointer", color: "var(--op-danger)", padding: "0.25rem", borderRadius: "4px" }}
                        aria-label={`Remove ${comp.productName}`}
                      >
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                          <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
                        </svg>
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div style={{ display: "flex", gap: "0.75rem" }}>
              <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={createBundle.isPending}>
                {createBundle.isPending ? t("actions.creating", "Creating…") : t("catalog.createBundle", "Create Bundle")}
              </button>
              <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={resetForm}>{t("actions.cancel", "Cancel")}</button>
            </div>
          </div>
        </form>
      )}

      {/* Existing bundles */}
      <div className="op-section-card">
        <div className="op-card__header" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "0.625rem", padding: "var(--op-space-4)" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "0.625rem" }}>
            <div style={{ width: 3, height: 16, background: "var(--op-accent)", borderRadius: 2 }} />
            <span className="op-text-sm op-font-semibold">{t("catalog.productBundles", "Product Bundles")}</span>
          </div>
          <span style={{ fontSize: "0.75rem", color: "var(--op-muted)", fontWeight: 600 }}>{bundles.length} {t("catalog.bundles", "bundles")}</span>
        </div>

        {bundles.length === 0 ? (
          <div className="op-empty-state" style={{ padding: "var(--op-space-4)" }}>
            <p className="op-text-muted op-text-sm">{t("catalog.noBundles", "No bundles yet. Create your first bundle above.")}</p>
          </div>
        ) : (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))", gap: "1rem", padding: "1.25rem" }}>
            {bundles.map(bundle => (
              <div key={bundle.id} style={{ border: "1px solid var(--op-border)", borderRadius: "10px", padding: "1rem", background: "var(--op-bg)" }}>
                <div style={{ fontWeight: 700, fontSize: "0.9375rem", color: "var(--op-text)", marginBottom: "0.25rem" }}>{bundle.name}</div>
                {bundle.description && (
                  <div style={{ fontSize: "0.8125rem", color: "var(--op-muted)", marginBottom: "0.75rem" }}>{bundle.description}</div>
                )}
                <div style={{ fontSize: "0.75rem", color: "var(--op-secondary)", marginBottom: "0.5rem", fontWeight: 600 }}>
                  {bundle.components?.length ?? 0} {t("catalog.components", "components")}
                </div>
                {bundle.components?.slice(0, 3).map(c => (
                  <div key={c.productId} style={{ fontSize: "0.8125rem", color: "var(--op-secondary)", display: "flex", justifyContent: "space-between", padding: "0.25rem 0", borderBottom: "1px solid var(--op-border)" }}>
                    <span>{c.productName}</span>
                    <span style={{ fontWeight: 600 }}>×{c.quantity}</span>
                  </div>
                ))}
                {(bundle.components?.length ?? 0) > 3 && (
                  <div style={{ fontSize: "0.75rem", color: "var(--op-muted)", marginTop: "0.25rem" }}>
                    +{bundle.components.length - 3} {t("catalog.more", "more")}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

