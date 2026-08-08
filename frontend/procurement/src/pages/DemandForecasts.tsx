import React from "react";
import { useTranslation } from "react-i18next";
import { useListDemandForecasts } from "@workspace/api-client-react";
import type { DemandForecast } from "@workspace/api-client-react";
import { DataTable } from "@shared/components/data/DataTable";
import type { Column } from "@shared/components/data/DataTable";

const COLUMNS: Column<DemandForecast>[] = [
  { key: "skuId",  header: "SKU ID" },
  { key: "period", header: "Period", width: "110px" },
  {
    key: "forecastedQuantity",
    header: "Forecasted Qty",
    width: "140px",
    render: (v) => <strong>{v as number}</strong>,
  },
  {
    key: "availableQuantity",
    header: "Available Qty",
    width: "120px",
    render: (v) => v as number,
  },
  {
    key: "reorderRecommended",
    header: "Reorder?",
    width: "100px",
    render: (v) => (
      <span className={`op-badge ${v ? "op-badge--warning" : "op-badge--neutral"}`}>
        {v ? "Yes" : "No"}
      </span>
    ),
  },
];

export default function DemandForecasts() {
  const { t: _t } = useTranslation();
  const { data: forecasts, isLoading } = useListDemandForecasts();

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">Demand Forecasts</h1>
          <p className="op-page-subtitle">Computed from historical sales data — reorder recommendations generated automatically</p>
        </div>
      </div>

      <div className="op-section-card__header">
        <h2 className="op-section-card__title">Forecast Overview</h2>
      </div>

      <DataTable<DemandForecast>
        columns={COLUMNS}
        data={Array.isArray(forecasts) ? forecasts as DemandForecast[] : []}
        loading={isLoading}
        emptyMessage="No demand forecasts available. Run a forecast computation from the procurement service."
      />
    </div>
  );
}
