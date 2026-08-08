import React from "react";
import { useTranslation } from "react-i18next";
import { useListContracts } from "@workspace/api-client-react";
import type { Contract } from "@workspace/api-client-react";
import { DataTable } from "@shared/components/data/DataTable";
import type { Column } from "@shared/components/data/DataTable";

// Billing schedules are derived from active contracts with recurring billing
export default function BillingSchedules() {
  const { t } = useTranslation();
  const { data: contracts, isLoading } = useListContracts();

  const allContracts: Contract[] = Array.isArray(contracts) ? contracts as Contract[] : (contracts as unknown as { items?: Contract[] })?.items ?? [];
  const activeContracts = allContracts.filter(
    (c: Contract) => c.status === "active",
  );

  const columns: Column<Contract>[] = [
    { key: "customerId", header: "Customer" },
    {
      key: "startDate",
      header: "Contract Start",
      width: "130px",
      render: (v) => v ? new Date(v as string).toLocaleDateString() : "—",
    },
    {
      key: "endDate",
      header: "Contract End",
      width: "130px",
      render: (v) => v ? new Date(v as string).toLocaleDateString() : "—",
    },
    {
      key: "value",
      header: "Contract Value",
      width: "140px",
      render: (v) => v ? Number(v).toLocaleString("en-US", { style: "currency", currency: "USD" }) : "—",
    },
    { key: "paymentTerms", header: "Payment Terms", width: "130px" },
    {
      key: "status",
      header: "Billing Status",
      width: "120px",
      render: () => <span className="op-badge op-badge--success">Active</span>,
    },
  ];

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">{t('commerce.billingSchedules')}</h1>
          <p className="op-page-subtitle">Recurring billing schedules generated from active contracts</p>
        </div>
      </div>

      <div className="op-section__header">
        <h2 className="op-section__title">{t('commerce.billingSchedules')}</h2>
      </div>

      <DataTable<Contract>
        columns={columns}
        data={activeContracts}
        loading={isLoading}
        emptyMessage="No active billing schedules. Activate a contract to enable recurring billing."
      />
    </div>
  );
}
