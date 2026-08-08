# @workspace/db

Cross-service Drizzle table definitions. Used by `reports-service` to query tables owned by other services without importing their source code directly.

## Why this exists

Each service owns its database schema. When `reports-service` needs to join data across services (e.g., leads + projects + invoices), it can't import from `lead-service/src/schema` because:
1. That would create a circular dependency
2. The Docker build would need to copy all service source files
3. It violates service boundary principles

Instead, `@workspace/db/schema` re-declares the minimal table definitions needed for cross-service reads.

## Schema files

```
lib/db/src/schema/
├── leads.ts        # leadsTable, opportunitiesTable
├── projects.ts     # projectsTable, projectBudgetsTable
├── tickets.ts      # ticketsTable
├── quotations.ts   # quotationsTable, quoteLineItemsTable
├── commerce.ts     # commerceContractsTable, commerceInvoicesTable
└── procurement.ts  # procurementPurchaseOrdersTable, procurementPoLineItemsTable, procurementInventoryTable
```

## Usage

```ts
import {
  leadsTable,
  projectsTable,
  ticketsTable,
} from "@workspace/db/schema";

// Use in Drizzle queries:
const leads = await db.select().from(leadsTable).where(eq(leadsTable.tenantId, tenantId));
```

## Important

These table definitions must stay in sync with the owning service's schema. If you change a table in `lead-service/src/schema/index.ts`, update `lib/db/src/schema/leads.ts` as well.
