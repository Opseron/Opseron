import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import {
  useListFixedAssets,
  getListFixedAssetsQueryKey,
  useCreateFixedAsset,
  useRunDepreciationForPeriod,
  useListDepreciationHistory,
  getListDepreciationHistoryQueryKey,
  useGetFixedAssetSchedule,
} from "@workspace/api-client-react";
import type {
  FixedAsset,
  CreateFixedAssetRequestDepreciationMethod,
  DepreciationRunRecord,
  DepreciationScheduleEntry,
} from "@workspace/api-client-react";
import { DataTable } from "@shared/components/data/DataTable";
import type { Column } from "@shared/components/data/DataTable";

const statusBadge: Record<string, string> = {
  active: "op-badge--success",
  disposed: "op-badge--neutral",
  fully_depreciated: "op-badge--warning",
};

function ScheduleModal({ asset, onClose }: { asset: FixedAsset; onClose: () => void }) {
  const { data: schedule, isLoading } = useGetFixedAssetSchedule(asset.id);
  const entries = Array.isArray(schedule) ? schedule as DepreciationScheduleEntry[] : [];

  return (
    <div className="op-overlay" onClick={onClose}>
      <div className="op-section-card" style={{ maxWidth: 600 }} onClick={e => e.stopPropagation()}>
        <div className="op-section-card__header">
          <h2>Depreciation Schedule — {asset.name}</h2>
          <button className="op-btn op-btn--ghost op-btn--sm" onClick={onClose}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
            </svg>
          </button>
        </div>
        <div className="op-section-card__body" style={{ maxHeight: "60vh", overflowY: "auto" }}>
          {isLoading ? (
            <div className="op-spinner" style={{ margin: "2rem auto" }} />
          ) : entries.length === 0 ? (
            <p style={{ color: "var(--op-muted)", fontSize: 13 }}>No future depreciation periods.</p>
          ) : (
            <table className="op-table" style={{ width: "100%" }}>
              <thead>
                <tr>
                  <th>Period</th>
                  <th style={{ textAlign: "right" }}>Depreciation</th>
                  <th style={{ textAlign: "right" }}>Book Value</th>
                </tr>
              </thead>
              <tbody>
                {entries.map(e => (
                  <tr key={e.period}>
                    <td>{e.period}</td>
                    <td style={{ textAlign: "right", fontVariantNumeric: "tabular-nums" }}>
                      {e.depreciationAmount.toLocaleString("en-US", { minimumFractionDigits: 2 })}
                    </td>
                    <td style={{ textAlign: "right", fontVariantNumeric: "tabular-nums" }}>
                      {e.bookValue.toLocaleString("en-US", { minimumFractionDigits: 2 })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        <div className="op-section-card__footer">
          <button className="op-btn op-btn--secondary op-btn--sm" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  );
}

export default function FixedAssets() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { data: assets, isLoading } = useListFixedAssets();
  const { data: history } = useListDepreciationHistory();
  const createAsset = useCreateFixedAsset({
    mutation: { onSuccess: () => qc.invalidateQueries({ queryKey: getListFixedAssetsQueryKey() }) },
  });
  const runDepreciation = useRunDepreciationForPeriod({
    mutation: {
      onSuccess: () => {
        qc.invalidateQueries({ queryKey: getListFixedAssetsQueryKey() });
        qc.invalidateQueries({ queryKey: getListDepreciationHistoryQueryKey() });
      },
    },
  });

  const now = new Date();
  const [periodYear, setPeriodYear] = useState(now.getFullYear());
  const [periodMonth, setPeriodMonth] = useState(now.getMonth() + 1);
  const [showForm, setShowForm] = useState(false);
  const [scheduleAsset, setScheduleAsset] = useState<FixedAsset | null>(null);
  const [form, setForm] = useState({
    name: "",
    category: "",
    acquisitionDate: "",
    acquisitionCost: "",
    usefulLifeMonths: "60",
    depreciationMethod: "straight_line" as CreateFixedAssetRequestDepreciationMethod,
    residualValue: "0",
  });

  const columns: Column<FixedAsset>[] = [
    { key: "name", header: "Asset Name" },
    { key: "category", header: "Category", width: "130px" },
    { key: "purchaseDate", header: "Acquired", width: "110px", render: (v) => v ? new Date(v as string).toLocaleDateString() : "—" },
    { key: "purchaseCost", header: "Cost", width: "120px", render: (v) => Number(v ?? 0).toLocaleString("en-US", { minimumFractionDigits: 2 }) },
    { key: "accumulatedDepreciation", header: "Accum. Depr.", width: "130px", render: (v) => Number(v ?? 0).toLocaleString("en-US", { minimumFractionDigits: 2 }) },
    {
      key: "residualValue",
      header: "Book Value",
      width: "120px",
      render: (_, row) => {
        const bv = Number(row.purchaseCost ?? 0) - Number(row.accumulatedDepreciation ?? 0);
        return bv.toLocaleString("en-US", { minimumFractionDigits: 2 });
      },
    },
    { key: "depreciationMethod", header: "Method", width: "140px", render: (v) => String(v ?? "").replace("_", " ") },
    { key: "usefulLifeMonths", header: "Life (mo)", width: "90px" },
    {
      key: "status",
      header: "Status",
      width: "130px",
      render: (v) => <span className={`op-badge ${statusBadge[v as string] ?? "op-badge--neutral"}`}>{v as string}</span>,
    },
    {
      key: "id",
      header: "Schedule",
      width: "100px",
      render: (_, row) => (
        <button
          className="op-btn op-btn--ghost op-btn--xs"
          onClick={() => setScheduleAsset(row)}
          disabled={row.status !== "active"}
        >
          View
        </button>
      ),
    },
  ];

  const historyColumns: Column<DepreciationRunRecord>[] = [
    { key: "assetName", header: "Asset" },
    {
      key: "periodYear",
      header: "Period",
      width: "100px",
      render: (_, row) => `${row.periodYear}-${String(row.periodMonth).padStart(2, "0")}`,
    },
    {
      key: "depreciationAmount",
      header: "Amount",
      width: "130px",
      render: (v) => Number(v ?? 0).toLocaleString("en-US", { minimumFractionDigits: 2 }),
    },
    {
      key: "createdAt",
      header: "Run At",
      width: "160px",
      render: (v) => v ? new Date(v as string).toLocaleString() : "—",
    },
  ];

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    createAsset.mutate(
      {
        data: {
          ...form,
          assetCode: form.name.trim().toUpperCase().replace(/\s+/g, "-").slice(0, 24),
          purchaseDate: form.acquisitionDate,
          purchaseCost: form.acquisitionCost,
          netBookValue: form.acquisitionCost,
          usefulLifeMonths: Number(form.usefulLifeMonths),
        },
      },
      {
        onSuccess: () => {
          setShowForm(false);
          setForm({ name: "", category: "", acquisitionDate: "", acquisitionCost: "", usefulLifeMonths: "60", depreciationMethod: "straight_line", residualValue: "0" });
        },
      }
    );
  }

  function handleRunDepreciation() {
    runDepreciation.mutate({ data: { periodYear, periodMonth } });
  }

  const list = Array.isArray(assets) ? assets as FixedAsset[] : [];
  const historyList = Array.isArray(history) ? history as DepreciationRunRecord[] : [];
  const totalCost = list.reduce((s, a) => s + Number(a.purchaseCost ?? 0), 0);
  const totalBookValue = list.reduce((s, a) => s + Number(a.purchaseCost ?? 0) - Number(a.accumulatedDepreciation ?? 0), 0);
  const activeCount = list.filter(a => a.status === "active").length;

  const monthNames = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">{t("finance.fixedAssets", "Fixed Assets")}</h1>
          <p className="op-page-subtitle">Track assets, depreciation schedules, and book values</p>
        </div>
        <div className="op-header-actions">
          <button className="op-btn op-btn--primary op-btn--sm" onClick={() => setShowForm(!showForm)}>+ New Asset</button>
        </div>
      </div>

      <div className="op-stats-grid op-grid op-grid--3">
        <div className="op-stat-card op-card op-card--pad-md"><div style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", width: 36, height: 36, borderRadius: "var(--op-radius-md)", background: "var(--op-accent-lt)" }}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--op-accent)" strokeWidth="2"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M9 21V9"/></svg></div><div><div className="op-stat-card__label">Total Assets</div><div className="op-stat-card__value">{list.length}</div><div style={{ fontSize: "0.75rem", color: "var(--op-muted)", marginTop: 2 }}>{activeCount} active</div></div></div>
        <div className="op-stat-card op-card op-card--pad-md"><div style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", width: 36, height: 36, borderRadius: "var(--op-radius-md)", background: "#f3fbf2" }}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--op-success)" strokeWidth="2"><line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg></div><div><div className="op-stat-card__label">Total Cost</div><div className="op-stat-card__value">${totalCost.toLocaleString("en-US", { minimumFractionDigits: 0 })}</div></div></div>
        <div className="op-stat-card op-card op-card--pad-md"><div style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", width: 36, height: 36, borderRadius: "var(--op-radius-md)", background: "var(--op-warning-bg)" }}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--op-warning)" strokeWidth="2"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg></div><div><div className="op-stat-card__label">Net Book Value</div><div className="op-stat-card__value">${totalBookValue.toLocaleString("en-US", { minimumFractionDigits: 0 })}</div></div></div>
      </div>

      {/* Run Depreciation Panel */}
      <div className="op-section-card" style={{ padding: "16px 20px", marginBottom: 16 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <span style={{ fontWeight: 600, fontSize: 14 }}>Run Depreciation</span>
          <select
            className="op-select"
            style={{ width: 100 }}
            value={periodYear}
            onChange={e => setPeriodYear(Number(e.target.value))}
          >
            {[now.getFullYear() - 1, now.getFullYear(), now.getFullYear() + 1].map(y => (
              <option key={y} value={y}>{y}</option>
            ))}
          </select>
          <select
            className="op-select"
            style={{ width: 110 }}
            value={periodMonth}
            onChange={e => setPeriodMonth(Number(e.target.value))}
          >
            {monthNames.map((m, i) => (
              <option key={i + 1} value={i + 1}>{m}</option>
            ))}
          </select>
          <button
            className="op-btn op-btn--secondary op-btn--sm"
            onClick={handleRunDepreciation}
            disabled={runDepreciation.isPending}
          >
            {runDepreciation.isPending ? "Running…" : "Run Depreciation"}
          </button>
          {runDepreciation.isSuccess && runDepreciation.data && (
            <span className="op-badge op-badge--success" style={{ fontSize: 12 }}>
              {(runDepreciation.data as { assetsProcessed: number }).assetsProcessed} assets processed
            </span>
          )}
        </div>
        {runDepreciation.isSuccess && runDepreciation.data && (
          <div className="op-alert op-alert--success" style={{ marginTop: 10 }}>
            Depreciation run completed for {periodYear}-{String(periodMonth).padStart(2, "0")}: {(runDepreciation.data as { assetsProcessed: number }).assetsProcessed} assets processed, total depreciation ${Number((runDepreciation.data as { totalDepreciation: number }).totalDepreciation ?? 0).toLocaleString("en-US", { minimumFractionDigits: 2 })}.
          </div>
        )}
      </div>

      <div className="op-section__header">
        <h2 className="op-section__title">Asset Register</h2>
      </div>

      {showForm && (
        <form className="op-section-card" onSubmit={handleSubmit}>
          <div className="op-form-grid op-grid--2">
            <div className="op-form-field">
              <label className="op-form-field__label">Name</label>
              <input className="op-input" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} required />
            </div>
            <div className="op-form-field">
              <label className="op-form-field__label">Category</label>
              <input className="op-input" value={form.category} onChange={e => setForm(f => ({ ...f, category: e.target.value }))} required />
            </div>
            <div className="op-form-field">
              <label className="op-form-field__label">Acquisition Date</label>
              <input className="op-input" type="date" value={form.acquisitionDate} onChange={e => setForm(f => ({ ...f, acquisitionDate: e.target.value }))} required />
            </div>
            <div className="op-form-field">
              <label className="op-form-field__label">Cost</label>
              <input className="op-input" type="number" step="0.01" value={form.acquisitionCost} onChange={e => setForm(f => ({ ...f, acquisitionCost: e.target.value }))} required />
            </div>
            <div className="op-form-field">
              <label className="op-form-field__label">Useful Life (months)</label>
              <input className="op-input" type="number" min="1" value={form.usefulLifeMonths} onChange={e => setForm(f => ({ ...f, usefulLifeMonths: e.target.value }))} required />
            </div>
            <div className="op-form-field">
              <label className="op-form-field__label">Depreciation Method</label>
              <select className="op-select" value={form.depreciationMethod} onChange={e => setForm(f => ({ ...f, depreciationMethod: e.target.value as CreateFixedAssetRequestDepreciationMethod }))}>
                <option value="straight_line">Straight Line</option>
                <option value="declining_balance">Declining Balance</option>
              </select>
            </div>
            <div className="op-form-field">
              <label className="op-form-field__label">Residual Value</label>
              <input className="op-input" type="number" step="0.01" value={form.residualValue} onChange={e => setForm(f => ({ ...f, residualValue: e.target.value }))} />
            </div>
          </div>
          <div className="op-form-actions">
            <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={createAsset.isPending}>
              {createAsset.isPending ? "Saving…" : "Save"}
            </button>
            <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={() => setShowForm(false)}>Cancel</button>
          </div>
        </form>
      )}

      <DataTable<FixedAsset>
        columns={columns}
        data={list}
        loading={isLoading}
        emptyMessage="No fixed assets found."
      />

      {/* Depreciation Run History */}
      <div className="op-section__header" style={{ marginTop: 32 }}>
        <h2 className="op-section__title">Depreciation Run History</h2>
      </div>
      <DataTable<DepreciationRunRecord>
        columns={historyColumns}
        data={historyList}
        loading={false}
        emptyMessage="No depreciation runs recorded yet."
      />

      {scheduleAsset && (
        <ScheduleModal asset={scheduleAsset} onClose={() => setScheduleAsset(null)} />
      )}
    </div>
  );
}

