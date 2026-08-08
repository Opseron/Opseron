import { customFetch } from "@workspace/api-client-react";
import { useTranslation } from "react-i18next";
import React, { useState, useEffect } from "react";
import { X } from "lucide-react";

export interface VariantAttribute {
  key: string;
  value: string;
}

export interface VariantFormData {
  skuCode: string;
  stockStatus: "in_stock" | "out_of_stock" | "discontinued" | "backordered";
  variantAttributes: Record<string, unknown>;
}

interface VariantFormProps {
  productId: string;
  variant?: {
    id: string;
    skuCode: string;
    stockStatus: string;
    variantAttributes?: Record<string, unknown>;
  } | null;
  onClose: () => void;
  onSaved: () => void;
}

const EMPTY_FORM: VariantFormData = {
  skuCode: "",
  stockStatus: "in_stock",
  variantAttributes: {},
};

export default function VariantForm({ productId, variant, onClose, onSaved }: VariantFormProps) {
  const { t } = useTranslation();
  const isEdit = !!variant;
  const [form, setForm] = useState<VariantFormData>(EMPTY_FORM);
  const [attrs, setAttrs] = useState<VariantAttribute[]>([{ key: "", value: "" }]);
  const [attrErrors, setAttrErrors] = useState<Record<number, string>>({});
  const [saving, setSaving] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  useEffect(() => {
    if (variant) {
      const existingAttrs = variant.variantAttributes
        ? Object.entries(variant.variantAttributes).map(([key, value]) => ({
            key,
            value: String(value ?? ""),
          }))
        : [];
      setAttrs(existingAttrs.length ? existingAttrs : [{ key: "", value: "" }]);
      setForm({
        skuCode: variant.skuCode,
        stockStatus: variant.stockStatus as VariantFormData["stockStatus"],
        variantAttributes: variant.variantAttributes ?? {},
      });
    }
  }, [variant]);

  function addAttr() {
    setAttrs((prev) => [...prev, { key: "", value: "" }]);
  }

  function removeAttr(index: number) {
    setAttrs((prev) => prev.filter((_, i) => i !== index));
    setAttrErrors((prev) => {
      const next = { ...prev };
      delete next[index];
      return next;
    });
  }

  function updateAttr(index: number, field: "key" | "value", val: string) {
    setAttrs((prev) => prev.map((a, i) => (i === index ? { ...a, [field]: val } : a)));
    if (attrErrors[index]) {
      setAttrErrors((prev) => { const n = { ...prev }; delete n[index]; return n; });
    }
  }

  function validate(): boolean {
    const errors: Record<number, string> = {};
    attrs.forEach((attr, i) => {
      if (attr.key.trim() && !attr.value.trim()) {
        errors[i] = `Value for "${attr.key}" is required`;
      }
      if (!attr.key.trim() && attr.value.trim()) {
        errors[i] = "Attribute key is required";
      }
    });
    setAttrErrors(errors);
    return Object.keys(errors).length === 0;
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!validate()) return;

    const variantAttributes: Record<string, unknown> = {};
    attrs.forEach(({ key, value }) => {
      if (key.trim()) variantAttributes[key.trim()] = value;
    });

    const body = { ...form, variantAttributes };
    setSaving(true);
    setServerError(null);

    try {
      const url = isEdit
        ? `/api/catalog/products/${productId}/variants/${variant!.id}`
        : `/api/catalog/products/${productId}/variants`;
      const method = isEdit ? "PUT" : "POST";

      await customFetch(url, { method, body: JSON.stringify(body) });
      onSaved();
    } catch (err) {
      setServerError((err as Error).message ?? "Request failed — please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isEdit ? "Edit variant" : "Add variant"}
      style={{
        position: "fixed", inset: 0, zIndex: 50,
        display: "flex", alignItems: "center", justifyContent: "center",
        background: "rgba(0,0,0,0.4)",
      }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div
        className="op-section-card"
        style={{ width: "100%", maxWidth: "520px", maxHeight: "90vh", overflowY: "auto", margin: "1rem" }}
      >
        <div className="op-page-header" style={{ marginBottom: "1rem" }}>
          <h2 className="op-section-card__title">{isEdit ? t('catalog.variantForm.editTitle', 'Edit Variant') : t('catalog.variantForm.addTitle', 'Add Variant')}</h2>
          <button className="op-btn op-btn--ghost op-btn--sm" onClick={onClose} aria-label="Close"><X size={14} /></button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="op-form-group">
            <label className="op-form-label" htmlFor="vf-sku-code">{t('catalog.variantForm.skuCode', 'SKU Code')}</label>
            <input
              id="vf-sku-code"
              className="op-input"
              value={form.skuCode}
              onChange={(e) => setForm((f) => ({ ...f, skuCode: e.target.value }))}
              required
            />
          </div>

          <div className="op-form-group">
            <label className="op-form-label" htmlFor="vf-stock-status">{t('catalog.variantForm.stockStatus', 'Stock Status')}</label>
            <select
              id="vf-stock-status"
              className="op-input"
              value={form.stockStatus}
              onChange={(e) => setForm((f) => ({ ...f, stockStatus: e.target.value as VariantFormData["stockStatus"] }))}
            >
              <option value="in_stock">{t('catalog.stockStatus.inStock', 'In Stock')}</option>
              <option value="out_of_stock">{t('catalog.stockStatus.outOfStock', 'Out of Stock')}</option>
              <option value="backordered">{t('catalog.stockStatus.backordered', 'Backordered')}</option>
              <option value="discontinued">{t('catalog.status.discontinued', 'Discontinued')}</option>
            </select>
          </div>

          <div className="op-form-group">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.5rem" }}>
              <label className="op-form-label" style={{ margin: 0 }}>{t('catalog.variantForm.attributes', 'Attributes')}</label>
              <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={addAttr}>{t('catalog.variantForm.addAttr', '+ Add')}</button>
            </div>
            {attrs.map((attr, i) => (
              <div key={i} style={{ display: "flex", gap: "0.5rem", marginBottom: "0.5rem", alignItems: "flex-start" }}>
                <div style={{ flex: 1 }}>
                  <input
                    className="op-input"
                    placeholder="Key"
                    value={attr.key}
                    onChange={(e) => updateAttr(i, "key", e.target.value)}
                    aria-label={`Attribute ${i + 1} key`}
                  />
                </div>
                <div style={{ flex: 1 }}>
                  <input
                    className={`op-input${attrErrors[i] ? " input-error" : ""}`}
                    placeholder="Value"
                    value={attr.value}
                    onChange={(e) => updateAttr(i, "value", e.target.value)}
                    aria-label={`Attribute ${i + 1} value`}
                    aria-describedby={attrErrors[i] ? `attr-err-${i}` : undefined}
                  />
                  {attrErrors[i] && (
                    <span id={`attr-err-${i}`} className="op-form-error" role="alert">{attrErrors[i]}</span>
                  )}
                </div>
                <button
                  type="button"
                  className="op-btn op-btn--ghost op-btn--sm"
                  onClick={() => removeAttr(i)}
                  aria-label={`Remove attribute ${i + 1}`}
                  style={{ marginTop: "2px" }}
                >
                  <X size={14} />
                </button>
              </div>
            ))}
          </div>

          {serverError && (
            <div className="op-alert op-alert--danger" role="alert" style={{ marginBottom: "1rem" }}>
              {serverError}
            </div>
          )}

          <div className="op-form-actions">
            <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={saving}>
              {saving ? t('catalog.variantForm.saving', 'Saving…') : isEdit ? t('catalog.variantForm.saveChanges', 'Save Changes') : t('catalog.variantForm.addVariant', 'Add Variant')}
            </button>
            <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={onClose}>{t('catalog.variantForm.cancel', 'Cancel')}</button>
          </div>
        </form>
      </div>
    </div>
  );
}

