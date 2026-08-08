import { customFetch } from "@workspace/api-client-react";
import { useTranslation } from "react-i18next";
import React, { useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { DataTable } from "@shared/components/data/DataTable";
import type { Column } from "@shared/components/data/DataTable";

interface BomItem {
  id: string;
  componentSkuId: string;
  quantity: string;
  unit: string;
  sequence: number;
  childBomId?: string;
}

interface Bom {
  id: string;
  parentSkuId: string;
  version: string;
  status: string;
  description?: string;
  items: BomItem[];
}

const STATUS_BADGE: Record<string, string> = {
  draft: "op-badge--neutral",
  active: "op-badge--success",
  archived: "op-badge--warning",
  obsolete: "op-badge--warning",
};

async function fetchBom(id: string): Promise<Bom> {
  return customFetch<Bom>(`/api/mrp/boms/${id}`);
}

async function addBomItem(
  bomId: string,
  payload: { componentSkuId: string; quantity: number; unit: string; childBomId?: string },
): Promise<BomItem> {
  return customFetch<BomItem>(`/api/mrp/boms/${bomId}/items`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

async function activateBom(bomId: string): Promise<Bom> {
  return customFetch<Bom>(`/api/mrp/boms/${bomId}/activate`, {
    method: "POST",
  });
}

const EMPTY_ITEM = { componentSkuId: "", quantity: "1", unit: "each", childBomId: "" };

export default function BomDetail() {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const qc = useQueryClient();

  const [showAddForm, setShowAddForm] = useState(false);
  const [itemForm, setItemForm] = useState(EMPTY_ITEM);
  const [activateError, setActivateError] = useState<string | null>(null);

  const bomQuery = useQuery({
    queryKey: ["mrp", "boms", id],
    queryFn: () => fetchBom(id!),
    enabled: !!id,
  });

  const addItemMutation = useMutation({
    mutationFn: (data: typeof EMPTY_ITEM) =>
      addBomItem(id!, {
        componentSkuId: data.componentSkuId,
        quantity: parseFloat(data.quantity),
        unit: data.unit,
        childBomId: data.childBomId || undefined,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["mrp", "boms", id] });
      setShowAddForm(false);
      setItemForm(EMPTY_ITEM);
    },
  });

  const activateMutation = useMutation({
    mutationFn: () => activateBom(id!),
    onSuccess: () => {
      setActivateError(null);
      qc.invalidateQueries({ queryKey: ["mrp", "boms", id] });
    },
    onError: (err: Error) => setActivateError(err.message),
  });

  const columns: Column<BomItem>[] = [
    { key: "componentSkuId", header: t("mrp.componentSkuId", "Component SKU ID") },
    {
      key: "quantity",
      header: t("common.quantity", "Quantity"),
      width: "100px",
      render: (v) => Number(v).toLocaleString(),
    },
    { key: "unit", header: t("mrp.uom", "UoM"), width: "80px" },
    {
      key: "childBomId",
      header: t("mrp.childBom", "Child BOM"),
      render: (v) =>
        v ? (
          <button
            className="op-btn op-btn--ghost op-btn--sm"
            onClick={() => navigate(`../boms/${v as string}`)}
          >
            {(v as string).slice(0, 8)}…
          </button>
        ) : (
          <span className="op-text-muted">—</span>
        ),
    },
  ];

  if (bomQuery.isLoading) {
    return (
      <div className="op-page">
        <div className="op-spinner op-spinner--lg op-mx-auto op-my-4xl" />
      </div>
    );
  }

  if (bomQuery.isError || !bomQuery.data) {
    return (
      <div className="op-page">
        <div className="op-alert op-alert--danger" role="alert">
          {t("mrp.failedToLoadBom", "Failed to load BOM.")}{" "}
          <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => navigate(-1)}>
            {t("actions.goBack", "Go back")}
          </button>
        </div>
      </div>
    );
  }

  const bom = bomQuery.data;
  const isDraft = bom.status === "draft";

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <button className="op-btn op-btn--ghost op-btn--sm op-mb-sm" onClick={() => navigate(-1)}>
            ← {t("actions.back", "Back")}
          </button>
          <h1 className="op-page-title">BOM — {bom.parentSkuId}</h1>
          {bom.description && <p className="op-page-subtitle">{bom.description}</p>}
        </div>
        {isDraft && (
          <div className="op-header-actions">
            <button
              className="op-btn op-btn--primary"
              onClick={() => activateMutation.mutate()}
              disabled={activateMutation.isPending}
            >
              {activateMutation.isPending ? t("actions.loading", "Loading…") : t("actions.activate", "Activate")}
            </button>
          </div>
        )}
      </div>

      {activateError && (
        <div className="op-alert op-alert--danger op-mb-md" role="alert">
          {activateError === "EMPTY_BOM"
            ? t("mrp.activateBomEmptyError", "Cannot activate: BOM has no components. Add at least one component first.")
            : activateError}
        </div>
      )}

      <div className="op-card op-card--pad-md op-mb-lg">
        <div className="op-grid op-grid--2 op-grid--3">
          <div>
            <div className="op-form-field__label">{t("common.version", "Version")}</div>
            <div>{bom.version}</div>
          </div>
          <div>
            <div className="op-form-field__label">{t("common.status", "Status")}</div>
            <div>
              <span className={`op-badge ${STATUS_BADGE[bom.status] ?? "op-badge--neutral"}`}>
                {bom.status}
              </span>
            </div>
          </div>
          <div>
            <div className="op-form-field__label">{t("mrp.components", "Components")}</div>
            <div>{bom.items.length}</div>
          </div>
        </div>
      </div>

      <div className="op-section__header">
        <h2 className="op-section__title op-inline op-inline--gap-sm">
          {t("mrp.components", "Components")}
          {isDraft && (
            <button className="op-btn op-btn--primary op-btn--sm" onClick={() => setShowAddForm(!showAddForm)}>
              + {t("mrp.addComponent", "Add Component")}
            </button>
          )}
        </h2>
      </div>

      {showAddForm && (
        <form
          className="op-card op-card--pad-md op-form"
          onSubmit={(e) => {
            e.preventDefault();
            addItemMutation.mutate(itemForm);
          }}
        >
          <div className="op-form-grid op-grid--4">
            <div className="op-form-field">
              <label className="op-form-field__label" htmlFor="item-sku">{t("mrp.componentSkuId", "Component SKU ID")}</label>
              <input
                id="item-sku"
                className="op-input"
                placeholder="UUID"
                value={itemForm.componentSkuId}
                onChange={(e) => setItemForm((f) => ({ ...f, componentSkuId: e.target.value }))}
                required
              />
            </div>
            <div className="op-form-field">
              <label className="op-form-field__label" htmlFor="item-qty">{t("common.quantity", "Quantity")}</label>
              <input
                id="item-qty"
                className="op-input"
                type="number"
                min="0.0001"
                step="any"
                value={itemForm.quantity}
                onChange={(e) => setItemForm((f) => ({ ...f, quantity: e.target.value }))}
                required
              />
            </div>
            <div className="op-form-field">
              <label className="op-form-field__label" htmlFor="item-uom">{t("mrp.unitOfMeasure", "Unit of Measure")}</label>
              <select
                id="item-uom"
                className="op-select"
                value={itemForm.unit}
                onChange={(e) => setItemForm((f) => ({ ...f, unit: e.target.value }))}
              >
                <option value="each">Each</option>
                <option value="kg">Kg</option>
                <option value="liter">Liter</option>
                <option value="meter">Meter</option>
                <option value="hour">Hour</option>
              </select>
            </div>
            <div className="op-form-field">
              <label className="op-form-field__label" htmlFor="item-child-bom">{t("mrp.childBomIdOptional", "Child BOM ID (optional)")}</label>
              <input
                id="item-child-bom"
                className="op-input"
                placeholder="UUID (for sub-assemblies)"
                value={itemForm.childBomId}
                onChange={(e) => setItemForm((f) => ({ ...f, childBomId: e.target.value }))}
              />
            </div>
          </div>
          {addItemMutation.isError && (
            <div className="op-alert op-alert--danger op-mb-md">
              {addItemMutation.error?.message}
            </div>
          )}
          <div className="op-form-actions op-form-actions--right">
            <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={addItemMutation.isPending}>
              {addItemMutation.isPending ? t("mrp.addingComponent", "Adding…") : t("mrp.addComponent", "Add Component")}
            </button>
            <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={() => setShowAddForm(false)}>
              {t("actions.cancel", "Cancel")}
            </button>
          </div>
        </form>
      )}

      <DataTable<BomItem>
        columns={columns}
        data={bom.items}
        loading={false}
        emptyMessage={t("mrp.noComponentsYet", "No components yet. Add the first component above.")}
      />
    </div>
  );
}