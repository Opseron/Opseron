import React, { useState, useCallback } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { useQuery, useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { useCreateQuotation, useQuoteTemplates, useTaxRates } from "../hooks";
import { simulateCpqRules, fetchCurrencies } from "../api";
import QuoteTemplateCard, { QuoteTemplate } from "../components/QuoteTemplateCard";
import { CPQRuleViolationAlert, CPQViolation } from "../components/CPQRuleViolationAlert";
import { CPQRecommendationCard, CPQRecommendation } from "../components/CPQRecommendationCard";
import api from "@shared/lib/apiClient";

// ── Types ────────────────────────────────────────────────────────────────────

interface LineItem {
  id: string;
  description: string;
  sku: string;
  qty: number;
  unitPrice: number;
  discount: number;
  productId?: string;
}

interface CatalogProduct {
  id: string;
  name: string;
  sku: string;
  basePrice: number;
  category?: string;
  description?: string;
}

interface CurrencyRate {
  code: string;
  name: string;
  symbol: string;
  rate: number;
}

const PAYMENT_TERMS = [
  { value: "net_30",    label: "Net 30" },
  { value: "net_60",    label: "Net 60" },
  { value: "upfront",   label: "Upfront" },
  { value: "milestone", label: "Milestone-based" },
];

const STEPS = ["Template", "Details", "Line Items", "Review"] as const;
type Step = typeof STEPS[number];

// ── Helpers ──────────────────────────────────────────────────────────────────

function uid() {
  return Math.random().toString(36).slice(2, 10);
}

function lineTotal(item: LineItem) {
  return item.qty * item.unitPrice * (1 - item.discount / 100);
}

function formatAmt(n: number, currency: string) {
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(n);
  } catch {
    return `${currency} ${n.toFixed(2)}`;
  }
}

// ── Step indicator ───────────────────────────────────────────────────────────

function StepBar({ current }: { current: Step }) {
  const idx = STEPS.indexOf(current);
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 0, marginBottom: "var(--op-space-6)" }}>
      {STEPS.map((s, i) => {
        const done    = i < idx;
        const active  = i === idx;
        return (
          <React.Fragment key={s}>
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "0.25rem" }}>
              <div style={{
                width: 32, height: 32, borderRadius: "50%",
                display: "flex", alignItems: "center", justifyContent: "center",
                fontWeight: 700, fontSize: "0.8rem",
                background: done ? "var(--op-accent)" : active ? "var(--op-accent)" : "var(--op-bg, var(--op-gray-100))",
                color: done || active ? "#fff" : "var(--op-muted)",
                border: active ? "2px solid var(--op-accent)" : "2px solid transparent",
                transition: "all 200ms",
              }}>
                {done ? "\u2713" : i + 1}
              </div>
              <span style={{ fontSize: "0.7rem", fontWeight: active ? 600 : 400, color: active ? "var(--op-accent)" : "var(--op-muted)", whiteSpace: "nowrap" }}>
                {s}
              </span>
            </div>
            {i < STEPS.length - 1 && (
              <div style={{ flex: 1, height: 2, background: done ? "var(--op-accent)" : "var(--op-border)", margin: "0 0.25rem", marginBottom: "1.25rem", transition: "background 200ms" }} />
            )}
          </React.Fragment>
        );
      })}
    </div>
  );
}

// ── Step 1: Template Picker ──────────────────────────────────────────────────

function normalizeTemplates(data: unknown): QuoteTemplate[] {
  if (Array.isArray(data)) return data as QuoteTemplate[];
  if (data && typeof data === "object" && "items" in data && Array.isArray((data as { items?: unknown[] }).items)) {
    return (data as { items: QuoteTemplate[] }).items;
  }
  return [];
}

