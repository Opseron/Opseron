import React, { useState, useCallback } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  useQuotation,
  useUpdateQuotation,
  useAddLineItem,
  useDeleteLineItem,
  useSubmitQuotation,
  useCpqRules,
} from "../hooks";
import api from "@shared/lib/apiClient";
import { useAuth } from "@shared/contexts/AuthContext";

// ── Types ─────────────────────────────────────────────────────────────────────

interface LineItem {
  id: string;
  description: string;
  sku?: string;
  quantity: number;
  unitPrice: string;
  discountPercent?: string;
  lineTotal: string;
}

interface CatalogSku {
  id: string;
  name: string;
  description?: string;
  sku?: string;
}

interface PricingTier {
  unitPrice: string | number;
  currency?: string;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function fmt(amount: number, currency = "USD") {
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(amount);
  } catch {
    return `${currency} ${amount.toFixed(2)}`;
  }
}

// ── CPQ Rules Panel ───────────────────────────────────────────────────────────

function CpqRulesPanel({ productIds }: { productIds: string[] }) {
  const { t: _t } = useTranslation();
  const firstProductId = productIds[0] ?? "";
  const { data: rules = [], isLoading } = useCpqRules(firstProductId ? { productId: firstProductId } : undefined);

  if (!firstProductId) return null;

  return (
    <div className="op-section-card" style={{ marginBottom: "var(--op-space-4)" }}>
      <div className="op-section-card__header">
        <span className="op-section-card__title">CPQ Rules</span>
      </div>
      <div className="op-section-card__body" style={{ padding: "var(--op-space-3)" }}>
        {isLoading ? (
          <div className="op-skeleton" style={{ height: "4rem", borderRadius: 4 }} />
        ) : (rules as Record<string, unknown>[]).length === 0 ? (
          <p style={{ fontSize: "0.875rem", color: "var(--op-muted)", margin: 0 }}>
            No active CPQ rules for selected products.
          </p>
        ) : (
          <ul style={{ margin: 0, padding: "0 0 0 1.25rem", fontSize: "0.875rem", display: "flex", flexDirection: "column", gap: "0.375rem" }}>
            {(rules as Record<string, unknown>[]).map((rule, i) => (
              <li key={String(rule.id ?? i)} style={{ color: "var(--op-text)" }}>
                <strong>{String(rule.ruleType ?? rule.name ?? "Rule")}</strong>
                {rule.errorMessage ? ` — ${String(rule.errorMessage)}` : ""}
                {rule.priceAdjustment ? ` (${rule.priceAdjustmentType === "percentage" ? `${rule.priceAdjustment}%` : fmt(Number(rule.priceAdjustment))})` : ""}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────────

export default function QuoteBuilder() {
  const { t: _t } = useTranslation();
  const { id } = useParams<{ id?: string }>();
  const quoteId = id ?? "";
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { user } = useAuth();

  const { data: quotation, isLoading, isError } = useQuotation(quoteId);
  const updateQuote = useUpdateQuotation();
  const addItem = useAddLineItem(quoteId);
  const deleteItem = useDeleteLineItem(quoteId);
  const submitQuote = useSubmitQuotation();

  const [headerEdits, setHeaderEdits] = useState<Record<string, string>>({});
  const [itemForm, setItemForm] = useState({
    description: "", sku: "", quantity: "1", unitPrice: "0", discountPercent: "0",
  });
  // Catalog-fetched SKU data for the current line item being added
  const [catalogSku, setCatalogSku] = useState<CatalogSku | null>(null);
  const [catalogPrice, setCatalogPrice] = useState<string | null>(null); // original catalog price
  const [skuLoading, setSkuLoading] = useState(false);
  const [converting, setConverting] = useState(false);

  const convertToOrder = useMutation({
    mutationFn: async (quoteId: string) => {
      setConverting(true);
      return api.post(`/api/quotations/${quoteId}/convert-to-order`).then(r => r.data);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["quotations", quoteId] });
      toast.success("Quote converted to order successfully");
      setConverting(false);
    },
    onError: (err: unknown) => {
      const msg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error ?? "Failed to convert to order";
      toast.error(msg);
      setConverting(false);
    },
  });

  // ── 26.1 + 26.2: Fetch SKU details and pricing tier on SKU input blur ────────
  const handleSkuLookup = useCallback(async (skuId: string) => {
    if (!skuId.trim()) {
      setCatalogSku(null);
      setCatalogPrice(null);
      return;
    }
    setSkuLoading(true);
    try {
      // 26.1 — fetch SKU name + description
      const skuRes = await api.get(`/api/catalog/skus/${skuId.trim()}`).catch(() => null);
      const sku: CatalogSku | null = skuRes?.data ?? null;
      setCatalogSku(sku);

      if (sku) {
        // Pre-fill description from SKU name if description is empty
        setItemForm(prev => ({
          ...prev,
          description: prev.description.trim() ? prev.description : (sku.name ?? prev.description),
        }));
      }

      // 26.2 — fetch pricing tier and pre-fill unit price
      const tenantId = user?.tenantId ?? "";
      const tierRes = await api
        .get(`/api/catalog/pricing-tiers`, { params: { skuId: skuId.trim(), tenantId } })
        .catch(() => null);

      const tiers: PricingTier[] = tierRes?.data ?? [];
      const tier: PricingTier | null = Array.isArray(tiers) ? (tiers[0] ?? null) : (tierRes?.data ?? null);

      if (tier?.unitPrice != null) {
        const price = String(tier.unitPrice);
        setCatalogPrice(price);
        setItemForm(prev => ({ ...prev, unitPrice: price }));
      } else {
        setCatalogPrice(null);
        // Leave unitPrice blank for manual entry when no tier found
        setItemForm(prev => ({ ...prev, unitPrice: "0" }));
      }
    } catch {
      // Non-fatal — user can still enter manually
    } finally {
      setSkuLoading(false);
    }
  }, [user?.tenantId]);

  const resetItemForm = () => {
    setItemForm({ description: "", sku: "", quantity: "1", unitPrice: "0", discountPercent: "0" });
    setCatalogSku(null);
    setCatalogPrice(null);
  };

  if (!quoteId) {
    return (
      <div className="op-page-container">
        <div className="op-page-header">
          <div>
            <h1 className="op-page-title">Quote Builder</h1>
            <p className="op-page-subtitle">Open an existing quote from the list to edit line items, or create a new one.</p>
          </div>
          <div className="op-page-actions">
            <button type="button" className="op-btn op-btn--secondary" onClick={() => navigate("/quotations/list")}>
              View quotes
            </button>
            <button type="button" className="op-btn op-btn--primary" onClick={() => navigate("/quotations/new")}>
              New quote
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (isLoading) return <div className="op-spinner" style={{ margin: "4rem auto" }} />;
  if (isError || !quotation) return <div className="op-alert op-alert--danger">Quote not found.</div>;

  const lineItems: LineItem[] = (quotation.lineItems ?? quotation.items ?? []) as LineItem[];
  const currency: string = String(quotation.currency ?? "USD");
  const subtotal = lineItems.reduce((s, i) => s + parseFloat(i.lineTotal ?? "0"), 0);
  const discountAmt = parseFloat(String(quotation.discountAmount ?? "0"));
  const taxAmt = parseFloat(String(quotation.taxAmount ?? "0"));
  const total = subtotal - discountAmt + taxAmt;

  const productIds = lineItems.map(i => (i as unknown as Record<string, unknown>)["productId"] as string).filter(Boolean);

  const isDraft = quotation.status === "draft";
  const canConvert = ["approved", "accepted"].includes(String(quotation.status));

  // Whether the user has overridden the catalog price
  const isPriceOverridden = catalogPrice !== null && itemForm.unitPrice !== catalogPrice;

  async function handleSaveHeader(e: React.FormEvent) {
    e.preventDefault();
    if (Object.keys(headerEdits).length === 0) return;
    await updateQuote.mutateAsync({ id: quoteId, ...headerEdits });
    setHeaderEdits({});
  }

  async function handleAddItem(e: React.FormEvent) {
    e.preventDefault();
    const qty = parseInt(itemForm.quantity, 10);
    const price = parseFloat(itemForm.unitPrice);
    const disc = parseFloat(itemForm.discountPercent);
    const lineTotal = (price * qty * (1 - disc / 100)).toFixed(2);
    await addItem.mutateAsync({
      description: itemForm.description,
      sku: itemForm.sku || undefined,
      quantity: qty,
      unitPrice: price.toFixed(2),
      unitCost: price.toFixed(2),
      discountPercent: disc.toFixed(2),
      lineTotal,
      sortOrder: lineItems.length,
    });
    resetItemForm();
  }

  return (
    <div className="op-page-container">
      {/* Header */}
      <div className="op-page-header" style={{ flexWrap: "wrap", gap: "var(--op-space-3)" }}>
        <div>
          <h1 className="op-page-title">Quote Builder</h1>
          <p className="op-page-subtitle">
            #{String(quotation.quoteNumber ?? quoteId)} &nbsp;·&nbsp;
            <span className={`op-badge op-badge--${quotation.status === "draft" ? "neutral" : quotation.status === "approved" || quotation.status === "accepted" ? "success" : "warning"}`}>
              {String(quotation.status ?? "draft").replace(/_/g, " ")}
            </span>
          </p>
        </div>
        <div className="op-page-actions" style={{ flexWrap: "wrap", gap: "var(--op-space-2)" }}>
          <button className="op-btn op-btn--secondary" onClick={() => navigate(`/quotations/list/${quoteId}`)}>
            View Detail
          </button>
          <button className="op-btn op-btn--secondary" onClick={() => navigate("/quotations/list")}>
            Back to List
          </button>
          {isDraft && (
            <button
              className="op-btn op-btn--secondary"
              disabled={updateQuote.isPending}
              onClick={handleSaveHeader}
            >
              {updateQuote.isPending ? "Saving…" : "Save Draft"}
            </button>
          )}
          {isDraft && (
            <button
              className="op-btn op-btn--primary"
              disabled={submitQuote.isPending}
              onClick={() => submitQuote.mutate(quoteId)}
            >
              {submitQuote.isPending ? "Submitting…" : "Submit for Approval"}
            </button>
          )}
          {canConvert && (
            <button
              className="op-btn op-btn--primary"
              disabled={converting}
              onClick={() => convertToOrder.mutate(quoteId)}
            >
              {converting ? "Converting…" : "Convert to Order"}
            </button>
          )}
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr minmax(0, 280px)", gap: "var(--op-space-6)", alignItems: "start" }}>
        {/* Left column */}
        <div>
          {/* Quote Header Fields */}
          <div className="op-section-card" style={{ marginBottom: "var(--op-space-4)" }}>
            <div className="op-section-card__header"><span className="op-section-card__title">Quote Details</span></div>
            <div className="op-section-card__body">
              <form onSubmit={handleSaveHeader} className="op-grid op-grid--2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "var(--op-space-4)" }}>
                <div>
                  <label style={{ fontSize: "0.8rem", fontWeight: 600, color: "var(--op-muted)", display: "block", marginBottom: "0.25rem" }}>Title</label>
                  <input
                    className="op-input"
                    defaultValue={String(quotation.title ?? "")}
                    onChange={e => setHeaderEdits(p => ({ ...p, title: e.target.value }))}
                    disabled={!isDraft}
                  />
                </div>
                <div>
                  <label style={{ fontSize: "0.8rem", fontWeight: 600, color: "var(--op-muted)", display: "block", marginBottom: "0.25rem" }}>Currency</label>
                  <select
                    className="op-input"
                    defaultValue={currency}
                    onChange={e => setHeaderEdits(p => ({ ...p, currency: e.target.value }))}
                    disabled={!isDraft}
                  >
                    {["USD", "EUR", "GBP", "MAD", "CAD", "AUD"].map(c => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label style={{ fontSize: "0.8rem", fontWeight: 600, color: "var(--op-muted)", display: "block", marginBottom: "0.25rem" }}>Valid Until</label>
                  <input
                    className="op-input"
                    type="date"
                    defaultValue={quotation.validUntil ? String(quotation.validUntil).slice(0, 10) : ""}
                    onChange={e => setHeaderEdits(p => ({ ...p, validUntil: e.target.value }))}
                    disabled={!isDraft}
                  />
                </div>
                <div>
                  <label style={{ fontSize: "0.8rem", fontWeight: 600, color: "var(--op-muted)", display: "block", marginBottom: "0.25rem" }}>Payment Terms</label>
                  <select
                    className="op-input"
                    defaultValue={String(quotation.paymentTerms ?? "net_30")}
                    onChange={e => setHeaderEdits(p => ({ ...p, paymentTerms: e.target.value }))}
                    disabled={!isDraft}
                  >
                    <option value="net_30">Net 30</option>
                    <option value="net_60">Net 60</option>
                    <option value="upfront">Upfront</option>
                    <option value="milestone">Milestone</option>
                  </select>
                </div>
                <div style={{ gridColumn: "1 / -1" }}>
                  <label style={{ fontSize: "0.8rem", fontWeight: 600, color: "var(--op-muted)", display: "block", marginBottom: "0.25rem" }}>Notes</label>
                  <textarea
                    className="op-input"
                    rows={3}
                    defaultValue={String(quotation.notes ?? "")}
                    onChange={e => setHeaderEdits(p => ({ ...p, notes: e.target.value }))}
                    disabled={!isDraft}
                    style={{ resize: "vertical" }}
                  />
                </div>
                {isDraft && Object.keys(headerEdits).length > 0 && (
                  <div style={{ gridColumn: "1 / -1" }}>
                    <button type="submit" className="op-btn op-btn--secondary" disabled={updateQuote.isPending}>
                      {updateQuote.isPending ? "Saving…" : "Save Changes"}
                    </button>
                  </div>
                )}
              </form>
            </div>
          </div>

          {/* Line Items Table */}
          <div className="op-section-card" style={{ marginBottom: "var(--op-space-4)" }}>
            <div className="op-section-card__header"><span className="op-section-card__title">Line Items</span></div>
            <div className="op-section-card__body" style={{ padding: 0 }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.875rem" }}>
                <thead>
                  <tr style={{ background: "var(--op-bg, var(--op-bg))" }}>
                    {["Description", "SKU", "Qty", "Unit Price", "Disc %", "Line Total", ""].map(h => (
                      <th key={h} style={{ padding: "0.5rem 0.75rem", textAlign: "left", borderBottom: "1px solid var(--op-border, var(--op-gray-200))", fontWeight: 600, fontSize: "0.75rem", color: "var(--op-muted)", textTransform: "uppercase", letterSpacing: "0.04em" }}>
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {lineItems.length === 0 ? (
                    <tr>
                      <td colSpan={7} style={{ padding: "2rem", textAlign: "center", color: "var(--op-muted)", fontSize: "0.875rem" }}>
                        No line items yet — add one below.
                      </td>
                    </tr>
                  ) : lineItems.map(item => (
                    <tr key={item.id} style={{ borderBottom: "1px solid var(--op-border, var(--op-gray-200))" }}>
                      <td style={{ padding: "0.5rem 0.75rem" }}>{item.description}</td>
                      <td style={{ padding: "0.5rem 0.75rem", color: "var(--op-muted)" }}>{(item as unknown as Record<string, unknown>)["sku"] as string ?? "—"}</td>
                      <td style={{ padding: "0.5rem 0.75rem" }}>{item.quantity}</td>
                      <td style={{ padding: "0.5rem 0.75rem" }}>{fmt(parseFloat(item.unitPrice), currency)}</td>
                      <td style={{ padding: "0.5rem 0.75rem" }}>{parseFloat(item.discountPercent ?? "0").toFixed(1)}%</td>
                      <td style={{ padding: "0.5rem 0.75rem", fontWeight: 600 }}>{fmt(parseFloat(item.lineTotal), currency)}</td>
                      <td style={{ padding: "0.5rem 0.75rem" }}>
                        {isDraft && (
                          <button
                            style={{ background: "none", border: "none", cursor: "pointer", color: "var(--op-danger)", fontSize: "1rem", padding: "0.125rem 0.25rem" }}
                            onClick={() => deleteItem.mutate(item.id)}
                            title="Remove item"
                          >
                            Remove
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Totals */}
            <div style={{ padding: "1rem 1.25rem", borderTop: "1px solid var(--op-border, var(--op-gray-200))", display: "flex", flexDirection: "column", alignItems: "flex-end", gap: "0.375rem" }}>
              {[
                { label: "Subtotal", value: subtotal },
                ...(discountAmt > 0 ? [{ label: "Discount", value: -discountAmt }] : []),
                ...(taxAmt > 0 ? [{ label: "Tax", value: taxAmt }] : []),
              ].map(row => (
                <div key={row.label} style={{ display: "flex", gap: "2rem", fontSize: "0.875rem" }}>
                  <span style={{ color: "var(--op-muted)", minWidth: "6rem", textAlign: "right" }}>{row.label}</span>
                  <span style={{ minWidth: "7rem", textAlign: "right" }}>{fmt(row.value, currency)}</span>
                </div>
              ))}
              <div style={{ display: "flex", gap: "2rem", fontSize: "1rem", fontWeight: 700, borderTop: "1px solid var(--op-border, var(--op-gray-200))", paddingTop: "0.5rem", marginTop: "0.25rem" }}>
                <span style={{ minWidth: "6rem", textAlign: "right" }}>Total</span>
                <span style={{ minWidth: "7rem", textAlign: "right" }}>{fmt(total, currency)}</span>
              </div>
            </div>
          </div>

          {/* Add Line Item */}
          {isDraft && (
            <div className="op-section-card">
              <div className="op-section-card__header"><span className="op-section-card__title">Add Line Item</span></div>
              <div className="op-section-card__body">
                <form onSubmit={handleAddItem}>
                  {/* SKU field — triggers catalog lookup on blur */}
                  <div style={{ marginBottom: "var(--op-space-3)" }}>
                    <label style={{ fontSize: "0.75rem", fontWeight: 600, color: "var(--op-muted)", display: "block", marginBottom: "0.25rem" }}>
                      SKU
                      {skuLoading && (
                        <span style={{ marginLeft: "0.5rem", fontSize: "0.7rem", color: "var(--op-muted)", fontWeight: 400 }}>
                          Looking up catalog…
                        </span>
                      )}
                    </label>
                    <input
                      className="op-input"
                      type="text"
                      placeholder="Enter SKU ID to auto-fill from catalog"
                      value={itemForm.sku}
                      onChange={e => {
                        setItemForm(p => ({ ...p, sku: e.target.value }));
                        // Clear catalog data when SKU changes
                        if (!e.target.value.trim()) {
                          setCatalogSku(null);
                          setCatalogPrice(null);
                        }
                      }}
                      onBlur={e => handleSkuLookup(e.target.value)}
                    />
                  </div>

                  {/* 26.3 — Read-only SKU name and description from catalog */}
                  {catalogSku && (
                    <div style={{
                      background: "var(--op-bg, var(--op-bg))",
                      border: "1px solid var(--op-border, var(--op-gray-200))",
                      borderRadius: "6px",
                      padding: "0.75rem 1rem",
                      marginBottom: "var(--op-space-3)",
                      display: "grid",
                      gridTemplateColumns: "1fr 1fr",
                      gap: "0.5rem",
                    }}
                    className="op-grid op-grid--2">
                      <div>
                        <span style={{ fontSize: "0.7rem", fontWeight: 600, color: "var(--op-muted)", textTransform: "uppercase", letterSpacing: "0.04em" }}>
                          Catalog Name
                        </span>
                        <p style={{ margin: "0.125rem 0 0", fontSize: "0.875rem", fontWeight: 500, color: "var(--op-text)" }}>
                          {catalogSku.name}
                        </p>
                      </div>
                      {catalogSku.description && (
                        <div>
                          <span style={{ fontSize: "0.7rem", fontWeight: 600, color: "var(--op-muted)", textTransform: "uppercase", letterSpacing: "0.04em" }}>
                            Description
                          </span>
                          <p style={{ margin: "0.125rem 0 0", fontSize: "0.875rem", color: "var(--op-muted)" }}>
                            {catalogSku.description}
                          </p>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Main fields grid */}
                  <div className="op-grid op-grid--weighted" style={{ display: "grid", gridTemplateColumns: "2fr 1fr 1fr 1fr auto", gap: "var(--op-space-3)", alignItems: "end" }}>
                    <div>
                      <label style={{ fontSize: "0.75rem", fontWeight: 600, color: "var(--op-muted)", display: "block", marginBottom: "0.25rem" }}>Description</label>
                      <input
                        className="op-input"
                        type="text"
                        required
                        value={itemForm.description}
                        onChange={e => setItemForm(p => ({ ...p, description: e.target.value }))}
                      />
                    </div>
                    <div>
                      <label style={{ fontSize: "0.75rem", fontWeight: 600, color: "var(--op-muted)", display: "block", marginBottom: "0.25rem" }}>Qty</label>
                      <input
                        className="op-input"
                        type="number"
                        min="0"
                        value={itemForm.quantity}
                        onChange={e => setItemForm(p => ({ ...p, quantity: e.target.value }))}
                      />
                    </div>
                    <div>
                      {/* 26.4 — Unit price with override indicator */}
                      <label style={{ fontSize: "0.75rem", fontWeight: 600, color: "var(--op-muted)", display: "block", marginBottom: "0.25rem" }}>
                        Unit Price
                        {isPriceOverridden && (
                          <span
                            title={`Catalog price: ${fmt(parseFloat(catalogPrice!), currency)}`}
                            style={{ marginLeft: "0.375rem", fontSize: "0.65rem", fontWeight: 400, color: "var(--op-warning)", cursor: "help" }}
                          >
                            Overridden
                          </span>
                        )}
                      </label>
                      <input
                        className="op-input"
                        type="number"
                        min="0"
                        step="0.01"
                        value={itemForm.unitPrice}
                        onChange={e => setItemForm(p => ({ ...p, unitPrice: e.target.value }))}
                        style={isPriceOverridden ? { borderColor: "var(--op-warning)" } : undefined}
                      />
                      {/* Show original catalog price when overridden */}
                      {isPriceOverridden && catalogPrice && (
                        <p style={{ margin: "0.25rem 0 0", fontSize: "0.7rem", color: "var(--op-muted)" }}>
                          Catalog:{" "}
                          <span style={{ textDecoration: "line-through" }}>
                            {fmt(parseFloat(catalogPrice), currency)}
                          </span>
                        </p>
                      )}
                      {/* Show catalog price as hint when not overridden */}
                      {catalogPrice && !isPriceOverridden && (
                        <p style={{ margin: "0.25rem 0 0", fontSize: "0.7rem", color: "var(--op-muted)" }}>
                          Catalog price: {fmt(parseFloat(catalogPrice), currency)}
                        </p>
                      )}
                    </div>
                    <div>
                      <label style={{ fontSize: "0.75rem", fontWeight: 600, color: "var(--op-muted)", display: "block", marginBottom: "0.25rem" }}>Disc %</label>
                      <input
                        className="op-input"
                        type="number"
                        min="0"
                        value={itemForm.discountPercent}
                        onChange={e => setItemForm(p => ({ ...p, discountPercent: e.target.value }))}
                      />
                    </div>
                    <div>
                      <button type="submit" className="op-btn op-btn--primary" disabled={addItem.isPending}>
                        {addItem.isPending ? "…" : "Add"}
                      </button>
                    </div>
                  </div>
                </form>
              </div>
            </div>
          )}
        </div>

        {/* Right column — CPQ Rules */}
        <div>
          <CpqRulesPanel productIds={productIds} />

          {/* Quick actions */}
          <div className="op-section-card">
            <div className="op-section-card__header"><span className="op-section-card__title">Actions</span></div>
            <div className="op-section-card__body" style={{ display: "flex", flexDirection: "column", gap: "var(--op-space-2)" }}>
              <button
                className="op-btn op-btn--secondary"
                style={{ width: "100%", justifyContent: "center" }}
                onClick={() => window.open(`/api/quotations/${quoteId}/pdf`, "_blank")}
              >
                Download PDF
              </button>
              {isDraft && (
                <button
                  className="op-btn op-btn--primary"
                  style={{ width: "100%", justifyContent: "center" }}
                  disabled={submitQuote.isPending}
                  onClick={() => submitQuote.mutate(quoteId)}
                >
                  {submitQuote.isPending ? "Submitting…" : "Submit for Approval"}
                </button>
              )}
              {canConvert && (
                <button
                  className="op-btn op-btn--primary"
                  style={{ width: "100%", justifyContent: "center" }}
                  disabled={converting}
                  onClick={() => convertToOrder.mutate(quoteId)}
                >
                  {converting ? "Converting…" : "Convert to Order"}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}