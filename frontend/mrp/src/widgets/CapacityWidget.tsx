import React from "react";
import { useTranslation } from "react-i18next";
import { GaugeRenderer } from "@shared/components/widgets/GaugeRenderer";

export function CapacityWidget({ data, isLoading, error }: { data: unknown; isLoading: boolean; error: Error | null }) {
  const { t } = useTranslation("widgets");
  const d = data as { utilizationPercent?: number; utilizationRate?: number; rate?: number } | null;
  const pct = d?.utilizationPercent ?? d?.utilizationRate ?? d?.rate ?? 0;
  return (
    <GaugeRenderer
      data={{ value: Math.round(pct * 10) / 10, max: 100, label: t("widgets:labels.capacityUtilization"), unit: "%" }}
      isLoading={isLoading}
      error={error}
    />
  );
}