function TemplateStep({
  selected,
  onSelect,
  onNext,
}: {
  selected: string | null;
  onSelect: (id: string | null) => void;
  onNext: () => void;
}) {
  const { data: templatesData, isLoading } = useQuoteTemplates();
  const templates = normalizeTemplates(templatesData);

  return (
    <div>
      <h2 style={{ fontSize: "var(--op-text-lg)", fontWeight: 600, marginBottom: "var(--op-space-2)" }}>
        Choose a Template
      </h2>
      <p style={{ color: "var(--op-muted)", fontSize: "var(--op-text-sm)", marginBottom: "var(--op-space-5)" }}>
        Pick a layout for your quote, or skip to use the default.
      </p>

      {isLoading ? (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(11rem, 1fr))", gap: "var(--op-space-4)" }}>
          {[1, 2, 3, 4].map(i => (
            <div key={i} className="op-skeleton" style={{ height: "12rem", borderRadius: "var(--op-radius-lg)" }} />
          ))}
        </div>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(11rem, 1fr))", gap: "var(--op-space-4)" }}>
          {/* No template option */}
          <div
            onClick={() => onSelect(null)}
            style={{
              cursor: "pointer",
              border: `2px solid ${selected === null ? "var(--op-accent)" : "var(--op-border)"}`,
              borderRadius: "var(--op-radius-lg)",
              padding: "var(--op-space-4)",
              display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center",
              gap: "var(--op-space-2)", minHeight: "9rem",
              background: selected === null ? "var(--op-accent-lt, var(--op-accent-lt))" : "var(--op-bg)",
              transition: "all 160ms",
            }}
          >
            <span style={{ fontWeight: 600, fontSize: "0.8rem", color: "var(--op-text)" }}>No Template</span>
            <span style={{ fontSize: "0.7rem", color: "var(--op-muted)", textAlign: "center" }}>Blank quote</span>
          </div>

          {(templates as QuoteTemplate[]).map(t => (
            <div
              key={t.id}
              style={{
                outline: selected === t.id ? `2px solid var(--op-accent)` : "2px solid transparent",
                borderRadius: "var(--op-radius-lg)",
                transition: "outline 160ms",
              }}
            >
              <QuoteTemplateCard
                template={t}
                onSelect={() => onSelect(t.id)}
              />
            </div>
          ))}
        </div>
      )}

      <div style={{ display: "flex", justifyContent: "flex-end", marginTop: "var(--op-space-6)" }}>
        <button className="op-btn op-btn--primary" onClick={onNext}>
          Next: Details →
        </button>
      </div>
    </div>
  );
}

// ── Step 2: Details ──────────────────────────────────────────────────────────

interface DetailsForm {
  title: string;
  accountName: string;
  contactName: string;
  opportunityName: string;
  expiryDate: string;
  paymentTerms: string;
  currency: string;
  notes: string;
}

function DetailsStep({
  form,
  onChange,
  onBack,
  onNext,
}: {
  form: DetailsForm;
  onChange: (patch: Partial<DetailsForm>) => void;
  onBack: () => void;
  onNext: () => void;
}) {
  const { data: currencies = [], isLoading: loadingCurrencies } = useQuery<CurrencyRate[]>({
    queryKey: ["currencies"],
    queryFn: () => fetchCurrencies(),
    staleTime: 5 * 60 * 1000,
  });

  const canProceed = form.title.trim() && form.accountName.trim();

  return (
    <div>
      <h2 style={{ fontSize: "var(--op-text-lg)", fontWeight: 600, marginBottom: "var(--op-space-2)" }}>
        Quote Details
      </h2>
      <p style={{ color: "var(--op-muted)", fontSize: "var(--op-text-sm)", marginBottom: "var(--op-space-5)" }}>
        Fill in the header information for this quote.
      </p>

      <div className="op-grid op-grid--2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "var(--op-space-4)" }}>
        <div style={{ gridColumn: "1 / -1" }}>
          <label className="op-input__label">Quote Title *</label>
          <input
            className="op-input"
            placeholder="e.g. Enterprise License Proposal"
            value={form.title}
            onChange={e => onChange({ title: e.target.value })}
            required
          />
        </div>

        <div>
          <label className="op-input__label">Account / Company *</label>
          <input
            className="op-input"
            placeholder="Account name"
            value={form.accountName}
            onChange={e => onChange({ accountName: e.target.value })}
            required
          />
        </div>

        <div>
          <label className="op-input__label">Contact Name</label>
          <input
            className="op-input"
            placeholder="Primary contact"
            value={form.contactName}
            onChange={e => onChange({ contactName: e.target.value })}
          />
        </div>

        <div>
          <label className="op-input__label">Opportunity</label>
          <input
            className="op-input"
            placeholder="Linked opportunity (optional)"
            value={form.opportunityName}
            onChange={e => onChange({ opportunityName: e.target.value })}
          />
        </div>

        <div>
          <label className="op-input__label">Expiry Date</label>
          <input
            className="op-input"
            type="date"
            value={form.expiryDate}
            onChange={e => onChange({ expiryDate: e.target.value })}
          />
        </div>

        <div>
          <label className="op-input__label">Payment Terms</label>
          <select
            className="op-input"
            value={form.paymentTerms}
            onChange={e => onChange({ paymentTerms: e.target.value })}
          >
            {PAYMENT_TERMS.map(pt => (
              <option key={pt.value} value={pt.value}>{pt.label}</option>
            ))}
          </select>
        </div>

        <div>
          <label className="op-input__label">Currency</label>
          <select
            className="op-input"
            value={form.currency}
            onChange={e => onChange({ currency: e.target.value })}
            disabled={loadingCurrencies}
          >
            {loadingCurrencies ? (
              <option value="USD">USD</option>
            ) : (
              (currencies as CurrencyRate[]).map(c => (
                <option key={c.code} value={c.code}>
                  {c.symbol} {c.code} — {c.name}
                </option>
              ))
            )}
          </select>
        </div>

        <div style={{ gridColumn: "1 / -1" }}>
          <label className="op-input__label">Internal Notes</label>
          <textarea
            className="op-input"
            rows={3}
            placeholder="Any internal notes for this quote…"
            value={form.notes}
            onChange={e => onChange({ notes: e.target.value })}
            style={{ resize: "vertical" }}
          />
        </div>
      </div>

      <div style={{ display: "flex", justifyContent: "space-between", marginTop: "var(--op-space-6)" }}>
        <button className="op-btn op-btn--secondary" onClick={onBack}>← Back</button>
        <button className="op-btn op-btn--primary" onClick={onNext} disabled={!canProceed}>
          Next: Line Items →
        </button>
      </div>
    </div>
  );
}

