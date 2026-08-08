import React from "react";
import { useTranslation } from "react-i18next";
import { GaugeRenderer } from "@shared/components/widgets/GaugeRenderer";

export function OnTimeDeliveryWidget({ data, isLoading, error }: { data: unknown; isLoading: boolean; error: Error | null }) {
  const { t } = useTranslation("widgets");
  const d = data as { rate?: number } | null;
  const rate = d?.rate ?? 0;
  return <GaugeRenderer data={{ value: Math.round(rate * 10) / 10, max: 100, label: t("widgets:labels.onTimeDelivery"), unit: "%" }} isLoading={isLoading} error={error} />;
}
