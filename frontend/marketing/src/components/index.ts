// Shared marketing components — re-exported for use across pages and widgets

export { default as ABTestResultsCard } from "./ABTestResultsCard";
export type { ABTest, ABTestVariant } from "./ABTestResultsCard";

export { default as ABTestSetupForm } from "./ABTestSetupForm";

export { default as AttributionModelPicker } from "./AttributionModelPicker";
export type { AttributionModel } from "./AttributionModelPicker";
export { MODELS as ATTRIBUTION_MODELS } from "./AttributionModelPicker";

export { default as AutomationStepFunnel } from "./AutomationStepFunnel";
export type { FunnelStep } from "./AutomationStepFunnel";

export { default as BudgetProgressBar } from "./BudgetProgressBar";

export { default as CampaignFunnelChart } from "./CampaignFunnelChart";
export type { CampaignFunnelData } from "./CampaignFunnelChart";

export { default as DeliverabilityGauge } from "./DeliverabilityGauge";
export type { DeliverabilityGaugeProps } from "./DeliverabilityGauge";

export { default as DynamicContentBlock } from "./DynamicContentBlock";
export type { DynamicContentBlockProps } from "./DynamicContentBlock";

export { default as EmailMergeTagPicker } from "./EmailMergeTagPicker";
export type { MergeField } from "./EmailMergeTagPicker";
export { DEFAULT_MERGE_FIELDS } from "./EmailMergeTagPicker";

export { default as ScoreSimulator } from "./ScoreSimulator";

export { default as ScoringModelCard } from "./ScoringModelCard";
export type { ScoringModel } from "./ScoringModelCard";

export { default as SuppressionListTable } from "./SuppressionListTable";
export type { SuppressionEntry, SuppressionReason } from "./SuppressionListTable";
