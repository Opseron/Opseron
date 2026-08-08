import React from "react";
import { useTranslation } from "react-i18next";
import { GaugeRenderer } from "@shared/components/widgets/GaugeRenderer";

export function SLAComplianceWidget({ data, isLoading, error }: { data: unknown; isLoading: boolean; error: Error | null }) {
  const { t } = useTranslation("widgets");
  const d = data as { complianceRate?: number; rate?: number } | null;
  const rate = d?.complianceRate ?? d?.rate ?? 0;
  return (
    <GaugeRenderer
      data={{ value: Math.round(rate * 10) / 10, max: 100, label: t("widgets:labels.slaCompliance"), unit: "%" }}
      isLoading={isLoading}
      error={error}
    />
  );
}
