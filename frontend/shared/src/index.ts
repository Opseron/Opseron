// Components
export { RecordDetailShell } from "./components/RecordDetailShell.js";
export type { RecordDetailShellProps, BreadcrumbItem, StatusConfig, ActionConfig, TabConfig } from "./components/RecordDetailShell.js";

export { RelatedRecordList } from "./components/RelatedRecordList.js";
export type { RelatedRecordListProps, RelatedRecord } from "./components/RelatedRecordList.js";

export { CrossModuleLink } from "./components/CrossModuleLink.js";
export type { CrossModuleLinkProps, CrossModuleType } from "./components/CrossModuleLink.js";

export { KpiStrip } from "./components/KpiStrip.js";
export type { KpiStripProps, KpiMetric } from "./components/KpiStrip.js";

export { PresenceAvatars } from "./components/PresenceAvatars.js";
export type { PresenceUser } from "./components/PresenceAvatars.js";

export { ConflictResolutionModal } from "./components/ConflictResolutionModal.js";

export { CopilotPanel } from "./components/CopilotPanel.js";
export type { CopilotMessage, CopilotPanelProps } from "./components/CopilotPanel.js";

export { ModuleDashboard } from "./components/ModuleDashboard.js";
export type { ModuleDashboardProps, KpiCard, QuickAction, DashboardWidget } from "./components/ModuleDashboard.js";

export { ModuleKpiCard } from "./components/ModuleKpiCard.js";

export { ActivityTimeline } from "./components/ActivityTimeline.js";
export type { TimelineEvent, TimelineEventType, FieldDiff, ActivityTimelineProps } from "./components/ActivityTimeline.js";

export { ListPageLayout } from "../components/ListPageLayout.js";
export type { ListPageLayoutProps } from "../components/ListPageLayout.js";

export { DataStaleBanner } from "./components/DataStaleBanner.js";
export { QueryStaleBanner } from "./components/QueryStaleBanner.js";

// Hooks
export { useOptimisticSave } from "./hooks/useOptimisticSave.js";
export type { ConflictState, UseOptimisticSaveOptions, UseOptimisticSaveResult } from "./hooks/useOptimisticSave.js";

export { useSelectedModules } from "./hooks/useSelectedModules.js";

export { useServiceData } from "./hooks/useServiceData.js";
export type { UseServiceDataOptions, UseServiceDataResult } from "./hooks/useServiceData.js";

export { useCollabStream } from "./hooks/useCollabStream.js";
export type { UseCollabStreamOptions, CollabStreamEvent } from "./hooks/useCollabStream.js";

// i18n
export { default as i18n, SUPPORTED_LANGUAGES, setLanguage } from "./i18n.js";
export type { SupportedLanguage } from "./i18n.js";

// Locale-aware formatters
export { formatDate, formatNumber, formatCurrency } from "./lib/formatters.js";

// Theme
export { ThemeProvider, useTheme } from "../contexts/ThemeContext.js";
export type { Theme, Density } from "../contexts/ThemeContext.js";

// UI components
export { Button } from "../components/ui/Button.js";
export { Badge } from "../components/ui/Badge.js";
export { Modal } from "../components/ui/Modal.js";
export { Card } from "../components/ui/Card.js";
export type { CardProps } from "../components/ui/Card.js";
export { StatusBadge } from "../components/ui/StatusBadge.js";
export type { StatusBadgeProps, BadgeStatus } from "../components/ui/StatusBadge.js";

// Data components
export { DataTable, getColorScaleStyle } from "../components/data/DataTable.js";
export type { DataTableColumn, DataTableProps } from "../components/data/DataTable.js";

// Layout components
export { PageHeader } from "../components/layout/PageHeader.js";
