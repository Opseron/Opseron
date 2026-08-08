// Shared quote components barrel export

export { default as QuoteTemplateCard } from "./QuoteTemplateCard";
export type { QuoteTemplate } from "./QuoteTemplateCard";

export { default as QuoteCommentThread } from "./QuoteCommentThread";

export { default as ViewTrackingBadge } from "./ViewTrackingBadge";

export { default as CurrencySwitcher } from "./CurrencySwitcher";

export { default as TaxShippingRows } from "./TaxShippingRows";

export { CPQRuleViolationAlert } from "./CPQRuleViolationAlert";
export type { CPQViolation } from "./CPQRuleViolationAlert";

export { CPQRecommendationCard } from "./CPQRecommendationCard";
export type { CPQRecommendation } from "./CPQRecommendationCard";

export { default as QuoteVersionDiff } from "./QuoteVersionDiff";
export type { QuoteSnapshot, QuoteVersionDiffProps } from "./QuoteVersionDiff";

export { default as ESignaturePanel } from "./ESignaturePanel";

export { default as QuoteAnalyticsChart } from "./QuoteAnalyticsChart";
export type { QuoteAnalyticsChartProps, QuoteChartType, ChartDataPoint } from "./QuoteAnalyticsChart";

export { default as DiscountAnalysisTable } from "./DiscountAnalysisTable";
export type { DiscountAnalyticsData, DiscountAnalysisTableProps } from "./DiscountAnalysisTable";
