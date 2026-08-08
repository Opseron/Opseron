// Barrel re-exports so that `import { X } from "@shared/components"` works.
// These components live in src/components/ but are also copied here for the    
// @shared alias which resolves to frontend/shared (not frontend/shared/src).   

export { RecordDetailShell } from "./RecordDetailShell";
export type { RecordDetailShellProps, BreadcrumbItem, StatusConfig, ActionConfig, TabConfig } from "./RecordDetailShell";

export { RelatedRecordList } from "./RelatedRecordList";
export type { RelatedRecordListProps, RelatedRecord } from "./RelatedRecordList";

export { CrossModuleLink } from "./CrossModuleLink";
export type { CrossModuleLinkProps, CrossModuleType } from "./CrossModuleLink";

export { KpiStrip } from "./KpiStrip";
export type { KpiStripProps, KpiMetric } from "./KpiStrip";

export { ListPageLayout } from "./ListPageLayout";
export type { ListPageLayoutProps } from "./ListPageLayout";

export { PresenceAvatars } from "./PresenceAvatars";
export type { PresenceUser } from "./PresenceAvatars";
