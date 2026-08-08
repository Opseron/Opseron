import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import {
  useListPricingTiers,
  getListPricingTiersQueryKey,
  useCreatePricingTier,
} from "@workspace/api-client-react";
import type { PricingTier } from "@workspace/api-client-react";
import { DataTable } from "@shared/components/data/DataTable";
import type { Column } from "@shared/components/data/DataTable";

const TIER_BADGE: Record<string, string> = {
  list:          "op-badge--neutral",
  partner:       "op-badge--info",
  distributor:   "op-badge--warning",
  end_customer:  "op-badge--success",
};

const EMPTY_FORM = {
  skuId: "",
  tierName: "list" as PricingTier["tierName"],
  unitPrice: "",
  currency: "USD",
  effectiveFrom: "",
  effectiveTo: "",
};

export default function PricingTiers() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { data: tiers, isLoading } = useListPricingTiers();
  const createTier = useCreatePricingTier({
    mutation: { onSuccess: () => qc.invalidateQueries({ queryKey: getListPricingTiersQueryKey() }) },
  });

  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);

  const columns: Column<PricingTier>[] = [
    { key: "skuId",     header: "SKU ID" },
    {
      key: "tierName",
      header: "Tier",
      width: "130px",
      render: (v) => {
        const s = v as string;
        return <span className={`op-badge ${TIER_BADGE[s] ?? "op-badge--neutral"}`}>{s.replace(/_/g, " ")}</span>;
      },
    },
    {
      key: "unitPrice",
      header: "Unit Price",
      width: "120px",
      render: (v, row) =>
        `${row.currency} ${Number(v ?? 0).toLocaleString("en-US", { minimumFractionDigits: 2 })}`,
    },
    {
      key: "effectiveFrom",
      header: "From",
      width: "110px",
      render: (v) => v ? new Date(v as string).toLocaleDateString() : "—",
    },
    {
      key: "effectiveTo",
      header: "To",
      width: "110px",
      render: (v) => v ? new Date(v as string).toLocaleDateString() : "—",
    },
  ];

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    createTier.mutate(
      {
        data: {
          ...form,
          effectiveTo: form.effectiveTo || undefined,
        },
      },
      { onSuccess: () => { setShowForm(false); setForm(EMPTY_FORM); } },
    );
  }

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">{t('catalog.pricingTiers')}</h1>
          <p className="op-page-subtitle">Configure list, partner, distributor, and end-customer pricing per SKU</p>
        </div>
        <div className="op-header-actions">
          <button className="op-btn op-btn--primary" onClick={() => setShowForm(!showForm)}>+ New Tier</button>
        </div>
      </div>

      <div className="op-section-card__header">
        <h2 className="op-section-card__title">SKU Pricing Tiers</h2>
      </div>

      {showForm && (
        <form className="op-section-card" onSubmit={handleSubmit}>
          <div style={{display:"flex",gap:"var(--op-space-3)",flexWrap:"wrap"}}>
            <div className="op-form-group">
              <label className="op-form-label">SKU ID</label>
              <input className="op-input" value={form.skuId} onChange={e => setForm(f => ({ ...f, skuId: e.target.value }))} required placeholder="SKU UUID" />
            </div>
            <div className="op-form-group">
              <label className="op-form-label">Tier Name</label>
              <select className="op-input" value={form.tierName} onChange={e => setForm(f => ({ ...f, tierName: e.target.value as PricingTier["tierName"] }))}>
                <option value="list">List</option>
                <option value="partner">Partner</option>
                <option value="distributor">Distributor</option>
                <option value="end_customer">End Customer</option>
              </select>
            </div>
            <div className="op-form-group">
              <label className="op-form-label">Unit Price</label>
              <input className="op-input" type="number" step="0.01" min="0" value={form.unitPrice} onChange={e => setForm(f => ({ ...f, unitPrice: e.target.value }))} required />
            </div>
            <div className="op-form-group">
              <label className="op-form-label">{t('common.currency')}</label>
              <select className="op-input" value={form.currency} onChange={e => setForm(f => ({ ...f, currency: e.target.value }))}>
                <option value="USD">USD</option>
                <option value="EUR">EUR</option>
                <option value="GBP">GBP</option>
              </select>
            </div>
            <div className="op-form-group">
              <label className="op-form-label">Effective From</label>
              <input className="op-input" type="date" value={form.effectiveFrom} onChange={e => setForm(f => ({ ...f, effectiveFrom: e.target.value }))} required />
            </div>
            <div className="op-form-group">
              <label className="op-form-label">Effective To</label>
              <input className="op-input" type="date" value={form.effectiveTo} onChange={e => setForm(f => ({ ...f, effectiveTo: e.target.value }))} />
            </div>
          </div>
          <div className="op-form-actions">
            <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={createTier.isPending}>
              {createTier.isPending ? "Saving…" : t('actions.save')}
            </button>
            <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={() => setShowForm(false)}>{t('actions.cancel')}</button>
          </div>
        </form>
      )}

      <DataTable<PricingTier>
        columns={columns}
        data={Array.isArray(tiers) ? tiers as PricingTier[] : []}
        loading={isLoading}
        emptyMessage="No pricing tiers found. Create your first tier above."
      />
    </div>
  );
}

