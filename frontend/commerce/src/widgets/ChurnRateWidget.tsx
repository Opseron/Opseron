import React from "react";
import { useTranslation } from "react-i18next";
import { GaugeRenderer } from "@shared/components/widgets/GaugeRenderer";

export function ChurnRateWidget({ data, isLoading, error }: { data: unknown; isLoading: boolean; error: Error | null }) {
  const { t } = useTranslation("widgets");
  const d = data as { churnRate?: number; rate?: number } | null;
  const rate = d?.churnRate ?? d?.rate ?? 0;
  return (
    <GaugeRenderer
      data={{ value: Math.round(rate * 100) / 100, max: 20, label: t("widgets:labels.churnRate"), unit: "%" }}
      isLoading={isLoading}
      error={error}
    />
  );
}
