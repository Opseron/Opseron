import React from "react";
import { useTranslation } from "react-i18next";
import { GaugeRenderer } from "@shared/components/widgets/GaugeRenderer";

export function WinRateWidget({ data, isLoading, error }: { data: unknown; isLoading: boolean; error: Error | null }) {
  const { t } = useTranslation("widgets");
  const d = data as { winRate?: number; rate?: number } | null;
  const rate = d?.winRate ?? d?.rate ?? 0;
  return (
    <GaugeRenderer
      data={{ value: Math.round(rate * 10) / 10, max: 100, label: t("widgets:labels.winRate"), unit: "%" }}
      isLoading={isLoading}
      error={error}
    />
  );
}
