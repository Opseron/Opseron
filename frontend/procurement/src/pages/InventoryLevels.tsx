import React, { useState, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useListInventory } from "@workspace/api-client-react";
import type { InventoryRecord } from "@workspace/api-client-react";
import { AlertTriangle } from "lucide-react";

export default function InventoryLevels() {
  const { t } = useTranslation();
  const [warehouseFilter, setWarehouseFilter] = useState<string>("all");
  const [showReorderOnly, setShowReorderOnly] = useState(false);
  const [search, setSearch] = useState("");

  const { data: inventory, isLoading } = useListInventory();
  const list = useMemo(() => Array.isArray(inventory) ? inventory as InventoryRecord[] : [], [inventory]);

  const filtered = useMemo(() => {
    let result = list;
    if (warehouseFilter !== "all") {
      result = result.filter(r => r.warehouseLocation === warehouseFilter);
    }
    if (showReorderOnly) {
      result = result.filter(r => Number(r.availableQuantity ?? 0) <= Number(r.reorderPoint ?? 0));
    }
    if (search.trim()) {
      const q = search.toLowerCase();
      result = result.filter(r =>
        String(r.skuId).toLowerCase().includes(q) ||
        String(r.warehouseLocation ?? "").toLowerCase().includes(q)
      );
    }
    return result;
  }, [list, warehouseFilter, showReorderOnly, search]);

  const lowStockItems  = list.filter(r => Number(r.availableQuantity ?? 0) <= Number(r.reorderPoint ?? 0));
  const outOfStockItems = list.filter(r => Number(r.availableQuantity ?? 0) === 0);
  const totalOnHand    = list.reduce((s, r) => s + Number(r.onHandQuantity ?? 0), 0);

  // Group by warehouse location for summary
   
  const byWarehouse = (() => {
    const map = new Map<string, { location: string; items: number; onHand: number; lowStock: number }>();
    for (const r of list) {
      const loc = r.warehouseLocation ?? "Unknown";
      const existing = map.get(loc) ?? { location: loc, items: 0, onHand: 0, lowStock: 0 };
      existing.items++;
      existing.onHand += Number(r.onHandQuantity ?? 0);
      if (Number(r.availableQuantity ?? 0) <= Number(r.reorderPoint ?? 0)) existing.lowStock++;
      map.set(loc, existing);
    }
    return Array.from(map.values()).sort((a, b) => b.onHand - a.onHand);
  })();

  const uniqueLocations = Array.from(new Set(list.map(r => r.warehouseLocation ?? "Unknown")));

  function stockLevelBar(available: number, reorderPoint: number, onHand: number) {
    const max = Math.max(onHand, reorderPoint * 2, 1);
    const pct = Math.min(100, (available / max) * 100);
    const color = available === 0 ? "var(--op-danger)" : available <= reorderPoint ? "var(--op-warning)" : "var(--op-success)";
    return (
      <div className="op-text-muted op-text-xs" style={{ gap: 8 }}>
        <div className="progress-bar-track" style={{ flex: 1 }}>
          <div className="progress-bar-fill" style={{ width: `${pct}%`, background: color }} />
        </div>
        <span style={{ minWidth: 36, textAlign: "right", fontWeight: 600, color }}>{available}</span>
      </div>
    );
  }

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">{t("procurement.inventory", "Inventory")}</h1>
          <p className="op-page-subtitle">{t("procurement.stockLevelsSubtitle", "Stock levels per warehouse with reorder alerts")}</p>
        </div>
      </div>

      {/* Summary stats */}
      <div className="op-stats-grid op-grid op-grid--4">
        <div className="op-stat-card op-card op-card--pad-md">
          <div>
            <div className="op-stat-card__label">{t("procurement.totalSkuLocations", "Total SKU Locations")}</div>
            <div className="op-stat-card__value">{list.length}</div>
          </div>
        </div>
        <div className="op-stat-card op-card op-card--pad-md">
          <div>
            <div className="op-stat-card__label">{t("procurement.totalOnHand", "Total On Hand")}</div>
            <div className="op-stat-card__value">{totalOnHand.toLocaleString()}</div>
          </div>
        </div>
        <div className="op-stat-card op-card op-card--pad-md">
          <div>
            <div className="op-stat-card__label">{t("procurement.lowStockAlerts", "Low Stock Alerts")}</div>
            <div className="op-stat-card__value" style={{ color: lowStockItems.length > 0 ? "var(--op-warning)" : "inherit" }}>
              {lowStockItems.length}
            </div>
            <div className="op-text-muted op-text-xs">{t("procurement.atOrBelowReorderPoint", "at or below reorder point")}</div>
          </div>
        </div>
        <div className="op-stat-card op-card op-card--pad-md">
          <div>
            <div className="op-stat-card__label">{t("procurement.outOfStock", "Out of Stock")}</div>
            <div className="op-stat-card__value" style={{ color: outOfStockItems.length > 0 ? "var(--op-danger)" : "inherit" }}>
              {outOfStockItems.length}
            </div>
          </div>
        </div>
      </div>

      {/* Warehouse summary */}
      {byWarehouse.length > 0 && (
        <>
          <div className="op-section__header">
            <h2 className="op-section__title">{t("procurement.byWarehouse", "By Warehouse")}</h2>
          </div>
          <div className="op-stats-grid op-grid op-grid--3" style={{ marginBottom: "1.5rem" }}>
            {byWarehouse.map(wh => (
              <div
                key={wh.location}
                className="op-stat-card op-card op-card--pad-md"
                style={{ cursor: "pointer", border: warehouseFilter === wh.location ? "2px solid var(--op-accent-dk)" : "1px solid var(--op-border)" }}
                onClick={() => setWarehouseFilter(warehouseFilter === wh.location ? "all" : wh.location)}
              >
                <div className="op-stat-card__label" style={{ fontSize: 14, textTransform: "none", letterSpacing: 0, color: "var(--op-text)" }}>{wh.location}</div>
                <div className="op-text-muted op-text-xs">
                  <span>{wh.items} SKUs</span>
                  <span>{wh.onHand.toLocaleString()} units</span>
                </div>
                {wh.lowStock > 0 && (
                  <div className="op-text-muted op-text-xs" style={{ marginTop: 6, display: "inline-flex", alignItems: "center", gap: 4 }}>
                    <AlertTriangle size={12} /> {wh.lowStock} low stock
                  </div>
                )}
              </div>
            ))}
          </div>
        </>
      )}

      {/* Filters */}
      <div className="op-section__header">
        <h2 className="op-section__title">{t("procurement.stockLevels", "Stock Levels")}</h2>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <input
            className="op-input"
            style={{ width: 200 }}
            placeholder={t("procurement.searchSkuOrLocation", "Search SKU or location…")}
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
          <select
            className="op-select"
            style={{ width: 180 }}
            value={warehouseFilter}
            onChange={e => setWarehouseFilter(e.target.value)}
          >
            <option value="all">{t("procurement.allWarehouses", "All Warehouses")}</option>
            {uniqueLocations.map(loc => (
              <option key={loc} value={loc}>{loc}</option>
            ))}
          </select>
          <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 14, cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={showReorderOnly}
              onChange={e => setShowReorderOnly(e.target.checked)}
            />
            {t("procurement.reorderAlertsOnly", "Reorder alerts only")}
          </label>
        </div>
      </div>

      {isLoading ? (
        <div className="op-spinner" style={{ margin: "4rem auto" }} />
      ) : filtered.length === 0 ? (
        <div className="op-empty-state">
          {showReorderOnly
            ? t("procurement.noItemsAtOrBelowReorderPoint", "No items at or below reorder point.")
            : t("procurement.noInventoryRecordsFound", "No inventory records found.")}
        </div>
      ) : (
        <div className="op-table-wrapper">
          <table className="op-table">
            <thead>
              <tr>
                <th style={{ textAlign: "left" }}>SKU ID</th>
                <th style={{ textAlign: "left" }}>Warehouse</th>
                <th style={{ textAlign: "right" }}>On Hand</th>
                <th style={{ textAlign: "right" }}>Reserved</th>
                <th style={{ textAlign: "right" }}>Reorder At</th>
                <th style={{ minWidth: 160 }}>Available</th>
                <th style={{ textAlign: "center" }}>Alert</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map(r => {
                const available  = Number(r.availableQuantity ?? 0);
                const reorder    = Number(r.reorderPoint ?? 0);
                const onHand     = Number(r.onHandQuantity ?? 0);
                const isLow      = available <= reorder;
                const isOut      = available === 0;
                return (
                  <tr key={r.id} style={{ background: isOut ? "var(--op-badge-red-bg)" : isLow ? "var(--op-badge-amber-bg)" : "inherit" }}>
                    <td className="op-text-muted op-text-xs" style={{ fontFamily: "monospace" }}>
                      {String(r.skuId).slice(0, 8)}…
                    </td>
                    <td style={{ color: "var(--op-secondary)" }}>{r.warehouseLocation ?? "—"}</td>
                    <td style={{ textAlign: "right", fontWeight: 500 }}>{onHand.toLocaleString()}</td>
                    <td style={{ textAlign: "right", color: "var(--op-muted)" }}>
                      {Number(r.reservedQuantity ?? 0).toLocaleString()}
                    </td>
                    <td style={{ textAlign: "right", color: "var(--op-muted)" }}>{reorder}</td>
                    <td>
                      {stockLevelBar(available, reorder, onHand)}
                    </td>
                    <td style={{ textAlign: "center" }}>
                      {isOut
                        ? <span className="op-badge op-badge--danger">Out of Stock</span>
                        : isLow
                          ? <span className="op-badge op-badge--warning">Reorder</span>
                          : <span className="op-badge op-badge--success">OK</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}