// ── Product Catalog Search ───────────────────────────────────────────────────

function ProductCatalogSearch({ onAdd }: { onAdd: (p: CatalogProduct) => void }) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);

  const { data: results = [], isFetching } = useQuery<CatalogProduct[]>({
    queryKey: ["catalog-search", query],
    queryFn: () =>
      query.trim().length >= 2
        ? api.get(`/api/catalog/products?search=${encodeURIComponent(query)}&limit=10`).then(r => r.data)
        : Promise.resolve([]),
    enabled: query.trim().length >= 2,
    staleTime: 30_000,
  });

  return (
    <div style={{ position: "relative" }}>
      <div style={{ display: "flex", gap: "var(--op-space-2)" }}>
        <input
          className="op-input"
          placeholder="Search product catalog…"
          value={query}
          onChange={e => { setQuery(e.target.value); setOpen(true); }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 200)}
          style={{ flex: 1 }}
        />
        {isFetching && (
          <span style={{ alignSelf: "center", fontSize: "0.75rem", color: "var(--op-muted)" }}>Searching…</span>
        )}
      </div>

      {open && results.length > 0 && (
        <div style={{
          position: "absolute", top: "calc(100% + 4px)", left: 0, right: 0, zIndex: 50,
          background: "var(--op-bg)", border: "1px solid var(--op-border)",
          borderRadius: "var(--op-radius-lg)", boxShadow: "var(--op-shadow-md)",
          maxHeight: "16rem", overflowY: "auto",
        }}>
          {(results as CatalogProduct[]).map(p => (
            <div
              key={p.id}
              style={{
                padding: "0.6rem 1rem", cursor: "pointer",
                borderBottom: "1px solid var(--op-border)",
                display: "flex", justifyContent: "space-between", alignItems: "center",
                gap: "var(--op-space-3)",
              }}
              onMouseDown={() => { onAdd(p); setQuery(""); setOpen(false); }}
            >
              <div>
                <div style={{ fontWeight: 600, fontSize: "0.85rem" }}>{p.name}</div>
                <div style={{ fontSize: "0.75rem", color: "var(--op-muted)" }}>
                  {p.sku && <span>SKU: {p.sku}</span>}
                  {p.category && <span style={{ marginLeft: "0.5rem" }}>· {p.category}</span>}
                </div>
              </div>
              <span style={{ fontWeight: 600, fontSize: "0.85rem", color: "var(--op-accent)", whiteSpace: "nowrap" }}>
                ${Number(p.basePrice ?? 0).toFixed(2)}
              </span>
            </div>
          ))}
        </div>
      )}

      {open && query.trim().length >= 2 && !isFetching && results.length === 0 && (
        <div style={{
          position: "absolute", top: "calc(100% + 4px)", left: 0, right: 0, zIndex: 50,
          background: "var(--op-bg)", border: "1px solid var(--op-border)",
          borderRadius: "var(--op-radius-lg)", padding: "0.75rem 1rem",
          fontSize: "0.8rem", color: "var(--op-muted)",
        }}>
          No products found for &quot;{query}&quot;
        </div>
      )}
    </div>
  );
}

