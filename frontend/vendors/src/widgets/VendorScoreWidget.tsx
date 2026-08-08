import React from "react";
import { useTranslation } from "react-i18next";
import { GaugeRenderer } from "@shared/components/widgets/GaugeRenderer";

export function VendorScoreWidget({ data, isLoading, error }: { data: unknown; isLoading: boolean; error: Error | null }) {
  const { t } = useTranslation("widgets");
  const d = data as { avg?: number; score?: number } | null;
  const val = d?.avg ?? d?.score ?? 0;
  return <GaugeRenderer data={{ value: Math.round(val * 10) / 10, max: 100, label: t("widgets:labels.qualityScore") }} isLoading={isLoading} error={error} />;
}
