/**
 * Shared React Query hooks for all 30 Opseron services.
 *
 * Import from this barrel file:
 *   import { useLeads, useOpportunity, useCrmAccount } from "@workspace/api-client-react/hooks"
 *
 * Or import from the root package:
 *   import { useLeads } from "@workspace/api-client-react"
 */

export * from "./useLeads";
export * from "./useCrm";
export * from "./useCommerce";
export * from "./useFinance";
export * from "./useProjects";
export * from "./useTickets";
export * from "./useQuotations";
export * from "./useHr";
export * from "./useService";
export * from "./useProcurement";
export * from "./useVendors";
export * from "./useCatalog";
export * from "./useMrp";
export * from "./useKnowledge";
export * from "./useMarketing";
export * from "./usePresales";
export * from "./useCompliance";
export * from "./useConfig";
export * from "./useDeveloper";
export * from "./useShared";
