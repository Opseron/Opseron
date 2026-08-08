import { Router, type NextFunction, type Request, type Response } from "express";
import { z } from "zod";
import { eq, and, lt } from "drizzle-orm";
import { db } from "../db.js";
import { emitAuditEvent } from "@Opseron/shared/createService.js";
import { financeFiscalPeriodsTable, financeJournalEntriesTable, financeFiscalYearsTable } from "../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";

export const fiscalPeriodsRouter = Router();

const createFiscalPeriodSchema = z.object({
  name: z.string().min(1),
  startDate: z.string().datetime(),
  endDate: z.string().datetime(),
  fiscalYear: z.number().int(),
  periodMonth: z.number().int().min(1).max(12),
});

const updateFiscalPeriodSchema = createFiscalPeriodSchema.partial();

function getTenantId(req: import("express").Request): string | null {
  const header = req.headers["x-tenant-id"];
  if (!header || Array.isArray(header)) return null;
  return header;
}

function getUserId(req: import("express").Request): string {
  const header = req.headers["x-user-id"];
  if (!header || Array.isArray(header)) return "system";
  return header;
}

/**
 * Require the finance_manager role (or an admin wildcard) for period unlock and
 * other approval-sensitive operations. Mirrors the requireFinanceManager guard
 * in paymentBatches.ts. NOTE: requirePermission("finance_manager") (single arg)
 * is NOT a valid guard — the shared middleware requires an action and would
 * reject every request with 400 "Missing permission action" — so a role check
 * is used instead.
 */
function requireFinanceManager(req: Request, res: Response, next: NextFunction): void {
  const role = req.headers["x-user-role"];
  let effectiveRole = !role || Array.isArray(role) ? undefined : role;
  const moduleRolesHdr = req.headers["x-module-roles"];
  if (moduleRolesHdr && !Array.isArray(moduleRolesHdr)) {
    try {
      const parsed = JSON.parse(moduleRolesHdr) as Record<string, unknown>;
      if (parsed && typeof parsed === "object" && typeof parsed["finance"] === "string") {
        effectiveRole = parsed["finance"] as string;
      }
    } catch {
      /* ignore malformed header */
    }
  }
  const allowed = effectiveRole === "finance_manager" || effectiveRole === "admin" || effectiveRole === "super_admin";
  if (!allowed) {
    errorResponse(res, 403, "INSUFFICIENT_PERMISSIONS", "Requires finance_manager role");
    return;
  }
  next();
}

// GET /fiscal-periods
fiscalPeriodsRouter.get("/", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
    return;
  }

  const periods = await db
    .select()
    .from(financeFiscalPeriodsTable)
    .where(eq(financeFiscalPeriodsTable.tenantId, tenantId));

  res.json(periods);
});

// GET /fiscal-periods/:id
fiscalPeriodsRouter.get("/:id", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }

  const [period] = await db
    .select()
    .from(financeFiscalPeriodsTable)
    .where(and(eq(financeFiscalPeriodsTable.id, req.params.id as string), eq(financeFiscalPeriodsTable.tenantId, tenantId)))
    .limit(1);

  if (!period) { errorResponse(res, 404, "NOT_FOUND", "Fiscal period not found"); return; }
  res.json(period);
});

// PATCH /fiscal-periods/:id — update name/dates only if not closed
fiscalPeriodsRouter.patch("/:id", requireFinanceManager, async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }

  const [period] = await db
    .select()
    .from(financeFiscalPeriodsTable)
    .where(and(eq(financeFiscalPeriodsTable.id, req.params.id as string), eq(financeFiscalPeriodsTable.tenantId, tenantId)))
    .limit(1);

  if (!period) { errorResponse(res, 404, "NOT_FOUND", "Fiscal period not found"); return; }
  if (period.isClosed) { errorResponse(res, 409, "CONFLICT", "Cannot edit a closed period"); return; }

  const parsed = updateFiscalPeriodSchema.safeParse(req.body);
  if (!parsed.success) { errorResponse(res, 422, "ERROR_422", "Validation failed"); return; }

  const updates: Record<string, unknown> = { ...parsed.data };
  if (parsed.data.startDate) updates.startDate = new Date(parsed.data.startDate);
  if (parsed.data.endDate) updates.endDate = new Date(parsed.data.endDate);

  const [updated] = await db
    .update(financeFiscalPeriodsTable)
    .set(updates)
    .where(and(eq(financeFiscalPeriodsTable.id, req.params.id as string), eq(financeFiscalPeriodsTable.tenantId, tenantId)))
    .returning();

  res.json(updated);
});

