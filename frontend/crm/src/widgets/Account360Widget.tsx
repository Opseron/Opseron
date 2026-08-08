import React from "react";
import { BarChartRenderer } from "@shared/components/widgets/BarChartWidget";

interface Account360Summary {
  contactsCount?: number; opportunitiesCount?: number;
  invoicesCount?: number; ticketsCount?: number; documentsCount?: number;
}

export function Account360Widget({ data, isLoading, error }: { data: unknown; isLoading: boolean; error: Error | null }) {
  const d = data as Account360Summary | null;
  const bars = [
    { label: "Contacts",      value: d?.contactsCount      ?? 0, color: "var(--op-accent)" },
    { label: "Opportunities", value: d?.opportunitiesCount ?? 0, color: "var(--op-success)" },
    { label: "Invoices",      value: d?.invoicesCount      ?? 0, color: "var(--op-warning)" },
    { label: "Tickets",       value: d?.ticketsCount       ?? 0, color: "var(--op-danger)" },
    { label: "Documents",     value: d?.documentsCount     ?? 0, color: "var(--op-chart-3)" },
  ];
  return (
    <BarChartRenderer
      data={{ bars, multiColor: true }}
      isLoading={isLoading}
      error={error}
    />
  );
}
