import {
  copilotInteractionsTable, copilotInsightCardsTable,
} from "@workspace/db/schema";

export {
  copilotInteractionsTable, copilotInsightCardsTable,
};

export type CopilotInteraction = typeof copilotInteractionsTable.$inferSelect;
export type NewCopilotInteraction = typeof copilotInteractionsTable.$inferInsert;
export type CopilotInsightCard = typeof copilotInsightCardsTable.$inferSelect;
export type NewCopilotInsightCard = typeof copilotInsightCardsTable.$inferInsert;
