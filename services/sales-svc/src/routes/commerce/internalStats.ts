/**
 * Internal stats endpoints for commerce-service (legacy `/internal-stats/*` path).
 * No callers — kept for backward compatibility; delegates to the canonical
 * implementations in internal.ts so both paths return identical numbers.
 */

import { Router } from "express";
import {
  statsRevenueHandler,
  statsCashflowHandler,
  statsAccountsReceivableHandler,
} from "./internal.js";

export const internalStatsRouter = Router();

internalStatsRouter.get("/stats/revenue", statsRevenueHandler);
internalStatsRouter.get("/stats/cashflow", statsCashflowHandler);
internalStatsRouter.get("/stats/accounts-receivable", statsAccountsReceivableHandler);
