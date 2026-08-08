import { customFetch } from "@workspace/api-client-react";
import { useTranslation } from "react-i18next";
import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";

interface Warehouse {
  id: string;
  name: string;
  code: string;
  address?: string;
  isDefault: boolean;
  isActive: boolean;
}

interface WarehouseBin {
  id: string;
  warehouseId: string;
  binCode: string;
  zone: string;
  maxCapacity?: number;
  isActive: boolean;
}

interface PutawayRule {
  id: string;
  warehouseId: string;
  binId: string;
  skuId?: string;
  productCategory?: string;
  priority: number;
  isActive: boolean;
  createdAt: string;
}

const EMPTY_WH_FORM = { name: "", code: "", address: "", isDefault: false };
const EMPTY_BIN_FORM = { binCode: "", zone: "storage", maxCapacity: "" };
const EMPTY_RULE_FORM = { binId: "", skuId: "", productCategory: "", priority: "10" };

// ── Bin Map ────────────────────────────────────────────────────────────────

function BinMap({ bins }: { bins: WarehouseBin[] }) {
  const zones = Array.from(new Set(bins.map((b) => b.zone)));

  if (bins.length === 0) {
    return <div className="op-empty-state" style={{ padding: "2rem" }}>No bins configured for this warehouse.</div>;
  }

  return (
    <div className="op-text-muted op-text-xs" style={{ flexDirection: "column", gap: "1rem", alignItems: "stretch" }}>
      {zones.map((zone) => (
        <div key={zone}>
          <div className="op-stat-card__label" style={{ marginBottom: 8, fontSize: 12 }}>
            Zone: {zone}
          </div>
          <div className="op-stats-grid op-grid" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(90px, 1fr))" }}>
            {bins.filter((b) => b.zone === zone).map((bin) => {
              const bg = !bin.isActive ? "var(--op-border-light)" : "var(--op-success-bg)";
              const border = !bin.isActive ? "var(--op-muted)" : "var(--op-success)";
              const textColor = !bin.isActive ? "var(--op-muted)" : "var(--op-badge-green)";
              return (
                <div
                  key={bin.id}
                  title={`${bin.binCode} — ${bin.isActive ? "Active" : "Inactive"}${bin.maxCapacity ? ` — Cap: ${bin.maxCapacity}` : ""}`}
                  className="op-stat-card op-card op-card--pad-md"
                  style={{
                    background: bg,
                    border: `1.5px solid ${border}`,
                    padding: "8px 6px",
                    textAlign: "center",
                    cursor: "default",
                    gap: "2px",
                  }}
                >
                  <div className="op-text-muted op-text-xs" style={{ fontSize: 12, fontWeight: 600, color: textColor, justifyContent: "center" }}>{bin.binCode}</div>
                  {bin.maxCapacity && (
                    <div className="op-text-muted op-text-xs" style={{ fontSize: 10, color: textColor, justifyContent: "center" }}>Cap: {bin.maxCapacity}</div>
                  )}
                  {!bin.isActive && (
                    <div className="op-text-muted op-text-xs" style={{ fontSize: 10, justifyContent: "center" }}>Inactive</div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

// ── Main Page ──────────────────────────────────────────────────────────────

export default function Warehouses() {
  const { t: _t } = useTranslation();
  const qc = useQueryClient();
  const [selectedWarehouseId, setSelectedWarehouseId] = useState<string | null>(null);
  const [showWhForm, setShowWhForm] = useState(false);
  const [showBinForm, setShowBinForm] = useState(false);
  const [showRuleForm, setShowRuleForm] = useState(false);
  const [whForm, setWhForm] = useState(EMPTY_WH_FORM);
  const [binForm, setBinForm] = useState(EMPTY_BIN_FORM);
  const [ruleForm, setRuleForm] = useState(EMPTY_RULE_FORM);

  const { data: warehouses = [], isLoading: whLoading } = useQuery<Warehouse[]>({
    queryKey: ["/api/procurement/warehouses"],
    queryFn: () => customFetch<Warehouse[]>("/api/procurement/warehouses"),
  });

  const { data: bins = [] } = useQuery<WarehouseBin[]>({
    queryKey: ["/api/procurement/warehouses", selectedWarehouseId, "bins"],
    enabled: !!selectedWarehouseId,
    queryFn: () => customFetch<WarehouseBin[]>(`/api/procurement/warehouses/${selectedWarehouseId}/bins`),
  });

  const { data: putawayRules = [] } = useQuery<PutawayRule[]>({
    queryKey: ["/api/procurement/warehouses", selectedWarehouseId, "putaway-rules"],
    enabled: !!selectedWarehouseId,
    queryFn: () => customFetch<PutawayRule[]>(`/api/procurement/warehouses/${selectedWarehouseId}/putaway-rules`),
  });

  const createWarehouse = useMutation({
    mutationFn: (data: typeof EMPTY_WH_FORM) =>
      customFetch("/api/procurement/warehouses", {
        method: "POST",
        body: JSON.stringify({ ...data, address: data.address || undefined }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["/api/procurement/warehouses"] });
      setShowWhForm(false);
      setWhForm(EMPTY_WH_FORM);
    },
  });

  const deleteWarehouse = useMutation({
    mutationFn: (id: string) =>
      customFetch(`/api/procurement/warehouses/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["/api/procurement/warehouses"] });
      if (selectedWarehouseId) setSelectedWarehouseId(null);
    },
  });

  const createBin = useMutation({
    mutationFn: (data: typeof EMPTY_BIN_FORM) =>
      customFetch(`/api/procurement/warehouses/${selectedWarehouseId}/bins`, {
        method: "POST",
        body: JSON.stringify({
          binCode: data.binCode,
          zone: data.zone,
          maxCapacity: data.maxCapacity ? parseInt(data.maxCapacity) : undefined,
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["/api/procurement/warehouses", selectedWarehouseId, "bins"] });
      setShowBinForm(false);
      setBinForm(EMPTY_BIN_FORM);
    },
  });

  const createRule = useMutation({
    mutationFn: (data: typeof EMPTY_RULE_FORM) =>
      customFetch(`/api/procurement/warehouses/${selectedWarehouseId}/putaway-rules`, {
        method: "POST",
        body: JSON.stringify({
          binId: data.binId,
          skuId: data.skuId || undefined,
          productCategory: data.productCategory || undefined,
          priority: parseInt(data.priority),
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["/api/procurement/warehouses", selectedWarehouseId, "putaway-rules"] });
      setShowRuleForm(false);
      setRuleForm(EMPTY_RULE_FORM);
    },
  });

  const deleteRule = useMutation({
    mutationFn: async (ruleId: string) => {
      return customFetch(`/api/procurement/warehouses/${selectedWarehouseId}/putaway-rules/${ruleId}`, {
        method: "DELETE",
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["/api/procurement/warehouses", selectedWarehouseId, "putaway-rules"] });
    },
  });

  const activeWarehouses = warehouses.filter((w) => w.isActive);
  const activeBins = bins.filter((b) => b.isActive);
  const selectedWarehouse = warehouses.find((w) => w.id === selectedWarehouseId);

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">Warehouse Management</h1>
          <p className="op-page-subtitle">Manage warehouses, bin locations, and putaway rules</p>
        </div>
        <div className="op-header-actions">
          <button className="op-btn op-btn--primary" onClick={() => setShowWhForm(!showWhForm)}>+ Add Warehouse</button>
        </div>
      </div>

      <div className="op-stats-grid op-grid op-grid--3">
        <div className="op-stat-card op-card op-card--pad-md"><div><div className="op-stat-card__label">Total Warehouses</div><div className="op-stat-card__value">{activeWarehouses.length}</div></div></div>
        <div className="op-stat-card op-card op-card--pad-md"><div><div className="op-stat-card__label">Active Bins</div><div className="op-stat-card__value">{selectedWarehouseId ? activeBins.length : "—"}</div></div></div>
        <div className="op-stat-card op-card op-card--pad-md"><div><div className="op-stat-card__label">Putaway Rules</div><div className="op-stat-card__value">{selectedWarehouseId ? putawayRules.length : "—"}</div></div></div>
      </div>

      {showWhForm && (
        <form
          className="op-section-card"
          style={{ marginBottom: "1.5rem" }}
          onSubmit={(e) => { e.preventDefault(); createWarehouse.mutate(whForm); }}
        >
          <div className="op-form-grid op-grid--3">
            <div className="op-form-field">
              <label className="op-form-field__label">Name *</label>
              <input className="op-input" value={whForm.name} onChange={(e) => setWhForm((f) => ({ ...f, name: e.target.value }))} required placeholder="Main Warehouse" />
            </div>
            <div className="op-form-field">
              <label className="op-form-field__label">Code *</label>
              <input className="op-input" value={whForm.code} onChange={(e) => setWhForm((f) => ({ ...f, code: e.target.value }))} required placeholder="WH-01" maxLength={20} />
            </div>
            <div className="op-form-field">
              <label className="op-form-field__label">Address</label>
              <input className="op-input" value={whForm.address} onChange={(e) => setWhForm((f) => ({ ...f, address: e.target.value }))} placeholder="123 Warehouse St" />
            </div>
          </div>
          <div className="op-form-field" style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <input type="checkbox" id="isDefault" checked={whForm.isDefault} onChange={(e) => setWhForm((f) => ({ ...f, isDefault: e.target.checked }))} />
            <label htmlFor="isDefault" className="op-form-field__label" style={{ marginBottom: 0 }}>Set as default warehouse</label>
          </div>
          {createWarehouse.isError && (
            <p style={{ color: "var(--op-danger)", fontSize: "0.875rem" }}>{(createWarehouse.error as Error).message}</p>
          )}
          <div className="op-form-actions">
            <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={createWarehouse.isPending}>
              {createWarehouse.isPending ? "Creating…" : "Create Warehouse"}
            </button>
            <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={() => setShowWhForm(false)}>Cancel</button>
          </div>
        </form>
      )}

      <div className="layout-sidebar" style={{ gridTemplateColumns: selectedWarehouseId ? "320px 1fr" : "1fr" }}>
        {/* Warehouse List */}
        <div>
          <div className="op-section__header">
            <h2 className="op-section__title">Warehouses</h2>
          </div>
          {whLoading ? (
            <div className="op-spinner" style={{ margin: "2rem auto" }} />
          ) : warehouses.length === 0 ? (
            <div className="op-empty-state">No warehouses yet.</div>
          ) : (
            <div className="op-text-muted op-text-xs" style={{ flexDirection: "column", gap: 8, alignItems: "stretch" }}>
              {warehouses.map((wh) => (
                <div
                  key={wh.id}
                  className="op-section-card"
                  style={{
                    padding: "12px 16px",
                    cursor: "pointer",
                    border: selectedWarehouseId === wh.id ? "2px solid var(--op-info)" : "1px solid var(--op-border)",
                    opacity: wh.isActive ? 1 : 0.6,
                  }}
                  onClick={() => setSelectedWarehouseId(wh.id === selectedWarehouseId ? null : wh.id)}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                    <div>
                      <div style={{ fontWeight: 600, fontSize: 14 }}>{wh.name}</div>
                      <div className="op-text-muted op-text-xs" style={{ fontFamily: "monospace" }}>{wh.code}</div>
                      {wh.address && <div className="op-text-muted op-text-xs" style={{ marginTop: 2 }}>{wh.address}</div>}
                    </div>
                    <div className="op-text-muted op-text-xs" style={{ flexDirection: "column", alignItems: "flex-end", gap: 4 }}>
                      {wh.isDefault && <span className="op-badge op-badge--info" style={{ fontSize: 10 }}>Default</span>}
                      <span className={`op-badge ${wh.isActive ? "op-badge--success" : "op-badge--neutral"}`} style={{ fontSize: 10 }}>
                        {wh.isActive ? "Active" : "Inactive"}
                      </span>
                    </div>
                  </div>
                  {wh.isActive && (
                    <div style={{ marginTop: 8, display: "flex", gap: 6 }}>
                      <button
                        className="op-btn op-btn--sm op-btn--ghost"
                        style={{ fontSize: 11, padding: "2px 8px" }}
                        onClick={(e) => { e.stopPropagation(); deleteWarehouse.mutate(wh.id); }}
                      >
                        Deactivate
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Right Panel: Bins + Putaway Rules */}
        {selectedWarehouseId && selectedWarehouse && (
          <div style={{ display: "flex", flexDirection: "column", gap: "1.5rem" }}>
            {/* Bin Map */}
            <div className="op-section-card" style={{ padding: "1rem 1.25rem" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
                <h2 className="op-section__title" style={{ margin: 0 }}>Bin Map — {selectedWarehouse.name}</h2>
                <button className="op-btn op-btn--sm op-btn--primary" onClick={() => setShowBinForm(!showBinForm)}>+ Add Bin</button>
              </div>

              {showBinForm && (
                <form
                  style={{ background: "var(--op-bg)", borderRadius: 6, padding: "12px", marginBottom: 12 }}
                  onSubmit={(e) => { e.preventDefault(); createBin.mutate(binForm); }}
                >
                  <div className="op-form-grid op-grid--3">
                    <div className="op-form-field">
                      <label className="op-form-field__label">Bin Code *</label>
                      <input className="op-input" value={binForm.binCode} onChange={(e) => setBinForm((f) => ({ ...f, binCode: e.target.value }))} required placeholder="A-01-01" />
                    </div>
                    <div className="op-form-field">
                      <label className="op-form-field__label">Zone</label>
                      <input className="op-input" value={binForm.zone} onChange={(e) => setBinForm((f) => ({ ...f, zone: e.target.value }))} placeholder="storage" />
                    </div>
                    <div className="op-form-field">
                      <label className="op-form-field__label">Max Capacity</label>
                      <input className="op-input" type="number" min="1" value={binForm.maxCapacity} onChange={(e) => setBinForm((f) => ({ ...f, maxCapacity: e.target.value }))} placeholder="100" />
                    </div>
                  </div>
                  <div className="op-form-actions">
                    <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={createBin.isPending}>
                      {createBin.isPending ? "Creating…" : "Create Bin"}
                    </button>
                    <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={() => setShowBinForm(false)}>Cancel</button>
                  </div>
                </form>
              )}

              <BinMap bins={bins} />
            </div>

            {/* Putaway Rules */}
            <div className="op-section-card" style={{ padding: "1rem 1.25rem" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
                <h2 className="op-section__title" style={{ margin: 0 }}>Putaway Rules</h2>
                <button className="op-btn op-btn--sm op-btn--primary" onClick={() => setShowRuleForm(!showRuleForm)}>+ Add Rule</button>
              </div>

              {showRuleForm && (
                <form
                  style={{ background: "var(--op-bg)", borderRadius: 6, padding: "12px", marginBottom: 12 }}
                  onSubmit={(e) => { e.preventDefault(); createRule.mutate(ruleForm); }}
                >
                  <div className="op-form-grid op-grid--3">
                    <div className="op-form-field">
                      <label className="op-form-field__label">Bin ID *</label>
                      <select className="op-select" value={ruleForm.binId} onChange={(e) => setRuleForm((f) => ({ ...f, binId: e.target.value }))} required>
                        <option value="">Select bin…</option>
                        {bins.filter((b) => b.isActive).map((b) => (
                          <option key={b.id} value={b.id}>{b.binCode} ({b.zone})</option>
                        ))}
                      </select>
                    </div>
                    <div className="op-form-field">
                      <label className="op-form-field__label">SKU ID (optional)</label>
                      <input className="op-input" value={ruleForm.skuId} onChange={(e) => setRuleForm((f) => ({ ...f, skuId: e.target.value }))} placeholder="UUID or leave blank for wildcard" />
                    </div>
                    <div className="op-form-field">
                      <label className="op-form-field__label">Priority</label>
                      <input className="op-input" type="number" min="1" value={ruleForm.priority} onChange={(e) => setRuleForm((f) => ({ ...f, priority: e.target.value }))} />
                    </div>
                  </div>
                  <div className="op-form-actions">
                    <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={createRule.isPending}>
                      {createRule.isPending ? "Creating…" : "Create Rule"}
                    </button>
                    <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={() => setShowRuleForm(false)}>Cancel</button>
                  </div>
                </form>
              )}

              {putawayRules.length === 0 ? (
                <div className="op-empty-state" style={{ padding: "1rem" }}>No putaway rules configured.</div>
              ) : (
                <div className="op-table-wrapper">
                <table className="op-table">
                  <thead>
                    <tr>
                      <th style={{ textAlign: "left" }}>Priority</th>
                      <th style={{ textAlign: "left" }}>Bin</th>
                      <th style={{ textAlign: "left" }}>SKU</th>
                      <th style={{ textAlign: "left" }}>Category</th>
                      <th style={{ textAlign: "center" }}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {putawayRules.map((rule) => {
                      const bin = bins.find((b) => b.id === rule.binId);
                      return (
                        <tr key={rule.id}>
                          <td>
                            <span className="op-badge op-badge--neutral">{rule.priority}</span>
                          </td>
                          <td className="op-text-muted op-text-xs" style={{ fontFamily: "monospace" }}>
                            {bin ? `${bin.binCode} (${bin.zone})` : rule.binId.slice(0, 8) + "…"}
                          </td>
                          <td className="op-text-muted op-text-xs">
                            {rule.skuId ? rule.skuId.slice(0, 8) + "…" : <span className="op-text-muted op-text-xs">All SKUs</span>}
                          </td>
                          <td className="op-text-muted op-text-xs">
                            {rule.productCategory ?? "—"}
                          </td>
                          <td style={{ textAlign: "center" }}>
                            <button
                              className="op-btn op-btn--sm op-btn--ghost"
                              style={{ color: "var(--op-danger)", fontSize: 11 }}
                              onClick={() => deleteRule.mutate(rule.id)}
                              disabled={deleteRule.isPending}
                            >
                              Delete
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
