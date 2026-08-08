import React from "react";
import { useTranslation } from "react-i18next";
import { GaugeRenderer } from "@shared/components/widgets/GaugeRenderer";

export function DemoConversionWidget({ data, isLoading, error }: { data: unknown; isLoading: boolean; error: Error | null }) {
  const { t } = useTranslation("widgets");
  const d = data as { rate?: number } | null;
  return <GaugeRenderer data={{ value: Math.round((d?.rate ?? 0) * 10) / 10, max: 100, label: t("widgets:labels.demoOpportunityRate"), unit: "%" }} isLoading={isLoading} error={error} />;
}