// ── Step 3: Line Items + CPQ ─────────────────────────────────────────────────

function LineItemsStep({
  items,
  currency,
  onAddItem,
  onUpdateItem,
  onRemoveItem,
  violations,
  recommendations,
  onValidate,
  validating,
  onBack,
  onNext,
}: {
  items: LineItem[];
  currency: string;
  onAddItem: (item: LineItem) => void;
  onUpdateItem: (id: string, patch: Partial<LineItem>) => void;
  onRemoveItem: (id: string) => void;
  violations: CPQViolation[];
  recommendations: CPQRecommendation[];
  onValidate: () => void;
  validating: boolean;
  onBack: () => void;
  onNext: () => void;
}) {
  const [newItem, setNewItem] = useState<Omit<LineItem, "id">>({
    description: "", sku: "", qty: 1, unitPrice: 0, discount: 0,
  });

  function handleAddManual(e: React.FormEvent) {
    e.preventDefault();
    if (!newItem.description.trim()) return;
    onAddItem({ ...newItem, id: uid() });
    setNewItem({ description: "", sku: "", qty: 1, unitPrice: 0, discount: 0 });
  }

  function handleAddFromCatalog(p: CatalogProduct) {
    onAddItem({
      id: uid(),
      description: p.name,
      sku: p.sku,
      qty: 1,
      unitPrice: p.basePrice,
      discount: 0,
      productId: p.id,
    });
    toast.success(`Added "${p.name}" from catalog`);
  }

  const subtotal = items.reduce((s, i) => s + lineTotal(i), 0);
  const hasErrors = violations.some(v => !v.severity || v.severity === "error");

  return (
    <div>
      <h2 style={{ fontSize: "var(--op-text-lg)", fontWeight: 600, marginBottom: "var(--op-space-2)" }}>
        Line Items
      </h2>
      <p style={{ color: "var(--op-muted)", fontSize: "var(--op-text-sm)", marginBottom: "var(--op-space-4)" }}>
        Add products from the catalog or enter items manually.
      </p>

      {/* CPQ violations */}
      {violations.length > 0 && (
        <div style={{ marginBottom: "var(--op-space-4)" }}>
          <CPQRuleViolationAlert violations={violations} />
        </div>
      )}

      {/* CPQ recommendations */}
      {recommendations.length > 0 && (
        <div style={{ display: "flex", flexDirection: "column", gap: "var(--op-space-2)", marginBottom: "var(--op-space-4)" }}>
          {recommendations.map((rec, i) => (
            <CPQRecommendationCard
              key={i}
              rec={{ ...rec, currency }}
              onApply={r => {
                if (r.productId) {
                  onAddItem({ id: uid(), description: r.productName ?? r.description ?? "", sku: "", qty: 1, unitPrice: r.priceImpact ?? 0, discount: 0, productId: r.productId });
                }
              }}
            />
          ))}
        </div>
      )}

      {/* Catalog search */}
      <div className="op-section-card" style={{ marginBottom: "var(--op-space-4)" }}>
        <div className="op-section-card__header">
          <span className="op-section-card__title" style={{ fontSize: "0.875rem" }}>Search Product Catalog</span>
        </div>
        <div className="op-section-card__body">
          <ProductCatalogSearch onAdd={handleAddFromCatalog} />
        </div>
      </div>

      {/* Line items table */}
      <div className="op-section-card" style={{ marginBottom: "var(--op-space-4)" }}>
        <div className="op-section-card__header">
          <span className="op-section-card__title" style={{ fontSize: "0.875rem" }}>Items ({items.length})</span>
          <button
            className="op-btn op-btn--sm op-btn--secondary"
            onClick={onValidate}
            disabled={validating || items.length === 0}
            style={{ marginLeft: "auto", fontSize: "0.75rem" }}
          >
            {validating ? "Validating…" : "Validate CPQ rules"}
          </button>
        </div>
        <div className="op-section-card__body" style={{ padding: 0 }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.8rem" }}>
            <thead>
              <tr style={{ background: "var(--op-bg, var(--op-bg))" }}>
                {["Description", "SKU", "Qty", "Unit Price", "Disc %", "Total", ""].map(h => (
                  <th key={h} style={{ padding: "0.5rem 0.75rem", textAlign: "left", borderBottom: "1px solid var(--op-border)", fontWeight: 600 }}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {items.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ padding: "var(--op-space-6)", textAlign: "center", color: "var(--op-muted)", fontSize: "0.8rem" }}>
                    No items yet — search the catalog or add manually below.
                  </td>
                </tr>
              ) : (
                items.map(item => (
                  <tr key={item.id} style={{ borderBottom: "1px solid var(--op-border)" }}>
                    <td style={{ padding: "0.4rem 0.75rem" }}>
                      <input
                        className="op-input"
                        style={{ fontSize: "0.8rem", padding: "0.2rem 0.4rem" }}
                        value={item.description}
                        onChange={e => onUpdateItem(item.id, { description: e.target.value })}
                      />
                    </td>
                    <td style={{ padding: "0.4rem 0.75rem" }}>
                      <input
                        className="op-input"
                        style={{ fontSize: "0.8rem", padding: "0.2rem 0.4rem", width: "6rem" }}
                        value={item.sku}
                        onChange={e => onUpdateItem(item.id, { sku: e.target.value })}
                      />
                    </td>
                    <td style={{ padding: "0.4rem 0.75rem" }}>
                      <input
                        className="op-input"
                        type="number" min="1"
                        style={{ fontSize: "0.8rem", padding: "0.2rem 0.4rem", width: "4rem" }}
                        value={item.qty}
                        onChange={e => onUpdateItem(item.id, { qty: Number(e.target.value) })}
                      />
                    </td>
                    <td style={{ padding: "0.4rem 0.75rem" }}>
                      <input
                        className="op-input"
                        type="number" min="0"
                        style={{ fontSize: "0.8rem", padding: "0.2rem 0.4rem", width: "6rem" }}
                        value={item.unitPrice}
                        onChange={e => onUpdateItem(item.id, { unitPrice: Number(e.target.value) })}
                      />
                    </td>
                    <td style={{ padding: "0.4rem 0.75rem" }}>
                      <input
                        className="op-input"
                        type="number" min="0" max="100"
                        style={{ fontSize: "0.8rem", padding: "0.2rem 0.4rem", width: "4rem" }}
                        value={item.discount}
                        onChange={e => onUpdateItem(item.id, { discount: Number(e.target.value) })}
                      />
                    </td>
                    <td style={{ padding: "0.4rem 0.75rem", fontWeight: 600 }}>
                      {formatAmt(lineTotal(item), currency)}
                    </td>
                    <td style={{ padding: "0.4rem 0.75rem" }}>
                      <button
                        className="op-btn op-btn--destructive"
                        style={{ fontSize: "0.7rem", padding: "0.2rem 0.4rem" }}
                        onClick={() => onRemoveItem(item.id)}
                      >
                        Remove
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        {items.length > 0 && (
          <div className="op-section-card__footer" style={{ justifyContent: "flex-end" }}>
            <span style={{ fontWeight: 700, fontSize: "0.9rem" }}>
              Subtotal: {formatAmt(subtotal, currency)}
            </span>
          </div>
        )}
      </div>

      {/* Manual add form */}
      <div className="op-section-card" style={{ marginBottom: "var(--op-space-4)" }}>
        <div className="op-section-card__header">
          <span className="op-section-card__title" style={{ fontSize: "0.875rem" }}>Add Item Manually</span>
        </div>
        <div className="op-section-card__body">
          <form
            onSubmit={handleAddManual}
            className="op-grid op-grid--weighted"
            style={{ display: "grid", gridTemplateColumns: "2fr 1fr 1fr 1fr 1fr auto", gap: "var(--op-space-2)", alignItems: "end" }}
          >
            <div>
              <label className="op-input__label" style={{ fontSize: "0.75rem" }}>Description *</label>
              <input className="op-input" value={newItem.description} onChange={e => setNewItem(p => ({ ...p, description: e.target.value }))} required />
            </div>
            <div>
              <label className="op-input__label" style={{ fontSize: "0.75rem" }}>SKU</label>
              <input className="op-input" value={newItem.sku} onChange={e => setNewItem(p => ({ ...p, sku: e.target.value }))} />
            </div>
            <div>
              <label className="op-input__label" style={{ fontSize: "0.75rem" }}>Qty</label>
              <input className="op-input" type="number" min="1" value={newItem.qty} onChange={e => setNewItem(p => ({ ...p, qty: Number(e.target.value) }))} />
            </div>
            <div>
              <label className="op-input__label" style={{ fontSize: "0.75rem" }}>Unit Price</label>
              <input className="op-input" type="number" min="0" value={newItem.unitPrice} onChange={e => setNewItem(p => ({ ...p, unitPrice: Number(e.target.value) }))} />
            </div>
            <div>
              <label className="op-input__label" style={{ fontSize: "0.75rem" }}>Disc %</label>
              <input className="op-input" type="number" min="0" max="100" value={newItem.discount} onChange={e => setNewItem(p => ({ ...p, discount: Number(e.target.value) }))} />
            </div>
            <button type="submit" className="op-btn op-btn--primary" style={{ fontSize: "0.8rem" }}>Add</button>
          </form>
        </div>
      </div>

      <div style={{ display: "flex", justifyContent: "space-between", marginTop: "var(--op-space-4)" }}>
        <button className="op-btn op-btn--secondary" onClick={onBack}>← Back</button>
        <button className="op-btn op-btn--primary" onClick={onNext} disabled={items.length === 0 || hasErrors}>
          Next: Review →
        </button>
      </div>
    </div>
  );
}

// ── Step 4: Review ───────────────────────────────────────────────────────────

function ReviewStep({
  templateId,
  details,
  items,
  currency,
  onBack,
  onSubmit,
  submitting,
}: {
  templateId: string | null;
  details: DetailsForm;
  items: LineItem[];
  currency: string;
  onBack: () => void;
  onSubmit: () => void;
  submitting: boolean;
}) {
  const { t: _t } = useTranslation("quotations");
  const { data: templates = [] } = useQuoteTemplates();
  const { data: taxRates = [] } = useTaxRates();

  const [taxRateId, setTaxRateId] = useState("");

  const selectedTemplate = (templates as QuoteTemplate[]).find(t => t.id === templateId);
  const subtotal = items.reduce((s, i) => s + lineTotal(i), 0);
  const selectedTax = (taxRates as { id: string; name: string; rate: number | string }[]).find(t => t.id === taxRateId);
  const taxAmount = selectedTax ? subtotal * parseFloat(String(selectedTax.rate ?? 0)) : 0;
  const total = subtotal + taxAmount;

  const paymentLabel = PAYMENT_TERMS.find(p => p.value === details.paymentTerms)?.label ?? details.paymentTerms;

  return (
    <div>
      <h2 style={{ fontSize: "var(--op-text-lg)", fontWeight: 600, marginBottom: "var(--op-space-2)" }}>
        Review & Create
      </h2>
      <p style={{ color: "var(--op-muted)", fontSize: "var(--op-text-sm)", marginBottom: "var(--op-space-5)" }}>
        Confirm everything looks right before creating the quote.
      </p>

      <div className="op-grid op-grid--2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "var(--op-space-4)", marginBottom: "var(--op-space-4)" }}>
        {/* Quote info */}
        <div className="op-section-card">
          <div className="op-section-card__header"><span className="op-section-card__title" style={{ fontSize: "0.875rem" }}>Quote Info</span></div>
          <div className="op-section-card__body" style={{ display: "flex", flexDirection: "column", gap: "0.5rem", fontSize: "0.85rem" }}>
            <Row label="Title" value={details.title} />
            <Row label="Account" value={details.accountName} />
            {details.contactName && <Row label="Contact" value={details.contactName} />}
            {details.opportunityName && <Row label="Opportunity" value={details.opportunityName} />}
            {details.expiryDate && <Row label="Expires" value={details.expiryDate} />}
            <Row label="Payment Terms" value={paymentLabel} />
            <Row label="Currency" value={currency} />
            {selectedTemplate && <Row label="Template" value={selectedTemplate.name} />}
          </div>
        </div>

        {/* Totals */}
        <div className="op-section-card">
          <div className="op-section-card__header"><span className="op-section-card__title" style={{ fontSize: "0.875rem" }}>Totals</span></div>
          <div className="op-section-card__body" style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.85rem" }}>
              <span className="text-muted">Subtotal</span>
              <span style={{ fontWeight: 600 }}>{formatAmt(subtotal, currency)}</span>
            </div>

            {/* Tax rate selector */}
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: "0.85rem" }}>
              <span className="text-muted">Tax Rate</span>
              <select
                className="op-input"
                style={{ fontSize: "0.8rem", padding: "0.2rem 0.4rem", width: "10rem" }}
                value={taxRateId}
                onChange={e => setTaxRateId(e.target.value)}
              >
                <option value="">No tax</option>
                {(taxRates as { id: string; name: string; rate: number | string }[]).map(t => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({(parseFloat(String(t.rate ?? 0)) * 100).toFixed(1)}%)
                  </option>
                ))}
              </select>
            </div>

            {taxAmount > 0 && (
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.85rem" }}>
                <span className="text-muted">Tax</span>
                <span>{formatAmt(taxAmount, currency)}</span>
              </div>
            )}

            <div style={{ display: "flex", justifyContent: "space-between", fontSize: "1rem", fontWeight: 700, borderTop: "1px solid var(--op-border)", paddingTop: "0.5rem", marginTop: "0.25rem" }}>
              <span>Total</span>
              <span>{formatAmt(total, currency)}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Line items summary */}
      <div className="op-section-card" style={{ marginBottom: "var(--op-space-4)" }}>
        <div className="op-section-card__header"><span className="op-section-card__title" style={{ fontSize: "0.875rem" }}>Line Items ({items.length})</span></div>
        <div className="op-section-card__body" style={{ padding: 0 }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.8rem" }}>
            <thead>
              <tr style={{ background: "var(--op-bg, var(--op-bg))" }}>
                {["Description", "SKU", "Qty", "Unit Price", "Disc", "Total"].map(h => (
                  <th key={h} style={{ padding: "0.5rem 0.75rem", textAlign: "left", borderBottom: "1px solid var(--op-border)", fontWeight: 600 }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {items.map(item => (
                <tr key={item.id} style={{ borderBottom: "1px solid var(--op-border)" }}>
                  <td style={{ padding: "0.4rem 0.75rem" }}>{item.description}</td>
                  <td style={{ padding: "0.4rem 0.75rem", color: "var(--op-muted)" }}>{item.sku || "—"}</td>
                  <td style={{ padding: "0.4rem 0.75rem" }}>{item.qty}</td>
                  <td style={{ padding: "0.4rem 0.75rem" }}>{formatAmt(item.unitPrice, currency)}</td>
                  <td style={{ padding: "0.4rem 0.75rem" }}>{item.discount > 0 ? `${item.discount}%` : "—"}</td>
                  <td style={{ padding: "0.4rem 0.75rem", fontWeight: 600 }}>{formatAmt(lineTotal(item), currency)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {details.notes && (
        <div className="op-section-card" style={{ marginBottom: "var(--op-space-4)" }}>
          <div className="op-section-card__header"><span className="op-section-card__title" style={{ fontSize: "0.875rem" }}>Notes</span></div>
          <div className="op-section-card__body" style={{ fontSize: "0.85rem", color: "var(--op-muted)" }}>{details.notes}</div>
        </div>
      )}

      <div style={{ display: "flex", justifyContent: "space-between", marginTop: "var(--op-space-4)" }}>
        <button className="op-btn op-btn--secondary" onClick={onBack}>{_t("actions.back", "← Back")}</button>
        <button className="op-btn op-btn--primary" onClick={onSubmit} disabled={submitting}>
          {submitting ? _t("quotations.creating", "Creating…") : _t("quotations.createQuote", "Create quote")}
        </button>
      </div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", gap: "var(--op-space-2)" }}>
      <span style={{ color: "var(--op-muted)" }}>{label}</span>
      <span style={{ fontWeight: 500, textAlign: "right" }}>{value}</span>
    </div>
  );
}

// ── Main Page ────────────────────────────────────────────────────────────────

export default function CreateQuotation() {
  const { t: _t } = useTranslation("quotations");
  const navigate = useNavigate();
  const createQuotation = useCreateQuotation();

  // Wizard state
  const [step, setStep] = useState<Step>("Template");
  const [templateId, setTemplateId] = useState<string | null>(null);
  const [details, setDetails] = useState<DetailsForm>({
    title: "",
    accountName: "",
    contactName: "",
    opportunityName: "",
    expiryDate: "",
    paymentTerms: "net_30",
    currency: "USD",
    notes: "",
  });
  const [items, setItems] = useState<LineItem[]>([]);
  const [violations, setViolations] = useState<CPQViolation[]>([]);
  const [recommendations, setRecommendations] = useState<CPQRecommendation[]>([]);

  // CPQ validation
  const validateCpq = useMutation({
    mutationFn: () =>
      simulateCpqRules({
        lineItems: items.map(i => ({
          productId: i.productId,
          description: i.description,
          sku: i.sku,
          qty: i.qty,
          unitPrice: i.unitPrice,
          discount: i.discount,
        })),
        productConfig: {},
      }),
    onSuccess: (result: { violations?: CPQViolation[]; recommendations?: CPQRecommendation[] }) => {
      setViolations(result.violations ?? []);
      setRecommendations(result.recommendations ?? []);
      if ((result.violations ?? []).length === 0) {
        toast.success("No CPQ rule violations found");
      } else {
        toast.warning(`${result.violations!.length} CPQ rule violation(s) found`);
      }
    },
    onError: () => toast.error("CPQ validation failed"),
  });

  // Item handlers
  const addItem = useCallback((item: LineItem) => {
    setItems(prev => [...prev, item]);
    // Clear stale violations when items change
    setViolations([]);
    setRecommendations([]);
  }, []);

  const updateItem = useCallback((id: string, patch: Partial<LineItem>) => {
    setItems(prev => prev.map(i => i.id === id ? { ...i, ...patch } : i));
    setViolations([]);
    setRecommendations([]);
  }, []);

  const removeItem = useCallback((id: string) => {
    setItems(prev => prev.filter(i => i.id !== id));
    setViolations([]);
    setRecommendations([]);
  }, []);

  // Submit
  async function handleCreate() {
    const payload: Record<string, unknown> = {
      title: details.title,
      accountName: details.accountName,
      contactName: details.contactName || undefined,
      opportunityName: details.opportunityName || undefined,
      expiryDate: details.expiryDate || undefined,
      paymentTerms: details.paymentTerms,
      currency: details.currency,
      notes: details.notes || undefined,
      templateId: templateId ?? undefined,
      items: items.map(({ id: _id, ...rest }) => rest),
    };

    try {
      const result = await createQuotation.mutateAsync(payload) as { quotation?: { id?: string }; id?: string } | undefined;
      const newId: string = result?.quotation?.id ?? result?.id ?? "";
      if (newId) {
        navigate(`/quotations/list/${newId}`);
      } else {
        navigate("/quotations/list");
      }
    } catch {
      // error toast handled by hook
    }
  }

  return (
    <div className="op-page-container" style={{ maxWidth: "56rem", margin: "0 auto" }}>
      {/* Header */}
      <div className="op-page-header" style={{ marginBottom: "var(--op-space-4)" }}>
        <h1 className="op-page-title">New Quote</h1>
        <button className="op-btn op-btn--secondary" onClick={() => navigate("/quotations/list")}>
          Cancel
        </button>
      </div>

      {/* Step bar */}
      <StepBar current={step} />

      {/* Step content */}
      <div className="op-section-card">
        <div className="op-section-card__body" style={{ padding: "var(--op-space-6)" }}>
          {step === "Template" && (
            <TemplateStep
              selected={templateId}
              onSelect={setTemplateId}
              onNext={() => setStep("Details")}
            />
          )}

          {step === "Details" && (
            <DetailsStep
              form={details}
              onChange={patch => setDetails(prev => ({ ...prev, ...patch }))}
              onBack={() => setStep("Template")}
              onNext={() => setStep("Line Items")}
            />
          )}

          {step === "Line Items" && (
            <LineItemsStep
              items={items}
              currency={details.currency}
              onAddItem={addItem}
              onUpdateItem={updateItem}
              onRemoveItem={removeItem}
              violations={violations}
              recommendations={recommendations}
              onValidate={() => validateCpq.mutate()}
              validating={validateCpq.isPending}
              onBack={() => setStep("Details")}
              onNext={() => setStep("Review")}
            />
          )}

          {step === "Review" && (
            <ReviewStep
              templateId={templateId}
              details={details}
              items={items}
              currency={details.currency}
              onBack={() => setStep("Line Items")}
              onSubmit={handleCreate}
              submitting={createQuotation.isPending}
            />
          )}
        </div>
      </div>
    </div>
  );
}