// DELETE /fiscal-periods/:id — only if not closed and no posted entries
fiscalPeriodsRouter.delete("/:id", requireFinanceManager, async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }

  const [period] = await db
    .select()
    .from(financeFiscalPeriodsTable)
    .where(and(eq(financeFiscalPeriodsTable.id, req.params.id as string), eq(financeFiscalPeriodsTable.tenantId, tenantId)))
    .limit(1);

  if (!period) { errorResponse(res, 404, "NOT_FOUND", "Fiscal period not found"); return; }
  if (period.isClosed) { errorResponse(res, 409, "CONFLICT", "Cannot delete a closed period"); return; }

  // Reject when the matching fiscal year is closing/closed
  const [fiscalYear] = await db
    .select({ status: financeFiscalYearsTable.status })
    .from(financeFiscalYearsTable)
    .where(and(
      eq(financeFiscalYearsTable.tenantId, tenantId),
      eq(financeFiscalYearsTable.year, period.fiscalYear)
    ))
    .limit(1);

  if (fiscalYear && (fiscalYear.status === "closing" || fiscalYear.status === "closed")) {
    errorResponse(res, 409, "CONFLICT", "FISCAL_YEAR_CLOSED");
    return;
  }

  // Check for posted journal entries in this period
  const [entryCheck] = await db
    .select({ id: financeJournalEntriesTable.id })
    .from(financeJournalEntriesTable)
    .where(and(
      eq(financeJournalEntriesTable.tenantId, tenantId),
      eq(financeJournalEntriesTable.periodYear, period.fiscalYear),
      eq(financeJournalEntriesTable.periodMonth, period.periodMonth),
      eq(financeJournalEntriesTable.status, "posted")
    ))
    .limit(1);

  if (entryCheck) {
    errorResponse(res, 409, "CONFLICT", "Cannot delete a period with posted journal entries");
    return;
  }

  await db
    .delete(financeFiscalPeriodsTable)
    .where(and(eq(financeFiscalPeriodsTable.id, req.params.id as string), eq(financeFiscalPeriodsTable.tenantId, tenantId)));

  res.status(204).send();
});

// POST /fiscal-periods
fiscalPeriodsRouter.post("/", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
    return;
  }

  const parsed = createFiscalPeriodSchema.safeParse(req.body);
  if (!parsed.success) {
    errorResponse(res, 422, "ERROR_422", "Validation failed");
    return;
  }

  const { name, startDate, endDate, fiscalYear, periodMonth } = parsed.data;

  const [created] = await db
    .insert(financeFiscalPeriodsTable)
    .values({
      tenantId,
      name,
      startDate: new Date(startDate),
      endDate: new Date(endDate),
      fiscalYear,
      periodMonth,
      isClosed: false,
    })
    .returning();

  res.status(201).json(created);
});

// POST /fiscal-periods/:id/lock
fiscalPeriodsRouter.post("/:id/lock", requireFinanceManager, async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
    return;
  }

  const id = req.params.id as string;

  const [period] = await db
    .select()
    .from(financeFiscalPeriodsTable)
    .where(
      and(
        eq(financeFiscalPeriodsTable.id, id),
        eq(financeFiscalPeriodsTable.tenantId, tenantId)
      )
    )
    .limit(1);

  if (!period) {
    errorResponse(res, 404, "NOT_FOUND", "Not found");
    return;
  }

  if (period.isClosed) {
    errorResponse(res, 409, "CONFLICT", "ALREADY_CLOSED");
    return;
  }

  // Sequential enforcement: prior periods of the same fiscal year must be
  // closed before this period can be locked.
  const priorOpen = await db
    .select({ periodMonth: financeFiscalPeriodsTable.periodMonth })
    .from(financeFiscalPeriodsTable)
    .where(and(
      eq(financeFiscalPeriodsTable.tenantId, tenantId),
      eq(financeFiscalPeriodsTable.fiscalYear, period.fiscalYear),
      lt(financeFiscalPeriodsTable.periodMonth, period.periodMonth),
      eq(financeFiscalPeriodsTable.isClosed, false)
    ))
    .limit(1);

  if (priorOpen.length > 0) {
    errorResponse(res, 409, "CONFLICT", "PRIOR_PERIODS_OPEN");
    return;
  }

  const [updated] = await db
    .update(financeFiscalPeriodsTable)
    .set({ isClosed: true })
    .where(eq(financeFiscalPeriodsTable.id, id))
    .returning();

  const userId = getUserId(req);
  void emitAuditEvent(tenantId, userId, "UPDATE", "fiscal_period", period.id, "finance-service", "success", {
    action: "locked",
    fiscalYear: period.fiscalYear,
    periodMonth: period.periodMonth,
  });

  res.json(updated);
});

// POST /fiscal-periods/:id/unlock
fiscalPeriodsRouter.post("/:id/unlock", requireFinanceManager, async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }

  const [period] = await db
    .select()
    .from(financeFiscalPeriodsTable)
    .where(and(eq(financeFiscalPeriodsTable.id, req.params.id as string), eq(financeFiscalPeriodsTable.tenantId, tenantId)))
    .limit(1);

  if (!period) { errorResponse(res, 404, "NOT_FOUND", "Not found"); return; }
  if (!period.isClosed) { errorResponse(res, 409, "CONFLICT", "Period is not locked"); return; }

  const [updated] = await db
    .update(financeFiscalPeriodsTable)
    .set({ isClosed: false })
    .where(eq(financeFiscalPeriodsTable.id, req.params.id as string))
    .returning();

  const userId = getUserId(req);
  void emitAuditEvent(tenantId, userId, "UPDATE", "fiscal_period", period.id, "finance-service", "success", {
    action: "reopened",
    fiscalYear: period.fiscalYear,
    periodMonth: period.periodMonth,
  });

  res.json(updated);
});
