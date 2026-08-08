import {
  quickLinksTable, recentItemsTable, pinnedActionsTable,
  businessPacksTable, tenantAppliedPacksTable,
} from "@workspace/db/schema";

export {
  quickLinksTable, recentItemsTable, pinnedActionsTable,
  businessPacksTable, tenantAppliedPacksTable,
};

export type QuickLink = typeof quickLinksTable.$inferSelect;
export type RecentItem = typeof recentItemsTable.$inferSelect;
export type PinnedAction = typeof pinnedActionsTable.$inferSelect;
export type BusinessPack = typeof businessPacksTable.$inferSelect;
export type TenantAppliedPack = typeof tenantAppliedPacksTable.$inferSelect;
